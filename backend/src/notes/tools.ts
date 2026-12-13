import { spawn, type SpawnOptions } from 'node:child_process'
import { constants } from 'node:fs'
import { access, copyFile, lstat, mkdir, mkdtemp, open, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

import {
  currentLibreOfficeGate,
  isLibreOfficeBlockReason,
  LIBREOFFICE_VERSION_TIMEOUT_MS,
  type VersionProbe,
} from './libreoffice.js'
import { MAX_IMAGE_BYTES, assertImageAllowed, isDecodedImage } from './image-limits.js'
import { renderTypographicPng, scalePngBytes } from './png.js'
import { isPdf } from './sniff.js'

export const SOFFICE_TIMEOUT_MS = 60_000
export const PDF_TOOL_TIMEOUT_MS = 30_000

const OFFICE_EXTENSIONS = new Set(['docx', 'xlsx', 'pptx', 'doc', 'xls', 'ppt', 'odt', 'ods', 'odp'])

export class PreviewToolError extends Error {
  constructor(readonly code: 'missing' | 'failed' | 'timeout' | 'libreoffice_missing' | 'libreoffice_version_unparsed' | 'libreoffice_version_too_old') {
    super(code)
    this.name = 'PreviewToolError'
  }
}

export type CommandRequest = {
  command: string
  args: readonly string[]
  cwd: string
  env: NodeJS.ProcessEnv
  timeoutMs: number
  /** Ask the executor to run the command in a network namespace when it can. */
  isolateNetwork: boolean
}

export type CommandResult = {
  code: number
  stdout: string
  stderr: string
}

export type CommandExecutor = (request: CommandRequest) => Promise<CommandResult>

export type PreviewTools = {
  pdfToPng(pdfPath: string, pngPath: string): Promise<{ pageCount: number | null }>
  officeToPdf(inputPath: string, pdfPath: string): Promise<void>
  rasterToPng(inputPath: string, pngPath: string, ext: string): Promise<void>
}

type SpawnLike = (
  command: string,
  args: readonly string[],
  options: SpawnOptions & { shell: false; detached: true },
) => {
  pid?: number | undefined
  stdout: NodeJS.ReadableStream | null
  stderr: NodeJS.ReadableStream | null
  kill: (signal?: NodeJS.Signals) => boolean
  on(event: 'error', listener: (error: Error) => void): unknown
  on(event: 'close', listener: (code: number | null, signal: NodeJS.Signals | null) => void): unknown
}

export function sofficeArguments(profileDir: string, outDir: string, inputPath: string): string[] {
  const profileUrl = pathToFileURL(profileDir.endsWith('/') ? profileDir : `${profileDir}/`).href
  return [
    '--headless',
    '--norestore',
    '--nolockcheck',
    '--nologo',
    '--nofirststartwizard',
    `-env:UserInstallation=${profileUrl}`,
    '--convert-to',
    'pdf',
    '--outdir',
    outDir,
    inputPath,
  ]
}

export function pdftoppmArguments(pdfPath: string, outputPrefix: string): string[] {
  return ['-png', '-scale-to', '480', '-f', '1', '-l', '1', '-singlefile', pdfPath, outputPrefix]
}

export function applyNetworkIsolation(
  command: string,
  args: readonly string[],
  isolateNetwork: boolean,
  unshareAvailable: boolean,
): { command: string; args: string[] } {
  if (!isolateNetwork || !unshareAvailable) {
    return { command, args: [...args] }
  }
  return { command: 'unshare', args: ['--net', '--', command, ...args] }
}

export function spawnCommand(request: CommandRequest, spawnImpl: SpawnLike = spawn as SpawnLike): Promise<CommandResult> {
  return runSpawn(request, spawnImpl, false)
}

async function runSpawn(request: CommandRequest, spawnImpl: SpawnLike, retried: boolean): Promise<CommandResult> {
  const unshare = request.isolateNetwork && !retried && (await binaryOnPath('unshare'))
  const planned = applyNetworkIsolation(request.command, request.args, request.isolateNetwork, unshare)
  try {
    const result = await launch(planned.command, planned.args, request, spawnImpl)
    if (result.code !== 0 && unshare && isNamespaceFailure(result.stderr)) {
      return runSpawn(request, spawnImpl, true)
    }
    return result
  } catch (error) {
    if (unshare && isEnoent(error)) return runSpawn(request, spawnImpl, true)
    throw error
  }
}

function launch(command: string, args: string[], request: CommandRequest, spawnImpl: SpawnLike): Promise<CommandResult> {
  return new Promise((resolve, reject) => {
    const child = spawnImpl(command, args, {
      cwd: request.cwd,
      env: request.env,
      detached: true,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    let settled = false
    const finish = (result: CommandResult | Error) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (result instanceof Error) reject(result)
      else resolve(result)
    }
    const timer = setTimeout(() => {
      finish(new PreviewToolError('timeout'))
      killProcess(child)
    }, request.timeoutMs)
    child.stdout?.on('data', (chunk: Buffer | string) => {
      if (stdout.length < 16_384) stdout += String(chunk).slice(0, 16_384 - stdout.length)
    })
    child.stderr?.on('data', (chunk: Buffer | string) => {
      if (stderr.length < 16_384) stderr += String(chunk).slice(0, 16_384 - stderr.length)
    })
    child.on('error', (error) => finish(error))
    child.on('close', (code) => {
      finish({ code: code ?? 1, stdout, stderr })
    })
  })
}

export function createDefaultTools(exec: CommandExecutor = spawnCommand): PreviewTools {
  return {
    async pdfToPng(pdfPath, pngPath) {
      const work = await mkdtemp(join(tmpdir(), 'focus-notes-pdf-'))
      try {
        const prefix = join(work, 'page')
        await runTool(exec, {
          command: 'pdftoppm',
          args: pdftoppmArguments(pdfPath, prefix),
          cwd: work,
          env: toolEnv(work),
          timeoutMs: PDF_TOOL_TIMEOUT_MS,
          isolateNetwork: false,
        })
        const produced = join(work, 'page.png')
        await assertPng(produced)
        await copyFile(produced, pngPath)
        return { pageCount: await pageCount(exec, pdfPath, work) }
      } finally {
        await rm(work, { recursive: true, force: true })
      }
    },

    async officeToPdf(inputPath, pdfPath) {
      const gate = currentLibreOfficeGate()
      if (!gate.allowed) {
        const reason = isLibreOfficeBlockReason(gate.reason) ? gate.reason : 'libreoffice_version_unparsed'
        throw new PreviewToolError(reason)
      }
      const ext = extensionOfPath(inputPath)
      // LibreOffice's PDF import is the vulnerable surface. Only Office and ODF reach soffice.
      if (!OFFICE_EXTENSIONS.has(ext)) throw new PreviewToolError('failed')
      const work = await mkdtemp(join(tmpdir(), 'focus-notes-lo-'))
      const profile = await mkdtemp(join(tmpdir(), 'focus-notes-profile-'))
      try {
        const source = join(work, `source.${ext}`)
        const outDir = join(work, 'out')
        await copyFile(inputPath, source)
        await mkdir(outDir, { mode: 0o700 })
        const command = (await binaryOnPath('soffice')) ? 'soffice' : 'libreoffice'
        await runTool(exec, {
          command,
          args: sofficeArguments(profile, outDir, source),
          cwd: work,
          env: sofficeEnv(profile, work),
          timeoutMs: SOFFICE_TIMEOUT_MS,
          isolateNetwork: true,
        })
        const produced = join(outDir, 'source.pdf')
        const stat = await lstat(produced)
        if (!stat.isFile()) throw new PreviewToolError('failed')
        const header = Buffer.alloc(8)
        const producedHandle = await open(produced, constants.O_RDONLY | constants.O_NOFOLLOW)
        try {
          await producedHandle.read(header, 0, 8, 0)
        } finally {
          await producedHandle.close()
        }
        if (!isPdf(header)) throw new PreviewToolError('failed')
        await copyFile(produced, pdfPath)
      } catch (error) {
        if (error instanceof PreviewToolError) throw error
        if (isEnoent(error)) throw new PreviewToolError('missing')
        throw new PreviewToolError('failed')
      } finally {
        await rm(work, { recursive: true, force: true })
        await rm(profile, { recursive: true, force: true })
      }
    },

    async rasterToPng(inputPath, pngPath, ext) {
      if (ext === 'svg') {
        await writePrivate(pngPath, renderTypographicPng(['SVG', 'Not shown as a scriptable image.']))
        return
      }
      let imageBytes: Buffer | null = null
      if (isDecodedImage(ext)) {
        try {
          const info = await lstat(inputPath)
          if (!info.isFile() || info.size > MAX_IMAGE_BYTES) throw new PreviewToolError('failed')
          imageBytes = await readNoFollow(inputPath)
          assertImageAllowed(ext, imageBytes, info.size)
        } catch (error) {
          if (error instanceof PreviewToolError) throw error
          throw new PreviewToolError('failed')
        }
      }
      if (ext === 'png') {
        try {
          await writePrivate(pngPath, scalePngBytes(imageBytes ?? (await readNoFollow(inputPath))))
        } catch (error) {
          if (error instanceof PreviewToolError) throw error
          throw new PreviewToolError('failed')
        }
        return
      }
      if (!(await binaryOnPath('ffmpeg'))) throw new PreviewToolError('missing')
      const work = await mkdtemp(join(tmpdir(), 'focus-notes-img-'))
      try {
        const produced = join(work, 'thumb.png')
        await runTool(exec, {
          command: 'ffmpeg',
          args: ['-y', '-i', inputPath, '-frames:v', '1', '-vf', 'scale=480:480:force_original_aspect_ratio=decrease', produced],
          cwd: work,
          env: toolEnv(work),
          timeoutMs: PDF_TOOL_TIMEOUT_MS,
          isolateNetwork: true,
        })
        await assertPng(produced)
        await copyFile(produced, pngPath)
      } finally {
        await rm(work, { recursive: true, force: true })
      }
    },
  }
}

async function pageCount(exec: CommandExecutor, pdfPath: string, cwd: string): Promise<number | null> {
  if (!(await binaryOnPath('pdfinfo'))) return null
  try {
    const result = await exec({
      command: 'pdfinfo',
      args: [pdfPath],
      cwd,
      env: toolEnv(cwd),
      timeoutMs: PDF_TOOL_TIMEOUT_MS,
      isolateNetwork: false,
    })
    if (result.code !== 0) return null
    const match = /^Pages:\s+(\d+)/m.exec(result.stdout)
    if (!match?.[1]) return null
    const pages = Number(match[1])
    return Number.isInteger(pages) && pages > 0 ? pages : null
  } catch {
    return null
  }
}

async function runTool(exec: CommandExecutor, request: CommandRequest): Promise<void> {
  let result: CommandResult
  try {
    result = await exec(request)
  } catch (error) {
    if (error instanceof PreviewToolError) throw error
    if (isEnoent(error)) throw new PreviewToolError('missing')
    throw new PreviewToolError('failed')
  }
  if (result.code !== 0) throw new PreviewToolError('failed')
}

function sofficeEnv(profileDir: string, workDir: string): NodeJS.ProcessEnv {
  return {
    PATH: process.env.PATH ?? '/usr/bin:/bin',
    HOME: profileDir,
    TMPDIR: workDir,
    LANG: 'C.UTF-8',
    LC_ALL: 'C.UTF-8',
    SAL_NO_NATIVEFILEDIALOG: '1',
    SAL_DISABLE_OPENCL: '1',
  }
}

function toolEnv(workDir: string): NodeJS.ProcessEnv {
  return {
    PATH: process.env.PATH ?? '/usr/bin:/bin',
    HOME: workDir,
    TMPDIR: workDir,
    LANG: 'C.UTF-8',
  }
}

function extensionOfPath(filePath: string): string {
  const dot = filePath.lastIndexOf('.')
  const ext = dot >= 0 ? filePath.slice(dot + 1).toLowerCase() : ''
  if (!/^[a-z0-9]{1,8}$/.test(ext)) throw new PreviewToolError('failed')
  return ext
}

async function assertPng(filePath: string): Promise<void> {
  const stat = await lstat(filePath).catch(() => null)
  if (!stat?.isFile()) throw new PreviewToolError('failed')
  const handle = await open(filePath, constants.O_RDONLY | constants.O_NOFOLLOW)
  try {
    const header = Buffer.alloc(8)
    await handle.read(header, 0, 8, 0)
    if (!header.equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
      throw new PreviewToolError('failed')
    }
  } finally {
    await handle.close()
  }
}

async function writePrivate(filePath: string, bytes: Buffer): Promise<void> {
  const handle = await open(filePath, constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | constants.O_NOFOLLOW, 0o600)
  try {
    await handle.writeFile(bytes)
  } finally {
    await handle.close()
  }
}

function killProcess(child: { pid?: number | undefined; kill: (signal?: NodeJS.Signals) => boolean }): void {
  if (child.pid && child.pid > 0) {
    try {
      process.kill(-child.pid, 'SIGKILL')
      return
    } catch {
      // The test double is not a process-group leader.
    }
  }
  try {
    child.kill('SIGKILL')
  } catch {
    // Already gone.
  }
}

function isNamespaceFailure(stderr: string): boolean {
  return /unshare|Operation not permitted|Permission denied|Invalid argument/i.test(stderr)
}

export async function binaryOnPath(name: string): Promise<boolean> {
  const pathValue = process.env.PATH ?? ''
  for (const directory of pathValue.split(':')) {
    if (!directory) continue
    try {
      await access(join(directory, name), constants.X_OK)
      return true
    } catch {
      // Try the next directory.
    }
  }
  return false
}

async function readNoFollow(filePath: string): Promise<Buffer> {
  const handle = await open(filePath, constants.O_RDONLY | constants.O_NOFOLLOW)
  try {
    return await handle.readFile()
  } finally {
    await handle.close()
  }
}

function isEnoent(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT'
}

/** One `soffice --version` (then `libreoffice`) with a timeout. Never throws. */
export async function versionProbeFromExec(exec: CommandExecutor): Promise<VersionProbe> {
  const soffice = await readVersion(exec, 'soffice')
  if (soffice.status !== 'missing') return soffice
  return readVersion(exec, 'libreoffice')
}

async function readVersion(exec: CommandExecutor, command: string): Promise<VersionProbe> {
  try {
    const result = await exec({
      command,
      args: ['--version'],
      cwd: tmpdir(),
      env: { PATH: process.env.PATH ?? '/usr/bin:/bin', LANG: 'C' },
      timeoutMs: LIBREOFFICE_VERSION_TIMEOUT_MS,
      isolateNetwork: false,
    })
    if (result.code !== 0) return { status: 'unparsed' }
    return { status: 'ok', stdout: result.stdout }
  } catch (error) {
    if (error instanceof PreviewToolError) return { status: 'unparsed' }
    if (isEnoent(error)) return { status: 'missing' }
    return { status: 'unparsed' }
  }
}

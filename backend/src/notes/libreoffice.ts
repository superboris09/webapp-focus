/**
 * LibreOffice 26.2.5 fixes CVE-2026-63273 and CVE-2026-63274, heap overflows in
 * PDF import. Distros sometimes backport those fixes and keep an older version
 * number, which a plain version check cannot see. NOTES_LIBREOFFICE_ALLOW_PATCHED=1
 * is the escape hatch for that case.
 */

export const DEFAULT_LIBREOFFICE_MIN_VERSION = '26.2.5'
export const LIBREOFFICE_VERSION_TIMEOUT_MS = 15_000

export const LIBREOFFICE_BLOCK_REASONS = [
  'libreoffice_missing',
  'libreoffice_version_unparsed',
  'libreoffice_version_too_old',
] as const

export type LibreOfficeBlockReason = (typeof LIBREOFFICE_BLOCK_REASONS)[number]

export type LibreOfficeReason = 'unchecked' | 'ok' | LibreOfficeBlockReason | 'libreoffice_patched_override'

export type LibreOfficeGate = {
  allowed: boolean
  reason: LibreOfficeReason
  version: string | null
  minimum: string
}

export type VersionProbe = { status: 'ok'; stdout: string } | { status: 'missing' } | { status: 'unparsed' }

const uncheckedGate: LibreOfficeGate = {
  allowed: true,
  reason: 'unchecked',
  version: null,
  minimum: DEFAULT_LIBREOFFICE_MIN_VERSION,
}

let cachedGate: LibreOfficeGate = uncheckedGate

export function currentLibreOfficeGate(): LibreOfficeGate {
  return cachedGate
}

export function setLibreOfficeGate(gate: LibreOfficeGate): void {
  cachedGate = gate
}

export function resetLibreOfficeGate(): void {
  cachedGate = uncheckedGate
}

export function isLibreOfficeBlockReason(code: string): code is LibreOfficeBlockReason {
  return (LIBREOFFICE_BLOCK_REASONS as readonly string[]).includes(code)
}

/** Pull `26.2.5.2` out of `LibreOffice 26.2.5.2 40(Build:2)`. */
export function parseLibreOfficeVersion(text: string): string | null {
  const match = /LibreOffice\s+(\d+(?:\.\d+)*)/i.exec(text)
  return match?.[1] ?? null
}

export function versionAtLeast(actual: string, minimum: string): boolean {
  const left = parseVersionParts(actual)
  const right = parseVersionParts(minimum)
  if (!left || !right) return false
  const length = Math.max(left.length, right.length)
  for (let index = 0; index < length; index += 1) {
    const a = left[index] ?? 0
    const b = right[index] ?? 0
    if (a > b) return true
    if (a < b) return false
  }
  return true
}

export function libreOfficeMinVersion(env: NodeJS.ProcessEnv): string {
  const configured = env.NOTES_LIBREOFFICE_MIN_VERSION
  if (configured === undefined || configured.trim() === '') return DEFAULT_LIBREOFFICE_MIN_VERSION
  return parseVersionParts(configured.trim()) ? configured.trim() : DEFAULT_LIBREOFFICE_MIN_VERSION
}

export function libreOfficeAllowPatched(env: NodeJS.ProcessEnv): boolean {
  return env.NOTES_LIBREOFFICE_ALLOW_PATCHED === '1'
}

export function evaluateLibreOfficeProbe(probe: VersionProbe, env: NodeJS.ProcessEnv = process.env): LibreOfficeGate {
  const minimum = libreOfficeMinVersion(env)
  const allowPatched = libreOfficeAllowPatched(env)
  if (probe.status === 'missing') {
    return { allowed: false, reason: 'libreoffice_missing', version: null, minimum }
  }
  const version = probe.status === 'ok' ? parseLibreOfficeVersion(probe.stdout) : null
  if (!version) {
    return { allowed: false, reason: 'libreoffice_version_unparsed', version: null, minimum }
  }
  if (versionAtLeast(version, minimum)) {
    return { allowed: true, reason: 'ok', version, minimum }
  }
  if (allowPatched) {
    return { allowed: true, reason: 'libreoffice_patched_override', version, minimum }
  }
  return { allowed: false, reason: 'libreoffice_version_too_old', version, minimum }
}

export function logLibreOfficeGate(gate: LibreOfficeGate): void {
  if (gate.reason === 'ok' || gate.reason === 'unchecked') return
  if (gate.reason === 'libreoffice_patched_override') {
    console.error(
      `notes libreoffice_patched_override: LibreOffice ${gate.version ?? 'unknown'} is below ${gate.minimum}; NOTES_LIBREOFFICE_ALLOW_PATCHED allows Office previews. A version check cannot see distro backports.`,
    )
    return
  }
  console.error(`notes ${gate.reason}: LibreOffice ${gate.version ?? 'unknown'}, minimum ${gate.minimum}`)
}

function parseVersionParts(value: string): number[] | null {
  if (!/^\d+(?:\.\d+)*$/.test(value)) return null
  const parts = value.split('.').map((part) => Number(part))
  if (parts.some((part) => !Number.isInteger(part))) return null
  return parts
}

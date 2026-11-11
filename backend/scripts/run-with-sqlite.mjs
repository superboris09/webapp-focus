import { spawn } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/**
 * `node:sqlite` shipped in 22.5.0 behind `--experimental-sqlite`.
 * Node stopped requiring that flag in 22.13.0 and 23.4.0
 * (https://nodejs.org/api/sqlite.html). Later releases can reject a flag
 * they no longer recognize, so it is added only where the module is still gated.
 *
 * @param {string} version
 */
export function sqliteNeedsExperimentalFlag(version) {
  const parts = String(version).replace(/^v/, '').split('.')
  const major = Number(parts[0])
  const minor = Number(parts[1])
  if (!Number.isInteger(major) || !Number.isInteger(minor)) {
    throw new Error(`cannot read a Node.js version from ${version}`)
  }
  if (major === 22) return minor < 13
  if (major === 23) return minor < 4
  return false
}

function launchedDirectly() {
  const entry = process.argv[1]
  if (!entry) return false
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(entry)
  } catch {
    return false
  }
}

if (launchedDirectly()) {
  const args = process.argv.slice(2)
  if (args.length === 0) {
    console.error('usage: run-with-sqlite.mjs <node args and script>')
    process.exit(1)
  }
  const nodeArgs = sqliteNeedsExperimentalFlag(process.versions.node)
    ? ['--experimental-sqlite', ...args]
    : args
  const child = spawn(process.execPath, nodeArgs, { stdio: 'inherit' })
  child.on('exit', (code, signal) => {
    if (signal) {
      process.kill(process.pid, signal)
      return
    }
    process.exit(code ?? 1)
  })
  child.on('error', (error) => {
    console.error(error)
    process.exit(1)
  })
}

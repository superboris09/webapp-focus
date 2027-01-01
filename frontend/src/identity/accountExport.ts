const EXPORT_TIMEOUT_MS = 60_000

export type AccountExportResult = 'ok' | 'unauthenticated' | 'unavailable'

export async function downloadAccountData(): Promise<AccountExportResult> {
  let response: Response
  try {
    response = await fetch('/api/account/export', {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(EXPORT_TIMEOUT_MS),
    })
  } catch {
    return 'unavailable'
  }

  if (response.status === 401) return 'unauthenticated'
  if (!response.ok) return 'unavailable'

  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'focus-account-data.json'
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
  return 'ok'
}

export type AccountNoteFile = {
  id: string
  name: string
}

export async function listAccountNoteFiles(): Promise<AccountNoteFile[] | null> {
  try {
    const response = await fetch('/api/notes/documents', {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(20_000),
    })
    if (!response.ok) return null
    const body = (await response.json()) as { documents?: unknown }
    if (!Array.isArray(body.documents)) return null
    const files: AccountNoteFile[] = []
    for (const item of body.documents) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue
      const record = item as { id?: unknown; name?: unknown }
      if (typeof record.id !== 'string' || record.id.length === 0) continue
      if (typeof record.name !== 'string' || record.name.length === 0) continue
      files.push({ id: record.id, name: record.name })
    }
    return files
  } catch {
    return null
  }
}

export function accountNoteFileUrl(id: string): string {
  return `/api/notes/documents/${encodeURIComponent(id)}/file?kind=original`
}

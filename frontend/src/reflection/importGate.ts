let importing: { userId: string | null; epoch: string; promise: Promise<string> } | null = null

/** One import at a time for this account. It starts again after it finishes, or when the account changes. */
export function ensureReflectionImport(
  userId: string | null,
  epoch: string,
  run: () => Promise<string>,
): Promise<string> {
  if (importing && importing.userId === userId && importing.epoch === epoch) return importing.promise
  const promise = run().finally(() => {
    if (importing?.promise === promise) importing = null
  })
  importing = { userId, epoch, promise }
  return promise
}

export function resetReflectionImport(): void {
  importing = null
}

export function reflectionImportEpoch(storage: { getItem(key: string): string | null }): string {
  try {
    return storage.getItem('focus.device.epoch') ?? ''
  } catch {
    return ''
  }
}

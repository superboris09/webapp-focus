export type MemoryStorage = Pick<Storage, 'getItem' | 'setItem'> & { snapshot(): string | null }

export function memoryStorage(key: string, raw: string | null): MemoryStorage {
  let value = raw
  return {
    getItem(name) {
      return name === key ? value : null
    },
    setItem(name, next) {
      if (name === key) value = next
    },
    snapshot() {
      return value
    },
  }
}

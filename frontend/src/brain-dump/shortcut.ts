export type ShortcutSurface = 'field' | 'page'

export type ShortcutInput = {
  code: string
  key: string
  shiftKey: boolean
  metaKey: boolean
  ctrlKey: boolean
  altKey: boolean
  repeat: boolean
  composing: boolean
  surface: ShortcutSurface
  dialogOpen: boolean
}

export type SurfaceTarget = {
  tagName?: string
  isContentEditable?: boolean
  getAttribute?: (name: string) => string | null
}

/** Shift+B catches a thought. It stays quiet while someone is typing. */
export function isBrainDumpShortcut(input: ShortcutInput): boolean {
  if (input.dialogOpen || input.surface === 'field') return false
  if (input.composing || input.repeat) return false
  if (!input.shiftKey || input.metaKey || input.ctrlKey || input.altKey) return false
  return input.code === 'KeyB' || input.key.toLowerCase() === 'b'
}

export function typingSurface(target: SurfaceTarget | null): ShortcutSurface {
  if (!target) return 'page'
  const tag = target.tagName?.toUpperCase() ?? ''
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return 'field'
  if (target.isContentEditable) return 'field'
  const role = target.getAttribute?.('role')
  if (role === 'textbox' || role === 'searchbox' || role === 'combobox') return 'field'
  return 'page'
}

export function shortcutFromEvent(
  event: {
    code: string
    key: string
    shiftKey: boolean
    metaKey: boolean
    ctrlKey: boolean
    altKey: boolean
    repeat: boolean
    isComposing: boolean
    target: EventTarget | null
  },
  dialogOpen: boolean,
): ShortcutInput {
  return {
    code: event.code,
    key: event.key,
    shiftKey: event.shiftKey,
    metaKey: event.metaKey,
    ctrlKey: event.ctrlKey,
    altKey: event.altKey,
    repeat: event.repeat,
    composing: event.isComposing,
    surface: typingSurface(surfaceTarget(event.target)),
    dialogOpen,
  }
}

function surfaceTarget(target: EventTarget | null): SurfaceTarget | null {
  if (!target || typeof target !== 'object') return null
  const record = target as SurfaceTarget & { nodeType?: number; parentElement?: SurfaceTarget | null }
  if (record.nodeType === 3) return record.parentElement ?? null
  return record
}

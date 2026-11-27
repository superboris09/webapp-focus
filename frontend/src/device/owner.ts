/**
 * Who a copy on this device belongs to.
 *
 * A missing or unreadable owner is unknown. Unknown is never a guest and never
 * the person who is signed in now. A guest copy is sent only when that person
 * explicitly imports it. An account copy is sent only to that same account.
 */

export type CopyOwner = { kind: 'guest' } | { kind: 'account'; id: string }

/** 'guest' is someone who is signed out. A string is an account id. Null means we do not know. */
export type Viewer = 'guest' | string | null

export function guestOwner(): CopyOwner {
  return { kind: 'guest' }
}

export function accountOwner(id: string | null | undefined): CopyOwner | null {
  if (!id || id === 'guest') return null
  return { kind: 'account', id }
}

/**
 * Guest mode is the only time a new copy is tagged as a guest.
 * Student and offline saves need a real account id. A blank id is not filled in.
 */
export function ownerForSave(mode: 'student' | 'guest' | 'offline', userId: string | null): CopyOwner | null {
  if (mode === 'guest') return guestOwner()
  return accountOwner(userId)
}

/** Reads an owner field. Absent, blank, or any other shape is unknown. */
export function ownerFromField(value: unknown): CopyOwner | null {
  if (value === 'guest') return guestOwner()
  if (typeof value === 'string' && value.length > 0) return { kind: 'account', id: value }
  return null
}

export function ownerField(owner: CopyOwner): string {
  return owner.kind === 'guest' ? 'guest' : owner.id
}

export function sameOwner(left: CopyOwner | null, right: CopyOwner | null): boolean {
  if (!left || !right) return false
  if (left.kind !== right.kind) return false
  if (left.kind === 'guest' || right.kind === 'guest') return true
  return left.id === right.id
}

/** True only for this account's own copy. Guest and unknown are not this account. */
export function belongsToAccount(owner: CopyOwner | null, userId: string | null): boolean {
  if (!owner || owner.kind !== 'account' || !userId) return false
  return owner.id === userId
}

export function visibleTo(owner: CopyOwner | null, viewer: Viewer): boolean {
  if (!owner || viewer === null) return false
  if (viewer === 'guest') return owner.kind === 'guest'
  return belongsToAccount(owner, viewer)
}

/** The offline queue for this account. Guest copies and other accounts stay where they are. */
export function mayFlushTo(owner: CopyOwner | null, userId: string | null): boolean {
  return belongsToAccount(owner, userId)
}

/** The explicit "bring into my account" action. Only a guest copy qualifies. */
export function mayExplicitlyImport(owner: CopyOwner | null): boolean {
  return owner?.kind === 'guest'
}

/**
 * Who a copy on this device belongs to.
 *
 * A missing owner field is legacy: it was saved on this device before copies
 * were labeled. Legacy is not a guess about who is signed in, and it is never
 * sent on its own. It stays visible with guest data and can be brought in only
 * by the explicit import. A blank or unreadable label is unknown. Unknown is
 * never a guest, never legacy, and never the person signed in now.
 */

export type CopyOwner = { kind: 'guest' } | { kind: 'legacy' } | { kind: 'account'; id: string }

/** 'guest' is someone who is signed out. A string is an account id. Null means we do not know. */
export type Viewer = 'guest' | string | null

export function guestOwner(): CopyOwner {
  return { kind: 'guest' }
}

export function legacyOwner(): CopyOwner {
  return { kind: 'legacy' }
}

export function accountOwner(id: string | null | undefined): CopyOwner | null {
  if (!id || id === 'guest' || id === 'legacy') return null
  return { kind: 'account', id }
}

/**
 * Guest mode is a guest copy. Offline with no remembered account is also a guest
 * copy, waiting for the import choice. A signed-in or remembered account labels
 * its own copy. A blank id is never filled in with a guess.
 */
export function ownerForSave(mode: 'student' | 'guest' | 'offline', userId: string | null): CopyOwner | null {
  if (mode === 'guest' || (mode === 'offline' && !userId)) return guestOwner()
  return accountOwner(userId)
}

/** Reads an owner field that is present. Blank or any other shape is unknown. */
export function ownerFromField(value: unknown): CopyOwner | null {
  if (value === 'guest') return guestOwner()
  if (value === 'legacy') return legacyOwner()
  if (typeof value === 'string' && value.length > 0) return { kind: 'account', id: value }
  return null
}

/**
 * A record saved before labeling has no deviceOwner field. That is legacy.
 * A field that is present but unreadable stays unknown.
 */
export function ownerOnRecord(record: object): CopyOwner | null {
  if (!Object.prototype.hasOwnProperty.call(record, 'deviceOwner')) return legacyOwner()
  return ownerFromField((record as { deviceOwner?: unknown }).deviceOwner)
}

export function ownerField(owner: CopyOwner): string {
  if (owner.kind === 'guest') return 'guest'
  if (owner.kind === 'legacy') return 'legacy'
  return owner.id
}

export function sameOwner(left: CopyOwner | null, right: CopyOwner | null): boolean {
  if (!left || !right || left.kind !== right.kind) return false
  if (left.kind === 'account' && right.kind === 'account') return left.id === right.id
  return true
}

/** True only for this account's own copy. Guest and unknown are not this account. */
export function belongsToAccount(owner: CopyOwner | null, userId: string | null): boolean {
  if (!owner || owner.kind !== 'account' || !userId) return false
  return owner.id === userId
}

export function visibleTo(owner: CopyOwner | null, viewer: Viewer): boolean {
  if (!owner || viewer === null) return false
  if (owner.kind === 'legacy') return viewer === 'guest'
  if (viewer === 'guest') return owner.kind === 'guest'
  return belongsToAccount(owner, viewer)
}

/** The offline queue for this account. Guest copies and other accounts stay where they are. */
export function mayFlushTo(owner: CopyOwner | null, userId: string | null): boolean {
  return belongsToAccount(owner, userId)
}

/** The explicit "bring into my account" action. Guest copies and unlabeled legacy copies qualify. */
export function mayExplicitlyImport(owner: CopyOwner | null): boolean {
  return owner?.kind === 'guest' || owner?.kind === 'legacy'
}

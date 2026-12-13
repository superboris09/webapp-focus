export class UniqueConstraintError extends Error {
  constructor(readonly constraint: string) {
    super(`Unique constraint failed: ${constraint}`)
    this.name = 'UniqueConstraintError'
  }
}

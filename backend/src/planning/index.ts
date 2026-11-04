/**
 * Planning. Not implemented.
 *
 * The only module that will own these commands and the invariants around them.
 * The planning engine is not written here.
 */
export const planningCommands = [
  'ProposeWeek',
  'AcceptWeek',
  'EndFocusSession',
  'RebalanceWeek',
] as const

export const planning = {
  name: 'planning',
  implemented: false,
  commands: planningCommands,
} as const

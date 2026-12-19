/** Ephemeral navigation state only. None of these actions writes a session. */
export type FeedbackFlowState = { ids: string[]; index: number; visitedIds: string[]; savedIds: string[]; skippedIds: string[] }
export type FeedbackFlowAction = { type: 'back' | 'next' | 'skip' } | { type: 'saved'; id: string }
export function beginFeedbackFlow(ids: readonly string[]): FeedbackFlowState {
  const unique = [...new Set(ids)]
  return { ids: unique, index: 0, visitedIds: unique.slice(0, 1), savedIds: [], skippedIds: [] }
}
export function feedbackFlowReducer(state: FeedbackFlowState, action: FeedbackFlowAction): FeedbackFlowState {
  if (action.type === 'saved' && !state.ids.includes(action.id)) return state
  const current = state.ids[state.index]
  const savedIds = action.type === 'saved' ? [...new Set([...state.savedIds, action.id])] : state.savedIds
  const skippedIds = action.type === 'skip' && current && !savedIds.includes(current) ? [...new Set([...state.skippedIds, current])]
    : action.type === 'saved' ? state.skippedIds.filter(id => id !== action.id) : state.skippedIds
  const index = action.type === 'back' ? Math.max(0, state.index - 1)
    : action.type === 'saved' && action.id !== current ? state.index : Math.min(state.ids.length, state.index + 1)
  const next = state.ids[index]
  return { ...state, index, savedIds, skippedIds, visitedIds: next ? [...new Set([...state.visitedIds, next])] : state.visitedIds }
}

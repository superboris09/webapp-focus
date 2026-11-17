import type { ISODate, InsightsSnapshot } from '../domain/types'

/** Read model for the performance page. A later API source can replace the demo. */
export interface InsightsSource {
  getSnapshot(today: ISODate): Promise<InsightsSnapshot>
}

import type { ISODate } from '../domain/types'
import type { InsightsSource } from './InsightsSource'
import { DEMO_SNAPSHOT } from './demoFixture'

/** Serves the typed sample student. No fetch. */
export class DemoInsightsSource implements InsightsSource {
  getSnapshot(_today: ISODate) {
    return Promise.resolve(DEMO_SNAPSHOT)
  }
}

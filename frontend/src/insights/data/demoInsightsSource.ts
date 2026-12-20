import type { ISODate } from '../domain/types'
import type { InsightsSource } from './InsightsSource'
import { DEMO_SNAPSHOT } from './demoFixture'

/**
 * Serves the typed sample student. No fetch.
 * Unused by the live Performance tab. To restore the demo, construct this
 * source in PerformancePage and call getSnapshot instead of the live loader.
 */
export class DemoInsightsSource implements InsightsSource {
  getSnapshot(_today: ISODate) {
    return Promise.resolve(DEMO_SNAPSHOT)
  }
}

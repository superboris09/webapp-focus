import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    // These suites use node:test and run in test:node, not in Vitest.
    exclude: ['src/api/client.test.ts', 'src/modules/**/*.test.ts'],
  },
})

import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // Module and API checks use node:test and run from package.json test:node.
    exclude: ['src/api/**/*.test.ts', 'src/modules/**/*.test.ts'],
  },
})

import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/dashboard/**/*.test.ts', 'src/focus/**/*.test.ts', 'src/identity/**/*.test.ts', 'src/timetable/**/*.test.ts', 'src/study/**/*.test.ts'],
  },
})

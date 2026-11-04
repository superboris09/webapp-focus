import Fastify, { type FastifyInstance } from 'fastify'
import healthRoutes from './modules/health/health.routes.js'

export type BuildAppOptions = {
  logger?: boolean
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: options.logger ?? true,
  })

  await app.register(healthRoutes, { prefix: '/api' })

  return app
}

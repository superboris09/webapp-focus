import { startHttpServer } from './http/server.js'

const host = process.env.HOST ?? '127.0.0.1'
const port = Number(process.env.PORT ?? 3001)

const server = startHttpServer()

server.on('error', (error) => {
  console.error(error)
  process.exit(1)
})

server.listen(port, host, () => {
  console.log(`listening on http://${host}:${port}`)
})

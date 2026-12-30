import type { IncomingMessage } from 'node:http'

import { BodyError } from './request.js'

/** Read a request body up to maxBytes. Used for flashcard workspaces that exceed the JSON cap. */
export function readBytes(req: IncomingMessage, maxBytes: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    let settled = false

    req.on('data', (chunk: Buffer) => {
      if (settled) return
      size += chunk.length
      if (size > maxBytes) {
        settled = true
        reject(new BodyError('too_large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })

    req.on('end', () => {
      if (settled) return
      settled = true
      resolve(Buffer.concat(chunks))
    })

    req.on('error', () => {
      if (settled) return
      settled = true
      reject(new BodyError('invalid_json'))
    })
  })
}

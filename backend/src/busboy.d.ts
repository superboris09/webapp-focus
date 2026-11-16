declare module 'busboy' {
  import type { IncomingHttpHeaders } from 'node:http'
  import type { Readable, Writable } from 'node:stream'

  export interface BusboyFileInfo {
    filename: string
    encoding: string
    mimeType: string
  }

  export interface BusboyFieldInfo {
    nameTruncated: boolean
    valueTruncated: boolean
    encoding: string
    mimeType: string
  }

  export interface BusboyFileStream extends Readable {
    truncated: boolean
  }

  export interface BusboyParser extends Writable {
    on(event: 'file', listener: (name: string, stream: BusboyFileStream, info: BusboyFileInfo) => void): this
    on(event: 'field', listener: (name: string, value: string, info: BusboyFieldInfo) => void): this
    on(event: 'filesLimit' | 'fieldsLimit' | 'partsLimit' | 'close', listener: () => void): this
    on(event: 'error', listener: (error: Error) => void): this
  }

  interface BusboyConfig {
    headers: IncomingHttpHeaders
    defParamCharset?: string
    preservePath?: boolean
    limits?: {
      fieldSize?: number
      fields?: number
      fileSize?: number
      files?: number
      parts?: number
    }
  }

  export default function Busboy(config: BusboyConfig): BusboyParser
}

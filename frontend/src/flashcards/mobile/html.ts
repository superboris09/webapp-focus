export type CardInline =
  | { type: 'text'; text: string; bold: boolean; italic: boolean; underline: boolean; color?: string }
  | { type: 'break' }
  | { type: 'image'; name: string }

export type CardBlock =
  | { type: 'paragraph'; inlines: CardInline[] }
  | { type: 'list'; ordered: boolean; items: CardInline[][] }

export type ParsedCardHtml =
  | { ok: true; blocks: CardBlock[]; text: string; images: string[] }
  | { ok: false; reason: string }

const ALLOWED = new Set(['b', 'strong', 'i', 'em', 'u', 'br', 'div', 'p', 'span', 'font', 'ul', 'ol', 'li', 'img', 'hr'])

type Style = { bold: boolean; italic: boolean; underline: boolean; color?: string }

export function parseCardHtml(input: string): ParsedCardHtml {
  const blocks: CardBlock[] = []
  let inlines: CardInline[] = []
  let list: { ordered: boolean; items: CardInline[][]; current: CardInline[] } | null = null
  const styles: Style[] = [{ bold: false, italic: false, underline: false }]
  const token = /<!--[\s\S]*?-->|<\/([a-zA-Z0-9]+)\s*>|<([a-zA-Z0-9]+)([^<>]*?)(\/?)>|([^<]+)/g
  let match: RegExpExecArray | null

  const currentStyle = () => styles[styles.length - 1] ?? styles[0]!

  const appendText = (value: string) => {
    const text = decodeEntities(value)
    if (text.length === 0) {
      return
    }
    const style = currentStyle()
    const target = list ? list.current : inlines
    target.push({
      type: 'text',
      text,
      bold: style.bold,
      italic: style.italic,
      underline: style.underline,
      color: style.color,
    })
  }

  const appendBreak = () => {
    const target = list ? list.current : inlines
    target.push({ type: 'break' })
  }

  const flushParagraph = () => {
    if (inlines.length === 0) {
      return
    }
    blocks.push({ type: 'paragraph', inlines })
    inlines = []
  }

  while ((match = token.exec(input)) !== null) {
    if (match[0].startsWith('<!--')) {
      continue
    }

    if (match[5] !== undefined) {
      appendText(match[5])
      continue
    }

    if (match[1]) {
      const tag = match[1].toLowerCase()
      if (!ALLOWED.has(tag)) {
        return { ok: false, reason: `Die HTML-Markierung <${tag}> kann nicht zuverlässig dargestellt werden.` }
      }
      if (tag === 'b' || tag === 'strong' || tag === 'i' || tag === 'em' || tag === 'u' || tag === 'span' || tag === 'font') {
        if (styles.length > 1) {
          styles.pop()
        }
      }
      if ((tag === 'ul' || tag === 'ol') && list) {
        blocks.push({ type: 'list', ordered: list.ordered, items: finishList(list) })
        list = null
      }
      if (tag === 'li' && list && list.current.length > 0) {
        list.items.push(list.current)
        list.current = []
      }
      if (tag === 'div' || tag === 'p') {
        if (list) {
          appendBreak()
        } else {
          flushParagraph()
        }
      }
      continue
    }

    const tag = (match[2] ?? '').toLowerCase()
    const closing = match[4] === '/'

    if (!ALLOWED.has(tag)) {
      return { ok: false, reason: `Die HTML-Markierung <${tag}> kann nicht zuverlässig dargestellt werden.` }
    }

    const attributes = readAttributes(match[3] ?? '')

    if (!attributes.ok) {
      return attributes
    }

    if (tag === 'br' || tag === 'hr') {
      appendBreak()
      continue
    }

    if (tag === 'img') {
      const name = attributes.values.src ?? ''
      if (!isSafeImageName(name)) {
        return { ok: false, reason: 'Ein Bildverweis in der Karte ist ungültig.' }
      }
      const target = list ? list.current : inlines
      target.push({ type: 'image', name })
      continue
    }

    if (tag === 'ul' || tag === 'ol') {
      if (list) {
        return { ok: false, reason: 'Verschachtelte Listen können nicht zuverlässig dargestellt werden.' }
      }
      flushParagraph()
      list = { ordered: tag === 'ol', items: [], current: [] }
      continue
    }

    if (tag === 'li') {
      if (!list) {
        return { ok: false, reason: 'Eine Aufzählung in der Karte ist unvollständig.' }
      }
      if (list.current.length > 0) {
        list.items.push(list.current)
        list.current = []
      }
      continue
    }

    if (tag === 'div' || tag === 'p') {
      if (list) {
        appendBreak()
      } else {
        flushParagraph()
      }
      continue
    }

    const style = { ...currentStyle() }
    if (tag === 'b' || tag === 'strong') style.bold = true
    if (tag === 'i' || tag === 'em') style.italic = true
    if (tag === 'u') style.underline = true
    const color = colorFromAttributes(attributes.values)
    if (color) style.color = color
    if (!closing) styles.push(style)
  }

  if (list) {
    blocks.push({ type: 'list', ordered: list.ordered, items: finishList(list) })
  }
  flushParagraph()

  const images = blocks.flatMap((block) =>
    block.type === 'paragraph' ? imageNames(block.inlines) : block.items.flatMap(imageNames)
  )
  const text = visibleText(blocks)

  if (text.length === 0 && images.length === 0) {
    return { ok: false, reason: 'Die Kartenseite ist leer.' }
  }

  return { ok: true, blocks, text, images }
}

function finishList(list: { items: CardInline[][]; current: CardInline[] }): CardInline[][] {
  const items = list.current.length > 0 ? [...list.items, list.current] : list.items
  return items.filter((item) => item.length > 0)
}

function imageNames(inlines: CardInline[]): string[] {
  return inlines.filter((inline): inline is { type: 'image'; name: string } => inline.type === 'image').map((inline) => inline.name)
}

function visibleText(blocks: CardBlock[]): string {
  return blocks
    .map((block) => {
      if (block.type === 'paragraph') {
        return inlineText(block.inlines)
      }

      return block.items
        .map((item, index) => `${block.ordered ? `${index + 1}. ` : '• '}${inlineText(item)}`)
        .join('\n')
    })
    .filter((line) => line.length > 0)
    .join('\n')
    .trim()
}

function inlineText(inlines: CardInline[]): string {
  return inlines
    .map((inline) => (inline.type === 'text' ? inline.text : inline.type === 'break' ? '\n' : ''))
    .join('')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function readAttributes(source: string): { ok: true; values: Record<string, string> } | { ok: false; reason: string } {
  const values: Record<string, string> = {}
  const pattern = /([A-Za-z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g
  let match: RegExpExecArray | null

  while ((match = pattern.exec(source)) !== null) {
    const key = match[1]!.toLowerCase()
    if (key.startsWith('on')) {
      return { ok: false, reason: 'Aktive HTML-Inhalte werden nicht importiert.' }
    }
    values[key] = decodeEntities(match[2] ?? match[3] ?? match[4] ?? '')
  }

  return { ok: true, values }
}

function colorFromAttributes(values: Record<string, string>): string | undefined {
  return normalizeColor(values.color) ?? colorFromStyle(values.style)
}

function colorFromStyle(style: string | undefined): string | undefined {
  if (!style) {
    return undefined
  }

  const match = style.match(/(?:^|;)\s*color\s*:\s*([^;]+)/i)
  return match ? normalizeColor(match[1]!.trim()) : undefined
}

function normalizeColor(value: string | undefined): string | undefined {
  if (!value) {
    return undefined
  }

  if (/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value)) {
    return value
  }

  const rgb = value.match(/^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i)
  if (!rgb) {
    return undefined
  }

  const channels = [rgb[1], rgb[2], rgb[3]].map((channel) => Number(channel))
  if (channels.some((channel) => channel > 255)) {
    return undefined
  }

  return `#${channels.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`
}

export function isSafeImageName(name: string): boolean {
  return /^[A-Za-z0-9._-]{1,180}$/.test(name) && !name.includes('..') && /\.(?:jpg|jpeg|png|gif|webp)$/i.test(name)
}

function decodeEntities(value: string): string {
  let current = value

  for (let pass = 0; pass < 2; pass += 1) {
    current = current.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (entity, body: string) => {
      const name = body.toLowerCase()
      if (name === 'amp') return '&'
      if (name === 'lt') return '<'
      if (name === 'gt') return '>'
      if (name === 'quot') return '"'
      if (name === 'apos') return "'"
      if (name === 'nbsp') return ' '
      const code = name.startsWith('#x') ? Number.parseInt(name.slice(2), 16) : Number.parseInt(name.slice(1), 10)
      return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : entity
    })
  }

  return current
}

// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

const harness = vi.hoisted(() => ({
  canvases: [] as HTMLCanvasElement[],
  lost: new WeakSet<HTMLCanvasElement>(),
  drawThrows: false,
}))

vi.mock('../vendor/img-auto-parallax/webgl', () => ({
  createWebGLRenderer(canvas: HTMLCanvasElement) {
    harness.canvases.push(canvas)
    if (harness.lost.has(canvas)) {
      throw new Error('Could not link the WebGL parallax program.')
    }
    return {
      setDepth() {},
      resize() {},
      draw() {
        if (harness.drawThrows || harness.lost.has(canvas)) throw new Error('The WebGL context was lost.')
      },
      dispose() {
        harness.lost.add(canvas)
      },
    }
  },
}))

vi.mock('../vendor/img-auto-parallax/preprocess', () => ({
  readPrecompiled() {
    return {
      nearness: new Float32Array([1]),
      depthSize: [1, 1] as [number, number],
      rgba: new Uint8ClampedArray(4),
      colourSize: [1, 1] as [number, number],
    }
  },
}))

import { ImgAutoParallaxElement } from '../vendor/img-auto-parallax/element'
import { readParallaxSignals } from './parallaxGate'

class FakeObserver {
  static latest: FakeObserver | undefined
  readonly root = null
  readonly rootMargin = ''
  readonly thresholds = [] as number[]
  callback: IntersectionObserverCallback
  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback
    FakeObserver.latest = this
  }
  observe(): void {
    this.emit(true)
  }
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): IntersectionObserverEntry[] {
    return []
  }
  emit(isIntersecting: boolean): void {
    this.callback([{ isIntersecting } as IntersectionObserverEntry], this as unknown as IntersectionObserver)
  }
}

const frames: FrameRequestCallback[] = []

function installDom() {
  frames.length = 0
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }))
  vi.stubGlobal('IntersectionObserver', FakeObserver)
  vi.stubGlobal('ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  })
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frames.push(callback)
    return frames.length
  })
  vi.stubGlobal('cancelAnimationFrame', () => {})
  Object.defineProperty(HTMLImageElement.prototype, 'complete', { configurable: true, get: () => true })
  Object.defineProperty(HTMLImageElement.prototype, 'naturalWidth', { configurable: true, get: () => 320 })
  Object.defineProperty(HTMLImageElement.prototype, 'naturalHeight', { configurable: true, get: () => 200 })
  const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')
  if (src?.set && src.get) {
    Object.defineProperty(HTMLImageElement.prototype, 'src', {
      configurable: true,
      get() {
        return src.get!.call(this)
      },
      set(value: string) {
        src.set!.call(this, value)
        this.dispatchEvent(new Event('load'))
      },
    })
  }
}

async function flush() {
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
}

function flushFrames(limit = 80) {
  for (let i = 0; i < limit && frames.length > 0; i += 1) {
    const batch = frames.splice(0)
    for (const callback of batch) callback(16)
  }
}

function mount(): ImgAutoParallaxElement {
  const element = document.createElement('img-auto-parallax') as ImgAutoParallaxElement
  element.setAttribute('src', '/photo.webp')
  element.setAttribute('src-depth', '/photo.depth.png')
  element.setAttribute('alt', 'Demo timer')
  element.getBoundingClientRect = () =>
    ({
      width: 320,
      height: 200,
      top: 10,
      left: 10,
      right: 330,
      bottom: 210,
      x: 10,
      y: 10,
      toJSON() {
        return {}
      },
    }) as DOMRect
  document.body.append(element)
  return element
}

describe('parallax canvas re-entry', () => {
  afterEach(() => {
    document.body.replaceChildren()
    harness.canvases.length = 0
    harness.drawThrows = false
    vi.unstubAllGlobals()
  })

  it('starts again on a new canvas after the photo leaves and comes back', async () => {
    installDom()
    if (!customElements.get('img-auto-parallax')) customElements.define('img-auto-parallax', ImgAutoParallaxElement)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const element = mount()
    await flush()
    expect(element.dataset.state).toBe('ready')
    flushFrames()
    expect(harness.canvases).toHaveLength(1)

    FakeObserver.latest?.emit(false)
    expect(element.dataset.state).toBe('static')

    FakeObserver.latest?.emit(true)
    await flush()
    flushFrames()
    expect(element.dataset.state).toBe('ready')
    expect(harness.canvases).toHaveLength(2)
    expect(harness.canvases[1]).not.toBe(harness.canvases[0])
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })

  it('falls back to the plain image when a later paint loses the context', async () => {
    installDom()
    if (!customElements.get('img-auto-parallax')) customElements.define('img-auto-parallax', ImgAutoParallaxElement)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const element = mount()
    await flush()
    expect(element.dataset.state).toBe('ready')

    flushFrames()
    harness.drawThrows = true
    element.dispatchEvent(new PointerEvent('pointermove', { clientX: 40, clientY: 50 }))
    flushFrames(4)
    expect(element.dataset.state).toBe('error')
    expect(element.shadowRoot?.querySelector('img')?.getAttribute('alt')).toBe('Demo timer')
    warn.mockRestore()
  })

  it('stays a plain image when IntersectionObserver is missing', () => {
    installDom()
    vi.stubGlobal('IntersectionObserver', undefined)
    if (!customElements.get('img-auto-parallax')) customElements.define('img-auto-parallax', ImgAutoParallaxElement)
    const element = mount()
    expect(element.dataset.state).toBe('static')
    expect(harness.canvases).toHaveLength(0)
    expect(element.shadowRoot?.querySelector('img')?.getAttribute('alt')).toBe('Demo timer')
  })
})

describe('WebGL probe', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('asks for a real context and refuses one that cannot be created', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = (() => null) as typeof original
    expect(readParallaxSignals().webgl).toBe(false)

    HTMLCanvasElement.prototype.getContext = ((type: string) => (type === 'webgl' ? {} : null)) as typeof original
    expect(readParallaxSignals().webgl).toBe(true)
    HTMLCanvasElement.prototype.getContext = original
  })
})

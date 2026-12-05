import { fitTransform } from './fit'
import { readPrecompiled } from './preprocess'
import { clamp1, easeFactor, parseNumber } from './utils'
import { createWebGLRenderer, type WebGLRenderer } from './webgl'

const STYLE = `
:host { display: block; position: relative; width: 100%; }
img { display: block; width: 100%; height: auto; }
canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  pointer-events: none;
}
:host([data-state="ready"]) canvas { opacity: 1; }
@media (prefers-reduced-motion: reduce) {
  canvas { display: none; }
}
`

/**
 * A small host for the vendored WebGL renderer.
 * It draws the photo from a precomputed depth map and leaves the <img> in place
 * when the effect cannot run. It does not load a depth model.
 */
export class ImgAutoParallaxElement extends HTMLElement {
  static readonly observedAttributes = ['src', 'alt', 'src-depth', 'loading', 'width', 'height', 'disabled', 'strength', 'renderer']

  readonly #img: HTMLImageElement
  #canvas: HTMLCanvasElement
  #renderer: WebGLRenderer | undefined
  #token = 0
  #raf = 0
  #last = 0
  #hover = false
  #targetX = 0
  #targetY = 0
  #currentX = 0
  #currentY = 0
  #reduced = false
  #observer: IntersectionObserver | undefined
  #resize: ResizeObserver | undefined
  #motion: MediaQueryList | undefined
  #visible = false

  constructor() {
    super()
    const root = this.attachShadow({ mode: 'open' })
    const style = document.createElement('style')
    style.textContent = STYLE
    this.#img = document.createElement('img')
    this.#img.alt = ''
    this.#img.decoding = 'async'
    this.#canvas = document.createElement('canvas')
    this.#canvas.setAttribute('aria-hidden', 'true')
    root.append(style, this.#img, this.#canvas)
  }

  connectedCallback(): void {
    this.#copyAttributes()
    this.dataset.state = 'static'
    if (typeof IntersectionObserver === 'undefined') return
    this.#motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    this.#reduced = this.#motion.matches || document.documentElement.classList.contains('reduce-motion')
    this.#motion.addEventListener('change', this.#onMotion)
    this.#observer = new IntersectionObserver((entries) => {
      this.#visible = entries.some((entry) => entry.isIntersecting)
      if (this.#visible) this.#arm()
      else this.#hibernate()
    })
    this.#observer.observe(this)
    if (typeof ResizeObserver !== 'undefined') {
      this.#resize = new ResizeObserver(() => this.#paint())
      this.#resize.observe(this)
    }
    this.addEventListener('pointermove', this.#onPointer)
    this.addEventListener('pointerleave', this.#onLeave)
    window.addEventListener('scroll', this.#onScroll, { passive: true })
  }

  disconnectedCallback(): void {
    this.#token += 1
    this.#observer?.disconnect()
    this.#resize?.disconnect()
    this.#motion?.removeEventListener('change', this.#onMotion)
    this.removeEventListener('pointermove', this.#onPointer)
    this.removeEventListener('pointerleave', this.#onLeave)
    window.removeEventListener('scroll', this.#onScroll)
    this.#stop()
    this.#release()
  }

  attributeChangedCallback(name: string): void {
    if (!this.isConnected) return
    if (name === 'src' || name === 'alt' || name === 'loading' || name === 'width' || name === 'height') this.#copyAttributes()
    if (name === 'src' || name === 'src-depth' || name === 'disabled' || name === 'renderer') this.#arm()
  }

  #copyAttributes(): void {
    const src = this.getAttribute('src')
    if (src) this.#img.src = src
    else this.#img.removeAttribute('src')
    this.#img.alt = this.getAttribute('alt') ?? ''
    const width = this.getAttribute('width')
    const height = this.getAttribute('height')
    if (width) this.#img.width = Number(width)
    if (height) this.#img.height = Number(height)
    const loading = this.getAttribute('loading')
    if (loading) this.#img.loading = loading === 'lazy' ? 'lazy' : 'eager'
  }

  #quiet(): boolean {
    return this.#reduced || this.hasAttribute('disabled') || this.getAttribute('renderer') === 'static'
  }

  #onMotion = (): void => {
    this.#reduced = this.#motion?.matches === true || document.documentElement.classList.contains('reduce-motion')
    if (this.#quiet()) this.#hibernate()
    else this.#arm()
  }

  #arm(): void {
    if (!this.isConnected || !this.#visible || this.#quiet()) {
      if (this.#quiet()) this.#hibernate()
      return
    }
    if (this.#renderer && this.dataset.state === 'ready') return
    const token = ++this.#token
    void this.#start(token)
  }

  async #start(token: number): Promise<void> {
    const depth = this.getAttribute('src-depth')
    if (!this.#img.getAttribute('src') || !depth) {
      this.dataset.state = 'static'
      return
    }
    this.dataset.state = 'loading'
    try {
      await waitForImage(this.#img)
      if (!this.#current(token)) return
      const depthImage = await loadImage(new URL(depth, document.baseURI).href)
      if (!this.#current(token)) return
      const frame = readPrecompiled(this.#img, depthImage)
      this.#release()
      // dispose() drops the WebGL context for good. A canvas that already lost
      // its context cannot link a new program, so each visit gets a new canvas.
      const canvas = this.#replaceCanvas()
      const renderer = createWebGLRenderer(canvas)
      if (!this.#current(token)) {
        renderer.dispose()
        return
      }
      renderer.setDepth(frame)
      this.#renderer = renderer
      this.#paint()
      if (this.dataset.state === 'error') return
      this.dataset.state = 'ready'
      this.#sampleScroll()
    } catch (error) {
      if (!this.#current(token)) return
      this.#release()
      this.dataset.state = 'error'
      console.warn('[img-auto-parallax] showing a plain image.', error)
    }
  }

  #current(token: number): boolean {
    return token === this.#token && this.isConnected && this.#visible && !this.#quiet()
  }

  #hibernate(): void {
    this.#token += 1
    this.#stop()
    this.#release()
    if (this.dataset.state === 'ready' || this.dataset.state === 'loading') this.dataset.state = 'static'
  }

  #release(): void {
    const renderer = this.#renderer
    this.#renderer = undefined
    try {
      renderer?.dispose()
    } catch {
      /* A lost context has nothing left to free. */
    }
  }

  /** Swap in a canvas that has never owned a WebGL context. */
  #replaceCanvas(): HTMLCanvasElement {
    const canvas = this.#canvas.cloneNode(false) as HTMLCanvasElement
    this.#canvas.replaceWith(canvas)
    this.#canvas = canvas
    return canvas
  }

  #stop(): void {
    if (this.#raf) cancelAnimationFrame(this.#raf)
    this.#raf = 0
    this.#last = 0
  }

  #onPointer = (event: PointerEvent): void => {
    if (this.#quiet() || this.dataset.state !== 'ready') return
    const rect = this.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    this.#hover = true
    this.#targetX = clamp1(((event.clientX - rect.left) / rect.width) * 2 - 1)
    this.#targetY = clamp1(((event.clientY - rect.top) / rect.height) * 2 - 1)
    this.#kick()
  }

  #onLeave = (): void => {
    this.#hover = false
    this.#sampleScroll()
  }

  #onScroll = (): void => {
    if (this.#hover || this.dataset.state !== 'ready') return
    this.#sampleScroll()
  }

  #sampleScroll(): void {
    if (this.#quiet()) return
    const rect = this.getBoundingClientRect()
    const view = window.innerHeight || 1
    const center = (rect.top + rect.height / 2) / view
    this.#targetX = 0
    this.#targetY = clamp1((0.5 - center) * 1.2)
    this.#kick()
  }

  #kick(): void {
    if (this.#raf || this.dataset.state !== 'ready') return
    this.#last = 0
    this.#raf = requestAnimationFrame(this.#tick)
  }

  #tick = (now: number): void => {
    this.#raf = 0
    if (this.dataset.state !== 'ready' || this.#quiet()) return
    const dt = this.#last === 0 ? 0.016 : Math.min(0.05, (now - this.#last) / 1000)
    this.#last = now
    const factor = easeFactor(dt, 150)
    this.#currentX += (this.#targetX - this.#currentX) * factor
    this.#currentY += (this.#targetY - this.#currentY) * factor
    this.#paint()
    if (this.dataset.state !== 'ready') return
    const settled = Math.abs(this.#targetX - this.#currentX) < 0.004 && Math.abs(this.#targetY - this.#currentY) < 0.004
    if (!settled) this.#raf = requestAnimationFrame(this.#tick)
    else this.#last = 0
  }

  #paint(): void {
    const renderer = this.#renderer
    if (!renderer || this.#img.naturalWidth === 0) return
    const rect = this.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    try {
      const strength = parseNumber(this.getAttribute('strength'), 0.035, 0, 0.2)
      renderer.resize([rect.width, rect.height])
      renderer.draw({
        pointer: [this.#currentX, this.#currentY],
        strength,
        focus: 0.5,
        depthView: false,
        fit: fitTransform('cover', [rect.width, rect.height], [this.#img.naturalWidth, this.#img.naturalHeight]),
      })
    } catch (error) {
      this.#stop()
      this.#release()
      this.dataset.state = 'error'
      console.warn('[img-auto-parallax] showing a plain image.', error)
    }
  }
}

function waitForImage(img: HTMLImageElement): Promise<void> {
  if (img.complete && img.naturalWidth > 0) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const done = () => {
      img.removeEventListener('load', onLoad)
      img.removeEventListener('error', onError)
    }
    const onLoad = () => {
      done()
      resolve()
    }
    const onError = () => {
      done()
      reject(new Error('[img-auto-parallax] the photo did not load.'))
    }
    img.addEventListener('load', onLoad)
    img.addEventListener('error', onError)
  })
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`[img-auto-parallax] the depth map did not load: ${url}`))
    img.src = url
  })
}

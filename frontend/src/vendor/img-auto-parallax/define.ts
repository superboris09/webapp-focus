import { ImgAutoParallaxElement } from './element'

export function defineImgAutoParallax(): void {
  if (customElements.get('img-auto-parallax')) return
  customElements.define('img-auto-parallax', ImgAutoParallaxElement)
}

defineImgAutoParallax()

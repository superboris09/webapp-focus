import { describe, expect, it } from 'vitest'
import defineSource from '../vendor/img-auto-parallax/define.ts?raw'
import depthMapSource from '../vendor/img-auto-parallax/depth-map.ts?raw'
import elementSource from '../vendor/img-auto-parallax/element.ts?raw'
import fitSource from '../vendor/img-auto-parallax/fit.ts?raw'
import modelsSource from '../vendor/img-auto-parallax/models.ts?raw'
import preprocessSource from '../vendor/img-auto-parallax/preprocess.ts?raw'
import storageSource from '../vendor/img-auto-parallax/storage.ts?raw'
import utilsSource from '../vendor/img-auto-parallax/utils.ts?raw'
import webglSource from '../vendor/img-auto-parallax/webgl.ts?raw'
import { FEATURE_MENU } from '../dashboard/dashboardHub'
import { FEATURE_COPY, describeFeatures } from './featureCopy'
import { FEATURE_IMAGES } from './featureImages'
import { loadParallax, parallaxAllowed, type ParallaxSignals } from './parallaxGate'

const readyDevice: ParallaxSignals = {
  reducedMotion: false,
  saveData: false,
  deviceMemory: 8,
  hardwareConcurrency: 8,
  webgl: true,
}

describe('homepage feature copy', () => {
  it('describes every menu row and does not invent features', () => {
    expect(Object.keys(FEATURE_COPY).sort()).toEqual(FEATURE_MENU.map((item) => item.id).sort())
    const described = describeFeatures()
    expect(described.map((item) => item.id)).toEqual(FEATURE_MENU.map((item) => item.id))
  })

  it('gives working features a picture description and marks locked ones as not built', () => {
    for (const feature of describeFeatures()) {
      const menu = FEATURE_MENU.find((item) => item.id === feature.id)
      expect(menu).toBeTruthy()
      if (feature.comingSoon) {
        expect(menu?.available).toBe(false)
        expect(feature.href).toBe('')
        expect(feature.alt).toBeNull()
        expect(feature.summary.toLowerCase()).toContain('not built')
      } else {
        expect(menu?.available).toBe(true)
        expect(feature.href).toBe(menu?.href)
        if (FEATURE_IMAGES[feature.id]) expect(feature.alt && feature.alt.length > 20).toBe(true)
        else expect(feature.alt).toBeNull()
        if (feature.id === 'timetable') expect(feature.summary).toContain('flashcard')
        expect(feature.summary.toLowerCase()).not.toContain('not built')
        if (feature.id === 'notes') {
          expect(feature.summary).toContain('Word')
          expect(feature.summary).toContain('PowerPoint')
        }
      }
    }
  })
})

describe('parallax fallback', () => {
  it('allows the effect on an ordinary device', () => {
    expect(parallaxAllowed(readyDevice)).toBe(true)
  })

  it('stays a plain image when motion should be reduced', () => {
    expect(parallaxAllowed({ ...readyDevice, reducedMotion: true })).toBe(false)
  })

  it('stays a plain image when data saver is on', () => {
    expect(parallaxAllowed({ ...readyDevice, saveData: true })).toBe(false)
  })

  it('stays a plain image on a low-power device', () => {
    expect(parallaxAllowed({ ...readyDevice, deviceMemory: 2 })).toBe(false)
    expect(parallaxAllowed({ ...readyDevice, deviceMemory: 1 })).toBe(false)
    expect(parallaxAllowed({ ...readyDevice, hardwareConcurrency: 2 })).toBe(false)
    expect(parallaxAllowed({ ...readyDevice, hardwareConcurrency: 1 })).toBe(false)
  })

  it('does not treat a missing memory report as low power', () => {
    expect(parallaxAllowed({ ...readyDevice, deviceMemory: null, hardwareConcurrency: null })).toBe(true)
  })

  it('stays a plain image when WebGL is missing', () => {
    expect(parallaxAllowed({ ...readyDevice, webgl: false })).toBe(false)
  })

  it('stays a plain image when the parallax module fails to load', async () => {
    await expect(loadParallax(() => Promise.reject(new Error('missing')))).resolves.toBe(false)
    await expect(loadParallax(() => Promise.resolve({ ok: true }))).resolves.toBe(true)
  })
})

describe('vendored parallax sources', () => {
  it('does not reference a remote model, a CDN, or ONNX Runtime', () => {
    const text = [
      defineSource,
      depthMapSource,
      elementSource,
      fitSource,
      modelsSource,
      preprocessSource,
      storageSource,
      utilsSource,
      webglSource,
    ].join('\n')
    expect(text).not.toMatch(/huggingface|vgpu\.sh|onnxruntime|jsdelivr|cdn\.|\.onnx/i)
    expect(text).not.toMatch(/https?:\/\//)
  })
})

// @vitest-environment jsdom
import { act, createElement, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import FeatureBoundary from './FeatureBoundary'

function Boom({ fail }: { fail: boolean }) {
  if (fail) throw new Error('feature failed')
  return createElement('p', null, 'feature ok')
}

describe('FeatureBoundary', () => {
  let root: Root | null = null
  let host: HTMLDivElement | null = null

  afterEach(() => {
    act(() => {
      root?.unmount()
    })
    host?.remove()
    root = null
    host = null
  })

  function render(node: ReactNode) {
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    act(() => {
      root?.render(node)
    })
    return host
  }

  it('keeps a sibling feature on screen when one child throws', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const view = render(
      createElement(
        'div',
        null,
        createElement(FeatureBoundary, { fallback: createElement('p', null, 'notes failed'), children: createElement(Boom, { fail: true }) }),
        createElement('p', null, 'timer still here'),
      ),
    )
    expect(view.textContent).toContain('notes failed')
    expect(view.textContent).toContain('timer still here')
    spy.mockRestore()
  })

  it('recovers when resetKey changes', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    act(() => {
      root?.render(
        createElement(FeatureBoundary, { resetKey: '/notes', fallback: createElement('p', null, 'failed'), children: createElement(Boom, { fail: true }) }),
      )
    })
    expect(host.textContent).toContain('failed')
    act(() => {
      root?.render(
        createElement(FeatureBoundary, { resetKey: '/dashboard', fallback: createElement('p', null, 'failed'), children: createElement(Boom, { fail: false }) }),
      )
    })
    expect(host.textContent).toContain('feature ok')
    spy.mockRestore()
  })
})

// @vitest-environment jsdom
import { createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { resetLanguageForTests } from '../i18n/language'
import LanguageChoice from './LanguageChoice'

async function renderChoice() {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root: Root = createRoot(container)
  await act(async () => {
    root.render(createElement(LanguageChoice))
  })
  return {
    container,
    cleanup() {
      act(() => {
        root.unmount()
      })
      container.remove()
    },
  }
}

beforeEach(() => {
  localStorage.clear()
  resetLanguageForTests('en')
})

afterEach(() => {
  localStorage.clear()
  resetLanguageForTests('en')
})

describe('language choice', () => {
  it('opens a language list when the language control is pressed', async () => {
    const view = await renderChoice()
    expect(view.container.querySelector('[role="listbox"]')).toBeNull()
    expect(view.container.querySelector('[role="switch"]')).toBeNull()

    const button = view.container.querySelector('.language-choice-button')
    expect(button?.textContent).toContain('Language')
    expect(button?.textContent).toContain('English')

    await act(async () => {
      button?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })

    const list = view.container.querySelector('[role="listbox"]')
    expect(list).toBeTruthy()
    expect(list?.textContent).toContain('English')
    expect(list?.textContent).toContain('German')

    const german = [...view.container.querySelectorAll('[role="option"]')].find((option) => option.textContent === 'German')
    await act(async () => {
      german?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })

    expect(document.documentElement.lang).toBe('de')
    expect(view.container.querySelector('[role="listbox"]')).toBeNull()
    expect(view.container.querySelector('.language-choice-button')?.textContent).toContain('Deutsch')
    view.cleanup()
  })
})

// @vitest-environment jsdom
import { createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { resetLanguageForTests } from '../i18n/language'
import { LanguageProvider } from '../i18n/LanguageProvider'
import ThemeSwitcher from './ThemeSwitcher'

async function renderApp(path: string) {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root: Root = createRoot(container)
  await act(async () => {
    root.render(
      createElement(MemoryRouter, { initialEntries: [path] }, createElement(LanguageProvider, null, createElement(ThemeSwitcher))),
    )
  })
  return { container, root }
}

beforeEach(() => {
  localStorage.clear()
  resetLanguageForTests('en')
  document.documentElement.dataset.skin = 'dragon'
})

afterEach(() => {
  localStorage.clear()
  resetLanguageForTests('en')
})

describe('theme switcher', () => {
  it('opens from the bottom-right control and switches from dragon to classic', async () => {
    const { container, root } = await renderApp('/login')
    const fab = container.querySelector('.theme-switcher-fab') as HTMLButtonElement
    expect(fab).toBeTruthy()
    expect(fab.getAttribute('aria-label')).toBe('Change theme')

    await act(async () => {
      fab.click()
    })
    const labels = [...container.querySelectorAll('.theme-switcher-option')].map((node) => node.textContent)
    expect(labels).toEqual(['Dragon', 'Particle', 'Classic'])
    const classic = [...container.querySelectorAll('.theme-switcher-option')].find((node) => node.textContent === 'Classic') as HTMLButtonElement
    expect(classic).toBeTruthy()
    await act(async () => {
      classic.click()
    })
    expect(localStorage.getItem('focus-skin')).toBe('classic')
    expect(document.documentElement.dataset.skin).toBe('classic')

    await act(async () => {
      fab.click()
    })
    const particle = [...container.querySelectorAll('.theme-switcher-option')].find((node) => node.textContent === 'Particle') as HTMLButtonElement
    expect(particle).toBeTruthy()
    await act(async () => {
      particle.click()
    })
    expect(localStorage.getItem('focus-skin')).toBe('particle')
    expect(document.documentElement.dataset.skin).toBe('particle')

    await act(async () => {
      root.unmount()
    })
    container.remove()
  })
})

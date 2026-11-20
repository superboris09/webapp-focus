// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { renderMarkdown } from './renderMarkdown'

describe('note markdown sanitising', () => {
  it('keeps the formatting a note uses', () => {
    const html = renderMarkdown(
      [
        '# Heading',
        '',
        '## Next',
        '',
        '### Detail',
        '',
        'A **bold** and *italic* note with `code`.',
        '',
        '- one',
        '- two',
        '',
        '1. first',
        '',
        '> quote',
        '',
        '---',
        '',
        'line one  ',
        'line two',
        '',
        '```',
        'const answer = 1',
        '```',
        '',
        '[site](https://example.com/path)',
        '',
        '[mail](mailto:hello@example.com)',
      ].join('\n'),
    )

    expect(html).toContain('<h1>Heading</h1>')
    expect(html).toContain('<h2>Next</h2>')
    expect(html).toContain('<h3>Detail</h3>')
    expect(html).toContain('<strong>bold</strong>')
    expect(html).toContain('<em>italic</em>')
    expect(html).toContain('<code>code</code>')
    expect(html).toContain('<ul>')
    expect(html).toContain('<li>one</li>')
    expect(html).toContain('<ol>')
    expect(html).toContain('<li>first</li>')
    expect(html).toContain('<blockquote>')
    expect(html).toContain('<p>quote</p>')
    expect(html).toContain('<hr>')
    expect(html).toContain('<br>')
    expect(html).toContain('<pre><code>const answer = 1')
    expect(html).toContain('<a href="https://example.com/path" rel="noopener noreferrer" target="_blank">site</a>')
    expect(html).toContain('<a href="mailto:hello@example.com" rel="noopener noreferrer" target="_blank">mail</a>')
  })

  it('strips script tags, including their text', () => {
    const html = renderMarkdown('<script>alert(1)</script>Kept')

    expect(html.toLowerCase()).not.toContain('<script')
    expect(html).not.toContain('alert(1)')
    expect(html).toContain('Kept')
  })

  it('strips on* event handlers and javascript: addresses', () => {
    const html = renderMarkdown(
      [
        '<img src=x onerror="alert(1)">',
        '',
        '<p onclick="alert(1)" onmouseover="alert(2)">plain</p>',
        '',
        '<a href="https://example.com" onclick="alert(1)">ok</a>',
        '',
        '[click](javascript:alert(1))',
        '',
        '<a href="JavaScript:alert(1)">caps</a>',
        '',
        '<a href="data:text/html,x">data</a>',
      ].join('\n'),
    )

    const lower = html.toLowerCase()
    expect(lower).not.toContain('<img')
    expect(lower).not.toContain('onerror')
    expect(lower).not.toContain('onclick')
    expect(lower).not.toContain('onmouseover')
    expect(lower).not.toContain('javascript:')
    expect(lower).not.toContain('data:')
    expect(html).toContain('plain')
    expect(html).toContain('<a href="https://example.com" rel="noopener noreferrer" target="_blank">ok</a>')
    expect(html).toContain('<a rel="noopener noreferrer" target="_blank">click</a>')
    expect(html).toContain('<a rel="noopener noreferrer" target="_blank">caps</a>')
    expect(html).toContain('<a rel="noopener noreferrer" target="_blank">data</a>')
  })

  it('drops a link address that hides a textarea breakout', () => {
    // CVE-2025-15599: DOMPurify 3.2.6 kept "</textarea>" inside an allowed
    // attribute. Notes are not shown inside a textarea, and that address
    // must still not survive.
    const html = renderMarkdown(
      '<a href="https://example.com/</textarea><img src=x onerror=alert(1)>">click</a>',
    )

    const lower = html.toLowerCase()
    expect(lower).not.toContain('</textarea')
    expect(lower).not.toContain('onerror')
    expect(lower).not.toContain('<img')
    expect(lower).not.toContain('href=')
    expect(html).toContain('<a rel="noopener noreferrer" target="_blank">click</a>')
  })
})

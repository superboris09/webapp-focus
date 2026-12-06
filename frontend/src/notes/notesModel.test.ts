import { afterEach, describe, expect, it, vi } from 'vitest'
import { documentTitle, notesViewerTitle } from '../shell/documentTitle'
import {
  CHART_Y_MAX,
  DISCORD_COPIED,
  FALLBACK_TIMEZONE,
  HEARTBEAT_INTERVAL_MS,
  IDLE_LIMIT_MS,
  MAX_FILE_BYTES,
  MAX_FILES_PER_UPLOAD,
  browserTimeZone,
  cardPercent,
  creditedSeconds,
  deleteNotesCopy,
  emptyWeekPoints,
  extensionOf,
  gmailShareUrl,
  highWaterPercent,
  imagePercent,
  mapWeekSeries,
  pagedPercent,
  partitionUpload,
  scrollPercent,
  seriesFromStudyWeek,
  shareExpiryLabel,
  studyRecordingActive,
  studyWeekPath,
  telegramShareUrl,
  timeZoneOrFallback,
  updateSelection,
  uploadErrorMessage,
  viewerKind,
  weekHasStudy,
  whatsAppShareUrl,
  type StudyWeek,
} from './notesModel'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('reading progress', () => {
  it('starts a paged document at round(100/N) and reaches 100 only on the last page', () => {
    expect(pagedPercent(0, 12)).toBe(0)
    expect(pagedPercent(1, 12)).toBe(Math.round(100 / 12))
    expect(pagedPercent(9, 12)).toBe(Math.round((100 * 9) / 12))
    expect(pagedPercent(11, 12)).toBeLessThan(100)
    expect(pagedPercent(12, 12)).toBe(100)
    expect(pagedPercent(1, 1)).toBe(100)
    expect(pagedPercent(4, 0)).toBe(0)
    expect(pagedPercent(-1, 8)).toBe(0)
  })

  it('turns scroll ratio into a percent and treats the end as read', () => {
    expect(scrollPercent(0)).toBe(0)
    expect(scrollPercent(0.5)).toBe(50)
    expect(scrollPercent(0.97)).toBe(97)
    expect(scrollPercent(0.99)).toBe(100)
    expect(scrollPercent(1)).toBe(100)
    expect(scrollPercent(Number.NaN)).toBe(0)
    expect(scrollPercent(-0.2)).toBe(0)
  })

  it('marks an image read only after it loads, and never lowers the high-water mark', () => {
    expect(imagePercent(false)).toBe(0)
    expect(imagePercent(true)).toBe(100)
    expect(highWaterPercent(72, 40)).toBe(72)
    expect(highWaterPercent(72, 80)).toBe(80)
    expect(cardPercent({ percent: 40, maxPercent: 72 })).toBe(72)
    expect(cardPercent(null)).toBe(0)
  })
})

describe('upload accept filter', () => {
  it('accepts the spec extensions and rejects everything else', () => {
    expect(extensionOf('lecture-03.DOCX')).toBe('docx')
    expect(extensionOf('notes/week.md')).toBe('md')
    expect(extensionOf('archive.tar.gz')).toBe('gz')
    expect(extensionOf('.pdf')).toBe('')

    const files = [
      { name: 'slides.pptx', size: 100 },
      { name: 'photo.JPEG', size: MAX_FILE_BYTES },
      { name: 'sheet.numbers', size: 20 },
      { name: 'virus.exe', size: 10 },
      { name: 'page.html', size: 10 },
      { name: 'huge.pdf', size: MAX_FILE_BYTES + 1 },
    ]
    const { accepted, rejected } = partitionUpload(files)
    expect(accepted.map((file) => file.name)).toEqual(['slides.pptx', 'photo.JPEG', 'sheet.numbers'])
    expect(rejected).toEqual([
      { name: 'virus.exe', error: 'unsupported_type' },
      { name: 'page.html', error: 'unsupported_type' },
      { name: 'huge.pdf', error: 'too_large' },
    ])
  })

  it('stops after 20 files and maps each error code to a friendly line', () => {
    const files = Array.from({ length: MAX_FILES_PER_UPLOAD + 2 }, (_, index) => ({
      name: `note-${index}.txt`,
      size: 12,
    }))
    const { accepted, rejected } = partitionUpload(files)
    expect(accepted).toHaveLength(MAX_FILES_PER_UPLOAD)
    expect(rejected.map((error) => error.error)).toEqual(['too_many_files', 'too_many_files'])
    expect(uploadErrorMessage('unsupported_type')).toMatch(/not supported/i)
    expect(uploadErrorMessage('too_large')).toMatch(/25 MB/)
    expect(uploadErrorMessage('quota_exceeded')).toMatch(/storage/i)
    expect(uploadErrorMessage('too_many_files')).toMatch(/20/)
    expect(uploadErrorMessage('image_too_large')).toMatch(/too large to open/i)
    expect(uploadErrorMessage('mystery')).toMatch(/not uploaded/i)
  })
})

describe('study week series', () => {
  const week: StudyWeek = {
    weekStart: '2026-11-09',
    timezone: 'Europe/Berlin',
    yMax: 10,
    yStep: 2,
    days: [
      { date: '2026-11-09', weekday: 'Mon', viewerHours: 1.5, lastWeekViewerHours: 0.75 },
      { date: '2026-11-10', weekday: 'Tue', viewerHours: 0, lastWeekViewerHours: 1 },
      { date: '2026-11-11', weekday: 'Wed', viewerHours: 12.25, lastWeekViewerHours: 0 },
      { date: '2026-11-13', weekday: 'Fri', viewerHours: 4, lastWeekViewerHours: 0 },
      { date: '2026-11-15', weekday: 'Sun', viewerHours: 10, lastWeekViewerHours: 2 },
    ],
  }

  it('maps Monday through Sunday, clips above 10 hours, and fills missing days', () => {
    const points = seriesFromStudyWeek(week)
    expect(points.map((point) => point.weekday)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])
    expect(points.map((point) => point.hours)).toEqual([1.5, 0, 12.25, 0, 4, 0, 10])
    expect(points.map((point) => point.plotHours)).toEqual([1.5, 0, CHART_Y_MAX, 0, 4, 0, 10])
    expect(points[2]?.clipped).toBe(true)
    expect(points[6]?.clipped).toBe(false)
    expect(points[2]?.date).toBe('2026-11-11')
    expect(weekHasStudy(points)).toBe(true)
    expect(weekHasStudy(mapWeekSeries([]))).toBe(false)
  })

  it('reads last week viewer hours for the grey chart line', () => {
    const previous = seriesFromStudyWeek(week, 'lastWeekViewerHours')
    expect(previous.map((point) => point.hours)).toEqual([0.75, 1, 0, 0, 0, 0, 2])
  })

  it('builds an empty Monday-Sunday week in the requested timezone', () => {
    const points = emptyWeekPoints(new Date('2026-11-11T07:00:00.000Z'), 'Europe/Berlin')
    expect(points.map((point) => point.weekday)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])
    expect(points.map((point) => point.date)).toEqual([
      '2026-11-09',
      '2026-11-10',
      '2026-11-11',
      '2026-11-12',
      '2026-11-13',
      '2026-11-14',
      '2026-11-15',
    ])
    expect(points.every((point) => point.hours === 0 && !point.clipped)).toBe(true)
  })

  it('sends the browser timezone and falls back to Europe/Berlin when it is missing', () => {
    expect(timeZoneOrFallback('')).toBe(FALLBACK_TIMEZONE)
    expect(timeZoneOrFallback('   ')).toBe(FALLBACK_TIMEZONE)
    expect(timeZoneOrFallback('Not/AZone')).toBe(FALLBACK_TIMEZONE)
    expect(timeZoneOrFallback('America/New_York')).toBe('America/New_York')
    expect(studyWeekPath('America/New_York')).toBe('/api/notes/study-week?week=current&tz=America%2FNew_York')
    expect(studyWeekPath('')).toBe(`/api/notes/study-week?week=current&tz=${encodeURIComponent(FALLBACK_TIMEZONE)}`)

    const format = Intl.DateTimeFormat
    vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(((locales?: Intl.LocalesArgument, options?: Intl.DateTimeFormatOptions) => {
      const real = new format(locales, options)
      return Object.assign(real, {
        resolvedOptions: () => ({ ...real.resolvedOptions(), timeZone: '' }),
      })
    }) as typeof Intl.DateTimeFormat)
    expect(browserTimeZone()).toBe(FALLBACK_TIMEZONE)
  })
})

describe('share URL builders', () => {
  const url = 'https://focus.example/share/n/token'
  const name = 'lecture 03.pdf'

  it('builds WhatsApp, Gmail, and Telegram links and a Discord confirmation', () => {
    expect(whatsAppShareUrl(url)).toBe(`https://wa.me/?text=${encodeURIComponent(url)}`)
    expect(whatsAppShareUrl(url, name)).toBe(`https://wa.me/?text=${encodeURIComponent(`${name} ${url}`)}`)

    const gmail = new URL(gmailShareUrl(url, name))
    expect(gmail.origin + gmail.pathname).toBe('https://mail.google.com/mail/')
    expect(gmail.searchParams.get('view')).toBe('cm')
    expect(gmail.searchParams.get('fs')).toBe('1')
    expect(gmail.searchParams.get('su')).toBe(name)
    expect(gmail.searchParams.get('body')).toBe(url)

    const telegram = new URL(telegramShareUrl(url, name))
    expect(telegram.origin + telegram.pathname).toBe('https://t.me/share/url')
    expect(telegram.searchParams.get('url')).toBe(url)
    expect(telegram.searchParams.get('text')).toBe(name)
    expect(telegramShareUrl(url)).not.toContain('text=')

    expect(DISCORD_COPIED).toBe('Link copied — paste it in Discord.')
  })

  it('formats the server expiry and does not invent a seven-day phrase', () => {
    const label = shareExpiryLabel('2026-11-18T08:00:00.000Z', 'en-GB', 'UTC')
    expect(label).toBe('Expires 18 Nov 2026, 08:00')
    expect(label?.toLowerCase()).not.toContain('7 day')
    expect(shareExpiryLabel('not-a-date')).toBeNull()
  })
})

describe('viewer helpers', () => {
  it('picks a viewer and credits only the active slice', () => {
    expect(viewerKind({ ext: 'png', previewPdfAvailable: false })).toBe('image')
    expect(viewerKind({ ext: 'md', previewPdfAvailable: false })).toBe('markdown')
    expect(viewerKind({ ext: 'pdf', previewPdfAvailable: false })).toBe('pdf')
    expect(viewerKind({ ext: 'docx', previewPdfAvailable: true })).toBe('pdf')
    expect(viewerKind({ ext: 'pages', previewPdfAvailable: false })).toBe('unavailable')

    const started = 1_000
    expect(creditedSeconds(started, started, started + 15_000)).toBe(15)
    expect(creditedSeconds(started, started + 5_000, started + IDLE_LIMIT_MS + 5_000)).toBe(5)
    expect(studyRecordingActive(false, started, started + 1_000)).toBe(false)
    expect(studyRecordingActive(true, started, started + IDLE_LIMIT_MS)).toBe(false)
    expect(studyRecordingActive(true, started, started + HEARTBEAT_INTERVAL_MS)).toBe(true)
  })

  it('selects with click, shift range, and toggle', () => {
    const ids = ['a', 'b', 'c', 'd']
    const replaced = updateSelection(ids, ['a'], 'a', 'c', 'replace')
    expect(replaced).toEqual({ selected: ['c'], anchorId: 'c' })
    const range = updateSelection(ids, replaced.selected, replaced.anchorId, 'a', 'range')
    expect(range.selected).toEqual(['a', 'b', 'c'])
    expect(range.anchorId).toBe('c')
    const toggled = updateSelection(ids, range.selected, range.anchorId, 'b', 'toggle')
    expect(toggled.selected).toEqual(['a', 'c'])
    expect(deleteNotesCopy(3).title).toBe('Delete 3 notes?')
    expect(deleteNotesCopy(1).confirm).toBe('Delete 1 note')
  })
})

describe('notes titles', () => {
  it('names the library, a document, and a share link', () => {
    expect(documentTitle('/notes')).toBe('Notes · Focus')
    expect(documentTitle('/notes/d/doc-1')).toBe('Notes · Focus')
    expect(documentTitle('/notes/d/')).toBe('Notes · Focus')
    expect(documentTitle('/share/n/token')).toBe('Shared note · Focus')
    expect(documentTitle('/share/n/')).toBe('Shared note · Focus')
    expect(documentTitle('/notesomething')).toBe('Page not found · Focus')
    expect(notesViewerTitle('lecture-03.docx')).toBe('lecture-03.docx · Notes · Focus')
    expect(notesViewerTitle('  ')).toBe('Notes · Focus')
  })
})

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { parseStudyLinkId, readStudyLink, resolvedNoteLink } from './study-link.js'

const MODULE = '00000000-0000-4000-8000-0000000000aa'
const TASK = '00000000-0000-4000-8000-0000000000bb'

describe('study link parsing', () => {
  it('treats a missing or blank id as unlinked', () => {
    assert.deepEqual(parseStudyLinkId(undefined), { ok: true, id: null })
    assert.deepEqual(parseStudyLinkId(null), { ok: true, id: null })
    assert.deepEqual(parseStudyLinkId(''), { ok: true, id: null })
    assert.deepEqual(readStudyLink({}), { ok: true, present: false, link: { moduleId: null, taskId: null } })
  })

  it('accepts a UUID and rejects another shape', () => {
    assert.deepEqual(parseStudyLinkId(MODULE.toUpperCase()), { ok: true, id: MODULE })
    assert.equal(parseStudyLinkId('biology').ok, false)
    assert.equal(readStudyLink({ moduleId: 'nope' }).ok, false)
  })

  it('lets a note keep its own link ahead of the topic', () => {
    assert.deepEqual(
      resolvedNoteLink({ moduleId: MODULE, taskId: TASK, topicModuleId: 'other', topicTaskId: null }),
      { moduleId: MODULE, taskId: TASK },
    )
    assert.deepEqual(
      resolvedNoteLink({ moduleId: null, taskId: null, topicModuleId: MODULE, topicTaskId: TASK }),
      { moduleId: MODULE, taskId: TASK },
    )
    assert.deepEqual(resolvedNoteLink({}), { moduleId: null, taskId: null })
  })
})

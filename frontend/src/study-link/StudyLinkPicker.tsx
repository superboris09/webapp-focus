import { useEffect, useMemo, useState } from 'react'
import { useI18n } from '../i18n'
import { loadTimetableFacts, type TimetableFacts } from '../insights/data/timetableFacts'
import { emptyActivityDocument } from '../timetable/learning-activity/types'
import { EMPTY_STUDY_LINK, studyLinkOptions, tasksForModule, type StudyLinkValue } from './options'
import './studyLink.css'

type Props = {
  id: string
  value: StudyLinkValue
  onChange: (value: StudyLinkValue) => void
  disabled?: boolean
  legend?: string
}

export default function StudyLinkPicker({ id, value, onChange, disabled, legend }: Props) {
  const { t } = useI18n()
  const [facts, setFacts] = useState<TimetableFacts>(() => ({ modules: [], activity: emptyActivityDocument() }))
  useEffect(() => {
    let active = true
    void loadTimetableFacts().then((next) => {
      if (active) setFacts(next)
    })
    return () => {
      active = false
    }
  }, [])
  const options = useMemo(() => studyLinkOptions(facts), [facts])
  const tasks = tasksForModule(options.tasks, value.moduleId)
  const empty = options.modules.length === 0 && options.tasks.length === 0

  return (
    <fieldset className="study-link" disabled={disabled}>
      <legend>{legend ?? t('timetable.studyLink.legend')}</legend>
      {empty ? (
        <p className="study-link-empty">{t('timetable.studyLink.empty')}</p>
      ) : (
        <div className="study-link-fields">
          <label htmlFor={`${id}-module`}>
            {t('timetable.studyLink.subject')}
            <select
              id={`${id}-module`}
              value={value.moduleId ?? ''}
              onChange={(event) => {
                const moduleId = event.target.value || null
                const stillFits = value.taskId
                  ? options.tasks.some((task) => task.id === value.taskId && (!moduleId || task.moduleId === moduleId))
                  : false
                onChange({ moduleId, taskId: stillFits ? value.taskId : null })
              }}
            >
              <option value="">{t('timetable.studyLink.general')}</option>
              {options.modules.map((module) => (
                <option key={module.id} value={module.id}>
                  {module.name}
                </option>
              ))}
            </select>
          </label>
          <label htmlFor={`${id}-task`}>
            {t('timetable.studyLink.task')}
            <select
              id={`${id}-task`}
              value={value.taskId ?? ''}
              onChange={(event) => {
                const taskId = event.target.value || null
                const task = options.tasks.find((item) => item.id === taskId)
                onChange({
                  moduleId: task?.moduleId ?? value.moduleId,
                  taskId,
                })
              }}
            >
              <option value="">{t('timetable.studyLink.noTask')}</option>
              {tasks.map((task) => (
                <option key={task.id} value={task.id}>
                  {task.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
    </fieldset>
  )
}

export { EMPTY_STUDY_LINK }

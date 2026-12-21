import { useMemo } from 'react'
import { EMPTY_STUDY_LINK, studyLinkOptions, tasksForModule, type StudyLinkValue } from './options'
import './studyLink.css'

type Props = {
  id: string
  value: StudyLinkValue
  onChange: (value: StudyLinkValue) => void
  disabled?: boolean
  legend?: string
}

export default function StudyLinkPicker({ id, value, onChange, disabled, legend = 'Subject and task' }: Props) {
  const options = useMemo(() => studyLinkOptions(), [])
  const tasks = tasksForModule(options.tasks, value.moduleId)
  const empty = options.modules.length === 0 && options.tasks.length === 0

  return (
    <fieldset className="study-link" disabled={disabled}>
      <legend>{legend}</legend>
      {empty ? (
        <p className="study-link-empty">General / No task linked. Add a subject in the timetable to connect this.</p>
      ) : (
        <div className="study-link-fields">
          <label htmlFor={`${id}-module`}>
            Subject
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
              <option value="">General / No task linked</option>
              {options.modules.map((module) => (
                <option key={module.id} value={module.id}>
                  {module.name}
                </option>
              ))}
            </select>
          </label>
          <label htmlFor={`${id}-task`}>
            Task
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
              <option value="">No task linked</option>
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

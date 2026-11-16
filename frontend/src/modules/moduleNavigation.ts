export type ModuleNavigation = {
  overview: string
  create: string
  detail: (id: string) => string
  edit: (id: string) => string
}

function moduleNavigation(overview: string, modules: string): ModuleNavigation {
  const detail = (id: string) => `${modules}/${encodeURIComponent(id)}`
  return { overview, create: `${modules}/new`, detail, edit: id => `${detail(id)}/edit` }
}

export const demoModuleNavigation = moduleNavigation('/demo/modules', '/demo/modules')
export const timetableModuleNavigation = moduleNavigation('/timetable/modules', '/timetable/modules')

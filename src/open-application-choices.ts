export interface OpenApplicationChoice {
  name: string
  executablePath: string
  uri: string | null
  windowTitle: string
  processId: number
  windowHandle: string
  iconDataUrl: string | null
  tabTitles: string[]
  tabCaptureError: string | null
}

export function getOpenApplicationIdentity(application: OpenApplicationChoice) {
  const windowHandle = application.windowHandle.trim()
  if (windowHandle) return `window:${application.processId}:${windowHandle}`

  const uri = application.uri?.trim().toLowerCase()
  if (uri) return `uri:${uri}`

  const executablePath = application.executablePath.trim().toLowerCase()
  if (executablePath) return `path:${executablePath}`

  return `name:${application.name.trim().toLowerCase()}`
}

export function getOpenApplicationChoices(
  applications: OpenApplicationChoice[],
): OpenApplicationChoice[] {
  const uniqueApplications = new Map<string, OpenApplicationChoice>()

  for (const application of applications) {
    if (!application.name.trim()) continue
    const identity = getOpenApplicationIdentity(application)
    const existing = uniqueApplications.get(identity)
    if (!existing || (!existing.iconDataUrl && application.iconDataUrl)) {
      uniqueApplications.set(identity, application)
    }
  }

  return [...uniqueApplications.values()].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
      || a.windowTitle.localeCompare(b.windowTitle, undefined, { sensitivity: 'base' })
      || a.processId - b.processId
      || a.windowHandle.localeCompare(b.windowHandle, undefined, { numeric: true }),
  )
}

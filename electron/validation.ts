export const WINDOWS_PACKAGED_APP_URI_PREFIX = 'workspacebuddy-appx:'

export function getWindowsPackagedApplicationId(value: string): string | null {
  const match = value.match(/^workspacebuddy-appx:([a-z0-9._-]+![a-z0-9._-]+)$/i)
  return match?.[1] ?? null
}

export function isValidWebsiteUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

export function isValidApplicationUri(value: string): boolean {
  if (value.startsWith(WINDOWS_PACKAGED_APP_URI_PREFIX)) {
    return getWindowsPackagedApplicationId(value) !== null
  }
  return /^[a-z][a-z0-9+.-]*:/i.test(value)
}

export function isValidScheduleTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
}

export function parseLaunchArguments(value: string): string[] {
  const matches = value.match(/(?:[^\s"]+|"[^"]*")+/g) ?? []
  return matches.map((argument) => argument.replace(/^"|"$/g, ''))
}

export function normalizeDuplicateKey(kind: string, pathOrUrl: string): string {
  return `${kind.toLowerCase()}::${pathOrUrl.trim().toLowerCase()}`
}

export function validateBackupSnapshot(value: unknown): {
  workspaces: unknown[]
  applications: unknown[]
  resources: unknown[]
  schedules: unknown[]
} {
  if (!value || typeof value !== 'object') throw new Error('Invalid backup JSON')
  const backup = value as {
    format?: unknown
    version?: unknown
    workspaces?: unknown
    applications?: unknown
    resources?: unknown
    schedules?: unknown
  }
  if (backup.format !== 'workspace-buddy') throw new Error('Unsupported backup format')
  if (backup.version !== 1) throw new Error('Unsupported backup version')
  if (!Array.isArray(backup.workspaces) || !Array.isArray(backup.applications) ||
    !Array.isArray(backup.resources) || !Array.isArray(backup.schedules)) {
    throw new Error('Backup is missing required data')
  }
  return {
    workspaces: backup.workspaces,
    applications: backup.applications,
    resources: backup.resources,
    schedules: backup.schedules,
  }
}

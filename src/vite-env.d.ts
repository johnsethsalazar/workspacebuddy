/// <reference types="vite/client" />

interface WorkspaceBuddyApi {
  getDashboard: () => Promise<{
    workspaces: Array<{ id: number; name: string; updatedAt: string }>
    statistics: {
      workspaces: number
      applications: number
      resources: number
      launches: number
    }
  }>
  getPlatform: () => Promise<string>
  applications: {
    list: () => Promise<ApplicationRecord[]>
    discover: () => Promise<ApplicationRecord[]>
    create: (input: ApplicationInput) => Promise<ApplicationRecord>
    update: (id: number, application: ApplicationInput) => Promise<ApplicationRecord>
    setFavorite: (id: number, favorite: boolean) => Promise<ApplicationRecord>
    remove: (id: number) => Promise<void>
    pickExecutable: () => Promise<string | null>
    pickFolder: () => Promise<string | null>
    launch: (id: number) => Promise<{ success: boolean; message: string }>
  }
  workspaces: {
    list: () => Promise<WorkspaceRecord[]>
    create: (input: WorkspaceInput) => Promise<WorkspaceRecord>
    update: (id: number, input: WorkspaceInput) => Promise<WorkspaceRecord>
    remove: (id: number) => Promise<void>
    setFavorite: (id: number, favorite: boolean) => Promise<WorkspaceRecord>
    replaceResources: (id: number, resources: WorkspaceResourceInput[]) => Promise<WorkspaceRecord>
    launch: (id: number) => Promise<{ success: boolean; message: string; launched: number; failed: number }>
  }
  resources: {
    list: () => Promise<SavedResource[]>
    create: (input: SavedResourceInput) => Promise<SavedResource>
    update: (id: number, input: SavedResourceInput) => Promise<SavedResource>
    remove: (id: number) => Promise<void>
    setFavorite: (id: number, favorite: boolean) => Promise<SavedResource>
    pickFile: () => Promise<string | null>
    pickFolder: () => Promise<string | null>
    launch: (id: number) => Promise<{ success: boolean; message: string }>
  }
  productivity: {
    history: () => Promise<LaunchHistoryRecord[]>
    clearHistory: () => Promise<void>
    getShortcut: () => Promise<string>
    setShortcut: (shortcut: string) => Promise<string>
    getLaunchOnStartup: () => Promise<boolean>
    setLaunchOnStartup: (enabled: boolean) => Promise<void>
    templates: () => Promise<WorkspaceTemplate[]>
    createTemplate: (input: WorkspaceTemplateInput) => Promise<WorkspaceTemplate>
    createFromTemplate: (id: number) => Promise<WorkspaceRecord>
    getWorkspaceNotes: (id: number) => Promise<string>
    setWorkspaceNotes: (id: number, notes: string) => Promise<WorkspaceRecord>
  }
  onQuickLaunchOpen: (callback: () => void) => () => void
  onWorkspaceLaunchRequest: (callback: (id: number) => void) => () => void
  schedules: {
    list: () => Promise<WorkspaceSchedule[]>
    save: (input: WorkspaceScheduleInput) => Promise<WorkspaceSchedule>
    remove: (id: number) => Promise<void>
  }
  backup: {
    create: () => Promise<AdvancedOperationResult>
    restore: () => Promise<AdvancedOperationResult>
  }
  workspacesTransfer: {
    export: (id: number) => Promise<AdvancedOperationResult>
    import: () => Promise<AdvancedOperationResult & { workspace?: WorkspaceRecord }>
  }
  insights: {
    get: () => Promise<LaunchInsights>
  }
  portable: {
    get: () => Promise<boolean>
    set: (enabled: boolean) => Promise<void>
  }
  openApps: {
    list: () => Promise<OpenApplication[]>
    activate: (input: { processId: number; windowHandle: string; tabIndex?: number; tabTitle?: string }) =>
      Promise<{ success: boolean; message: string }>
    saveWorkspace: (name: string, applications: OpenApplication[]) => Promise<WorkspaceRecord>
  }
}

interface OpenApplication {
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

interface WorkspaceSchedule {
  id: number
  workspaceId: number
  workspaceName: string
  enabled: boolean
  time: string
  days: number[]
  lastRunAt: string | null
  createdAt: string
  updatedAt: string
}

interface WorkspaceScheduleInput {
  workspaceId: number
  enabled: boolean
  time: string
  days: number[]
}

interface AdvancedOperationResult {
  success: boolean
  canceled: boolean
  message: string
  filePath?: string
}

interface LaunchInsights {
  applications: Array<{ id: number; name: string; launchCount: number; lastLaunchedAt: string | null }>
  workspaces: Array<{ id: number | null; name: string; launchCount: number }>
  trend: Array<{ day: string; launches: number }>
  totalLaunches: number
  failedLaunches: number
  successRate: number
}

interface LaunchHistoryRecord {
  id: number
  resourceType: 'application' | 'workspace'
  resourceName: string
  resourceId: number | null
  status: 'success' | 'failed'
  launchedAt: string
  errorMessage: string | null
}

interface WorkspaceTemplateInput {
  name: string
  description: string
  category: string
  color: string
  payload: string
}

interface WorkspaceTemplate extends WorkspaceTemplateInput {
  id: number
  builtIn: boolean
  createdAt: string
  updatedAt: string
}

interface SavedResource {
  id: number
  name: string
  kind: 'website' | 'file' | 'folder' | 'script' | 'other'
  pathOrUrl: string
  description: string
  category: string
  tags: string
  favorite: boolean
  browser: string | null
  isAvailable: boolean
  createdAt: string
  updatedAt: string
}

interface SavedResourceInput {
  name: string
  kind: SavedResource['kind']
  pathOrUrl: string
  description?: string
  category?: string
  tags?: string
  favorite?: boolean
  browser?: string | null
}

interface WorkspaceResource {
  id: number
  applicationId: number | null
  kind: 'application' | 'website' | 'file' | 'folder' | 'script'
  name: string
  pathOrUrl: string | null
  groupName: string
  position: number
  launchDelayMs: number
  arguments: string
  workingDirectory: string | null
  capturedWindowId: string | null
  capturedWindowTitle: string | null
  capturedTabTitles: string[]
  capturedTabCaptureError: string | null
  isAvailable: boolean
}

interface WorkspaceResourceInput {
  applicationId?: number
  kind: WorkspaceResource['kind']
  name: string
  pathOrUrl?: string
  groupName?: string
  position: number
  launchDelayMs?: number
  arguments?: string
  workingDirectory?: string
  capturedWindowId?: string
  capturedWindowTitle?: string
  capturedTabTitles?: string[]
  capturedTabCaptureError?: string
}

interface WorkspaceRecord {
  id: number
  name: string
  description: string
  color: string
  category: string
  tags: string
  favorite: boolean
  launchMode: 'sequential' | 'parallel'
  launchDelayMs: number
  createdAt: string
  updatedAt: string
  resources: WorkspaceResource[]
}

interface WorkspaceInput {
  name: string
  description?: string
  color?: string
  category?: string
  tags?: string
  favorite?: boolean
  launchMode?: 'sequential' | 'parallel'
  launchDelayMs?: number
}

interface ApplicationRecord {
  id: number
  name: string
  executablePath: string | null
  uri: string | null
  publisher: string | null
  description: string
  category: string
  tags: string
  arguments: string
  workingDirectory: string | null
  favorite: boolean
  lastLaunchedAt: string | null
  launchCount: number
  source: string
  isAvailable: boolean
  iconDataUrl: string | null
  createdAt: string
  updatedAt: string
}

interface ApplicationInput {
  name: string
  executablePath?: string | null
  uri?: string | null
  publisher?: string | null
  description?: string
  category?: string
  tags?: string
  arguments?: string
  workingDirectory?: string | null
  favorite?: boolean
  source?: string
  iconDataUrl?: string | null
}

interface Window {
  workspaceBuddy: WorkspaceBuddyApi
}

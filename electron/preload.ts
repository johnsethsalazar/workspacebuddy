import { contextBridge, ipcRenderer } from 'electron'

export interface ElectronApi {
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

export interface OpenApplication {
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

export interface WorkspaceSchedule {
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

export interface WorkspaceScheduleInput {
  workspaceId: number
  enabled: boolean
  time: string
  days: number[]
}

export interface AdvancedOperationResult {
  success: boolean
  canceled: boolean
  message: string
  filePath?: string
}

export interface LaunchInsights {
  applications: Array<{ id: number; name: string; launchCount: number; lastLaunchedAt: string | null }>
  workspaces: Array<{ id: number | null; name: string; launchCount: number }>
  trend: Array<{ day: string; launches: number }>
  totalLaunches: number
  failedLaunches: number
  successRate: number
}

export interface LaunchHistoryRecord {
  id: number
  resourceType: 'application' | 'workspace'
  resourceName: string
  resourceId: number | null
  status: 'success' | 'failed'
  launchedAt: string
  errorMessage: string | null
}

export interface WorkspaceTemplateInput {
  name: string
  description: string
  category: string
  color: string
  payload: string
}

export interface WorkspaceTemplate extends WorkspaceTemplateInput {
  id: number
  builtIn: boolean
  createdAt: string
  updatedAt: string
}

export interface SavedResource {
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

export interface SavedResourceInput {
  name: string
  kind: SavedResource['kind']
  pathOrUrl: string
  description?: string
  category?: string
  tags?: string
  favorite?: boolean
  browser?: string | null
}

export interface WorkspaceResource {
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

export interface WorkspaceResourceInput {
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

export interface WorkspaceRecord {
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

export interface WorkspaceInput {
  name: string
  description?: string
  color?: string
  category?: string
  tags?: string
  favorite?: boolean
  launchMode?: 'sequential' | 'parallel'
  launchDelayMs?: number
}

export interface ApplicationRecord {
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

export interface ApplicationInput {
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

const api: ElectronApi = {
  getDashboard: () => ipcRenderer.invoke('dashboard:get'),
  getPlatform: () => ipcRenderer.invoke('system:get-platform'),
  applications: {
    list: () => ipcRenderer.invoke('applications:list'),
    discover: () => ipcRenderer.invoke('applications:discover'),
    create: (input) => ipcRenderer.invoke('applications:create', input),
    update: (id, application) => ipcRenderer.invoke('applications:update', { id, application }),
    setFavorite: (id, favorite) => ipcRenderer.invoke('applications:favorite', { id, favorite }),
    remove: (id) => ipcRenderer.invoke('applications:remove', { id }),
    pickExecutable: () => ipcRenderer.invoke('applications:pick-executable'),
    pickFolder: () => ipcRenderer.invoke('applications:pick-folder'),
    launch: (id) => ipcRenderer.invoke('applications:launch', { id }),
  },
  workspaces: {
    list: () => ipcRenderer.invoke('workspaces:list'),
    create: (input) => ipcRenderer.invoke('workspaces:create', input),
    update: (id, input) => ipcRenderer.invoke('workspaces:update', { id, input }),
    remove: (id) => ipcRenderer.invoke('workspaces:remove', { id }),
    setFavorite: (id, favorite) => ipcRenderer.invoke('workspaces:favorite', { id, favorite }),
    replaceResources: (id, resources) => ipcRenderer.invoke('workspaces:resources', { id, resources }),
    launch: (id) => ipcRenderer.invoke('workspaces:launch', { id }),
  },
  resources: {
    list: () => ipcRenderer.invoke('resources:list'),
    create: (input) => ipcRenderer.invoke('resources:create', input),
    update: (id, input) => ipcRenderer.invoke('resources:update', { id, input }),
    remove: (id) => ipcRenderer.invoke('resources:remove', { id }),
    setFavorite: (id, favorite) => ipcRenderer.invoke('resources:favorite', { id, favorite }),
    pickFile: () => ipcRenderer.invoke('resources:pick-file'),
    pickFolder: () => ipcRenderer.invoke('resources:pick-folder'),
    launch: (id) => ipcRenderer.invoke('resources:launch', { id }),
  },
  productivity: {
    history: () => ipcRenderer.invoke('productivity:history'),
    clearHistory: () => ipcRenderer.invoke('productivity:clear-history'),
    getShortcut: () => ipcRenderer.invoke('productivity:get-shortcut'),
    setShortcut: (shortcut) => ipcRenderer.invoke('productivity:set-shortcut', { shortcut }),
    getLaunchOnStartup: () => ipcRenderer.invoke('productivity:get-launch-on-startup'),
    setLaunchOnStartup: (enabled) => ipcRenderer.invoke('productivity:set-launch-on-startup', { enabled }),
    templates: () => ipcRenderer.invoke('productivity:templates'),
    createTemplate: (input) => ipcRenderer.invoke('productivity:create-template', input),
    createFromTemplate: (id) => ipcRenderer.invoke('productivity:create-from-template', { id }),
    getWorkspaceNotes: (id) => ipcRenderer.invoke('productivity:workspace-notes-get', { id }),
    setWorkspaceNotes: (id, notes) => ipcRenderer.invoke('productivity:workspace-notes-set', { id, notes }),
  },
  onQuickLaunchOpen: (callback) => {
    const listener = () => callback()
    ipcRenderer.on('quick-launch:open', listener)
    return () => ipcRenderer.removeListener('quick-launch:open', listener)
  },
  onWorkspaceLaunchRequest: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, id: unknown) => {
      if (typeof id === 'number' && Number.isInteger(id) && id > 0) callback(id)
    }
    ipcRenderer.on('workspace-launch:open', listener)
    return () => ipcRenderer.removeListener('workspace-launch:open', listener)
  },
  schedules: {
    list: () => ipcRenderer.invoke('schedules:list'),
    save: (input) => ipcRenderer.invoke('schedules:save', input),
    remove: (id) => ipcRenderer.invoke('schedules:remove', { id }),
  },
  backup: {
    create: () => ipcRenderer.invoke('backup:create'),
    restore: () => ipcRenderer.invoke('backup:restore'),
  },
  workspacesTransfer: {
    export: (id) => ipcRenderer.invoke('workspaces:export', { id }),
    import: () => ipcRenderer.invoke('workspaces:import'),
  },
  insights: {
    get: () => ipcRenderer.invoke('insights:get'),
  },
  portable: {
    get: () => ipcRenderer.invoke('portable:get'),
    set: (enabled) => ipcRenderer.invoke('portable:set', { enabled }),
  },
  openApps: {
    list: () => ipcRenderer.invoke('open-apps:list'),
    activate: (input) => ipcRenderer.invoke('open-apps:activate', input),
    saveWorkspace: (name, applications) =>
      ipcRenderer.invoke('open-apps:save-workspace', { name, applications }),
  },
}

contextBridge.exposeInMainWorld('workspaceBuddy', api)

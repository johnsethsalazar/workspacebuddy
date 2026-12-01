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
}

contextBridge.exposeInMainWorld('workspaceBuddy', api)

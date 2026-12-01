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
}

contextBridge.exposeInMainWorld('workspaceBuddy', api)

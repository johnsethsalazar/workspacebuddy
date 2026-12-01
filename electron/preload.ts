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
}

const api: ElectronApi = {
  getDashboard: () => ipcRenderer.invoke('dashboard:get'),
  getPlatform: () => ipcRenderer.invoke('system:get-platform'),
}

contextBridge.exposeInMainWorld('workspaceBuddy', api)

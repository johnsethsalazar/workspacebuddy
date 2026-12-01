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
}

interface Window {
  workspaceBuddy: WorkspaceBuddyApi
}

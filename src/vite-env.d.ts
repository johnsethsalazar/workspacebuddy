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

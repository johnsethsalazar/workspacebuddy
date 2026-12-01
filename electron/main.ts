import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { spawn } from 'node:child_process'
import path from 'node:path'
import fs from 'node:fs'
import { DatabaseService, WorkspaceResource } from './database'
import { discoverApplications } from './application-discovery'

let mainWindow: BrowserWindow | null = null
let database: DatabaseService | null = null

function isValidDashboardRequest(event: Electron.IpcMainInvokeEvent) {
  return event.senderFrame?.url.startsWith(
    process.env.VITE_DEV_SERVER_URL ?? 'file://',
  )
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 920,
    minHeight: 620,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#111318',
      symbolColor: '#d7d9df',
      height: 36,
    },
    backgroundColor: '#111318',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  if (process.env.VITE_DEV_SERVER_URL) {
    void mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL)
  } else {
    void mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
  }

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

app.whenReady().then(() => {
  database = new DatabaseService()

  ipcMain.handle('dashboard:get', (event) => {
    if (!isValidDashboardRequest(event)) {
      throw new Error('Invalid IPC sender')
    }
    return database?.getDashboard()
  })

  ipcMain.handle('system:get-platform', (event) => {
    if (!isValidDashboardRequest(event)) {
      throw new Error('Invalid IPC sender')
    }
    return process.platform
  })

  ipcMain.handle('applications:list', (event) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    return database?.listApplications() ?? []
  })

  ipcMain.handle('applications:discover', async (event) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    const applications = await discoverApplications()
    for (const application of applications) {
      database?.upsertApplication(application)
    }
    return database?.listApplications() ?? []
  })

  ipcMain.handle('applications:create', (event, input: unknown) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    if (!input || typeof input !== 'object') throw new Error('Invalid application input')
    return database?.upsertApplication(input as Parameters<DatabaseService['upsertApplication']>[0])
  })

  ipcMain.handle('applications:update', (event, payload: unknown) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    if (!payload || typeof payload !== 'object') throw new Error('Invalid application input')
    const value = payload as { id: number; application: Parameters<DatabaseService['updateApplication']>[1] }
    if (!Number.isInteger(value.id) || value.id < 1) throw new Error('Invalid application ID')
    return database?.updateApplication(value.id, value.application)
  })

  ipcMain.handle('applications:favorite', (event, payload: unknown) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    const value = payload as { id: number; favorite: boolean }
    if (!Number.isInteger(value.id) || typeof value.favorite !== 'boolean') {
      throw new Error('Invalid favorite request')
    }
    return database?.setApplicationFavorite(value.id, value.favorite)
  })

  ipcMain.handle('applications:remove', (event, payload: unknown) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    const value = payload as { id: number }
    if (!Number.isInteger(value.id) || value.id < 1) throw new Error('Invalid application ID')
    database?.removeApplication(value.id)
  })

  ipcMain.handle('applications:pick-executable', async (event) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    if (!mainWindow) throw new Error('Application window is unavailable')
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Add executable',
      properties: ['openFile'],
      filters: [
        { name: 'Programs and scripts', extensions: ['exe', 'com', 'bat', 'cmd', 'lnk', 'ps1'] },
        { name: 'All files', extensions: ['*'] },
      ],
    })
    return result.canceled ? null : result.filePaths[0]
  })

  ipcMain.handle('applications:pick-folder', async (event) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    if (!mainWindow) throw new Error('Application window is unavailable')
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Select working directory',
      properties: ['openDirectory'],
    })
    return result.canceled ? null : result.filePaths[0]
  })

  ipcMain.handle('applications:launch', async (event, payload: unknown) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    const value = payload as { id: number }
    if (!Number.isInteger(value?.id) || value.id < 1) throw new Error('Invalid application ID')
    const application = database?.getApplication(value.id)
    if (!application) throw new Error('Application not found')

    try {
      if (application.executablePath) {
        if (!fs.existsSync(application.executablePath)) {
          throw new Error('Executable path is no longer available')
        }
        if (/\.ps1$/i.test(application.executablePath)) {
          throw new Error('PowerShell scripts require explicit approval in a later release')
        }
        const args = application.arguments
          ? application.arguments.match(/(?:[^\s"]+|"[^"]*")+/g)?.map((arg) => arg.replace(/^"|"$/g, '')) ?? []
          : []
        await new Promise<void>((resolve, reject) => {
          const child = spawn(application.executablePath!, args, {
            cwd: application.workingDirectory && fs.existsSync(application.workingDirectory)
              ? application.workingDirectory
              : undefined,
            detached: true,
            stdio: 'ignore',
            windowsHide: false,
          })
          child.once('error', reject)
          child.once('spawn', () => {
            child.unref()
            resolve()
          })
        })
      } else if (application.uri) {
        const uriAllowed = /^[a-z][a-z0-9+.-]*:/i.test(application.uri)
        if (!uriAllowed) throw new Error('Application URI is invalid')
        await shell.openExternal(application.uri)
      } else {
        throw new Error('Application has no executable or URI')
      }
      database?.recordLaunch(application.id, 'success')
      return { success: true, message: `${application.name} launched` }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Launch failed'
      database?.recordLaunch(application.id, 'failed', message)
      return { success: false, message }
    }
  })

  ipcMain.handle('workspaces:list', (event) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    return database?.listWorkspaces() ?? []
  })

  ipcMain.handle('workspaces:create', (event, input: unknown) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    if (!input || typeof input !== 'object') throw new Error('Invalid workspace input')
    return database?.upsertWorkspace(input as Parameters<DatabaseService['upsertWorkspace']>[0])
  })

  ipcMain.handle('workspaces:update', (event, payload: unknown) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    if (!payload || typeof payload !== 'object') throw new Error('Invalid workspace input')
    const value = payload as { id: number; input: Parameters<DatabaseService['updateWorkspace']>[1] }
    if (!Number.isInteger(value.id) || value.id < 1) throw new Error('Invalid workspace ID')
    return database?.updateWorkspace(value.id, value.input)
  })

  ipcMain.handle('workspaces:remove', (event, payload: unknown) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    const value = payload as { id: number }
    if (!Number.isInteger(value.id) || value.id < 1) throw new Error('Invalid workspace ID')
    database?.removeWorkspace(value.id)
  })

  ipcMain.handle('workspaces:favorite', (event, payload: unknown) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    const value = payload as { id: number; favorite: boolean }
    if (!Number.isInteger(value.id) || typeof value.favorite !== 'boolean') {
      throw new Error('Invalid workspace favorite request')
    }
    return database?.setWorkspaceFavorite(value.id, value.favorite)
  })

  ipcMain.handle('workspaces:resources', (event, payload: unknown) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    if (!payload || typeof payload !== 'object') throw new Error('Invalid workspace resource input')
    const value = payload as {
      id: number
      resources: Parameters<DatabaseService['replaceWorkspaceResources']>[1]
    }
    if (!Number.isInteger(value.id) || value.id < 1 || !Array.isArray(value.resources)) {
      throw new Error('Invalid workspace resources')
    }
    return database?.replaceWorkspaceResources(value.id, value.resources)
  })

  ipcMain.handle('workspaces:launch', async (event, payload: unknown) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    const value = payload as { id: number }
    if (!Number.isInteger(value?.id) || value.id < 1) throw new Error('Invalid workspace ID')
    const workspace = database?.getWorkspace(value.id)
    if (!workspace) throw new Error('Workspace not found')

    let launched = 0
    let failed = 0
    const launchResource = async (resource: WorkspaceResource) => {
      try {
        if (resource.applicationId) {
          const application = database?.getApplication(resource.applicationId)
          if (!application) throw new Error('Application is no longer in the library')
          if (!application.isAvailable) throw new Error('Application path is unavailable')
          if (application.executablePath) {
            if (/\.ps1$/i.test(application.executablePath)) {
              throw new Error('PowerShell scripts require explicit approval')
            }
            const args = application.arguments
              ? application.arguments.match(/(?:[^\s"]+|"[^"]*")+/g)?.map((arg) => arg.replace(/^"|"$/g, '')) ?? []
              : []
            await new Promise<void>((resolve, reject) => {
              const child = spawn(application.executablePath!, args, {
                cwd: application.workingDirectory && fs.existsSync(application.workingDirectory)
                  ? application.workingDirectory
                  : undefined,
                detached: true,
                stdio: 'ignore',
                windowsHide: false,
              })
              child.once('error', reject)
              child.once('spawn', () => {
                child.unref()
                resolve()
              })
            })
            database?.recordLaunch(application.id, 'success')
          } else if (application.uri) {
            if (!/^[a-z][a-z0-9+.-]*:/i.test(application.uri)) {
              throw new Error('Application URI is invalid')
            }
            await shell.openExternal(application.uri)
            database?.recordLaunch(application.id, 'success')
          } else {
            throw new Error('Application has no launch target')
          }
        } else if (resource.kind === 'website') {
          if (!resource.pathOrUrl || !/^https?:\/\//i.test(resource.pathOrUrl)) {
            throw new Error('Website URL is invalid')
          }
          await shell.openExternal(resource.pathOrUrl)
        } else if (resource.pathOrUrl) {
          if (!fs.existsSync(resource.pathOrUrl)) throw new Error('File or folder is unavailable')
          await shell.openPath(resource.pathOrUrl)
        } else {
          throw new Error('Resource has no launch target')
        }
        launched += 1
        return
      } catch (error) {
        failed += 1
        const message = error instanceof Error ? error.message : 'Launch failed'
        database?.recordLaunchHistory('application', resource.applicationId, 'failed', message)
      }
    }

    const availableResources = workspace.resources.filter((resource) => resource.isAvailable)
    if (workspace.launchMode === 'parallel') {
      await Promise.all(availableResources.map((resource) => launchResource(resource)))
    } else {
      for (const resource of availableResources) {
        await launchResource(resource)
        if (workspace.launchDelayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, workspace.launchDelayMs))
        }
        if (resource.launchDelayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, resource.launchDelayMs))
        }
      }
    }

    failed += workspace.resources.length - availableResources.length
    database?.recordWorkspaceLaunch(
      workspace.id,
      failed === 0 ? 'success' : 'failed',
      failed > 0 ? `${failed} resource(s) could not be launched` : undefined,
    )
    return {
      success: failed === 0,
      launched,
      failed,
      message: failed === 0
        ? `${workspace.name} launched ${launched} resource(s)`
        : `${workspace.name}: ${launched} launched, ${failed} failed`,
    }
  })

  ipcMain.handle('resources:list', (event) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    return database?.listResources() ?? []
  })

  ipcMain.handle('resources:create', (event, input: unknown) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    if (!input || typeof input !== 'object') throw new Error('Invalid resource input')
    return database?.upsertResource(input as Parameters<DatabaseService['upsertResource']>[0])
  })

  ipcMain.handle('resources:update', (event, payload: unknown) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    if (!payload || typeof payload !== 'object') throw new Error('Invalid resource input')
    const value = payload as { id: number; input: Parameters<DatabaseService['updateResource']>[1] }
    if (!Number.isInteger(value.id) || value.id < 1) throw new Error('Invalid resource ID')
    return database?.updateResource(value.id, value.input)
  })

  ipcMain.handle('resources:remove', (event, payload: unknown) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    const value = payload as { id: number }
    if (!Number.isInteger(value.id) || value.id < 1) throw new Error('Invalid resource ID')
    database?.removeResource(value.id)
  })

  ipcMain.handle('resources:favorite', (event, payload: unknown) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    const value = payload as { id: number; favorite: boolean }
    if (!Number.isInteger(value.id) || typeof value.favorite !== 'boolean') {
      throw new Error('Invalid resource favorite request')
    }
    return database?.setResourceFavorite(value.id, value.favorite)
  })

  ipcMain.handle('resources:pick-file', async (event) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    if (!mainWindow) throw new Error('Application window is unavailable')
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Select file or document',
      properties: ['openFile'],
    })
    return result.canceled ? null : result.filePaths[0]
  })

  ipcMain.handle('resources:pick-folder', async (event) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    if (!mainWindow) throw new Error('Application window is unavailable')
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Select folder',
      properties: ['openDirectory'],
    })
    return result.canceled ? null : result.filePaths[0]
  })

  ipcMain.handle('resources:launch', async (event, payload: unknown) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    const value = payload as { id: number }
    if (!Number.isInteger(value?.id) || value.id < 1) throw new Error('Invalid resource ID')
    const resource = database?.listResources().find((item) => item.id === value.id)
    if (!resource) throw new Error('Resource not found')

    try {
      if (resource.kind === 'website') {
        if (!/^https?:\/\//i.test(resource.pathOrUrl)) {
          throw new Error('Website URL must use HTTP or HTTPS')
        }
        await shell.openExternal(resource.pathOrUrl)
      } else {
        if (!fs.existsSync(resource.pathOrUrl)) {
          throw new Error('Saved path is no longer available')
        }
        if (resource.kind === 'script' && /\.ps1$/i.test(resource.pathOrUrl)) {
          throw new Error('PowerShell scripts require explicit approval')
        }
        await shell.openPath(resource.pathOrUrl)
      }
      database?.recordLaunchHistory('application', null, 'success')
      return { success: true, message: `${resource.name} opened` }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to open resource'
      database?.recordLaunchHistory('application', null, 'failed', message)
      return { success: false, message }
    }
  })

  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('before-quit', () => {
  database?.close()
})

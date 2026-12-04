import { app, BrowserWindow, dialog, globalShortcut, ipcMain, Menu, nativeImage, shell, Tray } from 'electron'
import { spawn } from 'node:child_process'
import path from 'node:path'
import fs from 'node:fs'
import { ApplicationRecord, DatabaseService, WorkspaceResource } from './database'
import { discoverApplications, discoverPackagedApplications } from './application-discovery'
import {
  isValidApplicationUri,
  isValidWebsiteUrl,
  getWindowsPackagedApplicationId,
  parseLaunchArguments,
  validateBackupSnapshot,
} from './validation'
import { activateOpenApplication, captureOpenApplications } from './open-app-snapshot'

let mainWindow: BrowserWindow | null = null
let database: DatabaseService | null = null
let tray: Tray | null = null
let scheduleTimer: NodeJS.Timeout | null = null
const applicationIconCache = new Map<string, Promise<string | null>>()
let packagedApplicationSync: Promise<void> | null = null

function applicationDiscoveryKey(application: Pick<ApplicationRecord, 'executablePath' | 'uri'>) {
  if (application.executablePath) return `path:${path.normalize(application.executablePath).toLowerCase()}`
  if (application.uri) return `uri:${application.uri.toLowerCase()}`
  return null
}

async function attachApplicationIcon(application: ApplicationRecord): Promise<ApplicationRecord> {
  if (application.iconDataUrl || !application.executablePath || !fs.existsSync(application.executablePath)) {
    return application
  }

  const cacheKey = path.normalize(application.executablePath).toLowerCase()
  let iconPromise = applicationIconCache.get(cacheKey)
  if (!iconPromise) {
    iconPromise = app.getFileIcon(application.executablePath, { size: 'small' })
      .then((icon) => icon.isEmpty() ? null : icon.toDataURL())
      .catch((error: unknown) => {
        console.warn(`Unable to load application icon for ${application.executablePath}`, error)
        return null
      })
    applicationIconCache.set(cacheKey, iconPromise)
  }

  const iconDataUrl = await iconPromise
  return iconDataUrl ? { ...application, iconDataUrl } : application
}

async function attachApplicationIcons(applications: ApplicationRecord[]) {
  return Promise.all(applications.map(attachApplicationIcon))
}

async function ensurePackagedApplicationsDiscovered() {
  if (process.platform !== 'win32' || !database) return
  if (!packagedApplicationSync) {
    packagedApplicationSync = discoverPackagedApplications()
      .then((applications) => {
        const knownUris = new Set(
          (database?.listApplications() ?? [])
            .map((application) => application.uri?.toLowerCase())
            .filter((uri): uri is string => Boolean(uri)),
        )
        for (const application of applications) {
          if (!application.uri || knownUris.has(application.uri.toLowerCase())) continue
          database?.upsertApplication(application)
          knownUris.add(application.uri.toLowerCase())
        }
      })
      .catch((error: unknown) => {
        packagedApplicationSync = null
        console.warn('Unable to discover packaged Windows applications', error)
        throw error
      })
  }
  await packagedApplicationSync
}

async function openApplicationUri(uri: string) {
  const appId = getWindowsPackagedApplicationId(uri)
  if (!appId) {
    await shell.openExternal(uri)
    return
  }

  await new Promise<void>((resolve, reject) => {
    const child = spawn('explorer.exe', [`shell:AppsFolder\\${appId}`], {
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
}

function isValidDashboardRequest(event: Electron.IpcMainInvokeEvent) {
  const senderUrl = event.senderFrame?.url ?? ''
  if (process.env.VITE_DEV_SERVER_URL) {
    return senderUrl.startsWith(process.env.VITE_DEV_SERVER_URL)
  }
  return senderUrl.startsWith('file://')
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
    show: false,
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

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    void mainWindow?.loadURL(
      'data:text/html;charset=utf-8,' +
      encodeURIComponent(
        `<html><body style="font-family:Segoe UI;background:#111318;color:#fff;padding:32px">
          <h2>WorkSpace Buddy could not load</h2>
          <p>${errorDescription}</p>
          <small>${validatedURL} (${errorCode})</small>
        </body></html>`,
      ),
    )
  })

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show()
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

function updateTray() {
  if (process.platform !== 'win32') return
  if (!tray) {
    const trayIcon = nativeImage.createFromDataURL(
      'data:image/svg+xml;base64,' + Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#6366f1"/><path d="M9 9h6v6H9zm8 0h6v6h-6zM9 17h6v6H9zm8 0h6v6h-6z" fill="#fff"/></svg>',
      ).toString('base64'),
    )
    if (trayIcon.isEmpty()) return
    tray = new Tray(trayIcon)
  }
  const workspaces = database?.listWorkspaces().slice(0, 8) ?? []
  const menu = Menu.buildFromTemplate([
    { label: 'Open WorkSpace Buddy', click: () => {
      if (!mainWindow) createWindow()
      mainWindow?.show()
      mainWindow?.focus()
    } },
    { label: 'Quick Launch', click: () => {
      if (!mainWindow) createWindow()
      mainWindow?.webContents.send('quick-launch:open')
      mainWindow?.show()
      mainWindow?.focus()
    } },
    { type: 'separator' },
    ...workspaces.map((workspace) => ({
      label: `Launch ${workspace.name}`,
      click: () => {
        if (!mainWindow) createWindow()
        mainWindow?.webContents.send('workspace-launch:open', workspace.id)
      },
    })),
    { type: 'separator' },
    { label: 'Exit', click: () => app.quit() },
  ])
  tray.setContextMenu(menu)
  tray.setToolTip('WorkSpace Buddy')
  tray.on('click', () => {
    if (!mainWindow) createWindow()
    mainWindow?.show()
    mainWindow?.focus()
  })
}

app.whenReady().then(() => {
  database = new DatabaseService()
  app.setPath('cache', path.join(app.getPath('userData'), 'cache'))

  const checkScheduledWorkspaces = async () => {
    const dueSchedules = database?.getDueSchedules(new Date()) ?? []
    for (const schedule of dueSchedules) {
      database?.markScheduleRun(schedule.id)
      const workspace = database?.getWorkspace(schedule.workspaceId)
      if (!workspace) continue
      if (!mainWindow) createWindow()
      mainWindow?.webContents.send('workspace-launch:open', workspace.id)
    }
  }
  scheduleTimer = setInterval(() => void checkScheduledWorkspaces(), 30_000)

  if (process.platform === 'win32') updateTray()

  const savedShortcut = database.getSetting('quick_launch_shortcut') || 'CommandOrControl+Shift+Space'
  if (savedShortcut && !globalShortcut.isRegistered(savedShortcut)) {
    globalShortcut.register(savedShortcut, () => {
      if (!mainWindow) createWindow()
      mainWindow?.show()
      mainWindow?.focus()
      mainWindow?.webContents.send('quick-launch:open')
    })
  }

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

  ipcMain.handle('applications:list', async (event) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    await ensurePackagedApplicationsDiscovered()
    return attachApplicationIcons(database?.listApplications() ?? [])
  })

  ipcMain.handle('applications:discover', async (event) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    const applications = await discoverApplications()
    const knownApplications = new Set(
      (database?.listApplications() ?? [])
        .map(applicationDiscoveryKey)
        .filter((key): key is string => key !== null),
    )
    for (const application of applications) {
      const key = applicationDiscoveryKey(application)
      if (key && knownApplications.has(key)) continue
      database?.upsertApplication(application)
      if (key) knownApplications.add(key)
    }
    return attachApplicationIcons(database?.listApplications() ?? [])
  })

  ipcMain.handle('applications:create', async (event, input: unknown) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    if (!input || typeof input !== 'object') throw new Error('Invalid application input')
    const application = database?.upsertApplication(input as Parameters<DatabaseService['upsertApplication']>[0])
    return application ? attachApplicationIcon(application) : application
  })

  ipcMain.handle('applications:update', async (event, payload: unknown) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    if (!payload || typeof payload !== 'object') throw new Error('Invalid application input')
    const value = payload as { id: number; application: Parameters<DatabaseService['updateApplication']>[1] }
    if (!Number.isInteger(value.id) || value.id < 1) throw new Error('Invalid application ID')
    const application = database?.updateApplication(value.id, value.application)
    return application ? attachApplicationIcon(application) : application
  })

  ipcMain.handle('applications:favorite', async (event, payload: unknown) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    const value = payload as { id: number; favorite: boolean }
    if (!Number.isInteger(value.id) || typeof value.favorite !== 'boolean') {
      throw new Error('Invalid favorite request')
    }
    const application = database?.setApplicationFavorite(value.id, value.favorite)
    return application ? attachApplicationIcon(application) : application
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
        const args = parseLaunchArguments(application.arguments)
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
        const uriAllowed = isValidApplicationUri(application.uri)
        if (!uriAllowed) throw new Error('Application URI is invalid')
        await openApplicationUri(application.uri)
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
            const args = parseLaunchArguments(application.arguments)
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
            if (!isValidApplicationUri(application.uri)) {
              throw new Error('Application URI is invalid')
            }
            await openApplicationUri(application.uri)
            database?.recordLaunch(application.id, 'success')
          } else {
            throw new Error('Application has no launch target')
          }
        } else if (resource.kind === 'website') {
          if (!resource.pathOrUrl || !isValidWebsiteUrl(resource.pathOrUrl)) {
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
        if (!isValidWebsiteUrl(resource.pathOrUrl)) {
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

  ipcMain.handle('open-apps:list', async (event) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    return captureOpenApplications()
  })

  ipcMain.handle('open-apps:activate', async (event, payload: unknown) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    if (!payload || typeof payload !== 'object') throw new Error('Invalid window activation request')
    const value = payload as {
      processId?: unknown
      windowHandle?: unknown
      tabIndex?: unknown
      tabTitle?: unknown
    }
    if (typeof value.processId !== 'number' ||
      !Number.isSafeInteger(value.processId) || value.processId < 1 ||
      typeof value.windowHandle !== 'string' ||
      (value.tabIndex !== undefined &&
        (typeof value.tabIndex !== 'number' || !Number.isInteger(value.tabIndex) || value.tabIndex < 0)) ||
      (value.tabTitle !== undefined &&
        (typeof value.tabTitle !== 'string' || value.tabTitle.length > 4096)) ||
      (value.tabIndex !== undefined && value.tabTitle === undefined)) {
      throw new Error('Invalid window activation request')
    }
    return activateOpenApplication(
      value.processId,
      value.windowHandle,
      value.tabIndex,
      value.tabTitle,
    )
  })

  ipcMain.handle('open-apps:save-workspace', async (event, payload: unknown) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    if (!payload || typeof payload !== 'object') throw new Error('Invalid snapshot input')
    const value = payload as {
      name: string
      applications: Array<{
        name: string
        executablePath?: string | null
        uri?: string | null
        windowTitle: string
        processId?: number
        windowHandle?: string
        iconDataUrl?: string | null
        tabTitles?: string[]
        tabCaptureError?: string | null
      }>
    }
    if (!value.name.trim()) throw new Error('Workspace name is required')
    if (!Array.isArray(value.applications) || value.applications.length === 0) {
      throw new Error('No open applications to save')
    }

    const uniqueWindows = new Map<string, (typeof value.applications)[number]>()
    value.applications.forEach((openApplication) => {
      if (!openApplication?.name?.trim()) return
      const uri = openApplication.uri?.trim() || null
      const packagedAppId = uri ? getWindowsPackagedApplicationId(uri) : null
      if (uri && !packagedAppId) return

      const executablePath = openApplication.executablePath?.trim() || null
      if (!uri && (!executablePath || !fs.existsSync(executablePath))) return

      const launchTargetKey = uri
        ? `uri:${uri.toLowerCase()}`
        : `path:${path.normalize(executablePath!).toLowerCase()}`
      const windowKey = openApplication.windowHandle?.trim()
        ? `window:${openApplication.processId ?? 0}:${openApplication.windowHandle.trim()}`
        : launchTargetKey
      if (!uniqueWindows.has(windowKey)) uniqueWindows.set(windowKey, openApplication)
    })
    if (uniqueWindows.size === 0) throw new Error('No valid application launch targets were available')
    const applicationCount = new Set(Array.from(uniqueWindows.values(), (openApplication) => {
      const uri = openApplication.uri?.trim().toLowerCase()
      return uri
        ? `uri:${uri}`
        : `path:${path.normalize(openApplication.executablePath!.trim()).toLowerCase()}`
    })).size

    const workspace = database?.upsertWorkspace({
      name: value.name.trim(),
      description: `Saved from ${uniqueWindows.size} currently open window(s) across ${applicationCount} application(s).`,
      category: 'Captured Session',
      color: '#6366f1',
      tags: 'Captured, Open Applications',
      favorite: false,
      launchMode: 'sequential',
      launchDelayMs: 500,
    })
    if (!workspace) throw new Error('Unable to create workspace')

    const resources: Parameters<DatabaseService['replaceWorkspaceResources']>[1] = []
    Array.from(uniqueWindows.values()).forEach((openApplication, index) => {
      if (!openApplication.name?.trim()) return
      const application = database?.upsertApplication({
        name: openApplication.name.trim(),
        executablePath: openApplication.uri ? null : openApplication.executablePath?.trim() || null,
        uri: openApplication.uri?.trim() || null,
        publisher: null,
        description: 'Captured from a currently open window.',
        category: 'Captured Session',
        tags: 'Open Applications',
        source: 'open-session',
        favorite: false,
        iconDataUrl: openApplication.iconDataUrl ?? null,
      })
      if (application) {
        resources.push({
          applicationId: application.id,
          kind: 'application',
          name: application.name,
          groupName: 'Currently Open',
          position: index,
          launchDelayMs: 500,
          arguments: application.arguments,
          workingDirectory: application.workingDirectory ?? undefined,
          capturedWindowId: openApplication.windowHandle?.trim()
            ? `window:${openApplication.processId ?? 0}:${openApplication.windowHandle.trim()}`
            : undefined,
          capturedWindowTitle: openApplication.windowTitle?.trim() || 'Untitled window',
          capturedTabTitles: Array.isArray(openApplication.tabTitles)
            ? openApplication.tabTitles.filter((title): title is string =>
              typeof title === 'string' && Boolean(title.trim()),
            ).map((title) => title.trim())
            : [],
          capturedTabCaptureError: openApplication.tabCaptureError?.trim() || undefined,
        })
      }
    })

    if (resources.length === 0) {
      database?.removeWorkspace(workspace.id)
      throw new Error('No valid application launch targets were available')
    }
    const saved = database?.replaceWorkspaceResources(workspace.id, resources)
    updateTray()
    return saved
  })

  ipcMain.handle('schedules:list', (event) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    return database?.listSchedules() ?? []
  })

  ipcMain.handle('schedules:save', (event, payload: unknown) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    if (!payload || typeof payload !== 'object') throw new Error('Invalid schedule input')
    const value = payload as Parameters<DatabaseService['upsertSchedule']>[0]
    return database?.upsertSchedule(value)
  })

  ipcMain.handle('schedules:remove', (event, payload: unknown) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    const value = payload as { id: number }
    if (!Number.isInteger(value.id) || value.id < 1) throw new Error('Invalid schedule ID')
    database?.removeSchedule(value.id)
  })

  ipcMain.handle('backup:create', async (event) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    if (!mainWindow) throw new Error('Application window is unavailable')
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Create WorkSpace Buddy backup',
      defaultPath: path.join(app.getPath('documents'), `workspace-buddy-backup-${new Date().toISOString().slice(0, 10)}.json`),
      filters: [{ name: 'WorkSpace Buddy backup', extensions: ['json'] }],
    })
    if (result.canceled || !result.filePath) return { success: false, canceled: true, message: 'Backup canceled' }
    try {
      fs.writeFileSync(result.filePath, JSON.stringify(database?.createBackupSnapshot(), null, 2), 'utf8')
      database?.recordBackup(result.filePath, 'success')
      return { success: true, canceled: false, message: 'Backup created', filePath: result.filePath }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Backup failed'
      database?.recordBackup(result.filePath, 'failed', message)
      return { success: false, canceled: false, message }
    }
  })

  ipcMain.handle('backup:restore', async (event) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    if (!mainWindow) throw new Error('Application window is unavailable')
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Restore WorkSpace Buddy backup',
      properties: ['openFile'],
      filters: [{ name: 'WorkSpace Buddy backup', extensions: ['json'] }],
    })
    if (result.canceled || result.filePaths.length === 0) return { success: false, canceled: true, message: 'Restore canceled' }

    const confirmed = await dialog.showMessageBox(mainWindow, {
      type: 'warning',
      buttons: ['Cancel', 'Restore backup'],
      defaultId: 0,
      cancelId: 0,
      title: 'Restore backup',
      message: 'Restore this backup?',
      detail: 'This replaces matching workspaces and library data. Existing unmatched records may remain.',
    })
    if (confirmed.response !== 1) return { success: false, canceled: true, message: 'Restore canceled' }

    try {
      const parsed = JSON.parse(fs.readFileSync(result.filePaths[0], 'utf8')) as unknown
      validateBackupSnapshot(parsed)
      const backup = parsed as {
        workspaces: Array<{ name: string; description?: string; color?: string; category?: string; tags?: string; favorite?: boolean; launchMode?: 'sequential' | 'parallel'; launchDelayMs?: number; resources?: Array<{ applicationId?: number; kind: WorkspaceResource['kind']; name: string; pathOrUrl?: string; groupName?: string; position: number; launchDelayMs?: number; arguments?: string; workingDirectory?: string }> }>
        applications: Array<{ name: string; executablePath?: string | null; uri?: string | null; publisher?: string | null; description?: string; category?: string; tags?: string; arguments?: string; workingDirectory?: string | null; favorite?: boolean; source?: string }>
        resources: Array<{ name: string; kind: 'website' | 'file' | 'folder' | 'script' | 'other'; pathOrUrl: string; description?: string; category?: string; tags?: string; favorite?: boolean; browser?: string | null }>
      }
      for (const application of backup.applications) {
        database?.upsertApplication(application)
      }
      for (const resource of backup.resources) {
        database?.upsertResource(resource)
      }
      for (const workspace of backup.workspaces) {
        const saved = database?.upsertWorkspace(workspace)
        if (saved) {
          database?.replaceWorkspaceResources(saved.id, workspace.resources || [])
        }
      }
      updateTray()
      return { success: true, canceled: false, message: 'Backup restored' }
    } catch (error) {
      return {
        success: false,
        canceled: false,
        message: error instanceof Error ? error.message : 'Restore failed',
      }
    }
  })

  ipcMain.handle('workspaces:export', async (event, payload: unknown) => {
     if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
     if (!mainWindow) throw new Error('Application window is unavailable')
     const value = payload as { id: number }
     if (!Number.isInteger(value.id) || value.id < 1) throw new Error('Invalid workspace ID')
     const workspace = database?.getWorkspace(value.id)
     if (!workspace) throw new Error('Workspace not found')
     const result = await dialog.showSaveDialog(mainWindow, {
       title: 'Export workspace',
       defaultPath: path.join(app.getPath('documents'), `${workspace.name.replace(/[<>:"/\\|?*]/g, '-')}.workspace.json`),
       filters: [{ name: 'Workspace JSON', extensions: ['json'] }],
     })
     if (result.canceled || !result.filePath) return { success: false, canceled: true, message: 'Export canceled' }
     fs.writeFileSync(result.filePath, JSON.stringify({
       format: 'workspace-buddy-workspace',
       version: 1,
       workspace,
     }, null, 2), 'utf8')
     return { success: true, canceled: false, message: 'Workspace exported', filePath: result.filePath }
  })

  ipcMain.handle('workspaces:import', async (event) => {
     if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
     if (!mainWindow) throw new Error('Application window is unavailable')
     const result = await dialog.showOpenDialog(mainWindow, {
       title: 'Import workspace',
       properties: ['openFile'],
       filters: [{ name: 'Workspace JSON', extensions: ['json'] }],
     })
     if (result.canceled || result.filePaths.length === 0) return { success: false, canceled: true, message: 'Import canceled' }
     try {
       const parsed = JSON.parse(fs.readFileSync(result.filePaths[0], 'utf8')) as {
         format?: unknown
         version?: unknown
         workspace?: { name?: unknown; description?: unknown; color?: unknown; category?: unknown; tags?: unknown; launchMode?: unknown; launchDelayMs?: unknown; resources?: unknown }
       }
       if (parsed.format !== 'workspace-buddy-workspace' || parsed.version !== 1 || !parsed.workspace ||
         typeof parsed.workspace.name !== 'string' || !parsed.workspace.name.trim() ||
         !Array.isArray(parsed.workspace.resources)) {
         throw new Error('Invalid workspace JSON')
       }
       const workspaceInput = {
         name: parsed.workspace.name,
         description: typeof parsed.workspace.description === 'string' ? parsed.workspace.description : '',
         color: typeof parsed.workspace.color === 'string' ? parsed.workspace.color : '#6366f1',
         category: typeof parsed.workspace.category === 'string' ? parsed.workspace.category : 'Uncategorized',
         tags: typeof parsed.workspace.tags === 'string' ? parsed.workspace.tags : '',
         launchMode: parsed.workspace.launchMode === 'parallel' ? 'parallel' as const : 'sequential' as const,
         launchDelayMs: typeof parsed.workspace.launchDelayMs === 'number' ? parsed.workspace.launchDelayMs : 500,
       }
       const saved = database?.upsertWorkspace(workspaceInput)
       if (saved) {
         database?.replaceWorkspaceResources(saved.id, parsed.workspace.resources as Parameters<DatabaseService['replaceWorkspaceResources']>[1])
       }
       updateTray()
       return { success: true, canceled: false, message: 'Workspace imported', workspace: saved }
     } catch (error) {
       return { success: false, canceled: false, message: error instanceof Error ? error.message : 'Import failed' }
     }
  })

  ipcMain.handle('insights:get', (event) => {
     if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
     return database?.getLaunchInsights()
  })

  ipcMain.handle('portable:get', (event) => {
     if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
     return database?.getSetting('portable_mode') === '1'
  })

  ipcMain.handle('portable:set', (event, payload: unknown) => {
     if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
     const value = payload as { enabled: boolean; directory?: string }
     if (typeof value.enabled !== 'boolean') throw new Error('Invalid portable mode setting')
     if (value.enabled) {
       throw new Error('Portable data migration requires an explicit restart in an implementation pass')
     }
     database?.setSetting('portable_mode', '0')
  })

  ipcMain.handle('productivity:history', (event) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    return database?.listLaunchHistory() ?? []
  })

  ipcMain.handle('productivity:clear-history', (event) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    database?.clearLaunchHistory()
  })

  ipcMain.handle('productivity:set-shortcut', (event, payload: unknown) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    const value = payload as { shortcut: string }
    if (!value.shortcut || value.shortcut.length > 80) throw new Error('Invalid shortcut')
    globalShortcut.unregisterAll()
    if (!globalShortcut.register(value.shortcut, () => {
      if (!mainWindow) createWindow()
      mainWindow?.show()
      mainWindow?.focus()
      mainWindow?.webContents.send('quick-launch:open')
    })) throw new Error('Shortcut is already registered or unsupported')
    database?.setSetting('quick_launch_shortcut', value.shortcut)
    return value.shortcut
  })

  ipcMain.handle('productivity:get-shortcut', (event) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    return database?.getSetting('quick_launch_shortcut') || 'CommandOrControl+Shift+Space'
  })

  ipcMain.handle('productivity:set-launch-on-startup', (event, payload: unknown) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    const value = payload as { enabled: boolean }
    if (typeof value.enabled !== 'boolean') throw new Error('Invalid startup request')
    if (process.platform === 'win32') {
      app.setLoginItemSettings({
        openAtLogin: value.enabled,
        path: process.execPath,
        args: app.isPackaged ? [] : ['.'],
      })
    }
    database?.setSetting('launch_on_startup', value.enabled ? '1' : '0')
  })

  ipcMain.handle('productivity:get-launch-on-startup', (event) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    if (process.platform === 'win32') {
      return app.getLoginItemSettings().openAtLogin
    }
    return database?.getSetting('launch_on_startup') === '1'
  })

  ipcMain.handle('productivity:templates', (event) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    return database?.listWorkspaceTemplates() ?? []
  })

  ipcMain.handle('productivity:create-template', (event, payload: unknown) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    if (!payload || typeof payload !== 'object') throw new Error('Invalid template input')
    const value = payload as Parameters<DatabaseService['createTemplate']>[0]
    return database?.createTemplate(value)
  })

  ipcMain.handle('productivity:create-from-template', (event, payload: unknown) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    const value = payload as { id: number }
    if (!Number.isInteger(value.id) || value.id < 1) throw new Error('Invalid template ID')
    return database?.createWorkspaceFromTemplate(value.id)
  })

  ipcMain.handle('productivity:workspace-notes-get', (event, payload: unknown) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    const value = payload as { id: number }
    if (!Number.isInteger(value.id) || value.id < 1) throw new Error('Invalid workspace ID')
    return database?.getWorkspaceNotes(value.id) || ''
  })

  ipcMain.handle('productivity:workspace-notes-set', (event, payload: unknown) => {
    if (!isValidDashboardRequest(event)) throw new Error('Invalid IPC sender')
    const value = payload as { id: number; notes: string }
    if (!Number.isInteger(value.id) || value.id < 1 || typeof value.notes !== 'string') {
      throw new Error('Invalid workspace notes')
    }
    return database?.updateWorkspaceNotes(value.id, value.notes)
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
  globalShortcut.unregisterAll()
  if (scheduleTimer) clearInterval(scheduleTimer)
  tray?.destroy()
  database?.close()
})

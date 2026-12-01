import { app, BrowserWindow, ipcMain } from 'electron'
import path from 'node:path'
import { DatabaseService } from './database'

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

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const testDataDirectory = path.join(os.tmpdir(), `workspacebuddy-tab-capture-${process.pid}`)

vi.mock('electron', async () => {
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  return {
    app: {
      getPath: () => join(tmpdir(), `workspacebuddy-tab-capture-${process.pid}`),
    },
  }
})

import { DatabaseService } from './database'

describe('captured workspace window details', () => {
  let database: DatabaseService | null = null

  beforeEach(() => {
    fs.rmSync(testDataDirectory, { recursive: true, force: true })
    fs.mkdirSync(testDataDirectory, { recursive: true })
    database = new DatabaseService()
  })

  afterEach(() => {
    database?.close()
    database = null
    fs.rmSync(testDataDirectory, { recursive: true, force: true })
  })

  it('persists window identity, tab titles, and accessibility errors', () => {
    if (!database) throw new Error('Database test fixture was not initialized')
    const workspace = database.upsertWorkspace({ name: 'Captured browser session' })
    const chrome = database.upsertApplication({
      name: 'Google Chrome',
      executablePath: 'C:\\Apps\\Chrome\\chrome.exe',
      source: 'open-session',
    })
    const savedWorkspace = database.replaceWorkspaceResources(workspace.id, [{
      applicationId: chrome.id,
      kind: 'application',
      name: 'Google Chrome',
      position: 0,
      capturedWindowId: 'window:401:256',
      capturedWindowTitle: 'Research',
      capturedTabTitles: ['Overview', 'Documentation'],
    }, {
      applicationId: chrome.id,
      kind: 'application',
      name: 'Google Chrome',
      position: 1,
      capturedWindowId: 'window:401:512',
      capturedWindowTitle: 'Planning',
      capturedTabTitles: ['Calendar'],
    }, {
      kind: 'application',
      name: 'File Explorer',
      position: 2,
      capturedWindowId: 'window:402:512',
      capturedWindowTitle: 'Projects',
      capturedTabCaptureError: 'The accessibility provider was unavailable.',
    }])

    expect(savedWorkspace.resources).toMatchObject([
      {
        name: 'Google Chrome',
        capturedWindowId: 'window:401:256',
        capturedWindowTitle: 'Research',
        capturedTabTitles: ['Overview', 'Documentation'],
        capturedTabCaptureError: null,
      },
      {
        name: 'Google Chrome',
        capturedWindowId: 'window:401:512',
        capturedWindowTitle: 'Planning',
        capturedTabTitles: ['Calendar'],
        capturedTabCaptureError: null,
      },
      {
        name: 'File Explorer',
        capturedWindowId: 'window:402:512',
        capturedWindowTitle: 'Projects',
        capturedTabTitles: [],
        capturedTabCaptureError: 'The accessibility provider was unavailable.',
      },
    ])
  })

  it('migrates existing workspace resource tables before saving tab details', () => {
    database?.close()
    database = null
    const databasePath = path.join(testDataDirectory, 'workspace-buddy.sqlite')
    fs.rmSync(databasePath, { force: true })
    const rawDatabase = new Database(databasePath)
    rawDatabase.exec(`
      CREATE TABLE workspace_resources (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        workspace_id INTEGER NOT NULL,
        application_id INTEGER,
        kind TEXT NOT NULL,
        name TEXT NOT NULL,
        path_or_url TEXT,
        group_name TEXT NOT NULL DEFAULT 'Resources',
        position INTEGER NOT NULL DEFAULT 0,
        launch_delay_ms INTEGER NOT NULL DEFAULT 0,
        launch_arguments TEXT NOT NULL DEFAULT '',
        working_directory TEXT
      )
    `)
    rawDatabase.close()

    database = new DatabaseService()
    const workspace = database.upsertWorkspace({ name: 'Migrated workspace' })
    const savedWorkspace = database.replaceWorkspaceResources(workspace.id, [{
      kind: 'application',
      name: 'Google Chrome',
      position: 0,
      capturedWindowId: 'window:401:256',
      capturedWindowTitle: 'Research',
      capturedTabTitles: ['Overview'],
    }])

    expect(savedWorkspace.resources[0]).toMatchObject({
      capturedWindowId: 'window:401:256',
      capturedWindowTitle: 'Research',
      capturedTabTitles: ['Overview'],
    })
  })
})

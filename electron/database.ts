import Database from 'better-sqlite3'
import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'

export interface DashboardData {
  workspaces: Array<{ id: number; name: string; updatedAt: string }>
  statistics: {
    workspaces: number
    applications: number
    resources: number
    launches: number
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

export class DatabaseService {
  private db: Database.Database

  constructor() {
    const databaseDirectory = app.getPath('userData')
    const databasePath = path.join(databaseDirectory, 'workspace-buddy.sqlite')
    this.db = new Database(databasePath)
    this.db.pragma('foreign_keys = ON')
    this.db.pragma('journal_mode = WAL')
    this.initialize()
  }

  private initialize() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS workspaces (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        color TEXT NOT NULL DEFAULT '#6366f1',
        favorite INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS applications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        executable_path TEXT,
        uri TEXT,
        publisher TEXT,
        description TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT 'Uncategorized',
        tags TEXT NOT NULL DEFAULT '',
        launch_arguments TEXT NOT NULL DEFAULT '',
        working_directory TEXT,
        source TEXT NOT NULL DEFAULT 'manual',
        icon_data_url TEXT,
        favorite INTEGER NOT NULL DEFAULT 0,
        last_launched_at TEXT,
        launch_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS resources (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('website','file','folder','script','other')),
        path_or_url TEXT NOT NULL,
        favorite INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS launch_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        resource_type TEXT NOT NULL,
        resource_id INTEGER,
        status TEXT NOT NULL CHECK (status IN ('success','failed')),
        launched_at TEXT NOT NULL,
        error_message TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_launch_history_launched_at
        ON launch_history(launched_at);
      CREATE INDEX IF NOT EXISTS idx_applications_name
        ON applications(name);
      CREATE INDEX IF NOT EXISTS idx_resources_name
        ON resources(name);
    `)

    const applicationColumns = this.db.prepare('PRAGMA table_info(applications)').all() as Array<{ name: string }>
    const existing = new Set(applicationColumns.map((column) => column.name))
    const migrations: Record<string, string> = {
      description: "ALTER TABLE applications ADD COLUMN description TEXT NOT NULL DEFAULT ''",
      category: "ALTER TABLE applications ADD COLUMN category TEXT NOT NULL DEFAULT 'Uncategorized'",
      tags: "ALTER TABLE applications ADD COLUMN tags TEXT NOT NULL DEFAULT ''",
      launch_arguments: "ALTER TABLE applications ADD COLUMN launch_arguments TEXT NOT NULL DEFAULT ''",
      working_directory: 'ALTER TABLE applications ADD COLUMN working_directory TEXT',
      source: "ALTER TABLE applications ADD COLUMN source TEXT NOT NULL DEFAULT 'manual'",
      icon_data_url: 'ALTER TABLE applications ADD COLUMN icon_data_url TEXT',
    }
    for (const [column, sql] of Object.entries(migrations)) {
      if (!existing.has(column)) this.db.exec(sql)
    }
  }

  getDashboard(): DashboardData {
    const workspaces = this.db.prepare(`
      SELECT id, name, updated_at AS updatedAt
      FROM workspaces
      ORDER BY updated_at DESC
      LIMIT 6
    `).all() as DashboardData['workspaces']

    const count = (table: 'workspaces' | 'applications' | 'resources' | 'launch_history') =>
      (this.db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count: number }).count

    return {
      workspaces,
      statistics: {
        workspaces: count('workspaces'),
        applications: count('applications'),
        resources: count('resources'),
        launches: count('launch_history'),
      },
    }
  }

  listApplications(): ApplicationRecord[] {
    const rows = this.db.prepare(`
      SELECT id, name, executable_path AS executablePath, uri,
        publisher, description, category, tags,
        launch_arguments AS arguments, working_directory AS workingDirectory,
        favorite, last_launched_at AS lastLaunchedAt,
        launch_count AS launchCount, source, icon_data_url AS iconDataUrl,
        created_at AS createdAt, updated_at AS updatedAt
      FROM applications
      ORDER BY favorite DESC, name COLLATE NOCASE ASC
    `    ).all() as unknown as Array<Omit<ApplicationRecord, 'favorite' | 'isAvailable'> & { favorite: number }>

    return rows.map((row) => ({
      ...row,
      favorite: Boolean(row.favorite),
      isAvailable: row.executablePath
        ? fs.existsSync(row.executablePath)
        : Boolean(row.uri),
    }))
  }

  getApplication(id: number): ApplicationRecord | null {
    return this.listApplications().find((application) => application.id === id) ?? null
  }

  upsertApplication(input: ApplicationInput): ApplicationRecord {
    if (!input.name.trim()) throw new Error('Application name is required')
    if (!input.executablePath?.trim() && !input.uri?.trim()) {
      throw new Error('An executable path or application URI is required')
    }

    const now = new Date().toISOString()
    const executablePath = input.executablePath?.trim() || null
    const uri = input.uri?.trim() || null
    const existing = executablePath
      ? this.db.prepare('SELECT id FROM applications WHERE executable_path = ?').get(executablePath) as { id: number } | undefined
      : uri
        ? this.db.prepare('SELECT id FROM applications WHERE uri = ?').get(uri) as { id: number } | undefined
        : undefined

    if (existing) {
      this.db.prepare(`
        UPDATE applications SET
          name = ?, publisher = ?, description = ?, category = ?, tags = ?,
          launch_arguments = ?, working_directory = ?, source = ?,
          icon_data_url = COALESCE(?, icon_data_url),
          updated_at = ?
        WHERE id = ?
      `).run(
        input.name.trim(),
        input.publisher?.trim() || null,
        input.description?.trim() || '',
        input.category?.trim() || 'Uncategorized',
        input.tags?.trim() || '',
        input.arguments?.trim() || '',
        input.workingDirectory?.trim() || null,
        input.source?.trim() || 'manual',
        input.iconDataUrl || null,
        now,
        existing.id,
      )
    } else {
      const result = this.db.prepare(`
        INSERT INTO applications (
          name, executable_path, uri, publisher, description, category, tags,
          launch_arguments, working_directory, source, icon_data_url,
          favorite, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        input.name.trim(),
        executablePath,
        uri,
        input.publisher?.trim() || null,
        input.description?.trim() || '',
        input.category?.trim() || 'Uncategorized',
        input.tags?.trim() || '',
        input.arguments?.trim() || '',
        input.workingDirectory?.trim() || null,
        input.source?.trim() || 'manual',
        input.iconDataUrl || null,
        input.favorite ? 1 : 0,
        now,
        now,
      )
      return this.getApplication(Number(result.lastInsertRowid))!
    }

    return this.getApplication(existing!.id)!
  }

  updateApplication(id: number, input: ApplicationInput): ApplicationRecord {
    if (!input.name.trim()) throw new Error('Application name is required')
    const now = new Date().toISOString()
    this.db.prepare(`
      UPDATE applications SET
        name = ?, executable_path = ?, uri = ?, publisher = ?, description = ?,
        category = ?, tags = ?, launch_arguments = ?, working_directory = ?,
        favorite = ?, icon_data_url = COALESCE(?, icon_data_url), updated_at = ?
      WHERE id = ?
    `).run(
      input.name.trim(),
      input.executablePath?.trim() || null,
      input.uri?.trim() || null,
      input.publisher?.trim() || null,
      input.description?.trim() || '',
      input.category?.trim() || 'Uncategorized',
      input.tags?.trim() || '',
      input.arguments?.trim() || '',
      input.workingDirectory?.trim() || null,
      input.favorite ? 1 : 0,
      input.iconDataUrl || null,
      now,
      id,
    )
    const application = this.getApplication(id)
    if (!application) throw new Error('Application not found')
    return application
  }

  setApplicationFavorite(id: number, favorite: boolean): ApplicationRecord {
    this.db.prepare('UPDATE applications SET favorite = ?, updated_at = ? WHERE id = ?')
      .run(favorite ? 1 : 0, new Date().toISOString(), id)
    const application = this.getApplication(id)
    if (!application) throw new Error('Application not found')
    return application
  }

  removeApplication(id: number) {
    const result = this.db.prepare('DELETE FROM applications WHERE id = ?').run(id)
    if (result.changes === 0) throw new Error('Application not found')
  }

  recordLaunch(id: number, status: 'success' | 'failed', errorMessage?: string) {
    const launchedAt = new Date().toISOString()
    const transaction = this.db.transaction(() => {
      this.db.prepare(`
        INSERT INTO launch_history (resource_type, resource_id, status, launched_at, error_message)
        VALUES ('application', ?, ?, ?, ?)
      `).run(id, status, launchedAt, errorMessage || null)

      if (status === 'success') {
        this.db.prepare(`
          UPDATE applications
          SET launch_count = launch_count + 1, last_launched_at = ?, updated_at = ?
          WHERE id = ?
        `).run(launchedAt, launchedAt, id)
      }
    })
    transaction()
  }

  close() {
    this.db.close()
  }
}

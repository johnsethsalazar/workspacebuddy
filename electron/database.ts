import Database from 'better-sqlite3'
import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { isValidScheduleTime } from './validation'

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
  capturedWindowId: string | null
  capturedWindowTitle: string | null
  capturedTabTitles: string[]
  capturedTabCaptureError: string | null
  isAvailable: boolean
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

export interface SavedResource {
  id: number
  name: string
  kind: 'website' | 'file' | 'folder' | 'script' | 'other'
  pathOrUrl: string
  description: string
  category: string
  tags: string
  favorite: boolean
  browser: string | null
  isAvailable: boolean
  createdAt: string
  updatedAt: string
}

export interface SavedResourceInput {
  name: string
  kind: SavedResource['kind']
  pathOrUrl: string
  description?: string
  category?: string
  tags?: string
  favorite?: boolean
  browser?: string | null
}

export interface LaunchHistoryRecord {
  id: number
  resourceType: 'application' | 'workspace'
  resourceId: number | null
  resourceName: string
  status: 'success' | 'failed'
  launchedAt: string
  errorMessage: string | null
}

export interface WorkspaceTemplate {
  id: number
  name: string
  description: string
  category: string
  color: string
  builtIn: boolean
  payload: string
  createdAt: string
  updatedAt: string
}

export interface WorkspaceSchedule {
  id: number
  workspaceId: number
  workspaceName: string
  enabled: boolean
  time: string
  days: number[]
  lastRunAt: string | null
  createdAt: string
  updatedAt: string
}

export interface WorkspaceScheduleInput {
  workspaceId: number
  enabled: boolean
  time: string
  days: number[]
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
        category TEXT NOT NULL DEFAULT 'Uncategorized',
        tags TEXT NOT NULL DEFAULT '',
        launch_mode TEXT NOT NULL DEFAULT 'sequential'
          CHECK (launch_mode IN ('sequential','parallel')),
        launch_delay_ms INTEGER NOT NULL DEFAULT 500,
        favorite INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS workspace_resources (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        workspace_id INTEGER NOT NULL,
        application_id INTEGER,
        kind TEXT NOT NULL CHECK (
          kind IN ('application','website','file','folder','script')
        ),
        name TEXT NOT NULL,
        path_or_url TEXT,
        group_name TEXT NOT NULL DEFAULT 'Resources',
        position INTEGER NOT NULL DEFAULT 0,
        launch_delay_ms INTEGER NOT NULL DEFAULT 0,
        launch_arguments TEXT NOT NULL DEFAULT '',
        working_directory TEXT,
        captured_window_id TEXT,
        captured_window_title TEXT,
        captured_tab_titles TEXT NOT NULL DEFAULT '[]',
        captured_tab_capture_error TEXT,
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
        FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE SET NULL
      );

      CREATE UNIQUE INDEX IF NOT EXISTS idx_workspace_resource_unique
        ON workspace_resources(workspace_id, application_id, kind, path_or_url);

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
        description TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT 'Uncategorized',
        tags TEXT NOT NULL DEFAULT '',
        browser TEXT,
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

      CREATE TABLE IF NOT EXISTS workspace_templates (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        description TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT 'General',
        color TEXT NOT NULL DEFAULT '#6366f1',
        built_in INTEGER NOT NULL DEFAULT 0,
        payload TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS workspace_schedules (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        workspace_id INTEGER NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        schedule_time TEXT NOT NULL,
        days TEXT NOT NULL DEFAULT '1,2,3,4,5',
        last_run_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS backup_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        file_path TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('success','failed')),
        created_at TEXT NOT NULL,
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

    const workspaceColumns = this.db.prepare('PRAGMA table_info(workspaces)').all() as Array<{ name: string }>
    const existingWorkspaceColumns = new Set(workspaceColumns.map((column) => column.name))
    const workspaceMigrations: Record<string, string> = {
      category: "ALTER TABLE workspaces ADD COLUMN category TEXT NOT NULL DEFAULT 'Uncategorized'",
      tags: "ALTER TABLE workspaces ADD COLUMN tags TEXT NOT NULL DEFAULT ''",
      launch_mode: "ALTER TABLE workspaces ADD COLUMN launch_mode TEXT NOT NULL DEFAULT 'sequential'",
      launch_delay_ms: 'ALTER TABLE workspaces ADD COLUMN launch_delay_ms INTEGER NOT NULL DEFAULT 500',
    }
    for (const [column, sql] of Object.entries(workspaceMigrations)) {
      if (!existingWorkspaceColumns.has(column)) this.db.exec(sql)
    }

    const workspaceResourceColumns = this.db.prepare('PRAGMA table_info(workspace_resources)').all() as Array<{ name: string }>
    const existingWorkspaceResourceColumns = new Set(workspaceResourceColumns.map((column) => column.name))
    const workspaceResourceMigrations: Record<string, string> = {
      captured_window_id: 'ALTER TABLE workspace_resources ADD COLUMN captured_window_id TEXT',
      captured_window_title: 'ALTER TABLE workspace_resources ADD COLUMN captured_window_title TEXT',
      captured_tab_titles: "ALTER TABLE workspace_resources ADD COLUMN captured_tab_titles TEXT NOT NULL DEFAULT '[]'",
      captured_tab_capture_error: 'ALTER TABLE workspace_resources ADD COLUMN captured_tab_capture_error TEXT',
    }
    for (const [column, sql] of Object.entries(workspaceResourceMigrations)) {
      if (!existingWorkspaceResourceColumns.has(column)) this.db.exec(sql)
    }

    const resourceColumns = this.db.prepare('PRAGMA table_info(resources)').all() as Array<{ name: string }>
    const existingResourceColumns = new Set(resourceColumns.map((column) => column.name))
    const resourceMigrations: Record<string, string> = {
      description: "ALTER TABLE resources ADD COLUMN description TEXT NOT NULL DEFAULT ''",
      category: "ALTER TABLE resources ADD COLUMN category TEXT NOT NULL DEFAULT 'Uncategorized'",
      tags: "ALTER TABLE resources ADD COLUMN tags TEXT NOT NULL DEFAULT ''",
      browser: 'ALTER TABLE resources ADD COLUMN browser TEXT',
    }
    for (const [column, sql] of Object.entries(resourceMigrations)) {
      if (!existingResourceColumns.has(column)) this.db.exec(sql)
    }

    this.seedBuiltInTemplates()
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
        favorite = ?, source = 'manual',
        icon_data_url = COALESCE(?, icon_data_url), updated_at = ?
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

  listResources(): SavedResource[] {
    const rows = this.db.prepare(`
      SELECT id, name, kind, path_or_url AS pathOrUrl, description,
        category, tags, browser, favorite,
        created_at AS createdAt, updated_at AS updatedAt
      FROM resources
      ORDER BY favorite DESC, name COLLATE NOCASE ASC
    `).all() as Array<Omit<SavedResource, 'favorite' | 'isAvailable'> & { favorite: number }>

    return rows.map((row) => ({
      ...row,
      favorite: Boolean(row.favorite),
      isAvailable: row.kind === 'website'
        ? /^https?:\/\//i.test(row.pathOrUrl)
        : fs.existsSync(row.pathOrUrl),
    }))
  }

  upsertResource(input: SavedResourceInput): SavedResource {
    if (!input.name.trim()) throw new Error('Resource name is required')
    if (!input.pathOrUrl.trim()) throw new Error('Resource path or URL is required')
    const now = new Date().toISOString()
    const existing = this.db.prepare(`
      SELECT id FROM resources WHERE kind = ? AND path_or_url = ?
    `).get(input.kind, input.pathOrUrl.trim()) as { id: number } | undefined

    if (existing) {
      this.db.prepare(`
        UPDATE resources SET
          name = ?, description = ?, category = ?, tags = ?, browser = ?,
          favorite = ?, updated_at = ?
        WHERE id = ?
      `).run(
        input.name.trim(),
        input.description?.trim() || '',
        input.category?.trim() || 'Uncategorized',
        input.tags?.trim() || '',
        input.browser?.trim() || null,
        input.favorite ? 1 : 0,
        now,
        existing.id,
      )
    } else {
      const result = this.db.prepare(`
        INSERT INTO resources (
          name, kind, path_or_url, description, category, tags, browser,
          favorite, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        input.name.trim(),
        input.kind,
        input.pathOrUrl.trim(),
        input.description?.trim() || '',
        input.category?.trim() || 'Uncategorized',
        input.tags?.trim() || '',
        input.browser?.trim() || null,
        input.favorite ? 1 : 0,
        now,
        now,
      )
      return this.listResources().find((resource) => resource.id === Number(result.lastInsertRowid))!
    }
    return this.listResources().find((resource) => resource.id === existing.id)!
  }

  updateResource(id: number, input: SavedResourceInput): SavedResource {
    if (!input.name.trim()) throw new Error('Resource name is required')
    if (!input.pathOrUrl.trim()) throw new Error('Resource path or URL is required')
    const now = new Date().toISOString()
    this.db.prepare(`
      UPDATE resources SET
        name = ?, kind = ?, path_or_url = ?, description = ?, category = ?,
        tags = ?, browser = ?, favorite = ?, updated_at = ?
      WHERE id = ?
    `).run(
      input.name.trim(),
      input.kind,
      input.pathOrUrl.trim(),
      input.description?.trim() || '',
      input.category?.trim() || 'Uncategorized',
      input.tags?.trim() || '',
      input.browser?.trim() || null,
      input.favorite ? 1 : 0,
      now,
      id,
    )
    const resource = this.listResources().find((item) => item.id === id)
    if (!resource) throw new Error('Resource not found')
    return resource
  }

  setResourceFavorite(id: number, favorite: boolean): SavedResource {
    this.db.prepare('UPDATE resources SET favorite = ?, updated_at = ? WHERE id = ?')
      .run(favorite ? 1 : 0, new Date().toISOString(), id)
    const resource = this.listResources().find((item) => item.id === id)
    if (!resource) throw new Error('Resource not found')
    return resource
  }

  removeResource(id: number) {
    const result = this.db.prepare('DELETE FROM resources WHERE id = ?').run(id)
    if (result.changes === 0) throw new Error('Resource not found')
  }

  listLaunchHistory(limit = 100): LaunchHistoryRecord[] {
    const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 500)
    const rows = this.db.prepare(`
      SELECT lh.id, lh.resource_type AS resourceType, lh.resource_id AS resourceId,
        CASE
          WHEN lh.resource_type = 'application' THEN COALESCE(a.name, 'Removed application')
          WHEN lh.resource_type = 'workspace' THEN COALESCE(w.name, 'Removed workspace')
          ELSE 'Resource'
        END AS resourceName,
        lh.status, lh.launched_at AS launchedAt, lh.error_message AS errorMessage
      FROM launch_history lh
      LEFT JOIN applications a ON lh.resource_type = 'application' AND a.id = lh.resource_id
      LEFT JOIN workspaces w ON lh.resource_type = 'workspace' AND w.id = lh.resource_id
      ORDER BY lh.launched_at DESC
      LIMIT ?
    `).all(safeLimit) as LaunchHistoryRecord[]
    return rows
  }

  clearLaunchHistory() {
    this.db.prepare('DELETE FROM launch_history').run()
  }

  getLaunchInsights() {
    const applications = this.db.prepare(`
      SELECT id, name, launch_count AS launchCount, last_launched_at AS lastLaunchedAt
      FROM applications
      ORDER BY launch_count DESC, name COLLATE NOCASE ASC
      LIMIT 10
    `).all() as Array<{ id: number; name: string; launchCount: number; lastLaunchedAt: string | null }>

    const workspaces = this.db.prepare(`
      SELECT resource_id AS id,
        CASE
          WHEN w.name IS NULL THEN 'Removed workspace'
          ELSE w.name
        END AS name,
        COUNT(*) AS launchCount
      FROM launch_history lh
      LEFT JOIN workspaces w ON w.id = lh.resource_id
      WHERE lh.resource_type = 'workspace'
      GROUP BY lh.resource_id
      ORDER BY launchCount DESC
      LIMIT 10
    `).all() as Array<{ id: number | null; name: string; launchCount: number }>

    const trend = this.db.prepare(`
      SELECT substr(launched_at, 1, 10) AS day, COUNT(*) AS launches
      FROM launch_history
      WHERE launched_at >= ?
      GROUP BY day
      ORDER BY day DESC
      LIMIT 30
    `).all(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()) as Array<{ day: string; launches: number }>

    const totalRow = this.db.prepare('SELECT COUNT(*) AS total FROM launch_history').get() as { total: number }
    const failedRow = this.db.prepare(`
      SELECT COUNT(*) AS total FROM launch_history WHERE status = 'failed'
    `).get() as { total: number }

    return {
      applications,
      workspaces,
      trend,
      totalLaunches: totalRow.total,
      failedLaunches: failedRow.total,
      successRate: totalRow.total === 0 ? 100 : Math.round(((totalRow.total - failedRow.total) / totalRow.total) * 100),
    }
  }

  getSetting(key: string): string | null {
    const row = this.db.prepare('SELECT value FROM user_settings WHERE key = ?').get(key) as { value: string } | undefined
    return row?.value ?? null
  }

  setSetting(key: string, value: string) {
    if (!key.trim()) throw new Error('Setting key is required')
    this.db.prepare(`
      INSERT INTO user_settings (key, value) VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `).run(key.trim(), value)
  }

  updateWorkspaceNotes(id: number, notes: string): WorkspaceRecord {
    this.setSetting(`workspace_notes_${id}`, notes)
    const workspace = this.getWorkspace(id)
    if (!workspace) throw new Error('Workspace not found')
    return workspace
  }

  getWorkspaceNotes(id: number): string {
    return this.getSetting(`workspace_notes_${id}`) || ''
  }

  listWorkspaceTemplates(): WorkspaceTemplate[] {
    const rows = this.db.prepare(`
      SELECT id, name, description, category, color,
        built_in AS builtIn, payload, created_at AS createdAt, updated_at AS updatedAt
      FROM workspace_templates
      ORDER BY built_in DESC, name COLLATE NOCASE ASC
    `).all() as Array<Omit<WorkspaceTemplate, 'builtIn'> & { builtIn: number }>
    return rows.map((row) => ({ ...row, builtIn: Boolean(row.builtIn) }))
  }

  createTemplate(input: Omit<WorkspaceTemplate, 'id' | 'builtIn' | 'createdAt' | 'updatedAt'>): WorkspaceTemplate {
    if (!input.name.trim()) throw new Error('Template name is required')
    const now = new Date().toISOString()
    const result = this.db.prepare(`
      INSERT INTO workspace_templates (
        name, description, category, color, built_in, payload, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 0, ?, ?, ?)
    `).run(
      input.name.trim(),
      input.description.trim(),
      input.category.trim(),
      input.color.trim(),
      input.payload,
      now,
      now,
    )
    return this.listWorkspaceTemplates().find((template) => template.id === Number(result.lastInsertRowid))!
  }

  createWorkspaceFromTemplate(templateId: number): WorkspaceRecord {
    const template = this.listWorkspaceTemplates().find((item) => item.id === templateId)
    if (!template) throw new Error('Template not found')
    let payload: Partial<WorkspaceInput>
    try {
      payload = JSON.parse(template.payload) as Partial<WorkspaceInput>
    } catch {
      payload = {}
    }
    const workspace = this.upsertWorkspace({
      name: payload.name || template.name,
      description: payload.description || template.description,
      category: payload.category || template.category,
      color: payload.color || template.color,
      tags: payload.tags || '',
      favorite: false,
      launchMode: payload.launchMode || 'sequential',
      launchDelayMs: payload.launchDelayMs || 500,
    })
    return workspace
  }

  private seedBuiltInTemplates() {
    const templates: Array<Omit<WorkspaceTemplate, 'id' | 'builtIn' | 'createdAt' | 'updatedAt'>> = [
      { name: 'Software Development', description: 'Code editors, browser, terminals, and project tools.', category: 'Development', color: '#6366f1', payload: JSON.stringify({ name: 'Software Development', launchMode: 'sequential', launchDelayMs: 500 }) },
      { name: 'Remote Work', description: 'Communication and office productivity workspace.', category: 'Work', color: '#3b82f6', payload: JSON.stringify({ name: 'Remote Work', launchMode: 'sequential', launchDelayMs: 500 }) },
      { name: 'Graphic Design', description: 'Creative applications and project folders.', category: 'Creative', color: '#ec4899', payload: JSON.stringify({ name: 'Graphic Design', launchMode: 'sequential', launchDelayMs: 500 }) },
      { name: 'Video Editing', description: 'Editor, preview tools, audio, and project resources.', category: 'Creative', color: '#f97316', payload: JSON.stringify({ name: 'Video Editing', launchMode: 'sequential', launchDelayMs: 500 }) },
      { name: 'Gaming', description: 'Launchers, communication, and gaming tools.', category: 'Personal', color: '#22c55e', payload: JSON.stringify({ name: 'Gaming', launchMode: 'parallel', launchDelayMs: 300 }) },
      { name: 'Research', description: 'Browser, notes, documents, and references.', category: 'Education', color: '#8b5cf6', payload: JSON.stringify({ name: 'Research', launchMode: 'sequential', launchDelayMs: 500 }) },
      { name: 'General Productivity', description: 'Your everyday applications and resources.', category: 'General', color: '#14b8a6', payload: JSON.stringify({ name: 'General Productivity', launchMode: 'sequential', launchDelayMs: 500 }) },
    ]
    const insert = this.db.prepare(`
      INSERT OR IGNORE INTO workspace_templates (
        name, description, category, color, built_in, payload, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 1, ?, ?, ?)
    `)
    const now = new Date().toISOString()
    for (const template of templates) {
      insert.run(template.name, template.description, template.category, template.color, template.payload, now, now)
    }
  }

  listSchedules(): WorkspaceSchedule[] {
    const rows = this.db.prepare(`
      SELECT ws.id, ws.workspace_id AS workspaceId, w.name AS workspaceName,
        ws.enabled, ws.schedule_time AS time, ws.days,
        ws.last_run_at AS lastRunAt, ws.created_at AS createdAt, ws.updated_at AS updatedAt
      FROM workspace_schedules ws
      JOIN workspaces w ON w.id = ws.workspace_id
      ORDER BY ws.schedule_time ASC, w.name COLLATE NOCASE ASC
    `).all() as Array<Omit<WorkspaceSchedule, 'enabled' | 'days'> & { enabled: number; days: string }>
    return rows.map((row) => ({
      ...row,
      enabled: Boolean(row.enabled),
      days: row.days.split(',').map((day) => Number(day)).filter(Number.isInteger),
    }))
  }

  upsertSchedule(input: WorkspaceScheduleInput): WorkspaceSchedule {
    if (!Number.isInteger(input.workspaceId) || input.workspaceId < 1) throw new Error('Invalid workspace')
    if (!isValidScheduleTime(input.time)) throw new Error('Invalid schedule time')
    if (!this.getWorkspace(input.workspaceId)) throw new Error('Workspace not found')
    const days = [...new Set(input.days.filter((day) => Number.isInteger(day) && day >= 0 && day <= 6))]
      .sort((a, b) => a - b)
    if (days.length === 0) throw new Error('Select at least one weekday')
    const now = new Date().toISOString()
    const existing = this.db.prepare('SELECT id FROM workspace_schedules WHERE workspace_id = ?')
      .get(input.workspaceId) as { id: number } | undefined
    if (existing) {
      this.db.prepare(`
        UPDATE workspace_schedules SET enabled = ?, schedule_time = ?, days = ?, updated_at = ?
        WHERE id = ?
      `).run(input.enabled ? 1 : 0, input.time, days.join(','), now, existing.id)
    } else {
      this.db.prepare(`
        INSERT INTO workspace_schedules (
          workspace_id, enabled, schedule_time, days, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?)
      `).run(input.workspaceId, input.enabled ? 1 : 0, input.time, days.join(','), now, now)
    }
    return this.listSchedules().find((schedule) => schedule.workspaceId === input.workspaceId)!
  }

  removeSchedule(id: number) {
    const result = this.db.prepare('DELETE FROM workspace_schedules WHERE id = ?').run(id)
    if (result.changes === 0) throw new Error('Schedule not found')
  }

  getDueSchedules(now = new Date(), windowMinutes = 1): WorkspaceSchedule[] {
    const localDay = now.getDay()
    const localTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
    return this.listSchedules().filter((schedule) => {
      if (!schedule.enabled || !schedule.days.includes(localDay)) return false
      const [hour, minute] = schedule.time.split(':').map(Number)
      const scheduledMinutes = hour * 60 + minute
      const currentMinutes = now.getHours() * 60 + now.getMinutes()
      const withinWindow = scheduledMinutes <= currentMinutes &&
        currentMinutes - scheduledMinutes < windowMinutes
      if (!withinWindow) return false
      if (schedule.lastRunAt) {
        const lastRun = new Date(schedule.lastRunAt)
        if (
          lastRun.getFullYear() === now.getFullYear() &&
          lastRun.getMonth() === now.getMonth() &&
          lastRun.getDate() === now.getDate() &&
          lastRun.getHours() === now.getHours() &&
          lastRun.getMinutes() === now.getMinutes()
        ) return false
      }
      return localTime !== ''
    })
  }

  markScheduleRun(id: number) {
    this.db.prepare('UPDATE workspace_schedules SET last_run_at = ?, updated_at = ? WHERE id = ?')
      .run(new Date().toISOString(), new Date().toISOString(), id)
  }

  createBackupSnapshot() {
    return {
      format: 'workspace-buddy',
      version: 1,
      exportedAt: new Date().toISOString(),
      workspaces: this.listWorkspaces(),
      applications: this.listApplications(),
      resources: this.listResources(),
      schedules: this.listSchedules(),
      settings: this.db.prepare('SELECT key, value FROM user_settings').all(),
    }
  }

  validateBackupSnapshot(value: unknown) {
    if (!value || typeof value !== 'object') throw new Error('Invalid backup JSON')
    const backup = value as {
      format?: unknown
      version?: unknown
      workspaces?: unknown
      applications?: unknown
      resources?: unknown
      schedules?: unknown
    }
    if (backup.format !== 'workspace-buddy') throw new Error('Unsupported backup format')
    if (backup.version !== 1) throw new Error('Unsupported backup version')
    if (!Array.isArray(backup.workspaces) || !Array.isArray(backup.applications) ||
      !Array.isArray(backup.resources) || !Array.isArray(backup.schedules)) {
      throw new Error('Backup is missing required data')
    }
    return backup
  }

  recordBackup(filePath: string, status: 'success' | 'failed', errorMessage?: string) {
    this.db.prepare(`
      INSERT INTO backup_history (file_path, status, created_at, error_message)
      VALUES (?, ?, ?, ?)
    `).run(filePath, status, new Date().toISOString(), errorMessage || null)
  }

  listWorkspaces(): WorkspaceRecord[] {
    const workspaces = this.db.prepare(`
      SELECT id, name, description, color, category, tags, favorite,
        launch_mode AS launchMode, launch_delay_ms AS launchDelayMs,
        created_at AS createdAt, updated_at AS updatedAt
      FROM workspaces
      ORDER BY favorite DESC, updated_at DESC
    `).all() as Array<Omit<WorkspaceRecord, 'favorite' | 'resources'> & { favorite: number }>

    return workspaces.map((workspace) => ({
      ...workspace,
      favorite: Boolean(workspace.favorite),
      resources: this.listWorkspaceResources(workspace.id),
    }))
  }

  getWorkspace(id: number): WorkspaceRecord | null {
    return this.listWorkspaces().find((workspace) => workspace.id === id) ?? null
  }

  listWorkspaceResources(workspaceId: number): WorkspaceResource[] {
    const rows = this.db.prepare(`
      SELECT wr.id, wr.application_id AS applicationId, wr.kind, wr.name,
        wr.path_or_url AS pathOrUrl, wr.group_name AS groupName,
        wr.position, wr.launch_delay_ms AS launchDelayMs,
        wr.launch_arguments AS arguments,
        wr.captured_window_id AS capturedWindowId,
        wr.captured_window_title AS capturedWindowTitle,
        wr.captured_tab_titles AS capturedTabTitlesJson,
        wr.captured_tab_capture_error AS capturedTabCaptureError,
        wr.working_directory AS workingDirectory,
        a.executable_path AS executablePath,
        a.uri AS applicationUri
      FROM workspace_resources wr
      LEFT JOIN applications a ON a.id = wr.application_id
      WHERE wr.workspace_id = ?
      ORDER BY wr.position ASC, wr.id ASC
    `).all(workspaceId) as Array<
      Omit<WorkspaceResource, 'capturedTabTitles'> & {
        capturedTabTitlesJson: string
        executablePath: string | null
        applicationUri: string | null
      }
    >

    return rows.map((row) => ({
      id: row.id,
      applicationId: row.applicationId,
      kind: row.kind,
      name: row.name,
      pathOrUrl: row.pathOrUrl,
      groupName: row.groupName,
      position: row.position,
      launchDelayMs: row.launchDelayMs,
      arguments: row.arguments,
      workingDirectory: row.workingDirectory,
      capturedWindowId: row.capturedWindowId,
      capturedWindowTitle: row.capturedWindowTitle,
      capturedTabTitles: JSON.parse(row.capturedTabTitlesJson) as string[],
      capturedTabCaptureError: row.capturedTabCaptureError,
      isAvailable: row.kind === 'application'
        ? Boolean(row.executablePath ? fs.existsSync(row.executablePath) : row.applicationUri)
        : row.kind === 'website'
          ? Boolean(row.pathOrUrl && /^https?:\/\//i.test(row.pathOrUrl))
          : Boolean(row.pathOrUrl && fs.existsSync(row.pathOrUrl)),
    }))
  }

  upsertWorkspace(input: WorkspaceInput): WorkspaceRecord {
    if (!input.name.trim()) throw new Error('Workspace name is required')
    const now = new Date().toISOString()
    const result = this.db.prepare(`
      INSERT INTO workspaces (
        name, description, color, category, tags, favorite,
        launch_mode, launch_delay_ms, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      input.name.trim(),
      input.description?.trim() || '',
      input.color?.trim() || '#6366f1',
      input.category?.trim() || 'Uncategorized',
      input.tags?.trim() || '',
      input.favorite ? 1 : 0,
      input.launchMode || 'sequential',
      Number.isInteger(input.launchDelayMs) ? Math.max(0, input.launchDelayMs!) : 500,
      now,
      now,
    )
    return this.getWorkspace(Number(result.lastInsertRowid))!
  }

  updateWorkspace(id: number, input: WorkspaceInput): WorkspaceRecord {
    if (!input.name.trim()) throw new Error('Workspace name is required')
    const now = new Date().toISOString()
    this.db.prepare(`
      UPDATE workspaces SET
        name = ?, description = ?, color = ?, category = ?, tags = ?, favorite = ?,
        launch_mode = ?, launch_delay_ms = ?, updated_at = ?
      WHERE id = ?
    `).run(
      input.name.trim(),
      input.description?.trim() || '',
      input.color?.trim() || '#6366f1',
      input.category?.trim() || 'Uncategorized',
      input.tags?.trim() || '',
      input.favorite ? 1 : 0,
      input.launchMode || 'sequential',
      Number.isInteger(input.launchDelayMs) ? Math.max(0, input.launchDelayMs!) : 500,
      now,
      id,
    )
    const workspace = this.getWorkspace(id)
    if (!workspace) throw new Error('Workspace not found')
    return workspace
  }

  removeWorkspace(id: number) {
    const result = this.db.prepare('DELETE FROM workspaces WHERE id = ?').run(id)
    if (result.changes === 0) throw new Error('Workspace not found')
  }

  setWorkspaceFavorite(id: number, favorite: boolean): WorkspaceRecord {
    this.db.prepare('UPDATE workspaces SET favorite = ?, updated_at = ? WHERE id = ?')
      .run(favorite ? 1 : 0, new Date().toISOString(), id)
    const workspace = this.getWorkspace(id)
    if (!workspace) throw new Error('Workspace not found')
    return workspace
  }

  replaceWorkspaceResources(
    workspaceId: number,
    resources: Array<{
      applicationId?: number
      kind: WorkspaceResource['kind']
      name: string
      pathOrUrl?: string
      groupName?: string
      position: number
      launchDelayMs?: number
      arguments?: string
      workingDirectory?: string
      capturedWindowId?: string
      capturedWindowTitle?: string
      capturedTabTitles?: string[]
      capturedTabCaptureError?: string
    }>,
  ): WorkspaceRecord {
    const workspace = this.getWorkspace(workspaceId)
    if (!workspace) throw new Error('Workspace not found')

    const transaction = this.db.transaction(() => {
      this.db.prepare('DELETE FROM workspace_resources WHERE workspace_id = ?').run(workspaceId)
      const insert = this.db.prepare(`
        INSERT INTO workspace_resources (
          workspace_id, application_id, kind, name, path_or_url, group_name,
          position, launch_delay_ms, launch_arguments, working_directory,
          captured_window_id, captured_window_title, captured_tab_titles,
          captured_tab_capture_error
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      resources.forEach((resource, index) => {
        insert.run(
          workspaceId,
          resource.applicationId ?? null,
          resource.kind,
          resource.name,
          resource.pathOrUrl?.trim() || null,
          resource.groupName?.trim() || 'Resources',
          Number.isInteger(resource.position) ? resource.position : index,
          Math.max(0, resource.launchDelayMs || 0),
          resource.arguments?.trim() || '',
          resource.workingDirectory?.trim() || null,
          resource.capturedWindowId?.trim() || null,
          resource.capturedWindowTitle?.trim() || null,
          JSON.stringify(resource.capturedTabTitles ?? []),
          resource.capturedTabCaptureError?.trim() || null,
        )
      })
      this.db.prepare('UPDATE workspaces SET updated_at = ? WHERE id = ?')
        .run(new Date().toISOString(), workspaceId)
    })
    transaction()
    return this.getWorkspace(workspaceId)!
  }

  recordWorkspaceLaunch(id: number, status: 'success' | 'failed', errorMessage?: string) {
    const launchedAt = new Date().toISOString()
    this.db.prepare(`
      INSERT INTO launch_history (resource_type, resource_id, status, launched_at, error_message)
      VALUES ('workspace', ?, ?, ?, ?)
    `).run(id, status, launchedAt, errorMessage || null)
  }

  recordLaunchHistory(
    resourceType: 'application' | 'workspace',
    resourceId: number | null,
    status: 'success' | 'failed',
    errorMessage?: string,
  ) {
    this.db.prepare(`
      INSERT INTO launch_history (resource_type, resource_id, status, launched_at, error_message)
      VALUES (?, ?, ?, ?, ?)
    `).run(resourceType, resourceId, status, new Date().toISOString(), errorMessage || null)
  }

  close() {
    this.db.close()
  }
}

import Database from 'better-sqlite3'
import { app } from 'electron'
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

  close() {
    this.db.close()
  }
}

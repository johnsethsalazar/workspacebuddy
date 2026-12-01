import { useEffect, useState } from 'react'
import {
  AppWindow,
  Boxes,
  Clock3,
  FolderClosed,
  Globe2,
  Grid2X2,
  Heart,
  LayoutDashboard,
  Plus,
  Search,
  Settings,
  Sparkles,
  Zap,
  MoreHorizontal,
  Pencil,
  Trash2,
  ExternalLink,
  RefreshCw,
  FolderOpen,
  type LucideIcon,
} from 'lucide-react'

interface DashboardData {
  workspaces: Array<{ id: number; name: string; updatedAt: string }>
  statistics: {
    workspaces: number
    applications: number
    resources: number
    launches: number
  }
}

const navigation: Array<{ label: string; icon: LucideIcon; active?: boolean }> = [
  { label: 'Dashboard', icon: LayoutDashboard, active: true },
  { label: 'My Workspaces', icon: Boxes },
  { label: 'All Applications', icon: AppWindow },
  { label: 'All Resources', icon: FolderClosed },
  { label: 'Favorites', icon: Heart },
  { label: 'Recent Activity', icon: Clock3 },
]

const secondaryNavigation: Array<{ label: string; icon: LucideIcon }> = [
  { label: 'Scheduled Launches', icon: Clock3 },
  { label: 'Automation', icon: Zap },
  { label: 'Settings', icon: Settings },
]

function formatGreeting(date: Date) {
  const hour = date.getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

function formatDate(date: Date) {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(date)
}

interface ApplicationLibraryProps {
  applications: ApplicationRecord[]
  loading: boolean
  search: string
  onSearch: (value: string) => void
  onDiscover: () => void
  onAdd: () => void
  onEdit: (application: ApplicationRecord) => void
  onFavorite: (application: ApplicationRecord) => void
  onRemove: (application: ApplicationRecord) => void
  onLaunch: (application: ApplicationRecord) => void
}

function ApplicationLibrary({
  applications,
  loading,
  onDiscover,
  onAdd,
  onEdit,
  onFavorite,
  onRemove,
  onLaunch,
}: ApplicationLibraryProps) {
  return (
    <section>
      <div className="welcome">
        <div>
          <p className="eyebrow">Application management</p>
          <h1>All Applications</h1>
        </div>
        <div className="button-row">
          <button className="secondary-button" type="button" onClick={onDiscover} disabled={loading}>
            <RefreshCw size={15} className={loading ? 'spinning' : ''} />
            Discover
          </button>
          <button className="primary-button" type="button" onClick={onAdd}>
            <Plus size={17} />
            Add application
          </button>
        </div>
      </div>

      {loading ? (
        <div className="library-loading">Scanning installed applications…</div>
      ) : applications.length === 0 ? (
        <div className="empty-state library-empty">
          <div className="empty-icon"><AppWindow size={24} /></div>
          <h3>No applications found</h3>
          <p>Discover installed programs or add an executable, shortcut, script, or application URI.</p>
          <button className="secondary-button" type="button" onClick={onDiscover}>
            <RefreshCw size={15} />
            Discover applications
          </button>
        </div>
      ) : (
        <div className="application-list">
          {applications.map((application) => (
            <article className="application-row" key={application.id}>
              <div className="application-icon"><AppWindow size={19} /></div>
              <div className="application-info">
                <div className="application-title">
                  <h3>{application.name}</h3>
                  {!application.isAvailable && <span className="unavailable">Unavailable</span>}
                  {application.favorite && <Heart size={12} fill="currentColor" />}
                </div>
                <p title={application.executablePath ?? application.uri ?? ''}>
                  {application.executablePath ?? application.uri}
                </p>
              </div>
              <div className="application-meta">
                <span>{application.category}</span>
                <strong>{application.launchCount} launches</strong>
              </div>
              <button className="icon-button favorite-button" type="button" title={application.favorite ? 'Remove from favorites' : 'Add to favorites'} onClick={() => onFavorite(application)}>
                <Heart size={16} fill={application.favorite ? 'currentColor' : 'none'} />
              </button>
              <button className="launch-button" type="button" onClick={() => onLaunch(application)} disabled={!application.isAvailable}>
                <ExternalLink size={14} />
                Launch
              </button>
              <div className="row-actions">
                <button className="icon-button" type="button" title="Edit application" onClick={() => onEdit(application)}><Pencil size={15} /></button>
                <button className="icon-button" type="button" title="Remove from library" onClick={() => onRemove(application)}><Trash2 size={15} /></button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}

export default function App() {
  const [dashboard, setDashboard] = useState<DashboardData | null>(null)
  const [search, setSearch] = useState('')
  const [platform, setPlatform] = useState('')
  const [activePage, setActivePage] = useState('Dashboard')
  const [applications, setApplications] = useState<ApplicationRecord[]>([])
  const [libraryLoading, setLibraryLoading] = useState(false)
  const [toast, setToast] = useState('')
  const [showAddDialog, setShowAddDialog] = useState(false)
  const [editingApplication, setEditingApplication] = useState<ApplicationRecord | null>(null)
  const [form, setForm] = useState<ApplicationInput>({
    name: '',
    executablePath: '',
    uri: '',
    publisher: '',
    description: '',
    category: 'Uncategorized',
    tags: '',
    arguments: '',
    workingDirectory: '',
  })
  const now = new Date()

  useEffect(() => {
    void window.workspaceBuddy.getDashboard().then(setDashboard)
    void window.workspaceBuddy.getPlatform().then(setPlatform)
    void window.workspaceBuddy.applications.list().then(setApplications)
  }, [])

  useEffect(() => {
    if (!toast) return
    const timeout = window.setTimeout(() => setToast(''), 3200)
    return () => window.clearTimeout(timeout)
  }, [toast])

  async function refreshApplications() {
    setLibraryLoading(true)
    try {
      setApplications(await window.workspaceBuddy.applications.list())
    } finally {
      setLibraryLoading(false)
    }
  }

  async function discoverApplications() {
    setLibraryLoading(true)
    try {
      const discovered = await window.workspaceBuddy.applications.discover()
      setApplications(discovered)
      setDashboard(await window.workspaceBuddy.getDashboard())
      setToast(`${discovered.length} applications in your library`)
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Discovery failed')
    } finally {
      setLibraryLoading(false)
    }
  }

  async function pickExecutable() {
    const selected = await window.workspaceBuddy.applications.pickExecutable()
    if (!selected) return
    const name = selected.split(/[\\\\/]/).pop()?.replace(/\.[^.]+$/, '') || 'Application'
    setForm((current) => ({ ...current, executablePath: selected, name: current.name || name }))
  }

  async function pickFolder() {
    const selected = await window.workspaceBuddy.applications.pickFolder()
    if (selected) setForm((current) => ({ ...current, workingDirectory: selected }))
  }

  async function saveApplication() {
    try {
      if (editingApplication) {
        const updated = await window.workspaceBuddy.applications.update(editingApplication.id, form)
        setApplications((current) => current.map((item) => item.id === updated.id ? updated : item))
      } else {
        const created = await window.workspaceBuddy.applications.create(form)
        setApplications((current) => [...current, created].sort((a, b) => a.name.localeCompare(b.name)))
      }
      setDashboard(await window.workspaceBuddy.getDashboard())
      setShowAddDialog(false)
      setEditingApplication(null)
      setForm({ name: '', executablePath: '', uri: '', publisher: '', description: '', category: 'Uncategorized', tags: '', arguments: '', workingDirectory: '' })
      setToast(editingApplication ? 'Application updated' : 'Application added')
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Unable to save application')
    }
  }

  function openEditor(application?: ApplicationRecord) {
    if (application) {
      setEditingApplication(application)
      setForm({
        name: application.name,
        executablePath: application.executablePath,
        uri: application.uri,
        publisher: application.publisher,
        description: application.description,
        category: application.category,
        tags: application.tags,
        arguments: application.arguments,
        workingDirectory: application.workingDirectory,
        favorite: application.favorite,
      })
    } else {
      setEditingApplication(null)
      setForm({ name: '', executablePath: '', uri: '', publisher: '', description: '', category: 'Uncategorized', tags: '', arguments: '', workingDirectory: '' })
    }
    setShowAddDialog(true)
  }

  async function toggleFavorite(application: ApplicationRecord) {
    const updated = await window.workspaceBuddy.applications.setFavorite(application.id, !application.favorite)
    setApplications((current) => current.map((item) => item.id === updated.id ? updated : item))
  }

  async function removeApplication(application: ApplicationRecord) {
    await window.workspaceBuddy.applications.remove(application.id)
    setApplications((current) => current.filter((item) => item.id !== application.id))
    setDashboard(await window.workspaceBuddy.getDashboard())
    setToast(`${application.name} removed from the library`)
  }

  async function launchApplication(application: ApplicationRecord) {
    const result = await window.workspaceBuddy.applications.launch(application.id)
    setToast(result.message)
    if (result.success) {
      await refreshApplications()
      setDashboard(await window.workspaceBuddy.getDashboard())
    }
  }

  const filteredApplications = applications.filter((application) => {
    const query = search.toLowerCase()
    return `${application.name} ${application.publisher ?? ''} ${application.category} ${application.tags}`
      .toLowerCase()
      .includes(query)
  })

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Primary navigation">
        <div className="brand">
          <div className="brand-mark"><Grid2X2 size={17} /></div>
          <span>WorkSpace Buddy</span>
        </div>

        <nav className="nav-list">
          {navigation.map(({ label, icon: Icon, active }) => (
            <button
              className={`nav-item ${activePage === label ? 'active' : ''}`}
              key={label}
              type="button"
              onClick={() => setActivePage(label)}
            >
              <Icon size={18} strokeWidth={1.8} />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="nav-section">
          <p>Manage</p>
          {secondaryNavigation.map(({ label, icon: Icon }) => (
            <button className="nav-item" key={label} type="button">
              <Icon size={18} strokeWidth={1.8} />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="sidebar-footer">
          <span className="status-dot" />
          <span>{platform === 'win32' ? 'Local workspace' : 'Desktop workspace'}</span>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <label className="search-box">
            <Search size={17} />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search workspaces, apps, resources..."
              aria-label="Global search"
            />
            <kbd>Ctrl K</kbd>
          </label>
          <div className="profile">
            <span className="profile-avatar">WB</span>
          </div>
        </header>

        <div className="content">
          {activePage === 'All Applications' ? (
            <ApplicationLibrary
              applications={filteredApplications}
              loading={libraryLoading}
              search={search}
              onSearch={setSearch}
              onDiscover={discoverApplications}
              onAdd={() => openEditor()}
              onEdit={openEditor}
              onFavorite={toggleFavorite}
              onRemove={removeApplication}
              onLaunch={launchApplication}
            />
          ) : (
          <>
          <section className="welcome">
            <div>
              <p className="eyebrow">{formatDate(now)}</p>
              <h1>{formatGreeting(now)}</h1>
            </div>
            <button className="primary-button" type="button">
              <Plus size={17} />
              New workspace
            </button>
          </section>

          <section className="stats-grid" aria-label="Productivity statistics">
            <article className="stat-card">
              <div className="stat-icon violet"><Boxes size={18} /></div>
              <div><span>Workspaces</span><strong>{dashboard?.statistics.workspaces ?? 0}</strong></div>
            </article>
            <article className="stat-card">
              <div className="stat-icon blue"><AppWindow size={18} /></div>
              <div><span>Applications</span><strong>{dashboard?.statistics.applications ?? 0}</strong></div>
            </article>
            <article className="stat-card">
              <div className="stat-icon amber"><Globe2 size={18} /></div>
              <div><span>Resources</span><strong>{dashboard?.statistics.resources ?? 0}</strong></div>
            </article>
            <article className="stat-card">
              <div className="stat-icon green"><Zap size={18} /></div>
              <div><span>Total launches</span><strong>{dashboard?.statistics.launches ?? 0}</strong></div>
            </article>
          </section>

          <section className="workspace-section">
            <div className="section-heading">
              <div>
                <p className="eyebrow">Overview</p>
                <h2>Recent workspaces</h2>
              </div>
              <button className="text-button" type="button">View all</button>
            </div>

            {dashboard?.workspaces.length ? (
              <div className="workspace-grid">
                {dashboard.workspaces.map((workspace) => (
                  <article className="workspace-card" key={workspace.id}>
                    <div className="workspace-preview"><Sparkles size={20} /></div>
                    <h3>{workspace.name}</h3>
                    <p>Updated locally</p>
                  </article>
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <div className="empty-icon"><Boxes size={24} /></div>
                <h3>Create your first workspace</h3>
                <p>Bring together the apps, websites, files, and folders you use for a task.</p>
                <button className="secondary-button" type="button">
                  <Plus size={16} />
                  Create workspace
                </button>
              </div>
            )}
          </section>
          </>
          )}
        </div>
      </main>
      {showAddDialog && (
        <div className="dialog-backdrop" role="presentation">
          <section className="dialog" role="dialog" aria-modal="true" aria-label={editingApplication ? 'Edit application' : 'Add application'}>
            <div className="dialog-header">
              <div>
                <p className="eyebrow">{editingApplication ? 'Application details' : 'Manual addition'}</p>
                <h2>{editingApplication ? 'Edit application' : 'Add application'}</h2>
              </div>
              <button className="icon-button" type="button" onClick={() => setShowAddDialog(false)}>×</button>
            </div>
            <div className="form-grid">
              <label className="field field-wide">
                <span>Name</span>
                <input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
              </label>
              <label className="field field-wide">
                <span>Executable or shortcut</span>
                <div className="input-action">
                  <input value={form.executablePath ?? ''} onChange={(event) => setForm({ ...form, executablePath: event.target.value })} />
                  <button type="button" onClick={pickExecutable}><FolderOpen size={15} /></button>
                </div>
              </label>
              <label className="field field-wide">
                <span>Application URI / protocol</span>
                <input placeholder="ms-settings:" value={form.uri ?? ''} onChange={(event) => setForm({ ...form, uri: event.target.value })} />
              </label>
              <label className="field">
                <span>Publisher</span>
                <input value={form.publisher ?? ''} onChange={(event) => setForm({ ...form, publisher: event.target.value })} />
              </label>
              <label className="field">
                <span>Category</span>
                <input value={form.category ?? ''} onChange={(event) => setForm({ ...form, category: event.target.value })} />
              </label>
              <label className="field field-wide">
                <span>Launch arguments</span>
                <input value={form.arguments ?? ''} onChange={(event) => setForm({ ...form, arguments: event.target.value })} />
              </label>
              <label className="field field-wide">
                <span>Working directory</span>
                <div className="input-action">
                  <input value={form.workingDirectory ?? ''} onChange={(event) => setForm({ ...form, workingDirectory: event.target.value })} />
                  <button type="button" onClick={pickFolder}><FolderOpen size={15} /></button>
                </div>
              </label>
              <label className="field field-wide">
                <span>Tags</span>
                <input value={form.tags ?? ''} onChange={(event) => setForm({ ...form, tags: event.target.value })} placeholder="Development, Daily" />
              </label>
              <label className="field field-wide">
                <span>Description</span>
                <textarea value={form.description ?? ''} onChange={(event) => setForm({ ...form, description: event.target.value })} />
              </label>
              <label className="check-field">
                <input type="checkbox" checked={Boolean(form.favorite)} onChange={(event) => setForm({ ...form, favorite: event.target.checked })} />
                <span>Favorite application</span>
              </label>
            </div>
            <div className="dialog-actions">
              <button className="secondary-button" type="button" onClick={() => setShowAddDialog(false)}>Cancel</button>
              <button className="primary-button" type="button" onClick={saveApplication}>
                {editingApplication ? 'Save changes' : 'Add application'}
              </button>
            </div>
          </section>
        </div>
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  )
}

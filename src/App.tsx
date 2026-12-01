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

export default function App() {
  const [dashboard, setDashboard] = useState<DashboardData | null>(null)
  const [search, setSearch] = useState('')
  const [platform, setPlatform] = useState('')
  const now = new Date()

  useEffect(() => {
    void window.workspaceBuddy.getDashboard().then(setDashboard)
    void window.workspaceBuddy.getPlatform().then(setPlatform)
  }, [])

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Primary navigation">
        <div className="brand">
          <div className="brand-mark"><Grid2X2 size={17} /></div>
          <span>WorkSpace Buddy</span>
        </div>

        <nav className="nav-list">
          {navigation.map(({ label, icon: Icon, active }) => (
            <button className={`nav-item ${active ? 'active' : ''}`} key={label} type="button">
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
        </div>
      </main>
    </div>
  )
}

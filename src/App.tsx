import { useEffect, useState, type ReactNode } from 'react'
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
  Play,
  GripVertical,
  X,
  List,
  FileText,
  Command,
  History,
  Pause,
  type LucideIcon,
} from 'lucide-react'
import { reorderItems } from './reorder-items.ts'
import { isUsefulApplication } from './application-filter.ts'
import { getNextScheduleRun } from './schedule-utils.ts'
import { getOpenApplicationChoices, getOpenApplicationIdentity } from './open-application-choices.ts'

interface DashboardData {
  workspaces: Array<{ id: number; name: string; updatedAt: string }>
  statistics: {
    workspaces: number
    applications: number
    resources: number
    launches: number
  }
}

interface OpenApplicationTabDetails {
  applicationName: string
  windowTitle: string
  tabTitles: string[]
  error: string | null
  processId: number | null
  windowHandle: string | null
  applicationId: number | null
}

interface FavoriteItem {
  id: string
  name: string
  type: 'Workspace' | 'Application' | 'Resource'
  detail: string
  category: string
  target: string
  icon: ReactNode
  available: boolean
  actionLabel: 'Launch' | 'Open'
  onOpen: () => void
  onUnfavorite: () => void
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
  { label: 'Templates', icon: Sparkles },
  { label: 'Scheduled Launches', icon: Clock3 },
  { label: 'Backups', icon: FolderClosed },
  { label: 'Productivity Insights', icon: Zap },
  { label: 'Settings', icon: Settings },
]

const scheduleDayOptions = [
  { day: 1, short: 'Mon', full: 'Monday' },
  { day: 2, short: 'Tue', full: 'Tuesday' },
  { day: 3, short: 'Wed', full: 'Wednesday' },
  { day: 4, short: 'Thu', full: 'Thursday' },
  { day: 5, short: 'Fri', full: 'Friday' },
  { day: 6, short: 'Sat', full: 'Saturday' },
  { day: 0, short: 'Sun', full: 'Sunday' },
]
const defaultScheduleDays = [1, 2, 3, 4, 5]

interface ScheduleDraft {
  time: string
  days: number[]
}

function formatScheduleRun(date: Date, now: Date) {
  const time = date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  const isSameDay = date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  const tomorrow = new Date(now)
  tomorrow.setDate(now.getDate() + 1)
  const isTomorrow = date.getFullYear() === tomorrow.getFullYear() &&
    date.getMonth() === tomorrow.getMonth() &&
    date.getDate() === tomorrow.getDate()

  if (isSameDay) return `Today at ${time}`
  if (isTomorrow) return `Tomorrow at ${time}`
  return `${date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })} at ${time}`
}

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

interface ResourceLibraryProps {
  resources: SavedResource[]
  totalCount: number
  search: string
  onSearch: (value: string) => void
  onAdd: () => void
  onEdit: (resource: SavedResource) => void
  onFavorite: (resource: SavedResource) => void
  onRemove: (resource: SavedResource) => void
  onLaunch: (resource: SavedResource) => void
}

function ResourceLibrary({
  resources,
  totalCount,
  search,
  onSearch,
  onAdd,
  onEdit,
  onFavorite,
  onRemove,
  onLaunch,
}: ResourceLibraryProps) {
  const hasSearch = Boolean(search.trim())

  return (
    <section>
      <div className="welcome">
        <div>
          <p className="eyebrow">Saved locations</p>
          <h1>All Resources</h1>
        </div>
        <button className="primary-button" type="button" onClick={onAdd}>
          <Plus size={17} />
          Add resource
        </button>
      </div>
      <div className="application-library-summary">
        <span>
          {hasSearch
            ? `${resources.length} of ${totalCount} resources`
            : `${totalCount} resource${totalCount === 1 ? '' : 's'}`}
        </span>
        {hasSearch && (
          <button type="button" onClick={() => onSearch('')}>Clear search</button>
        )}
      </div>
      {resources.length === 0 ? (
        <div className="empty-state library-empty">
          <div className="empty-icon"><FolderClosed size={24} /></div>
          <h3>{hasSearch ? 'No matching resources' : 'No saved resources'}</h3>
          <p>
            {hasSearch
              ? 'Try another search or clear the current filter.'
              : 'Add a website, document, folder, or script to your local library.'}
          </p>
          {hasSearch ? (
            <button className="secondary-button" type="button" onClick={() => onSearch('')}>Clear search</button>
          ) : (
            <button className="secondary-button" type="button" onClick={onAdd}>
              <Plus size={16} />
              Add resource
            </button>
          )}
        </div>
      ) : (
        <div className="resource-grid">
          {resources.map((resource) => {
            const ResourceIcon = resource.kind === 'website'
              ? Globe2
              : resource.kind === 'folder'
                ? FolderClosed
                : FileText
            return (
              <article className="resource-card content-card content-card-interactive" key={resource.id}>
                <div className="resource-card-header">
                  <div className={`resource-kind-icon ${resource.kind}`}><ResourceIcon size={19} /></div>
                  <div className="resource-card-title">
                    <span>{resource.kind}</span>
                    <h3 title={resource.name}>{resource.name}</h3>
                  </div>
                  <button
                    className={`icon-button favorite-button ${resource.favorite ? 'is-favorite' : ''}`}
                    type="button"
                    title={resource.favorite ? 'Remove from favorites' : 'Add to favorites'}
                    aria-label={resource.favorite ? `Remove ${resource.name} from favorites` : `Add ${resource.name} to favorites`}
                    onClick={() => onFavorite(resource)}
                  >
                    <Heart size={16} fill={resource.favorite ? 'currentColor' : 'none'} />
                  </button>
                </div>
                <p className="resource-card-target" title={resource.pathOrUrl}>{resource.pathOrUrl}</p>
                <div className="resource-card-meta">
                  <span className="application-category">{resource.category || 'Uncategorized'}</span>
                  <span className={`favorite-card-availability ${resource.isAvailable ? 'ready' : 'unavailable'}`}>
                    {resource.isAvailable ? 'Ready' : 'Unavailable'}
                  </span>
                </div>
                <div className="resource-card-actions">
                  <button className="launch-button" type="button" onClick={() => onLaunch(resource)} disabled={!resource.isAvailable}>
                    <ExternalLink size={14} />
                    Open
                  </button>
                  <div className="row-actions">
                    <button className="icon-button" type="button" title="Edit resource" aria-label={`Edit ${resource.name}`} onClick={() => onEdit(resource)}><Pencil size={15} /></button>
                    <button className="icon-button" type="button" title="Remove resource" aria-label={`Remove ${resource.name}`} onClick={() => onRemove(resource)}><Trash2 size={15} /></button>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}

interface WorkspaceLibraryProps {
  workspaces: WorkspaceRecord[]
  totalCount: number
  search: string
  onSearch: (value: string) => void
  onCreate: () => void
  onEdit: (workspace: WorkspaceRecord) => void
  onFavorite: (workspace: WorkspaceRecord) => void
  onRemove: (workspace: WorkspaceRecord) => void
  onLaunch: (workspace: WorkspaceRecord) => void
}

function WorkspaceLibrary({
  workspaces,
  totalCount,
  search,
  onSearch,
  onCreate,
  onEdit,
  onFavorite,
  onRemove,
  onLaunch,
}: WorkspaceLibraryProps) {
  const hasSearch = Boolean(search.trim())

  return (
    <section>
      <div className="welcome">
        <div>
          <p className="eyebrow">Workspace management</p>
          <h1>My Workspaces</h1>
        </div>
        <button className="primary-button" type="button" onClick={onCreate}>
          <Plus size={17} />
          New workspace
        </button>
      </div>
      <div className="application-library-summary">
        <span>
          {hasSearch
            ? `${workspaces.length} of ${totalCount} workspaces`
            : `${totalCount} workspace${totalCount === 1 ? '' : 's'}`}
        </span>
        {hasSearch && (
          <button type="button" onClick={() => onSearch('')}>Clear search</button>
        )}
      </div>
      {workspaces.length === 0 ? (
        <div className="empty-state library-empty">
          <div className="empty-icon"><Boxes size={24} /></div>
          <h3>{hasSearch ? 'No matching workspaces' : 'Create your first workspace'}</h3>
          <p>
            {hasSearch
              ? 'Try another search or clear the current filter.'
              : 'Combine applications and resources into a one-click working environment.'}
          </p>
          {hasSearch ? (
            <button className="secondary-button" type="button" onClick={() => onSearch('')}>Clear search</button>
          ) : (
            <button className="secondary-button" type="button" onClick={onCreate}>
              <Plus size={16} />
              Create workspace
            </button>
          )}
        </div>
      ) : (
        <div className="workspace-manager-grid">
          {workspaces.map((workspace) => (
            <article className="workspace-manager-card content-card content-card-interactive" key={workspace.id}>
              <div className="workspace-cover" style={{ background: `linear-gradient(135deg, ${workspace.color}55, #202430)` }}>
                <Boxes size={22} />
              </div>
              <div className="workspace-card-body">
                <div className="workspace-card-title">
                  <div>
                    <h3>{workspace.name}</h3>
                    <p>
                      {workspace.resources.length} launch item{workspace.resources.length === 1 ? '' : 's'}
                    </p>
                  </div>
                  <button
                    className={`icon-button favorite-button ${workspace.favorite ? 'is-favorite' : ''}`}
                    type="button"
                    title={workspace.favorite ? 'Remove from favorites' : 'Add to favorites'}
                    aria-label={workspace.favorite ? `Remove ${workspace.name} from favorites` : `Add ${workspace.name} to favorites`}
                    onClick={() => onFavorite(workspace)}
                  >
                    <Heart size={15} fill={workspace.favorite ? 'currentColor' : 'none'} />
                  </button>
                </div>
                {workspace.description && <p className="workspace-description">{workspace.description}</p>}
                <div className="workspace-card-actions">
                  <button className="launch-button" type="button" onClick={() => onLaunch(workspace)}>
                    <Play size={14} />
                    Launch
                  </button>
                  <button className="icon-button" type="button" title="Edit workspace" onClick={() => onEdit(workspace)}><Pencil size={15} /></button>
                  <button className="icon-button" type="button" title="Delete workspace" onClick={() => onRemove(workspace)}><Trash2 size={15} /></button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}

interface ApplicationLibraryProps {
  applications: ApplicationRecord[]
  totalCount: number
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

function ApplicationIconView({ application }: { application: ApplicationRecord }) {
  const [failedIcon, setFailedIcon] = useState<string | null>(null)
  const iconDataUrl = application.iconDataUrl

  if (!iconDataUrl || failedIcon === iconDataUrl) {
    return <AppWindow size={20} aria-hidden="true" />
  }

  return <img src={iconDataUrl} alt="" onError={() => setFailedIcon(iconDataUrl)} />
}

function applicationTargetLabel(application: ApplicationRecord) {
  if (application.executablePath) {
    return application.executablePath.split(/[\\/]/).pop() || application.executablePath
  }
  if (application.uri?.startsWith('workspacebuddy-appx:')) return 'Windows app'
  return application.uri || 'No launch target'
}

function ApplicationLibrary({
  applications,
  totalCount,
  loading,
  search,
  onSearch,
  onDiscover,
  onAdd,
  onEdit,
  onFavorite,
  onRemove,
  onLaunch,
}: ApplicationLibraryProps) {
  const hasSearch = Boolean(search.trim())

  return (
    <section>
      <div className="welcome">
        <div>
          <p className="eyebrow">Your app library</p>
          <h1>All Applications</h1>
        </div>
        <div className="button-row">
          <button className="secondary-button" type="button" onClick={onDiscover} disabled={loading}>
            <RefreshCw size={15} className={loading ? 'spinning' : ''} />
            {loading ? 'Scanning…' : 'Scan for apps'}
          </button>
          <button className="primary-button" type="button" onClick={onAdd}>
            <Plus size={17} />
            Add application
          </button>
        </div>
      </div>

      <div className="application-library-summary">
        <span>
          {hasSearch
            ? `${applications.length} of ${totalCount} applications`
            : `${totalCount} application${totalCount === 1 ? '' : 's'}`}
        </span>
        {hasSearch && (
          <button type="button" onClick={() => onSearch('')}>Clear search</button>
        )}
      </div>

      {loading ? (
        <div className="library-loading">Scanning installed applications…</div>
      ) : applications.length === 0 ? (
        <div className="empty-state library-empty">
          <div className="empty-icon"><AppWindow size={24} /></div>
          <h3>{hasSearch ? 'No matching applications' : 'Your app library is empty'}</h3>
          <p>
            {hasSearch
              ? 'Try another search or clear the current filter.'
              : 'Scan for installed apps or add an application manually.'}
          </p>
          {hasSearch ? (
            <button className="secondary-button" type="button" onClick={() => onSearch('')}>Clear search</button>
          ) : (
            <button className="secondary-button" type="button" onClick={onDiscover}>
              <RefreshCw size={15} />
              Scan for apps
            </button>
          )}
        </div>
      ) : (
        <div className="application-grid">
          {applications.map((application) => (
            <article className="application-card content-card content-card-interactive" key={application.id}>
              <div className="application-card-heading">
                <div className="application-icon">
                  <ApplicationIconView application={application} />
                </div>
                <div className="application-card-title">
                  <h3 title={application.name}>{application.name}</h3>
                  <span title={application.publisher || application.category}>
                    {application.publisher || application.category || 'Application'}
                  </span>
                </div>
                <button
                  className={`icon-button favorite-button ${application.favorite ? 'is-favorite' : ''}`}
                  type="button"
                  title={application.favorite ? 'Remove from favorites' : 'Add to favorites'}
                  aria-label={application.favorite ? `Remove ${application.name} from favorites` : `Add ${application.name} to favorites`}
                  onClick={() => onFavorite(application)}
                >
                  <Heart size={16} fill={application.favorite ? 'currentColor' : 'none'} />
                </button>
              </div>
              <div className="application-card-meta">
                <span className="application-category">{application.category || 'Uncategorized'}</span>
                {application.launchCount > 0 && (
                  <span>{application.launchCount} launch{application.launchCount === 1 ? '' : 'es'}</span>
                )}
                {!application.isAvailable && <span className="unavailable">Unavailable</span>}
              </div>
              <p
                className="application-card-target"
                title={application.executablePath ?? application.uri ?? ''}
              >
                {applicationTargetLabel(application)}
              </p>
              <div className="application-card-actions">
                <button className="launch-button" type="button" onClick={() => onLaunch(application)} disabled={!application.isAvailable}>
                  <ExternalLink size={14} />
                  Launch
                </button>
                <div className="row-actions">
                  <button
                    className="icon-button"
                    type="button"
                    title="Edit application"
                    aria-label={`Edit ${application.name}`}
                    onClick={() => onEdit(application)}
                  ><Pencil size={15} /></button>
                  <button
                    className="icon-button"
                    type="button"
                    title="Remove from library"
                    aria-label={`Remove ${application.name} from library`}
                    onClick={() => onRemove(application)}
                  ><Trash2 size={15} /></button>
                </div>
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
  const [dashboardLoading, setDashboardLoading] = useState(true)
  const [dashboardError, setDashboardError] = useState('')
  const [search, setSearch] = useState('')
  const [platform, setPlatform] = useState('')
  const [activePage, setActivePage] = useState('Dashboard')
  const [applications, setApplications] = useState<ApplicationRecord[]>([])
  const [libraryLoading, setLibraryLoading] = useState(false)
  const [toast, setToast] = useState('')
  const [showAddDialog, setShowAddDialog] = useState(false)
  const [editingApplication, setEditingApplication] = useState<ApplicationRecord | null>(null)
  const [workspaces, setWorkspaces] = useState<WorkspaceRecord[]>([])
  const [showWorkspaceDialog, setShowWorkspaceDialog] = useState(false)
  const [editingWorkspace, setEditingWorkspace] = useState<WorkspaceRecord | null>(null)
  const [workspaceSaving, setWorkspaceSaving] = useState(false)
  const [workspaceResources, setWorkspaceResources] = useState<WorkspaceResourceInput[]>([])
  const [workspaceItemView, setWorkspaceItemView] = useState<'applications' | 'open-apps' | 'resources'>('applications')
  const [workspaceItemSearch, setWorkspaceItemSearch] = useState('')
  const [workspaceAppScanLoading, setWorkspaceAppScanLoading] = useState(false)
  const [workspaceOpenAppAddingKey, setWorkspaceOpenAppAddingKey] = useState<string | null>(null)
  const [draggedWorkspaceResourceIndex, setDraggedWorkspaceResourceIndex] = useState<number | null>(null)
  const [dragOverWorkspaceResourceIndex, setDragOverWorkspaceResourceIndex] = useState<number | null>(null)
  const [resources, setResources] = useState<SavedResource[]>([])
  const [showResourceDialog, setShowResourceDialog] = useState(false)
  const [editingResource, setEditingResource] = useState<SavedResource | null>(null)
  const [createResourceForWorkspace, setCreateResourceForWorkspace] = useState(false)
  const [resourceForm, setResourceForm] = useState<SavedResourceInput>({
    name: '',
    kind: 'website',
    pathOrUrl: '',
    description: '',
    category: 'Uncategorized',
    tags: '',
  })
  const [showQuickLaunch, setShowQuickLaunch] = useState(false)
  const [quickLaunchQuery, setQuickLaunchQuery] = useState('')
  const [launchHistory, setLaunchHistory] = useState<LaunchHistoryRecord[]>([])
  const [templates, setTemplates] = useState<WorkspaceTemplate[]>([])
  const [quickLaunchShortcut, setQuickLaunchShortcut] = useState('CommandOrControl+Shift+Space')
  const [launchOnStartup, setLaunchOnStartup] = useState(false)
  const [workspaceNotes, setWorkspaceNotes] = useState('')
  const [schedules, setSchedules] = useState<WorkspaceSchedule[]>([])
  const [scheduleDrafts, setScheduleDrafts] = useState<Record<number, ScheduleDraft>>({})
  const [scheduleLoading, setScheduleLoading] = useState(true)
  const [scheduleSavingWorkspaceId, setScheduleSavingWorkspaceId] = useState<number | null>(null)
  const [insights, setInsights] = useState<LaunchInsights | null>(null)
  const [portableMode, setPortableMode] = useState(false)
  const [openApplications, setOpenApplications] = useState<OpenApplication[]>([])
  const [openAppsLoading, setOpenAppsLoading] = useState(false)
  const [openApplicationTabDetails, setOpenApplicationTabDetails] =
    useState<OpenApplicationTabDetails | null>(null)
  const [openApplicationTabSearch, setOpenApplicationTabSearch] = useState('')
  const [openApplicationActivationPending, setOpenApplicationActivationPending] = useState(false)
  const [workspaceForm, setWorkspaceForm] = useState<WorkspaceInput>({
    name: '',
    description: '',
    color: '#6366f1',
    category: 'Uncategorized',
    tags: '',
    launchMode: 'sequential',
    launchDelayMs: 500,
  })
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

  async function loadDashboard() {
    setDashboardLoading(true)
    setDashboardError('')
    try {
      setDashboard(await window.workspaceBuddy.getDashboard())
    } catch (error) {
      setDashboardError(error instanceof Error ? error.message : 'Unable to load dashboard data')
    } finally {
      setDashboardLoading(false)
    }
  }

  useEffect(() => {
    void loadDashboard()
    void window.workspaceBuddy.getPlatform().then(setPlatform)
    void window.workspaceBuddy.applications.list()
      .then(setApplications)
      .catch((error: unknown) => setToast(error instanceof Error ? error.message : 'Unable to load applications'))
    void window.workspaceBuddy.workspaces.list().then(setWorkspaces)
    void window.workspaceBuddy.resources.list().then(setResources)
    void window.workspaceBuddy.productivity.history().then(setLaunchHistory)
    void window.workspaceBuddy.productivity.templates().then(setTemplates)
    void window.workspaceBuddy.productivity.getShortcut().then(setQuickLaunchShortcut)
    void window.workspaceBuddy.productivity.getLaunchOnStartup().then(setLaunchOnStartup)
    void window.workspaceBuddy.schedules.list()
      .then(setSchedules)
      .catch((error: unknown) => setToast(error instanceof Error ? error.message : 'Unable to load schedules'))
      .finally(() => setScheduleLoading(false))
    void window.workspaceBuddy.insights.get().then(setInsights)
    void window.workspaceBuddy.portable.get().then(setPortableMode)
    void refreshOpenApplications()
  }, [])

  useEffect(() => {
    if (!toast) return
    const timeout = window.setTimeout(() => setToast(''), 3200)
    return () => window.clearTimeout(timeout)
  }, [toast])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setShowQuickLaunch(true)
      }
      if (event.key === 'Escape') {
        setShowQuickLaunch(false)
        setOpenApplicationTabDetails(null)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  useEffect(() =>
    window.workspaceBuddy.onQuickLaunchOpen(() => {
      setQuickLaunchQuery('')
      setShowQuickLaunch(true)
    }),
  [])

  useEffect(() =>
    window.workspaceBuddy.onWorkspaceLaunchRequest((id) => {
      void (async () => {
        const workspace = workspaces.find((item) => item.id === id)
        if (workspace) await launchWorkspace(workspace)
      })()
    }),
  [workspaces])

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

  async function refreshWorkspaceApplications() {
    setWorkspaceAppScanLoading(true)
    try {
      setApplications(await window.workspaceBuddy.applications.discover())
      setDashboard(await window.workspaceBuddy.getDashboard())
      setToast('Installed applications refreshed')
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Unable to refresh application list')
    } finally {
      setWorkspaceAppScanLoading(false)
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

  function openWorkspaceEditor(workspace?: WorkspaceRecord) {
    setWorkspaceItemView('open-apps')
    setWorkspaceItemSearch('')
    setDraggedWorkspaceResourceIndex(null)
    setDragOverWorkspaceResourceIndex(null)
    if (workspace) {
      setEditingWorkspace(workspace)
      setWorkspaceForm({
        name: workspace.name,
        description: workspace.description,
        color: workspace.color,
        category: workspace.category,
        tags: workspace.tags,
        favorite: workspace.favorite,
        launchMode: workspace.launchMode,
        launchDelayMs: workspace.launchDelayMs,
      })
      setWorkspaceResources(workspace.resources.map((resource, index) => ({
        applicationId: resource.applicationId ?? undefined,
        kind: resource.kind,
        name: resource.name,
        pathOrUrl: resource.pathOrUrl ?? undefined,
        groupName: resource.groupName,
        position: index,
        launchDelayMs: resource.launchDelayMs,
        arguments: resource.arguments,
        workingDirectory: resource.workingDirectory ?? undefined,
        capturedWindowId: resource.capturedWindowId ?? undefined,
        capturedWindowTitle: resource.capturedWindowTitle ?? undefined,
        capturedTabTitles: resource.capturedTabTitles,
        capturedTabCaptureError: resource.capturedTabCaptureError ?? undefined,
      })))
      void window.workspaceBuddy.productivity.getWorkspaceNotes(workspace.id)
        .then(setWorkspaceNotes)
        .catch((error: unknown) => setToast(error instanceof Error ? error.message : 'Unable to load workspace notes'))
    } else {
      setEditingWorkspace(null)
      setWorkspaceForm({
        name: '',
        description: '',
        color: '#6366f1',
        category: 'Uncategorized',
        tags: '',
        launchMode: 'sequential',
        launchDelayMs: 500,
      })
      setWorkspaceResources([])
      setWorkspaceNotes('')
    }
    setShowWorkspaceDialog(true)
    void refreshOpenApplications()
  }

  async function saveWorkspace() {
    if (!workspaceForm.name.trim() || workspaceSaving) return
    setWorkspaceSaving(true)
    try {
      let saved: WorkspaceRecord
      if (editingWorkspace) {
        saved = await window.workspaceBuddy.workspaces.update(editingWorkspace.id, workspaceForm)
      } else {
        saved = await window.workspaceBuddy.workspaces.create(workspaceForm)
      }
      saved = await window.workspaceBuddy.workspaces.replaceResources(
        saved.id,
        workspaceResources.map((resource, index) => ({ ...resource, position: index })),
      )
      await window.workspaceBuddy.productivity.setWorkspaceNotes(saved.id, workspaceNotes)
      setWorkspaces((current) => {
        const remaining = current.filter((workspace) => workspace.id !== saved.id)
        return [saved, ...remaining].sort((a, b) => a.name.localeCompare(b.name))
      })
      setDashboard(await window.workspaceBuddy.getDashboard())
      setShowWorkspaceDialog(false)
      setEditingWorkspace(null)
      setToast(editingWorkspace ? 'Workspace updated' : 'Workspace created')
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Unable to save workspace')
    } finally {
      setWorkspaceSaving(false)
    }
  }

  async function removeWorkspace(workspace: WorkspaceRecord) {
    await window.workspaceBuddy.workspaces.remove(workspace.id)
    setWorkspaces((current) => current.filter((item) => item.id !== workspace.id))
    setDashboard(await window.workspaceBuddy.getDashboard())
    setToast(`${workspace.name} deleted`)
  }

  async function toggleWorkspaceFavorite(workspace: WorkspaceRecord) {
    const updated = await window.workspaceBuddy.workspaces.setFavorite(workspace.id, !workspace.favorite)
    setWorkspaces((current) => current.map((item) => item.id === updated.id ? updated : item))
  }

  async function launchWorkspace(workspace: WorkspaceRecord) {
    setToast(`Launching ${workspace.name}…`)
    const result = await window.workspaceBuddy.workspaces.launch(workspace.id)
    setToast(result.message)
    setDashboard(await window.workspaceBuddy.getDashboard())
  }

  function addApplicationRecordResource(
    application: ApplicationRecord,
    groupName = 'Applications',
    capturedWindow?: OpenApplication,
  ) {
    const capturedWindowId = capturedWindow
      ? getOpenApplicationIdentity(capturedWindow)
      : null
    const resource: WorkspaceResourceInput = {
      applicationId: application.id,
      kind: 'application',
      name: application.name,
      groupName,
      position: 0,
      launchDelayMs: 500,
      arguments: application.arguments,
      workingDirectory: application.workingDirectory ?? undefined,
      capturedWindowId: capturedWindowId ?? undefined,
      capturedWindowTitle: capturedWindow?.windowTitle,
      capturedTabTitles: capturedWindow?.tabTitles ?? [],
      capturedTabCaptureError: capturedWindow?.tabCaptureError ?? undefined,
    }
    setWorkspaceResources((current) => {
      if (current.some((item) => capturedWindowId
        ? item.capturedWindowId === capturedWindowId
        : item.applicationId === application.id)) return current
      return [...current, { ...resource, position: current.length }]
    })
  }

  function addApplicationResource(applicationId: number) {
    const application = applications.find((item) => item.id === applicationId)
    if (application) addApplicationRecordResource(application)
  }

  async function addOpenApplicationResource(openApplication: OpenApplication) {
    const identity = getOpenApplicationIdentity(openApplication)
    const uri = openApplication.uri?.trim() || null
    const executablePath = uri ? null : openApplication.executablePath.trim() || null
    if (!uri && !executablePath) {
      setToast(`${openApplication.name} has no launch target`)
      return
    }

    setWorkspaceOpenAppAddingKey(identity)
    try {
      const application = applications.find((candidate) =>
        (uri && candidate.uri?.toLowerCase() === uri.toLowerCase()) ||
        (executablePath && candidate.executablePath?.toLowerCase() === executablePath.toLowerCase()),
      ) ?? await window.workspaceBuddy.applications.create({
        name: openApplication.name,
        executablePath,
        uri,
        description: `Added from an open window: ${openApplication.windowTitle}`,
        category: 'Currently Open',
        source: 'open-session',
        iconDataUrl: openApplication.iconDataUrl,
      })

      setApplications((current) => [
        ...current.filter((item) => item.id !== application.id),
        application,
      ].sort((a, b) => a.name.localeCompare(b.name)))
      addApplicationRecordResource(application, 'Currently Open', openApplication)
      setToast(`${application.name} added to this workspace`)
    } catch (error) {
      setToast(error instanceof Error ? error.message : `Unable to add ${openApplication.name}`)
    } finally {
      setWorkspaceOpenAppAddingKey(null)
    }
  }

  function addSavedResource(resourceId: number) {
    const resource = resources.find((item) => item.id === resourceId)
    if (!resource || resource.kind === 'other') return
    const resourceKind = resource.kind
    const duplicate = workspaceResources.some((item) =>
      item.kind === resourceKind && item.pathOrUrl?.toLowerCase() === resource.pathOrUrl.toLowerCase(),
    )
    if (duplicate) return

    setWorkspaceResources((current) => [...current, {
      kind: resourceKind,
      name: resource.name,
      pathOrUrl: resource.pathOrUrl,
      groupName: resourceKind === 'website'
        ? 'Websites'
        : resourceKind === 'folder'
          ? 'Folders'
          : 'Files',
      position: current.length,
      launchDelayMs: 0,
    }])
  }

  function reorderWorkspaceResource(sourceIndex: number, destinationIndex: number) {
    setWorkspaceResources((current) => {
      if (
        sourceIndex === destinationIndex ||
        sourceIndex < 0 ||
        destinationIndex < 0 ||
        sourceIndex >= current.length ||
        destinationIndex >= current.length
      ) return current

      return reorderItems(current, sourceIndex, destinationIndex)
        .map((resource, position) => ({ ...resource, position }))
    })
  }

  function moveWorkspaceResource(index: number, direction: -1 | 1) {
    reorderWorkspaceResource(index, index + direction)
  }

  function removeWorkspaceResource(index: number) {
    setWorkspaceResources((current) => current
      .filter((_, resourceIndex) => resourceIndex !== index)
      .map((resource, position) => ({ ...resource, position })))
  }

  function openResourceEditor(resource?: SavedResource, addToWorkspace = false) {
    setCreateResourceForWorkspace(addToWorkspace)
    if (resource) {
      setEditingResource(resource)
      setResourceForm({
        name: resource.name,
        kind: resource.kind,
        pathOrUrl: resource.pathOrUrl,
        description: resource.description,
        category: resource.category,
        tags: resource.tags,
        favorite: resource.favorite,
        browser: resource.browser,
      })
    } else {
      setEditingResource(null)
      setResourceForm({
        name: '',
        kind: 'website',
        pathOrUrl: '',
        description: '',
        category: 'Uncategorized',
        tags: '',
      })
    }
    setShowResourceDialog(true)
  }

  function closeResourceEditor() {
    setShowResourceDialog(false)
    setCreateResourceForWorkspace(false)
  }

  async function pickResourceFile() {
    const selected = await window.workspaceBuddy.resources.pickFile()
    if (!selected) return
    const name = selected.split(/[\\\\/]/).pop()?.replace(/\.[^.]+$/, '') || 'Document'
    setResourceForm((current) => ({
      ...current,
      kind: current.kind === 'website' ? 'file' : current.kind,
      pathOrUrl: selected,
      name: current.name || name,
    }))
  }

  async function pickResourceFolder() {
    const selected = await window.workspaceBuddy.resources.pickFolder()
    if (!selected) return
    const name = selected.split(/[\\\\/]/).pop() || 'Folder'
    setResourceForm((current) => ({
      ...current,
      kind: 'folder',
      pathOrUrl: selected,
      name: current.name || name,
    }))
  }

  async function saveResource() {
    try {
      const duplicate = resources.find((resource) =>
        resource.id !== editingResource?.id &&
        resource.kind === resourceForm.kind &&
        resource.pathOrUrl.trim().toLowerCase() === resourceForm.pathOrUrl.trim().toLowerCase(),
      )
      if (duplicate) {
        setToast(`Duplicate detected: ${duplicate.name}`)
        return
      }

      let saved: SavedResource
      if (editingResource) {
        saved = await window.workspaceBuddy.resources.update(editingResource.id, resourceForm)
        setResources((current) => current.map((resource) => resource.id === saved.id ? saved : resource))
      } else {
        saved = await window.workspaceBuddy.resources.create(resourceForm)
        setResources((current) => [saved, ...current])
      }
      const savedKind = saved.kind
      if (createResourceForWorkspace && !editingResource && savedKind !== 'other') {
        setWorkspaceResources((current) => [...current, {
          kind: savedKind,
          name: saved.name,
          pathOrUrl: saved.pathOrUrl,
          groupName: savedKind === 'website' ? 'Websites' : savedKind === 'folder' ? 'Folders' : 'Files',
          position: current.length,
          launchDelayMs: 0,
        }])
        setWorkspaceItemView('resources')
        setWorkspaceItemSearch('')
      }
      setDashboard(await window.workspaceBuddy.getDashboard())
      setShowResourceDialog(false)
      setEditingResource(null)
      setCreateResourceForWorkspace(false)
      setToast(createResourceForWorkspace && !editingResource && savedKind !== 'other'
        ? `${saved.name} added to this workspace`
        : editingResource ? 'Resource updated' : 'Resource added')
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Unable to save resource')
    }
  }

  async function toggleResourceFavorite(resource: SavedResource) {
    const updated = await window.workspaceBuddy.resources.setFavorite(resource.id, !resource.favorite)
    setResources((current) => current.map((item) => item.id === updated.id ? updated : item))
  }

  async function removeResource(resource: SavedResource) {
    await window.workspaceBuddy.resources.remove(resource.id)
    setResources((current) => current.filter((item) => item.id !== resource.id))
    setDashboard(await window.workspaceBuddy.getDashboard())
    setToast(`${resource.name} removed`)
  }

  async function launchResource(resource: SavedResource) {
    const result = await window.workspaceBuddy.resources.launch(resource.id)
    setToast(result.message)
    setDashboard(await window.workspaceBuddy.getDashboard())
  }

  async function refreshProductivity() {
    setLaunchHistory(await window.workspaceBuddy.productivity.history())
    setTemplates(await window.workspaceBuddy.productivity.templates())
  }

  async function clearHistory() {
    await window.workspaceBuddy.productivity.clearHistory()
    setLaunchHistory([])
    setToast('Recent activity cleared')
  }

  async function createFromTemplate(template: WorkspaceTemplate) {
    const workspace = await window.workspaceBuddy.productivity.createFromTemplate(template.id)
    setWorkspaces((current) => [workspace, ...current])
    setDashboard(await window.workspaceBuddy.getDashboard())
    setToast(`${template.name} workspace created`)
  }

  async function setStartupEnabled(enabled: boolean) {
    await window.workspaceBuddy.productivity.setLaunchOnStartup(enabled)
    setLaunchOnStartup(enabled)
  }

  async function updateGlobalShortcut(shortcut: string) {
    try {
      const saved = await window.workspaceBuddy.productivity.setShortcut(shortcut)
      setQuickLaunchShortcut(saved)
      setToast('Global shortcut updated')
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Unable to register shortcut')
    }
  }

  function getScheduleDraft(workspaceId: number, schedule?: WorkspaceSchedule): ScheduleDraft {
    const savedSchedule = schedule ?? schedules.find((item) => item.workspaceId === workspaceId)
    return scheduleDrafts[workspaceId] ?? {
      time: savedSchedule?.time ?? '08:00',
      days: savedSchedule?.days ?? defaultScheduleDays,
    }
  }

  function updateScheduleDraft(
    workspaceId: number,
    update: (draft: ScheduleDraft) => ScheduleDraft,
  ) {
    const schedule = schedules.find((item) => item.workspaceId === workspaceId)
    setScheduleDrafts((current) => {
      const draft = current[workspaceId] ?? {
        time: schedule?.time ?? '08:00',
        days: schedule?.days ?? defaultScheduleDays,
      }
      return { ...current, [workspaceId]: update(draft) }
    })
  }

  async function saveWorkspaceSchedule(workspaceId: number) {
    const schedule = schedules.find((item) => item.workspaceId === workspaceId)
    const draft = getScheduleDraft(workspaceId, schedule)
    if (!draft.time || draft.days.length === 0) {
      setToast('Choose a time and at least one day')
      return
    }

    setScheduleSavingWorkspaceId(workspaceId)
    try {
      const saved = await window.workspaceBuddy.schedules.save({
        workspaceId,
        enabled: schedule?.enabled ?? true,
        time: draft.time,
        days: draft.days,
      })
      setSchedules((current) => [
        ...current.filter((item) => item.workspaceId !== workspaceId),
        saved,
      ].sort((a, b) => a.time.localeCompare(b.time)))
      setScheduleDrafts((current) => {
        const next = { ...current }
        delete next[workspaceId]
        return next
      })
      setToast(schedule ? 'Schedule updated' : 'Schedule added')
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Unable to save schedule')
    } finally {
      setScheduleSavingWorkspaceId(null)
    }
  }

  async function setWorkspaceScheduleEnabled(schedule: WorkspaceSchedule, enabled: boolean) {
    setScheduleSavingWorkspaceId(schedule.workspaceId)
    try {
      const saved = await window.workspaceBuddy.schedules.save({
        workspaceId: schedule.workspaceId,
        enabled,
        time: schedule.time,
        days: schedule.days,
      })
      setSchedules((current) => current.map((item) => item.id === saved.id ? saved : item))
      setToast(enabled ? 'Schedule resumed' : 'Schedule paused')
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Unable to update schedule')
    } finally {
      setScheduleSavingWorkspaceId(null)
    }
  }

  async function removeWorkspaceSchedule(schedule: WorkspaceSchedule) {
    setScheduleSavingWorkspaceId(schedule.workspaceId)
    try {
      await window.workspaceBuddy.schedules.remove(schedule.id)
      setSchedules((current) => current.filter((item) => item.id !== schedule.id))
      setScheduleDrafts((current) => {
        const next = { ...current }
        delete next[schedule.workspaceId]
        return next
      })
      setToast('Schedule removed')
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Unable to remove schedule')
    } finally {
      setScheduleSavingWorkspaceId(null)
    }
  }

  async function createBackup() {
    const result = await window.workspaceBuddy.backup.create()
    setToast(result.message)
  }

  async function restoreBackup() {
    const result = await window.workspaceBuddy.backup.restore()
    setToast(result.message)
    if (result.success) {
      setWorkspaces(await window.workspaceBuddy.workspaces.list())
      setApplications(await window.workspaceBuddy.applications.list())
      setResources(await window.workspaceBuddy.resources.list())
      setSchedules(await window.workspaceBuddy.schedules.list())
      setScheduleDrafts({})
      setDashboard(await window.workspaceBuddy.getDashboard())
    }
  }

  async function exportWorkspace(workspace: WorkspaceRecord) {
    const result = await window.workspaceBuddy.workspacesTransfer.export(workspace.id)
    setToast(result.message)
  }

  async function importWorkspace() {
    const result = await window.workspaceBuddy.workspacesTransfer.import()
    setToast(result.message)
    if (result.success) {
      setWorkspaces(await window.workspaceBuddy.workspaces.list())
      setDashboard(await window.workspaceBuddy.getDashboard())
    }
  }

  async function refreshInsights() {
    setInsights(await window.workspaceBuddy.insights.get())
  }

  async function refreshOpenApplications() {
    setOpenAppsLoading(true)
    try {
      setOpenApplications(await window.workspaceBuddy.openApps.list())
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Unable to capture open applications')
    } finally {
      setOpenAppsLoading(false)
    }
  }

  function showOpenApplicationTabDetails(application: OpenApplication) {
    setOpenApplicationTabSearch('')
    setOpenApplicationTabDetails({
      applicationName: application.name,
      windowTitle: application.windowTitle,
      tabTitles: application.tabTitles,
      error: application.tabCaptureError,
      processId: application.processId,
      windowHandle: application.windowHandle,
      applicationId: null,
    })
  }

  function findOpenApplicationForWorkspaceResource(
    resource: WorkspaceResourceInput,
    application: ApplicationRecord | undefined,
  ): OpenApplication | undefined {
    if (!application) return undefined
    const candidates = openApplications.filter((candidate) =>
      application.uri
        ? candidate.uri?.toLowerCase() === application.uri.toLowerCase()
        : Boolean(application.executablePath) &&
          candidate.executablePath.toLowerCase() === application.executablePath?.toLowerCase(),
    )
    if (resource.capturedWindowId) {
      const capturedWindow = candidates.find((candidate) =>
        getOpenApplicationIdentity(candidate) === resource.capturedWindowId,
      )
      if (capturedWindow) return capturedWindow
    }
    const capturedWindowTitle = resource.capturedWindowTitle?.toLowerCase()
    if (capturedWindowTitle) {
      const titleMatch = candidates.find((candidate) =>
        candidate.windowTitle.toLowerCase() === capturedWindowTitle,
      )
      if (titleMatch) return titleMatch
    }
    return candidates[0]
  }

  function showWorkspaceResourceTabDetails(
    resource: WorkspaceResourceInput,
    application: ApplicationRecord | undefined,
  ) {
    const liveWindow = findOpenApplicationForWorkspaceResource(resource, application)
    if (liveWindow) {
      showOpenApplicationTabDetails(liveWindow)
      return
    }
    setOpenApplicationTabSearch('')
    setOpenApplicationTabDetails({
      applicationName: resource.name,
      windowTitle: resource.capturedWindowTitle ?? 'Saved workspace window',
      tabTitles: resource.capturedTabTitles ?? [],
      error: resource.capturedTabCaptureError ?? null,
      processId: null,
      windowHandle: null,
      applicationId: application?.id ?? null,
    })
  }

  async function openWorkspaceApplication(
    resource: WorkspaceResourceInput,
    application: ApplicationRecord,
  ) {
    const liveWindow = findOpenApplicationForWorkspaceResource(resource, application)
    if (liveWindow) {
      await activateOpenApplication(liveWindow)
      return
    }
    await launchApplication(application)
  }

  async function openTabDetailsWindow() {
    if (!openApplicationTabDetails) return
    if (tabDetailsWindowTarget) {
      await activateOpenApplication(tabDetailsWindowTarget)
      return
    }
    const application = applications.find((item) => item.id === openApplicationTabDetails.applicationId)
    if (application) await launchApplication(application)
  }

  async function activateOpenApplication(
    application: Pick<OpenApplication, 'processId' | 'windowHandle' | 'name'>,
    tabIndex?: number,
    tabTitle?: string,
  ) {
    try {
      setOpenApplicationActivationPending(true)
      const result = await window.workspaceBuddy.openApps.activate({
        processId: application.processId,
        windowHandle: application.windowHandle,
        tabIndex,
        tabTitle,
      })
      if (!result.success) {
        setToast(result.message)
        return
      }
      setToast(`${application.name}: ${result.message}`)
    } catch (error) {
      setToast(error instanceof Error ? error.message : `Unable to activate ${application.name}`)
    } finally {
      setOpenApplicationActivationPending(false)
    }
  }

  async function saveOpenApplicationsAsWorkspace() {
    if (openApplications.length === 0) {
      setToast('No open applications found')
      return
    }
    const date = new Date()
    const name = `Open Session ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
    try {
      const workspace = await window.workspaceBuddy.openApps.saveWorkspace(name, openApplications)
      setWorkspaces((current) => [workspace, ...current.filter((item) => item.id !== workspace.id)])
      setDashboard(await window.workspaceBuddy.getDashboard())
      const applicationCount = new Set(
        openApplications
          .map((application) => application.executablePath.toLowerCase())
          .filter(Boolean),
      ).size
      setToast(`Saved ${applicationCount} application(s) from ${openApplications.length} open window(s) as ${workspace.name}`)
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Unable to save open session')
    }
  }

  const filteredApplications = applications.filter((application) => {
    const query = search.trim().toLowerCase()
    return `${application.name} ${application.publisher ?? ''} ${application.category} ${application.tags}`
      .toLowerCase()
      .includes(query)
  })
  const filteredWorkspaces = workspaces.filter((workspace) => {
    const query = search.trim().toLowerCase()
    return `${workspace.name} ${workspace.description} ${workspace.category} ${workspace.tags}`
      .toLowerCase()
      .includes(query)
  })

  const quickLaunchItems = [
    ...workspaces.map((workspace) => ({
      id: `workspace-${workspace.id}`,
      name: workspace.name,
      detail: 'Workspace',
      kind: 'workspace' as const,
      targetId: workspace.id,
    })),
    ...applications.map((application) => ({
      id: `application-${application.id}`,
      name: application.name,
      detail: application.category,
      kind: 'application' as const,
      targetId: application.id,
    })),
    ...resources.map((resource) => ({
      id: `resource-${resource.id}`,
      name: resource.name,
      detail: resource.kind,
      kind: 'resource' as const,
      targetId: resource.id,
    })),
  ].filter((item) =>
    `${item.name} ${item.detail}`.toLowerCase().includes(quickLaunchQuery.toLowerCase()),
  ).slice(0, 8)
  const dashboardQuery = search.trim().toLowerCase()
  const dashboardWorkspaceResults = (dashboard?.workspaces ?? []).filter((workspace) =>
    workspace.name.toLowerCase().includes(dashboardQuery),
  )
  const dashboardOpenApplicationResults = openApplications.filter((application) =>
    `${application.name} ${application.windowTitle}`.toLowerCase().includes(dashboardQuery),
  )
  const allFavoriteItems: FavoriteItem[] = [
    ...workspaces.filter((workspace) => workspace.favorite).map((workspace) => ({
      id: `workspace-${workspace.id}`,
      name: workspace.name,
      type: 'Workspace' as const,
      detail: workspace.description || 'Saved workspace',
      category: workspace.category,
      target: `${workspace.resources.length} launch item${workspace.resources.length === 1 ? '' : 's'}`,
      icon: <Boxes size={18} />,
      available: true,
      actionLabel: 'Launch' as const,
      onOpen: () => void launchWorkspace(workspace),
      onUnfavorite: () => void toggleWorkspaceFavorite(workspace),
    })),
    ...applications.filter((application) => application.favorite).map((application) => ({
      id: `application-${application.id}`,
      name: application.name,
      type: 'Application' as const,
      detail: application.publisher || 'Saved application',
      category: application.category,
      target: applicationTargetLabel(application),
      icon: <ApplicationIconView application={application} />,
      available: application.isAvailable,
      actionLabel: 'Launch' as const,
      onOpen: () => void launchApplication(application),
      onUnfavorite: () => void toggleFavorite(application),
    })),
    ...resources.filter((resource) => resource.favorite).map((resource) => ({
      id: `resource-${resource.id}`,
      name: resource.name,
      type: 'Resource' as const,
      detail: resource.description || 'Saved resource',
      category: resource.kind,
      target: resource.pathOrUrl,
      icon: resource.kind === 'website'
        ? <Globe2 size={18} />
        : resource.kind === 'folder'
          ? <FolderClosed size={18} />
          : <FileText size={18} />,
      available: resource.isAvailable,
      actionLabel: 'Open' as const,
      onOpen: () => void launchResource(resource),
      onUnfavorite: () => void toggleResourceFavorite(resource),
    })),
  ]
  const favoriteItems = allFavoriteItems.filter((item) =>
    `${item.name} ${item.type} ${item.detail} ${item.category} ${item.target}`
      .toLowerCase()
      .includes(dashboardQuery),
  )
  const workspaceItemQuery = workspaceItemSearch.trim().toLowerCase()
  const workspaceApplicationChoices = applications.filter((application) =>
    isUsefulApplication(application.name, application.source) &&
    `${application.name} ${application.publisher ?? ''} ${application.category}`
      .toLowerCase()
      .includes(workspaceItemQuery),
  )
  const openApplicationChoices = getOpenApplicationChoices(openApplications)
    .filter((application) => isUsefulApplication(application.name, 'open-session'))
  const workspaceOpenApplicationChoices = openApplicationChoices.filter((application) =>
    `${application.name} ${application.windowTitle} ${application.executablePath} ${application.uri ?? ''}`
      .toLowerCase()
      .includes(workspaceItemQuery),
  )
  const workspaceResourceChoices = resources.filter((resource) =>
    resource.kind !== 'other' &&
    `${resource.name} ${resource.pathOrUrl} ${resource.kind}`
      .toLowerCase()
      .includes(workspaceItemQuery),
  )
  const visibleCapturedTabs = openApplicationTabDetails?.tabTitles
    .map((title, index) => ({ title, index }))
    .filter(({ title }) => title.toLowerCase().includes(openApplicationTabSearch.trim().toLowerCase())) ?? []
  const tabDetailsWindowTarget = openApplicationTabDetails?.processId !== null &&
    openApplicationTabDetails?.windowHandle !== null &&
    openApplicationTabDetails
    ? {
      processId: openApplicationTabDetails.processId,
      windowHandle: openApplicationTabDetails.windowHandle,
      name: openApplicationTabDetails.applicationName,
    }
    : null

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
              totalCount={applications.length}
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
          ) : activePage === 'My Workspaces' ? (
            <WorkspaceLibrary
              workspaces={filteredWorkspaces}
              totalCount={workspaces.length}
              search={search}
              onSearch={setSearch}
              onCreate={() => openWorkspaceEditor()}
              onEdit={openWorkspaceEditor}
              onFavorite={toggleWorkspaceFavorite}
              onRemove={removeWorkspace}
              onLaunch={launchWorkspace}
            />
          ) : activePage === 'All Resources' ? (
            <ResourceLibrary
              resources={resources.filter((resource) => {
                const query = search.trim().toLowerCase()
                return `${resource.name} ${resource.pathOrUrl} ${resource.category} ${resource.tags}`
                  .toLowerCase()
                  .includes(query)
              })}
              totalCount={resources.length}
              search={search}
              onSearch={setSearch}
              onAdd={() => openResourceEditor()}
              onEdit={openResourceEditor}
              onFavorite={toggleResourceFavorite}
              onRemove={removeResource}
              onLaunch={launchResource}
            />
          ) : activePage === 'Favorites' ? (
            <section className="favorites-page">
              <div className="welcome">
                <div>
                  <p className="eyebrow">Quick access to the things you use most</p>
                  <h1>Favorites</h1>
                </div>
              </div>
              <div className="favorites-summary">
                <span>
                  {dashboardQuery
                    ? `${favoriteItems.length} of ${allFavoriteItems.length} favorites`
                    : `${allFavoriteItems.length} favorite${allFavoriteItems.length === 1 ? '' : 's'}`}
                </span>
                {dashboardQuery && (
                  <button type="button" onClick={() => setSearch('')}>Clear search</button>
                )}
              </div>
              {favoriteItems.length === 0 ? (
                <div className="empty-state library-empty">
                  <div className="empty-icon"><Heart size={24} /></div>
                  <h3>{dashboardQuery ? 'No matching favorites' : 'No favorites yet'}</h3>
                  <p>
                    {dashboardQuery
                      ? 'Try another search or clear the current filter.'
                      : 'Favorite a workspace, application, or resource to keep it close at hand.'}
                  </p>
                  {dashboardQuery ? (
                    <button className="secondary-button" type="button" onClick={() => setSearch('')}>
                      Clear search
                    </button>
                  ) : (
                    <div className="button-row">
                      <button className="secondary-button" type="button" onClick={() => setActivePage('My Workspaces')}>Browse workspaces</button>
                      <button className="secondary-button" type="button" onClick={() => setActivePage('All Applications')}>Browse applications</button>
                      <button className="secondary-button" type="button" onClick={() => setActivePage('All Resources')}>Browse resources</button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="favorite-grid">
                  {favoriteItems.map((item) => (
                    <article className="favorite-card content-card content-card-interactive" key={item.id}>
                      <div className="favorite-card-header">
                        <span className="favorite-card-icon">{item.icon}</span>
                        <div className="favorite-card-title">
                          <span>{item.type}</span>
                          <h3 title={item.name}>{item.name}</h3>
                        </div>
                        <button
                          className="icon-button favorite-button is-favorite"
                          type="button"
                          title={`Remove ${item.name} from favorites`}
                          aria-label={`Remove ${item.name} from favorites`}
                          onClick={item.onUnfavorite}
                        >
                          <Heart size={16} fill="currentColor" />
                        </button>
                      </div>
                      <div className="favorite-card-details">
                        <p>{item.detail}</p>
                        <span className="favorite-card-category">{item.category || 'Uncategorized'}</span>
                        <p className="favorite-card-target" title={item.target}>{item.target}</p>
                      </div>
                      <div className="favorite-card-footer">
                        <span className={`favorite-card-availability ${item.available ? 'ready' : 'unavailable'}`}>
                          {item.available ? 'Ready' : 'Unavailable'}
                        </span>
                        <button className="launch-button" type="button" onClick={item.onOpen} disabled={!item.available}>
                          <ExternalLink size={14} />
                          {item.actionLabel}
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          ) : activePage === 'Recent Activity' ? (
            <section>
              <div className="welcome">
                <div>
                  <p className="eyebrow">Launch history</p>
                  <h1>Recent Activity</h1>
                </div>
                <button className="secondary-button" type="button" onClick={clearHistory}>
                  <Trash2 size={15} />
                  Clear history
                </button>
              </div>
              {launchHistory.length === 0 ? (
                <div className="empty-state library-empty">
                  <div className="empty-icon"><History size={24} /></div>
                  <h3>No recent activity</h3>
                  <p>Applications and workspaces launched from the app will appear here.</p>
                </div>
              ) : (
                <div className="history-list">
                  {launchHistory.map((entry) => (
                    <article className="history-row content-card" key={entry.id}>
                      <div className={`history-status ${entry.status}`} />
                      <div className="history-info">
                        <strong>{entry.resourceName}</strong>
                        <span>{entry.resourceType} · {entry.status}</span>
                        {entry.errorMessage && <p>{entry.errorMessage}</p>}
                      </div>
                      <time>{new Date(entry.launchedAt).toLocaleString()}</time>
                    </article>
                  ))}
                </div>
              )}
            </section>
          ) : activePage === 'Templates' ? (
            <section>
              <div className="welcome">
                <div>
                  <p className="eyebrow">Workspace starters</p>
                  <h1>Templates</h1>
                </div>
              </div>
              <div className="template-grid">
                {templates.map((template) => (
                  <article className="template-card content-card content-card-interactive" key={template.id}>
                    <div className="template-preview" style={{ background: `linear-gradient(135deg, ${template.color}55, #202430)` }}>
                      <Sparkles size={20} />
                    </div>
                    <div className="template-card-content">
                      <span className="template-category">{template.category}</span>
                      <h3>{template.name}</h3>
                      <p>{template.description}</p>
                      <button className="secondary-button" type="button" onClick={() => createFromTemplate(template)}>
                        <Plus size={15} />
                        Use template
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ) : activePage === 'Scheduled Launches' ? (
            <section className="scheduled-launches-page">
              <div className="welcome">
                <div>
                  <p className="eyebrow">Recurring workspace schedules</p>
                  <h1>Scheduled Launches</h1>
                </div>
              </div>
              <div className="schedule-help">
                <Clock3 size={16} />
                <span>Set one recurring schedule per workspace. Schedules use local time and require WorkSpace Buddy to be running.</span>
              </div>
              {workspaces.length === 0 ? (
                <div className="empty-state library-empty">
                  <h3>No workspaces available</h3>
                  <p>Create a workspace before adding a schedule.</p>
                  <button className="primary-button" type="button" onClick={() => openWorkspaceEditor()}>
                    <Plus size={15} />
                    Create workspace
                  </button>
                </div>
              ) : scheduleLoading ? (
                <div className="library-loading">Loading schedules…</div>
              ) : (
                <div className="schedule-list" aria-label="Workspace schedules">
                  {workspaces.map((workspace) => {
                    const schedule = schedules.find((item) => item.workspaceId === workspace.id)
                    const draft = getScheduleDraft(workspace.id, schedule)
                    const nextRun = getNextScheduleRun(draft.time, draft.days, now)
                    const scheduleIsBusy = scheduleSavingWorkspaceId !== null
                    const scheduleStateClass = !schedule ? 'not-set' : schedule.enabled ? 'enabled' : 'paused'
                    const scheduleStateLabel = !schedule ? 'Not scheduled' : schedule.enabled ? 'Active' : 'Paused'
                    return (
                      <article className="schedule-card content-card content-card-interactive" key={workspace.id}>
                        <div className="schedule-card-header">
                          <div className="schedule-workspace">
                            <p className="eyebrow">{schedule ? 'Recurring schedule' : 'Workspace'}</p>
                            <h3>{workspace.name}</h3>
                            {workspace.description && <p>{workspace.description}</p>}
                          </div>
                          <div className="schedule-card-state">
                            <span className={`schedule-status ${scheduleStateClass}`}>{scheduleStateLabel}</span>
                            {schedule && (
                              <button
                                className="schedule-pause-button"
                                type="button"
                                onClick={() => void setWorkspaceScheduleEnabled(schedule, !schedule.enabled)}
                                disabled={scheduleIsBusy}
                                aria-label={`${schedule.enabled ? 'Pause' : 'Resume'} schedule for ${workspace.name}`}
                              >
                                {schedule.enabled ? <Pause size={13} /> : <Play size={13} />}
                                {schedule.enabled ? 'Pause' : 'Resume'}
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="schedule-editor">
                          <label className="schedule-time-control">
                            <span>Launch time</span>
                            <input
                              type="time"
                              value={draft.time}
                              onChange={(event) => updateScheduleDraft(workspace.id, (current) => ({
                                ...current,
                                time: event.target.value,
                              }))}
                              disabled={scheduleIsBusy}
                            />
                            <small>Local time</small>
                          </label>
                          <div className="schedule-days-control">
                            <div className="schedule-days-heading">
                              <span>Repeat on</span>
                              <small>{draft.days.length ? 'Choose one or more days' : 'Select at least one day'}</small>
                            </div>
                            <div className="schedule-day-options" role="group" aria-label={`Repeat days for ${workspace.name}`}>
                              {scheduleDayOptions.map(({ day, short, full }) => {
                                const isSelected = draft.days.includes(day)
                                return (
                                  <button
                                    className={isSelected ? 'selected' : ''}
                                    type="button"
                                    key={day}
                                    aria-pressed={isSelected}
                                    title={full}
                                    onClick={() => updateScheduleDraft(workspace.id, (current) => ({
                                      ...current,
                                      days: isSelected
                                        ? current.days.filter((value) => value !== day)
                                        : [...current.days, day],
                                    }))}
                                    disabled={scheduleIsBusy}
                                  >
                                    {short}
                                  </button>
                                )
                              })}
                            </div>
                          </div>
                        </div>

                        <div className="schedule-card-footer">
                          <p className="schedule-next-run">
                            {nextRun
                              ? `${schedule?.enabled === false ? 'Next run if resumed' : 'Next run'}: ${formatScheduleRun(nextRun, now)}`
                              : 'Choose a time and at least one day'}
                          </p>
                          <div className="schedule-card-actions">
                            {schedule && (
                              <button
                                className="icon-button"
                                type="button"
                                title="Remove schedule"
                                aria-label={`Remove schedule for ${workspace.name}`}
                                onClick={() => void removeWorkspaceSchedule(schedule)}
                                disabled={scheduleIsBusy}
                              >
                                <Trash2 size={15} />
                              </button>
                            )}
                            <button
                              className="primary-button"
                              type="button"
                              onClick={() => void saveWorkspaceSchedule(workspace.id)}
                              disabled={scheduleIsBusy || !draft.time || draft.days.length === 0}
                            >
                              <Clock3 size={14} />
                              {schedule ? 'Save changes' : 'Add schedule'}
                            </button>
                          </div>
                        </div>
                      </article>
                    )
                  })}
                </div>
              )}
            </section>
          ) : activePage === 'Backups' ? (
            <section>
              <div className="welcome">
                <div>
                  <p className="eyebrow">Local data</p>
                  <h1>Backups</h1>
                </div>
                <div className="button-row">
                  <button className="secondary-button" type="button" onClick={() => void importWorkspace()}>
                    <Plus size={15} />
                    Import workspace
                  </button>
                  <button className="primary-button" type="button" onClick={() => void createBackup()}>
                    <FolderClosed size={15} />
                    Create backup
                  </button>
                </div>
              </div>
              <div className="settings-grid">
                <article className="settings-card content-card">
                  <div>
                    <h3>Full backup</h3>
                    <p>Create a versioned JSON snapshot of applications, resources, workspaces, and settings.</p>
                  </div>
                  <button className="secondary-button" type="button" onClick={() => void restoreBackup()}>Restore backup</button>
                </article>
                {workspaces.map((workspace) => (
                  <article className="settings-card content-card" key={workspace.id}>
                    <div>
                      <h3>{workspace.name}</h3>
                      <p>Export this workspace as a standalone JSON file.</p>
                    </div>
                    <button className="secondary-button" type="button" onClick={() => void exportWorkspace(workspace)}>
                      <ExternalLink size={15} />
                      Export
                    </button>
                  </article>
                ))}
              </div>
            </section>
          ) : activePage === 'Productivity Insights' ? (
            <section>
              <div className="welcome">
                <div>
                  <p className="eyebrow">Optional local analysis</p>
                  <h1>Productivity Insights</h1>
                </div>
                <button className="secondary-button" type="button" onClick={() => void refreshInsights()}>
                  <RefreshCw size={15} />
                  Refresh
                </button>
              </div>
              <div className="stats-grid">
                <article className="stat-card content-card"><div><span>Total launches</span><strong>{insights?.totalLaunches ?? 0}</strong></div></article>
                <article className="stat-card content-card"><div><span>Failed launches</span><strong>{insights?.failedLaunches ?? 0}</strong></div></article>
                <article className="stat-card content-card"><div><span>Success rate</span><strong>{insights?.successRate ?? 100}%</strong></div></article>
              </div>
              <div className="insights-grid">
                <article className="settings-card insights-card content-card">
                  <h3>Top applications</h3>
                  {(insights?.applications ?? []).map((application) => (
                    <div className="insight-row" key={application.id}><span>{application.name}</span><strong>{application.launchCount}</strong></div>
                  ))}
                </article>
                <article className="settings-card insights-card content-card">
                  <h3>Top workspaces</h3>
                  {(insights?.workspaces ?? []).map((workspace, index) => (
                    <div className="insight-row" key={`${workspace.id}-${index}`}><span>{workspace.name}</span><strong>{workspace.launchCount}</strong></div>
                  ))}
                </article>
              </div>
            </section>
          ) : activePage === 'Settings' ? (
            <section>
              <div className="welcome">
                <div>
                  <p className="eyebrow">Application preferences</p>
                  <h1>Settings</h1>
                </div>
              </div>
              <div className="settings-grid">
                <article className="settings-card content-card">
                  <div>
                    <h3>Launch on Windows startup</h3>
                    <p>Register WorkSpace Buddy with Windows login items.</p>
                  </div>
                  <label className="toggle">
                    <input type="checkbox" checked={launchOnStartup} onChange={(event) => void setStartupEnabled(event.target.checked)} />
                    <span />
                  </label>
                </article>
                <article className="settings-card content-card">
                  <div>
                    <h3>Quick Launch global shortcut</h3>
                    <p>Example: CommandOrControl+Shift+Space</p>
                  </div>
                  <input
                    className="shortcut-input"
                    value={quickLaunchShortcut}
                    onChange={(event) => setQuickLaunchShortcut(event.target.value)}
                    onBlur={() => void updateGlobalShortcut(quickLaunchShortcut)}
                  />
                </article>
                <article className="settings-card content-card">
                  <div>
                    <h3>Portable mode</h3>
                    <p>Not enabled: moving the SQLite database requires a validated storage-migration pass.</p>
                  </div>
                  <label className="toggle">
                    <input
                      type="checkbox"
                      checked={portableMode}
                      onChange={(event) => {
                        if (event.target.checked) {
                          setToast('Portable mode migration is not enabled until the storage migration pass')
                        } else {
                          void window.workspaceBuddy.portable.set(false).then(() => setPortableMode(false))
                        }
                      }}
                    />
                    <span />
                  </label>
                </article>
              </div>
            </section>
          ) : (
          <>
          <section className="welcome">
            <div>
              <p className="eyebrow">{formatDate(now)}</p>
              <h1>{formatGreeting(now)}</h1>
            </div>
            <button className="primary-button" type="button" onClick={() => openWorkspaceEditor()}>
              <Plus size={17} />
              New workspace
            </button>
          </section>

          <section className="stats-grid" aria-label="Productivity statistics">
            <article className="stat-card content-card">
              <div className="stat-icon violet"><Boxes size={18} /></div>
              <div><span>Workspaces</span><strong>{dashboard?.statistics.workspaces ?? (dashboardLoading ? '…' : '—')}</strong></div>
            </article>
            <article className="stat-card content-card">
              <div className="stat-icon blue"><AppWindow size={18} /></div>
              <div><span>Applications</span><strong>{dashboard?.statistics.applications ?? (dashboardLoading ? '…' : '—')}</strong></div>
            </article>
            <article className="stat-card content-card">
              <div className="stat-icon amber"><Globe2 size={18} /></div>
              <div><span>Resources</span><strong>{dashboard?.statistics.resources ?? (dashboardLoading ? '…' : '—')}</strong></div>
            </article>
            <article className="stat-card content-card">
              <div className="stat-icon green"><Zap size={18} /></div>
              <div><span>Total launches</span><strong>{dashboard?.statistics.launches ?? (dashboardLoading ? '…' : '—')}</strong></div>
            </article>
          </section>

          <section className="open-apps-section">
            <div className="section-heading">
              <div>
                <p className="eyebrow">Current session</p>
                <h2>Currently open applications</h2>
              </div>
              <div className="button-row">
                <button className="secondary-button" type="button" onClick={() => void refreshOpenApplications()} disabled={openAppsLoading}>
                  <RefreshCw size={15} className={openAppsLoading ? 'spinning' : ''} />
                  Refresh
                </button>
                <button className="primary-button" type="button" onClick={() => void saveOpenApplicationsAsWorkspace()} disabled={openApplications.length === 0}>
                  <Plus size={16} />
                  Save as workspace
                </button>
              </div>
            </div>

            {openAppsLoading ? (
              <div className="open-apps-loading">Scanning visible Windows applications…</div>
            ) : dashboardOpenApplicationResults.length === 0 ? (
              <div className="open-apps-empty">
                {dashboardQuery ? 'No open applications match your search.' : 'No visible desktop applications found.'}
              </div>
            ) : (
              <div className="open-apps-grid">
                {dashboardOpenApplicationResults.map((application) => (
                  <article
                    className="open-app-card content-card"
                    key={`${application.processId}-${application.windowHandle}`}
                  >
                    <button
                      className="open-app-card-activate"
                      type="button"
                      onClick={() => void activateOpenApplication(application)}
                      aria-label={`Activate ${application.name} window: ${application.windowTitle}`}
                    >
                      <span className="open-app-icon">
                        {application.iconDataUrl
                          ? <img src={application.iconDataUrl} alt="" />
                          : <AppWindow size={18} />}
                      </span>
                      <span className="open-app-card-copy">
                        <strong>{application.name}</strong>
                        <small title={application.windowTitle}>{application.windowTitle}</small>
                        <small className="open-app-tab-count">
                          {application.tabTitles.length > 0
                            ? `${application.tabTitles.length} accessible tab${application.tabTitles.length === 1 ? '' : 's'}`
                            : 'No accessible tabs'}
                        </small>
                      </span>
                      <ExternalLink size={14} className="open-app-activate-icon" />
                    </button>
                    <button
                      className="open-app-details-button"
                      type="button"
                      onClick={() => showOpenApplicationTabDetails(application)}
                      aria-label={`View ${application.name} window and tab details`}
                      title="View tab details"
                    >
                      <List size={15} />
                    </button>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="workspace-section">
            <div className="section-heading">
              <div>
                <p className="eyebrow">Overview</p>
                <h2>Recent workspaces</h2>
              </div>
              <button className="text-button" type="button" onClick={() => setActivePage('My Workspaces')}>View all</button>
            </div>

            {dashboardLoading ? (
              <div className="library-loading">Loading recent workspaces…</div>
            ) : dashboardError ? (
              <div className="empty-state">
                <h3>Dashboard data could not be loaded</h3>
                <p>{dashboardError}</p>
                <button className="secondary-button" type="button" onClick={() => void loadDashboard()}>
                  <RefreshCw size={15} />
                  Retry
                </button>
              </div>
            ) : dashboardWorkspaceResults.length ? (
              <div className="workspace-grid">
                {dashboardWorkspaceResults.map((workspace) => (
                  <button
                    className="workspace-card content-card content-card-interactive"
                    key={workspace.id}
                    type="button"
                    aria-label={`View ${workspace.name} in My Workspaces`}
                    onClick={() => setActivePage('My Workspaces')}
                  >
                    <div className="workspace-card-heading">
                      <div className="workspace-preview"><Boxes size={18} /></div>
                      <span>Workspace</span>
                    </div>
                    <h3>{workspace.name}</h3>
                    <p>Updated {new Date(workspace.updatedAt).toLocaleDateString()}</p>
                    <span className="workspace-card-link">
                      View in My Workspaces
                      <ExternalLink size={13} />
                    </span>
                  </button>
                ))}
              </div>
            ) : dashboardQuery ? (
              <div className="empty-state">
                <h3>No matching workspaces</h3>
                <p>Try a different search, or clear the search field to see recent workspaces.</p>
              </div>
            ) : (
              <div className="empty-state">
                <div className="empty-icon"><Boxes size={24} /></div>
                <h3>Create your first workspace</h3>
                <p>Bring together the apps, websites, files, and folders you use for a task.</p>
                <button className="secondary-button" type="button" onClick={() => openWorkspaceEditor()}>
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
      {showQuickLaunch && (
        <div className="dialog-backdrop quick-launch-backdrop" role="presentation">
          <section className="quick-launch" role="dialog" aria-modal="true" aria-label="Quick Launch">
            <label className="quick-launch-search">
              <Command size={17} />
              <input
                autoFocus
                value={quickLaunchQuery}
                onChange={(event) => setQuickLaunchQuery(event.target.value)}
                placeholder="Search workspaces, applications, resources..."
              />
              <kbd>Esc</kbd>
            </label>
            <div className="quick-launch-results">
              {quickLaunchItems.length === 0 ? (
                <div className="quick-launch-empty">No matching items</div>
              ) : quickLaunchItems.map((item) => (
                <button
                  className="quick-launch-result"
                  type="button"
                  key={item.id}
                  onClick={async () => {
                    if (item.kind === 'workspace') {
                      await launchWorkspace(workspaces.find((workspace) => workspace.id === item.targetId)!)
                    } else if (item.kind === 'application') {
                      await launchApplication(applications.find((application) => application.id === item.targetId)!)
                    } else {
                      await launchResource(resources.find((resource) => resource.id === item.targetId)!)
                    }
                    setShowQuickLaunch(false)
                    setQuickLaunchQuery('')
                    await refreshProductivity()
                  }}
                >
                  <div className="quick-launch-icon">
                    {item.kind === 'workspace' ? <Boxes size={16} /> : item.kind === 'application' ? <AppWindow size={16} /> : <FolderClosed size={16} />}
                  </div>
                  <div>
                    <strong>{item.name}</strong>
                    <span>{item.detail}</span>
                  </div>
                  <ExternalLink size={14} />
                </button>
              ))}
            </div>
          </section>
        </div>
      )}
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
      {showWorkspaceDialog && (
        <div className="dialog-backdrop" role="presentation">
          <section className="dialog workspace-dialog" role="dialog" aria-modal="true" aria-label={editingWorkspace ? 'Edit workspace' : 'Create workspace'}>
            <div className="dialog-header">
              <div>
                <p className="eyebrow">{editingWorkspace ? 'Workspace settings' : 'New workspace'}</p>
                <h2>{editingWorkspace ? 'Edit workspace' : 'Create workspace'}</h2>
                <p className="workspace-dialog-help">Choose what to open, then arrange the launch order.</p>
              </div>
              <button className="icon-button" type="button" onClick={() => setShowWorkspaceDialog(false)}>×</button>
            </div>
            <label className="field field-wide workspace-name-field">
              <span>Workspace name</span>
              <input
                autoFocus
                placeholder="For example, Design work or Study session"
                value={workspaceForm.name}
                onChange={(event) => setWorkspaceForm({ ...workspaceForm, name: event.target.value })}
              />
            </label>
            <label className="field field-wide workspace-description-field">
              <span>Description <small>Optional</small></span>
              <textarea
                rows={2}
                placeholder="What is this workspace for?"
                value={workspaceForm.description ?? ''}
                onChange={(event) => setWorkspaceForm({ ...workspaceForm, description: event.target.value })}
              />
            </label>

            <div className="workspace-editor-grid">
              <section className="workspace-resource-editor workspace-available-items" aria-label="Add launch items">
                <div className="resource-editor-heading">
                  <div>
                    <p className="eyebrow">Step 1</p>
                    <h3>Add launch items</h3>
                  </div>
                  <div className="workspace-picker-tools">
                    {workspaceItemView === 'applications' ? (
                      <button
                        className="workspace-create-resource"
                        type="button"
                        onClick={() => void refreshWorkspaceApplications()}
                        disabled={workspaceAppScanLoading}
                      >
                        <RefreshCw size={13} className={workspaceAppScanLoading ? 'spinning' : ''} />
                        Scan installed apps
                      </button>
                    ) : workspaceItemView === 'open-apps' ? (
                      <button
                        className="workspace-create-resource"
                        type="button"
                        onClick={() => void refreshOpenApplications()}
                        disabled={openAppsLoading}
                      >
                        <RefreshCw size={13} className={openAppsLoading ? 'spinning' : ''} />
                        Refresh open apps
                      </button>
                    ) : (
                      <button
                        className="workspace-create-resource"
                        type="button"
                        onClick={() => openResourceEditor(undefined, true)}
                      >
                        <Plus size={14} />
                        Create resource
                      </button>
                    )}
                    <label className="workspace-item-search">
                      <Search size={14} />
                      <input
                        value={workspaceItemSearch}
                        onChange={(event) => setWorkspaceItemSearch(event.target.value)}
                        placeholder={
                          workspaceItemView === 'open-apps'
                            ? 'Search open apps'
                            : workspaceItemView === 'applications'
                              ? 'Search installed apps'
                              : 'Search saved resources'
                        }
                        aria-label="Search launch items"
                      />
                    </label>
                  </div>
                </div>
                <div className="workspace-item-tabs" role="tablist" aria-label="Item type">
                  <button
                    className={workspaceItemView === 'applications' ? 'active' : ''}
                    type="button"
                    role="tab"
                    aria-selected={workspaceItemView === 'applications'}
                    onClick={() => setWorkspaceItemView('applications')}
                  >
                    <AppWindow size={14} />
                    Applications ({applications.filter((application) =>
                      isUsefulApplication(application.name, application.source),
                    ).length})
                  </button>
                  <button
                    className={workspaceItemView === 'open-apps' ? 'active' : ''}
                    type="button"
                    role="tab"
                    aria-selected={workspaceItemView === 'open-apps'}
                    onClick={() => setWorkspaceItemView('open-apps')}
                  >
                    <AppWindow size={14} />
                    Open now ({openApplicationChoices.length})
                  </button>
                  <button
                    className={workspaceItemView === 'resources' ? 'active' : ''}
                    type="button"
                    role="tab"
                    aria-selected={workspaceItemView === 'resources'}
                    onClick={() => setWorkspaceItemView('resources')}
                  >
                    <FolderClosed size={14} />
                    Saved resources ({resources.filter((resource) => resource.kind !== 'other').length})
                  </button>
                </div>
                <div className="application-picker">
                  {workspaceItemView === 'applications' ? (
                    workspaceApplicationChoices.length === 0 ? (
                      <p className="workspace-picker-empty">
                        {workspaceAppScanLoading
                          ? 'Refreshing installed applications…'
                          : applications.length === 0
                            ? 'No applications yet. Scan installed apps to find available programs.'
                          : 'No applications match your search.'}
                      </p>
                    ) : workspaceApplicationChoices.map((application) => {
                      const selected = workspaceResources.some((resource) => resource.applicationId === application.id)
                      const unavailable = !application.isAvailable
                      return (
                        <button
                          className="workspace-picker-item"
                          type="button"
                          key={application.id}
                          onClick={() => addApplicationResource(application.id)}
                          disabled={selected || unavailable}
                          title={application.executablePath ?? application.uri ?? application.name}
                        >
                          <span className="workspace-item-icon">
                            {application.iconDataUrl
                              ? <img src={application.iconDataUrl} alt="" />
                              : <AppWindow size={17} />}
                          </span>
                          <span className="workspace-picker-copy">
                            <strong>{application.name}</strong>
                            <small>{application.category}</small>
                          </span>
                          <span className="workspace-picker-action">
                            {selected ? 'Added' : unavailable ? 'Unavailable' : <Plus size={16} />}
                          </span>
                        </button>
                      )
                    })
                  ) : workspaceItemView === 'open-apps' ? (
                    workspaceOpenApplicationChoices.length === 0 ? (
                      <p className="workspace-picker-empty">
                        {openAppsLoading
                          ? 'Scanning currently open applications…'
                          : workspaceItemSearch
                            ? 'No open applications match your search.'
                            : 'No eligible open applications found. Open an app and refresh this list.'}
                      </p>
                    ) : workspaceOpenApplicationChoices.map((application) => {
                      const identity = getOpenApplicationIdentity(application)
                      const selected = workspaceResources.some((resource) =>
                        resource.capturedWindowId === identity,
                      )
                      const hasLaunchTarget = Boolean(application.uri || application.executablePath.trim())
                      const isAdding = workspaceOpenAppAddingKey === identity

                      return (
                        <div className="workspace-open-app-entry" key={identity}>
                          <button
                            className="workspace-picker-item"
                            type="button"
                            onClick={() => void addOpenApplicationResource(application)}
                            disabled={selected || !hasLaunchTarget || isAdding}
                            title={application.windowTitle || application.executablePath || application.uri || application.name}
                            aria-label={`Add ${application.name} to this workspace`}
                          >
                            <span className="workspace-item-icon">
                              {application.iconDataUrl
                                ? <img src={application.iconDataUrl} alt="" />
                                : <AppWindow size={17} />}
                            </span>
                            <span className="workspace-picker-copy">
                              <strong>{application.name}</strong>
                              <small>
                                {application.windowTitle || application.executablePath || 'Currently open'}
                                {application.tabTitles.length > 0
                                  ? ` · ${application.tabTitles.length} tabs`
                                  : ''}
                              </small>
                            </span>
                            <span className="workspace-picker-action">
                              {selected ? 'Added' : isAdding ? 'Adding…' : hasLaunchTarget ? <Plus size={16} /> : 'Unavailable'}
                            </span>
                          </button>
                          <button
                            className="workspace-open-app-link"
                            type="button"
                            disabled={openApplicationActivationPending || openAppsLoading}
                            title={`Open ${application.name} window`}
                            aria-label={`Open ${application.name} window`}
                            onClick={() => void activateOpenApplication(application)}
                          >
                            <ExternalLink size={14} />
                          </button>
                          <button
                            className="workspace-open-app-details"
                            type="button"
                            title={`View window and tab details for ${application.name}`}
                            aria-label={`View window and tab details for ${application.name}`}
                            onClick={() => showOpenApplicationTabDetails(application)}
                          >
                            <List size={15} />
                          </button>
                        </div>
                      )
                    })
                  ) : (
                    workspaceResourceChoices.length === 0 ? (
                      <p className="workspace-picker-empty">
                        {resources.filter((resource) => resource.kind !== 'other').length === 0
                          ? 'No saved resources yet. Create one here and it will be added to this workspace.'
                          : 'No resources match your search.'}
                      </p>
                    ) : workspaceResourceChoices.map((resource) => {
                      const selected = workspaceResources.some((item) =>
                        item.kind === resource.kind && item.pathOrUrl?.toLowerCase() === resource.pathOrUrl.toLowerCase(),
                      )
                      const unavailable = !resource.isAvailable
                      const ResourceIcon = resource.kind === 'website'
                        ? Globe2
                        : resource.kind === 'folder'
                          ? FolderClosed
                          : FileText
                      return (
                        <button
                          className="workspace-picker-item"
                          type="button"
                          key={resource.id}
                          onClick={() => addSavedResource(resource.id)}
                          disabled={selected || unavailable}
                          title={resource.pathOrUrl}
                        >
                          <span className="workspace-item-icon"><ResourceIcon size={17} /></span>
                          <span className="workspace-picker-copy">
                            <strong>{resource.name}</strong>
                            <small>{resource.pathOrUrl}</small>
                          </span>
                          <span className="workspace-picker-action">
                            {selected ? 'Added' : unavailable ? 'Unavailable' : <Plus size={16} />}
                          </span>
                        </button>
                      )
                    })
                  )}
                </div>
              </section>

              <section className="workspace-resource-editor workspace-selected-items" aria-label="Arrange launch items">
                <div className="resource-editor-heading">
                  <div>
                    <p className="eyebrow">Step 2</p>
                    <h3>Launch order ({workspaceResources.length})</h3>
                    <span className="workspace-order-hint">Drag items to reorder, or use the arrow buttons.</span>
                  </div>
                </div>
                <div className="resource-order-list">
                  {workspaceResources.length === 0 ? (
                    <div className="resource-empty">
                      <Plus size={18} />
                      <span>Choose apps or saved resources to get started.</span>
                    </div>
                  ) : workspaceResources.map((resource, index) => {
                    const application = resource.applicationId
                      ? applications.find((item) => item.id === resource.applicationId)
                      : undefined
                    const liveOpenApplication = findOpenApplicationForWorkspaceResource(resource, application)
                    const ResourceIcon = resource.kind === 'application'
                      ? AppWindow
                      : resource.kind === 'website'
                        ? Globe2
                        : resource.kind === 'folder'
                          ? FolderClosed
                          : FileText
                    const isDragging = draggedWorkspaceResourceIndex === index
                    const isDragTarget = dragOverWorkspaceResourceIndex === index
                    return (
                      <article
                        className={`resource-order-row ${isDragging ? 'dragging' : ''} ${isDragTarget ? 'drag-target' : ''}`}
                        key={`${resource.kind}-${resource.applicationId ?? resource.pathOrUrl}-${index}`}
                        onDragOver={(event) => {
                          event.preventDefault()
                          event.dataTransfer.dropEffect = 'move'
                          setDragOverWorkspaceResourceIndex(index)
                        }}
                        onDragLeave={() => setDragOverWorkspaceResourceIndex(null)}
                        onDrop={(event) => {
                          event.preventDefault()
                          const transferredValue = event.dataTransfer.getData('text/plain')
                          const transferredIndex = transferredValue ? Number(transferredValue) : Number.NaN
                          const sourceIndex = draggedWorkspaceResourceIndex ?? (
                            Number.isInteger(transferredIndex) ? transferredIndex : null
                          )
                          if (sourceIndex !== null) reorderWorkspaceResource(sourceIndex, index)
                          setDraggedWorkspaceResourceIndex(null)
                          setDragOverWorkspaceResourceIndex(null)
                        }}
                      >
                        <button
                          className="drag-handle"
                          type="button"
                          draggable
                          aria-label={`Drag to reorder ${resource.name}`}
                          title="Drag to reorder"
                          onDragStart={(event) => {
                            event.dataTransfer.effectAllowed = 'move'
                            event.dataTransfer.setData('text/plain', String(index))
                            setDraggedWorkspaceResourceIndex(index)
                          }}
                          onDragEnd={() => {
                            setDraggedWorkspaceResourceIndex(null)
                            setDragOverWorkspaceResourceIndex(null)
                          }}
                        >
                          <GripVertical size={16} />
                        </button>
                        <span className="workspace-item-icon selected-item-icon">
                          {application?.iconDataUrl
                            ? <img src={application.iconDataUrl} alt="" />
                            : <ResourceIcon size={17} />}
                        </span>
                        <div className="resource-order-details">
                          <strong>{resource.name}</strong>
                          <small>
                            {resource.capturedWindowTitle ?? application?.category ?? resource.pathOrUrl ?? resource.kind}
                          </small>
                          {(resource.capturedWindowId || liveOpenApplication) && (
                            <button
                              className="resource-captured-details-button"
                              type="button"
                              onClick={() => showWorkspaceResourceTabDetails(resource, application)}
                            >
                              <List size={12} />
                              {liveOpenApplication
                                ? `View ${liveOpenApplication.tabTitles.length} open tabs`
                                : (resource.capturedTabTitles?.length ?? 0) > 0
                                  ? `View ${resource.capturedTabTitles?.length} captured tabs`
                                  : 'Captured window details'}
                            </button>
                          )}
                        </div>
                        <label className="resource-group-field">
                          <span>Group</span>
                          <input
                            value={resource.groupName ?? ''}
                            aria-label={`Group for ${resource.name}`}
                            onChange={(event) => setWorkspaceResources((current) => current.map((item, itemIndex) =>
                              itemIndex === index ? { ...item, groupName: event.target.value } : item))}
                          />
                        </label>
                        <div className="resource-order-actions">
                          {application && (
                            <button
                              className="icon-button resource-open-link"
                              type="button"
                              title={liveOpenApplication
                                ? `Open ${resource.name} window`
                                : `Launch ${resource.name}`}
                              aria-label={liveOpenApplication
                                ? `Open ${resource.name} window`
                                : `Launch ${resource.name}`}
                              disabled={openAppsLoading || openApplicationActivationPending || (
                                !liveOpenApplication &&
                                !application.isAvailable
                              )}
                              onClick={() => void openWorkspaceApplication(resource, application)}
                            >
                              <ExternalLink size={14} />
                            </button>
                          )}
                          <button className="icon-button" type="button" title="Move up" aria-label={`Move ${resource.name} up`} disabled={index === 0} onClick={() => moveWorkspaceResource(index, -1)}>↑</button>
                          <button className="icon-button" type="button" title="Move down" aria-label={`Move ${resource.name} down`} disabled={index === workspaceResources.length - 1} onClick={() => moveWorkspaceResource(index, 1)}>↓</button>
                          <button className="icon-button" type="button" title="Remove" aria-label={`Remove ${resource.name}`} onClick={() => removeWorkspaceResource(index)}><X size={14} /></button>
                        </div>
                      </article>
                    )
                  })}
                </div>
              </section>
            </div>

            <details className="workspace-advanced">
              <summary>
                <span>More options</span>
                <small>Category, appearance, launch behavior, and notes</small>
              </summary>
              <div className="form-grid workspace-advanced-fields">
                <label className="field">
                  <span>Category</span>
                  <input value={workspaceForm.category ?? ''} onChange={(event) => setWorkspaceForm({ ...workspaceForm, category: event.target.value })} />
                </label>
                <label className="field">
                  <span>Accent color</span>
                  <input type="color" value={workspaceForm.color ?? '#6366f1'} onChange={(event) => setWorkspaceForm({ ...workspaceForm, color: event.target.value })} />
                </label>
                <label className="field field-wide">
                  <span>Tags</span>
                  <input value={workspaceForm.tags ?? ''} onChange={(event) => setWorkspaceForm({ ...workspaceForm, tags: event.target.value })} placeholder="Development, Daily" />
                </label>
                <label className="field">
                  <span>Launch mode</span>
                  <select value={workspaceForm.launchMode} onChange={(event) => setWorkspaceForm({ ...workspaceForm, launchMode: event.target.value as 'sequential' | 'parallel' })}>
                    <option value="sequential">One at a time</option>
                    <option value="parallel">All at once</option>
                  </select>
                </label>
                <label className="field">
                  <span>Delay between items (ms)</span>
                  <input type="number" min="0" step="100" value={workspaceForm.launchDelayMs ?? 500} onChange={(event) => setWorkspaceForm({ ...workspaceForm, launchDelayMs: Number(event.target.value) })} />
                </label>
                <label className="field field-wide">
                  <span>Workspace notes</span>
                  <textarea value={workspaceNotes} onChange={(event) => setWorkspaceNotes(event.target.value)} placeholder="Setup steps, reminders, or launch notes..." />
                </label>
              </div>
            </details>
            <div className="dialog-actions">
              <button className="secondary-button" type="button" onClick={() => setShowWorkspaceDialog(false)} disabled={workspaceSaving}>Cancel</button>
              <button className="primary-button" type="button" onClick={saveWorkspace} disabled={!workspaceForm.name.trim() || workspaceSaving}>
                {workspaceSaving ? 'Saving…' : editingWorkspace ? 'Save workspace' : 'Create workspace'}
              </button>
            </div>
          </section>
        </div>
      )}
      {showResourceDialog && (
        <div className="dialog-backdrop" role="presentation">
          <section className="dialog" role="dialog" aria-modal="true" aria-label={editingResource ? 'Edit resource' : 'Add resource'}>
            <div className="dialog-header">
              <div>
                  <p className="eyebrow">
                    {createResourceForWorkspace ? 'Add to this workspace' : editingResource ? 'Resource details' : 'Add to library'}
                  </p>
                  <h2>{editingResource ? 'Edit resource' : createResourceForWorkspace ? 'Create resource' : 'Add resource'}</h2>
              </div>
              <button className="icon-button" type="button" onClick={closeResourceEditor}>×</button>
            </div>
            <div className="form-grid">
              <label className="field field-wide">
                <span>Name</span>
                <input value={resourceForm.name} onChange={(event) => setResourceForm({ ...resourceForm, name: event.target.value })} />
              </label>
              <label className="field">
                <span>Resource type</span>
                <select value={resourceForm.kind} onChange={(event) => setResourceForm({ ...resourceForm, kind: event.target.value as SavedResource['kind'] })}>
                  <option value="website">Website</option>
                  <option value="file">File</option>
                  <option value="folder">Folder</option>
                  <option value="script">Script</option>
                  {!createResourceForWorkspace && <option value="other">Other</option>}
                </select>
              </label>
              <label className="field">
                <span>Category</span>
                <input value={resourceForm.category ?? ''} onChange={(event) => setResourceForm({ ...resourceForm, category: event.target.value })} />
              </label>
              <label className="field field-wide">
                <span>URL or local path</span>
                <div className="input-action resource-path-action">
                  <input value={resourceForm.pathOrUrl} onChange={(event) => setResourceForm({ ...resourceForm, pathOrUrl: event.target.value })} />
                  {resourceForm.kind !== 'website' && (
                    <button type="button" title="Browse" onClick={resourceForm.kind === 'folder' ? pickResourceFolder : pickResourceFile}>
                      <FolderOpen size={15} />
                    </button>
                  )}
                </div>
              </label>
              {resourceForm.kind === 'website' && (
                <label className="field field-wide">
                  <span>Browser preference</span>
                  <select value={resourceForm.browser ?? 'Default browser'} onChange={(event) => setResourceForm({ ...resourceForm, browser: event.target.value })}>
                    <option>Default browser</option>
                    <option>Google Chrome</option>
                    <option>Microsoft Edge</option>
                    <option>Firefox</option>
                  </select>
                </label>
              )}
              <label className="field field-wide">
                <span>Tags</span>
                <input value={resourceForm.tags ?? ''} onChange={(event) => setResourceForm({ ...resourceForm, tags: event.target.value })} placeholder="Reference, Daily" />
              </label>
              <label className="field field-wide">
                <span>Description</span>
                <textarea value={resourceForm.description ?? ''} onChange={(event) => setResourceForm({ ...resourceForm, description: event.target.value })} />
              </label>
              <label className="check-field">
                <input type="checkbox" checked={Boolean(resourceForm.favorite)} onChange={(event) => setResourceForm({ ...resourceForm, favorite: event.target.checked })} />
                <span>Favorite resource</span>
              </label>
            </div>
            <div className="dialog-actions">
              <button className="secondary-button" type="button" onClick={closeResourceEditor}>Cancel</button>
              <button className="primary-button" type="button" onClick={saveResource} disabled={!resourceForm.name.trim() || !resourceForm.pathOrUrl.trim()}>
                {editingResource ? 'Save changes' : createResourceForWorkspace ? 'Create and add' : 'Add resource'}
              </button>
            </div>
          </section>
        </div>
      )}
      {openApplicationTabDetails && (
        <div
          className="dialog-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setOpenApplicationTabDetails(null)
          }}
        >
          <section className="dialog tab-details-dialog" role="dialog" aria-modal="true" aria-labelledby="tab-details-title">
            <div className="dialog-header">
              <div>
                <p className="eyebrow">{openApplicationTabDetails.applicationName}</p>
                <h2 id="tab-details-title">Window and tab details</h2>
                <p className="tab-details-window-title">{openApplicationTabDetails.windowTitle}</p>
                <small className="tab-details-count">
                  {openApplicationTabDetails.tabTitles.length} accessible tab
                  {openApplicationTabDetails.tabTitles.length === 1 ? '' : 's'}
                </small>
              </div>
              <div className="tab-details-header-actions">
                {(tabDetailsWindowTarget || openApplicationTabDetails.applicationId !== null) && (
                  <button
                    className="secondary-button tab-details-open-window"
                    type="button"
                    disabled={openApplicationActivationPending}
                    onClick={() => void openTabDetailsWindow()}
                  >
                    <ExternalLink size={13} />
                    {tabDetailsWindowTarget ? 'Open window' : 'Open app'}
                  </button>
                )}
                <button
                  className="icon-button"
                  type="button"
                  aria-label="Close tab details"
                  onClick={() => setOpenApplicationTabDetails(null)}
                >
                  <X size={15} />
                </button>
              </div>
            </div>
            <p className="tab-details-limitation">
              {openApplicationTabDetails.processId !== null
                ? 'Select a tab title to bring its window forward and switch tabs. Windows may not expose every app’s tabs or provide their URLs and folder paths.'
                : 'These titles were captured from a previous session. Open the app to continue; titles alone cannot reopen individual tabs.'}
            </p>
            {openApplicationTabDetails.error && (
              <p className="tab-details-error" role="status">
                Some tab details could not be read: {openApplicationTabDetails.error}
              </p>
            )}
            {openApplicationTabDetails.tabTitles.length > 0 && (
              <>
                <label className="tab-details-search">
                  <Search size={14} aria-hidden="true" />
                  <input
                    value={openApplicationTabSearch}
                    onChange={(event) => setOpenApplicationTabSearch(event.target.value)}
                    placeholder="Filter tabs by title"
                    aria-label="Filter tabs by title"
                  />
                </label>
                <p className="tab-details-results-count">
                  {visibleCapturedTabs.length === openApplicationTabDetails.tabTitles.length
                    ? `${visibleCapturedTabs.length} tabs`
                    : `${visibleCapturedTabs.length} of ${openApplicationTabDetails.tabTitles.length} tabs`}
                </p>
                {visibleCapturedTabs.length > 0 ? (
                  <ul className="tab-details-list">
                    {visibleCapturedTabs.map(({ title, index }) => (
                      <li key={`${index}-${title}`}>
                        {tabDetailsWindowTarget ? (
                          <button
                            className="tab-details-open-button"
                            type="button"
                            disabled={openApplicationActivationPending}
                            onClick={() => void activateOpenApplication(tabDetailsWindowTarget, index, title)}
                            title={`Switch to ${title}`}
                          >
                            <span>{title}</span>
                            <ExternalLink size={14} aria-hidden="true" />
                          </button>
                        ) : (
                          <span className="tab-details-saved-title">{title}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="tab-details-empty">No tab titles match “{openApplicationTabSearch}”.</p>
                )}
              </>
            )}
            {openApplicationTabDetails.tabTitles.length === 0 && (
              <p className="tab-details-empty">
                {openApplicationTabDetails.error
                  ? 'No tab titles were available for this window.'
                  : 'This window does not expose any tabs through Windows accessibility.'}
              </p>
            )}
            <div className="dialog-actions">
              <button className="secondary-button" type="button" onClick={() => setOpenApplicationTabDetails(null)}>
                Close
              </button>
            </div>
          </section>
        </div>
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  )
}

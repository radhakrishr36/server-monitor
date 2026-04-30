import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  RefreshCw, ArrowUpFromLine, GitPullRequest, Clock,
  Users, Calendar, ExternalLink, Flag, AlertTriangle,
  CheckCircle, FolderKanban, ChevronDown, ChevronRight,
} from 'lucide-react'
import { formatDistanceToNow, parseISO, differenceInDays, format } from 'date-fns'
import { projectsApi, reportsApi } from '../api/client'
import PlatformBadge from '../components/PlatformBadge'

// ─── Severity helpers ─────────────────────────────────────────────────────────
const SEV_RANK = { flag: 2, warning: 1, ok: 0 }

function worstOf(...severities) {
  return severities.reduce((acc, s) => SEV_RANK[s] > SEV_RANK[acc] ? s : acc, 'ok')
}

const SEV_STYLE = {
  flag:    { bg: 'bg-red-50',    border: 'border-red-400',    text: 'text-red-700',    dot: 'bg-red-400',    topBorder: 'border-t-red-400',    label: 'Needs Attention' },
  warning: { bg: 'bg-orange-50', border: 'border-orange-400', text: 'text-orange-600', dot: 'bg-orange-400', topBorder: 'border-t-orange-400', label: 'Warning'         },
  ok:      { bg: 'bg-green-50',  border: 'border-green-400',  text: 'text-green-700',  dot: 'bg-green-400',  topBorder: 'border-t-green-400',  label: 'Healthy'         },
}

const STATUS_STYLE = {
  'in-progress':  { bg: 'bg-blue-50',   text: 'text-blue-700',   border: 'border-blue-300'   },
  'completed':    { bg: 'bg-green-50',  text: 'text-green-700',  border: 'border-green-300'  },
  'de-scoped':    { bg: 'bg-red-50',    text: 'text-red-700',    border: 'border-red-300'    },
  'on-hold':      { bg: 'bg-yellow-50', text: 'text-yellow-700', border: 'border-yellow-300' },
  'yet-to-start': { bg: 'bg-white',     text: 'text-slate-500',  border: 'border-slate-300'  },
}
const STATUS_LABEL = {
  'in-progress': 'In Progress', 'completed': 'Completed',
  'de-scoped': 'De-scoped', 'on-hold': 'On Hold', 'yet-to-start': 'Yet to Start',
}

// ─── Health computation ────────────────────────────────────────────────────────
function computeHealth(data, rules = {}) {
  if (!data) return null

  const noPushDays  = rules.no_push_days             || 7
  const noPRDays    = rules.no_pr_days               || 14
  const inactiveDays = rules.inactive_days           || 5

  const { branch_commits = {}, recent_prs = [], pending_prs = [],
          repo_flags = [], developer_flags = {}, contributors = [],
          collected_at } = data

  // Last push across all branches
  let lastPushTs = null
  Object.values(branch_commits).forEach(commits =>
    commits.forEach(c => {
      if (c.timestamp && (!lastPushTs || c.timestamp > lastPushTs)) lastPushTs = c.timestamp
    })
  )
  const daysSincePush = lastPushTs ? differenceInDays(new Date(), parseISO(lastPushTs)) : null
  const pushSev = daysSincePush === null || daysSincePush >= noPushDays ? 'flag' : 'ok'

  // Last PR raised (recent + pending combined, most recent wins)
  const allPRDates = [...recent_prs, ...pending_prs]
    .map(p => p.created_at).filter(Boolean).sort().reverse()
  const lastPRTs = allPRDates[0] || null
  const daysSincePR = lastPRTs ? differenceInDays(new Date(), parseISO(lastPRTs)) : null
  const prSev = daysSincePR === null || daysSincePR >= noPRDays ? 'flag' : 'ok'

  // Pending PRs
  const pendingCount = pending_prs.length
  const pendingSev = pendingCount === 0 ? 'ok'
    : repo_flags.some(f => f.rule === 'pending_pr_working_days') ? 'flag' : 'warning'

  // Per-developer health
  const devHealth = contributors.map(c => {
    const flags = developer_flags[c.login] || []
    const sev = flags.reduce((acc, f) => SEV_RANK[f.severity] > SEV_RANK[acc] ? f.severity : acc, 'ok')
    return { login: c.login, avatar_url: c.avatar_url, sev, flags }
  })
  const devFlagCount = devHealth.filter(d => d.sev === 'flag').length
  const devWarnCount = devHealth.filter(d => d.sev === 'warning').length
  const devSev = devFlagCount > 0 ? 'flag' : devWarnCount > 0 ? 'warning' : 'ok'

  const overall = worstOf(pushSev, prSev, pendingSev, devSev)

  return {
    overall, pushSev, prSev, pendingSev, devSev,
    daysSincePush, lastPushTs, daysSincePR, lastPRTs,
    pendingCount, devHealth, devFlagCount, devWarnCount, collected_at,
  }
}

// ─── Sub-components ────────────────────────────────────────────────────────────
function DaysValue({ days }) {
  if (days === null) return <span className="font-semibold">Never</span>
  if (days === 0)    return <span className="font-semibold">Today</span>
  return <span className="font-semibold">{days} day{days !== 1 ? 's' : ''} ago</span>
}

function HealthRow({ icon: Icon, label, days, severity, extra }) {
  const s = SEV_STYLE[severity]
  return (
    <div className={`flex items-center gap-3 px-3 py-2.5 rounded-xl border ${s.bg} ${s.border}`}>
      <Icon size={15} className={s.text} />
      <div className="flex-1 min-w-0">
        <p className="text-xs text-slate-500 leading-none mb-0.5">{label}</p>
        <span className={`text-sm ${s.text}`}><DaysValue days={days} /></span>
        {extra && <span className="text-xs text-slate-400 ml-1.5">{extra}</span>}
      </div>
      {severity === 'flag'    && <Flag size={13} className="text-red-500 flex-shrink-0" />}
      {severity === 'warning' && <AlertTriangle size={13} className="text-orange-500 flex-shrink-0" />}
      {severity === 'ok'      && <CheckCircle size={13} className="text-green-500 flex-shrink-0" />}
    </div>
  )
}

function ProjectCard({ project, state, onGenerate }) {
  const { data, error, generating } = state
  const h = computeHealth(data)
  const s = h ? SEV_STYLE[h.overall] : null

  return (
    <div className={`card flex flex-col overflow-hidden border-t-4 ${s ? `border-t-${h.overall === 'flag' ? 'red' : h.overall === 'warning' ? 'orange' : 'green'}-400` : 'border-t-slate-200'}`}
      style={{ borderTopColor: h ? (h.overall === 'flag' ? '#f87171' : h.overall === 'warning' ? '#fb923c' : '#4ade80') : '#e2e8f0' }}
    >
      {/* Header */}
      <div className="px-5 pt-4 pb-3 border-b border-slate-100">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 mb-0.5">
              {h && <span className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${s.dot}`} />}
              <h3 className="font-bold text-slate-800 truncate">{project.name}</h3>
              {h && (
                <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border flex-shrink-0 ${s.bg} ${s.text} ${s.border}`}>
                  {s.label}
                </span>
              )}
            </div>
            {project.repository_url && (
              <div className="flex items-center gap-2 mt-0.5">
                <a href={project.repository_url} target="_blank" rel="noreferrer"
                  className="text-xs text-blue-500 hover:underline flex items-center gap-1 truncate">
                  <ExternalLink size={10} />
                  {project.repository_url.replace(/^https?:\/\/(www\.)?(?:github|bitbucket)\.(?:com|org)\//, '')}
                </a>
                <PlatformBadge url={project.repository_url} />
              </div>
            )}
            {(project.committed_start_date || project.committed_end_date) && (
              <div className="flex items-center gap-1 mt-1 text-xs text-slate-400">
                <Calendar size={10} />
                {project.committed_start_date || '?'} → {project.committed_end_date || 'ongoing'}
              </div>
            )}
          </div>
          <button
            onClick={() => onGenerate(project.id)}
            disabled={generating}
            title="Refresh report from GitHub"
            className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 transition-colors disabled:opacity-50 flex-shrink-0"
          >
            <RefreshCw size={12} className={generating ? 'animate-spin' : ''} />
            {generating ? '…' : 'Refresh'}
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="px-5 py-4 flex-1 space-y-2">
        {/* No report state */}
        {!data && (
          <div className="text-center py-4">
            {error
              ? <p className="text-xs text-red-500 mb-2">{error}</p>
              : <p className="text-xs text-slate-400 mb-2">No report yet. Generate one to see health status.</p>
            }
            <button onClick={() => onGenerate(project.id)} disabled={generating}
              className="btn-primary text-xs py-1.5 px-3">
              {generating ? 'Generating…' : 'Generate Report'}
            </button>
          </div>
        )}

        {/* Health rows */}
        {h && (
          <>
            <HealthRow icon={ArrowUpFromLine} label="Last Push"      days={h.daysSincePush} severity={h.pushSev} />
            <HealthRow icon={GitPullRequest}  label="Last PR Raised" days={h.daysSincePR}   severity={h.prSev} />
            <HealthRow
              icon={Clock}
              label="Pending PRs"
              days={null}
              severity={h.pendingSev}
              extra={h.pendingCount === 0 ? 'None open' : `${h.pendingCount} open`}
            />

            {/* Developer avatars with severity dots */}
            {h.devHealth.length > 0 && (
              <div className="pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
                    <Users size={12} /> {h.devHealth.length} Developer{h.devHealth.length !== 1 ? 's' : ''}
                  </span>
                  <div className="flex gap-2 text-xs font-semibold">
                    {h.devFlagCount > 0   && <span className="text-red-600">⚑ {h.devFlagCount} flagged</span>}
                    {h.devWarnCount > 0   && <span className="text-orange-500">⚠ {h.devWarnCount} warned</span>}
                    {h.devFlagCount === 0 && h.devWarnCount === 0 && <span className="text-green-600">✓ All active</span>}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {h.devHealth.map(d => (
                    <div key={d.login} title={`${d.login}: ${d.sev}`} className="relative">
                      <img src={d.avatar_url} alt={d.login}
                        className="w-8 h-8 rounded-full border-2 border-white shadow-sm" />
                      <span
                        className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full border-2 border-white"
                        style={{ backgroundColor: d.sev === 'flag' ? '#f87171' : d.sev === 'warning' ? '#fb923c' : '#4ade80' }}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Footer */}
      {h && (
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between">
          <span className="text-xs text-slate-400">
            {h.collected_at
              ? `Updated ${formatDistanceToNow(parseISO(h.collected_at), { addSuffix: true })}`
              : 'Not yet generated'}
          </span>
          <Link to={`/reports?project=${project.id}`}
            className="text-xs text-blue-600 hover:underline font-semibold">
            View full report →
          </Link>
        </div>
      )}
    </div>
  )
}

// ─── Main Dashboard ────────────────────────────────────────────────────────────
export default function LandingPage() {
  const [projects, setProjects] = useState([])
  // { [id]: { data, error, generating } }
  const [reportStates, setReportStates] = useState({})
  const [loading, setLoading] = useState(true)
  const [generatingAll, setGeneratingAll] = useState(false)
  const [otherOpen, setOtherOpen] = useState(false)

  const today = format(new Date(), 'EEEE, dd MMMM yyyy')

  useEffect(() => {
    loadDashboard()
  }, [])

  const loadDashboard = async () => {
    setLoading(true)
    const all = await projectsApi.list().catch(() => [])
    setProjects(all)
    const inProgress = all.filter(p => p.status === 'in-progress')
    const states = {}
    await Promise.all(inProgress.map(async p => {
      try {
        const r = await reportsApi.getLatest(p.id)
        states[p.id] = { data: r.data, error: null, generating: false }
      } catch {
        states[p.id] = { data: null, error: null, generating: false }
      }
    }))
    setReportStates(states)
    setLoading(false)
  }

  const generateOne = async (projectId) => {
    setReportStates(s => ({ ...s, [projectId]: { ...s[projectId], generating: true, error: null } }))
    try {
      const r = await reportsApi.generate(projectId)
      setReportStates(s => ({ ...s, [projectId]: { data: r.data, error: null, generating: false } }))
    } catch (e) {
      const msg = e.response?.data?.error || 'Failed to generate report.'
      setReportStates(s => ({ ...s, [projectId]: { ...s[projectId], error: msg, generating: false } }))
    }
  }

  const generateAll = async () => {
    setGeneratingAll(true)
    const inProgress = projects.filter(p => p.status === 'in-progress')
    await Promise.all(inProgress.map(p => generateOne(p.id)))
    setGeneratingAll(false)
  }

  const inProgress = projects.filter(p => p.status === 'in-progress')
  const others     = projects.filter(p => p.status !== 'in-progress')

  // Summary counts
  const flagged  = inProgress.filter(p => computeHealth(reportStates[p.id]?.data)?.overall === 'flag').length
  const warned   = inProgress.filter(p => computeHealth(reportStates[p.id]?.data)?.overall === 'warning').length
  const healthy  = inProgress.filter(p => computeHealth(reportStates[p.id]?.data)?.overall === 'ok').length
  const noReport = inProgress.filter(p => !reportStates[p.id]?.data).length

  if (loading) return (
    <div className="flex flex-col items-center justify-center h-full gap-3 text-slate-400">
      <div className="animate-spin w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full" />
      <p className="text-sm">Loading dashboard…</p>
    </div>
  )

  return (
    <div className="p-8 min-h-screen">
      {/* Page header */}
      <div className="flex items-start justify-between mb-7">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Manager Dashboard</h1>
          <p className="text-sm text-slate-500 mt-1">{today} · {inProgress.length} active project{inProgress.length !== 1 ? 's' : ''}</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={loadDashboard} className="btn-secondary flex items-center gap-2">
            <RefreshCw size={14} /> Reload
          </button>
          <button
            onClick={generateAll}
            disabled={generatingAll || inProgress.length === 0}
            className="btn-primary flex items-center gap-2 disabled:opacity-60"
          >
            <RefreshCw size={14} className={generatingAll ? 'animate-spin' : ''} />
            {generatingAll ? 'Generating all…' : 'Generate All Reports'}
          </button>
        </div>
      </div>

      {/* Summary strip */}
      {inProgress.length > 0 && (
        <div className="grid grid-cols-4 gap-4 mb-7">
          {[
            { label: 'Total Active',      value: inProgress.length, bg: 'bg-slate-50',   border: 'border-slate-200', text: 'text-slate-700', icon: FolderKanban },
            { label: 'Needs Attention',   value: flagged,           bg: 'bg-red-50',     border: 'border-red-200',   text: 'text-red-700',   icon: Flag         },
            { label: 'Warnings',          value: warned,            bg: 'bg-orange-50',  border: 'border-orange-200',text: 'text-orange-700',icon: AlertTriangle },
            { label: 'Healthy',           value: healthy,           bg: 'bg-green-50',   border: 'border-green-200', text: 'text-green-700', icon: CheckCircle  },
          ].map(({ label, value, bg, border, text, icon: Icon }) => (
            <div key={label} className={`card px-5 py-4 flex items-center gap-4 border ${border} ${bg}`}>
              <Icon size={22} className={text} />
              <div>
                <p className={`text-2xl font-black ${text}`}>{value}</p>
                <p className="text-xs text-slate-500">{label}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* No projects at all */}
      {projects.length === 0 && (
        <div className="card p-10 flex flex-col items-center text-slate-400 gap-3">
          <FolderKanban size={40} className="opacity-30" />
          <p className="text-sm font-medium">No projects configured yet.</p>
          <Link to="/projects" className="btn-primary text-sm">Configure Projects →</Link>
        </div>
      )}

      {/* No in-progress projects */}
      {projects.length > 0 && inProgress.length === 0 && (
        <div className="card p-8 flex flex-col items-center text-slate-400 gap-2">
          <p className="text-sm">No projects are currently <strong>In Progress</strong>.</p>
          <p className="text-xs">Set a project's status to In Progress in the <Link to="/projects" className="text-blue-500 underline">Projects</Link> page.</p>
        </div>
      )}

      {/* Project cards grid */}
      {inProgress.length > 0 && (
        <>
          {noReport > 0 && (
            <div className="mb-4 px-4 py-3 bg-amber-50 border border-amber-200 rounded-xl text-sm text-amber-700 flex items-center gap-2">
              <AlertTriangle size={15} />
              {noReport} project{noReport !== 1 ? 's have' : ' has'} no report yet. Click <strong className="mx-1">Generate All Reports</strong> to fetch live data from GitHub.
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {inProgress.map(p => (
              <ProjectCard
                key={p.id}
                project={p}
                state={reportStates[p.id] || { data: null, error: null, generating: false }}
                onGenerate={generateOne}
              />
            ))}
          </div>
        </>
      )}

      {/* Other projects (collapsible) */}
      {others.length > 0 && (
        <div className="mt-10">
          <button
            onClick={() => setOtherOpen(o => !o)}
            className="flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-slate-700 mb-3 transition-colors"
          >
            {otherOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
            Other Projects ({others.length})
          </button>
          {otherOpen && (
            <div className="card overflow-hidden">
              <table className="w-full">
                <thead>
                  <tr>
                    <th className="table-th">Project</th>
                    <th className="table-th">Status</th>
                    <th className="table-th">Start</th>
                    <th className="table-th">End</th>
                    <th className="table-th">Repository</th>
                  </tr>
                </thead>
                <tbody>
                  {others.map(p => {
                    const ss = STATUS_STYLE[p.status] || STATUS_STYLE['yet-to-start']
                    return (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className="table-td font-medium text-slate-700">{p.name}</td>
                        <td className="table-td">
                          <span className={`status-badge border ${ss.bg} ${ss.text} ${ss.border}`}>
                            {STATUS_LABEL[p.status]}
                          </span>
                        </td>
                        <td className="table-td text-xs text-slate-500">{p.committed_start_date || '—'}</td>
                        <td className="table-td text-xs text-slate-500">{p.committed_end_date || '—'}</td>
                        <td className="table-td text-xs">
                          {p.repository_url
                            ? <a href={p.repository_url} target="_blank" rel="noreferrer" className="text-blue-500 hover:underline truncate block max-w-xs">{p.repository_url.replace(/^https?:\/\/(www\.)?github\.com\//, '')}</a>
                            : <span className="text-slate-300">—</span>
                          }
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

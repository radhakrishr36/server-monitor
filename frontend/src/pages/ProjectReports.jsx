import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { RefreshCw, ChevronDown, User, BarChart3, AlertTriangle } from 'lucide-react'
import { format, parseISO } from 'date-fns'
import { projectsApi, reportsApi } from '../api/client'
import RepoReport from '../components/RepoReport'
import DeveloperReport from '../components/DeveloperReport'

const PROJECT_BORDER = {
  'in-progress':  'border-blue-400 bg-blue-50 text-blue-700',
  'completed':    'border-green-400 bg-green-50 text-green-700',
  'de-scoped':    'border-red-400 bg-red-50 text-red-700',
  'on-hold':      'border-yellow-400 bg-yellow-50 text-yellow-700',
  'yet-to-start': 'border-slate-300 bg-white text-slate-500',
}
const STATUS_LABEL = {
  'in-progress': 'In Progress',
  'completed': 'Completed',
  'de-scoped': 'De-scoped',
  'on-hold': 'On Hold',
  'yet-to-start': 'Yet to Start',
}

export default function ProjectReports() {
  const [searchParams] = useSearchParams()
  const [projects, setProjects] = useState([])
  const [selectedProject, setSelectedProject] = useState(null)
  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState('')
  const [activeTab, setActiveTab] = useState('repo')
  const [selectedDev, setSelectedDev] = useState(null)

  useEffect(() => {
    projectsApi.list().then(data => {
      const inProgress = data.filter(p => p.status === 'in-progress')
      setProjects(inProgress)
      // Auto-select project from ?project= query param (set by dashboard "View full report" link)
      const qid = searchParams.get('project')
      if (qid) {
        const match = inProgress.find(p => String(p.id) === qid)
        if (match) loadReport(match)
      }
    })
  }, []) // eslint-disable-line

  const loadReport = async (project) => {
    setSelectedProject(project)
    setReport(null)
    setError('')
    setActiveTab('repo')
    setSelectedDev(null)
    setLoading(true)
    try {
      const r = await reportsApi.getLatest(project.id)
      setReport(r.data)
    } catch (e) {
      if (e.response?.status === 404) {
        setError('No report generated yet. Click "Generate Report" to create one.')
      } else {
        setError('Failed to load report.')
      }
    } finally {
      setLoading(false)
    }
  }

  const generateReport = async () => {
    if (!selectedProject) return
    setGenerating(true)
    setError('')
    try {
      const r = await reportsApi.generate(selectedProject.id)
      setReport(r.data)
      setActiveTab('repo')
      setSelectedDev(null)
    } catch (e) {
      setError(e.response?.data?.error || 'Failed to generate report.')
    } finally {
      setGenerating(false)
    }
  }

  const contributors = report?.contributors || []
  const devBranches = report?.developer_branches || {}
  const devFlags = report?.developer_flags || {}

  return (
    <div className="p-8 max-w-full">
      {/* Page header */}
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-800">Project Reports</h1>
        <p className="text-sm text-slate-500 mt-1">
          Reports are available only for <strong>In Progress</strong> projects.
        </p>
      </div>

      {/* Project selector */}
      <div className="card p-5 mb-6">
        <label className="block text-xs font-semibold text-slate-500 uppercase tracking-widest mb-3">Select Project</label>
        {projects.length === 0 ? (
          <p className="text-sm text-slate-400">No in-progress projects found. Set a project status to <em>In Progress</em> in the Projects page.</p>
        ) : (
          <div className="flex flex-wrap gap-3">
            {projects.map(p => (
              <button
                key={p.id}
                onClick={() => loadReport(p)}
                className={`px-4 py-2.5 rounded-xl border-2 text-sm font-medium transition-all ${
                  selectedProject?.id === p.id
                    ? 'border-blue-500 bg-blue-50 text-blue-700 shadow-sm'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300'
                }`}
              >
                {p.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Report area */}
      {selectedProject && (
        <>
          {/* Project header */}
          <div className="flex items-start justify-between mb-6 card p-5">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <h2 className="text-xl font-bold text-slate-800">{selectedProject.name}</h2>
                <span className={`status-badge border ${PROJECT_BORDER[selectedProject.status]}`}>
                  {STATUS_LABEL[selectedProject.status]}
                </span>
              </div>
              <div className="flex gap-6 text-sm text-slate-500">
                {selectedProject.committed_start_date && (
                  <span>Start: <strong className="text-slate-700">{selectedProject.committed_start_date}</strong></span>
                )}
                {selectedProject.committed_end_date && (
                  <span>End: <strong className="text-slate-700">{selectedProject.committed_end_date}</strong></span>
                )}
                {selectedProject.repository_url && (
                  <a href={selectedProject.repository_url} target="_blank" rel="noreferrer"
                    className="text-blue-500 hover:underline truncate max-w-xs">
                    {selectedProject.repository_url}
                  </a>
                )}
              </div>
              {report && (
                <p className="text-xs text-slate-400 mt-2">
                  Report generated on: {format(parseISO(report.collected_at || new Date().toISOString()), 'dd MMM yyyy, HH:mm')}
                </p>
              )}
            </div>
            <button
              onClick={generateReport}
              disabled={generating}
              className="btn-primary flex items-center gap-2 flex-shrink-0 ml-4"
            >
              <RefreshCw size={15} className={generating ? 'animate-spin' : ''} />
              {generating ? 'Generating…' : 'Generate Report'}
            </button>
          </div>

          {/* Error banner */}
          {error && (
            <div className="mb-5 flex items-start gap-3 px-4 py-3 bg-amber-50 border border-amber-200 text-amber-700 rounded-xl text-sm">
              <AlertTriangle size={16} className="flex-shrink-0 mt-0.5" />
              <p>{error}</p>
            </div>
          )}

          {/* Loading */}
          {loading && (
            <div className="flex items-center justify-center py-20">
              <div className="animate-spin w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full" />
            </div>
          )}

          {/* Tabs */}
          {report && !loading && (
            <>
              <div className="flex gap-2 mb-6 border-b border-slate-200">
                <button
                  onClick={() => { setActiveTab('repo'); setSelectedDev(null) }}
                  className={`flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors -mb-px ${
                    activeTab === 'repo'
                      ? 'border-blue-500 text-blue-600'
                      : 'border-transparent text-slate-500 hover:text-slate-700'
                  }`}
                >
                  <BarChart3 size={15} /> Repository Report
                </button>
                <button
                  onClick={() => setActiveTab('dev')}
                  className={`flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors -mb-px ${
                    activeTab === 'dev'
                      ? 'border-blue-500 text-blue-600'
                      : 'border-transparent text-slate-500 hover:text-slate-700'
                  }`}
                >
                  <User size={15} /> Developer Reports
                  <span className="text-xs bg-slate-100 text-slate-500 px-2 py-0.5 rounded-full">{contributors.length}</span>
                </button>
              </div>

              {/* Repository report */}
              {activeTab === 'repo' && <RepoReport data={report} />}

              {/* Developer reports */}
              {activeTab === 'dev' && (
                <div className="flex gap-6">
                  {/* Developer list sidebar */}
                  <div className="w-56 flex-shrink-0">
                    <h3 className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-3">Developers</h3>
                    <div className="space-y-1">
                      {contributors.map(c => {
                        const flags = devFlags[c.login] || []
                        const hasFlag = flags.some(f => f.severity === 'flag')
                        const hasWarn = flags.some(f => f.severity === 'warning')
                        return (
                          <button
                            key={c.login}
                            onClick={() => setSelectedDev(c.login)}
                            className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm transition-colors text-left ${
                              selectedDev === c.login
                                ? 'bg-blue-50 border border-blue-200 text-blue-700'
                                : 'hover:bg-slate-100 text-slate-700 border border-transparent'
                            }`}
                          >
                            <img src={c.avatar_url} alt={c.login} className="w-7 h-7 rounded-full flex-shrink-0" />
                            <span className="flex-1 font-medium truncate">{c.login}</span>
                            {hasFlag && <span className="w-2 h-2 bg-red-400 rounded-full flex-shrink-0" />}
                            {!hasFlag && hasWarn && <span className="w-2 h-2 bg-orange-400 rounded-full flex-shrink-0" />}
                            {!hasFlag && !hasWarn && flags.length === 0 && <span className="w-2 h-2 bg-green-400 rounded-full flex-shrink-0" />}
                          </button>
                        )
                      })}
                      {contributors.length === 0 && (
                        <p className="text-sm text-slate-400 p-2">No contributors found.</p>
                      )}
                    </div>
                  </div>

                  {/* Developer detail */}
                  <div className="flex-1 min-w-0">
                    {!selectedDev ? (
                      <div className="flex flex-col items-center justify-center h-64 text-slate-400">
                        <User size={36} className="mb-3 opacity-30" />
                        <p className="text-sm">Select a developer to view their report.</p>
                      </div>
                    ) : (
                      <DeveloperReport
                        key={selectedDev}
                        login={selectedDev}
                        contributor={contributors.find(c => c.login === selectedDev)}
                        branchData={devBranches[selectedDev] || []}
                        flags={devFlags[selectedDev] || []}
                      />
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* Empty state */}
      {!selectedProject && projects.length > 0 && (
        <div className="flex flex-col items-center justify-center py-24 text-slate-400">
          <BarChart3 size={48} className="mb-4 opacity-20" />
          <p className="text-sm">Select a project above to view or generate its report.</p>
        </div>
      )}
    </div>
  )
}

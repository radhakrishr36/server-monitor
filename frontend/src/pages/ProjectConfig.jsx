import { useEffect, useState } from 'react'
import { Plus, Trash2, Save, KeyRound } from 'lucide-react'
import StatusLegend, { STATUS_MAP } from '../components/StatusLegend'
import EnvVarSidebar from '../components/EnvVarSidebar'
import PlatformBadge from '../components/PlatformBadge'
import { projectsApi } from '../api/client'

const STATUSES = STATUS_MAP.map(s => ({ value: s.key, label: s.label }))

const PROJECT_BORDER = {
  'in-progress':  'project-border-in-progress',
  'completed':    'project-border-completed',
  'de-scoped':    'project-border-de-scoped',
  'on-hold':      'project-border-on-hold',
  'yet-to-start': 'project-border-yet-to-start',
}

const emptyProject = () => ({
  _tempId: Date.now(),
  name: '',
  status: 'yet-to-start',
  committed_start_date: '',
  committed_end_date: '',
  repository_url: '',
})

export default function ProjectConfig() {
  const [projects, setProjects] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [sidebarProject, setSidebarProject] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    projectsApi.list()
      .then(data => setProjects(data.length ? data : []))
      .catch(() => setError('Failed to load projects'))
      .finally(() => setLoading(false))
  }, [])

  const addProject = () => setProjects(p => [...p, emptyProject()])

  const removeProject = (idx) => setProjects(p => p.filter((_, i) => i !== idx))

  const updateProject = (idx, field, value) =>
    setProjects(p => p.map((row, i) => i === idx ? { ...row, [field]: value } : row))

  const saveAll = async () => {
    const invalid = projects.filter(p => !p.name.trim())
    if (invalid.length) { setError('All projects must have a name.'); return }
    setSaving(true); setError(''); setSaved(false)
    try {
      const saved = await projectsApi.bulkSave(projects)
      setProjects(saved)
      setSaved(true)
      setTimeout(() => setSaved(false), 2500)
    } catch {
      setError('Failed to save. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  if (loading) return (
    <div className="flex items-center justify-center h-full">
      <div className="animate-spin w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full" />
    </div>
  )

  return (
    <div className="p-8 max-w-full">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Project Configuration</h1>
          <p className="text-sm text-slate-500 mt-1">Manage projects, statuses, dates and repository settings.</p>
        </div>
        <button onClick={addProject} className="btn-primary flex items-center gap-2">
          <Plus size={16} /> Add Project
        </button>
      </div>

      <StatusLegend />

      {error && (
        <div className="mb-4 px-4 py-3 bg-red-50 border border-red-200 text-red-600 rounded-lg text-sm">{error}</div>
      )}

      {/* Table */}
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[900px]">
          <thead>
            <tr>
              <th className="table-th w-48">Project Name</th>
              <th className="table-th w-40">Status</th>
              <th className="table-th w-36">Start Date</th>
              <th className="table-th w-36">End Date</th>
              <th className="table-th">Repository URL</th>
              <th className="table-th w-32 text-center">Env Vars</th>
              <th className="table-th w-12"></th>
            </tr>
          </thead>
          <tbody>
            {projects.length === 0 && (
              <tr>
                <td colSpan={7} className="text-center py-12 text-slate-400 text-sm">
                  No projects yet. Click <strong>+ Add Project</strong> to get started.
                </td>
              </tr>
            )}
            {projects.map((p, idx) => {
              const borderClass = PROJECT_BORDER[p.status] || PROJECT_BORDER['yet-to-start']
              return (
                <tr key={p.id ?? p._tempId} className="hover:bg-slate-50 transition-colors">
                  {/* Name */}
                  <td className="table-td">
                    <div className={`rounded-lg px-3 py-2 ${borderClass}`}>
                      <input
                        className="w-full bg-transparent text-sm font-medium focus:outline-none placeholder:text-slate-400"
                        placeholder="Project name"
                        value={p.name}
                        onChange={e => updateProject(idx, 'name', e.target.value)}
                      />
                    </div>
                  </td>

                  {/* Status */}
                  <td className="table-td">
                    <select
                      className="w-full text-sm border border-slate-200 rounded-lg px-2 py-2 focus:outline-none focus:ring-2 focus:ring-blue-400 bg-white"
                      value={p.status}
                      onChange={e => updateProject(idx, 'status', e.target.value)}
                    >
                      {STATUSES.map(s => (
                        <option key={s.value} value={s.value}>{s.label}</option>
                      ))}
                    </select>
                  </td>

                  {/* Start date */}
                  <td className="table-td">
                    <input
                      type="date"
                      className="w-full text-sm border border-slate-200 rounded-lg px-2 py-2 focus:outline-none focus:ring-2 focus:ring-blue-400"
                      value={p.committed_start_date || ''}
                      onChange={e => updateProject(idx, 'committed_start_date', e.target.value)}
                    />
                  </td>

                  {/* End date */}
                  <td className="table-td">
                    <input
                      type="date"
                      className="w-full text-sm border border-slate-200 rounded-lg px-2 py-2 focus:outline-none focus:ring-2 focus:ring-blue-400"
                      value={p.committed_end_date || ''}
                      onChange={e => updateProject(idx, 'committed_end_date', e.target.value)}
                    />
                  </td>

                  {/* Repo URL */}
                  <td className="table-td">
                    <div className="flex items-center gap-2">
                      <input
                        className="flex-1 text-sm border border-slate-200 rounded-lg px-2 py-2 focus:outline-none focus:ring-2 focus:ring-blue-400"
                        placeholder="https://github.com/org/repo  or  https://bitbucket.org/workspace/repo"
                        value={p.repository_url || ''}
                        onChange={e => updateProject(idx, 'repository_url', e.target.value)}
                      />
                      <PlatformBadge url={p.repository_url} />
                    </div>
                  </td>

                  {/* Env vars */}
                  <td className="table-td text-center">
                    {p.id ? (
                      <button
                        onClick={() => setSidebarProject(p)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-blue-50 hover:text-blue-600 text-slate-600 text-xs font-medium border border-slate-200 transition-colors"
                      >
                        <KeyRound size={13} /> Variables
                      </button>
                    ) : (
                      <span className="text-xs text-slate-400 italic">Save first</span>
                    )}
                  </td>

                  {/* Delete */}
                  <td className="table-td">
                    <button
                      onClick={() => removeProject(idx)}
                      className="p-1.5 text-slate-300 hover:text-red-500 transition-colors"
                    >
                      <Trash2 size={15} />
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Save footer */}
      <div className="mt-6 flex items-center justify-between">
        <p className="text-xs text-slate-400">
          {projects.length} project{projects.length !== 1 ? 's' : ''} · Changes are not auto-saved.
        </p>
        <button
          onClick={saveAll}
          disabled={saving}
          className="btn-primary flex items-center gap-2 disabled:opacity-60"
        >
          <Save size={16} />
          {saving ? 'Saving…' : saved ? 'Saved ✓' : 'Save Changes'}
        </button>
      </div>

      {/* Env var sidebar */}
      {sidebarProject && (
        <EnvVarSidebar project={sidebarProject} onClose={() => setSidebarProject(null)} />
      )}
    </div>
  )
}

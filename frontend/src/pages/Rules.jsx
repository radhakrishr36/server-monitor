import { useEffect, useState } from 'react'
import { Save, AlertTriangle, Flag, CheckCircle, ChevronDown, ChevronRight } from 'lucide-react'
import { rulesApi, projectsApi } from '../api/client'

const RULE_META = {
  repo: [
    {
      name: 'no_push_days',
      label: 'No push in N days',
      desc: 'Flag the repository if no push has been made under any branch within the configured number of days.',
      unit: 'days',
      severity: 'flag',
    },
    {
      name: 'no_pr_days',
      label: 'No PR raised in N days',
      desc: 'Flag the repository if no pull request has been raised within the configured number of days.',
      unit: 'days',
      severity: 'flag',
    },
    {
      name: 'pending_pr_working_days',
      label: 'Pending PR not merged in N working days',
      desc: 'Flag any open pull request that has been pending for more than the configured number of working days.',
      unit: 'working days',
      severity: 'flag',
    },
  ],
  developer: [
    {
      name: 'inactive_days',
      label: 'Inactive developer (no commits in N days)',
      desc: 'Warn if a developer has not made any commits in the last N days.',
      unit: 'days',
      severity: 'warning',
    },
    {
      name: 'large_commit_files',
      label: 'Large commit without PR (> N files)',
      desc: 'Flag if a developer pushes more than N files in a single commit without a corresponding pull request.',
      unit: 'files',
      severity: 'flag',
    },
    {
      name: 'branch_behind_commits',
      label: 'Branch not synced with main (> N commits behind)',
      desc: "Warn if a developer's branch is more than N commits behind the main branch.",
      unit: 'commits',
      severity: 'warning',
    },
  ],
}

const SeverityChip = ({ severity }) => {
  if (severity === 'flag')
    return <span className="flex items-center gap-1 text-xs font-semibold text-red-600 bg-red-50 border border-red-200 px-2 py-0.5 rounded-full"><Flag size={11} /> Flag</span>
  return <span className="flex items-center gap-1 text-xs font-semibold text-orange-600 bg-orange-50 border border-orange-200 px-2 py-0.5 rounded-full"><AlertTriangle size={11} /> Warning</span>
}

function RuleRow({ meta, threshold, enabled, onChange }) {
  return (
    <div className={`flex items-start gap-4 p-4 rounded-xl border mb-3 transition-colors ${enabled ? (meta.severity === 'flag' ? 'rule-flag' : 'rule-warning') : 'bg-slate-50 border-slate-200 opacity-60'}`}>
      <div className="flex-1">
        <div className="flex items-center gap-2 mb-1">
          <span className="font-semibold text-sm text-slate-800">{meta.label}</span>
          <SeverityChip severity={meta.severity} />
        </div>
        <p className="text-xs text-slate-500 leading-relaxed">{meta.desc}</p>
      </div>
      <div className="flex items-center gap-3 flex-shrink-0">
        <div className="flex items-center gap-1.5">
          <input
            type="number"
            min={1}
            className="w-20 text-sm border border-slate-300 rounded-lg px-2 py-1.5 text-center focus:outline-none focus:ring-2 focus:ring-blue-400 bg-white"
            value={threshold}
            onChange={e => onChange({ threshold: Number(e.target.value) })}
            disabled={!enabled}
          />
          <span className="text-xs text-slate-400 w-20">{meta.unit}</span>
        </div>
        <label className="flex items-center gap-1.5 cursor-pointer select-none">
          <input
            type="checkbox"
            className="w-4 h-4 rounded accent-blue-600"
            checked={enabled}
            onChange={e => onChange({ enabled: e.target.checked })}
          />
          <span className="text-xs text-slate-600">Enabled</span>
        </label>
      </div>
    </div>
  )
}

function ProjectRulesPanel({ projectId, projectName, defaults }) {
  const [open, setOpen] = useState(false)
  const [rules, setRules] = useState({})
  const [loaded, setLoaded] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  const load = async () => {
    if (loaded) return
    const data = await rulesApi.getForProject(projectId)
    setRules(data.overrides || {})
    setLoaded(true)
  }

  const toggle = () => {
    setOpen(o => !o)
    load()
  }

  const update = (name, changes) => {
    setRules(r => ({
      ...r,
      [name]: changes.threshold !== undefined ? changes.threshold : r[name],
      [`${name}_enabled`]: changes.enabled !== undefined ? changes.enabled : r[`${name}_enabled`],
    }))
  }

  const save = async () => {
    setSaving(true)
    const payload = [...RULE_META.repo, ...RULE_META.developer].map(m => ({
      rule_type: RULE_META.repo.find(r => r.name === m.name) ? 'repo' : 'developer',
      rule_name: m.name,
      threshold: rules[m.name] ?? defaults[m.name],
      enabled: rules[`${m.name}_enabled`] ?? defaults[`${m.name}_enabled`] ?? true,
    }))
    await rulesApi.saveForProject(projectId, payload)
    setSaved(true)
    setSaving(false)
    setTimeout(() => setSaved(false), 2000)
  }

  const get = (name) => ({
    threshold: rules[name] ?? defaults[name] ?? 7,
    enabled: rules[`${name}_enabled`] ?? defaults[`${name}_enabled`] ?? true,
  })

  return (
    <div className="card mb-4 overflow-hidden">
      <button
        onClick={toggle}
        className="w-full flex items-center justify-between px-5 py-4 hover:bg-slate-50 transition-colors"
      >
        <span className="font-semibold text-slate-800">{projectName}</span>
        {open ? <ChevronDown size={18} className="text-slate-400" /> : <ChevronRight size={18} className="text-slate-400" />}
      </button>

      {open && (
        <div className="px-5 pb-5 border-t border-slate-100 pt-5">
          <h3 className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-3">Repository Rules</h3>
          {RULE_META.repo.map(m => (
            <RuleRow key={m.name} meta={m} {...get(m.name)} onChange={c => update(m.name, c)} />
          ))}

          <h3 className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-3 mt-6">Developer Rules</h3>
          {RULE_META.developer.map(m => (
            <RuleRow key={m.name} meta={m} {...get(m.name)} onChange={c => update(m.name, c)} />
          ))}

          <div className="flex justify-end mt-4">
            <button onClick={save} disabled={saving} className="btn-primary flex items-center gap-2">
              <Save size={14} />
              {saving ? 'Saving…' : saved ? 'Saved ✓' : 'Save Rules'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default function Rules() {
  const [projects, setProjects] = useState([])
  const [defaults, setDefaults] = useState({})
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    Promise.all([projectsApi.list(), rulesApi.getAll()]).then(([projs, allRules]) => {
      setProjects(projs)
      // Build defaults dict
      const d = {}
      ;(allRules.defaults || []).forEach(r => {
        d[r.rule_name] = r.threshold
        d[`${r.rule_name}_enabled`] = r.enabled
      })
      setDefaults(d)
    }).finally(() => setLoading(false))
  }, [])

  if (loading) return (
    <div className="flex items-center justify-center h-full">
      <div className="animate-spin w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full" />
    </div>
  )

  return (
    <div className="p-8 max-w-4xl">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-800">Monitoring Rules</h1>
        <p className="text-sm text-slate-500 mt-1">
          Customise repository and developer rules per project. Rules use the default thresholds unless overridden.
        </p>
      </div>

      {/* Colour key */}
      <div className="flex gap-4 mb-8 p-4 card text-sm">
        <span className="flex items-center gap-2"><span className="w-3 h-3 rounded-full bg-red-400" /><span className="text-slate-600">Flag — critical issue</span></span>
        <span className="flex items-center gap-2"><span className="w-3 h-3 rounded-full bg-orange-400" /><span className="text-slate-600">Warning — attention needed</span></span>
        <span className="flex items-center gap-2"><span className="w-3 h-3 rounded-full bg-green-400" /><span className="text-slate-600">Normal — within threshold</span></span>
      </div>

      {/* Default rules reference */}
      <div className="card p-5 mb-8">
        <h2 className="font-bold text-slate-700 mb-4 flex items-center gap-2"><CheckCircle size={16} className="text-green-500" /> Default Rule Thresholds</h2>
        <div className="grid grid-cols-2 gap-3">
          {[...RULE_META.repo, ...RULE_META.developer].map(m => (
            <div key={m.name} className="flex items-center justify-between text-sm py-2 border-b border-slate-100">
              <span className="text-slate-600">{m.label}</span>
              <span className="font-mono text-slate-800 font-semibold">{defaults[m.name]} {m.unit}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Per-project overrides */}
      <h2 className="font-bold text-slate-800 mb-4">Per-Project Overrides</h2>
      {projects.length === 0 ? (
        <p className="text-slate-400 text-sm">No projects configured yet. Add projects in the <strong>Projects</strong> page first.</p>
      ) : (
        projects.map(p => (
          <ProjectRulesPanel key={p.id} projectId={p.id} projectName={p.name} defaults={defaults} />
        ))
      )}
    </div>
  )
}

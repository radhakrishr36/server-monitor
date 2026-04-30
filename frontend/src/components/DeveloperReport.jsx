import { useState } from 'react'
import { GitBranch, AlertTriangle, Flag, ChevronDown, ChevronRight } from 'lucide-react'
import { format, parseISO } from 'date-fns'

const fmt = (iso) => {
  try { return format(parseISO(iso), 'dd MMM yyyy, HH:mm') } catch { return iso || '—' }
}

function SeverityBadge({ severity }) {
  if (severity === 'flag')
    return <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 bg-red-50 border border-red-200 px-2 py-0.5 rounded-full"><Flag size={10} /> Flag</span>
  return <span className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 bg-orange-50 border border-orange-200 px-2 py-0.5 rounded-full"><AlertTriangle size={10} /> Warning</span>
}

export default function DeveloperReport({ login, contributor, branchData = [], flags = [] }) {
  const [expandedBranch, setExpandedBranch] = useState(null)

  return (
    <div className="space-y-5">
      {/* Developer card */}
      <div className="flex items-center gap-4 p-4 card">
        {contributor?.avatar_url && (
          <img src={contributor.avatar_url} alt={login} className="w-14 h-14 rounded-full border-2 border-slate-200" />
        )}
        <div>
          <h3 className="font-bold text-slate-800 text-lg">{login}</h3>
          <p className="text-sm text-slate-500">{contributor?.contributions ?? 0} total contributions</p>
        </div>
        {flags.length > 0 && (
          <div className="ml-auto flex items-center gap-2">
            {flags.some(f => f.severity === 'flag') && (
              <span className="flex items-center gap-1 text-xs font-bold text-red-600 bg-red-50 border border-red-300 px-3 py-1 rounded-full">
                <Flag size={12} /> {flags.filter(f => f.severity === 'flag').length} Flag(s)
              </span>
            )}
            {flags.some(f => f.severity === 'warning') && (
              <span className="flex items-center gap-1 text-xs font-bold text-orange-600 bg-orange-50 border border-orange-300 px-3 py-1 rounded-full">
                <AlertTriangle size={12} /> {flags.filter(f => f.severity === 'warning').length} Warning(s)
              </span>
            )}
          </div>
        )}
        {flags.length === 0 && (
          <div className="ml-auto">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-green-600 bg-green-50 border border-green-200 px-3 py-1 rounded-full">
              <span className="w-2 h-2 bg-green-400 rounded-full" /> No violations
            </span>
          </div>
        )}
      </div>

      {/* Rule violations */}
      {flags.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs font-bold text-slate-500 uppercase tracking-widest">Rule Violations</h4>
          {flags.map((f, i) => (
            <div key={i} className={`flex items-start gap-3 p-3 rounded-xl border text-sm ${f.severity === 'flag' ? 'rule-flag' : 'rule-warning'}`}>
              <SeverityBadge severity={f.severity} />
              <p className="text-slate-700">{f.message}</p>
            </div>
          ))}
        </div>
      )}

      {/* Branch history */}
      <div>
        <h4 className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-3">Branch History</h4>
        {branchData.length === 0 ? (
          <p className="text-sm text-slate-400 card p-4">No commits found for this developer.</p>
        ) : (
          <div className="space-y-2">
            {branchData.map(b => {
              const isOpen = expandedBranch === b.branch
              return (
                <div key={b.branch} className="border border-slate-200 rounded-xl overflow-hidden">
                  <button
                    onClick={() => setExpandedBranch(isOpen ? null : b.branch)}
                    className="w-full flex items-center gap-3 px-4 py-3 bg-slate-50 hover:bg-slate-100 transition-colors text-sm"
                  >
                    <GitBranch size={14} className="text-slate-400" />
                    <span className="font-mono font-medium text-slate-700 flex-1 text-left">{b.branch}</span>
                    <span className="text-xs text-slate-400">{b.commits.length} commits</span>
                    {isOpen ? <ChevronDown size={14} className="text-slate-400" /> : <ChevronRight size={14} className="text-slate-400" />}
                  </button>
                  {isOpen && (
                    <table className="w-full">
                      <thead><tr>
                        <th className="table-th w-16">SHA</th>
                        <th className="table-th">Message</th>
                        <th className="table-th w-44">Timestamp</th>
                      </tr></thead>
                      <tbody>
                        {b.commits.map((c, i) => (
                          <tr key={i} className="hover:bg-slate-50">
                            <td className="table-td font-mono text-xs text-slate-400">{c.sha}</td>
                            <td className="table-td text-sm text-slate-700">{c.message}</td>
                            <td className="table-td text-xs text-slate-400">{fmt(c.timestamp)}</td>
                          </tr>
                        ))}
                        {b.commits.length === 0 && (
                          <tr><td colSpan={3} className="table-td text-center text-slate-400">No commits</td></tr>
                        )}
                      </tbody>
                    </table>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

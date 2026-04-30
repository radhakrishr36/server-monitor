import { useState } from 'react'
import { GitBranch, GitCommit, Users, ArrowUpFromLine, GitPullRequest, Clock, AlertTriangle, Flag, ChevronDown, ChevronRight, ExternalLink } from 'lucide-react'
import { format, parseISO } from 'date-fns'

const fmt = (iso) => {
  try { return format(parseISO(iso), 'dd MMM yyyy, HH:mm') } catch { return iso || '—' }
}
const fmtDate = (iso) => {
  try { return format(parseISO(iso), 'dd MMM yyyy') } catch { return iso || '—' }
}

function SeverityBadge({ severity }) {
  if (severity === 'flag')
    return <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 bg-red-50 border border-red-200 px-2 py-0.5 rounded-full"><Flag size={10} /> Flag</span>
  if (severity === 'warning')
    return <span className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 bg-orange-50 border border-orange-200 px-2 py-0.5 rounded-full"><AlertTriangle size={10} /> Warning</span>
  return null
}

function Section({ icon: Icon, title, count, children, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className="card mb-4">
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center gap-3 px-5 py-4 hover:bg-slate-50 transition-colors"
      >
        <div className="w-8 h-8 rounded-lg bg-blue-50 flex items-center justify-center flex-shrink-0">
          <Icon size={16} className="text-blue-600" />
        </div>
        <span className="font-semibold text-slate-800 flex-1 text-left">{title}</span>
        {count !== undefined && (
          <span className="text-xs font-semibold bg-slate-100 text-slate-500 px-2.5 py-1 rounded-full">{count}</span>
        )}
        {open ? <ChevronDown size={16} className="text-slate-400" /> : <ChevronRight size={16} className="text-slate-400" />}
      </button>
      {open && <div className="border-t border-slate-100 px-5 py-4">{children}</div>}
    </div>
  )
}

export default function RepoReport({ data }) {
  if (!data) return null

  const {
    repo_info = {},
    branches = [],
    branch_commits = {},
    contributors = [],
    recent_pushes = [],
    recent_prs = [],
    pending_prs = [],
    repo_flags = [],
    behind_main = {},
    pr_fetch_error = null,
  } = data

  const [expandedBranch, setExpandedBranch] = useState(null)

  return (
    <div>
      {/* Rule violations */}
      {repo_flags.length > 0 && (
        <div className="mb-6 space-y-2">
          <h3 className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-3">Repository Rule Violations</h3>
          {repo_flags.map((f, i) => (
            <div key={i} className={`flex items-start gap-3 p-3 rounded-xl border text-sm ${f.severity === 'flag' ? 'rule-flag' : 'rule-warning'}`}>
              <SeverityBadge severity={f.severity} />
              <p className="text-slate-700">{f.message}</p>
            </div>
          ))}
        </div>
      )}
      {repo_flags.length === 0 && (
        <div className="mb-6 flex items-center gap-2 px-4 py-3 bg-green-50 border border-green-200 rounded-xl text-sm text-green-700">
          <span className="w-2 h-2 rounded-full bg-green-400" /> No rule violations detected.
        </div>
      )}

      {/* Repo summary */}
      <Section icon={GitBranch} title="Repository Overview" defaultOpen>
        <div className="grid grid-cols-3 gap-4 mb-4">
          <div className="p-4 bg-slate-50 rounded-xl">
            <p className="text-xs text-slate-500 mb-1">Created</p>
            <p className="font-semibold text-slate-800 text-sm">{fmtDate(repo_info.created_at)}</p>
          </div>
          <div className="p-4 bg-slate-50 rounded-xl">
            <p className="text-xs text-slate-500 mb-1">Total Branches</p>
            <p className="font-semibold text-slate-800 text-sm">{branches.length}</p>
          </div>
          <div className="p-4 bg-slate-50 rounded-xl">
            <p className="text-xs text-slate-500 mb-1">Default Branch</p>
            <p className="font-semibold text-slate-800 text-sm font-mono">{repo_info.default_branch || 'main'}</p>
          </div>
        </div>
        {repo_info.html_url && (
          <a href={repo_info.html_url} target="_blank" rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-xs text-blue-600 hover:underline">
            <ExternalLink size={12} /> {repo_info.full_name}
          </a>
        )}
      </Section>

      {/* Branches & commits */}
      <Section icon={GitCommit} title="Branches & Commits" count={branches.length}>
        <div className="space-y-2">
          {branches.map(b => {
            const commits = branch_commits[b] || []
            const behind = behind_main[b]
            const isOpen = expandedBranch === b
            return (
              <div key={b} className="border border-slate-200 rounded-xl overflow-hidden">
                <button
                  onClick={() => setExpandedBranch(isOpen ? null : b)}
                  className="w-full flex items-center gap-3 px-4 py-3 bg-slate-50 hover:bg-slate-100 transition-colors text-sm"
                >
                  <GitBranch size={14} className="text-slate-400" />
                  <span className="font-mono font-medium text-slate-700 flex-1 text-left">{b}</span>
                  {behind !== null && behind !== undefined && behind > 0 && (
                    <span className="text-xs text-orange-600 bg-orange-50 border border-orange-200 px-2 py-0.5 rounded-full">
                      {behind} behind main
                    </span>
                  )}
                  <span className="text-xs text-slate-400">{commits.length} commits</span>
                  {isOpen ? <ChevronDown size={14} className="text-slate-400" /> : <ChevronRight size={14} className="text-slate-400" />}
                </button>
                {isOpen && (
                  <table className="w-full">
                    <thead>
                      <tr>
                        <th className="table-th w-16">SHA</th>
                        <th className="table-th">Message</th>
                        <th className="table-th w-36">Author</th>
                        <th className="table-th w-44">Timestamp</th>
                      </tr>
                    </thead>
                    <tbody>
                      {commits.map((c, i) => (
                        <tr key={i} className="hover:bg-slate-50">
                          <td className="table-td font-mono text-xs text-slate-400">{c.sha}</td>
                          <td className="table-td text-sm text-slate-700">{c.message}</td>
                          <td className="table-td text-xs text-slate-500">{c.author}</td>
                          <td className="table-td text-xs text-slate-400">{fmt(c.timestamp)}</td>
                        </tr>
                      ))}
                      {commits.length === 0 && (
                        <tr><td colSpan={4} className="table-td text-center text-slate-400">No commits</td></tr>
                      )}
                    </tbody>
                  </table>
                )}
              </div>
            )
          })}
        </div>
      </Section>

      {/* Contributors */}
      <Section icon={Users} title="Contributors" count={contributors.length} defaultOpen>
        <div className="flex flex-wrap gap-3">
          {contributors.map(c => (
            <div key={c.login} className="flex items-center gap-2 px-3 py-2 bg-slate-50 rounded-xl border border-slate-200">
              <img src={c.avatar_url} alt={c.login} className="w-7 h-7 rounded-full" />
              <div>
                <p className="text-sm font-medium text-slate-800">{c.login}</p>
                <p className="text-xs text-slate-400">{c.contributions} contributions</p>
              </div>
            </div>
          ))}
          {contributors.length === 0 && <p className="text-sm text-slate-400">No contributors found.</p>}
        </div>
      </Section>

      {/* Recent pushes */}
      <Section icon={ArrowUpFromLine} title="Pushes in Last 7 Days" count={recent_pushes.length}>
        {recent_pushes.length === 0 ? (
          <p className="text-sm text-red-500 flex items-center gap-2"><Flag size={14} /> No pushes in the last 7 days.</p>
        ) : (
          <table className="w-full">
            <thead><tr>
              <th className="table-th w-16">SHA</th>
              <th className="table-th">Message</th>
              <th className="table-th w-36">Author</th>
              <th className="table-th w-44">Timestamp</th>
            </tr></thead>
            <tbody>
              {recent_pushes.map((c, i) => (
                <tr key={i} className="hover:bg-slate-50">
                  <td className="table-td font-mono text-xs text-slate-400">{c.sha}</td>
                  <td className="table-td text-sm">{c.message}</td>
                  <td className="table-td text-xs text-slate-500">{c.author}</td>
                  <td className="table-td text-xs text-slate-400">{fmt(c.timestamp)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

      {/* Recent PRs */}
      <Section icon={GitPullRequest} title="Pull Requests (Last 14 Days)" count={recent_prs.length}>
        {pr_fetch_error && (
          <div className="mb-3 flex items-start gap-2 px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-700">
            <AlertTriangle size={13} className="flex-shrink-0 mt-0.5" />
            <span>Pull request data could not be fetched — the token may lack PR read permissions, or PRs are disabled on this repository. <em>({pr_fetch_error})</em></span>
          </div>
        )}
        {!pr_fetch_error && recent_prs.length === 0 ? (
          <p className="text-sm text-red-500 flex items-center gap-2"><Flag size={14} /> No pull requests in the last 14 days.</p>
        ) : pr_fetch_error ? null : (
          <table className="w-full">
            <thead><tr>
              <th className="table-th w-16">#</th>
              <th className="table-th">Title</th>
              <th className="table-th w-32">Author</th>
              <th className="table-th w-24">State</th>
              <th className="table-th w-44">Created</th>
            </tr></thead>
            <tbody>
              {recent_prs.map(pr => (
                <tr key={pr.number} className="hover:bg-slate-50">
                  <td className="table-td font-mono text-xs text-slate-400">#{pr.number}</td>
                  <td className="table-td text-sm">
                    <a href={pr.url} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline">{pr.title}</a>
                  </td>
                  <td className="table-td text-xs text-slate-500">{pr.author}</td>
                  <td className="table-td">
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${pr.state === 'open' ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'}`}>{pr.state}</span>
                  </td>
                  <td className="table-td text-xs text-slate-400">{fmtDate(pr.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

      {/* Pending PRs */}
      <Section icon={Clock} title="Pending Pull Requests" count={pending_prs.length}>
        {pr_fetch_error ? (
          <p className="text-xs text-amber-600 flex items-center gap-2"><AlertTriangle size={13} /> PR data unavailable — see above.</p>
        ) : pending_prs.length === 0 ? (
          <p className="text-sm text-green-600 flex items-center gap-2"><span className="w-2 h-2 bg-green-400 rounded-full" /> No pending pull requests.</p>
        ) : (
          <table className="w-full">
            <thead><tr>
              <th className="table-th w-16">#</th>
              <th className="table-th">Title</th>
              <th className="table-th w-32">Author</th>
              <th className="table-th w-44">Created</th>
            </tr></thead>
            <tbody>
              {pending_prs.map(pr => (
                <tr key={pr.number} className="hover:bg-red-50">
                  <td className="table-td font-mono text-xs text-slate-400">#{pr.number}</td>
                  <td className="table-td text-sm">
                    <a href={pr.url} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline">{pr.title}</a>
                  </td>
                  <td className="table-td text-xs text-slate-500">{pr.author}</td>
                  <td className="table-td text-xs text-slate-400">{fmtDate(pr.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>
    </div>
  )
}

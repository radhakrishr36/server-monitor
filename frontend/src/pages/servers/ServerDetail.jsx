import { useEffect, useState, useCallback } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import {
  ArrowLeft, RefreshCw, Edit2, Trash2, Copy, CheckCircle2,
  AlertTriangle, XCircle, WifiOff, Server, Cpu, HardDrive,
  MemoryStick, Thermometer, Wifi, Clock, Users, Terminal,
  Bell, Settings, Activity, Monitor, ChevronDown,
} from 'lucide-react'
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend,
} from 'recharts'
import { formatDistanceToNow, parseISO, format } from 'date-fns'
import { serversApi } from '../../api/client'

// ─── Helpers ─────────────────────────────────────────────────────────────────

const STATUS_CONFIG = {
  online:   { label: 'Online',   bg: 'bg-green-100',  text: 'text-green-700',  border: 'border-green-300',  dot: 'bg-green-400',  Icon: CheckCircle2  },
  warning:  { label: 'Warning',  bg: 'bg-orange-100', text: 'text-orange-700', border: 'border-orange-300', dot: 'bg-orange-400', Icon: AlertTriangle },
  critical: { label: 'Critical', bg: 'bg-red-100',    text: 'text-red-700',    border: 'border-red-300',    dot: 'bg-red-500',    Icon: XCircle       },
  offline:  { label: 'Offline',  bg: 'bg-slate-100',  text: 'text-slate-600',  border: 'border-slate-300',  dot: 'bg-slate-400',  Icon: WifiOff       },
}

function metricColor(val) {
  if (val == null) return 'bg-slate-200'
  if (val >= 90)   return 'bg-red-500'
  if (val >= 80)   return 'bg-orange-400'
  return 'bg-emerald-500'
}
function metricTextColor(val) {
  if (val == null) return 'text-slate-400'
  if (val >= 90)   return 'text-red-600'
  if (val >= 80)   return 'text-orange-600'
  return 'text-emerald-600'
}

function fmtUptime(secs) {
  if (!secs) return '—'
  const d = Math.floor(secs / 86400)
  const h = Math.floor((secs % 86400) / 3600)
  const m = Math.floor((secs % 3600) / 60)
  if (d > 0)  return `${d}d ${h}h`
  if (h > 0)  return `${h}h ${m}m`
  return `${m}m`
}

// ─── Metric Gauge Card ────────────────────────────────────────────────────────

function GaugeCard({ label, value, used, total, unit = '%', extra, icon: Icon }) {
  const pct = value ?? null
  const barColor = metricColor(pct)
  const textColor = metricTextColor(pct)
  return (
    <div className="card p-5">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2 text-slate-500">
          <Icon size={15} />
          <span className="text-xs font-semibold uppercase tracking-wide">{label}</span>
        </div>
        <span className={`text-2xl font-black ${textColor}`}>
          {pct != null ? `${pct.toFixed(0)}%` : '—'}
        </span>
      </div>
      <div className="h-2 bg-slate-100 rounded-full overflow-hidden mb-2">
        <div className={`h-full rounded-full transition-all duration-500 ${barColor}`}
          style={{ width: pct != null ? `${Math.min(pct, 100)}%` : '0%' }} />
      </div>
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span>{used != null && total != null ? `${used.toFixed(1)} / ${total} ${unit}` : extra || '—'}</span>
        {pct >= 90 && <span className="text-red-500 font-semibold flex items-center gap-1"><XCircle size={11} /> Critical</span>}
        {pct >= 80 && pct < 90 && <span className="text-orange-500 font-semibold flex items-center gap-1"><AlertTriangle size={11} /> Warning</span>}
        {pct != null && pct < 80 && <span className="text-emerald-500 font-semibold flex items-center gap-1"><CheckCircle2 size={11} /> OK</span>}
      </div>
    </div>
  )
}

// ─── Alert Config Editor ──────────────────────────────────────────────────────

const METRIC_LABELS = { cpu: 'CPU Usage', ram: 'RAM Usage', storage: 'Storage', gpu: 'GPU Usage' }

function AlertConfigPanel({ serverId, hasGpu }) {
  const [configs, setConfigs] = useState([])
  const [teamsUrl, setTeamsUrl]     = useState('')
  const [emails, setEmails]         = useState('')
  const [saving, setSaving]         = useState(false)
  const [saved, setSaved]           = useState(false)

  useEffect(() => {
    serversApi.getAlertConfig(serverId).then(cfgs => {
      setConfigs(cfgs)
      if (cfgs[0]) {
        setTeamsUrl(cfgs[0].teams_webhook_url || '')
        setEmails((cfgs[0].notification_emails || []).join(', '))
      }
    })
  }, [serverId])

  const update = (idx, key, val) =>
    setConfigs(c => c.map((x, i) => i === idx ? { ...x, [key]: val } : x))

  const save = async () => {
    setSaving(true)
    const parsedEmails = emails.split(',').map(e => e.trim()).filter(Boolean)
    const payload = configs.map(c => ({
      ...c,
      notification_emails: parsedEmails,
      teams_webhook_url: teamsUrl || null,
    }))
    await serversApi.saveAlertConfig(serverId, payload)
    setSaving(false)
    setSaved(true)
    setTimeout(() => setSaved(false), 3000)
  }

  const visible = hasGpu ? configs : configs.filter(c => c.metric_type !== 'gpu')

  return (
    <div className="card p-6 space-y-5">
      <h2 className="text-sm font-bold text-slate-700 flex items-center gap-2">
        <Settings size={15} /> Alert Thresholds
      </h2>

      <div className="space-y-4">
        {visible.map((cfg, idx) => (
          <div key={cfg.metric_type} className="border border-slate-200 rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-semibold text-slate-700">{METRIC_LABELS[cfg.metric_type] || cfg.metric_type}</span>
              <label className="flex items-center gap-2 text-xs text-slate-500">
                <input type="checkbox" checked={cfg.enabled}
                  onChange={e => update(idx, 'enabled', e.target.checked)}
                  className="w-4 h-4 accent-blue-600" />
                Enabled
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Warning threshold (%)</label>
                <input type="number" min="1" max="99" step="1"
                  className="w-full border border-orange-200 bg-orange-50 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-300"
                  value={cfg.warning_threshold}
                  onChange={e => update(idx, 'warning_threshold', parseFloat(e.target.value))} />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Critical threshold (%)</label>
                <input type="number" min="1" max="100" step="1"
                  className="w-full border border-red-200 bg-red-50 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-300"
                  value={cfg.critical_threshold}
                  onChange={e => update(idx, 'critical_threshold', parseFloat(e.target.value))} />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Notification settings (shared across all metrics) */}
      <div className="border-t border-slate-100 pt-4 space-y-3">
        <p className="text-xs font-semibold text-slate-600">Notification Channels</p>
        <div>
          <label className="block text-xs text-slate-500 mb-1">Email recipients (comma-separated)</label>
          <input className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
            placeholder="alice@company.com, bob@company.com"
            value={emails} onChange={e => setEmails(e.target.value)} />
        </div>
        <div>
          <label className="block text-xs text-slate-500 mb-1">Microsoft Teams webhook URL</label>
          <input className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
            placeholder="https://outlook.office.com/webhook/..."
            value={teamsUrl} onChange={e => setTeamsUrl(e.target.value)} />
        </div>
      </div>

      <button onClick={save} disabled={saving}
        className="btn-primary flex items-center gap-2 disabled:opacity-60">
        {saved ? <CheckCircle2 size={14} className="text-green-200" /> : <Bell size={14} />}
        {saving ? 'Saving…' : saved ? 'Saved!' : 'Save Alert Config'}
      </button>
    </div>
  )
}

// ─── History Chart ────────────────────────────────────────────────────────────

function HistoryChart({ data }) {
  if (!data || data.length === 0) return (
    <div className="flex items-center justify-center h-32 text-slate-400 text-sm">
      No history data yet
    </div>
  )
  const chartData = data.map(m => ({
    t: format(parseISO(m.recorded_at), 'HH:mm'),
    CPU: m.cpu_usage != null ? +m.cpu_usage.toFixed(1) : null,
    RAM: m.ram_usage != null ? +m.ram_usage.toFixed(1) : null,
    Storage: m.storage_usage != null ? +m.storage_usage.toFixed(1) : null,
    GPU: m.gpu_usage != null ? +m.gpu_usage.toFixed(1) : null,
  }))
  return (
    <ResponsiveContainer width="100%" height={220}>
      <LineChart data={chartData} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
        <XAxis dataKey="t" tick={{ fontSize: 10 }} interval="preserveStartEnd" />
        <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} unit="%" />
        <Tooltip formatter={(v) => `${v}%`} />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        <Line type="monotone" dataKey="CPU"     stroke="#3b82f6" dot={false} strokeWidth={1.5} connectNulls />
        <Line type="monotone" dataKey="RAM"     stroke="#8b5cf6" dot={false} strokeWidth={1.5} connectNulls />
        <Line type="monotone" dataKey="Storage" stroke="#f59e0b" dot={false} strokeWidth={1.5} connectNulls />
        <Line type="monotone" dataKey="GPU"     stroke="#10b981" dot={false} strokeWidth={1.5} connectNulls />
      </LineChart>
    </ResponsiveContainer>
  )
}

// ─── Main Component ────────────────────────────────────────────────────────────

const TABS = [
  { id: 'overview', label: 'Overview',    Icon: Monitor    },
  { id: 'monitor',  label: 'Live Monitor',Icon: Activity   },
  { id: 'alerts',   label: 'Alert History',Icon: Bell      },
  { id: 'config',   label: 'Config',      Icon: Settings   },
]

export default function ServerDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [server, setServer]   = useState(null)
  const [metrics, setMetrics] = useState(null)
  const [history, setHistory] = useState([])
  const [alerts, setAlerts]   = useState([])
  const [tab, setTab]         = useState('overview')
  const [loading, setLoading] = useState(true)
  const [copied, setCopied]   = useState(false)
  const [deleting, setDeleting] = useState(false)

  const loadServer = useCallback(async () => {
    try {
      const s = await serversApi.get(id)
      setServer(s)
      setMetrics(s.latest_metrics || null)
    } catch { /* ignore */ }
  }, [id])

  const loadHistory = useCallback(async () => {
    try { setHistory(await serversApi.getMetricsHistory(id, 24)) } catch { setHistory([]) }
  }, [id])

  const loadAlerts = useCallback(async () => {
    try { setAlerts(await serversApi.getAlerts(id)) } catch { setAlerts([]) }
  }, [id])

  useEffect(() => {
    Promise.all([loadServer(), loadHistory(), loadAlerts()]).finally(() => setLoading(false))
    // Auto-refresh metrics every 30s
    const iv = setInterval(loadServer, 30000)
    return () => clearInterval(iv)
  }, [loadServer, loadHistory, loadAlerts])

  useEffect(() => { if (tab === 'alerts') loadAlerts() }, [tab, loadAlerts])

  const copyToken = () => {
    navigator.clipboard.writeText(server.agent_token)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const handleDelete = async () => {
    if (!window.confirm(`Delete "${server.name}"? This cannot be undone.`)) return
    setDeleting(true)
    await serversApi.delete(id)
    navigate('/servers')
  }

  if (loading) return (
    <div className="flex items-center justify-center h-full text-slate-400">
      <div className="animate-spin w-6 h-6 border-2 border-blue-500 border-t-transparent rounded-full" />
    </div>
  )
  if (!server) return (
    <div className="p-8 text-center text-slate-400">Server not found.</div>
  )

  const cfg = STATUS_CONFIG[server.status] || STATUS_CONFIG.offline
  const m = metrics

  return (
    <div className="p-8 min-h-screen">
      {/* Header */}
      <div className="flex items-start gap-4 mb-6">
        <button onClick={() => navigate('/servers')}
          className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 mt-0.5 transition-colors">
          <ArrowLeft size={18} />
        </button>
        <div className="flex-1">
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-2xl font-bold text-slate-800">{server.name}</h1>
            <span className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full border ${cfg.bg} ${cfg.text} ${cfg.border}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot} ${server.status === 'online' ? 'animate-pulse' : ''}`} />
              {cfg.label}
            </span>
          </div>
          <p className="text-sm text-slate-500 mt-1 font-mono">{server.ip_address}</p>
          {server.last_seen && (
            <p className="text-xs text-slate-400 mt-0.5">
              Last seen {formatDistanceToNow(parseISO(server.last_seen), { addSuffix: true })}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button onClick={loadServer} className="btn-secondary flex items-center gap-1.5 text-xs">
            <RefreshCw size={12} /> Refresh
          </button>
          <Link to={`/servers/${id}/edit`} className="btn-secondary flex items-center gap-1.5 text-xs">
            <Edit2 size={12} /> Edit
          </Link>
          <button onClick={handleDelete} disabled={deleting}
            className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 transition-colors disabled:opacity-50">
            <Trash2 size={12} /> {deleting ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 mb-6 border-b border-slate-200">
        {TABS.map(({ id: tid, label, Icon }) => (
          <button key={tid} onClick={() => setTab(tid)}
            className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium transition-colors border-b-2 -mb-px ${
              tab === tid
                ? 'text-blue-600 border-blue-600'
                : 'text-slate-500 border-transparent hover:text-slate-700'
            }`}>
            <Icon size={14} /> {label}
          </button>
        ))}
      </div>

      {/* ── Overview Tab ── */}
      {tab === 'overview' && (
        <div className="space-y-5">
          {/* Specs grid */}
          <div className="card p-6">
            <h2 className="text-sm font-bold text-slate-700 mb-4 flex items-center gap-2">
              <Server size={15} /> Machine Specifications
            </h2>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-y-4 gap-x-6 text-sm">
              {[
                ['Operating System', server.os_type],
                ['OS Version',       server.os_version],
                ['RAM',              server.ram_gb ? `${server.ram_gb} GB` : null],
                ['CPU Cores',        server.cpu_cores ? `${server.cpu_cores} cores` : null],
                ['CPU Model',        server.cpu_model],
                ['Storage',          server.storage_gb ? `${server.storage_gb} GB ${server.storage_type || ''}`.trim() : null],
                ['GPU',              server.has_gpu ? (server.gpu_model || 'Yes') : 'No'],
                ['Added',            server.created_at ? format(parseISO(server.created_at), 'dd MMM yyyy') : null],
              ].map(([label, val]) => (
                <div key={label}>
                  <p className="text-xs text-slate-400 mb-0.5">{label}</p>
                  <p className="font-semibold text-slate-700">{val || '—'}</p>
                </div>
              ))}
            </div>
            {server.description && (
              <div className="mt-4 pt-4 border-t border-slate-100">
                <p className="text-xs text-slate-400 mb-1">Description</p>
                <p className="text-sm text-slate-600">{server.description}</p>
              </div>
            )}
            {server.team_emails?.length > 0 && (
              <div className="mt-4 pt-4 border-t border-slate-100">
                <p className="text-xs text-slate-400 mb-1">Team Contacts</p>
                <div className="flex flex-wrap gap-1.5">
                  {server.team_emails.map(e => (
                    <span key={e} className="text-xs bg-blue-50 text-blue-700 border border-blue-200 px-2 py-0.5 rounded-full">{e}</span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Agent token */}
          <div className="card p-6">
            <h2 className="text-sm font-bold text-slate-700 mb-3 flex items-center gap-2">
              <Terminal size={15} /> Agent Setup
            </h2>
            <p className="text-xs text-slate-500 mb-3">
              Install the monitoring agent on this machine and configure it with the token below.
              The agent sends metrics every 60 seconds.
            </p>
            <div className="flex items-center gap-2">
              <code className="flex-1 font-mono text-xs bg-slate-100 px-3 py-2 rounded-lg text-slate-700 truncate">
                {server.agent_token}
              </code>
              <button onClick={copyToken}
                className="flex items-center gap-1.5 text-xs px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 transition-colors text-slate-600 flex-shrink-0">
                {copied ? <CheckCircle2 size={13} className="text-green-600" /> : <Copy size={13} />}
                {copied ? 'Copied!' : 'Copy'}
              </button>
            </div>
            <div className="mt-3 p-3 bg-slate-50 rounded-lg font-mono text-xs text-slate-600 space-y-1">
              <p className="text-slate-400 mb-1"># config.json for the agent:</p>
              <p>{'{'}</p>
              <p className="ml-4">"server_id": {server.id},</p>
              <p className="ml-4">"agent_token": "{server.agent_token.slice(0, 8)}…",</p>
              <p className="ml-4">"backend_url": "http://YOUR_HOST:5000",</p>
              <p className="ml-4">"interval_seconds": 60</p>
              <p>{'}'}</p>
            </div>
            <p className="text-xs text-slate-400 mt-2">
              See <strong>SERVER_MONITOR_SETUP.md</strong> in the project root for full installation instructions.
            </p>
          </div>
        </div>
      )}

      {/* ── Monitor Tab ── */}
      {tab === 'monitor' && (
        <div className="space-y-5">
          {/* No data state */}
          {!m && (
            <div className="card p-10 flex flex-col items-center gap-3 text-slate-400">
              <Wifi size={40} className="opacity-25" />
              <p className="font-semibold text-slate-600">No metrics received yet</p>
              <p className="text-sm text-center">
                Install and run the monitoring agent on <strong>{server.name}</strong> to see live metrics here.
              </p>
              <button onClick={() => setTab('overview')} className="btn-secondary text-sm">
                View Setup Instructions
              </button>
            </div>
          )}

          {/* Live metrics */}
          {m && (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <GaugeCard label="CPU"     value={m.cpu_usage}     used={null} total={null} icon={Cpu}
                  extra={server.cpu_model || `${server.cpu_cores || '?'} cores`} />
                <GaugeCard label="RAM"     value={m.ram_usage}     used={m.ram_used_gb} total={server.ram_gb}    unit="GB" icon={MemoryStick} />
                <GaugeCard label="Storage" value={m.storage_usage} used={m.storage_used_gb} total={server.storage_gb} unit="GB" icon={HardDrive} />
                {server.has_gpu && (
                  <GaugeCard label="GPU" value={m.gpu_usage} used={null} total={null} icon={Server}
                    extra={m.gpu_temperature != null ? `${m.gpu_temperature.toFixed(0)}°C` : ''} />
                )}
              </div>

              {/* Extra stats */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[
                  { label: 'Uptime',     value: fmtUptime(m.uptime_seconds),  icon: Clock        },
                  { label: 'Net ↑',      value: m.network_sent_mbps != null ? `${m.network_sent_mbps.toFixed(2)} MB/s` : '—', icon: Activity },
                  { label: 'Net ↓',      value: m.network_recv_mbps != null ? `${m.network_recv_mbps.toFixed(2)} MB/s` : '—', icon: Activity },
                  { label: 'GPU VRAM',   value: m.gpu_vram_usage != null ? `${m.gpu_vram_usage.toFixed(0)}%` : '—',            icon: Server   },
                ].map(({ label, value, icon: Icon }) => (
                  <div key={label} className="card px-4 py-3 flex items-center gap-3">
                    <Icon size={16} className="text-slate-400 flex-shrink-0" />
                    <div>
                      <p className="text-xs text-slate-400">{label}</p>
                      <p className="text-sm font-bold text-slate-700">{value}</p>
                    </div>
                  </div>
                ))}
              </div>

              {/* Currently logged in users */}
              <div className="card p-5">
                <h3 className="text-sm font-bold text-slate-700 mb-3 flex items-center gap-2">
                  <Users size={15} /> Active Users
                </h3>
                {m.logged_in_users?.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {m.logged_in_users.map(u => (
                      <span key={u} className="flex items-center gap-1.5 text-xs bg-green-50 text-green-700 border border-green-200 px-3 py-1 rounded-full">
                        <span className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse" />
                        {u}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-slate-400">No users currently logged in</p>
                )}
                {m.last_logout_user && (
                  <div className="mt-3 pt-3 border-t border-slate-100">
                    <p className="text-xs text-slate-400">
                      Last logout: <strong className="text-slate-600">{m.last_logout_user}</strong>
                      {m.last_logout_time && (
                        <span className="ml-1">
                          ({formatDistanceToNow(parseISO(m.last_logout_time), { addSuffix: true })})
                        </span>
                      )}
                    </p>
                  </div>
                )}
              </div>

              {/* History chart */}
              <div className="card p-5">
                <h3 className="text-sm font-bold text-slate-700 mb-4 flex items-center gap-2">
                  <Activity size={15} /> Usage History (Last 24h)
                </h3>
                <HistoryChart data={history} />
              </div>
            </>
          )}
        </div>
      )}

      {/* ── Alerts Tab ── */}
      {tab === 'alerts' && (
        <div className="card overflow-hidden">
          {alerts.length === 0 ? (
            <div className="p-10 text-center text-slate-400">
              <CheckCircle2 size={36} className="mx-auto mb-3 opacity-30" />
              <p>No alerts recorded for this server</p>
            </div>
          ) : (
            <table className="w-full">
              <thead>
                <tr>
                  <th className="table-th">Time</th>
                  <th className="table-th">Metric</th>
                  <th className="table-th">Level</th>
                  <th className="table-th">Value</th>
                  <th className="table-th">Threshold</th>
                  <th className="table-th">Notified</th>
                </tr>
              </thead>
              <tbody>
                {alerts.map(a => (
                  <tr key={a.id} className={`hover:bg-slate-50 ${a.alert_level === 'critical' ? 'bg-red-50/40' : 'bg-orange-50/40'}`}>
                    <td className="table-td text-xs text-slate-500 whitespace-nowrap">
                      {a.created_at ? format(parseISO(a.created_at), 'dd MMM HH:mm') : '—'}
                    </td>
                    <td className="table-td font-semibold text-slate-700 uppercase text-xs">{a.metric_type}</td>
                    <td className="table-td">
                      <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                        a.alert_level === 'critical'
                          ? 'bg-red-100 text-red-700'
                          : 'bg-orange-100 text-orange-700'
                      }`}>
                        {a.alert_level}
                      </span>
                    </td>
                    <td className="table-td text-sm font-bold text-slate-700">{a.metric_value?.toFixed(1)}%</td>
                    <td className="table-td text-sm text-slate-500">{a.threshold?.toFixed(0)}%</td>
                    <td className="table-td">
                      {a.notified
                        ? <CheckCircle2 size={14} className="text-green-500" />
                        : <XCircle size={14} className="text-slate-300" />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* ── Config Tab ── */}
      {tab === 'config' && (
        <AlertConfigPanel serverId={id} hasGpu={server.has_gpu} />
      )}
    </div>
  )
}

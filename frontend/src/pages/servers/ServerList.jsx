import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Server, PlusCircle, RefreshCw, Wifi, WifiOff,
  AlertTriangle, CheckCircle, XCircle, Cpu, HardDrive,
  MemoryStick, Clock, Monitor,
} from 'lucide-react'
import { formatDistanceToNow, parseISO } from 'date-fns'
import { serversApi } from '../../api/client'

const STATUS_CONFIG = {
  online:   { label: 'Online',   bg: 'bg-green-50',  border: 'border-green-300',  text: 'text-green-700',  dot: 'bg-green-400',  Icon: CheckCircle   },
  warning:  { label: 'Warning',  bg: 'bg-orange-50', border: 'border-orange-300', text: 'text-orange-700', dot: 'bg-orange-400', Icon: AlertTriangle },
  critical: { label: 'Critical', bg: 'bg-red-50',    border: 'border-red-300',    text: 'text-red-700',    dot: 'bg-red-400',    Icon: XCircle       },
  offline:  { label: 'Offline',  bg: 'bg-slate-50',  border: 'border-slate-300',  text: 'text-slate-500',  dot: 'bg-slate-400',  Icon: WifiOff       },
}

function MetricBar({ value, label, icon: Icon }) {
  if (value == null) return null
  const color = value >= 90 ? 'bg-red-500' : value >= 80 ? 'bg-orange-400' : 'bg-emerald-500'
  const textColor = value >= 90 ? 'text-red-600' : value >= 80 ? 'text-orange-600' : 'text-emerald-600'
  return (
    <div className="flex-1 min-w-0">
      <div className="flex items-center justify-between mb-1">
        <span className="flex items-center gap-1 text-xs text-slate-500">
          <Icon size={10} /> {label}
        </span>
        <span className={`text-xs font-bold ${textColor}`}>{value.toFixed(0)}%</span>
      </div>
      <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
        <div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${Math.min(value, 100)}%` }} />
      </div>
    </div>
  )
}

function ServerCard({ server }) {
  const cfg = STATUS_CONFIG[server.status] || STATUS_CONFIG.offline
  const m = server.latest_metrics
  return (
    <Link
      to={`/servers/${server.id}`}
      className={`card p-0 overflow-hidden border-t-4 hover:shadow-lg transition-all hover:-translate-y-0.5 block`}
      style={{ borderTopColor: server.status === 'online' ? '#4ade80' : server.status === 'warning' ? '#fb923c' : server.status === 'critical' ? '#f87171' : '#94a3b8' }}
    >
      {/* Header */}
      <div className="px-5 pt-4 pb-3 border-b border-slate-100">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className={`w-2 h-2 rounded-full flex-shrink-0 ${cfg.dot} ${server.status === 'online' ? 'animate-pulse' : ''}`} />
              <h3 className="font-bold text-slate-800 truncate">{server.name}</h3>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 font-mono">{server.ip_address}</p>
          </div>
          <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border flex-shrink-0 ${cfg.bg} ${cfg.text} ${cfg.border}`}>
            {cfg.label}
          </span>
        </div>

        {/* OS + GPU badges */}
        <div className="flex gap-1.5 mt-2 flex-wrap">
          {server.os_type && (
            <span className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full flex items-center gap-1">
              <Monitor size={10} /> {server.os_type}
            </span>
          )}
          {server.has_gpu && (
            <span className="text-xs bg-purple-50 text-purple-700 border border-purple-200 px-2 py-0.5 rounded-full">
              GPU
            </span>
          )}
          {server.cpu_cores && (
            <span className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">
              {server.cpu_cores} cores
            </span>
          )}
          {server.ram_gb && (
            <span className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">
              {server.ram_gb} GB RAM
            </span>
          )}
        </div>
      </div>

      {/* Metrics */}
      <div className="px-5 py-4">
        {m ? (
          <div className="space-y-2.5">
            <div className="flex gap-3">
              <MetricBar value={m.cpu_usage}     label="CPU"     icon={Cpu}         />
              <MetricBar value={m.ram_usage}     label="RAM"     icon={MemoryStick} />
            </div>
            <div className="flex gap-3">
              <MetricBar value={m.storage_usage} label="Storage" icon={HardDrive}   />
              {m.gpu_usage != null && <MetricBar value={m.gpu_usage} label="GPU" icon={Server} />}
            </div>
            {m.logged_in_users?.length > 0 && (
              <p className="text-xs text-slate-500 flex items-center gap-1 mt-1">
                <Wifi size={10} />
                {m.logged_in_users.length} user{m.logged_in_users.length !== 1 ? 's' : ''} online
              </p>
            )}
          </div>
        ) : (
          <div className="text-center py-3">
            <p className="text-xs text-slate-400">No metrics yet</p>
            <p className="text-xs text-slate-400">Install the agent to start monitoring</p>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between">
        <span className="text-xs text-slate-400 flex items-center gap-1">
          <Clock size={10} />
          {server.last_seen
            ? formatDistanceToNow(parseISO(server.last_seen), { addSuffix: true })
            : 'Never seen'}
        </span>
        <span className="text-xs text-blue-600 font-semibold">View details →</span>
      </div>
    </Link>
  )
}

export default function ServerList() {
  const [servers, setServers] = useState([])
  const [loading, setLoading] = useState(true)
  const navigate = useNavigate()

  useEffect(() => { load() }, [])

  const load = async () => {
    setLoading(true)
    try { setServers(await serversApi.list()) } catch { setServers([]) }
    setLoading(false)
  }

  const counts = {
    total:    servers.length,
    online:   servers.filter(s => s.status === 'online').length,
    warning:  servers.filter(s => s.status === 'warning').length,
    critical: servers.filter(s => s.status === 'critical').length,
    offline:  servers.filter(s => s.status === 'offline').length,
  }

  if (loading) return (
    <div className="flex flex-col items-center justify-center h-full gap-3 text-slate-400">
      <div className="animate-spin w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full" />
      <p className="text-sm">Loading servers…</p>
    </div>
  )

  return (
    <div className="p-8 min-h-screen">
      {/* Header */}
      <div className="flex items-start justify-between mb-7">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Server Monitor</h1>
          <p className="text-sm text-slate-500 mt-1">{counts.total} server{counts.total !== 1 ? 's' : ''} registered</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={load} className="btn-secondary flex items-center gap-2">
            <RefreshCw size={14} /> Refresh
          </button>
          <button onClick={() => navigate('/servers/new')} className="btn-primary flex items-center gap-2">
            <PlusCircle size={14} /> Add Server
          </button>
        </div>
      </div>

      {/* Summary strip */}
      {servers.length > 0 && (
        <div className="grid grid-cols-4 gap-4 mb-7">
          {[
            { label: 'Online',   value: counts.online,   bg: 'bg-green-50',  border: 'border-green-200',  text: 'text-green-700',  Icon: CheckCircle  },
            { label: 'Warning',  value: counts.warning,  bg: 'bg-orange-50', border: 'border-orange-200', text: 'text-orange-700', Icon: AlertTriangle },
            { label: 'Critical', value: counts.critical, bg: 'bg-red-50',    border: 'border-red-200',    text: 'text-red-700',    Icon: XCircle      },
            { label: 'Offline',  value: counts.offline,  bg: 'bg-slate-50',  border: 'border-slate-200',  text: 'text-slate-600',  Icon: WifiOff      },
          ].map(({ label, value, bg, border, text, Icon }) => (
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

      {/* Empty state */}
      {servers.length === 0 && (
        <div className="card p-12 flex flex-col items-center gap-4 text-slate-400">
          <Server size={48} className="opacity-25" />
          <div className="text-center">
            <p className="font-semibold text-slate-600 mb-1">No servers yet</p>
            <p className="text-sm">Add your first server to start monitoring CPU, RAM, and storage usage.</p>
          </div>
          <button onClick={() => navigate('/servers/new')} className="btn-primary flex items-center gap-2">
            <PlusCircle size={14} /> Add First Server
          </button>
        </div>
      )}

      {/* Server grid */}
      {servers.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {servers.map(s => <ServerCard key={s.id} server={s} />)}
        </div>
      )}
    </div>
  )
}

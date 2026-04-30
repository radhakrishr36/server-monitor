import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft, ArrowRight, Save, Wifi, Loader2, CheckCircle2,
  Server, Cpu, HardDrive, Users, Lock, RefreshCw, Edit2,
  AlertTriangle, Monitor, MemoryStick,
} from 'lucide-react'
import { serversApi } from '../../api/client'

// ─── Shared styling ───────────────────────────────────────────────────────────
const INPUT = 'w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 bg-white'
const LABEL = 'block text-xs font-semibold text-slate-600 mb-1'

function Field({ label, children, hint }) {
  return (
    <div>
      <label className={LABEL}>{label}</label>
      {children}
      {hint && <p className="text-xs text-slate-400 mt-1">{hint}</p>}
    </div>
  )
}

// ─── Phase 1 — SSH connection form ───────────────────────────────────────────
function ConnectForm({ onDiscovered, onCancel }) {
  const [ip,       setIp]       = useState('')
  const [port,     setPort]     = useState('22')
  const [user,     setUser]     = useState('')
  const [pass,     setPass]     = useState('')
  const [loading,  setLoading]  = useState(false)
  const [error,    setError]    = useState('')

  const discover = async (e) => {
    e.preventDefault()
    if (!ip.trim() || !user.trim()) {
      setError('IP address and username are required.')
      return
    }
    setLoading(true)
    setError('')
    try {
      const info = await serversApi.discover({
        ip: ip.trim(),
        port: parseInt(port) || 22,
        username: user.trim(),
        password: pass,
      })
      onDiscovered(info)
    } catch (err) {
      setError(err.response?.data?.error || 'Discovery failed. Check the IP, credentials, and SSH access.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="max-w-lg mx-auto">
      {/* Header */}
      <div className="flex items-center gap-3 mb-8">
        <button onClick={onCancel}
          className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 transition-colors">
          <ArrowLeft size={18} />
        </button>
        <div>
          <h1 className="text-xl font-bold text-slate-800">Add New Server</h1>
          <p className="text-sm text-slate-500">Enter the machine IP — details are collected automatically via SSH</p>
        </div>
      </div>

      {/* Info banner */}
      <div className="mb-6 p-4 bg-blue-50 border border-blue-200 rounded-xl flex gap-3">
        <Wifi size={18} className="text-blue-500 flex-shrink-0 mt-0.5" />
        <div className="text-sm text-blue-700">
          <p className="font-semibold mb-0.5">Auto-discovery via SSH</p>
          <p>We'll SSH into the machine and automatically collect OS version, CPU, RAM, storage, GPU, and current users. Credentials are used only for this scan and are never stored.</p>
        </div>
      </div>

      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-xl flex gap-2 text-sm text-red-700">
          <AlertTriangle size={15} className="flex-shrink-0 mt-0.5" />
          {error}
        </div>
      )}

      <form onSubmit={discover} className="card p-6 space-y-4">
        <Field label="Machine IP Address *">
          <input className={INPUT} value={ip} onChange={e => setIp(e.target.value)}
            placeholder="e.g. 192.168.1.105" autoFocus disabled={loading} />
        </Field>

        <div className="grid grid-cols-3 gap-3">
          <div className="col-span-2">
            <Field label="SSH Username *">
              <input className={INPUT} value={user} onChange={e => setUser(e.target.value)}
                placeholder="ubuntu / administrator / root" disabled={loading} />
            </Field>
          </div>
          <Field label="SSH Port">
            <input type="number" className={INPUT} value={port} onChange={e => setPort(e.target.value)}
              placeholder="22" disabled={loading} />
          </Field>
        </div>

        <Field label="SSH Password" hint="Leave empty if using SSH key authentication">
          <input type="password" className={INPUT} value={pass} onChange={e => setPass(e.target.value)}
            placeholder="••••••••" disabled={loading} />
        </Field>

        <div className="pt-2 flex items-center justify-between gap-3">
          <p className="text-xs text-slate-400 flex items-center gap-1">
            <Lock size={11} /> Credentials are used only for this scan
          </p>
          <button type="submit" disabled={loading}
            className="btn-primary flex items-center gap-2 disabled:opacity-60 min-w-[160px] justify-center">
            {loading
              ? <><Loader2 size={14} className="animate-spin" /> Scanning machine…</>
              : <><Wifi size={14} /> Connect & Discover <ArrowRight size={14} /></>
            }
          </button>
        </div>
      </form>

      {/* SSH tips */}
      <div className="mt-6 card p-5">
        <p className="text-xs font-semibold text-slate-600 mb-3">SSH prerequisites</p>
        <div className="grid grid-cols-2 gap-3 text-xs text-slate-500">
          <div>
            <p className="font-semibold text-slate-600 mb-1">Linux</p>
            <code className="block bg-slate-50 px-2 py-1.5 rounded text-slate-700">sudo apt install openssh-server</code>
            <code className="block bg-slate-50 px-2 py-1.5 rounded text-slate-700 mt-1">sudo systemctl start ssh</code>
          </div>
          <div>
            <p className="font-semibold text-slate-600 mb-1">Windows</p>
            <p>Settings → Apps → Optional Features → Add → OpenSSH Server</p>
            <code className="block bg-slate-50 px-2 py-1.5 rounded text-slate-700 mt-1">Start-Service sshd</code>
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── Phase 2 — Review discovered details ─────────────────────────────────────
function ReviewForm({ discovered, onSaved, onBack }) {
  const [form, setForm] = useState({
    name:         discovered.machine_name || '',
    ip_address:   discovered.ip_address   || '',
    os_type:      discovered.os_type      || 'Linux',
    os_version:   discovered.os_version   || '',
    ram_gb:       discovered.ram_gb       ?? '',
    cpu_cores:    discovered.cpu_cores    ?? '',
    cpu_model:    discovered.cpu_model    || '',
    has_gpu:      discovered.has_gpu      || false,
    gpu_model:    discovered.gpu_model    || '',
    storage_gb:   discovered.storage_gb   ?? '',
    storage_type: discovered.storage_type || 'SSD',
    description:  '',
    team_emails:  '',
  })
  const [saving, setSaving] = useState(false)
  const [error,  setError]  = useState('')

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const save = async (e) => {
    e.preventDefault()
    if (!form.name.trim() || !form.ip_address.trim()) {
      setError('Server name and IP address are required.')
      return
    }
    setSaving(true)
    setError('')
    try {
      const payload = {
        ...form,
        ram_gb:     form.ram_gb     ? parseFloat(form.ram_gb)     : null,
        cpu_cores:  form.cpu_cores  ? parseInt(form.cpu_cores)    : null,
        storage_gb: form.storage_gb ? parseFloat(form.storage_gb) : null,
        team_emails: form.team_emails
          ? form.team_emails.split(',').map(e => e.trim()).filter(Boolean)
          : [],
      }
      const created = await serversApi.create(payload)
      onSaved(created.id)
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save server.')
      setSaving(false)
    }
  }

  // Stat pills from discovery
  const pills = [
    discovered.os_version && { label: discovered.os_version,                icon: Monitor   },
    discovered.cpu_model  && { label: discovered.cpu_model,                  icon: Cpu       },
    discovered.cpu_cores  && { label: `${discovered.cpu_cores} CPU cores`,   icon: Cpu       },
    discovered.ram_gb     && { label: `${discovered.ram_gb} GB RAM`,         icon: MemoryStick },
    discovered.storage_gb && { label: `${discovered.storage_gb} GB ${discovered.storage_type || ''}`.trim(), icon: HardDrive },
    discovered.has_gpu    && { label: discovered.gpu_model || 'GPU detected', icon: Server   },
  ].filter(Boolean)

  return (
    <div className="max-w-2xl mx-auto">
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <button onClick={onBack}
          className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 transition-colors">
          <ArrowLeft size={18} />
        </button>
        <div>
          <h1 className="text-xl font-bold text-slate-800">Review Discovered Details</h1>
          <p className="text-sm text-slate-500">{discovered.ip_address} — edit any field if needed, then save</p>
        </div>
      </div>

      {/* Discovery summary banner */}
      <div className="mb-5 p-4 bg-emerald-50 border border-emerald-200 rounded-xl">
        <div className="flex items-center gap-2 mb-3">
          <CheckCircle2 size={16} className="text-emerald-600" />
          <span className="text-sm font-semibold text-emerald-800">
            Successfully scanned {discovered.machine_name || discovered.ip_address}
          </span>
          <button onClick={onBack}
            className="ml-auto text-xs text-emerald-600 hover:underline flex items-center gap-1">
            <RefreshCw size={11} /> Re-scan
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {pills.map(({ label, icon: Icon }) => (
            <span key={label} className="flex items-center gap-1 text-xs bg-white border border-emerald-200 text-emerald-800 px-2.5 py-1 rounded-full">
              <Icon size={10} /> {label}
            </span>
          ))}
          {discovered.logged_in_users?.length > 0 && (
            <span className="flex items-center gap-1 text-xs bg-white border border-emerald-200 text-emerald-800 px-2.5 py-1 rounded-full">
              <Users size={10} /> {discovered.logged_in_users.join(', ')} online
            </span>
          )}
        </div>
      </div>

      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700 flex gap-2">
          <AlertTriangle size={15} className="flex-shrink-0 mt-0.5" /> {error}
        </div>
      )}

      <form onSubmit={save} className="space-y-5">
        {/* Identity */}
        <div className="card p-6 space-y-4">
          <h2 className="text-sm font-bold text-slate-700 flex items-center gap-2">
            <Edit2 size={14} /> Identity
          </h2>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Display Name *">
              <input className={INPUT} value={form.name} onChange={e => set('name', e.target.value)}
                placeholder="e.g. GPU-Server-01" />
            </Field>
            <Field label="IP Address *">
              <input className={INPUT} value={form.ip_address} onChange={e => set('ip_address', e.target.value)} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Field label="OS Type">
              <select className={INPUT} value={form.os_type} onChange={e => set('os_type', e.target.value)}>
                <option value="Linux">Linux</option>
                <option value="Windows">Windows</option>
                <option value="macOS">macOS</option>
              </select>
            </Field>
            <Field label="OS Version">
              <input className={INPUT} value={form.os_version} onChange={e => set('os_version', e.target.value)} />
            </Field>
          </div>
          <Field label="Description">
            <textarea className={INPUT} rows={2} value={form.description}
              onChange={e => set('description', e.target.value)}
              placeholder="Purpose, rack location, or any notes…" />
          </Field>
        </div>

        {/* Hardware (auto-filled, still editable) */}
        <div className="card p-6 space-y-4">
          <h2 className="text-sm font-bold text-slate-700 flex items-center gap-2">
            <Cpu size={14} /> Hardware
            <span className="ml-1 text-xs font-normal text-emerald-600 flex items-center gap-0.5">
              <CheckCircle2 size={10} /> Auto-filled
            </span>
          </h2>
          <div className="grid grid-cols-3 gap-4">
            <Field label="RAM (GB)">
              <input type="number" step="0.5" className={INPUT} value={form.ram_gb}
                onChange={e => set('ram_gb', e.target.value)} />
            </Field>
            <Field label="CPU Cores">
              <input type="number" className={INPUT} value={form.cpu_cores}
                onChange={e => set('cpu_cores', e.target.value)} />
            </Field>
            <Field label="Storage (GB)">
              <input type="number" className={INPUT} value={form.storage_gb}
                onChange={e => set('storage_gb', e.target.value)} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Field label="CPU Model">
              <input className={INPUT} value={form.cpu_model} onChange={e => set('cpu_model', e.target.value)} />
            </Field>
            <Field label="Storage Type">
              <select className={INPUT} value={form.storage_type} onChange={e => set('storage_type', e.target.value)}>
                <option value="SSD">SSD</option>
                <option value="NVMe">NVMe</option>
                <option value="HDD">HDD</option>
              </select>
            </Field>
          </div>
          <div className="flex items-center gap-2 pt-1">
            <input type="checkbox" id="has_gpu" checked={form.has_gpu}
              onChange={e => set('has_gpu', e.target.checked)} className="w-4 h-4 accent-blue-600" />
            <label htmlFor="has_gpu" className="text-sm font-medium text-slate-700">Has GPU</label>
          </div>
          {form.has_gpu && (
            <Field label="GPU Model">
              <input className={INPUT} value={form.gpu_model} onChange={e => set('gpu_model', e.target.value)} />
            </Field>
          )}
        </div>

        {/* Team */}
        <div className="card p-6 space-y-4">
          <h2 className="text-sm font-bold text-slate-700 flex items-center gap-2">
            <Users size={14} /> Team & Notifications
          </h2>
          <Field label="Team Email Addresses"
            hint="Comma-separated — used for alert notifications">
            <textarea className={INPUT} rows={2} value={form.team_emails}
              onChange={e => set('team_emails', e.target.value)}
              placeholder="alice@company.com, bob@company.com" />
          </Field>
        </div>

        {/* Actions */}
        <div className="flex items-center justify-end gap-3 pb-4">
          <button type="button" onClick={onBack} className="btn-secondary">
            ← Back
          </button>
          <button type="submit" disabled={saving}
            className="btn-primary flex items-center gap-2 disabled:opacity-60">
            <Save size={14} className={saving ? 'animate-spin' : ''} />
            {saving ? 'Saving…' : 'Save Server'}
          </button>
        </div>
      </form>
    </div>
  )
}

// ─── Edit mode — manual form (no SSH re-scan needed) ─────────────────────────
function EditForm({ serverId, onCancel }) {
  const navigate = useNavigate()
  const [form, setForm] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error,  setError]  = useState('')

  useEffect(() => {
    serversApi.get(serverId).then(s => setForm({
      name:         s.name         || '',
      ip_address:   s.ip_address   || '',
      os_type:      s.os_type      || 'Linux',
      os_version:   s.os_version   || '',
      ram_gb:       s.ram_gb       ?? '',
      cpu_cores:    s.cpu_cores    ?? '',
      cpu_model:    s.cpu_model    || '',
      has_gpu:      s.has_gpu      || false,
      gpu_model:    s.gpu_model    || '',
      storage_gb:   s.storage_gb   ?? '',
      storage_type: s.storage_type || 'SSD',
      description:  s.description  || '',
      team_emails:  (s.team_emails || []).join(', '),
    })).catch(() => setError('Failed to load server'))
  }, [serverId])

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const save = async (e) => {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      const payload = {
        ...form,
        ram_gb:     form.ram_gb     ? parseFloat(form.ram_gb)     : null,
        cpu_cores:  form.cpu_cores  ? parseInt(form.cpu_cores)    : null,
        storage_gb: form.storage_gb ? parseFloat(form.storage_gb) : null,
        team_emails: form.team_emails
          ? form.team_emails.split(',').map(e => e.trim()).filter(Boolean)
          : [],
      }
      await serversApi.update(serverId, payload)
      navigate(`/servers/${serverId}`)
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save.')
      setSaving(false)
    }
  }

  if (!form) return (
    <div className="flex items-center justify-center h-full text-slate-400">
      <Loader2 size={24} className="animate-spin" />
    </div>
  )

  return (
    <div className="max-w-2xl mx-auto p-8">
      <div className="flex items-center gap-3 mb-7">
        <button onClick={onCancel}
          className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 transition-colors">
          <ArrowLeft size={18} />
        </button>
        <div>
          <h1 className="text-xl font-bold text-slate-800">Edit Server</h1>
          <p className="text-sm text-slate-500">{form.ip_address}</p>
        </div>
      </div>
      {error && <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">{error}</div>}
      <form onSubmit={save} className="space-y-5">
        <div className="card p-6 space-y-4">
          <h2 className="text-sm font-bold text-slate-700 flex items-center gap-2"><Server size={14} /> Identity</h2>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Display Name *"><input className={INPUT} value={form.name} onChange={e => set('name', e.target.value)} /></Field>
            <Field label="IP Address *"><input className={INPUT} value={form.ip_address} onChange={e => set('ip_address', e.target.value)} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Field label="OS Type">
              <select className={INPUT} value={form.os_type} onChange={e => set('os_type', e.target.value)}>
                <option>Linux</option><option>Windows</option><option>macOS</option>
              </select>
            </Field>
            <Field label="OS Version"><input className={INPUT} value={form.os_version} onChange={e => set('os_version', e.target.value)} /></Field>
          </div>
          <Field label="Description"><textarea className={INPUT} rows={2} value={form.description} onChange={e => set('description', e.target.value)} /></Field>
        </div>
        <div className="card p-6 space-y-4">
          <h2 className="text-sm font-bold text-slate-700 flex items-center gap-2"><Cpu size={14} /> Hardware</h2>
          <div className="grid grid-cols-3 gap-4">
            <Field label="RAM (GB)"><input type="number" step="0.5" className={INPUT} value={form.ram_gb} onChange={e => set('ram_gb', e.target.value)} /></Field>
            <Field label="CPU Cores"><input type="number" className={INPUT} value={form.cpu_cores} onChange={e => set('cpu_cores', e.target.value)} /></Field>
            <Field label="Storage (GB)"><input type="number" className={INPUT} value={form.storage_gb} onChange={e => set('storage_gb', e.target.value)} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Field label="CPU Model"><input className={INPUT} value={form.cpu_model} onChange={e => set('cpu_model', e.target.value)} /></Field>
            <Field label="Storage Type">
              <select className={INPUT} value={form.storage_type} onChange={e => set('storage_type', e.target.value)}>
                <option value="SSD">SSD</option><option value="NVMe">NVMe</option><option value="HDD">HDD</option>
              </select>
            </Field>
          </div>
          <div className="flex items-center gap-2"><input type="checkbox" id="gpu_edit" checked={form.has_gpu} onChange={e => set('has_gpu', e.target.checked)} className="w-4 h-4 accent-blue-600" /><label htmlFor="gpu_edit" className="text-sm text-slate-700">Has GPU</label></div>
          {form.has_gpu && <Field label="GPU Model"><input className={INPUT} value={form.gpu_model} onChange={e => set('gpu_model', e.target.value)} /></Field>}
        </div>
        <div className="card p-6 space-y-4">
          <h2 className="text-sm font-bold text-slate-700 flex items-center gap-2"><Users size={14} /> Team</h2>
          <Field label="Team Emails (comma-separated)"><textarea className={INPUT} rows={2} value={form.team_emails} onChange={e => set('team_emails', e.target.value)} /></Field>
        </div>
        <div className="flex justify-end gap-3 pb-4">
          <button type="button" onClick={onCancel} className="btn-secondary">Cancel</button>
          <button type="submit" disabled={saving} className="btn-primary flex items-center gap-2 disabled:opacity-60">
            <Save size={14} /> {saving ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
      </form>
    </div>
  )
}

// ─── Root component ───────────────────────────────────────────────────────────
export default function ServerOnboard() {
  const { id } = useParams()
  const navigate = useNavigate()
  const isEdit = Boolean(id)

  const [phase, setPhase]           = useState('connect')   // 'connect' | 'review'
  const [discovered, setDiscovered] = useState(null)

  if (isEdit) {
    return (
      <div className="p-8 min-h-screen">
        <EditForm serverId={id} onCancel={() => navigate(`/servers/${id}`)} />
      </div>
    )
  }

  return (
    <div className="p-8 min-h-screen">
      {phase === 'connect' && (
        <ConnectForm
          onDiscovered={info => { setDiscovered(info); setPhase('review') }}
          onCancel={() => navigate('/servers')}
        />
      )}
      {phase === 'review' && discovered && (
        <ReviewForm
          discovered={discovered}
          onBack={() => setPhase('connect')}
          onSaved={newId => navigate(`/servers/${newId}`)}
        />
      )}
    </div>
  )
}

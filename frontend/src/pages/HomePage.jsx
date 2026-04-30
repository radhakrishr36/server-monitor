import { useNavigate } from 'react-router-dom'
import { GitBranch, Server, ArrowRight, FlaskConical } from 'lucide-react'
import { format } from 'date-fns'

const modules = [
  {
    id: 'repo',
    path: '/repo',
    icon: GitBranch,
    title: 'Repository Monitor',
    subtitle: 'Track your GitHub & Bitbucket projects',
    color: 'from-blue-600 to-blue-500',
    ring: 'ring-blue-400',
    bg: 'bg-blue-50',
    text: 'text-blue-700',
    features: [
      'Monitor push & PR activity across all repos',
      'Detect inactive developers automatically',
      'Flag stalled pull requests & large commits',
      'Per-project configurable rule thresholds',
    ],
  },
  {
    id: 'server',
    path: '/servers',
    icon: Server,
    title: 'Server Monitor',
    subtitle: 'Track Windows & Linux lab machines',
    color: 'from-emerald-600 to-emerald-500',
    ring: 'ring-emerald-400',
    bg: 'bg-emerald-50',
    text: 'text-emerald-700',
    features: [
      'Real-time CPU, RAM, Storage & GPU usage',
      'Alerts at 80% (warning) and 90% (critical)',
      'Email & Microsoft Teams notifications',
      'Track active users and last logout times',
    ],
  },
]

export default function HomePage() {
  const navigate = useNavigate()
  const today = format(new Date(), 'EEEE, dd MMMM yyyy')

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-8 bg-gradient-to-br from-slate-50 to-slate-100">
      {/* Header */}
      <div className="text-center mb-12">
        <div className="w-16 h-16 rounded-2xl bg-blue-600 flex items-center justify-center mx-auto mb-5 shadow-lg">
          <FlaskConical size={32} className="text-white" />
        </div>
        <h1 className="text-3xl font-black text-slate-800 mb-2">Mice Lab Monitor</h1>
        <p className="text-slate-500 text-sm">{today}</p>
        <p className="text-slate-400 text-sm mt-1">Select a module to get started</p>
      </div>

      {/* Module cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 w-full max-w-3xl">
        {modules.map(({ id, path, icon: Icon, title, subtitle, color, bg, text, features }) => (
          <button
            key={id}
            onClick={() => navigate(path)}
            className="group text-left card p-0 overflow-hidden hover:shadow-xl transition-all duration-200 hover:-translate-y-1 focus:outline-none focus:ring-2 focus:ring-blue-400 focus:ring-offset-2"
          >
            {/* Gradient header */}
            <div className={`bg-gradient-to-br ${color} p-6`}>
              <div className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-xl bg-white/20 flex items-center justify-center">
                  <Icon size={24} className="text-white" />
                </div>
                <ArrowRight size={20} className="text-white/60 group-hover:text-white group-hover:translate-x-1 transition-all" />
              </div>
              <h2 className="text-xl font-bold text-white mt-4 leading-tight">{title}</h2>
              <p className="text-white/75 text-sm mt-1">{subtitle}</p>
            </div>

            {/* Feature list */}
            <div className="p-5">
              <ul className="space-y-2">
                {features.map(f => (
                  <li key={f} className="flex items-start gap-2 text-sm text-slate-600">
                    <span className={`mt-1 w-1.5 h-1.5 rounded-full flex-shrink-0 ${text.replace('text-', 'bg-')}`} />
                    {f}
                  </li>
                ))}
              </ul>
              <div className={`mt-5 inline-flex items-center gap-1.5 text-sm font-semibold ${text} ${bg} px-3 py-1.5 rounded-lg`}>
                Open Module <ArrowRight size={14} />
              </div>
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}

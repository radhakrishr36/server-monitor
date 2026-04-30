const STATUS_MAP = [
  { key: 'in-progress',   label: 'In Progress',   color: 'bg-blue-400',   text: 'text-blue-700',   bg: 'bg-blue-50'   },
  { key: 'completed',     label: 'Completed',     color: 'bg-green-400',  text: 'text-green-700',  bg: 'bg-green-50'  },
  { key: 'de-scoped',     label: 'De-scoped',     color: 'bg-red-400',    text: 'text-red-700',    bg: 'bg-red-50'    },
  { key: 'on-hold',       label: 'On Hold',       color: 'bg-yellow-400', text: 'text-yellow-700', bg: 'bg-yellow-50' },
  { key: 'yet-to-start',  label: 'Yet to Start',  color: 'bg-slate-300',  text: 'text-slate-500',  bg: 'bg-white'     },
]

export { STATUS_MAP }

export default function StatusLegend() {
  return (
    <div className="flex flex-wrap gap-3 mb-6 p-4 card">
      <p className="w-full text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">Status Legend</p>
      {STATUS_MAP.map(s => (
        <div key={s.key} className={`flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-medium ${s.bg} ${s.text} border-current border-opacity-40`}>
          <span className={`w-2.5 h-2.5 rounded-full ${s.color}`} />
          {s.label}
        </div>
      ))}
    </div>
  )
}

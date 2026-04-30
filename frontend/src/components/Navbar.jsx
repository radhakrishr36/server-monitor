import { NavLink, useLocation } from 'react-router-dom'
import {
  LayoutDashboard, FolderKanban, BookOpen, BarChart3,
  FlaskConical, Server, Home, PlusCircle,
} from 'lucide-react'

const repoLinks = [
  { to: '/repo',     icon: LayoutDashboard, label: 'Dashboard'  },
  { to: '/projects', icon: FolderKanban,    label: 'Projects'   },
  { to: '/rules',    icon: BookOpen,        label: 'Rules'      },
  { to: '/reports',  icon: BarChart3,       label: 'Reports'    },
]

const serverLinks = [
  { to: '/servers',     icon: Server,      label: 'All Servers' },
  { to: '/servers/new', icon: PlusCircle,  label: 'Add Server'  },
]

function NavSection({ title, links }) {
  return (
    <div className="mb-4">
      <p className="px-3 mb-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
        {title}
      </p>
      {links.map(({ to, icon: Icon, label }) => (
        <NavLink
          key={to}
          to={to}
          end={to === '/repo'}
          className={({ isActive }) =>
            `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
              isActive
                ? 'bg-blue-600 text-white'
                : 'text-slate-400 hover:text-white hover:bg-slate-700'
            }`
          }
        >
          <Icon size={17} />
          {label}
        </NavLink>
      ))}
    </div>
  )
}

export default function Navbar() {
  const { pathname } = useLocation()
  const onHome     = pathname === '/'
  const onServers  = pathname.startsWith('/servers')
  const onRepo     = !onHome && !onServers

  return (
    <aside className="w-60 flex-shrink-0 bg-navy-900 flex flex-col h-screen">
      {/* Logo */}
      <div className="flex items-center gap-3 px-6 py-5 border-b border-slate-700">
        <div className="w-9 h-9 rounded-lg bg-blue-500 flex items-center justify-center">
          <FlaskConical size={20} className="text-white" />
        </div>
        <div>
          <p className="text-white font-bold text-sm leading-none">Mice Lab</p>
          <p className="text-slate-400 text-xs mt-0.5">Monitor</p>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 px-3 py-4 overflow-y-auto space-y-1">
        {/* Home always visible */}
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors mb-3 ${
              isActive
                ? 'bg-blue-600 text-white'
                : 'text-slate-400 hover:text-white hover:bg-slate-700'
            }`
          }
        >
          <Home size={17} />
          Home
        </NavLink>

        <NavSection title="Repo Monitor"   links={repoLinks}   />
        <NavSection title="Server Monitor" links={serverLinks} />
      </nav>

      <div className="px-6 py-4 border-t border-slate-700">
        <p className="text-xs text-slate-500">v2.0.0 · Mice Lab</p>
      </div>
    </aside>
  )
}

import { Routes, Route, Navigate } from 'react-router-dom'
import Navbar from './components/Navbar'
import HomePage from './pages/HomePage'
import LandingPage from './pages/LandingPage'
import ProjectConfig from './pages/ProjectConfig'
import Rules from './pages/Rules'
import ProjectReports from './pages/ProjectReports'
import ServerList from './pages/servers/ServerList'
import ServerOnboard from './pages/servers/ServerOnboard'
import ServerDetail from './pages/servers/ServerDetail'

export default function App() {
  return (
    <div className="flex h-screen overflow-hidden bg-slate-50">
      <Navbar />
      <main className="flex-1 overflow-y-auto">
        <Routes>
          {/* Home — module selector */}
          <Route path="/"                    element={<HomePage />} />

          {/* Repo Monitor */}
          <Route path="/repo"                element={<LandingPage />} />
          <Route path="/projects"            element={<ProjectConfig />} />
          <Route path="/rules"               element={<Rules />} />
          <Route path="/reports"             element={<ProjectReports />} />

          {/* Server Monitor */}
          <Route path="/servers"             element={<ServerList />} />
          <Route path="/servers/new"         element={<ServerOnboard />} />
          <Route path="/servers/:id/edit"    element={<ServerOnboard />} />
          <Route path="/servers/:id"         element={<ServerDetail />} />

          <Route path="*"                    element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  )
}

import { useState } from 'react'
import { Outlet, NavLink, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import NotificationBell from './NotificationBell'
import api from '../api/axios'
import {
  LayoutGrid,
  ClipboardCheck,
  SearchCheck,
  Zap,
  Pin,
  Users,
  Building2,
  FileSpreadsheet,
  UserCircle2,
  LogOut,
  Search,
  Sun,
  Moon,
  Shield,
} from 'lucide-react'

export default function Layout() {
  const { user, logout } = useAuth()
  const { theme, setTheme } = useTheme()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [globalQuery, setGlobalQuery] = useState('')

  const isEmployee = user?.role === 'employee'
  const isLight = theme === 'light'

  // Live sidebar counts (reuses existing dashboard stats cache)
  const { data: stats } = useQuery({
    queryKey: ['dashboard-stats'],
    queryFn: () => api.get('/dashboard/stats').then((r) => r.data.data),
    staleTime: 30000,
  })

  const handleLogout = () => {
    qc.clear()
    logout()
    navigate('/login')
  }

  const handleSearchSubmit = (e) => {
    e.preventDefault()
    const q = globalQuery.trim().toLowerCase()
    if (!q) return
    if (q.includes('capa')) navigate(isEmployee ? '/my-capas' : '/capas')
    else if (q.includes('user') && user?.role === 'admin') navigate('/admin/users')
    else if (q.includes('dept') && user?.role === 'admin') navigate('/admin/departments')
    else if (q.includes('audit') && !isEmployee) navigate('/audits')
    else navigate('/findings')
    setGlobalQuery('')
  }

  const initials =
    user?.name
      ?.split(' ')
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2) || '??'

  const navLinkClass = ({ isActive }) => `ref-nav-item${isActive ? ' active' : ''}`

  const openFindingsCount = Number(stats?.open_findings || 0)
  const overdueCapasCount = Number(isEmployee ? stats?.my_overdue_capas || 0 : stats?.overdue_capas || 0)
  const openCapasCount = Number(isEmployee ? stats?.my_open_capas || 0 : stats?.open_capas || 0)

  return (
    <div className="app-layout">
      <aside className="ref-sidebar">
        {/* Top brand mark + compact identity */}
        <div className="ref-sidebar-top">
          <div className="ref-brand-row">
            <span className="ref-brand-circle" aria-hidden="true">
              <Shield size={18} strokeWidth={1.9} />
            </span>
            <div className="ref-brand-text">
              <span className="ref-brand-title">AuditPulse</span>
              <span className="ref-brand-meta">
                <span className="ref-status-dot" />
                <span style={{ textTransform: 'capitalize' }}>{user?.role}</span>
              </span>
            </div>
          </div>
        </div>

        <div className="ref-divider" />

        {/* Navigation list — clean floating white pill active state */}
        <nav className="ref-nav" aria-label="Primary navigation">
          <NavLink to="/dashboard" className={navLinkClass}>
            <LayoutGrid className="ref-nav-icon" size={18} strokeWidth={1.8} />
            <span className="ref-nav-label">Dashboard</span>
          </NavLink>

          {['auditor', 'manager', 'admin'].includes(user?.role) && (
            <NavLink to="/audits" className={navLinkClass}>
              <ClipboardCheck className="ref-nav-icon" size={18} strokeWidth={1.8} />
              <span className="ref-nav-label">Audits</span>
              {Number(stats?.total_audits || 0) > 0 && (
                <span className="ref-nav-count tabular-nums">{stats.total_audits}</span>
              )}
            </NavLink>
          )}

          <NavLink to="/findings" className={navLinkClass}>
            <SearchCheck className="ref-nav-icon" size={18} strokeWidth={1.8} />
            <span className="ref-nav-label">Findings</span>
            {!isEmployee && openFindingsCount > 0 && (
              <span className="ref-nav-count tabular-nums">{openFindingsCount}</span>
            )}
          </NavLink>

          {['manager', 'admin', 'auditor'].includes(user?.role) && (
            <NavLink to="/capas" className={navLinkClass}>
              <Zap className="ref-nav-icon" size={18} strokeWidth={1.8} />
              <span className="ref-nav-label">CAPAs</span>
              {overdueCapasCount > 0 ? (
                <span className="ref-nav-alert tabular-nums" title="Overdue CAPAs">{overdueCapasCount}</span>
              ) : openCapasCount > 0 ? (
                <span className="ref-nav-count tabular-nums">{openCapasCount}</span>
              ) : null}
            </NavLink>
          )}

          {isEmployee && (
            <NavLink to="/my-capas" className={navLinkClass}>
              <Pin className="ref-nav-icon" size={18} strokeWidth={1.8} />
              <span className="ref-nav-label">My CAPAs</span>
              {overdueCapasCount > 0 ? (
                <span className="ref-nav-alert tabular-nums" title="Overdue CAPAs">{overdueCapasCount}</span>
              ) : openCapasCount > 0 ? (
                <span className="ref-nav-count tabular-nums">{openCapasCount}</span>
              ) : null}
            </NavLink>
          )}

          {user?.role === 'admin' && (
            <>
              <div className="ref-divider" style={{ margin: '10px 8px' }} />
              <NavLink to="/admin/users" className={navLinkClass}>
                <Users className="ref-nav-icon" size={18} strokeWidth={1.8} />
                <span className="ref-nav-label">Users</span>
              </NavLink>
              <NavLink to="/admin/departments" className={navLinkClass}>
                <Building2 className="ref-nav-icon" size={18} strokeWidth={1.8} />
                <span className="ref-nav-label">Departments</span>
              </NavLink>
              <NavLink to="/admin/templates" className={navLinkClass}>
                <FileSpreadsheet className="ref-nav-icon" size={18} strokeWidth={1.8} />
                <span className="ref-nav-label">Templates</span>
              </NavLink>
            </>
          )}

          <NavLink to="/profile" className={navLinkClass}>
            <UserCircle2 className="ref-nav-icon" size={18} strokeWidth={1.8} />
            <span className="ref-nav-label">Profile</span>
          </NavLink>
        </nav>

        {/* Bottom controls: vertical light/dark pill (from reference image 2) + user/logout */}
        <div className="ref-sidebar-bottom">
          <div className="ref-theme-pill" role="group" aria-label="Theme switch">
            <button
              type="button"
              className={`ref-theme-opt${!isLight ? ' active' : ''}`}
              onClick={() => setTheme('dark')}
              aria-label="Dark mode"
              title="Dark mode"
            >
              <Moon size={16} strokeWidth={1.8} />
            </button>
            <button
              type="button"
              className={`ref-theme-opt${isLight ? ' active' : ''}`}
              onClick={() => setTheme('light')}
              aria-label="Light mode"
              title="Light mode"
            >
              <Sun size={16} strokeWidth={1.8} />
            </button>
          </div>

          <div className="ref-user-controls">
            <button
              type="button"
              className="ref-user-chip"
              onClick={() => navigate('/profile')}
              title={`${user?.name} (${user?.role})`}
            >
              <span className="ref-user-avatar">{initials}</span>
              <span className="ref-user-name">{user?.name}</span>
            </button>
            <button
              type="button"
              className="ref-logout-btn"
              onClick={handleLogout}
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut size={16} strokeWidth={1.8} />
            </button>
          </div>
        </div>
      </aside>

      <div className="main-content">
        <header className="topbar">
          <form className="topbar-search" onSubmit={handleSearchSubmit}>
            <Search size={15} className="topbar-search-icon" />
            <input
              type="text"
              className="topbar-search-input"
              placeholder="Search audits, findings, CAPAs..."
              value={globalQuery}
              onChange={(e) => setGlobalQuery(e.target.value)}
            />
          </form>

          <div className="topbar-actions">
            <NotificationBell />
          </div>
        </header>

        <main className="page-content fade-in">
          <Outlet />
        </main>
      </div>
    </div>
  )
}

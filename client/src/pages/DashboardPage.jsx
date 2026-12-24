import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { formatDistanceToNow } from 'date-fns'
import {
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts'
import { ArrowRight, Plus, AlertTriangle } from 'lucide-react'
import api from '../api/axios'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'

const SEV_ORDER = ['critical', 'major', 'minor', 'observation']
const SEV_LABELS = {
  critical: 'Critical',
  major: 'Major',
  minor: 'Minor',
  observation: 'Observations',
}
const SEV_COLORS = {
  critical: '#b91c1c',
  major: '#c2410c',
  minor: '#a16207',
  observation: '#1d4ed8',
}

const CustomTooltip = ({ active, payload, label, isLight }) => {
  if (!active || !payload?.length) return null
  return (
    <div
      style={{
        background: isLight ? '#ffffff' : '#1c2128',
        border: isLight ? '1px solid #d0d7de' : '1px solid #30363d',
        borderRadius: 6,
        padding: '8px 12px',
        fontSize: 12,
        boxShadow: isLight ? '0 4px 12px rgba(15,23,42,0.08)' : '0 4px 12px rgba(0,0,0,0.45)',
      }}
    >
      {label && <p style={{ color: isLight ? '#475569' : '#94a3b8', marginBottom: 4, fontWeight: 600 }}>{label}</p>}
      {payload.map((p, i) => (
        <p key={i} style={{ color: p.color || (isLight ? '#0f172a' : '#f1f5f9'), fontWeight: 600 }}>
          {p.name}: <span className="tabular-nums">{p.value}</span>
        </p>
      ))}
    </div>
  )
}

export default function DashboardPage() {
  const { user } = useAuth()
  const { theme } = useTheme()
  const isLight = theme === 'light'
  const navigate = useNavigate()
  const [period, setPeriod] = useState('30d')

  const isEmployee = user?.role === 'employee'
  const gridStroke = isLight ? '#e5e7eb' : '#2a313a'
  const tickFill = isLight ? '#52606d' : '#8b95a3'

  const { data: stats } = useQuery({
    queryKey: ['dashboard-stats'],
    queryFn: () => api.get('/dashboard/stats').then((r) => r.data.data),
  })
  const { data: auditsTime } = useQuery({
    queryKey: ['audits-time'],
    queryFn: () => api.get('/dashboard/charts/audits-over-time').then((r) => r.data.data),
    enabled: !isEmployee,
  })
  const { data: severity } = useQuery({
    queryKey: ['severity-breakdown'],
    queryFn: () => api.get('/dashboard/charts/severity-breakdown').then((r) => r.data.data),
    enabled: !isEmployee,
  })
  const { data: overdueData } = useQuery({
    queryKey: ['overdue-capas'],
    queryFn: () => api.get('/dashboard/overdue-capas').then((r) => r.data.data),
    enabled: !isEmployee,
  })
  const { data: recentFindings } = useQuery({
    queryKey: ['dashboard-recent-findings'],
    queryFn: () => api.get('/findings').then((r) => r.data.data),
    enabled: !isEmployee,
  })
  const { data: recentCapas } = useQuery({
    queryKey: ['dashboard-recent-capas'],
    queryFn: () => api.get('/capas').then((r) => r.data.data),
    enabled: !isEmployee,
  })
  const { data: myCapas } = useQuery({
    queryKey: ['my-capas-dashboard'],
    queryFn: () => api.get('/capas/my').then((r) => r.data.data),
    enabled: isEmployee,
  })

  const sevMap = {}
  ;(severity || []).forEach((s) => {
    sevMap[s.severity] = Number(s.count || 0)
  })
  const donutData = SEV_ORDER.map((sev) => ({
    severity: sev,
    label: SEV_LABELS[sev],
    count: sevMap[sev] || 0,
    color: SEV_COLORS[sev],
  }))
  const totalSeverity = donutData.reduce((acc, d) => acc + d.count, 0)
  const pieDisplayData =
    totalSeverity > 0
      ? donutData.filter((d) => d.count > 0)
      : [{ severity: 'empty', label: 'No Findings', count: 1, color: isLight ? '#e2e8f0' : '#2a313a' }]

  const activityItems = [
    ...(recentFindings || []).slice(0, 4).map((f) => ({
      id: `f-${f.id}`,
      tag: f.confirmed_by ? 'Confirmed' : 'Finding',
      subtitle: f.title,
      time: f.created_at,
      to: `/findings/${f.id}`,
    })),
    ...(recentCapas || []).slice(0, 4).map((c) => ({
      id: `c-${c.id}`,
      tag: c.status === 'closed' ? 'Closed' : 'CAPA',
      subtitle: c.title,
      time: c.created_at,
      to: `/capas/${c.id}`,
    })),
  ]
    .sort((a, b) => new Date(b.time) - new Date(a.time))
    .slice(0, 6)

  const chartSeries = (auditsTime || []).length > 0 ? auditsTime : [{ month: 'Current', count: Number(stats?.total_audits || 0) }]

  const roleMetrics = isEmployee
    ? [
        { label: 'Open CAPAs', value: stats?.my_open_capas ?? 0, onClick: () => navigate('/my-capas') },
        { label: 'Overdue', value: stats?.my_overdue_capas ?? 0, tone: Number(stats?.my_overdue_capas) > 0 ? 'danger' : '', onClick: () => navigate('/my-capas') },
        { label: 'Pending review', value: stats?.my_pending_capas ?? 0, onClick: () => navigate('/my-capas') },
        { label: 'Completed', value: stats?.my_closed_capas ?? 0, onClick: () => navigate('/my-capas') },
      ]
    : [
        { label: 'Total audits', value: stats?.total_audits ?? 0, onClick: () => navigate('/audits') },
        { label: 'Open findings', value: stats?.open_findings ?? 0, note: `${stats?.critical_findings ?? 0} critical`, tone: Number(stats?.critical_findings) > 0 ? 'danger' : '', onClick: () => navigate('/findings') },
        { label: 'Overdue CAPAs', value: stats?.overdue_capas ?? 0, tone: Number(stats?.overdue_capas) > 0 ? 'danger' : '', onClick: () => navigate('/capas') },
        { label: 'Open CAPAs', value: stats?.open_capas ?? 0, note: `${stats?.closed_this_month ?? 0} closed this mo`, onClick: () => navigate('/capas') },
      ]

  const quickActions = [
    ...(['auditor', 'admin'].includes(user?.role) ? [{ label: 'Create new audit', desc: 'Schedule inspection and upload documents', to: '/audits/new' }] : []),
    ...(['manager', 'admin'].includes(user?.role) ? [{ label: 'Assign CAPA', desc: 'Create corrective action from confirmed finding', to: '/capas/new' }] : []),
    { label: 'Review findings', desc: 'Filter non-conformances by severity and status', to: '/findings' },
    ...(user?.role === 'admin' ? [{ label: 'Manage users', desc: 'Add accounts, change roles, deactivate staff', to: '/admin/users' }] : []),
    ...(user?.role === 'admin' ? [{ label: 'Manage departments', desc: 'Assign managers and review headcounts', to: '/admin/departments' }] : []),
    { label: 'Account settings', desc: 'Review profile and rotate password', to: '/profile' },
  ].slice(0, 4)

  return (
    <div className="fade-in">
      <div className="page-header" style={{ alignItems: 'flex-end', marginBottom: 18 }}>
        <div>
          <h1 className="page-header-title">
            {isEmployee ? 'My compliance queue' : 'Operations overview'}
          </h1>
          <p className="page-header-sub">
            Signed in as {user?.name} ({user?.role})
          </p>
        </div>

        <div className="flex gap-2 items-center">
          {!isEmployee && (
            <select
              className="filter-select"
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              aria-label="Chart timeframe"
            >
              <option value="30d">Last 30 days</option>
              <option value="12m">Last 12 months</option>
            </select>
          )}
          {['auditor', 'admin'].includes(user?.role) && (
            <button className="btn btn-primary" onClick={() => navigate('/audits/new')}>
              <Plus size={15} /> New Audit
            </button>
          )}
          {user?.role === 'manager' && (
            <button className="btn btn-primary" onClick={() => navigate('/capas/new')}>
              <Plus size={15} /> New CAPA
            </button>
          )}
        </div>
      </div>

      {/* Hairline-divided summary strip — no boxed KPI tiles */}
      <section className="metric-strip" aria-label="Summary metrics">
        {roleMetrics.map((m) => (
          <button
            key={m.label}
            type="button"
            className="metric-cell"
            onClick={m.onClick}
          >
            <span className="metric-label">{m.label}</span>
            <span className={`metric-value tabular-nums${m.tone === 'danger' ? ' is-danger' : ''}`}>
              {m.value}
            </span>
            {m.note && <span className="metric-note">{m.note}</span>}
          </button>
        ))}
      </section>

      {!isEmployee && (
        <>
          <div className="dash-charts-grid">
            <div className="card">
              <div className="card-header">
                <h2 className="card-title">Audit volume</h2>
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {period === '30d' ? 'Current period' : 'Trailing 12 months'}
                </span>
              </div>
              <ResponsiveContainer width="100%" height={220}>
                <AreaChart data={chartSeries} margin={{ top: 10, right: 12, left: -18, bottom: 0 }}>
                  <defs>
                    <linearGradient id="auditAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={isLight ? '#1d4ed8' : '#3b82f6'} stopOpacity={0.14} />
                      <stop offset="100%" stopColor={isLight ? '#1d4ed8' : '#3b82f6'} stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis dataKey="month" tick={{ fill: tickFill, fontSize: 11.5 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: tickFill, fontSize: 11.5 }} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip content={<CustomTooltip isLight={isLight} />} />
                  <Area
                    type="monotone"
                    dataKey="count"
                    name="Audits"
                    stroke={isLight ? '#1d4ed8' : '#60a5fa'}
                    strokeWidth={2}
                    fill="url(#auditAreaGrad)"
                    dot={{ r: 3.5, fill: isLight ? '#ffffff' : '#161b22', stroke: isLight ? '#1d4ed8' : '#60a5fa', strokeWidth: 2 }}
                    activeDot={{ r: 5, fill: isLight ? '#1d4ed8' : '#60a5fa', stroke: isLight ? '#ffffff' : '#161b22', strokeWidth: 2 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            <div className="card">
              <div className="card-header">
                <h2 className="card-title">Findings by severity</h2>
              </div>
              <div className="donut-layout">
                <div className="donut-wrap">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={pieDisplayData}
                        dataKey="count"
                        nameKey="label"
                        cx="50%"
                        cy="50%"
                        innerRadius={56}
                        outerRadius={80}
                        paddingAngle={totalSeverity > 0 ? 2 : 0}
                        stroke="none"
                      >
                        {pieDisplayData.map((entry, idx) => (
                          <Cell key={idx} fill={entry.color} />
                        ))}
                      </Pie>
                      {totalSeverity > 0 && <Tooltip content={<CustomTooltip isLight={isLight} />} />}
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="donut-center">
                    <span className="donut-center-val tabular-nums">{totalSeverity}</span>
                    <span className="donut-center-lbl">Total</span>
                  </div>
                </div>

                <div className="severity-legend-list">
                  {donutData.map((d) => (
                    <div key={d.severity} className="severity-legend-row">
                      <span className="flex items-center gap-2" style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>
                        <span style={{ width: 9, height: 9, borderRadius: 2, background: d.color, display: 'inline-block' }} />
                        {d.label}
                      </span>
                      <strong className="tabular-nums" style={{ color: 'var(--text-primary)' }}>{d.count}</strong>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="dash-bottom-grid">
            <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
              <div className="card-header" style={{ padding: '16px 20px', marginBottom: 0, borderBottom: '1px solid var(--border)' }}>
                <h2 className="card-title">Recent activity</h2>
                <button className="btn btn-ghost btn-sm" onClick={() => navigate('/findings')}>
                  View findings <ArrowRight size={13} />
                </button>
              </div>
              {activityItems.length === 0 ? (
                <p style={{ padding: 20, color: 'var(--text-muted)', fontSize: 13 }}>No recent activity recorded.</p>
              ) : (
                <div className="ledger-list">
                  {activityItems.map((item) => (
                    <button key={item.id} type="button" className="ledger-row" onClick={() => navigate(item.to)}>
                      <span className="ledger-tag">{item.tag}</span>
                      <span className="ledger-title truncate">{item.subtitle}</span>
                      <span className="ledger-time tabular-nums">
                        {item.time ? formatDistanceToNow(new Date(item.time), { addSuffix: true }) : ''}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
              <div className="card-header" style={{ padding: '16px 20px', marginBottom: 0, borderBottom: '1px solid var(--border)' }}>
                <h2 className="card-title">Shortcuts</h2>
              </div>
              <div className="ledger-list">
                {quickActions.map((act) => (
                  <button key={act.to} type="button" className="ledger-row ledger-row-stacked" onClick={() => navigate(act.to)}>
                    <div style={{ minWidth: 0 }}>
                      <div className="ledger-title">{act.label}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>{act.desc}</div>
                    </div>
                    <ArrowRight size={14} color="var(--text-muted)" />
                  </button>
                ))}
              </div>
            </div>
          </div>

          {overdueData?.length > 0 && (
            <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
              <div className="card-header" style={{ padding: '16px 20px', marginBottom: 0, borderBottom: '1px solid var(--border)' }}>
                <h2 className="card-title" style={{ color: 'var(--danger)' }}>
                  <AlertTriangle size={16} /> Overdue CAPAs ({overdueData.length})
                </h2>
                <button className="btn btn-outline btn-sm" onClick={() => navigate('/capas')}>
                  View all
                </button>
              </div>
              <div className="table-container" style={{ border: 'none', borderRadius: 0 }}>
                <table>
                  <thead>
                    <tr>
                      <th>CAPA Title</th>
                      <th>Owner</th>
                      <th>Department</th>
                      <th>Due Date</th>
                      <th>Overdue</th>
                      <th>Severity</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overdueData.slice(0, 5).map((c) => (
                      <tr key={c.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/capas/${c.id}`)}>
                        <td style={{ fontWeight: 600 }}>{c.title}</td>
                        <td style={{ color: 'var(--text-secondary)' }}>{c.employee_name}</td>
                        <td style={{ color: 'var(--text-muted)' }}>{c.department_name}</td>
                        <td className="tabular-nums" style={{ color: 'var(--danger)' }}>
                          {new Date(c.due_date).toLocaleDateString()}
                        </td>
                        <td>
                          <span className="badge badge-critical tabular-nums">{c.days_overdue}d</span>
                        </td>
                        <td>
                          <span className={`badge badge-${c.severity}`}>{c.severity}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {isEmployee && (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="card-header" style={{ padding: '16px 20px', marginBottom: 0, borderBottom: '1px solid var(--border)' }}>
            <h2 className="card-title">Assigned corrective actions</h2>
            <button className="btn btn-outline btn-sm" onClick={() => navigate('/my-capas')}>
              Open queue <ArrowRight size={13} />
            </button>
          </div>
          {!myCapas?.length ? (
            <p style={{ padding: 20, color: 'var(--text-muted)', fontSize: 13 }}>No corrective actions assigned right now.</p>
          ) : (
            <div className="table-container" style={{ border: 'none', borderRadius: 0 }}>
              <table>
                <thead>
                  <tr>
                    <th>Title</th>
                    <th>Severity</th>
                    <th>Status</th>
                    <th>Due Date</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {myCapas.slice(0, 5).map((c) => (
                    <tr key={c.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/capas/${c.id}`)}>
                      <td style={{ fontWeight: 600 }}>{c.title}</td>
                      <td><span className={`badge badge-${c.severity}`}>{c.severity}</span></td>
                      <td><span className={`badge badge-${c.status}`}>{c.status.replace(/_/g, ' ')}</span></td>
                      <td className="tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                        {new Date(c.due_date).toLocaleDateString()}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <button className="btn btn-outline btn-sm" onClick={(e) => { e.stopPropagation(); navigate(`/capas/${c.id}`) }}>
                          Open
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

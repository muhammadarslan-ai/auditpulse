import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, ArrowRight, CheckCircle2, Clock } from 'lucide-react'
import api from '../api/axios'

export default function MyCapasPage() {
  const navigate = useNavigate()

  const { data, isLoading } = useQuery({
    queryKey: ['my-capas'],
    queryFn: () => api.get('/capas/my').then((r) => r.data.data),
  })

  const statusOrder = { open: 0, resubmit_required: 1, pending_review: 2, closed: 3 }
  const sorted = [...(data || [])].sort((a, b) => (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9))
  const overdue = sorted.filter((c) => new Date(c.due_date) < new Date() && c.status !== 'closed')

  return (
    <div className="fade-in">
      <div className="page-header">
        <div>
          <h1 className="page-header-title">My assigned CAPAs</h1>
          <p className="page-header-sub">
            {sorted.length} corrective action{sorted.length !== 1 ? 's' : ''} assigned to you
          </p>
        </div>
      </div>

      {overdue.length > 0 && (
        <div className="alert alert-danger" style={{ marginBottom: 16 }}>
          <AlertTriangle size={16} style={{ flexShrink: 0 }} />
          <span>
            {overdue.length} overdue CAPA{overdue.length > 1 ? 's' : ''}. Upload evidence and submit for review.
          </span>
        </div>
      )}

      {isLoading ? (
        <div style={{ display: 'grid', gap: 10 }}>
          {[1, 2, 3].map((i) => <div key={i} className="skeleton" style={{ height: 68 }} />)}
        </div>
      ) : sorted.length === 0 ? (
        <div className="card empty-state">
          <div className="empty-state-title">No CAPAs assigned</div>
          <div className="empty-state-desc">You will be notified when a corrective action is assigned to you.</div>
        </div>
      ) : (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="ledger-list">
            {sorted.map((c) => {
              const isOd = new Date(c.due_date) < new Date() && c.status !== 'closed'
              const daysLeft = Math.ceil((new Date(c.due_date) - new Date()) / 86400000)
              return (
                <div
                  key={c.id}
                  style={{
                    padding: '18px 20px',
                    borderBottom: '1px solid var(--border)',
                    cursor: 'pointer',
                    transition: 'background var(--transition)',
                  }}
                  onClick={() => navigate(`/capas/${c.id}`)}
                  onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--bg-card-hover)' }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent' }}
                >
                  <div className="flex justify-between items-center flex-wrap gap-2" style={{ marginBottom: 8 }}>
                    <div className="flex gap-2 items-center">
                      <span className={`badge badge-${c.severity}`}>{c.severity}</span>
                      <span className={`badge badge-${c.status}`}>{c.status.replace(/_/g, ' ')}</span>
                      {isOd && <span className="badge badge-critical">overdue</span>}
                    </div>
                    <span
                      className="tabular-nums flex items-center gap-2"
                      style={{
                        fontSize: 12,
                        color: isOd ? 'var(--danger)' : daysLeft <= 3 ? 'var(--warning)' : 'var(--text-muted)',
                        fontWeight: 600,
                      }}
                    >
                      {c.status === 'closed' ? (
                        <><CheckCircle2 size={14} color="var(--success)" /> Completed</>
                      ) : isOd ? (
                        <><Clock size={14} /> {Math.abs(daysLeft)}d overdue</>
                      ) : (
                        <><Clock size={14} /> {daysLeft}d remaining</>
                      )}
                    </span>
                  </div>

                  <h3 style={{ fontSize: 15.5, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6 }}>{c.title}</h3>
                  <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: 12, maxWidth: '75ch' }}>
                    {c.required_action}
                  </p>

                  <div className="flex justify-between items-center flex-wrap gap-2">
                    <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                      Due{' '}
                      <strong className="tabular-nums" style={{ color: isOd ? 'var(--danger)' : 'var(--text-primary)' }}>
                        {new Date(c.due_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                      </strong>
                    </span>

                    {['open', 'resubmit_required'].includes(c.status) && (
                      <button
                        className="btn btn-primary btn-sm"
                        onClick={(e) => {
                          e.stopPropagation()
                          navigate(`/capas/${c.id}`)
                        }}
                      >
                        Upload evidence <ArrowRight size={13} />
                      </button>
                    )}
                    {c.status === 'pending_review' && (
                      <span style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 500 }}>Awaiting manager review</span>
                    )}
                    {c.status === 'closed' && (
                      <span style={{ fontSize: 12, color: 'var(--success)', fontWeight: 600 }}>Approved</span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

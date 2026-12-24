import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { Plus, X } from 'lucide-react'
import api from '../../api/axios'

export default function DepartmentPage() {
  const qc = useQueryClient()
  const [modal, setModal] = useState(null)
  const [form, setForm] = useState({ name: '', description: '', manager_id: '' })

  const { data: depts, isLoading } = useQuery({
    queryKey: ['departments'],
    queryFn: () => api.get('/departments').then(r => r.data.data),
  })
  const { data: managers } = useQuery({
    queryKey: ['managers'],
    queryFn: () => api.get('/users', { params: { role: 'manager' } }).then(r => r.data.data),
  })

  const create = useMutation({
    mutationFn: (d) => api.post('/departments', d),
    onSuccess: () => {
      toast.success('Department created')
      setModal(null)
      setForm({ name: '', description: '', manager_id: '' })
      qc.invalidateQueries(['departments'])
    },
    onError: (e) => toast.error(e.response?.data?.error?.message || 'Failed'),
  })

  return (
    <div className="fade-in">
      <div className="page-header">
        <div>
          <h1 className="page-header-title">Departments</h1>
          <p className="page-header-sub">{depts?.length || 0} active department(s)</p>
        </div>
        <button id="new-dept-btn" className="btn btn-primary" onClick={() => setModal('create')}>
          <Plus size={15} /> New department
        </button>
      </div>

      {isLoading ? (
        <div style={{ display: 'grid', gap: 10 }}>{[1, 2, 3].map(i => <div key={i} className="skeleton" style={{ height: 52 }} />)}</div>
      ) : (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="table-container" style={{ border: 'none', borderRadius: 0 }}>
            <table>
              <thead>
                <tr>
                  <th>Department</th>
                  <th>Description</th>
                  <th>Manager</th>
                  <th style={{ textAlign: 'right' }}>Members</th>
                </tr>
              </thead>
              <tbody>
                {(depts || []).map(d => (
                  <tr key={d.id}>
                    <td style={{ fontWeight: 600 }}>{d.name}</td>
                    <td style={{ color: 'var(--text-secondary)', fontSize: 13 }}>{d.description || '—'}</td>
                    <td style={{ color: 'var(--text-secondary)', fontSize: 13 }}>{d.manager_name || 'Unassigned'}</td>
                    <td className="tabular-nums" style={{ textAlign: 'right', fontWeight: 600 }}>{d.user_count || 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {modal === 'create' && (
        <div className="modal-overlay" onClick={() => setModal(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">New department</h3>
              <button className="btn btn-ghost btn-icon" onClick={() => setModal(null)} aria-label="Close"><X size={16} /></button>
            </div>
            <div className="form-group">
              <label className="form-label">Department name *</label>
              <input className="form-input" placeholder="e.g. Quality Assurance" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
            </div>
            <div className="form-group">
              <label className="form-label">Description</label>
              <textarea className="form-textarea" rows={2} placeholder="Brief description..." value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
            </div>
            <div className="form-group">
              <label className="form-label">Department manager</label>
              <select className="form-select" value={form.manager_id} onChange={e => setForm(f => ({ ...f, manager_id: e.target.value }))}>
                <option value="">No manager assigned</option>
                {(managers || []).map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </div>
            <div className="modal-footer">
              <button className="btn btn-outline" onClick={() => setModal(null)}>Cancel</button>
              <button id="create-dept-submit" className="btn btn-primary" onClick={() => create.mutate(form)} disabled={create.isPending || !form.name}>
                {create.isPending ? 'Creating...' : 'Create department'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

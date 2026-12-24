import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { Plus, Search, X } from 'lucide-react'
import api from '../../api/axios'

export default function UserManagementPage() {
  const qc = useQueryClient()
  const [modal, setModal] = useState(null)
  const [form, setForm] = useState({ name: '', email: '', role: 'employee', department_id: '' })
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState('')

  const { data: users, isLoading } = useQuery({
    queryKey: ['users', roleFilter],
    queryFn: () => api.get('/users', { params: { ...(roleFilter && { role: roleFilter }) } }).then(r => r.data.data),
  })

  const { data: depts } = useQuery({
    queryKey: ['departments-list'],
    queryFn: () => api.get('/departments').then(r => r.data.data),
  })

  const create = useMutation({
    mutationFn: (d) => api.post('/users', d),
    onSuccess: () => {
      toast.success('User created')
      setModal(null)
      setForm({ name: '', email: '', role: 'employee', department_id: '' })
      qc.invalidateQueries(['users'])
    },
    onError: (e) => toast.error(e.response?.data?.error?.message || 'Failed'),
  })

  const deactivate = useMutation({
    mutationFn: (id) => api.patch(`/users/${id}/deactivate`),
    onSuccess: () => { toast.success('User deactivated'); qc.invalidateQueries(['users']) },
  })

  const reactivate = useMutation({
    mutationFn: (id) => api.patch(`/users/${id}/reactivate`),
    onSuccess: () => { toast.success('User reactivated'); qc.invalidateQueries(['users']) },
  })

  const filtered = (users || []).filter(
    u => !search || u.name.toLowerCase().includes(search.toLowerCase()) || u.email.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div className="fade-in">
      <div className="page-header">
        <div>
          <h1 className="page-header-title">Users</h1>
          <p className="page-header-sub">{users?.length || 0} registered account(s)</p>
        </div>
        <button id="new-user-btn" className="btn btn-primary" onClick={() => setModal('create')}>
          <Plus size={15} /> New user
        </button>
      </div>

      <div className="filters-bar">
        <div className="input-with-icon">
          <Search size={15} className="input-icon" />
          <input
            className="search-input"
            placeholder="Search by name or email..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <select className="filter-select" value={roleFilter} onChange={e => setRoleFilter(e.target.value)}>
          <option value="">All roles</option>
          <option value="admin">Admin</option>
          <option value="auditor">Auditor</option>
          <option value="manager">Manager</option>
          <option value="employee">Employee</option>
        </select>
      </div>

      {isLoading ? (
        <div style={{ display: 'grid', gap: 10 }}>{[1, 2, 3, 4].map(i => <div key={i} className="skeleton" style={{ height: 52 }} />)}</div>
      ) : (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="table-container" style={{ border: 'none', borderRadius: 0 }}>
            <table>
              <thead>
                <tr><th>Name</th><th>Email</th><th>Role</th><th>Department</th><th>Status</th><th></th></tr>
              </thead>
              <tbody>
                {filtered.map(u => (
                  <tr key={u.id}>
                    <td style={{ fontWeight: 600 }}>{u.name}</td>
                    <td style={{ color: 'var(--text-secondary)', fontSize: 13 }}>{u.email}</td>
                    <td><span className="badge badge-open" style={{ textTransform: 'capitalize' }}>{u.role}</span></td>
                    <td style={{ color: 'var(--text-muted)', fontSize: 13 }}>{u.department_name || '—'}</td>
                    <td>
                      <span className={`badge badge-${u.is_active ? 'closed' : 'critical'}`}>
                        {u.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      {u.is_active ? (
                        <button
                          className="btn btn-outline btn-sm"
                          style={{ color: 'var(--danger)' }}
                          onClick={() => { if (confirm(`Deactivate ${u.name}?`)) deactivate.mutate(u.id) }}
                        >
                          Deactivate
                        </button>
                      ) : (
                        <button className="btn btn-success btn-sm" onClick={() => reactivate.mutate(u.id)}>Reactivate</button>
                      )}
                    </td>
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
              <h3 className="modal-title">Create user</h3>
              <button className="btn btn-ghost btn-icon" onClick={() => setModal(null)} aria-label="Close"><X size={16} /></button>
            </div>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 16 }}>
              A temporary password will be generated and emailed to the user.
            </p>
            <div className="form-group">
              <label className="form-label">Full name *</label>
              <input className="form-input" placeholder="John Smith" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
            </div>
            <div className="form-group">
              <label className="form-label">Email address *</label>
              <input type="email" className="form-input" placeholder="john@company.com" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} />
            </div>
            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Role *</label>
                <select className="form-select" value={form.role} onChange={e => setForm(f => ({ ...f, role: e.target.value }))}>
                  <option value="employee">Employee</option>
                  <option value="auditor">Auditor</option>
                  <option value="manager">Manager</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Department</label>
                <select className="form-select" value={form.department_id} onChange={e => setForm(f => ({ ...f, department_id: e.target.value }))}>
                  <option value="">No department</option>
                  {(depts || []).map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-outline" onClick={() => setModal(null)}>Cancel</button>
              <button
                id="create-user-submit"
                className="btn btn-primary"
                onClick={() => create.mutate(form)}
                disabled={create.isPending || !form.name || !form.email}
              >
                {create.isPending ? 'Creating...' : 'Create user'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

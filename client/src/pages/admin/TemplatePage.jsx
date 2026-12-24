import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { Plus, X } from 'lucide-react'
import api from '../../api/axios'

const AUDIT_TYPES = ['process', 'product', 'system', 'supplier', 'safety', 'environmental', 'compliance', 'other']

export default function TemplatePage() {
  const qc = useQueryClient()
  const [modal, setModal] = useState(null)
  const [form, setForm] = useState({ name: '', audit_type: '', checklist_items: [{ id: 1, question: '', category: '' }] })

  const { data: templates, isLoading } = useQuery({
    queryKey: ['templates'],
    queryFn: () => api.get('/templates').then(r => r.data.data),
  })

  const create = useMutation({
    mutationFn: (d) => api.post('/templates', d),
    onSuccess: () => {
      toast.success('Template created')
      setModal(null)
      setForm({ name: '', audit_type: '', checklist_items: [{ id: 1, question: '', category: '' }] })
      qc.invalidateQueries(['templates'])
    },
    onError: (e) => toast.error(e.response?.data?.error?.message || 'Failed'),
  })

  const deactivate = useMutation({
    mutationFn: (id) => api.patch(`/templates/${id}/deactivate`),
    onSuccess: () => { toast.success('Template deactivated'); qc.invalidateQueries(['templates']) },
  })

  const addItem = () => setForm(f => ({
    ...f,
    checklist_items: [...f.checklist_items, { id: f.checklist_items.length + 1, question: '', category: '' }]
  }))

  const removeItem = (i) => setForm(f => ({ ...f, checklist_items: f.checklist_items.filter((_, idx) => idx !== i) }))

  const updateItem = (i, field, val) => setForm(f => ({
    ...f,
    checklist_items: f.checklist_items.map((item, idx) => idx === i ? { ...item, [field]: val } : item)
  }))

  return (
    <div className="fade-in">
      <div className="page-header">
        <div>
          <h1 className="page-header-title">Audit templates</h1>
          <p className="page-header-sub">Reusable checklists for structured audits</p>
        </div>
        <button id="new-template-btn" className="btn btn-primary" onClick={() => setModal('create')}>
          <Plus size={15} /> New template
        </button>
      </div>

      {isLoading ? (
        <div style={{ display: 'grid', gap: 10 }}>{[1, 2].map(i => <div key={i} className="skeleton" style={{ height: 64 }} />)}</div>
      ) : templates?.length === 0 ? (
        <div className="card empty-state">
          <div className="empty-state-title">No templates yet</div>
          <div className="empty-state-desc">Create your first audit checklist template.</div>
        </div>
      ) : (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="table-container" style={{ border: 'none', borderRadius: 0 }}>
            <table>
              <thead>
                <tr>
                  <th>Template Name</th>
                  <th>Type</th>
                  <th style={{ textAlign: 'right' }}>Items</th>
                  <th>Status</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {(templates || []).map(t => {
                  const items = typeof t.checklist_items === 'string' ? JSON.parse(t.checklist_items) : (t.checklist_items || [])
                  return (
                    <tr key={t.id}>
                      <td style={{ fontWeight: 600 }}>{t.name}</td>
                      <td><span className="badge badge-open" style={{ textTransform: 'capitalize' }}>{t.audit_type}</span></td>
                      <td className="tabular-nums" style={{ textAlign: 'right', color: 'var(--text-secondary)' }}>{items.length}</td>
                      <td>
                        <span className={`badge badge-${t.is_active ? 'closed' : 'draft'}`}>
                          {t.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        {t.is_active && (
                          <button
                            className="btn btn-outline btn-sm"
                            style={{ color: 'var(--danger)' }}
                            onClick={() => { if (confirm('Deactivate this template?')) deactivate.mutate(t.id) }}
                          >
                            Deactivate
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {modal === 'create' && (
        <div className="modal-overlay" onClick={() => setModal(null)}>
          <div className="modal" style={{ maxWidth: 680 }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">New audit template</h3>
              <button className="btn btn-ghost btn-icon" onClick={() => setModal(null)} aria-label="Close"><X size={16} /></button>
            </div>

            <div className="form-row" style={{ marginBottom: 16 }}>
              <div className="form-group">
                <label className="form-label">Template name *</label>
                <input className="form-input" placeholder="e.g. Monthly Safety Audit" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Audit type *</label>
                <select className="form-select" value={form.audit_type} onChange={e => setForm(f => ({ ...f, audit_type: e.target.value }))}>
                  <option value="">Select type...</option>
                  {AUDIT_TYPES.map(t => <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>)}
                </select>
              </div>
            </div>

            <div style={{ marginBottom: 12 }}>
              <div className="flex justify-between items-center" style={{ marginBottom: 10 }}>
                <label className="form-label" style={{ margin: 0 }}>Checklist items ({form.checklist_items.length})</label>
                <button className="btn btn-outline btn-sm" onClick={addItem}><Plus size={13} /> Add item</button>
              </div>
              <div style={{ display: 'grid', gap: 8, maxHeight: 300, overflowY: 'auto' }}>
                {form.checklist_items.map((item, i) => (
                  <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr auto auto', gap: 8, alignItems: 'center' }}>
                    <input className="form-input" placeholder={`Question ${i + 1}`} value={item.question} onChange={e => updateItem(i, 'question', e.target.value)} />
                    <input className="form-input" placeholder="Category" style={{ width: 130 }} value={item.category} onChange={e => updateItem(i, 'category', e.target.value)} />
                    <button className="btn btn-ghost btn-icon" style={{ color: 'var(--danger)' }} onClick={() => removeItem(i)} aria-label="Remove item"><X size={15} /></button>
                  </div>
                ))}
              </div>
            </div>

            <div className="modal-footer">
              <button className="btn btn-outline" onClick={() => setModal(null)}>Cancel</button>
              <button
                id="create-template-submit"
                className="btn btn-primary"
                onClick={() => create.mutate({ ...form, checklist_items: form.checklist_items.filter(i => i.question) })}
                disabled={create.isPending || !form.name || !form.audit_type}
              >
                {create.isPending ? 'Creating...' : 'Create template'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

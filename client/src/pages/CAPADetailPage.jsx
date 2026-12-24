import { useState, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useDropzone } from 'react-dropzone'
import toast from 'react-hot-toast'
import { ArrowLeft, AlertTriangle, Check, X, Upload, Paperclip, FileText, Image, FileSpreadsheet, Send, Download } from 'lucide-react'
import api from '../api/axios'
import { useAuth } from '../context/AuthContext'
import { downloadUploadFile } from '../utils/download'
import { formatDistanceToNow } from 'date-fns'

export default function CAPADetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const qc = useQueryClient()
  const [rejectModal, setRejectModal] = useState(false)
  const [rejectComment, setRejectComment] = useState('')
  const [evidenceDesc, setEvidenceDesc] = useState('')
  const [uploading, setUploading] = useState(false)

  const { data, isLoading } = useQuery({
    queryKey: ['capa', id],
    queryFn: () => api.get(`/capas/${id}`).then(r => r.data.data),
  })

  const submit = useMutation({
    mutationFn: () => api.patch(`/capas/${id}/submit`),
    onSuccess: () => { toast.success('Submitted for review'); qc.invalidateQueries(['capa', id]) },
    onError: (e) => toast.error(e.response?.data?.error?.message || 'Failed'),
  })

  const approve = useMutation({
    mutationFn: () => api.patch(`/capas/${id}/approve`),
    onSuccess: () => { toast.success('CAPA approved and closed'); qc.invalidateQueries(['capa', id]) },
    onError: (e) => toast.error(e.response?.data?.error?.message || 'Failed'),
  })

  const reject = useMutation({
    mutationFn: () => api.patch(`/capas/${id}/reject`, { comment: rejectComment }),
    onSuccess: () => { toast.success('CAPA rejected'); setRejectModal(false); qc.invalidateQueries(['capa', id]) },
    onError: (e) => toast.error(e.response?.data?.error?.message || 'Failed'),
  })

  const onDrop = useCallback(async (accepted) => {
    if (!accepted.length) return
    setUploading(true)
    for (const file of accepted) {
      const fd = new FormData()
      fd.append('file', file)
      if (evidenceDesc) fd.append('description', evidenceDesc)
      try {
        await api.post(`/capas/${id}/evidence`, fd, { headers: { 'Content-Type': 'multipart/form-data' } })
        toast.success(`${file.name} uploaded`)
      } catch (e) {
        toast.error(`Failed: ${file.name}`)
      }
    }
    setUploading(false)
    qc.invalidateQueries(['capa', id])
  }, [id, evidenceDesc, qc])

  const { getRootProps, getInputProps, isDragActive } = useDropzone({ onDrop })

  if (isLoading) return <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>Loading...</div>
  if (!data) return <div className="alert alert-danger">CAPA not found</div>

  const isEmployee = user?.role === 'employee'
  const isManager = ['manager', 'admin'].includes(user?.role)
  const isOverdue = new Date(data.due_date) < new Date() && data.status !== 'closed'
  const canUpload = isEmployee && ['open', 'resubmit_required'].includes(data.status) && data.assigned_to === user?.id
  const canSubmit = canUpload && (data.evidence?.length > 0)
  const canReview = isManager && data.status === 'pending_review'

  const statusSteps = ['open', 'pending_review', 'closed']
  const currentStep = data.status === 'resubmit_required' ? 1 : statusSteps.indexOf(data.status)

  const fileIcon = (type = '') => {
    if (type.includes('image')) return <Image size={18} color="var(--text-secondary)" />
    if (type.includes('pdf')) return <FileText size={18} color="var(--text-secondary)" />
    return <FileSpreadsheet size={18} color="var(--text-secondary)" />
  }

  return (
    <div className="fade-in">
      <button className="btn btn-ghost btn-sm" onClick={() => navigate(-1)} style={{ marginBottom: 14 }}>
        <ArrowLeft size={14} /> Back
      </button>

      {isOverdue && (
        <div className="alert alert-danger" style={{ marginBottom: 16 }}>
          <AlertTriangle size={16} style={{ flexShrink: 0 }} />
          <span>Overdue by {Math.floor((new Date() - new Date(data.due_date)) / 86400000)} day(s).</span>
        </div>
      )}

      {data.status === 'resubmit_required' && (
        <div className="alert alert-danger" style={{ marginBottom: 16 }}>
          <X size={16} style={{ flexShrink: 0 }} />
          <span><strong>Rejected:</strong> {data.rejection_comment}</span>
        </div>
      )}

      <div className="grid-2" style={{ marginBottom: 20 }}>
        <div className="card">
          <div style={{ marginBottom: 18 }}>
            <div className="flex gap-2 items-center" style={{ marginBottom: 10 }}>
              <span className={`badge badge-${data.severity}`}>{data.severity}</span>
              <span className={`badge badge-${data.status}`}>{data.status.replace(/_/g, ' ')}</span>
            </div>
            <h1 style={{ fontSize: 21, fontWeight: 700, letterSpacing: '-0.02em' }}>{data.title}</h1>
          </div>

          <div style={{ marginBottom: 16 }}>
            <p style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4 }}>
              Problem description
            </p>
            <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.6 }}>{data.description}</p>
          </div>

          <div style={{ background: 'var(--bg-primary)', border: '1px solid var(--border)', borderRadius: 6, padding: 14, marginBottom: 18 }}>
            <p style={{ fontSize: 11, color: 'var(--accent)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4 }}>
              Required action
            </p>
            <p style={{ fontSize: 13.5, color: 'var(--text-primary)', lineHeight: 1.6 }}>{data.required_action}</p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            {[
              ['Assigned To', data.assigned_to_name],
              ['Created By', data.created_by_name],
              ['Due Date', new Date(data.due_date).toLocaleDateString()],
              ['Department', data.department_name || '—'],
            ].map(([k, v]) => (
              <div key={k}>
                <p style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{k}</p>
                <p style={{ fontSize: 13.5, marginTop: 2 }}>{v}</p>
              </div>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card">
            <h3 className="card-title" style={{ marginBottom: 16 }}>Workflow status</h3>
            {[
              { label: 'Open', desc: 'CAPA created, awaiting action' },
              { label: 'Under review', desc: 'Evidence submitted by owner' },
              { label: 'Closed', desc: 'Manager approved and resolved' },
            ].map((step, i) => (
              <div key={step.label} style={{ display: 'flex', gap: 12, marginBottom: i < 2 ? 14 : 0, alignItems: 'flex-start' }}>
                <div style={{
                  width: 26, height: 26, borderRadius: '50%', flexShrink: 0,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: 12, fontWeight: 600,
                  background: i <= currentStep ? 'var(--accent)' : 'var(--bg-primary)',
                  color: i <= currentStep ? '#ffffff' : 'var(--text-muted)',
                  border: i <= currentStep ? '1px solid var(--accent)' : '1px solid var(--border-light)',
                }}>
                  {i < currentStep ? <Check size={13} /> : i + 1}
                </div>
                <div>
                  <p style={{ fontSize: 13.5, fontWeight: 600, color: i <= currentStep ? 'var(--text-primary)' : 'var(--text-muted)' }}>{step.label}</p>
                  <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>{step.desc}</p>
                </div>
              </div>
            ))}
          </div>

          {canReview && (
            <div className="card">
              <h3 className="card-title" style={{ marginBottom: 6 }}>Manager review</h3>
              <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 14 }}>
                Review the submitted evidence below, then approve or reject.
              </p>
              <div style={{ display: 'flex', gap: 10 }}>
                <button id="approve-btn" className="btn btn-success w-full" onClick={() => approve.mutate()} disabled={approve.isPending}>
                  <Check size={15} /> Approve
                </button>
                <button id="reject-btn" className="btn btn-danger w-full" onClick={() => setRejectModal(true)}>
                  <X size={15} /> Reject
                </button>
              </div>
            </div>
          )}

          {canSubmit && (
            <div className="card">
              <button id="submit-capa-btn" className="btn btn-primary w-full" onClick={() => submit.mutate()} disabled={submit.isPending}>
                <Send size={14} /> {submit.isPending ? 'Submitting...' : 'Submit for manager review'}
              </button>
              <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 8, textAlign: 'center' }}>
                Evidence uploaded and ready to submit
              </p>
            </div>
          )}
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h3 className="card-title">
            <Paperclip size={15} /> Evidence ({data.evidence?.length || 0})
          </h3>
        </div>

        {canUpload && (
          <>
            <div className="form-group">
              <label className="form-label">Evidence description</label>
              <input
                className="form-input"
                placeholder="Describe what was done to resolve this issue..."
                value={evidenceDesc}
                onChange={e => setEvidenceDesc(e.target.value)}
              />
            </div>
            <div {...getRootProps()} className={`upload-zone${isDragActive ? ' dragging' : ''}`} style={{ marginBottom: 18 }}>
              <input {...getInputProps()} />
              <div className="upload-zone-icon"><Upload size={18} /></div>
              <div className="upload-zone-text">{uploading ? 'Uploading...' : 'Drop evidence files here or click to browse'}</div>
              <div className="upload-zone-sub">Photos, PDF, DOCX, XLSX, CSV, TXT</div>
            </div>
          </>
        )}

        {data.evidence?.length === 0 ? (
          <div className="empty-state" style={{ padding: '24px 16px' }}>
            <div className="empty-state-title">No evidence uploaded yet</div>
            {isEmployee && <div className="empty-state-desc">Upload photos or documents proving the corrective action was completed.</div>}
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 8 }}>
            {data.evidence.map(ev => (
              <div key={ev.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '11px 14px', background: 'var(--bg-primary)', borderRadius: 6, border: '1px solid var(--border)' }}>
                {fileIcon(ev.file_type)}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ fontSize: 13.5, fontWeight: 600 }}>{ev.file_name}</p>
                  {ev.description && <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 2 }}>{ev.description}</p>}
                  <p style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                    {ev.uploaded_by_name} · {formatDistanceToNow(new Date(ev.uploaded_at), { addSuffix: true })}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => downloadUploadFile(ev.file_path, ev.file_name).catch(() => toast.error('Failed to download evidence file'))}
                >
                  <Download size={13} /> Download
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {rejectModal && (
        <div className="modal-overlay" onClick={() => setRejectModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Reject CAPA</h3>
              <button className="btn btn-ghost btn-icon" onClick={() => setRejectModal(false)} aria-label="Close"><X size={16} /></button>
            </div>
            <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginBottom: 14 }}>
              The assigned owner will be notified with your rejection reason and asked to resubmit.
            </p>
            <div className="form-group">
              <label className="form-label">Rejection reason *</label>
              <textarea
                className="form-textarea"
                placeholder="Explain what is missing or insufficient..."
                value={rejectComment}
                onChange={e => setRejectComment(e.target.value)}
                rows={4}
              />
            </div>
            <div className="modal-footer">
              <button className="btn btn-outline" onClick={() => setRejectModal(false)}>Cancel</button>
              <button id="confirm-reject-btn" className="btn btn-danger" onClick={() => reject.mutate()} disabled={!rejectComment || reject.isPending}>
                {reject.isPending ? 'Rejecting...' : 'Confirm rejection'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

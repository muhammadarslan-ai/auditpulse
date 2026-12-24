import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import api from '../api/axios'
import { useAuth } from '../context/AuthContext'

export default function ProfilePage() {
  const { user } = useAuth()
  const [pwForm, setPwForm] = useState({ current_password: '', new_password: '', confirm: '' })
  const [pwError, setPwError] = useState('')

  const changePw = useMutation({
    mutationFn: (d) => api.post('/auth/change-password', d),
    onSuccess: () => {
      toast.success('Password changed successfully')
      setPwForm({ current_password: '', new_password: '', confirm: '' })
    },
    onError: (e) => setPwError(e.response?.data?.error?.message || 'Failed to change password'),
  })

  const handleChangePw = (e) => {
    e.preventDefault()
    setPwError('')
    if (pwForm.new_password !== pwForm.confirm) { setPwError('New passwords do not match'); return }
    if (pwForm.new_password.length < 8) { setPwError('Password must be at least 8 characters'); return }
    changePw.mutate({ current_password: pwForm.current_password, new_password: pwForm.new_password })
  }

  const initials = user?.name?.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2) || '??'

  return (
    <div className="fade-in" style={{ maxWidth: 680 }}>
      <div className="page-header">
        <div>
          <h1 className="page-header-title">Profile</h1>
          <p className="page-header-sub">Account details and password settings</p>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 20 }}>
          <div style={{
            width: 48, height: 48, borderRadius: 6,
            background: 'var(--bg-sidebar)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 16, fontWeight: 700, color: '#ffffff',
            flexShrink: 0,
          }}>{initials}</div>
          <div>
            <h2 style={{ fontSize: 18, fontWeight: 700, color: 'var(--text-primary)' }}>{user?.name}</h2>
            <p style={{ color: 'var(--text-muted)', fontSize: 13.5 }}>{user?.email}</p>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, padding: 14, background: 'var(--bg-primary)', border: '1px solid var(--border)', borderRadius: 6 }}>
          {[
            ['Email', user?.email],
            ['Role', user?.role],
            ['Department', user?.department_name || 'Not assigned'],
            ['Account Status', 'Active'],
          ].map(([k, v]) => (
            <div key={k}>
              <p style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{k}</p>
              <p style={{ fontSize: 13.5, marginTop: 3, textTransform: k === 'Email' ? 'none' : 'capitalize', color: 'var(--text-primary)' }}>{v}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="card">
        <h3 className="card-title" style={{ marginBottom: 16 }}>Change password</h3>
        <form onSubmit={handleChangePw}>
          <div className="form-group">
            <label className="form-label">Current password</label>
            <input
              type="password"
              className="form-input"
              placeholder="Enter current password"
              value={pwForm.current_password}
              onChange={e => setPwForm(f => ({ ...f, current_password: e.target.value }))}
            />
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">New password</label>
              <input
                type="password"
                className="form-input"
                placeholder="Min. 8 characters"
                value={pwForm.new_password}
                onChange={e => setPwForm(f => ({ ...f, new_password: e.target.value }))}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Confirm new password</label>
              <input
                type="password"
                className="form-input"
                placeholder="Repeat new password"
                value={pwForm.confirm}
                onChange={e => setPwForm(f => ({ ...f, confirm: e.target.value }))}
              />
            </div>
          </div>
          {pwError && <div className="alert alert-danger" style={{ marginBottom: 14 }}>{pwError}</div>}
          <button id="change-pw-btn" type="submit" className="btn btn-primary" disabled={changePw.isPending}>
            {changePw.isPending ? 'Updating...' : 'Update password'}
          </button>
        </form>
      </div>
    </div>
  )
}

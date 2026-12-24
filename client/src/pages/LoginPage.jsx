import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import {
  ShieldCheck,
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  AlertCircle,
  Loader2,
  X,
  ChevronLeft,
} from 'lucide-react'
import api from '../api/axios'
import { useAuth } from '../context/AuthContext'
import ThemeToggle from '../components/ThemeToggle'

const DEMO_USERS = [
  { code: 'AD', name: 'Admin', email: 'admin@company.com' },
  { code: 'AU', name: 'Auditor', email: 'sarah@company.com' },
  { code: 'MG', name: 'Manager', email: 'patricia@company.com' },
  { code: 'EM', name: 'Employee', email: 'tom@company.com' },
]

export default function LoginPage() {
  const navigate = useNavigate()
  const { setAuth } = useAuth()
  const [form, setForm] = useState({ email: '', password: '' })
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [drawerOpen, setDrawerOpen] = useState(false)

  const login = useMutation({
    mutationFn: (data) => api.post('/auth/login', data),
    onSuccess: (res) => {
      const { token, user } = res.data.data
      setAuth(token, user)
      toast.success(`Welcome back, ${user.name}`)
      navigate('/dashboard')
    },
    onError: (err) => {
      setError(err.response?.data?.error?.message || 'Login failed. Please try again.')
    },
  })

  const handleSubmit = (e) => {
    e.preventDefault()
    setError('')
    if (!form.email || !form.password) {
      setError('Email and password are required')
      return
    }
    login.mutate(form)
  }

  const handleDemoPick = (email) => {
    setError('')
    setForm({ email, password: 'Password123' })
  }

  return (
    <div className="login-v2-shell">
      <section className="login-v2-hero">
        <img
          src="/images/login-hero.jpg"
          alt="Engineering compliance facility"
          className="login-v2-hero-img"
        />
        <div className="login-v2-hero-scrim" />

        <header className="login-v2-brand">
          <span className="login-v2-brand-mark" aria-hidden="true">
            <ShieldCheck size={19} strokeWidth={2.2} />
          </span>
          <div>
            <div className="login-v2-brand-name">AuditPulse</div>
            <div className="login-v2-brand-sub">Engineering Audit &amp; CAPA</div>
          </div>
        </header>

        <div className="login-v2-hero-copy">
          <h1>Audit findings and corrective actions in one ledger.</h1>
          <p>
            Coordinate inspections, evidence reviews, CAPA deadlines, and audit-ready PDF &amp; Excel exports across every department.
          </p>

          <div className="login-v2-hero-meta">
            <span>ISO-ready reporting</span>
            <span className="login-v2-dot" aria-hidden="true" />
            <span>Role-based access</span>
            <span className="login-v2-dot" aria-hidden="true" />
            <span>Automated reminders</span>
          </div>
        </div>
      </section>

      <section className="login-v2-pane">
        <div className="login-v2-topbar">
          <button
            type="button"
            className={`login-v2-demo-trigger${drawerOpen ? ' active' : ''}`}
            onClick={() => setDrawerOpen((o) => !o)}
            aria-expanded={drawerOpen}
            aria-controls="demo-slide-panel"
          >
            {drawerOpen ? 'Hide Demo' : 'Demo'}
          </button>
          <ThemeToggle showLabel />
        </div>

        <div className="login-v2-card">
          <div className="login-v2-card-head">
            <h2>Sign in</h2>
            <p>Enter your work email and password to access your workspace.</p>
          </div>

          <form onSubmit={handleSubmit} className="login-v2-form">
            <div className="form-group">
              <label className="form-label" htmlFor="email-input">Work email</label>
              <div className="input-with-icon">
                <Mail size={15} className="input-icon" />
                <input
                  id="email-input"
                  type="email"
                  className="form-input"
                  placeholder="name@company.com"
                  value={form.email}
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                  autoComplete="email"
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="password-input">Password</label>
              <div className="login-v2-pw-wrap">
                <Lock size={15} className="input-icon" />
                <input
                  id="password-input"
                  type={showPassword ? 'text' : 'password'}
                  className="form-input"
                  placeholder="Enter your password"
                  value={form.password}
                  onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  className="login-v2-pw-toggle"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  title={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            {error && (
              <div className="alert alert-danger" style={{ marginBottom: 16 }}>
                <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{error}</span>
              </div>
            )}

            <button
              id="login-btn"
              type="submit"
              className="btn btn-primary w-full btn-lg login-v2-submit"
              disabled={login.isPending}
            >
              {login.isPending ? (
                <>
                  <Loader2 size={16} className="spin" /> Signing in...
                </>
              ) : (
                <>
                  Sign in <ArrowRight size={15} />
                </>
              )}
            </button>
          </form>
        </div>

        <p className="login-v2-footer">
          Authorized personnel only · All sessions are audited
        </p>
      </section>

      <aside
        id="demo-slide-panel"
        className={`demo-drawer${drawerOpen ? ' open' : ''}`}
        aria-label="Quick demo login switcher"
      >
        <button
          type="button"
          className="demo-drawer-handle"
          onClick={() => setDrawerOpen((o) => !o)}
          title={drawerOpen ? 'Slide panel away' : 'Open demo accounts'}
          aria-label={drawerOpen ? 'Slide panel away' : 'Open demo accounts'}
        >
          <ChevronLeft size={15} className={`demo-drawer-chevron${drawerOpen ? ' flipped' : ''}`} />
        </button>

        <div className="demo-drawer-body">
          <div className="demo-drawer-head">
            <span>Quick fill</span>
            <button
              type="button"
              className="demo-drawer-close"
              onClick={() => setDrawerOpen(false)}
              title="Close panel"
              aria-label="Close demo panel"
            >
              <X size={14} />
            </button>
          </div>

          <div className="demo-drawer-grid">
            {DEMO_USERS.map(({ code, name, email }) => {
              const active = form.email === email
              return (
                <button
                  key={email}
                  type="button"
                  className={`demo-code-btn${active ? ' active' : ''}`}
                  onClick={() => handleDemoPick(email)}
                  title={`${name} — ${email}`}
                >
                  {code}
                </button>
              )
            })}
          </div>

          <div className="demo-drawer-hint mono">Password123</div>
        </div>
      </aside>
    </div>
  )
}

import { createContext, useCallback, useContext, useMemo, useState } from 'react'

export const AUTH_STORAGE_KEY = 'audit-capa-auth'

export function readStoredAuth() {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY)
    if (!raw) return { token: null, user: null }
    const parsed = JSON.parse(raw)
    // Support both flat { token, user } and legacy Zustand persist { state: { token, user } }
    const data = parsed?.state && typeof parsed.state === 'object' ? parsed.state : parsed
    return {
      token: data?.token || null,
      user: data?.user || null,
    }
  } catch {
    return { token: null, user: null }
  }
}

export function clearStoredAuth() {
  try {
    localStorage.removeItem(AUTH_STORAGE_KEY)
  } catch {
    // ignore storage errors
  }
}

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [auth, setAuthState] = useState(() => readStoredAuth())

  const setAuth = useCallback((token, user) => {
    const next = { token, user }
    setAuthState(next)
    try {
      localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(next))
    } catch {
      // ignore storage errors
    }
  }, [])

  const logout = useCallback(() => {
    setAuthState({ token: null, user: null })
    clearStoredAuth()
  }, [])

  const value = useMemo(
    () => ({
      token: auth.token,
      user: auth.user,
      setAuth,
      logout,
    }),
    [auth.token, auth.user, setAuth, logout]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return ctx
}

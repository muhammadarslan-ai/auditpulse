import { useAuth } from '../context/AuthContext'

/**
 * Role-based permission helper.
 * Usage:  const { isAdmin, isAuditor, canManage } = usePermissions()
 */
export function usePermissions() {
  const { user } = useAuth()
  const role = user?.role || ''

  return {
    role,
    isAdmin:    role === 'admin',
    isAuditor:  role === 'auditor',
    isManager:  role === 'manager',
    isEmployee: role === 'employee',
    canManage:  role === 'admin' || role === 'manager',
    canAudit:   role === 'admin' || role === 'auditor',
    isStaff:    role === 'admin' || role === 'auditor' || role === 'manager',
  }
}

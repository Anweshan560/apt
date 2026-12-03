import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'

import * as api from '../lib/api'

const AuthContext = createContext(null)

/**
 * What each role may do — for deciding what to *show*.
 *
 * The server holds the same table and enforces it. This copy exists only so the
 * interface can hide what you cannot use; editing it in devtools changes your
 * menu and nothing else, because every write is checked again where you cannot
 * reach it.
 */
const PERMISSIONS = {
  admin: ['structure', 'roomStatus', 'rent', 'users', 'data'],
  manager: ['structure', 'roomStatus', 'rent'],
  staff: ['roomStatus', 'rent'],
  viewer: [],
}

const may = (role, permission) => (PERMISSIONS[role] ?? []).includes(permission)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [isChecking, setChecking] = useState(true)

  /*
   * The session lives in an HttpOnly cookie, so the app cannot read it — it
   * asks the server who it is instead. That is also what makes a revoked
   * session take effect immediately rather than whenever a cached copy expires.
   */
  useEffect(() => {
    let cancelled = false
    api
      .me()
      .then((account) => {
        if (!cancelled) setUser(account)
      })
      .catch(() => {
        if (!cancelled) setUser(null)
      })
      .finally(() => {
        if (!cancelled) setChecking(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  // A session that goes away mid-use drops us back to the login screen.
  useEffect(() => {
    api.setUnauthorizedHandler(() => setUser(null))
    return () => api.setUnauthorizedHandler(null)
  }, [])

  const signIn = useCallback(async (credentials) => {
    const account = await api.login(credentials)
    setUser(account)
    return account
  }, [])

  const signOut = useCallback(async () => {
    try {
      await api.logout()
    } finally {
      setUser(null)
    }
  }, [])

  const value = useMemo(
    () => ({
      user,
      isChecking,
      signIn,
      signOut,
      isAuthenticated: Boolean(user),
      canManageUsers: may(user?.role, 'users'),
      canEditStructure: may(user?.role, 'structure'),
      canUpdateRoomStatus: may(user?.role, 'roomStatus'),
      canRecordRent: may(user?.role, 'rent'),
      canManageData: may(user?.role, 'data'),
    }),
    [user, isChecking, signIn, signOut],
  )

  return <AuthContext value={value}>{children}</AuthContext>
}

export const useAuth = () => {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}

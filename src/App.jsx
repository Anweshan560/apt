import { Skeleton, Toast } from '@heroui/react'
import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'

import { AppShell } from './components/AppShell'
import { useAuth } from './context/AuthContext'
import { Login } from './pages/Login'

/*
 * Every page used to be in the first bundle, so opening the login screen also
 * downloaded the booking dialog, the rent ledger and the audit trail. Each one
 * is fetched when it is first visited instead.
 *
 * Login is deliberately *not* lazy: it is the first thing almost every visit
 * renders, and a loading flash on the way to a login form is worse than the few
 * kilobytes it costs.
 */
const Activity = lazy(() => import('./pages/Activity').then((m) => ({ default: m.Activity })))
const Apartments = lazy(() => import('./pages/Apartments').then((m) => ({ default: m.Apartments })))
const Dashboard = lazy(() => import('./pages/Dashboard').then((m) => ({ default: m.Dashboard })))
const Floors = lazy(() => import('./pages/Floors').then((m) => ({ default: m.Floors })))
const Notices = lazy(() => import('./pages/Notices').then((m) => ({ default: m.Notices })))
const Payments = lazy(() => import('./pages/Payments').then((m) => ({ default: m.Payments })))
const Reservations = lazy(() =>
  import('./pages/Reservations').then((m) => ({ default: m.Reservations })),
)
const Rooms = lazy(() => import('./pages/Rooms').then((m) => ({ default: m.Rooms })))
const Users = lazy(() => import('./pages/Users').then((m) => ({ default: m.Users })))

/** Holds the page's shape while its chunk arrives, so the layout does not jump. */
function PageFallback() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-20 rounded-2xl" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {Array.from({ length: 3 }).map((_, index) => (
          <Skeleton key={index} className="h-24 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-64 rounded-2xl" />
    </div>
  )
}

function RequireAuth({ children }) {
  const { isAuthenticated, isChecking } = useAuth()
  const location = useLocation()

  /*
   * Who we are is now a question for the server, and the answer takes a moment.
   * Redirecting during that moment sends anyone opening a deep link to the
   * login screen and then on to the front page, losing where they meant to go.
   */
  if (isChecking) return <FullPageWait />
  if (!isAuthenticated) {
    return <Navigate replace state={{ from: location.pathname + location.search }} to="/login" />
  }
  return children
}

/** Shown only while the session check is in flight. */
function FullPageWait() {
  return (
    <div className="app-canvas grid min-h-full place-items-center p-8">
      <Skeleton className="h-24 w-full max-w-sm rounded-2xl" />
    </div>
  )
}

function RequireAdmin({ children }) {
  const { canManageUsers } = useAuth()
  if (!canManageUsers) return <Navigate replace to="/" />
  return children
}

export default function App() {
  return (
    <>
      <Routes>
        <Route element={<Login />} path="/login" />
        <Route
          element={
            <RequireAuth>
              <Suspense fallback={<PageFallback />}>
                <AppShell />
              </Suspense>
            </RequireAuth>
          }
        >
          <Route element={<Dashboard />} index />
          <Route element={<Floors />} path="floors" />
          <Route element={<Apartments />} path="apartments" />
          <Route element={<Rooms />} path="rooms" />
          <Route element={<Notices />} path="notices" />
          <Route element={<Payments />} path="payments" />
          <Route element={<Reservations />} path="reservations" />
          <Route
            element={
              <RequireAdmin>
                <Users />
              </RequireAdmin>
            }
            path="users"
          />
          <Route
            element={
              <RequireAdmin>
                <Activity />
              </RequireAdmin>
            }
            path="activity"
          />
        </Route>
        <Route element={<Navigate replace to="/" />} path="*" />
      </Routes>
      <Toast.Provider placement="bottom right" />
    </>
  )
}

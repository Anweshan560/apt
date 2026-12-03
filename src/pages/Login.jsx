import { Alert, Button, Card, toast } from '@heroui/react'
import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'

import { TextInput } from '../components/Fields'
import { IconApartment, IconBed, IconBuilding, IconLayers, IconRoom } from '../components/Icons'
import { useAuth } from '../context/AuthContext'

const DEMO_ACCOUNTS = [
  { role: 'Administrator', email: 'admin@estate.app', password: 'admin123', hint: 'Full access' },
  {
    role: 'Property manager',
    email: 'manager@estate.app',
    password: 'manager123',
    hint: 'Structure',
  },
  { role: 'Staff', email: 'staff@estate.app', password: 'staff123', hint: 'Room status' },
]

const FEATURES = [
  { icon: IconLayers, term: 'Floors', detail: 'The levels of your building' },
  { icon: IconApartment, term: 'Apartments', detail: 'Whole flats you rent out' },
  { icon: IconRoom, term: 'Rooms', detail: 'Single rooms you rent out' },
  { icon: IconBed, term: 'Beds', detail: 'Which are free, which are taken' },
]

export function Login() {
  const { isAuthenticated, signIn } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [isBusy, setBusy] = useState(false)

  // Land where they were heading, not on the front page.
  if (isAuthenticated) return <Navigate replace to={location.state?.from ?? '/'} />

  const submit = async () => {
    setError('')
    if (!email.trim() || !password) {
      setError('Please fill in both your email and your password.')
      return
    }
    setBusy(true)
    try {
      const account = await signIn({ email, password })
      toast.success(`Welcome back, ${account.name.split(' ')[0]}.`)
      navigate(location.state?.from ?? '/', { replace: true })
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const applyDemoAccount = (account) => {
    setEmail(account.email)
    setPassword(account.password)
    setError('')
  }

  return (
    <div className="app-canvas grid min-h-full lg:grid-cols-[1.1fr_1fr]">
      {/* Hero panel */}
      <div className="relative hidden flex-col justify-between overflow-hidden p-10 lg:flex">
        <div className="grid-veil absolute inset-0 opacity-70" />
        <div className="absolute -left-24 top-1/3 size-96 rounded-full bg-accent/20 blur-3xl" />
        <div className="absolute -bottom-24 right-0 size-80 rounded-full bg-warning/20 blur-3xl" />

        <div className="relative flex items-center gap-2.5">
          <span className="brand-gradient grid size-9 place-items-center rounded-xl text-white shadow-md">
            <IconBuilding height={18} width={18} />
          </span>
          <span className="text-sm font-semibold tracking-tight">Estate</span>
        </div>

        <div className="relative max-w-lg">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-accent">
            Rooms and apartments
          </p>
          <h1 className="mt-3 text-4xl font-semibold leading-[1.1] tracking-tight">
            Your whole building,
            <span className="text-muted"> in one place.</span>
          </h1>
          <p className="mt-4 text-muted">
            Every floor, apartment and room — who is staying, who is leaving, and who still owes
            you money.
          </p>

          <div className="mt-8 grid grid-cols-2 gap-3">
            {FEATURES.map((feature) => (
              <div
                key={feature.term}
                className="flex items-start gap-3 rounded-2xl border border-border/60 bg-surface/70 p-3.5 backdrop-blur transition hover:border-accent/40 hover:bg-surface"
              >
                <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
                  <feature.icon height={16} width={16} />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-medium">{feature.term}</p>
                  <p className="mt-0.5 text-xs text-muted">{feature.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <p className="relative text-xs text-muted">
          More is on the way.
        </p>
      </div>

      {/* Sign-in panel */}
      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <span className="brand-gradient grid size-9 place-items-center rounded-xl text-white shadow-md">
              <IconBuilding height={18} width={18} />
            </span>
            <span className="text-sm font-semibold">Estate</span>
          </div>

          <Card className="gap-0 p-6 shadow-lg">
            <h2 className="text-2xl font-semibold tracking-tight">Sign in</h2>
            <p className="mt-1 text-sm text-muted">Enter your email and password to start.</p>

            <form
              className="mt-6 flex flex-col gap-4"
              onSubmit={(event) => {
                event.preventDefault()
                submit()
              }}
            >
              {error ? (
                <Alert status="danger">
                  <Alert.Content>
                    <Alert.Description>{error}</Alert.Description>
                  </Alert.Content>
                </Alert>
              ) : null}

              <TextInput
                autoComplete="email"
                autoFocus
                label="Email"
                placeholder="you@estate.app"
                type="email"
                value={email}
                onChange={setEmail}
              />
              <TextInput
                autoComplete="current-password"
                label="Password"
                placeholder="••••••••"
                type="password"
                value={password}
                onChange={setPassword}
              />

              <Button className="mt-1" fullWidth isDisabled={isBusy} onPress={submit}>
                {isBusy ? 'Signing in…' : 'Sign in'}
              </Button>
            </form>
          </Card>

          <div className="mt-5">
            <div className="flex items-center gap-3">
              <div className="rule-fade flex-1" />
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                Demo accounts
              </span>
              <div className="rule-fade flex-1" />
            </div>

            <div className="mt-3 flex flex-col gap-1.5">
              {DEMO_ACCOUNTS.map((account) => (
                <button
                  key={account.email}
                  className="group flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-surface/60 px-3 py-2 text-left transition hover:border-accent/40 hover:bg-surface"
                  type="button"
                  onClick={() => applyDemoAccount(account)}
                >
                  <span className="min-w-0">
                    <span className="block text-xs font-medium">{account.role}</span>
                    <span className="block truncate text-[11px] text-muted">{account.email}</span>
                  </span>
                  <span className="shrink-0 rounded-lg bg-surface-secondary px-2 py-0.5 text-[10px] text-muted transition group-hover:bg-accent-soft group-hover:text-accent">
                    {account.hint}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

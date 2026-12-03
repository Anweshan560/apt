import { Avatar, Button, Chip, Dropdown, Separator, useTheme } from '@heroui/react'
import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'

import { ErrorBoundary } from './ErrorBoundary'
import { useAuth } from '../context/AuthContext'
import { useData } from '../context/DataContext'
import { labelOf, ROLES } from '../lib/constants'
import {
  IconApartment,
  IconBuilding,
  IconDashboard,
  IconHistory,
  IconLayers,
  IconLogout,
  IconMenu,
  IconMoon,
  IconRoom,
  IconSun,
  IconUsers,
  IconWallet,
  IconX,
} from './Icons'

const NAV = [
  {
    section: 'Your building',
    items: [
      { to: '/', label: 'Home', icon: IconDashboard, end: true },
      { to: '/floors', label: 'Floors', icon: IconLayers },
      { to: '/apartments', label: 'Apartments', icon: IconApartment },
      { to: '/rooms', label: 'Rooms', icon: IconRoom },
    ],
  },
  {
    section: 'Money',
    items: [{ to: '/payments', label: 'Payments', icon: IconWallet }],
  },
  {
    section: 'Settings',
    items: [
      { to: '/users', label: 'Who can sign in', icon: IconUsers, adminOnly: true },
      { to: '/activity', label: 'Activity', icon: IconHistory, adminOnly: true },
    ],
  },
]

const initials = (name = '') =>
  name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('')

/*
 * Pages that are still routed but no longer carry a sidebar link. Without
 * these the top bar would fall through to "Home" — and on a phone that bar is
 * the only thing naming the page you are looking at.
 */
const UNLISTED_TITLES = {
  '/notices': 'Moving out',
  '/reservations': 'Bookings',
}

/** Title shown in the top bar, derived from the route. */
const pageTitle = (pathname) => {
  const match = NAV.flatMap((group) => group.items).find((item) =>
    item.end ? pathname === item.to : pathname.startsWith(item.to),
  )
  if (match) return match.label

  const unlisted = Object.keys(UNLISTED_TITLES).find((to) => pathname.startsWith(to))
  return unlisted ? UNLISTED_TITLES[unlisted] : 'Home'
}

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme()
  const isDark = resolvedTheme === 'dark'

  return (
    <Button
      aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      isIconOnly
      size="sm"
      title={isDark ? 'Light theme' : 'Dark theme'}
      variant="ghost"
      onPress={() => setTheme(isDark ? 'light' : 'dark')}
    >
      {isDark ? <IconSun height={18} width={18} /> : <IconMoon height={18} width={18} />}
    </Button>
  )
}

function BrandMark() {
  return (
    <div className="flex items-center gap-2.5 px-1">
      <span className="brand-gradient grid size-9 place-items-center rounded-xl text-white shadow-md">
        <IconBuilding height={18} width={18} />
      </span>
      <div className="leading-tight">
        <p className="text-sm font-semibold tracking-tight">Estate</p>
        <p className="text-[11px] text-muted">Rooms &amp; apartments</p>
      </div>
    </div>
  )
}

function SidebarContent({ onNavigate, onClose }) {
  const { canManageUsers } = useAuth()
  const { totals } = useData()

  const stats = [
    ['Rooms', totals.rooms],
    ['Leaving', totals.openNotices],
    ['Booked', totals.openReservations],
  ]

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto p-4">
      <div className="flex items-center justify-between gap-2">
        <BrandMark />
        {onClose ? (
          <Button
            aria-label="Close navigation"
            className="lg:hidden"
            isIconOnly
            size="sm"
            variant="ghost"
            onPress={onClose}
          >
            <IconX height={18} width={18} />
          </Button>
        ) : null}
      </div>

      <nav className="flex flex-1 flex-col">
        {NAV.map((group) => {
          const items = group.items.filter((item) => !item.adminOnly || canManageUsers)
          if (items.length === 0) return null

          return (
            <div key={group.section}>
              <p className="nav-section">{group.section}</p>
              <div className="flex flex-col gap-0.5">
                {items.map((item) => (
                  <NavLink
                    key={item.to}
                    className="nav-link"
                    end={item.end}
                    to={item.to}
                    onClick={onNavigate}
                  >
                    <item.icon height={17} width={17} />
                    {item.label}
                  </NavLink>
                ))}
              </div>
            </div>
          )
        })}
      </nav>

      <div className="rounded-2xl border border-border/60 bg-surface-secondary p-3">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">
          Right now
        </p>
        <div className="mt-2 grid grid-cols-3 gap-1 text-center">
          {stats.map(([label, value]) => (
            <div key={label}>
              <p className="text-base font-semibold tabular-nums leading-none">{value}</p>
              <p className="mt-1 text-[10px] text-muted">{label}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function UserMenu() {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()

  return (
    <Dropdown>
      <Dropdown.Trigger
        aria-label="Account menu"
        className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2.5 transition hover:bg-surface-hover"
      >
        <Avatar className="size-8">
          <Avatar.Fallback>{initials(user?.name)}</Avatar.Fallback>
        </Avatar>
        <span className="hidden text-left leading-tight sm:block">
          <span className="block text-xs font-medium">{user?.name}</span>
          <span className="block text-[10px] text-muted">{labelOf(ROLES, user?.role)}</span>
        </span>
      </Dropdown.Trigger>
      <Dropdown.Popover placement="bottom end">
        <Dropdown.Menu>
          <Dropdown.Item
            id="signout"
            textValue="Sign out"
            onAction={() => {
              signOut()
              navigate('/login', { replace: true })
            }}
          >
            <span className="flex items-center gap-2">
              <IconLogout height={16} width={16} />
              Sign out
            </span>
          </Dropdown.Item>
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  )
}

export function AppShell() {
  const { user } = useAuth()
  const [isMobileNavOpen, setMobileNavOpen] = useState(false)
  const drawerRef = useRef(null)
  const location = useLocation()

  // Following a link inside the drawer should also put the drawer away.
  useEffect(() => {
    setMobileNavOpen(false)
  }, [location.pathname])

  /*
   * While the drawer is open it owns the screen: Escape closes it, the page
   * behind it stops scrolling — otherwise a drag on the veil scrolls the list
   * underneath instead of dismissing it — and focus is held inside.
   *
   * Without the trap, Tab walks straight out of an open drawer into the page
   * behind it, which for anyone using a keyboard or a screen reader means the
   * drawer is open but their focus is somewhere they cannot see. Focus also
   * returns to the button that opened it, so the tab order does not jump back
   * to the top of the document on close.
   */
  useEffect(() => {
    if (!isMobileNavOpen) return undefined

    const opener = document.activeElement
    const drawer = drawerRef.current
    const focusable = () =>
      [
        ...(drawer?.querySelectorAll(
          'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])',
        ) ?? []),
      ].filter((el) => el.offsetParent !== null)

    focusable()[0]?.focus()

    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        setMobileNavOpen(false)
        return
      }
      if (event.key !== 'Tab') return

      const items = focusable()
      if (items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      } else if (!drawer?.contains(document.activeElement)) {
        event.preventDefault()
        first.focus()
      }
    }

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', onKeyDown)

    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', onKeyDown)
      if (opener instanceof HTMLElement) opener.focus()
    }
  }, [isMobileNavOpen])

  return (
    <div className="app-canvas flex h-full">
      {/*
        Visible only once focused, which is the point: the first Tab on any page
        offers a jump past the whole sidebar instead of making a keyboard user
        walk it again.
      */}
      <a className="skip-link" href="#main">
        Skip to the page
      </a>
      <aside className="panel-glass hidden w-64 shrink-0 border-r border-border/70 lg:block">
        <SidebarContent />
      </aside>

      {isMobileNavOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="drawer-veil absolute inset-0 bg-backdrop"
            role="presentation"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside
            ref={drawerRef}
            aria-label="Navigation"
            aria-modal="true"
            className="drawer-panel relative border-r border-border bg-surface shadow-2xl"
            role="dialog"
          >
            <SidebarContent
              onClose={() => setMobileNavOpen(false)}
              onNavigate={() => setMobileNavOpen(false)}
            />
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="app-bar panel-glass sticky top-0 z-30 flex items-center gap-2 border-b border-border/70 px-3 py-2.5 sm:gap-3 sm:px-4">
          <Button
            aria-label="Open navigation"
            className="lg:hidden"
            isIconOnly
            size="sm"
            variant="ghost"
            onPress={() => setMobileNavOpen(true)}
          >
            <IconMenu height={18} width={18} />
          </Button>

          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="hidden text-sm text-muted sm:inline">Estate</span>
            <span className="hidden text-muted sm:inline">/</span>
            <span className="truncate text-sm font-medium">{pageTitle(location.pathname)}</span>
          </div>

          <Chip className="hidden md:inline-flex" color="accent" size="sm" variant="soft">
            {labelOf(ROLES, user?.role)}
          </Chip>
          <ThemeToggle />
          <Separator className="hidden h-6 sm:block" orientation="vertical" />
          <UserMenu />
        </header>

        {/*
          The scroller has no padding of its own: the page inside it carries the
          padding and stands at least full height, so a page can hand its spare
          room to one child (a scrolling card grid) without tall pages being
          squeezed to fit.
        */}
        <main className="app-main flex min-h-0 flex-1 flex-col overflow-y-auto" id="main" tabIndex={-1}>
          <div
            key={location.pathname}
            className="rise page-shell mx-auto flex w-full max-w-6xl flex-col gap-5 p-3 sm:gap-6 sm:p-6"
          >
            {/*
              Keyed by route: a page that failed must not stay failed after you
              navigate away from it.
            */}
            <ErrorBoundary key={location.pathname}>
              <Outlet />
            </ErrorBoundary>
          </div>
        </main>
      </div>
    </div>
  )
}

import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Bell, ChevronsLeft, ChevronsRight, HelpCircle, Menu, Search, UserRound, X } from 'lucide-react';
import { ADMIN_ROLE_LABELS, can } from '@platform/shared';
import { useAdmin } from '../auth/AuthContext';
import { NAV_GROUPS, crumbsFor } from './nav';

const SIDEBAR_KEY = 'platform.admin.sidebar.collapsed';

function readCollapsed(): boolean {
  try {
    const stored = localStorage.getItem(SIDEBAR_KEY);
    if (stored !== null) return stored === '1';
  } catch {
    /* ignore */
  }
  // First visit: start collapsed on tablet-sized screens.
  return window.innerWidth < 1024;
}

export function AppShell() {
  const { admin, signOut } = useAdmin();
  const [collapsed, setCollapsed] = useState<boolean>(readCollapsed);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();
  const crumbs = crumbsFor(pathname);
  const visibleNavGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => {
      if (item.to === '/admins') return can(admin.role, 'admins.view');
      if (item.to === '/roles') return can(admin.role, 'roles.view');
      return true;
    }),
  })).filter((group) => group.items.length > 0);

  useEffect(() => {
    setDrawerOpen(false);
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_KEY, collapsed ? '1' : '0');
    } catch {
      /* ignore */
    }
  }, [collapsed]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawerOpen(false);
        setMenuOpen(false);
      }
    };
    const onClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, []);

  const appClass = ['app', collapsed ? 'collapsed' : '', drawerOpen ? 'drawer-open' : '']
    .filter(Boolean)
    .join(' ');

  return (
    <div className={appClass}>
      <div className="scrim" onClick={() => setDrawerOpen(false)} aria-hidden="true" />

      <aside className="sidebar" aria-label="Main navigation">
        <div className="sidebar-head">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true" />
            <span className="brand-text">Vendor Platform</span>
          </div>
          <button
            type="button"
            className="icon-btn drawer-close"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close navigation"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="sidebar-nav">
          {visibleNavGroups.map((group) => (
            <div className="nav-group" key={group.title}>
              <div className="group-title">{group.title}</div>
              {group.items.map(({ label, to, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  title={label}
                  className={({ isActive }) => 'nav-item' + (isActive ? ' active' : '')}
                >
                  <Icon size={18} aria-hidden="true" />
                  <span className="nav-label">{label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidebar-foot">
          <NavLink to="/help" title="Help and support" className={({ isActive }) => 'nav-item' + (isActive ? ' active' : '')}>
            <HelpCircle size={18} aria-hidden="true" />
            <span className="nav-label">Help and support</span>
          </NavLink>
          <div className="admin-row">
            <span className="avatar" aria-hidden="true">
              <UserRound size={16} />
            </span>
            <div className="admin-info">
              <div className="admin-name">{admin.name}</div>
              <div className="admin-sub">{ADMIN_ROLE_LABELS[admin.role]}</div>
            </div>
            <button
              type="button"
              className="icon-btn collapse-btn"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {collapsed ? <ChevronsRight size={18} /> : <ChevronsLeft size={18} />}
            </button>
          </div>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <button
            type="button"
            className="icon-btn menu-btn"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open navigation"
          >
            <Menu size={20} />
          </button>

          <nav className="crumbs" aria-label="Breadcrumb">
            {crumbs.map((c, i) => (
              <span key={c + i} className={i === crumbs.length - 1 ? 'crumb current' : 'crumb'}>
                {i > 0 && <span className="crumb-sep">/</span>}
                {c}
              </span>
            ))}
          </nav>

          <div className="search">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              placeholder="Search (arrives in a later phase)"
              disabled
              aria-label="Global search, not available yet"
            />
          </div>

          <Link to="/notifications" className="icon-btn" aria-label="Notifications" title="Notifications">
            <Bell size={18} />
          </Link>

          <div className="profile" ref={menuRef}>
            <button
              type="button"
              className="icon-btn avatar-btn"
              onClick={() => setMenuOpen((o) => !o)}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label="Administrator menu"
            >
              <UserRound size={18} />
            </button>
            {menuOpen && (
              <div className="menu" role="menu">
                <div className="menu-note">
                  <strong>{admin.name}</strong>
                  <span>{admin.email}</span>
                </div>
                <Link role="menuitem" to="/settings/appearance" className="menu-item">
                  Appearance
                </Link>
                <Link role="menuitem" to="/settings/security" className="menu-item">
                  Security
                </Link>
                <Link role="menuitem" to="/help" className="menu-item">
                  Help and support
                </Link>
                <button type="button" role="menuitem" className="menu-item menu-button" onClick={signOut}>
                  Sign out
                </button>
              </div>
            )}
          </div>
        </header>

        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

import { useState, type ReactNode } from 'react';
import { AccountPanel } from './Account';
import { api, type Me } from './api';
import { Challenge1 } from './Challenge1';
import { Challenge2 } from './Challenge2';
import { Dashboard } from './Dashboard';
import { message } from './format';

type Page = 'dashboard' | 'challenge-1' | 'challenge-2' | 'vessels' | 'settings';

const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const Icons: Record<Page, ReactNode> = {
  dashboard: (
    <svg viewBox="0 0 20 20" aria-hidden="true" {...stroke}><rect x="3" y="3" width="6" height="6" rx="1.5" /><rect x="11" y="3" width="6" height="6" rx="1.5" /><rect x="3" y="11" width="6" height="6" rx="1.5" /><rect x="11" y="11" width="6" height="6" rx="1.5" /></svg>
  ),
  'challenge-1': (
    <svg viewBox="0 0 20 20" aria-hidden="true" {...stroke}><circle cx="10" cy="10" r="7" /><circle cx="10" cy="10" r="3" /><path d="M5 5l2.9 2.9M15 5l-2.9 2.9M5 15l2.9-2.9M15 15l-2.9-2.9" /></svg>
  ),
  'challenge-2': (
    <svg viewBox="0 0 20 20" aria-hidden="true" {...stroke}><path d="M10 2.5l6.5 2.5v4.6c0 4-2.8 6.9-6.5 7.9-3.7-1-6.5-3.9-6.5-7.9V5z" /><circle cx="10" cy="9.5" r="2.4" /><path d="M11.8 11.3l2 2" /></svg>
  ),
  vessels: (
    <svg viewBox="0 0 20 20" aria-hidden="true" {...stroke}><path d="M3 12h14l-2.2 4H5.2z" /><path d="M6 12V8h8v4M10 8V4" /></svg>
  ),
  settings: (
    <svg viewBox="0 0 20 20" aria-hidden="true" {...stroke}><circle cx="10" cy="10" r="2.6" /><path d="M10 2.5v2.2M10 15.3v2.2M2.5 10h2.2M15.3 10h2.2M4.7 4.7l1.6 1.6M13.7 13.7l1.6 1.6M4.7 15.3l1.6-1.6M13.7 6.3l1.6-1.6" /></svg>
  ),
};

const PAGES: { id: Page; name: string }[] = [
  { id: 'dashboard', name: 'Dashboard' },
  { id: 'challenge-1', name: 'Challenge 1 – Maritime Safety' },
  { id: 'challenge-2', name: 'Challenge 2 – Intelligence' },
  { id: 'vessels', name: 'Vessel History' },
];

/** The page named in the address, so a reload or a shared link opens the same one. */
export const pageOf = (hash: string): Page => {
  const id = hash.replace(/^#\/?/, '').split('/')[0];
  return [...PAGES.map((p) => p.id), 'settings'].includes(id) ? (id as Page) : 'dashboard';
};

function Logo() {
  return (
    <svg className="logo" viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="16" cy="16" r="15" fill="#2563eb" />
      <path d="M6 17c3-5 6.5-7 10-7s7 2 10 7c-3 4-6.5 6-10 6s-7-2-10-6z" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinejoin="round" />
      <circle cx="16" cy="16.5" r="3.2" fill="#fff" />
      <path d="M8 24.5c2.6-1.4 5.4-1.4 8 0s5.4 1.4 8 0" fill="none" stroke="#9fd8ff" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

/** The sidebar and the page it opens. */
export function Shell({ user, hash, onLogout }: { user: Me; hash: string; onLogout: () => void }) {
  const page = pageOf(hash);
  const [error, setError] = useState('');

  async function logout() {
    try {
      await api.logout();
      onLogout();
    } catch (e) {
      setError(message(e));
    }
  }

  const link = (id: Page, name: string) => (
    <a key={id} href={`#/${id}`} className="nav-item" aria-current={page === id ? 'page' : undefined}>
      {Icons[id]}
      <span>{name}</span>
    </a>
  );

  return (
    <div className="shell">
      <nav className="sidebar" aria-label="Pages">
        <a className="brand" href="#/dashboard">
          <Logo />
          <span>AIOceanEye</span>
        </a>
        <div className="nav-list">{PAGES.map((p) => link(p.id, p.name))}</div>
        <div className="nav-foot">
          {link('settings', 'Settings')}
          <div className="who">
            <span className="muted">Signed in as {user.username}</span>
            <button className="link" onClick={logout}>Sign out</button>
          </div>
          {error && <p className="error" role="alert">{error}</p>}
        </div>
      </nav>
      <div className="page-area">
        {page === 'dashboard' && <Dashboard key="dashboard" title="Dashboard" />}
        {page === 'vessels' && <Dashboard key="vessels" title="Vessel History" initialTab="ships" />}
        {page === 'challenge-1' && <Challenge1 />}
        {page === 'challenge-2' && <Challenge2 mmsi={Number(hash.split('/')[2]) || null} />}
        {page === 'settings' && (
          <div className="page">
            <header className="page-head">
              <div>
                <h1>Settings</h1>
                <p className="muted">Your password{user.role === 'ADMIN' ? ', and who can sign in' : ''}</p>
              </div>
            </header>
            <div className="settings">
              <AccountPanel me={user} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

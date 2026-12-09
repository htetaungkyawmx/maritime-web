import { useEffect, useState } from 'react';
import { api, ApiError, SESSION_EXPIRED } from './api';
import { Dashboard } from './Dashboard';
import { Login } from './Login';
import { ReportPage } from './ReportPage';

type Session = { state: 'loading' } | { state: 'out' } | { state: 'unreachable' } | { state: 'in'; user: string };

export default function App() {
  const [session, setSession] = useState<Session>({ state: 'loading' });
  const [hash, setHash] = useState(location.hash);

  useEffect(() => {
    api.me().then(
      (me) => setSession({ state: 'in', user: me.username }),
      (e) => setSession({ state: e instanceof ApiError && e.status === 401 ? 'out' : 'unreachable' }),
    );
    const expired = () => setSession({ state: 'out' });
    const moved = () => setHash(location.hash);
    window.addEventListener(SESSION_EXPIRED, expired);
    window.addEventListener('hashchange', moved);
    return () => {
      window.removeEventListener(SESSION_EXPIRED, expired);
      window.removeEventListener('hashchange', moved);
    };
  }, []);

  if (session.state === 'loading') return <p className="center">Loading…</p>;
  if (session.state === 'unreachable')
    return (
      <div className="center">
        <p>The server is not responding. Start maritime-api, then try again.</p>
        <button onClick={() => location.reload()}>Try again</button>
      </div>
    );
  if (session.state === 'out') return <Login onLogin={(user) => setSession({ state: 'in', user })} />;

  const report = hash.match(/^#report\/([0-9a-f-]{36})$/);
  if (report) return <ReportPage imageId={report[1]} />;
  return <Dashboard user={session.user} onLogout={() => setSession({ state: 'out' })} />;
}

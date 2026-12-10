import { useEffect, useState } from 'react';
import { api, ApiError, SESSION_EXPIRED, type Me } from './api';
import { Login } from './Login';
import { ReportPage } from './ReportPage';
import { Shell } from './Shell';
import { VesselReport } from './VesselReport';

type Session = { state: 'loading' } | { state: 'out' } | { state: 'unreachable' } | { state: 'in'; user: Me };

export default function App() {
  const [session, setSession] = useState<Session>({ state: 'loading' });
  const [hash, setHash] = useState(location.hash);

  useEffect(() => {
    api.me().then(
      (me) => setSession({ state: 'in', user: me }),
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
  const vesselReport = hash.match(/^#vessel-report\/(\d{1,9})$/);
  if (vesselReport) return <VesselReport mmsi={Number(vesselReport[1])} />;
  return <Shell user={session.user} hash={hash} onLogout={() => setSession({ state: 'out' })} />;
}

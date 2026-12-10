import { useEffect, useState, type FormEvent } from 'react';
import { api, type Me, type NewPassword, type Role, type UserAccount } from './api';
import { message, utc } from './format';

/** Everyone changes their own password here; admins also add, reset and remove users. */
export function AccountPanel({ me }: { me: Me }) {
  return (
    <div className="stack">
      <ChangePassword />
      {me.role === 'ADMIN' && <UsersAdmin me={me} />}
    </div>
  );
}

function ChangePassword() {
  const [state, setState] = useState<{ busy: boolean; error: string; done: boolean }>({ busy: false, error: '', done: false });

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const form = new FormData(formEl);
    const next = String(form.get('next'));
    if (next !== String(form.get('again'))) {
      setState({ busy: false, error: 'The two new passwords differ', done: false });
      return;
    }
    setState({ busy: true, error: '', done: false });
    try {
      await api.changePassword(String(form.get('current')), next);
      formEl.reset();
      setState({ busy: false, error: '', done: true });
    } catch (err) {
      setState({ busy: false, error: message(err), done: false });
    }
  }

  return (
    <form className="box stack" onSubmit={submit}>
      <h3>Change your password</h3>
      <label>
        Current password
        <input name="current" type="password" autoComplete="current-password" required />
      </label>
      <label>
        New password, 12 characters or more
        <input name="next" type="password" autoComplete="new-password" minLength={12} maxLength={200} required />
      </label>
      <label>
        New password again
        <input name="again" type="password" autoComplete="new-password" minLength={12} maxLength={200} required />
      </label>
      {state.error && <p className="error" role="alert">{state.error}</p>}
      {state.done && <p role="status">Password changed.</p>}
      <button className="primary" disabled={state.busy}>{state.busy ? 'Saving…' : 'Change password'}</button>
    </form>
  );
}

function UsersAdmin({ me }: { me: Me }) {
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [shown, setShown] = useState<NewPassword | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () => api.users().then(setUsers, (e) => setError(message(e)));
  useEffect(() => {
    load();
  }, []);

  async function run(action: () => Promise<NewPassword | void>) {
    setBusy(true);
    setError('');
    setShown(null);
    try {
      const result = await action();
      if (result) setShown(result);
      await load();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const form = new FormData(formEl);
    run(async () => {
      const added = await api.addUser(String(form.get('username')).trim(), String(form.get('role')) as Role);
      formEl.reset();
      return added;
    });
  }

  return (
    <section className="box stack">
      <h3>Users</h3>
      {shown && (
        <div className="box stack" role="status">
          <p>
            Password for <strong>{shown.username}</strong>, shown this once. Hand it over in person or by a channel you
            trust; they can change it under Account.
          </p>
          <p>
            <code>{shown.password}</code>{' '}
            <button className="link" type="button" onClick={() => navigator.clipboard?.writeText(shown.password)}>Copy</button>
          </p>
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <table>
        <thead>
          <tr><th>User</th><th>Role</th><th>Added</th><th /></tr>
        </thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.username}>
              <td>{u.username}</td>
              <td>{u.role === 'ADMIN' ? 'Admin' : 'Operator'}</td>
              <td>{utc(u.createdAt)}</td>
              <td>
                {u.username === me.username ? (
                  <span className="muted">You</span>
                ) : (
                  <>
                    <button className="link" disabled={busy} onClick={() => run(() => api.resetPassword(u.username))}>
                      New password
                    </button>{' '}
                    <button
                      className="link"
                      disabled={busy}
                      onClick={() => window.confirm(`Remove ${u.username}? They are signed out at once.`) && run(() => api.removeUser(u.username))}
                    >
                      Remove
                    </button>
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <form className="stack" onSubmit={add}>
        <h4>Add a user</h4>
        <label>
          Username
          <input name="username" required pattern="[a-z0-9][a-z0-9._\-]{2,39}" title="3 to 40 small letters, digits, dots, dashes or underscores" autoComplete="off" />
        </label>
        <label>
          Role
          <select name="role" defaultValue="OPERATOR">
            <option value="OPERATOR">Operator: uses the dashboard</option>
            <option value="ADMIN">Admin: also adds and removes users</option>
          </select>
        </label>
        <button className="primary" disabled={busy}>Add user</button>
      </form>
    </section>
  );
}

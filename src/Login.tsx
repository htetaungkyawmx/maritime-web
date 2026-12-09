import { useState, type FormEvent } from 'react';
import { api, ApiError } from './api';
import { message } from './format';

export function Login({ onLogin }: { onLogin: (user: string) => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      onLogin((await api.login(String(form.get('username')), String(form.get('password')))).username);
    } catch (err) {
      setError(err instanceof ApiError && err.status === 401 ? 'Wrong username or password' : message(err));
      setBusy(false);
    }
  }

  return (
    <form className="login" onSubmit={submit}>
      <h1>Maritime Safety</h1>
      <label>
        Username
        <input name="username" autoComplete="username" required autoFocus />
      </label>
      <label>
        Password
        <input name="password" type="password" autoComplete="current-password" required />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
    </form>
  );
}

import { useState, type FormEvent } from 'react';
import { api } from './api';
import { message } from './format';

/** Finds a specific object in one image, from words or example pictures. */
export function SearchForm({ imageId, onDone }: { imageId: string; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const element = e.currentTarget;
    const form = new FormData(element);
    form.set('imageId', imageId);
    setBusy(true);
    setError('');
    try {
      await api.finished(await api.search(form));
      element.reset();
      onDone();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="stack box" onSubmit={submit}>
      <label>
        Find an object in this image
        <input name="text" placeholder="e.g. red container" maxLength={200} />
      </label>
      <label>
        Or example pictures (up to 5)
        <input name="references" type="file" accept=".tif,.tiff,.png,.jpg,.jpeg" multiple />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button disabled={busy}>{busy ? 'Searching…' : 'Search'}</button>
    </form>
  );
}

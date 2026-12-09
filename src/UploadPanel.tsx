import { useState, type FormEvent } from 'react';
import { api } from './api';
import { message } from './format';

export function UploadPanel({ onDone }: { onDone: (imageId: string) => void }) {
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    form.set('capturedAt', form.get('capturedAt') + ':00Z'); // the field is labelled UTC
    setError('');
    try {
      setProgress('Uploading…');
      const image = await api.upload(form);
      setProgress('Analysing…');
      await api.finished(await api.analyse(image.id));
      onDone(image.id);
    } catch (err) {
      setError(message(err));
    } finally {
      setProgress('');
    }
  }

  return (
    <form className="stack" onSubmit={submit}>
      <label>
        Satellite image
        <input name="file" type="file" accept=".tif,.tiff,.png,.jpg,.jpeg" required />
      </label>
      <label>
        Sensor
        <select name="sensor" defaultValue="SAR">
          <option value="EO">Optical (EO)</option>
          <option value="SAR">Radar (SAR)</option>
          <option value="THERMAL">Thermal</option>
        </select>
      </label>
      <label>
        Captured at (UTC)
        <input name="capturedAt" type="datetime-local" defaultValue={new Date().toISOString().slice(0, 16)} required />
      </label>
      <label>
        Provider (optional)
        <input name="provider" placeholder="Sentinel-1" />
      </label>
      <details>
        <summary>Location</summary>
        <p className="hint">Leave empty for GeoTIFF files. They carry their own location.</p>
        <div className="grid2">
          <label>West (longitude)<input name="minLon" type="number" step="any" min="-180" max="180" /></label>
          <label>East (longitude)<input name="maxLon" type="number" step="any" min="-180" max="180" /></label>
          <label>South (latitude)<input name="minLat" type="number" step="any" min="-90" max="90" /></label>
          <label>North (latitude)<input name="maxLat" type="number" step="any" min="-90" max="90" /></label>
        </div>
      </details>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={!!progress}>{progress || 'Upload and analyse'}</button>
    </form>
  );
}

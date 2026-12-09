import { useState } from 'react';
import { kind } from './kinds';

/** Raise when the server draws close-ups differently: browsers keep them for an hour. */
const DRAWING = 3;

/** The satellite picture around a detection, cut out by the server, with corner marks in the kind's map colour. */
export const closeUpUrl = (detectionId: string, label: string, size: number) =>
  `/api/v1/detections/${detectionId}/closeup?size=${size}&color=${kind(label).color.slice(1)}&v=${DRAWING}`;

/** A small close-up for lists; the kind's icon stands in when the picture cannot be read. */
export function Thumb({ id, label }: { id: string; label: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <span className="thumb none" aria-hidden="true">{kind(label).icon}</span>;
  return <img className="thumb" src={closeUpUrl(id, label, 128)} alt="" width={52} height={52} loading="lazy" onError={() => setFailed(true)} />;
}

/** A large close-up to check by eye before confirming; opens full size in a new tab. Hidden if none can be made. */
export function CloseUpFigure({ id, label, size = 480, caption = true }: { id: string; label: string; size?: number; caption?: boolean }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  const name = kind(label).name.toLowerCase();
  return (
    <figure className="closeup">
      <a href={closeUpUrl(id, label, 640)} target="_blank" rel="noreferrer" title="Open full size">
        <img src={closeUpUrl(id, label, size)} alt={`Satellite picture around the ${name}`} onError={() => setFailed(true)} />
      </a>
      {caption && <figcaption className="muted">Satellite picture around the {name}, contrast stretched. Check it by eye before you confirm.</figcaption>}
    </figure>
  );
}

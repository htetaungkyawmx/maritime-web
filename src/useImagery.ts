import { useCallback, useEffect, useRef, useState } from 'react';
import { api, type AisCheck, type Detection, type Drift, type SatImage } from './api';

/** The pictures, what was found in the one chosen (or in all of them), and each shown picture checked against AIS. */
export function useImagery(fail: (e: unknown) => void) {
  const [images, setImages] = useState<SatImage[]>([]);
  const [imageId, setImageId] = useState(''); // empty = all images
  const [detections, setDetections] = useState<Detection[]>([]);
  const [checks, setChecks] = useState<AisCheck[]>([]);

  // Answers can arrive out of order when the user switches quickly: only the newest may be shown.
  const latestLoad = useRef(0);
  const load = useCallback(async () => {
    const mine = ++latestLoad.current;
    try {
      const [newImages, newDetections] = await Promise.all([api.images(), api.detections(imageId)]);
      if (mine !== latestLoad.current) return;
      setImages(newImages);
      setDetections(newDetections);
      const shown = imageId ? [imageId] : [...new Set(newDetections.map((d) => d.properties.imageId))];
      const newChecks = await Promise.all(shown.map((id) => api.aisCheck(id).catch(() => null)));
      if (mine !== latestLoad.current) return;
      setChecks(newChecks.filter((c): c is AisCheck => c !== null));
    } catch (e) {
      fail(e);
    }
  }, [imageId, fail]);

  useEffect(() => {
    load();
  }, [load]);

  return { images, imageId, setImageId, detections, checks, load };
}

/** The object open in the side panel, with its newest drift prediction and the hour of it shown. */
export function useSelection(fail: (e: unknown) => void) {
  const [selected, setSelected] = useState<Detection | null>(null);
  const [drift, setDrift] = useState<Drift | null>(null);
  const [hour, setHour] = useState(0);

  const selectedId = useRef('');
  const showDrift = useCallback((d: Drift) => {
    setDrift(d);
    setHour(d.hours);
  }, []);
  const select = useCallback(
    (d: Detection | null) => {
      selectedId.current = d?.id ?? '';
      setSelected(d);
      setDrift(null);
      if (d)
        api.driftHistory(d.id).then((history) => {
          if (selectedId.current === d.id && history[0]) showDrift(history[0]);
        }, fail);
    },
    [fail, showDrift],
  );

  return { selected, setSelected, select, drift, showDrift, hour, setHour };
}

import { useEffect, useRef, useState } from 'react';
import type { Alert } from './api';

/** Live alerts. Reconnects by itself; onConnect lets the page fetch whatever it missed while offline. */
export function useAlertStream(onAlert: (a: Alert) => void, onConnect: () => void) {
  const [connected, setConnected] = useState(false);
  const handlers = useRef({ onAlert, onConnect });
  useEffect(() => {
    handlers.current = { onAlert, onConnect };
  });

  useEffect(() => {
    let socket: WebSocket;
    let retry: number | undefined;
    let stopped = false;

    function connect() {
      socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/alerts`);
      socket.onopen = () => {
        if (stopped) return socket.close();
        setConnected(true);
        handlers.current.onConnect();
      };
      socket.onmessage = (e) => !stopped && handlers.current.onAlert(JSON.parse(e.data));
      socket.onclose = () => {
        if (stopped) return;
        setConnected(false);
        retry = window.setTimeout(connect, 3000);
      };
    }

    connect();
    return () => {
      stopped = true;
      window.clearTimeout(retry);
      if (socket.readyState === WebSocket.OPEN) socket.close();
    };
  }, []);

  return connected;
}

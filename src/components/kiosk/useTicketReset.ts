import { useState, useEffect } from 'react';

export function useTicketReset(onStartOver: () => void) {
  const [deadline, setDeadline] = useState(() => Date.now() + 30000);
  const [countdown, setCountdown] = useState(30);
  const [extensions, setExtensions] = useState(0);
  const extendTime = () => {
    setCountdown(30);
    setDeadline(Date.now() + 30000);
  };

  useEffect(() => {
    const refresh = setInterval(() => setCountdown(Math.max(0, Math.ceil((deadline - Date.now()) / 1000))), 1000);
    const reset = setTimeout(onStartOver, Math.max(0, deadline - Date.now()));
    return () => { clearInterval(refresh); clearTimeout(reset); };
  }, [deadline, onStartOver]);

  const requestMoreTime = () => { extendTime(); setExtensions(count => count + 1); };
  return { countdown, extensions, extendTime, requestMoreTime };
}

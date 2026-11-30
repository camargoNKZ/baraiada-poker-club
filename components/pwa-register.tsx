'use client';

import { useEffect } from 'react';

// Registra o service worker do app instalável (só em produção).
export function PwaRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    // updateViaCache 'none' + update(): o iPhone pega na hora a versão nova do service worker (é ela que recebe as notificações).
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then((registration) => registration.update()).catch(() => undefined);
  }, []);
  return null;
}

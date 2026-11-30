'use client';

import { Bell, BellOff, BellRing, Smartphone } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

type Status = 'unsupported' | 'install' | 'off' | 'on' | 'denied' | 'busy';
const HEARTBEAT_MS = 5 * 60 * 1000;

function keyBytes(base64: string) {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

async function publicKey() {
  const response = await fetch('/api/push/key', { cache: 'no-store' });
  const data = await response.json() as { publicKey?: string };
  if (!data.publicKey) throw new Error('sem chave');
  return data.publicKey;
}

async function save(subscription: PushSubscription, context: 'painel' | 'app') {
  await fetch('/api/push/subscribe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ subscription: subscription.toJSON(), context }) });
}

// "Avisar no celular": notificação a cada troca de nível, mesmo com o app fechado ou a tela bloqueada.
// Quem abre o painel renova a inscrição; recebem os avisos os aparelhos que abriram o painel nas últimas 12 horas.
// context 'painel': também recebe os avisos de troca de nível (painel aberto). 'app': só os avisos da pessoa (solicitações e pagamentos).
export function PushToggle({ context = 'painel', label = 'Avisar no celular' }: { context?: 'painel' | 'app'; label?: string } = {}) {
  const [status, setStatus] = useState<Status>('off');
  const [help, setHelp] = useState(false);
  const [note, setNote] = useState('');

  const current = useCallback(async () => {
    const registration = await navigator.serviceWorker.ready;
    return registration.pushManager.getSubscription();
  }, []);

  useEffect(() => {
    const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    if (!supported) { setStatus(isIOS() && !isStandalone() ? 'install' : 'unsupported'); return; }
    if (Notification.permission === 'denied') { setStatus('denied'); return; }
    let timer: number | undefined;
    void current().then((subscription) => {
      if (!subscription || Notification.permission !== 'granted') return;
      setStatus('on');
      void save(subscription, context);
      timer = window.setInterval(() => void save(subscription, context), HEARTBEAT_MS);
    }).catch(() => undefined);
    return () => window.clearInterval(timer);
  }, [current, context]);

  async function enable() {
    setStatus('busy');
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') { setStatus(permission === 'denied' ? 'denied' : 'off'); return; }
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription()
        ?? await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(await publicKey()) });
      await save(subscription, context);
      setStatus('on');
    } catch { setStatus('off'); }
  }

  async function test() {
    setNote('Enviando…');
    try {
      const subscription = await current();
      if (!subscription) { setNote('Avisos desligados neste aparelho. Ligue de novo.'); setStatus('off'); return; }
      await save(subscription, context);
      const response = await fetch('/api/push/test', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: subscription.endpoint }) });
      const data = await response.json() as { error?: string };
      setNote(response.ok ? 'Enviado! Bloqueie a tela ou saia do app: o aviso deve chegar em alguns segundos.' : data.error || 'Não foi possível enviar.');
    } catch { setNote('Erro de conexão.'); }
  }

  async function disable() {
    setStatus('busy');
    try {
      const subscription = await current();
      if (subscription) {
        await fetch('/api/push/subscribe', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: subscription.endpoint }) });
        await subscription.unsubscribe();
      }
    } finally { setStatus('off'); }
  }

  const base = 'flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold';
  if (status === 'unsupported') return null;
  if (status === 'install') return (
    <span className="relative">
      <button type="button" onClick={() => setHelp((v) => !v)} className={`${base} border-white/10 text-[#a48e6a] hover:text-[#f0e1b5]`}><Smartphone className="size-4" /> Avisos no iPhone</button>
      {help && <span className="absolute right-0 top-11 z-30 w-64 rounded-xl border border-[#c9a45a]/30 bg-[#15100c] p-3 text-[11px] font-normal leading-relaxed text-[#f0e1b5] shadow-xl">No iPhone, os avisos com a tela bloqueada só funcionam com o app instalado: toque em <strong>Compartilhar</strong> → <strong>Adicionar à Tela de Início</strong>, abra o painel pelo ícone e toque em “Avisar no celular”.</span>}
    </span>
  );
  if (status === 'denied') return <span title="As notificações foram bloqueadas nas configurações do navegador" className={`${base} border-white/10 text-[#8b7352]`}><BellOff className="size-4" /> Avisos bloqueados</span>;
  if (status === 'on') return (
    <span className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={() => void disable()} title="Toque para desligar" className={`${base} border-[#65d19e]/40 bg-[#65d19e]/10 text-[#8fdcb5]`}><BellRing className="size-4" /> Avisos ligados</button>
      <button type="button" onClick={() => void test()} className={`${base} border-white/10 text-[#a48e6a] hover:text-[#f0e1b5]`}>Testar aviso</button>
      {note && <span className="w-full text-[11px] text-[#d7b66a]">{note}</span>}
    </span>
  );
  return <button type="button" disabled={status === 'busy'} onClick={() => void enable()} className={`${base} border-[#c9a45a]/40 bg-[#c9a45a]/10 text-[#f0e1b5] hover:bg-[#c9a45a]/20 disabled:opacity-60`}><Bell className="size-4" /> {label}</button>;
}

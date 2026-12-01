'use client';

import { Check, Coins, FileText, Inbox, Wallet, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLiveRefresh } from '@/hooks/use-live-refresh';
import { chipsFor } from '@/components/chips-delivery-panel';
import { buildStack, DEFAULT_CHIPS } from '@/lib/chips';
import { topSpenderState } from '@/lib/top-spender';
import type { FinancialTransaction, Player, Tournament } from '@/lib/tournament';

type PlayerRequest = { id: number; kind: string; quantity: number; withBonus?: boolean; mine?: boolean; note: string; status: string; requestedAt: number; playerName: string; playerNickname: string };
type Claim = { id: number; playerName: string; amount: number; method: string; note: string; status: string; createdAt: number; receiptUrl: string | null };
type Item =
  | { type: 'request'; at: number; key: string; data: PlayerRequest }
  | { type: 'claim'; at: number; key: string; data: Claim }
  | { type: 'chips'; at: number; key: string; data: { playerId: number; ids: number[]; chips: number; labels: string } }
  | { type: 'top'; at: number; key: string; data: { ids: number[]; chips: number } };

const fmt = (n: number) => n.toLocaleString('pt-BR');
const money = (cents: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
const ago = (ms: number) => { const m = Math.max(0, Math.round((Date.now() - ms) / 60000)); return m < 1 ? 'agora' : m < 60 ? `há ${m} min` : `há ${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`; };
const KIND: Record<string, string> = { register: 'Inscrição', entry: 'Entrada', reentry: 'Reentrada', addon: 'Add-on', bonus: 'Bônus buy-in' };
const reqLabel = (r: PlayerRequest) => `${KIND[r.kind] ?? r.kind}${r.quantity > 1 && (r.kind === 'entry' || r.kind === 'reentry') ? ' dupla' : ''}${r.withBonus ? ' + bônus' : ''}`;
const TAG = {
  request: { label: 'Aprovar', className: 'bg-[#e3c578]/15 text-[#e3c578]' },
  claim: { label: 'Pagamento', className: 'bg-[#8fb8e8]/15 text-[#a9c8ee]' },
  chips: { label: 'Fichas', className: 'bg-[#65d19e]/15 text-[#65d19e]' },
  top: { label: 'Prêmio', className: 'bg-[#65d19e]/15 text-[#65d19e]' },
};

// Fila única do Financeiro: pedidos a aprovar, pagamentos informados e fichas a entregar, do mais antigo ao mais novo,
// cada um com o botão da ação. Os painéis completos (com histórico) ficam abaixo, recolhidos.
export function PendingQueue({ tournament, players, transactions, saving, onDeliver, onTopSpender }: {
  tournament: Tournament; players: Player[]; transactions: FinancialTransaction[]; saving: boolean;
  onDeliver: (transactionId: number, delivered: boolean) => Promise<boolean>;
  onTopSpender: (playerIds: number[], delivered: boolean) => Promise<boolean>;
}) {
  const [requests, setRequests] = useState<PlayerRequest[]>([]);
  const [claims, setClaims] = useState<Claim[]>([]);
  const [chipValues, setChipValues] = useState<number[]>(DEFAULT_CHIPS);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    try {
      const [r, c] = await Promise.all([fetch('/api/admin/requests', { cache: 'no-store' }).then((x) => x.json()), fetch('/api/payment-claims', { cache: 'no-store' }).then((x) => x.json())]) as [{ requests?: PlayerRequest[] }, { claims?: Claim[] }];
      setRequests(r.requests ?? []); setClaims(c.claims ?? []);
    } catch { /* a próxima atualização tenta de novo */ }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  useLiveRefresh(refresh);
  useEffect(() => { void fetch('/api/settings/chips', { cache: 'no-store' }).then((r) => r.json()).then((d: { chips?: number[] }) => { if (d.chips?.length) setChipValues(d.chips); }).catch(() => undefined); }, []);

  const nick = useCallback((id: number) => { const p = players.find((x) => x.id === id); return p ? (p.nickname || p.name) : '—'; }, [players]);
  const items = useMemo(() => {
    const list: Item[] = [];
    for (const r of requests) if (r.status === 'pending') list.push({ type: 'request', at: r.requestedAt, key: `r${r.id}`, data: r });
    for (const c of claims) if (c.status === 'pending') list.push({ type: 'claim', at: c.createdAt, key: `c${c.id}`, data: c });
    const groups = new Map<number, { playerId: number; ids: number[]; chips: number; labels: string[]; at: number }>();
    for (const t of transactions) {
      if (t.voidedAt || t.kind === 'payment' || t.chipsDeliveredAt) continue;
      const g = groups.get(t.playerId) ?? { playerId: t.playerId, ids: [], chips: 0, labels: [], at: t.createdAt };
      g.ids.push(t.id); g.chips += chipsFor(t, tournament); g.labels.push(`${KIND[t.kind] ?? t.kind}${t.timeChip ? ' + time chip' : ''}`); g.at = Math.min(g.at, t.createdAt);
      groups.set(t.playerId, g);
    }
    for (const g of groups.values()) list.push({ type: 'chips', at: g.at, key: `f${g.playerId}`, data: { playerId: g.playerId, ids: g.ids, chips: g.chips, labels: g.labels.join(' + ') } });
    const top = topSpenderState(tournament, players, transactions);
    if (top?.ready && !top.delivered) list.push({ type: 'top', at: Date.now(), key: 'top', data: { ids: top.ids, chips: top.chips } });
    return list.sort((a, b) => a.at - b.at);
  }, [requests, claims, transactions, tournament, players]);

  async function run(key: string, action: () => Promise<string | null>) {
    setBusy(key); setError('');
    try { const problem = await action(); if (problem) setError(problem); await refresh(); } finally { setBusy(''); }
  }
  const post = async (url: string, body: Record<string, unknown>) => {
    const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const data = await response.json().catch(() => ({})) as { error?: string };
    return response.ok ? null : (data.error || 'Não foi possível concluir.');
  };

  const btn = 'inline-flex h-10 items-center justify-center gap-1.5 rounded-lg px-4 text-sm font-bold disabled:opacity-50';
  return (
    <section className="panel mb-4 rounded-[22px] border border-[#d7b66a]/30">
      <div className="flex items-center gap-2 border-b border-white/8 p-5 sm:p-6"><Inbox className="size-4 text-[#d7b66a]" /><h2 className="text-lg font-semibold text-white">Pendências {items.length > 0 && <span className="ml-1 text-[#e3c578]">({items.length})</span>}</h2><p className="ml-auto hidden text-xs text-[#718a81] sm:block">Do mais antigo ao mais novo</p></div>
      {error && <p className="mx-5 mt-4 rounded-xl border border-[#d88383]/25 bg-[#d88383]/10 px-4 py-3 text-sm text-[#e5a0a0] sm:mx-6">{error}</p>}
      <div className="divide-y divide-white/6">
        {items.map((item) => {
          const disabled = saving || busy === item.key;
          let who = '', what = '', detail = '', actions: React.ReactNode = null;
          if (item.type === 'request') {
            const r = item.data; who = r.playerNickname || r.playerName; what = reqLabel(r); detail = r.note ? `“${r.note}”` : '';
            actions = r.mine ? <span className="text-xs font-semibold text-[#e3c578]">Seu pedido · outra pessoa aprova</span> : <>
              <button type="button" disabled={disabled} onClick={() => void run(item.key, () => post('/api/admin/requests', { requestId: r.id, action: 'reject' }))} className={`${btn} border border-[#d88383]/30 text-[#e5a0a0] hover:bg-[#d88383]/10`}><X className="size-4" /> Recusar</button>
              <button type="button" disabled={disabled} onClick={() => void run(item.key, () => post('/api/admin/requests', { requestId: r.id, action: 'approve' }))} className={`${btn} bg-[#d7b66a] text-[#14251e] hover:bg-[#e5c779]`}><Check className="size-4" /> Aprovar</button></>;
          } else if (item.type === 'claim') {
            const c = item.data; who = c.playerName; what = `Já pagou ${money(c.amount)}`; detail = [c.method, c.note && `“${c.note}”`].filter(Boolean).join(' · ');
            actions = <>
              {c.receiptUrl && <a href={c.receiptUrl} target="_blank" rel="noreferrer" className={`${btn} border border-white/10 font-semibold text-[#c7d2cd] hover:bg-white/5`}><FileText className="size-4" /> Comprovante</a>}
              <button type="button" disabled={disabled} onClick={() => void run(item.key, () => post('/api/payment-claims/resolve', { claimId: c.id, action: 'reject' }))} className={`${btn} border border-[#d88383]/30 text-[#e5a0a0] hover:bg-[#d88383]/10`}><X className="size-4" /> Recusar</button>
              <button type="button" disabled={disabled} onClick={() => void run(item.key, () => post('/api/payment-claims/resolve', { claimId: c.id, action: 'confirm' }))} className={`${btn} bg-[#65d19e] text-[#062b16] hover:bg-[#7fe0b0]`}><Wallet className="size-4" /> Confirmar</button></>;
          } else if (item.type === 'chips') {
            const f = item.data; who = nick(f.playerId); what = `${fmt(f.chips)} fichas · ${f.labels}`;
            detail = buildStack(f.chips, chipValues).chips.map((c) => `${c.count} × ${fmt(c.value)}`).join(' · ');
            actions = <button type="button" disabled={disabled} onClick={() => void run(item.key, async () => { for (const id of f.ids) { if (!(await onDeliver(id, true))) return 'Não foi possível marcar a entrega.'; } return null; })} className={`${btn} bg-[#65d19e] text-[#062b16] hover:bg-[#7fe0b0]`}><Coins className="size-4" /> Entregue</button>;
          } else {
            const t = item.data; who = t.ids.map(nick).join(', '); what = `💰 Maior investimento · ${fmt(t.chips)} fichas${t.ids.length > 1 ? ' cada' : ''}`;
            actions = <button type="button" disabled={disabled} onClick={() => void run(item.key, async () => ((await onTopSpender(t.ids, true)) ? null : 'Não foi possível marcar a entrega.'))} className={`${btn} bg-[#65d19e] text-[#062b16] hover:bg-[#7fe0b0]`}><Coins className="size-4" /> Entregue</button>;
          }
          return <div key={item.key} className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:px-6">
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2"><span className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-[.1em] ${TAG[item.type].className}`}>{TAG[item.type].label}</span><span className="text-base font-semibold text-white">{who}</span><span className="text-xs text-[#789087]">{item.type === 'top' ? '' : ago(item.at)}</span></p>
              <p className="mt-0.5 text-sm font-semibold text-[#e3c578]">{what}</p>
              {detail && <p className="mt-0.5 text-xs text-[#8da79e]">{detail}</p>}
            </div>
            <div className="flex flex-wrap gap-2">{actions}</div>
          </div>;
        })}
        {!items.length && <p className="px-6 py-10 text-center text-sm text-[#60786f]">Tudo em dia: nada pendente. ✓</p>}
      </div>
    </section>
  );
}

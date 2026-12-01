'use client';

import { Check, Coins, Undo2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { buildStack, DEFAULT_CHIPS } from '@/lib/chips';
import { topSpenderState } from '@/lib/top-spender';
import type { FinancialTransaction, Player, Tournament } from '@/lib/tournament';

const fmt = (n: number) => n.toLocaleString('pt-BR');
const ago = (ms: number) => { const m = Math.max(0, Math.round((Date.now() - ms) / 60000)); return m < 1 ? 'agora' : m < 60 ? `há ${m} min` : `há ${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`; };
const LABEL: Record<string, string> = { entry: 'Entrada', reentry: 'Reentrada', addon: 'Add-on', bonus: 'Bônus buy-in' };

// Fichas que cada compra dá, pela configuração do torneio (entrada = stack; reentrada = stack da reentrada).
export function chipsFor(tx: Pick<FinancialTransaction, 'kind' | 'quantity' | 'timeChip'>, t: Tournament) {
  const qty = Math.max(1, tx.quantity || 1);
  if (tx.kind === 'entry') return (t.startingStack ?? 0) * qty + (tx.timeChip ?? 0);
  if (tx.kind === 'reentry') return (t.reentryChips || t.startingStack || 0) * qty;
  if (tx.kind === 'addon') return (t.addonChips ?? 0) * qty;
  if (tx.kind === 'bonus') return t.bonusChips ?? 0;
  return 0;
}

// Entrega de fichas (aba Ao vivo, Financeiro): o que cada jogador ainda tem para receber, compra por compra.
export function ChipsDeliveryPanel({ tournament, players, transactions, saving, onDeliver, onTopSpender }: {
  tournament: Tournament; players: Player[]; transactions: FinancialTransaction[]; saving: boolean;
  onDeliver: (transactionId: number, delivered: boolean) => Promise<boolean>;
  onTopSpender?: (playerIds: number[], delivered: boolean) => Promise<boolean>;
}) {
  const [chips, setChips] = useState<number[]>(DEFAULT_CHIPS);
  const [showDone, setShowDone] = useState(false);
  useEffect(() => { void fetch('/api/settings/chips', { cache: 'no-store' }).then((r) => r.json()).then((d: { chips?: number[] }) => { if (d.chips?.length) setChips(d.chips); }).catch(() => undefined); }, []);

  const byId = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const nick = (id: number) => { const p = byId.get(id); return p ? (p.nickname || p.name) : '—'; };
  const purchases = transactions.filter((t) => !t.voidedAt && t.kind !== 'payment').map((t) => ({ ...t, chips: chipsFor(t, tournament) }));
  const pending = purchases.filter((t) => !t.chipsDeliveredAt).sort((a, b) => a.createdAt - b.createdAt);
  // Compras ainda não entregues do mesmo jogador viram um único pedido (soma das fichas).
  const groups = Array.from(pending.reduce((map, t) => {
    const g = map.get(t.playerId) ?? { playerId: t.playerId, items: [] as typeof pending, chips: 0, createdAt: t.createdAt };
    g.items.push(t); g.chips += t.chips; return map.set(t.playerId, g);
  }, new Map<number, { playerId: number; items: typeof pending; chips: number; createdAt: number }>()).values());
  const deliverGroup = async (ids: number[]) => { for (const id of ids) { if (!(await onDeliver(id, true))) break; } };
  const done = purchases.filter((t) => t.chipsDeliveredAt).sort((a, b) => (b.chipsDeliveredAt ?? 0) - (a.chipsDeliveredAt ?? 0));
  const summary = Array.from(purchases.reduce((map, t) => {
    const row = map.get(t.playerId) ?? { playerId: t.playerId, bought: 0, delivered: 0 };
    row.bought += t.chips; if (t.chipsDeliveredAt) row.delivered += t.chips;
    return map.set(t.playerId, row);
  }, new Map<number, { playerId: number; bought: number; delivered: number }>()).values()).sort((a, b) => (b.bought - b.delivered) - (a.bought - a.delivered) || nick(a.playerId).localeCompare(nick(b.playerId)));
  const top = topSpenderState(tournament, players, transactions);
  const missingConfig = !tournament.startingStack;

  return (
    <section className="panel mb-4 rounded-[22px] border border-[#d7b66a]/25">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 p-5 sm:p-6">
        <div><div className="flex items-center gap-2"><Coins className="size-4 text-[#d7b66a]" /><h2 className="text-lg font-semibold text-white">Entrega de fichas {groups.length > 0 && <span className="ml-1 text-[#e3c578]">({groups.length})</span>}</h2></div><p className="mt-1 text-xs text-[#718a81]">Cada compra aprovada aparece aqui até as fichas serem entregues ao jogador.</p></div>
        {missingConfig && <p className="text-xs text-[#e5a0a0]">Defina o stack em Configuração → Fichas para calcular as fichas.</p>}
      </div>
      <div className="divide-y divide-white/6">
        {groups.map((g) => {
          const built = buildStack(g.chips, chips);
          const labels = g.items.map((t) => `${LABEL[t.kind] ?? t.kind}${t.quantity > 1 ? ' dupla' : ''}${t.timeChip ? ` (+${fmt(t.timeChip)} time chip)` : ''}`).join(' + ');
          return <div key={g.playerId} className="flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center sm:px-6">
            <div className="min-w-0 flex-1">
              <p className="text-base font-semibold text-white">{nick(g.playerId)} <span className="ml-1 text-sm font-normal text-[#c7ae7e]">{labels} · {ago(g.createdAt)}</span></p>
              <p className="mt-0.5 font-mono text-lg font-bold text-[#e3c578]">{g.chips ? `${fmt(g.chips)} fichas` : '— fichas'}</p>
              {built.chips.length > 0 && <p className="mt-0.5 text-xs text-[#8da79e]">{built.chips.map((c) => `${c.count} × ${fmt(c.value)}`).join(' · ')}</p>}
            </div>
            <button type="button" disabled={saving} onClick={() => void deliverGroup(g.items.map((t) => t.id))} className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[#65d19e] px-5 text-sm font-bold text-[#062b16] hover:bg-[#7fe0b0] disabled:opacity-50"><Check className="size-4" /> Entregue</button>
          </div>;
        })}
        {top?.ready && !top.delivered && onTopSpender && <div className="flex flex-col gap-2 bg-[#65d19e]/6 px-5 py-3 sm:flex-row sm:items-center sm:px-6">
          <div className="min-w-0 flex-1">
            <p className="text-base font-semibold text-white">{top.ids.map(nick).join(', ')} <span className="ml-1 text-sm font-normal text-[#c7ae7e]">💰 Prêmio do maior investimento · gastou R$ {(top.amount / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span></p>
            <p className="mt-0.5 font-mono text-lg font-bold text-[#e3c578]">{fmt(top.chips)} fichas{top.ids.length > 1 ? ' para cada' : ''}</p>
          </div>
          <button type="button" disabled={saving} onClick={() => void onTopSpender(top.ids, true)} className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[#65d19e] px-5 text-sm font-bold text-[#062b16] hover:bg-[#7fe0b0] disabled:opacity-50"><Check className="size-4" /> Entregue</button>
        </div>}
        {top && !top.ready && !top.delivered && <p className="px-5 py-2 text-xs text-[#8da79e] sm:px-6">💰 Prêmio do maior investimento ({fmt(top.chips)} fichas): liberado no intervalo, quando todos tiverem pago.</p>}
        {top?.delivered && onTopSpender && <p className="flex items-center gap-2 px-5 py-2 text-xs text-[#8da79e] sm:px-6">💰 Prêmio do maior investimento entregue a {top.ids.map(nick).join(', ')}.<button type="button" disabled={saving} onClick={() => void onTopSpender([], false)} className="inline-flex items-center gap-1 text-[#a48e6a] underline hover:text-white"><Undo2 className="size-3" /> desfazer</button></p>}
        {!pending.length && <p className="px-6 py-6 text-center text-sm text-[#60786f]">Nenhuma ficha pendente de entrega.</p>}
      </div>
      {summary.length > 0 && <div className="border-t border-white/8 px-5 py-4 sm:px-6">
        <p className="text-[10px] font-bold uppercase tracking-[.13em] text-[#789087]">Por jogador</p>
        <div className="mt-2 overflow-x-auto"><table className="w-full min-w-[420px] text-left text-sm"><thead className="text-[10px] uppercase tracking-[.12em] text-[#60786f]"><tr><th className="py-2">Apelido</th><th className="py-2 text-right">Comprou</th><th className="py-2 text-right">Entregue</th><th className="py-2 text-right">A entregar</th></tr></thead><tbody>
          {summary.map((r) => <tr key={r.playerId} className="border-t border-white/6"><td className="py-2 font-semibold text-white">{nick(r.playerId)}</td><td className="py-2 text-right font-mono text-[#c7d2cd]">{fmt(r.bought)}</td><td className="py-2 text-right font-mono text-[#65d19e]">{fmt(r.delivered)}</td><td className={`py-2 text-right font-mono font-bold ${r.bought - r.delivered > 0 ? 'text-[#e3c578]' : 'text-[#60786f]'}`}>{fmt(r.bought - r.delivered)}</td></tr>)}
        </tbody></table></div>
      </div>}
      {done.length > 0 && <div className="border-t border-white/8 px-5 py-3 sm:px-6">
        <button type="button" onClick={() => setShowDone((v) => !v)} className="text-xs font-semibold text-[#a48e6a] underline hover:text-[#f0e1b5]">{showDone ? 'Ocultar entregues' : `Ver entregues (${done.length})`}</button>
        {showDone && <div className="mt-2 divide-y divide-white/6">{done.map((t) => <div key={t.id} className="flex items-center gap-3 py-2 text-sm"><span className="min-w-0 flex-1 text-[#c7d2cd]"><strong className="text-white">{nick(t.playerId)}</strong> · {LABEL[t.kind] ?? t.kind}{t.quantity > 1 ? ' dupla' : ''} · {fmt(t.chips)} fichas · entregue {ago(t.chipsDeliveredAt!)}</span><button type="button" disabled={saving} onClick={() => void onDeliver(t.id, false)} className="inline-flex items-center gap-1 text-xs text-[#a48e6a] underline hover:text-white"><Undo2 className="size-3" /> desfazer</button></div>)}</div>}
      </div>}
    </section>
  );
}

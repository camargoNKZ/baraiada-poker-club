'use client';

import { Banknote, CircleDollarSign, LoaderCircle, ReceiptText } from 'lucide-react';
import { PendingQueue } from '@/components/pending-queue';
import { ChipsDeliveryPanel } from '@/components/chips-delivery-panel';
import { PaymentClaimsPanel } from '@/components/payment-claims-panel';
import { RequestsPanel } from '@/components/requests-panel';
import { useTournamentState } from '@/hooks/use-tournament-state';
import { money } from '@/lib/tournament';

// Tela do Financeiro: solicitações, pagamentos informados e entrega de fichas, separada do Ao vivo.
export function FinanceDashboard() {
  const { state, error, saving, mutate } = useTournamentState(8000);
  if (!state) return <div className="grid min-h-[60vh] place-items-center"><LoaderCircle className="size-7 animate-spin text-[#d7b66a]" /></div>;
  if (!state.tournament) return <div className="mx-auto max-w-[1500px] px-5 py-10 text-center text-sm text-[#a48e6a] lg:px-8">Nenhum torneio em andamento.</div>;
  const active = state.transactions.filter((t) => !t.voidedAt);
  const charged = active.filter((t) => t.totalAmount > 0).reduce((sum, t) => sum + t.totalAmount, 0);
  const received = Math.abs(active.filter((t) => t.kind === 'payment').reduce((sum, t) => sum + t.totalAmount, 0));
  const pending = charged - received;
  return (
    <div className="baraiada-control mx-auto max-w-[1500px] px-5 py-7 lg:px-8">
      <div className="mb-6"><p className="mb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-[#d7b66a]">Financeiro</p><h1 className="font-heading text-3xl font-bold uppercase tracking-[0.035em] text-[#f0e1b5]">{state.tournament.name}</h1><p className="mt-2 text-sm text-[#789087]">Aprove pedidos e pagamentos e entregue as fichas.</p></div>
      {error && <div className="mb-4 rounded-xl border border-[#d88383]/25 bg-[#d88383]/10 px-4 py-3 text-sm text-[#e5a0a0]">{error}</div>}
      <section className="mb-4 grid grid-cols-3 gap-3">
        {[
          { label: 'Lançado', value: money(charged), icon: ReceiptText, color: 'text-white' },
          { label: 'Recebido', value: money(received), icon: Banknote, color: 'text-[#65d19e]' },
          { label: 'A receber', value: money(pending), icon: CircleDollarSign, color: pending > 0 ? 'text-[#e3c578]' : 'text-[#65d19e]' },
        ].map((c) => <article key={c.label} className="metric-card rounded-[18px] border border-white/8 p-4 sm:p-5"><div className="flex items-start justify-between"><p className="text-[10px] font-bold uppercase tracking-[0.13em] text-[#789087]">{c.label}</p><c.icon className="size-4 text-[#d7b66a]" /></div><p className={`mt-3 text-lg font-semibold sm:text-2xl ${c.color}`}>{c.value}</p></article>)}
      </section>
      <PendingQueue tournament={state.tournament} players={state.players} transactions={state.transactions} saving={saving} onDeliver={(transactionId, delivered) => mutate({ action: 'deliverChips', transactionId, delivered })} onTopSpender={(playerIds, delivered) => mutate({ action: 'deliverTopSpender', playerIds, delivered })} />
      {/* Painéis completos (histórico, desfazer, resumo por jogador) ficam recolhidos. */}
      <details className="group">
        <summary className="mb-4 cursor-pointer list-none text-sm font-semibold text-[#a48e6a] underline hover:text-[#f0e1b5]">Ver histórico e detalhes (solicitações, pagamentos e fichas)</summary>
      <div id="solicitacoes" className="scroll-mt-[90px]"><RequestsPanel embedded /><PaymentClaimsPanel embedded /></div>
      <div id="fichas" className="scroll-mt-[90px]"><ChipsDeliveryPanel tournament={state.tournament} players={state.players} transactions={state.transactions} saving={saving} onDeliver={(transactionId, delivered) => mutate({ action: 'deliverChips', transactionId, delivered })} onTopSpender={(playerIds, delivered) => mutate({ action: 'deliverTopSpender', playerIds, delivered })} /></div>
      </details>
    </div>
  );
}

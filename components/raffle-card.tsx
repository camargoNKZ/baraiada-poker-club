'use client';

import { Gift } from 'lucide-react';

const when = (ms: number) => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });

// Sorteio do brinde (aba Ao vivo): só entre quem comprou o bônus buy-in. O resultado aparece no painel.
export function RaffleCard({ participants, winner, at, saving, onDraw }: { participants: string[]; winner: string; at: number | null; saving: boolean; onDraw: () => Promise<boolean> }) {
  async function draw() {
    if (winner && !confirm(`Já houve sorteio (${winner}). Sortear de novo?`)) return;
    await onDraw();
  }
  return (
    <section className="mb-4 rounded-[22px] border border-[#65d19e]/30 bg-[#65d19e]/[.06] p-5 sm:p-6">
      <div className="flex flex-wrap items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#65d19e] text-[#062b16]"><Gift className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#8fdcb5]">Sorteio do brinde · quem comprou o bônus buy-in</p>
          <p className="mt-1 text-sm text-[#c7d2cd]">{participants.length ? <><strong className="text-white">{participants.length} {participants.length === 1 ? 'participante' : 'participantes'}</strong>: {participants.join(', ')}</> : 'Ninguém comprou o bônus ainda.'}</p>
          {winner && <p className="mt-2 text-lg font-semibold text-[#f7edcf]">🎁 {winner}{at ? <span className="ml-2 text-xs font-normal text-[#8da79e]">sorteado às {when(at)}</span> : null}</p>}
        </div>
        <button type="button" disabled={saving || !participants.length} onClick={() => void draw()} className="h-10 rounded-lg bg-[#65d19e] px-4 text-sm font-bold text-[#062b16] hover:bg-[#7fe0b0] disabled:opacity-50">{winner ? 'Sortear de novo' : 'Sortear agora'}</button>
      </div>
    </section>
  );
}

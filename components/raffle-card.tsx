'use client';

import { Gift, X } from 'lucide-react';
import { useState } from 'react';

const when = (ms: number) => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
export type RaffleResult = { item: string; winner: string; playerId: number; at: number };

// Sorteio de brindes (aba Ao vivo): só entre quem comprou o bônus buy-in. Cada item é sorteado separadamente
// e quem já ganhou não concorre aos próximos (a menos que se marque o contrário). O resultado aparece no painel.
export function RaffleCard({ participants, results, saving, onDraw, onRemove }: {
  participants: string[]; results: RaffleResult[]; saving: boolean;
  onDraw: (item: string, allowRepeat: boolean) => Promise<boolean>; onRemove: (index: number) => Promise<boolean>;
}) {
  const [item, setItem] = useState('');
  const [allowRepeat, setAllowRepeat] = useState(false);
  const winners = new Set(results.map((r) => r.winner));
  const eligible = allowRepeat ? participants.length : participants.filter((p) => !winners.has(p)).length;
  async function draw() {
    const name = item.trim() || `Brinde ${results.length + 1}`;
    if (await onDraw(name, allowRepeat)) setItem('');
  }
  return (
    <section className="mb-4 rounded-[22px] border border-[#65d19e]/30 bg-[#65d19e]/[.06] p-5 sm:p-6">
      <div className="flex flex-wrap items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#65d19e] text-[#062b16]"><Gift className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#8fdcb5]">Sorteio de brindes · quem comprou o bônus buy-in</p>
          <p className="mt-1 text-sm text-[#c7d2cd]">{participants.length ? <><strong className="text-white">{participants.length} {participants.length === 1 ? 'participante' : 'participantes'}</strong>: {participants.join(', ')}</> : 'Ninguém comprou o bônus ainda.'}</p>
        </div>
      </div>
      {results.length > 0 && <ul className="mt-4 divide-y divide-white/6 rounded-xl border border-white/8 bg-black/15">
        {results.map((r, i) => <li key={`${r.at}-${i}`} className="flex items-center gap-3 px-4 py-2.5 text-sm">
          <span className="min-w-0 flex-1"><span className="text-[#8fdcb5]">{r.item}</span> <span className="text-[#8da79e]">→</span> <strong className="text-[#f7edcf]">{r.winner}</strong> <span className="ml-1 text-xs text-[#8da79e]">{when(r.at)}</span></span>
          <button type="button" aria-label={`Desfazer sorteio de ${r.item}`} disabled={saving} onClick={() => { if (confirm(`Desfazer o sorteio de "${r.item}" (${r.winner})?`)) void onRemove(i); }} className="grid size-7 place-items-center rounded-full text-[#8da79e] hover:bg-white/10 hover:text-white"><X className="size-3.5" /></button>
        </li>)}
      </ul>}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <input value={item} maxLength={60} onChange={(e) => setItem(e.target.value)} placeholder={`Item a sortear (ex.: Camiseta) · Brinde ${results.length + 1}`} className="h-10 min-w-0 flex-1 rounded-lg border border-white/10 bg-[#081f18] px-3 text-sm text-white outline-none placeholder:text-[#526960] focus:border-[#65d19e]/60" />
        <button type="button" disabled={saving || !eligible} onClick={() => void draw()} className="h-10 rounded-lg bg-[#65d19e] px-4 text-sm font-bold text-[#062b16] hover:bg-[#7fe0b0] disabled:opacity-50">Sortear</button>
      </div>
      <label className="mt-2 flex items-center gap-2 text-xs text-[#8da79e]"><input type="checkbox" checked={allowRepeat} onChange={(e) => setAllowRepeat(e.target.checked)} className="accent-[#65d19e]" /> Quem já ganhou pode ganhar de novo</label>
      {participants.length > 0 && !eligible && <p className="mt-1 text-xs text-[#e3c578]">Todos os participantes já ganharam. Marque a opção acima para sortear de novo entre todos.</p>}
    </section>
  );
}

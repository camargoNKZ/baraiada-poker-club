'use client';

import { Dices, EyeOff } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import type { Player } from '@/lib/tournament';
import { tableCount } from '@/lib/seat-draw';

// Sorteio de mesas (só o admin master): o master e o Pedro vão para a mesa escolhida, o resto é sorteado.
export function SeatDrawCard({ players, shown, saving, onDraw, onHide }: { players: Player[]; shown: boolean; saving: boolean; onDraw: (perTable: number, fixedTable: number, avoidIds: number[]) => void; onHide: () => void }) {
  const [perTable, setPerTable] = useState('9');
  const [fixedTable, setFixedTable] = useState(1);
  const eligible = players.filter((p) => p.status !== 'eliminated');
  const tables = tableCount(eligible.length, Number(perTable) || 9);
  const fixedChoice = Math.min(fixedTable, Math.max(1, tables));
  // Fora da MC: quem não pode cair na mesa do master e do Pedro (e fica junto numa mesma mesa). Vinicius e Giba já vêm marcados.
  const [avoid, setAvoid] = useState<Set<number> | null>(null);
  const suggested = eligible.filter((p) => /vin[ií]cius|giba/i.test(`${p.name} ${p.nickname}`)).map((p) => p.id);
  const avoidSet = avoid ?? new Set(suggested);
  const toggle = (id: number) => { const next = new Set(avoidSet); if (next.has(id)) next.delete(id); else next.add(id); setAvoid(next); };
  const fixedNames = /pedro chiarotto/i;
  const drawn = eligible.filter((p) => p.tableNo).sort((a, b) => Number(a.tableNo) - Number(b.tableNo) || (a.drawOrder ?? 1e9) - (b.drawOrder ?? 1e9));
  return (
    <section className="felt-card mb-4 rounded-[22px] border border-[#d7b66a]/20 p-5 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-white"><Dices className="size-5 text-[#d7b66a]" /> Sorteio de mesas</h2>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-[10px] font-bold uppercase tracking-[.13em] text-[#789087]">Jogadores por mesa<input type="number" min="2" max="10" value={perTable} onChange={(e) => setPerTable(e.target.value)} className="mt-1 block h-10 w-24 rounded-lg border border-white/10 bg-[#081f18] px-3 text-sm text-white" /></label>
          <label className="text-[10px] font-bold uppercase tracking-[.13em] text-[#789087]">MC<input type="number" min="1" max={Math.max(1, tables)} value={fixedTable} onChange={(e) => setFixedTable(Number(e.target.value) || 1)} className="mt-1 block h-10 w-20 rounded-lg border border-white/10 bg-[#081f18] px-3 text-sm text-white" /></label>
          <Button type="button" disabled={saving || !eligible.length} onClick={() => { if (!drawn.length || window.confirm('Sortear de novo? As mesas atuais serão substituídas.')) onDraw(Number(perTable) || 9, fixedChoice, Array.from(avoidSet)); }} className="h-10 bg-[#d7b66a] px-4 font-bold text-[#14251e] hover:bg-[#e5c779]"><Dices className="size-4" /> {drawn.length ? 'Sortear de novo' : 'Sortear mesas'}</Button>
          {shown && <Button type="button" disabled={saving} onClick={onHide} variant="ghost" className="h-10 px-3 text-[#8da79e] hover:bg-white/5 hover:text-white"><EyeOff className="size-4" /> Tirar do painel</Button>}
        </div>
      </div>
      <details className="mt-4 rounded-xl border border-white/8 bg-black/10 px-4 py-3">
        <summary className="cursor-pointer text-xs font-semibold text-[#c9d6d0]">Fora da MC · {avoidSet.size ? eligible.filter((p) => avoidSet.has(p.id)).map((p) => p.nickname || p.name).join(', ') : 'ninguém'}</summary>
        <div className="mt-3 flex flex-wrap gap-1.5">{eligible.filter((p) => !fixedNames.test(p.name)).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')).map((p) => <button key={p.id} type="button" onClick={() => toggle(p.id)} aria-pressed={avoidSet.has(p.id)} className={`rounded-full border px-3 py-1 text-xs ${avoidSet.has(p.id) ? 'border-[#d88383]/60 bg-[#d88383]/15 text-[#f0b5b5]' : 'border-white/10 text-[#8da79e] hover:text-white'}`}>{p.nickname || p.name}</button>)}</div>
      </details>
      {drawn.length > 0 && <ul className="mt-4 grid grid-cols-1 gap-1.5 text-sm sm:grid-cols-2 lg:grid-cols-3">{drawn.map((p) => <li key={p.id} className="flex justify-between gap-2 rounded-lg bg-black/15 px-3 py-2"><span className="min-w-0 truncate text-white">{p.name}</span><span className="shrink-0 font-mono text-[#e3c578]">Mesa {p.tableNo} · {drawn.filter((o) => o.tableNo === p.tableNo).indexOf(p) + 1}º</span></li>)}</ul>}
    </section>
  );
}

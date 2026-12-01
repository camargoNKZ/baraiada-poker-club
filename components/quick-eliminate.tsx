'use client';

import { Search, Skull, Undo2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Player } from '@/lib/tournament';

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Eliminação rápida (aba Ao vivo): digita parte do apelido ou nome, toca no jogador e confirma.
// Mostra a posição em que ele sai e permite desfazer a última eliminação.
export function QuickEliminate({ players, saving, onEliminate }: { players: Player[]; saving: boolean; onEliminate: (playerId: number, reactivate: boolean) => Promise<boolean> }) {
  const [query, setQuery] = useState('');
  const active = players.filter((p) => p.status === 'active' && p.entries > 0);
  const label = (p: Player) => p.nickname || p.name;
  const matches = useMemo(() => {
    const q = norm(query.trim());
    const list = q ? active.filter((p) => norm(`${p.nickname} ${p.name} ${p.tableNo}`).includes(q)) : active;
    return [...list].sort((a, b) => label(a).localeCompare(label(b)));
  }, [query, active]); // eslint-disable-line react-hooks/exhaustive-deps
  const last = players.filter((p) => p.status === 'eliminated' && p.eliminatedAt).sort((a, b) => (b.eliminatedAt ?? 0) - (a.eliminatedAt ?? 0))[0];

  async function eliminate(p: Player) {
    if (!confirm(`Eliminar ${label(p)}? Sai em ${active.length}º lugar.`)) return;
    if (await onEliminate(p.id, false)) setQuery('');
  }

  return (
    <section className="panel mb-4 rounded-[22px] border border-[#d88383]/25 p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-2"><Skull className="size-4 text-[#d88383]" /><h2 className="text-lg font-semibold text-white">Eliminar jogador</h2><span className="text-xs text-[#8da79e]">{active.length} em jogo · o próximo sai em {active.length}º</span>
        {last && <button type="button" disabled={saving} onClick={() => { if (confirm(`Desfazer a eliminação de ${label(last)}?`)) void onEliminate(last.id, true); }} className="ml-auto inline-flex items-center gap-1 text-xs text-[#a48e6a] underline hover:text-white"><Undo2 className="size-3" /> desfazer {label(last)}</button>}
      </div>
      <div className="relative mt-3"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#60786f]" /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar por apelido, nome ou mesa" className="h-11 w-full rounded-xl border border-white/10 bg-[#081f18] pl-9 pr-3 text-base text-white outline-none placeholder:text-[#526960] focus:border-[#d88383]/60" /></div>
      <div className="mt-3 flex max-h-56 flex-wrap gap-2 overflow-y-auto">
        {matches.map((p) => <button key={p.id} type="button" disabled={saving} onClick={() => void eliminate(p)} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/10 bg-white/[.03] px-4 text-sm font-semibold text-white hover:border-[#d88383]/50 hover:bg-[#d88383]/10 disabled:opacity-50">{label(p)}{p.tableNo ? <span className="text-xs font-normal text-[#8da79e]">mesa {p.tableNo}</span> : null}</button>)}
        {!matches.length && <p className="text-sm text-[#60786f]">{active.length ? 'Ninguém encontrado.' : 'Nenhum jogador em jogo.'}</p>}
      </div>
    </section>
  );
}

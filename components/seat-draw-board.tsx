'use client';

import { useEffect, useRef, useState } from 'react';
import type { Player } from '@/lib/tournament';

// Ordem do sorteio = posição na mesa.
const byDraw = (a: Player, b: Player) => (a.drawOrder ?? 1e9) - (b.drawOrder ?? 1e9) || a.name.localeCompare(b.name, 'pt-BR');

// Painel: sorteio de mesas animado. Os nomes giram, param num jogador e ele vai para a coluna da sua mesa.
// Cada jogador entra no fim da coluna da sua mesa: a ordem do sorteio é a posição dele na mesa.
export function SeatDrawBoard({ drawAt, players, serverOffset, onTick, onDone }: { drawAt: number; players: Player[]; serverOffset: number; onTick: () => void; onDone: () => void }) {
  const seated = players.filter((p) => p.status !== 'eliminated' && p.tableNo);
  const tables = Array.from(new Set(seated.map((p) => Number(p.tableNo) || 0))).filter(Boolean).sort((a, b) => a - b);
  const [revealed, setRevealed] = useState<number[] | null>(null); // null = mostra tudo
  const [rolling, setRolling] = useState<string | null>(null);
  const lastDraw = useRef<number | null>(null);
  const tick = useRef(onTick); tick.current = onTick;
  const done = useRef(onDone); done.current = onDone;

  useEffect(() => {
    const first = lastDraw.current === null;
    lastDraw.current = drawAt;
    // Só anima um sorteio recém-feito (até 1 min); ao abrir o painel depois, mostra o resultado direto.
    if (!seated.length || Date.now() + serverOffset - drawAt > 60_000 || (first && Date.now() + serverOffset - drawAt > 15_000)) { setRevealed(null); setRolling(null); return; }
    const order = [...seated].sort(byDraw);
    const names = seated.map((p) => p.name);
    const timers: number[] = [];
    // Mais jogadores, giro mais curto: o sorteio todo leva ~20–40 s.
    const spin = Math.max(500, Math.min(1400, 24_000 / order.length));
    let at = 400;
    setRevealed([]);
    order.forEach((player, index) => {
      for (let t = 0; t < spin; t += 90) { const name = names[(index * 7 + t / 90) % names.length | 0]; timers.push(window.setTimeout(() => { setRolling(name); tick.current(); }, at + t)); }
      at += spin;
      timers.push(window.setTimeout(() => { setRolling(player.name); setRevealed((prev) => [...(prev ?? []), player.id]); }, at));
      at += 450;
    });
    timers.push(window.setTimeout(() => { setRolling(null); setRevealed(null); done.current(); }, at + 800));
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [drawAt]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!seated.length) return null;
  const visible = revealed === null ? seated : revealed.map((id) => seated.find((p) => p.id === id)!).filter(Boolean);
  const last = revealed?.at(-1);
  return (
    <section className="mx-auto mb-5 max-w-[1700px] rounded-[24px] border-2 border-[#c9a45a]/50 bg-[linear-gradient(145deg,#2c1712,#17100c)] p-5 lg:p-7">
      <h2 className="text-center text-xs font-bold uppercase tracking-[.2em] text-[#e0c477]">🎲 Sorteio de mesas</h2>
      {rolling && <p key={rolling + String(last)} className={`mt-4 text-center font-heading text-4xl font-bold lg:text-7xl ${revealed?.length && seated.find((p) => p.id === last)?.name === rolling ? 'raffle-reveal text-[#f7edcf]' : 'raffle-roll text-[#c7d2cd]'}`}>{rolling}</p>}
      <div className="mt-5 grid grid-cols-2 gap-3 lg:[grid-template-columns:var(--cols)]" style={{ ['--cols' as string]: `repeat(${Math.min(tables.length, 6)}, minmax(0, 1fr))` }}>
        {tables.map((table) => (
          <div key={table} className="min-w-0 rounded-xl border border-[#c9a45a]/25 bg-black/20 p-3">
            <p className="border-b border-[#c9a45a]/20 pb-2 text-center text-sm font-bold uppercase tracking-[.14em] text-[#e0c477]">Mesa {table}</p>
            <ul className="mt-2 space-y-1">
              {visible.filter((p) => Number(p.tableNo) === table).sort(byDraw).map((p, index) => (
                <li key={p.id} className={`truncate rounded-md px-2 py-1 text-base font-semibold text-[#f7edcf] lg:text-xl ${p.id === last ? 'raffle-reveal bg-[#c9a45a]/20' : ''}`}><span className="mr-2 font-mono text-sm text-[#a48e6a] lg:text-base">{index + 1}.</span>{p.name}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

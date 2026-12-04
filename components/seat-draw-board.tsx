'use client';

import { useEffect, useRef, useState } from 'react';
import type { Player } from '@/lib/tournament';

// Ordem do sorteio = posição na mesa.
const byDraw = (a: Player, b: Player) => (a.drawOrder ?? 1e9) - (b.drawOrder ?? 1e9) || a.name.localeCompare(b.name, 'pt-BR');
const ROW = 1.25; // altura de cada nome na roleta, em em

export type Spin = { key: number; strip: string[]; duration: number };

// Roleta vertical: a faixa de nomes desliza (transform na GPU) e freia suavemente no sorteado.
export function Reel({ spin }: { spin: Spin }) {
  const [go, setGo] = useState(false);
  useEffect(() => { setGo(false); const id = requestAnimationFrame(() => requestAnimationFrame(() => setGo(true))); return () => cancelAnimationFrame(id); }, [spin.key]);
  const end = spin.strip.length - 1;
  return (
    <div className="relative mx-auto overflow-hidden text-5xl font-bold lg:text-8xl" style={{ height: `${ROW * 3}em` }}>
      <div aria-hidden className="pointer-events-none absolute inset-x-0 z-10 rounded-2xl border-2 border-[#e3c578]/70 bg-[#e3c578]/10 shadow-[0_0_50px_rgb(227_197_120/35%)]" style={{ top: `${ROW}em`, height: `${ROW}em` }} />
      <div aria-hidden className="pointer-events-none absolute inset-0 z-20 bg-[linear-gradient(#020b08,transparent_35%,transparent_65%,#020b08)]" />
      <ul style={{ transform: `translateY(${go ? -(end - 1) * ROW : ROW}em)`, transition: go ? `transform ${spin.duration}ms cubic-bezier(.12,.75,.18,1)` : 'none' }}>
        {spin.strip.map((name, i) => <li key={i} className={`truncate px-4 text-center font-heading ${i === end ? 'text-[#f7edcf]' : 'text-[#c7d2cd]/70'}`} style={{ height: `${ROW}em`, lineHeight: `${ROW}em` }}>{name}</li>)}
      </ul>
    </div>
  );
}

function Columns({ tables, players, last, big }: { tables: number[]; players: Player[]; last?: number; big?: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:[grid-template-columns:var(--cols)]" style={{ ['--cols' as string]: `repeat(${Math.min(tables.length, 6)}, minmax(0, 1fr))` }}>
      {tables.map((table) => (
        <div key={table} className="min-w-0 rounded-xl border border-[#c9a45a]/25 bg-black/25 p-3">
          <p className={`border-b border-[#c9a45a]/20 pb-2 text-center font-bold uppercase tracking-[.14em] text-[#e0c477] ${big ? 'text-base lg:text-2xl' : 'text-sm'}`}>Mesa {table}</p>
          <ul className="mt-2 space-y-1">
            {players.filter((p) => Number(p.tableNo) === table).sort(byDraw).map((p, index) => (
              <li key={p.id} className={`truncate rounded-md px-2 py-1 font-semibold text-[#f7edcf] transition-colors duration-700 ${big ? 'text-lg lg:text-3xl' : 'text-base lg:text-xl'} ${p.id === last ? 'seat-land bg-[#c9a45a]/25' : ''}`}><span className="mr-2 font-mono text-[.7em] text-[#a48e6a]">{index + 1}.</span>{p.name}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

// Painel: sorteio de mesas em tela cheia. A roleta para num jogador e ele entra no fim da coluna da sua mesa
// (a ordem do sorteio é a posição na mesa). Terminado, fica o resumo por mesa na página.
export function SeatDrawBoard({ drawAt, players, serverOffset, onTick, onDone }: { drawAt: number; players: Player[]; serverOffset: number; onTick: () => void; onDone: () => void }) {
  const seated = players.filter((p) => p.status !== 'eliminated' && p.tableNo);
  const tables = Array.from(new Set(seated.map((p) => Number(p.tableNo) || 0))).filter(Boolean).sort((a, b) => a - b);
  const [show, setShow] = useState<{ revealed: number[]; spin: Spin | null; done: boolean } | null>(null);
  const lastDraw = useRef<number | null>(null);
  const tick = useRef(onTick); tick.current = onTick;
  const done = useRef(onDone); done.current = onDone;

  useEffect(() => {
    const first = lastDraw.current === null;
    lastDraw.current = drawAt;
    const age = Date.now() + serverOffset - drawAt;
    // Só anima um sorteio recém-feito; ao abrir o painel depois, mostra o resultado direto.
    if (!seated.length || age > 60_000 || (first && age > 15_000)) { setShow(null); return; }
    const order = [...seated].sort(byDraw);
    const names = seated.map((p) => p.name);
    const timers: number[] = [];
    // Mais jogadores, giro mais curto: o sorteio todo leva ~25–45 s.
    const spinMs = Math.max(1100, Math.min(2600, 30_000 / order.length));
    let at = 600;
    setShow({ revealed: [], spin: null, done: false });
    order.forEach((player, index) => {
      const strip = [...Array.from({ length: 22 }, (_, i) => names[(index * 5 + i * 3) % names.length]), player.name];
      timers.push(window.setTimeout(() => setShow((s) => s && { ...s, spin: { key: index, strip, duration: spinMs } }), at));
      // Tique acompanhando a freada da roleta.
      for (let k = 1; k <= 14; k++) timers.push(window.setTimeout(() => tick.current(), at + spinMs * (1 - (1 - k / 14) ** 0.45) * 0.95));
      at += spinMs + 150;
      timers.push(window.setTimeout(() => setShow((s) => s && { ...s, revealed: [...s.revealed, player.id] }), at));
      at += 700;
    });
    timers.push(window.setTimeout(() => { setShow((s) => s && { ...s, spin: null, done: true }); done.current(); }, at));
    timers.push(window.setTimeout(() => setShow(null), at + 12_000));
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [drawAt]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!seated.length) return null;
  const revealedPlayers = show ? show.revealed.map((id) => seated.find((p) => p.id === id)!).filter(Boolean) : [];
  return (
    <>
      {show && (
        <div role="status" aria-live="polite" onClick={() => show.done && setShow(null)} className="seat-overlay fixed inset-0 z-50 flex flex-col overflow-y-auto bg-[#020b08]/92 p-5 backdrop-blur-md lg:p-10">
          {show.done && <div aria-hidden className="raffle-confetti pointer-events-none absolute inset-0 overflow-hidden">{Array.from({ length: 40 }, (_, i) => <span key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 10) * 0.12}s`, background: ['#e3c578', '#65d19e', '#f7edcf', '#c9a45a'][i % 4] }} />)}</div>}
          <p className="text-center text-sm font-bold uppercase tracking-[.3em] text-[#8fdcb5] lg:text-xl">🎲 Sorteio de mesas{!show.done && ` · ${show.revealed.length}/${seated.length}`}</p>
          <div className="my-4 lg:my-8">{show.spin ? <Reel spin={show.spin} /> : <p className="raffle-reveal py-6 text-center font-heading text-4xl font-bold text-[#f7edcf] lg:text-7xl">{show.done ? 'Mesas definidas!' : 'Preparando…'}</p>}</div>
          <div className="mx-auto w-full max-w-[1800px]"><Columns big tables={tables} players={revealedPlayers} last={show.done ? undefined : show.revealed.at(-1)} /></div>
        </div>
      )}
      <section className="mx-auto mb-5 max-w-[1700px] rounded-[24px] border-2 border-[#c9a45a]/50 bg-[linear-gradient(145deg,#2c1712,#17100c)] p-5 lg:p-7">
        <h2 className="mb-4 text-center text-xs font-bold uppercase tracking-[.2em] text-[#e0c477]">🎲 Mesas sorteadas</h2>
        <Columns tables={tables} players={seated} />
      </section>
    </>
  );
}

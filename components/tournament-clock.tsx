'use client';

import { ChevronLeft, ChevronRight, Coffee, Flag, Hand, Pause, Play, RotateCcw, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { clockAt, formatClock } from '@/lib/blinds';
import type { Tournament } from '@/lib/tournament';

const n = (value: number) => value.toLocaleString('pt-BR');

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), intervalMs); return () => window.clearInterval(timer); }, [intervalMs]);
  return now;
}

// Relógio do torneio no painel de controle: nível atual, próximo, intervalo e comandos do dealer.
// Só o admin opera o relógio; o dealer pede a pausa (com motivo) e o admin decide.
export function TournamentClock({ tournament, serverOffset, canOperate, canRequestPause, canFinish, saving, onCommand, onFinish, onRequestPause, onDismissPause }: {
  tournament: Tournament; serverOffset: number; canOperate: boolean; canRequestPause: boolean; canFinish: boolean; saving: boolean;
  onCommand: (command: 'toggle' | 'next' | 'prev' | 'restart') => void; onFinish: () => void;
  onRequestPause: (reason: string) => void; onDismissPause: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState('');
  const request = tournament.pauseRequest;
  const now = useNow();
  const clock = clockAt(tournament, now + serverOffset);
  const isBreak = clock.level.kind === 'break';

  return (
    <section className="felt-card mb-4 rounded-[22px] border border-[#d7b66a]/20 p-5 sm:p-6">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-[10px] font-bold uppercase tracking-[.14em] text-[#d7b66a]">{isBreak ? <><Coffee className="size-3.5" /> Intervalo</> : <>Nível {clock.levelNumber}</>}<span className={`rounded-full px-2 py-0.5 text-[9px] ${clock.running ? 'bg-[#65d19e]/15 text-[#65d19e]' : 'bg-white/8 text-[#8da79e]'}`}>{clock.finished ? 'Estrutura encerrada' : clock.running ? 'Rodando' : 'Pausado'}</span>{([['Entrada', clock.entryOpen, 'a'], ['Rebuy', clock.rebuyOpen, 'o'], ['Add-on', clock.addonOpen, 'o']] as const).map(([label, open, ending]) => <span key={label} className={`rounded-full px-2 py-0.5 text-[9px] ${open ? 'bg-[#d7b66a]/15 text-[#e3c578]' : 'bg-white/6 text-[#789087]'}`}>{label} {open ? `abert${ending}` : `fechad${ending}`}</span>)}</p>
          <p className="mt-2 font-mono text-5xl font-semibold tracking-[-.05em] text-white sm:text-6xl">{formatClock(clock.remaining)}</p>
          <p className="mt-2 text-sm text-[#a9bab3]">{isBreak ? 'Pausa entre níveis' : <>Blinds <strong className="text-white">{n(clock.level.smallBlind)} / {n(clock.level.bigBlind)}</strong>{clock.level.ante ? <> · ante <strong className="text-white">{n(clock.level.ante)}</strong></> : null}</>}</p>
        </div>
        <div className="grid grid-cols-2 gap-3 text-sm sm:min-w-[320px]">
          <div className="rounded-xl border border-white/8 bg-black/15 p-4"><p className="text-[10px] font-bold uppercase tracking-[.12em] text-[#789087]">Próximo nível</p><p className="mt-1 font-mono text-white">{clock.next ? `${n(clock.next.smallBlind)} / ${n(clock.next.bigBlind)}` : '—'}</p>{clock.next?.ante ? <p className="text-xs text-[#789087]">ante {n(clock.next.ante)}</p> : null}</div>
          <div className="rounded-xl border border-white/8 bg-black/15 p-4"><p className="text-[10px] font-bold uppercase tracking-[.12em] text-[#789087]">Próximo intervalo</p><p className="mt-1 font-mono text-white">{isBreak ? 'agora' : clock.secondsToBreak !== null ? `em ${formatClock(clock.secondsToBreak)}` : 'sem intervalo'}</p></div>
        </div>
      </div>
      {request && (
        <div role="status" className="mt-5 flex flex-wrap items-center gap-3 rounded-xl border border-[#e3a85b]/40 bg-[#e3a85b]/10 p-4 text-sm">
          <Hand className="size-5 shrink-0 text-[#f0bd78]" />
          <p className="min-w-0 flex-1 text-[#f3d7b0]"><strong className="text-white">{request.by}</strong> pediu pausa: {request.reason}{!canOperate && <span className="block text-xs text-[#c9a77d]">Aguardando um administrador.</span>}</p>
          {canOperate && <div className="flex gap-2">
            {clock.running && <Button type="button" disabled={saving} onClick={() => onCommand('toggle')} className="h-9 bg-[#e3a85b] px-3 font-bold text-[#14251e] hover:bg-[#f0bd78]"><Pause className="size-4" /> Pausar agora</Button>}
            <Button type="button" disabled={saving} onClick={onDismissPause} variant="ghost" className="h-9 px-3 text-[#c9a77d] hover:bg-white/5 hover:text-white"><X className="size-4" /> Dispensar</Button>
          </div>}
        </div>
      )}
      {canRequestPause && !canOperate && !request && clock.running && (
        <div className="mt-5 border-t border-white/8 pt-5">
          {asking ? (
            <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); if (!reason.trim()) return; onRequestPause(reason.trim()); setAsking(false); setReason(''); }}>
              <input autoFocus required maxLength={200} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Motivo (ex.: problema na mesa 2)" aria-label="Motivo da pausa" className="h-10 min-w-0 flex-1 rounded-lg border border-white/10 bg-[#081f18] px-3 text-sm text-white" />
              <Button type="submit" disabled={saving || !reason.trim()} className="h-10 bg-[#e3a85b] px-4 font-bold text-[#14251e] hover:bg-[#f0bd78]">Enviar pedido</Button>
              <Button type="button" variant="ghost" onClick={() => setAsking(false)} className="h-10 px-3 text-[#8da79e] hover:bg-white/5 hover:text-white">Cancelar</Button>
            </form>
          ) : <Button type="button" disabled={saving} onClick={() => setAsking(true)} variant="outline" className="h-10 border-[#e3a85b]/40 bg-[#e3a85b]/10 px-4 text-[#f0bd78] hover:bg-[#e3a85b]/20"><Hand className="size-4" /> Solicitar pausa</Button>}
          <p className="mt-2 text-xs text-[#60786f]">O relógio é controlado pelos administradores. Peça a pausa só por problema técnico na operação.</p>
        </div>
      )}
      {(canOperate || canFinish) && (
        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-white/8 pt-5">
          {canOperate && <>
            <Button type="button" disabled={saving} onClick={() => onCommand('toggle')} className="h-10 bg-[#d7b66a] px-4 font-bold text-[#14251e] hover:bg-[#e5c779]">{clock.running ? <Pause className="size-4" /> : <Play className="size-4" />} {clock.running ? 'Pausar' : 'Iniciar'}</Button>
            <Button type="button" disabled={saving || clock.index === 0} onClick={() => onCommand('prev')} variant="outline" className="h-10 border-white/10 bg-white/[.03] px-3 text-white hover:bg-white/8"><ChevronLeft className="size-4" /> Nível anterior</Button>
            <Button type="button" disabled={saving} onClick={() => onCommand('next')} variant="outline" className="h-10 border-white/10 bg-white/[.03] px-3 text-white hover:bg-white/8">Próximo nível <ChevronRight className="size-4" /></Button>
            <Button type="button" disabled={saving} onClick={() => onCommand('restart')} variant="ghost" className="h-10 px-3 text-[#8da79e] hover:bg-white/5 hover:text-white"><RotateCcw className="size-4" /> Recomeçar nível</Button>
          </>}
          {canFinish && <Button type="button" onClick={onFinish} disabled={saving} variant="ghost" className="ml-auto h-10 px-4 text-[#d88383] hover:bg-[#d88383]/10 hover:text-[#eea0a0]"><Flag className="size-4" /> Encerrar torneio</Button>}
        </div>
      )}
    </section>
  );
}

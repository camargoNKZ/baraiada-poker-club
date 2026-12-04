'use client';

import { Clock3, Coffee, Flag, Layers, LoaderCircle, Trophy, Volume2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTournamentState } from '@/hooks/use-tournament-state';
import { clockAt, formatClock, levelsOf } from '@/lib/blinds';
import { bubbleSavesOf, money, netPrizePool, prizePool, prizeTable } from '@/lib/tournament';
import { topSpenderState } from '@/lib/top-spender';
import { PushToggle } from '@/components/push-toggle';
import { Reel, SeatDrawBoard, type Spin } from '@/components/seat-draw-board';
import { keepScreenOn, playSound, playTones, preloadSound, releaseScreen, unlockSound } from '@/lib/sound';

const n = (value: number) => value.toLocaleString('pt-BR');

// Paleta do intervalo (verde esmeralda com dourado).
// Degradês não animam com CSS, então cada bloco ganha uma camada verde que surge/some
// por opacidade em 3 segundos; a borda (cor sólida) faz a transição junto.
const FADE_MS = 3000;
const BREAK_LAYER = {
  page: 'radial-gradient(circle at 15% 0%, rgb(32 110 82 / 28%), transparent 42rem), radial-gradient(circle at 88% 28%, rgb(201 164 90 / 9%), transparent 34rem), #06140f',
  hero: 'radial-gradient(circle at 75% 45%, rgb(214 186 120 / 12%), transparent 40%), linear-gradient(135deg, #0f4a37 0%, #0a3326 55%, #061c15 100%)',
  prize: 'linear-gradient(145deg, #0d3a2b, #06190f)',
  panel: 'linear-gradient(145deg, rgb(10 40 30 / 96%), rgb(6 24 18 / 98%))',
};
const borderStyle = (active: boolean, color: string) => ({ borderColor: active ? color : undefined, transition: `border-color ${FADE_MS}ms ease` });

function BreakLayer({ active, background, fixed = false }: { active: boolean; background: string; fixed?: boolean }) {
  return <div aria-hidden className={`pointer-events-none -z-10 rounded-[inherit] ${fixed ? 'fixed inset-0' : 'absolute inset-0'}`} style={{ background, opacity: active ? 1 : 0, transition: `opacity ${FADE_MS}ms ease` }} />;
}

// Som oficial de troca de nível dos torneios (bucket tournament-assets).
const DEFAULT_ALERT_AUDIO = 'blind-alert-4bb4b357-141c-4962-8eff-15ad9a484c4a.ogg';

const assetUrl = (path: string) => `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/tournament-assets/${encodeURIComponent(path)}`;

// Toca o alerta de troca de nível; se o áudio não carregar, toca um bipe.
async function playAlert(configuredPath: string) {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !(await playSound(assetUrl(configuredPath || DEFAULT_ALERT_AUDIO)))) beep();
}

// Áudio especial do primeiro intervalo, tocado logo depois do carrilhão.
const FIRST_BREAK_AUDIO = 'first-break.ogg';
const CHIME_MS = 2000;

// Som do intervalo: carrilhão suave de três notas descendentes (diferente do alerta de nível).
function breakChime() {
  void playTones([[784, 0], [659.25, 0.45], [523.25, 0.9]].map(([frequency, at]) => ({ frequency, at, length: 1.4, volume: 0.3 })));
}

// Sorteio: um "tique" a cada nome que passa e uma fanfarra na revelação.
function raffleTick() { void playTones([{ frequency: 1046.5, at: 0, length: 0.06, volume: 0.18, type: 'triangle' as OscillatorType }]); }
function raffleFanfare() {
  void playTones([[523.25, 0], [659.25, 0.16], [783.99, 0.32], [1046.5, 0.5], [783.99, 0.78], [1046.5, 0.94]].map(([frequency, at], i) => ({ frequency, at, length: i >= 3 ? 0.9 : 0.2, volume: 0.28, type: 'triangle' as OscillatorType })));
}

function beep() {
  void playTones([0, 0.35, 0.7].map((at) => ({ frequency: 880, at, length: 0.3, volume: 0.25, type: 'square' as OscillatorType })));
}

// "Começa 05/12 às 14h · em 2h15" (ou "começa agora").
function startLabel(startsAt: number, now: number) {
  const d = new Date(startsAt);
  const day = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' });
  const time = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
  const diff = Math.round((startsAt - now) / 60000);
  if (diff <= 0) return `Começa ${day} às ${time} · a qualquer momento`;
  const h = Math.floor(diff / 60), m = diff % 60;
  const rest = diff >= 24 * 60 ? `em ${Math.round(diff / 1440)} ${Math.round(diff / 1440) === 1 ? 'dia' : 'dias'}` : `em ${h ? `${h}h${String(m).padStart(2, '0')}` : `${m} min`}`;
  return `Começa ${day} às ${time} · ${rest}`;
}

export function DisplayBoard() {
  const { state, error, serverOffset } = useTournamentState(5000);
  const [soundOn, setSoundOn] = useState(false);
  const lastIndex = useRef<number | null>(null);

  // "Ativar som": libera o áudio no toque, baixa os sons e mantém a tela acesa.
  async function enableSound() {
    await unlockSound();
    setSoundOn(true);
    const alertPath = state?.tournament?.alertAudioPath || DEFAULT_ALERT_AUDIO;
    void preloadSound(assetUrl(FIRST_BREAK_AUDIO));
    await playAlert(alertPath);
    void keepScreenOn();
  }
  // Ao voltar para o painel (desbloqueou a tela, trocou de app), retoma a tela acesa e o áudio.
  useEffect(() => {
    if (!soundOn) return;
    const onVisible = () => { if (document.visibilityState === 'visible') { void keepScreenOn(); void unlockSound(); } };
    document.addEventListener('visibilitychange', onVisible);
    return () => { document.removeEventListener('visibilitychange', onVisible); releaseScreen(); };
  }, [soundOn]);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer); }, []);
  // Premiação já sem o rake (se ligado).
  const pool = useMemo(() => state?.tournament ? netPrizePool(prizePool(state.tournament, state.players, state.transactions), state.tournament) : 0, [state]);
  const clock = state?.tournament ? clockAt(state.tournament, now + serverOffset) : null;

  // Sorteio ao vivo: quando sai um novo resultado, os apelidos giram na tela (desacelerando) e o ganhador é revelado com fanfarra.
  const lastRaffle = useRef<number | null | undefined>(undefined);
  const [raffleShow, setRaffleShow] = useState<{ item: string; winner: string; spin: Spin | null; done: boolean } | null>(null);
  useEffect(() => {
    const t = state?.tournament; if (!t) return;
    const at = t.raffleAt ?? null;
    const first = lastRaffle.current === undefined;
    lastRaffle.current = at;
    if (first || !at || !t.raffleWinner || Date.now() + serverOffset - at > 60_000) return;
    const names = state!.players.filter((p) => (p.bonusBuys ?? 0) > 0).map((p) => p.nickname || p.name);
    const pool = names.length > 1 ? names : [t.raffleWinner, '…'];
    const item = t.raffleItem || 'Brinde';
    const winner = t.raffleWinner;
    // Mesma roleta do sorteio de mesas: a faixa de nomes desliza ~5 s e freia no ganhador.
    const duration = 5000;
    const strip = [...Array.from({ length: 40 }, (_, i) => pool[(i * 3 + 1) % pool.length]), winner];
    const timers: number[] = [];
    timers.push(window.setTimeout(() => setRaffleShow({ item, winner, spin: { key: at, strip, duration }, done: false }), 400));
    for (let k = 1; k <= 22; k++) timers.push(window.setTimeout(() => { if (soundOn) raffleTick(); }, 400 + duration * (1 - (1 - k / 22) ** 0.45) * 0.95));
    timers.push(window.setTimeout(() => { setRaffleShow({ item, winner, spin: null, done: true }); if (soundOn) raffleFanfare(); }, 400 + duration + 300));
    timers.push(window.setTimeout(() => setRaffleShow(null), 400 + duration + 15_000));
    setRaffleShow({ item, winner, spin: null, done: false });
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [state?.tournament?.raffleAt]); // eslint-disable-line react-hooks/exhaustive-deps

  // Áudio de despedida: toca sozinho quando chega uma eliminação nova com áudio (com o som do painel ativado).
  const lastElimination = useRef<number | null | undefined>(undefined);
  const farewellPlayer = useRef<HTMLAudioElement | null>(null);
  function playFarewell(url: string) { farewellPlayer.current?.pause(); const audio = new Audio(url); farewellPlayer.current = audio; void audio.play().catch(() => {}); }
  useEffect(() => {
    const t = state?.tournament; if (!t) return;
    const at = t.lastEliminationAt ?? null;
    const first = lastElimination.current === undefined;
    lastElimination.current = at;
    if (!first && at && t.lastEliminationAudio && soundOn && Date.now() + serverOffset - at < 120_000) playFarewell(t.lastEliminationAudio);
  }, [state?.tournament?.lastEliminationAt]); // eslint-disable-line react-hooks/exhaustive-deps

  // Alerta sonoro quando o nível muda (navegadores só liberam som depois de um clique na tela).
  // Entrar no intervalo toca o carrilhão; o alerta oficial toca quando o jogo começa ou volta.
  useEffect(() => {
    if (!clock) return;
    const changed = lastIndex.current !== null && lastIndex.current !== clock.index;
    if (changed && soundOn) {
      if (clock.level.kind === 'break') {
        breakChime();
        // No primeiro intervalo do torneio, o áudio especial toca depois das 3 notas.
        const firstBreak = levelsOf(state!.tournament!).findIndex((level) => level.kind === 'break');
        if (clock.index === firstBreak) window.setTimeout(() => void playSound(assetUrl(FIRST_BREAK_AUDIO)), CHIME_MS);
      }
      else void playAlert(state?.tournament?.alertAudioPath ?? '');
    }
    lastIndex.current = clock.index;
  }, [clock?.index]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!state) return <main className="grid min-h-screen place-items-center bg-[#0d0c0a]"><div className="text-center"><LoaderCircle className="mx-auto size-8 animate-spin text-[#c9a45a]" /><p className="mt-3 text-sm text-[#a48e6a]">Abrindo painel…</p>{error && <p className="mt-2 text-xs text-[#c36a56]">{error}</p>}</div></main>;
  if (!state.tournament) return <main className="grid min-h-screen place-items-center bg-[#0d0c0a] px-5 text-center text-[#f0e1b5]"><div><Trophy className="mx-auto size-8 text-[#c9a45a]" /><h1 className="mt-4 font-heading text-2xl font-bold uppercase tracking-[.04em]">Nenhum torneio em andamento</h1><p className="mt-2 text-sm text-[#a48e6a]">Confira o <Link href="/ranking" className="underline">ranking anual</Link> ou aguarde o início do próximo torneio.</p></div></main>;
  const active = state.players.filter((item) => item.status === 'active');
  const awards = prizeTable(pool, state.tournament);
  const firstSaved = awards.length - bubbleSavesOf(state.tournament).length; // índice do 1º salvo
  // Bolha: com as reentradas fechadas, quantas eliminações faltam para todos os que sobraram estarem premiados.
  const paidPlaces = awards.filter((value) => value > 0).length || awards.length;
  const toMoney = active.length - paidPlaces;
  const current = clock!;
  const isBreak = current.level.kind === 'break';
  const topInfo = topSpenderState(state.tournament, state.players, state.transactions, now + serverOffset);
  const topWinner = topInfo?.ready ? { names: topInfo.ids.map((id) => { const p = state.players.find((x) => x.id === id); return p ? (p.nickname || p.name) : ''; }).filter(Boolean).join(' · '), chips: topInfo.chips, count: topInfo.ids.length } : null;
  const levels = levelsOf(state.tournament);
  const upcoming = levels.slice(current.index + 1, current.index + 7);
  const upcomingNumbers = upcoming.reduce<number[]>((acc, level) => [...acc, (acc.at(-1) ?? current.levelNumber) + (level.kind === 'level' ? 1 : 0)], []);
  return (
    <main className={`display-bg relative isolate min-h-screen p-5 text-[#f0e1b5] lg:p-8 ${isBreak ? 'break-mode' : ''}`}>
      <BreakLayer fixed active={isBreak} background={BREAK_LAYER.page} />
      {raffleShow && (
        <div role="status" aria-live="assertive" onClick={() => raffleShow.done && setRaffleShow(null)} className="fixed inset-0 z-50 grid place-items-center bg-[#020b08]/85 p-6 text-center backdrop-blur-md">
          {raffleShow.done && <div aria-hidden className="raffle-confetti pointer-events-none absolute inset-0 overflow-hidden">{Array.from({ length: 40 }, (_, i) => <span key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 10) * 0.12}s`, background: ['#e3c578', '#65d19e', '#f7edcf', '#c9a45a'][i % 4] }} />)}</div>}
          <div>
            <p className="text-sm font-bold uppercase tracking-[.3em] text-[#8fdcb5] lg:text-lg">🎁 Sorteio · {raffleShow.item}</p>
            {raffleShow.done
              ? <p className="raffle-reveal mt-6 font-heading text-6xl font-bold text-[#f7edcf] drop-shadow-[0_0_40px_rgb(227_197_120/60%)] lg:text-9xl">{raffleShow.winner}</p>
              : <div className="mt-6 w-[90vw] max-w-[1400px]">{raffleShow.spin ? <Reel spin={raffleShow.spin} /> : <p className="py-6 font-heading text-5xl font-bold text-[#c7d2cd] lg:text-8xl">…</p>}</div>}
            {raffleShow.done && <p className="raffle-reveal mt-6 text-xl text-[#e3c578] lg:text-3xl">ganhou {raffleShow.item}!</p>}
          </div>
        </div>
      )}
      {/* Resultado do sorteio fica no topo só durante o intervalo; quando o jogo volta, some. */}
      {isBreak && state.tournament.raffleWinner && state.tournament.raffleAt && now + serverOffset - state.tournament.raffleAt < 60 * 60 * 1000 && (
        <div role="status" className="mx-auto mb-5 max-w-[1700px] rounded-[24px] border-2 border-[#65d19e]/60 bg-[linear-gradient(135deg,rgb(101_209_158/22%),rgb(101_209_158/6%))] p-6 text-center shadow-[0_0_40px_rgb(101_209_158/20%)]">
          <p className="text-xs font-bold uppercase tracking-[.2em] text-[#8fdcb5]">🎁 Sorteio{state.tournament.raffleItem ? `: ${state.tournament.raffleItem}` : ' do brinde'}</p>
          <p className="mt-2 font-heading text-4xl font-bold text-[#f7edcf] lg:text-6xl">{state.tournament.raffleWinner}</p>
          <p className="mt-2 text-sm text-[#c7d2cd]">Entre quem comprou o bônus buy-in</p>
        </div>
      )}
      {isBreak && topWinner && (
        <div role="status" className="mx-auto mb-5 max-w-[1700px] rounded-[24px] border-2 border-[#e3c578]/60 bg-[linear-gradient(135deg,rgb(227_197_120/22%),rgb(227_197_120/6%))] p-6 text-center shadow-[0_0_40px_rgb(227_197_120/18%)]">
          <p className="text-xs font-bold uppercase tracking-[.2em] text-[#e3c578]">💰 Prêmio do maior investimento</p>
          <p className="mt-2 font-heading text-4xl font-bold text-[#f7edcf] lg:text-6xl">{topWinner.names}</p>
          <p className="mt-2 text-lg text-[#f0e1b5]">ganha <strong>+{n(topWinner.chips)} fichas</strong>{topWinner.count > 1 ? ' cada' : ''}</p>
        </div>
      )}
      <header className="mx-auto mb-5 flex max-w-[1700px] flex-wrap items-center justify-between gap-3 border-b border-[#c9a45a]/20 pb-5">
        <div className="flex items-center gap-3"><span className="size-14 overflow-hidden rounded-full border-2 border-[#c9a45a]/60 shadow-[0_0_22px_rgba(201,164,90,.12)]"><img src="/baraiada-logo.jpg" alt="Baraiada Poker Club" width="56" height="56" className="size-full object-cover" /></span><div><p className="font-heading text-xl font-bold uppercase tracking-[.08em]">Baraiada</p><p className="text-[10px] font-bold uppercase tracking-[.2em] text-[#c9a45a]">Poker Club · Since 2025</p></div></div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:shrink-0 sm:justify-end"><PushToggle />{!soundOn && <button onClick={() => void enableSound()} className="flex items-center gap-2 rounded-full border border-[#c9a45a]/40 bg-[#c9a45a]/10 px-4 py-2 text-xs font-semibold text-[#f0e1b5] hover:bg-[#c9a45a]/20"><Volume2 className="size-4" /> Ativar som</button>}<Link href="/controle" className="hidden rounded-full border sm:inline-flex border-[#c9a45a]/25 px-4 py-2 text-xs font-semibold text-[#a48e6a] hover:bg-[#c9a45a]/8 hover:text-[#f0e1b5]">Voltar ao controle</Link></div>
      </header>
      {state.tournament.seatDrawAt && <SeatDrawBoard drawAt={state.tournament.seatDrawAt} players={state.players} serverOffset={serverOffset} onTick={() => { if (soundOn) raffleTick(); }} onDone={() => { if (soundOn) raffleFanfare(); }} />}
      {/* Última eliminação: sobreposição na parte de baixo da tela por 15 s, depois some. */}
      {state.tournament.lastEliminationName && state.tournament.lastEliminationAt && now + serverOffset - state.tournament.lastEliminationAt < 15_000 && (
        <div role="status" aria-live="polite" key={state.tournament.lastEliminationAt} className="elimination-toast fixed inset-x-0 bottom-0 z-40 px-4 pb-4 lg:px-8 lg:pb-8">
          <div className="mx-auto flex max-w-[1700px] flex-wrap items-center gap-4 rounded-[24px] border-2 border-[#c36a56]/70 bg-[linear-gradient(135deg,#3a1913,#1c0f0b)] px-6 py-5 shadow-[0_-10px_60px_rgb(0_0_0/60%),0_0_50px_rgb(195_106_86/35%)] lg:gap-6 lg:px-10 lg:py-7">
            <Flag className="size-8 shrink-0 text-[#e0846f] lg:size-12" />
            <div className="min-w-0 flex-1">
              <p className="font-heading text-3xl font-bold text-[#f7edcf] lg:text-5xl">{state.tournament.lastEliminationName} <span className="font-normal text-[#e0b8a8]">foi eliminado</span></p>
              {state.tournament.lastEliminationMessage && <p className="mt-2 break-words text-xl italic text-[#f0d9c8] lg:text-3xl">“{state.tournament.lastEliminationMessage}”</p>}
            </div>
            {state.tournament.lastEliminationAudio && <button type="button" onClick={() => playFarewell(state.tournament!.lastEliminationAudio!)} className="flex shrink-0 items-center gap-2 rounded-full border-2 border-[#e0846f]/60 bg-[#c36a56]/15 px-5 py-3 text-base font-bold text-[#f7edcf] hover:bg-[#c36a56]/30 lg:text-xl"><Volume2 className="size-5 lg:size-6" /> Ouvir despedida</button>}
          </div>
        </div>
      )}
      <div className="mx-auto grid max-w-[1700px] gap-4 xl:grid-cols-[1.2fr_.8fr]">
        <section style={borderStyle(isBreak, 'rgb(214 186 120 / 35%)')} className="relative isolate felt-card rounded-[24px] border border-[#c9a45a]/25 p-6 lg:p-9"><BreakLayer active={isBreak} background={BREAK_LAYER.hero} /><div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end"><div><div className="mb-4 flex items-center gap-2 text-xs font-bold uppercase tracking-[.16em] text-[#e0c477]"><span className="size-2 rounded-full bg-[#a8b878]" />{state.tournament.type}</div><h1 className="max-w-3xl break-words text-2xl font-bold sm:text-3xl lg:text-5xl">{state.tournament.name}</h1><p className="mt-3 text-sm text-[#c7ae7e]">{active.length} jogadores em jogo · {state.players.length} registrados · <span className="text-[#e0c477]">{[current.entryOpen && 'entradas abertas', current.rebuyOpen && 'rebuy aberto', current.addonOpen && 'add-on liberado'].filter(Boolean).join(' · ') || 'compras encerradas'}</span></p>{state.tournament.startingStack ? <p className="mt-1.5 text-sm text-[#e0c477]">Buy-in {n(state.tournament.startingStack)} fichas{state.tournament.reentryChips && state.tournament.reentryChips !== state.tournament.startingStack ? ` · rebuy ${n(state.tournament.reentryChips)}` : ''}{state.tournament.addonChips ? ` · add-on +${n(state.tournament.addonChips)}` : ''}{state.tournament.bonusChips && state.tournament.bonusValue ? ` · bônus +${n(state.tournament.bonusChips)}` : ''}</p> : null}
            {state.tournament.startsAt && !state.tournament.timerStartedAt && state.tournament.currentLevel === 0 && <p className="mt-2 inline-flex rounded-full border border-[#c9a45a]/40 bg-[#c9a45a]/10 px-3 py-1 text-sm font-semibold text-[#f0e1b5]">{startLabel(state.tournament.startsAt, now + serverOffset)}</p>}</div><div className={`rounded-xl border px-6 py-4 ${isBreak ? 'border-[#a8b878]/40 bg-[#a8b878]/10' : 'border-[#c9a45a]/20 bg-black/20'}`}><div className="mb-2 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.14em] text-[#c7ae7e]">{isBreak ? <><Coffee className="size-4 text-[#a8b878]" /> Intervalo · volta em</> : <><Clock3 className="size-4 text-[#e0c477]" /> Nível {current.levelNumber} · {current.running ? 'próxima subida' : 'pausado'}</>}</div><p className="font-mono text-5xl font-semibold tracking-[-.06em] lg:text-7xl">{formatClock(current.remaining)}</p></div></div><div className="mt-8 grid grid-cols-2 gap-3 border-t border-[#c9a45a]/20 pt-6 sm:grid-cols-4">{isBreak ? <div className="col-span-2 sm:col-span-4"><p className="text-[10px] font-bold uppercase tracking-[.13em] text-[#b49d73]">Ao voltar</p><p className="mt-2 font-mono text-2xl font-semibold">{current.next ? `${n(current.next.smallBlind)} / ${n(current.next.bigBlind)}${current.next.ante ? ` · ante ${n(current.next.ante)}` : ''}` : 'Fim da estrutura'}</p></div> : <>{[['Small blind', current.level.smallBlind], ['Big blind', current.level.bigBlind], ['Ante', current.level.ante]].map(([label, value]) => <div key={String(label)}><p className="text-[10px] font-bold uppercase tracking-[.13em] text-[#b49d73]">{label}</p><p className="mt-2 font-mono text-2xl font-semibold lg:text-3xl">{Number(value) ? n(Number(value)) : '—'}</p></div>)}<div><p className="text-[10px] font-bold uppercase tracking-[.13em] text-[#b49d73]">Intervalo</p><p className="mt-2 font-mono text-2xl font-semibold lg:text-3xl">{current.secondsToBreak !== null ? formatClock(current.secondsToBreak) : '—'}</p></div></>}</div></section>
        <section style={borderStyle(isBreak, 'rgb(214 186 120 / 30%)')} className="relative isolate rounded-[24px] border border-[#c9a45a]/25 bg-[linear-gradient(145deg,#2c1712,#17100c)] p-6 shadow-[inset_0_0_0_1px_rgba(201,164,90,.06)] lg:p-8"><BreakLayer active={isBreak} background={BREAK_LAYER.prize} /><p className="text-[10px] font-bold uppercase tracking-[.15em] text-[#c9a45a]">Premiação confirmada</p><p className="mt-3 font-heading text-4xl font-bold tracking-[-.02em]">{money(pool)}</p><p className="mt-2 text-xs text-[#a48e6a]">Divididos entre {awards.length} posições{state.tournament.prizeBonus ? ` · inclui ${money(state.tournament.prizeBonus)} de ${state.tournament.prizeBonusNote || 'incremento'}` : ''}</p>{!current.rebuyOpen && active.length > 1 && pool > 0 && (toMoney > 0
            ? <p className="mt-3 rounded-xl border border-[#e3c578]/40 bg-[#e3c578]/12 px-4 py-2.5 text-sm font-semibold text-[#f7edcf]">{toMoney === 1 ? '🫧 Bolha! Mais 1 eliminação e todos estão premiados' : `Faltam ${toMoney} eliminações para a premiação`}</p>
            : <p className="mt-3 rounded-xl border border-[#65d19e]/40 bg-[#65d19e]/12 px-4 py-2.5 text-sm font-semibold text-[#8fdcb5]">🏆 Premiação garantida para os {active.length} jogadores restantes</p>)}<div className="mt-6 grid gap-2 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">{awards.map((value, index) => <div key={index} className={`flex items-center justify-between rounded-lg border px-4 py-3 ${index < 3 ? 'border-[#c9a45a]/25 bg-[#c9a45a]/8' : 'border-white/7 bg-black/10'}`}><span className="text-xs font-bold text-[#c7ae7e]">{index + 1}º lugar{index >= firstSaved ? <span className="ml-1.5 rounded-full bg-[#e3c578]/15 px-1.5 py-0.5 text-[9px] uppercase tracking-[.08em] text-[#e3c578]">salvo</span> : null}</span><strong className="font-mono text-sm text-[#f7edcf]">{money(value)}</strong></div>)}</div></section>
      </div>
      <div className="mx-auto mt-4 grid max-w-[1700px] gap-4 xl:grid-cols-[1.2fr_.8fr]">
        <section style={borderStyle(isBreak, 'rgb(214 186 120 / 25%)')} className="relative isolate panel rounded-[22px] border border-[#c9a45a]/18"><BreakLayer active={isBreak} background={BREAK_LAYER.panel} /><div className="flex items-center gap-2 border-b border-[#c9a45a]/15 px-6 py-5"><Layers className="size-4 text-[#c9a45a]" /><h2 className="text-lg font-bold">Próximos níveis</h2></div><div className="grid gap-1 p-3">{upcoming.map((level, index) => { const upcomingNumber = upcomingNumbers[index]; return level.kind === 'break' ? <div key={`${level.id}-${index}`} className="flex items-center justify-between rounded-lg bg-[#a8b878]/8 px-4 py-3 text-[#cbd5a7]"><span className="flex items-center gap-2 text-sm font-semibold"><Coffee className="size-4" /> Intervalo</span><span className="font-mono text-sm">{level.durationMinutes} min</span></div> : <div key={`${level.id}-${index}`} className="grid grid-cols-[90px_1fr_auto] items-center gap-3 rounded-lg px-4 py-3 even:bg-[#c9a45a]/[.035]"><span className="text-xs font-bold uppercase tracking-[.1em] text-[#a48e6a]">Nível {upcomingNumber}</span><strong className="font-mono text-base text-[#f7edcf]">{n(level.smallBlind)} / {n(level.bigBlind)}{level.ante ? <span className="ml-2 text-xs font-normal text-[#a48e6a]">ante {n(level.ante)}</span> : null}</strong><span className="font-mono text-xs text-[#a48e6a]">{level.durationMinutes} min</span></div>; })}{!upcoming.length && <p className="py-10 text-center text-sm text-[#a48e6a]">Último nível da estrutura.</p>}</div></section>
        <section style={borderStyle(isBreak, 'rgb(214 186 120 / 25%)')} className="relative isolate panel rounded-[22px] border border-[#c9a45a]/18 p-6"><BreakLayer active={isBreak} background={BREAK_LAYER.panel} /><h2 className="text-lg font-bold">Resumo do field</h2><div className="mt-5 grid grid-cols-2 gap-3">{[['Ativos', active.length], ['Cadastrados', state.players.filter((p) => p.status === 'registered').length], ['Eliminados', state.players.filter((p) => p.status === 'eliminated').length], ['Entradas', state.players.reduce((s, p) => s + p.entries, 0)], ['Reentradas', state.players.reduce((s, p) => s + p.reentries, 0)], ['Add-ons', state.players.reduce((s, p) => s + p.addons, 0)]].map(([label, value]) => <div key={String(label)} className="rounded-lg border border-[#c9a45a]/12 bg-black/10 p-4"><p className="text-[10px] font-bold uppercase tracking-[.12em] text-[#8b7352]">{label}</p><p className="mt-2 text-2xl font-semibold text-[#f7edcf]">{value}</p></div>)}</div></section>
      </div>
    </main>
  );
}

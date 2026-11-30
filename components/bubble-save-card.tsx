'use client';

import { HandCoins, Undo2 } from 'lucide-react';
import { useState } from 'react';
import type { BubbleProposal } from '@/lib/bubble';

const money = (cents: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);

// Decisão da bolha (equipe): o admin propõe o valor para salvar o próximo colocado e acompanha a votação anônima.
export function BubbleSaveCard({ place, players, paid, suggestion, saves, proposal, saving, onPropose, onCancel, onUndo }: {
  place: number; players: number; paid: number; suggestion: number; saves: number[]; proposal: BubbleProposal | null | undefined; saving: boolean;
  onPropose: (amount: number) => Promise<boolean>; onCancel: () => Promise<boolean>; onUndo: () => Promise<boolean>;
}) {
  const [value, setValue] = useState(String(Math.max(5, Math.round(suggestion / 500) * 5)));
  const [dismissed, setDismissed] = useState<number | null>(null);
  const cents = Math.round(Number(value) * 100) || 0;
  const valid = cents > 0 && cents % 500 === 0;
  const open = proposal?.status === 'open';
  const canPropose = !open && players > paid && dismissed !== place;
  const firstSaved = paid - saves.length + 1;

  return (
    <section className="mb-4 rounded-[22px] border border-[#e3c578]/40 bg-[linear-gradient(135deg,rgb(227_197_120/14%),rgb(227_197_120/4%))] p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#e3c578] text-[#171008]"><HandCoins className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#e3c578]">Decisão da bolha · {players} jogadores, {paid} premiados</p>
          {open ? <>
            <p className="mt-1 text-lg font-semibold text-[#f7edcf]">Votação: salvar o {proposal!.place}º com {money(proposal!.amount)}</p>
            <p className="mt-1 text-sm text-[#c7ae7e]"><strong className="text-white">{proposal!.voted} de {proposal!.total}</strong> jogadores votaram. O voto é anônimo e o resultado sai quando todos votarem (só vale se todos aceitarem).</p>
            <button type="button" disabled={saving} onClick={() => void onCancel()} className="mt-3 h-9 rounded-lg border border-white/15 px-3 text-xs font-semibold text-[#f0e1b5] hover:bg-white/5">Cancelar votação</button>
          </> : <>
            {proposal && proposal.status !== 'open' && <p className={`mt-1 text-sm font-semibold ${proposal.status === 'approved' ? 'text-[#8fdcb5]' : 'text-[#e5a0a0]'}`}>{proposal.status === 'approved' ? `✅ Aprovado por todos: ${proposal.place}º salvo com ${money(proposal.amount)}.` : proposal.status === 'cancelled' ? 'Votação cancelada.' : `❌ Não aprovado (${proposal.accepted ?? 0} de ${proposal.total} aceitaram).`}</p>}
            {canPropose ? <>
              <p className="mt-1 text-lg font-semibold text-[#f7edcf]">Salvar o {place}º colocado?</p>
              <p className="mt-1 text-sm text-[#c7ae7e]">Sugira o valor: os jogadores em jogo votam pelo app, de forma anônima. O valor sai do prêmio total e os premiados dividem o restante pelos mesmos percentuais.</p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-2 text-sm text-[#c7ae7e]">R$<input aria-label={`Valor para o ${place}º colocado`} type="number" min="5" step="5" inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} className="h-10 w-28 rounded-lg border border-white/15 bg-black/25 px-3 text-right font-mono text-white" /></label>
                <button type="button" disabled={saving || !valid} onClick={() => void onPropose(cents)} className="h-10 rounded-lg bg-[#e3c578] px-4 text-sm font-bold text-[#171008] hover:bg-[#f0d48a] disabled:opacity-50">Propor aos jogadores</button>
                <button type="button" onClick={() => setDismissed(place)} className="h-10 rounded-lg border border-white/15 px-4 text-sm font-semibold text-[#f0e1b5] hover:bg-white/5">Não propor</button>
              </div>
              {!valid && <p className="mt-1 text-xs text-[#e5a0a0]">Use um valor terminado em 0 ou 5.</p>}
            </> : <p className="mt-1 text-sm text-[#c7ae7e]">{players > paid ? 'Sem nova proposta.' : 'Todos os jogadores restantes estão premiados.'}</p>}
          </>}
          {saves.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[#f0e1b5]">
              {saves.map((amount, i) => <span key={i} className="rounded-full border border-[#e3c578]/30 bg-black/20 px-3 py-1">{firstSaved + i}º salvo · {money(amount)}</span>)}
              <button type="button" disabled={saving} onClick={() => void onUndo()} className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[#a48e6a] underline hover:text-[#f0e1b5]"><Undo2 className="size-3" /> desfazer o último</button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

// Pedido de voto para o jogador (área do jogador e Meu Jogo da equipe).
export function BubbleVotePrompt({ proposal, onVoted }: { proposal: BubbleProposal | null | undefined; onVoted: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!proposal || !proposal.eligible) return null;
  async function vote(accept: boolean) {
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/jogador/bubble-vote', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ accept }) });
      const data = await response.json() as { error?: string };
      if (!response.ok) setError(data.error || 'Não foi possível votar.'); else onVoted();
    } catch { setError('Erro de conexão.'); } finally { setBusy(false); }
  }
  if (proposal.status !== 'open') return (
    <div role="status" className={`mb-4 rounded-[18px] border p-4 text-sm font-semibold ${proposal.status === 'approved' ? 'border-[#65d19e]/40 bg-[#65d19e]/10 text-[#8fdcb5]' : 'border-white/10 bg-black/10 text-[#c7ae7e]'}`}>
      {proposal.status === 'approved' ? `✅ Votação da bolha: todos aceitaram. O ${proposal.place}º recebe ${money(proposal.amount)}.` : proposal.status === 'cancelled' ? 'Votação da bolha cancelada.' : `❌ Votação da bolha: o ${proposal.place}º não foi salvo.`}
    </div>
  );
  return (
    <div role="alert" className="mb-4 rounded-[18px] border border-[#e3c578]/50 bg-[linear-gradient(135deg,rgb(227_197_120/18%),rgb(227_197_120/6%))] p-4 sm:p-5">
      <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#e3c578]">🗳️ Votação da bolha · anônima</p>
      <p className="mt-1 text-lg font-semibold text-[#f7edcf]">Salvar o {proposal.place}º colocado com {money(proposal.amount)}?</p>
      <p className="mt-1 text-sm text-[#c7ae7e]">O valor sai do prêmio total (os premiados recebem um pouco menos). Ninguém vê o seu voto; só vale se todos aceitarem.</p>
      {proposal.myVote ? <p className="mt-3 text-sm font-semibold text-[#8fdcb5]">Voto registrado · {proposal.voted} de {proposal.total} votaram. O resultado sai quando todos votarem.</p> : (
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => void vote(true)} className="h-10 rounded-lg bg-[#65d19e] px-4 text-sm font-bold text-[#062b16] hover:bg-[#7fe0b0] disabled:opacity-50">Aceito</button>
          <button type="button" disabled={busy} onClick={() => void vote(false)} className="h-10 rounded-lg border border-white/15 bg-white/[.04] px-4 text-sm font-semibold text-[#f0e1b5] hover:bg-white/10 disabled:opacity-50">Não aceito</button>
          <span className="self-center text-xs text-[#a48e6a]">{proposal.voted} de {proposal.total} votaram</span>
        </div>
      )}
      {error && <p className="mt-2 text-xs text-[#e5a0a0]">{error}</p>}
    </div>
  );
}

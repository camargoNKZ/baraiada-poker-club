'use client';

import { HandCoins, Undo2 } from 'lucide-react';
import { useState } from 'react';

const money = (cents: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);

// Decisão da bolha: salvar (ou não) o próximo colocado com um valor fixo, que sai do prêmio total.
export function BubbleSaveCard({ place, players, paid, suggestion, saves, saving, onSave, onUndo }: {
  place: number; players: number; paid: number; suggestion: number; saves: number[]; saving: boolean;
  onSave: (amount: number) => Promise<boolean>; onUndo: () => Promise<boolean>;
}) {
  const [value, setValue] = useState(String(Math.max(5, Math.round(suggestion / 500) * 5)));
  const [dismissed, setDismissed] = useState<number | null>(null);
  const cents = Math.round(Number(value) * 100) || 0;
  const valid = cents > 0 && cents % 500 === 0;
  const canSaveNext = players > paid && dismissed !== place;
  const firstSaved = paid - saves.length + 1;

  return (
    <section className="mb-4 rounded-[22px] border border-[#e3c578]/40 bg-[linear-gradient(135deg,rgb(227_197_120/14%),rgb(227_197_120/4%))] p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#e3c578] text-[#171008]"><HandCoins className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#e3c578]">Decisão da bolha · {players} jogadores, {paid} premiados</p>
          {canSaveNext ? <>
            <p className="mt-1 text-lg font-semibold text-[#f7edcf]">Salvar o {place}º colocado?</p>
            <p className="mt-1 text-sm text-[#c7ae7e]">O valor combinado sai do prêmio total; os premiados dividem o restante pelos mesmos percentuais.</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2 text-sm text-[#c7ae7e]">R$<input aria-label={`Valor para o ${place}º colocado`} type="number" min="5" step="5" inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} className="h-10 w-28 rounded-lg border border-white/15 bg-black/25 px-3 text-right font-mono text-white" /></label>
              <button type="button" disabled={saving || !valid} onClick={() => void onSave(cents)} className="h-10 rounded-lg bg-[#e3c578] px-4 text-sm font-bold text-[#171008] hover:bg-[#f0d48a] disabled:opacity-50">Salvar o {place}º com {valid ? money(cents) : 'R$ —'}</button>
              <button type="button" onClick={() => setDismissed(place)} className="h-10 rounded-lg border border-white/15 px-4 text-sm font-semibold text-[#f0e1b5] hover:bg-white/5">Não salvar</button>
            </div>
            {!valid && <p className="mt-1 text-xs text-[#e5a0a0]">Use um valor terminado em 0 ou 5.</p>}
          </> : <p className="mt-1 text-sm text-[#c7ae7e]">{players > paid ? 'Decidido: sem novo salvo.' : 'Todos os jogadores restantes estão premiados.'}</p>}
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

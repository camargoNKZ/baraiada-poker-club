'use client';

import { Calculator, Coins, Plus, Save, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { addonRecommendation, buildStack, DEFAULT_CHIPS, roundChips, sanitizeChips, type ChipCount } from '@/lib/chips';

const labelClass = 'text-[10px] font-bold uppercase tracking-[0.13em] text-[#789087]';
const fieldClass = 'mt-2 h-10 w-full rounded-xl border border-white/10 bg-[#081f18] px-3 text-sm text-white outline-none focus:border-[#d7b66a]/60';
const fmt = (n: number) => n.toLocaleString('pt-BR');
const money = (cents: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);

function ChipList({ title, amount, chips }: { title: string; amount: number; chips: number[] }) {
  const built = buildStack(amount, chips);
  return (
    <div className="rounded-xl border border-white/8 bg-black/10 p-3">
      <p className="text-[10px] font-bold uppercase tracking-[.12em] text-[#d7b66a]">{title} · {fmt(amount)} fichas</p>
      {built.chips.length ? <div className="mt-2 flex flex-wrap gap-1.5">{built.chips.map((c: ChipCount) => <span key={c.value} className="rounded-lg bg-white/[.06] px-2.5 py-1 font-mono text-xs text-white">{c.count} × {fmt(c.value)}</span>)}</div> : <p className="mt-2 text-xs text-[#8da79e]">Informe o valor.</p>}
      <p className="mt-1.5 text-[11px] text-[#8da79e]">{built.total} fichas por jogador{built.rest ? <span className="text-[#e5a0a0]"> · sobram {fmt(built.rest)}: use um valor que feche com a ficha de {fmt(sanitizeChips(chips)[0])}</span> : ''}</p>
    </div>
  );
}

// Configuração → Fichas: fichas disponíveis no clube, stack inicial (com a montagem) e calculadora de add-on.
type ChipValues = { startingStack: number; addonChips: number; reentryChips: number | null; bonusChips: number | null };
export function ChipsPanel({ entryValue, addonValue, reentryValue = 0, bonusValue = 0, startingStack, addonChips, reentryChips = null, bonusChips = null, saving, onSave, saveRef, hideSave = false }: {
  entryValue: number; addonValue: number; reentryValue?: number; bonusValue?: number;
  startingStack: number | null; addonChips: number | null; reentryChips?: number | null; bonusChips?: number | null; saving: boolean;
  onSave: (values: ChipValues) => Promise<boolean>;
  saveRef?: { current: { save: () => Promise<boolean>; dirty: boolean } | null }; hideSave?: boolean;
}) {
  const [chips, setChips] = useState<number[]>(DEFAULT_CHIPS);
  const [newChip, setNewChip] = useState('');
  const [chipsDirty, setChipsDirty] = useState(false);
  const [message, setMessage] = useState('');
  const [stack, setStack] = useState(String(startingStack ?? 20000));
  const initialPercent = startingStack && addonChips ? Math.round((addonChips / startingStack) * 100) : null;
  const [percent, setPercent] = useState(initialPercent ? String(initialPercent) : '');
  // Fichas do add-on digitadas direto (ex.: 125.000), em vez da proporção.
  const [addonDirect, setAddonDirect] = useState(addonChips && initialPercent && Math.abs((startingStack ?? 0) * initialPercent / 100 - addonChips) > 1 ? String(addonChips) : '');
  // Stack da reentrada (vazio = igual ao stack inicial) e fichas do bônus buy-in.
  const [reentry, setReentry] = useState(reentryChips ? String(reentryChips) : '');
  const [bonusStack, setBonusStack] = useState(bonusChips ? String(bonusChips) : '');

  useEffect(() => {
    void fetch('/api/settings/chips', { cache: 'no-store' }).then((r) => r.json()).then((d: { chips?: number[] }) => { if (d.chips?.length) setChips(d.chips); }).catch(() => undefined);
  }, []);

  const stackValue = Math.max(0, Math.round(Number(stack) || 0));
  const rec = useMemo(() => addonRecommendation(entryValue, addonValue, stackValue, chips), [entryValue, addonValue, stackValue, chips]);
  const usedPercent = Number(percent) || rec?.recommendedPercent || 0;
  const addonAmount = Number(addonDirect) > 0 ? Math.round(Number(addonDirect)) : stackValue ? roundChips((stackValue * usedPercent) / 100, chips) : 0;
  const reentryValueChips = Number(reentry) > 0 ? Math.round(Number(reentry)) : null;
  const bonusValueChips = Number(bonusStack) > 0 ? Math.round(Number(bonusStack)) : null;
  // Fichas por real: compara o add-on com o buy-in (mesmo valor = proporção "justa").
  const perRealEntry = entryValue ? stackValue / (entryValue / 100) : 0;
  const perRealAddon = addonValue ? addonAmount / (addonValue / 100) : 0;
  const bonus = perRealEntry ? Math.round((perRealAddon / perRealEntry - 1) * 100) : 0;

  async function saveChips() {
    const response = await fetch('/api/settings/chips', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chips }) });
    const data = await response.json() as { chips?: number[]; error?: string };
    if (response.ok && data.chips) { setChips(data.chips); setChipsDirty(false); setMessage('Fichas do clube salvas.'); } else setMessage(data.error || 'Não foi possível salvar as fichas.');
  }
  async function saveTournament() {
    if (!stackValue) { setMessage('Informe o stack inicial.'); return false; }
    const ok = await onSave({ startingStack: stackValue, addonChips: addonAmount, reentryChips: reentryValueChips, bonusChips: bonusValueChips });
    if (ok) setMessage('Fichas salvas no torneio.');
    return ok;
  }
  const chipsDirtyTournament = stackValue !== (startingStack ?? 0) || addonAmount !== (addonChips ?? 0) || reentryValueChips !== (reentryChips ?? null) || bonusValueChips !== (bonusChips ?? null);
  if (saveRef) saveRef.current = { save: saveTournament, dirty: chipsDirtyTournament };
  function addChip() {
    const value = Math.round(Number(newChip));
    if (!(value > 0)) return;
    setChips(sanitizeChips([...chips, value])); setNewChip(''); setChipsDirty(true);
  }

  return (
    <section className="panel mb-4 rounded-[22px] border border-white/8 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><div className="flex items-center gap-2"><Coins className="size-4 text-[#d7b66a]" /><h2 className="text-lg font-semibold text-white">Fichas</h2></div><p className="mt-1 text-xs text-[#718a81]">Fichas do clube, stack inicial, reentrada, bônus e add-on. A sugestão de blinds também usa essas fichas.</p></div>
        {!hideSave && <button type="button" disabled={saving} onClick={() => void saveTournament()} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#d7b66a] px-4 text-sm font-bold text-[#14251e] hover:bg-[#e5c779] disabled:opacity-50"><Save className="size-4" /> Salvar stack e add-on</button>}
      </div>

      <div className="mt-5">
        <p className={labelClass}>Fichas disponíveis no clube</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {chips.map((c) => <span key={c} className="inline-flex items-center gap-1 rounded-full border border-[#d7b66a]/30 bg-[#d7b66a]/10 py-1 pl-3 pr-1 font-mono text-sm text-[#f0e1b5]">{fmt(c)}<button type="button" aria-label={`Remover ficha de ${fmt(c)}`} onClick={() => { setChips(chips.filter((x) => x !== c)); setChipsDirty(true); }} className="grid size-6 place-items-center rounded-full text-[#a48e6a] hover:bg-white/10 hover:text-white"><X className="size-3" /></button></span>)}
          <span className="inline-flex items-center gap-1"><input aria-label="Nova ficha" type="number" min="1" placeholder="Valor" value={newChip} onChange={(e) => setNewChip(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addChip(); } }} className="h-8 w-24 rounded-lg border border-white/10 bg-[#081f18] px-2 text-sm text-white" /><button type="button" onClick={addChip} className="grid size-8 place-items-center rounded-lg border border-white/10 text-[#c7d2cd] hover:bg-white/5" aria-label="Adicionar ficha"><Plus className="size-4" /></button></span>
          {chipsDirty && <button type="button" onClick={() => void saveChips()} className="h-8 rounded-lg bg-[#d7b66a] px-3 text-xs font-bold text-[#14251e]">Salvar fichas do clube</button>}
        </div>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <div>
          <label className={labelClass}>Stack inicial (fichas)<input type="number" min="1" step="any" className={fieldClass} value={stack} onChange={(e) => setStack(e.target.value)} /></label>
          <p className="mt-1 text-[11px] text-[#8da79e]">Buy-in de {money(entryValue)}.</p>
          <div className="mt-3"><ChipList title="Montagem do stack" amount={stackValue} chips={chips} /></div>
          <label className={`mt-4 block ${labelClass}`}>Stack da reentrada (fichas)<input type="number" min="1" step="any" placeholder={`Igual ao stack inicial (${fmt(stackValue)})`} className={fieldClass} value={reentry} onChange={(e) => setReentry(e.target.value)} /></label>
          <p className="mt-1 text-[11px] text-[#8da79e]">Rebuy de {money(reentryValue)}. Deixe vazio para dar o mesmo stack da entrada.</p>
          {reentryValueChips ? <div className="mt-3"><ChipList title="Montagem da reentrada" amount={reentryValueChips} chips={chips} /></div> : null}
          <label className={`mt-4 block ${labelClass}`}>Fichas do bônus buy-in<input type="number" min="1" step="any" placeholder="Sem bônus" className={fieldClass} value={bonusStack} onChange={(e) => setBonusStack(e.target.value)} /></label>
          <p className="mt-1 text-[11px] text-[#8da79e]">{bonusValue ? `Bônus de ${money(bonusValue)} (definido na configuração do torneio).` : 'Defina o valor do bônus na configuração do torneio para oferecer aos jogadores.'}</p>
          {bonusValueChips ? <div className="mt-3"><ChipList title="Montagem do bônus" amount={bonusValueChips} chips={chips} /></div> : null}
        </div>
        <div>
          <div className="flex items-center gap-2"><Calculator className="size-4 text-[#d7b66a]" /><p className={labelClass}>Calculadora de add-on</p></div>
          <div className="mt-2 grid grid-cols-2 gap-3">
            <label className={labelClass}>Proporção do stack (%)<input type="number" min="1" step="any" placeholder={rec ? String(rec.recommendedPercent) : '50'} className={fieldClass} value={addonDirect ? (stackValue ? String(Math.round((Number(addonDirect) / stackValue) * 1000) / 10) : '') : percent} onChange={(e) => { setAddonDirect(''); setPercent(e.target.value); }} /></label>
            <label className={labelClass}>ou fichas do add-on<input type="number" min="1" step="any" placeholder={fmt(addonAmount)} className={fieldClass} value={addonDirect} onChange={(e) => setAddonDirect(e.target.value)} /></label>
          </div>
          {rec ? (
            <div className="mt-2 rounded-xl border border-[#d7b66a]/25 bg-[#d7b66a]/[.06] p-3 text-xs text-[#c7d2cd]">
              <p>O add-on custa <strong className="text-white">{money(addonValue)}</strong>, {rec.ratioPercent}% do buy-in. Proporção justa: <strong className="text-white">{rec.minPercent}%</strong> (mesmo valor por ficha). Com bônus para incentivar a compra: até {rec.maxPercent}%.</p>
              <p className="mt-1.5 font-semibold text-[#e3c578]">Recomendado: {rec.recommendedPercent}% · {fmt(rec.recommendedChips)} fichas</p>
              {(addonDirect || Number(percent) !== rec.recommendedPercent) && <button type="button" onClick={() => { setAddonDirect(''); setPercent(String(rec.recommendedPercent)); }} className="mt-2 h-8 rounded-lg border border-[#d7b66a]/40 px-3 font-semibold text-[#f0e1b5] hover:bg-[#d7b66a]/10">Usar recomendado</button>}
            </div>
          ) : <p className="mt-2 text-xs text-[#8da79e]">Defina os valores de buy-in e add-on na configuração do torneio para ver a recomendação.</p>}
          <p className="mt-2 text-xs text-[#c7d2cd]">Add-on de <strong className="text-white">{fmt(addonAmount)} fichas</strong>{perRealEntry ? <> · {bonus === 0 ? 'mesmo valor por ficha do buy-in' : bonus > 0 ? `${bonus}% mais fichas por real que o buy-in` : `${Math.abs(bonus)}% menos fichas por real que o buy-in`}</> : null}</p>
          <div className="mt-3"><ChipList title="Montagem do add-on" amount={addonAmount} chips={chips} /></div>
        </div>
      </div>
      {message && <p className="mt-3 text-xs text-[#d7b66a]">{message}</p>}
    </section>
  );
}

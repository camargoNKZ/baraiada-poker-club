'use client';
import { DEFAULT_MAX_BUYINS, normalizeType, TOURNAMENT_TYPES, typeDescription } from '@/lib/tournament-type';

import { Sparkles, X } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { defaultPercentages, money, percentagesTotal, type TournamentTemplate } from '@/lib/tournament';

const fieldClass = 'mt-2 h-10 w-full rounded-xl border border-white/10 bg-[#081f18] px-3 text-sm text-white outline-none placeholder:text-[#526960] focus:border-[#d7b66a]/60';
const labelClass = 'text-[10px] font-bold uppercase tracking-[0.13em] text-[#789087]';
const reais = (cents: number) => String(cents / 100);

// Configuração completa antes de criar o torneio: nome, valores, Pix, rake, premiação e estrutura de blinds.
// Vem pré-preenchida com a configuração do último torneio.
// Data/hora para o campo datetime-local (horário de Brasília).
const toLocalInput = (ms?: number | null) => ms ? new Date(ms - 3 * 3600_000).toISOString().slice(0, 16) : '';
const fromLocalInput = (value?: string) => value ? Date.parse(`${value}:00-03:00`) || null : null;

export function NewTournamentForm({ template, saving, error, onCancel, onSubmit }: {
  template: TournamentTemplate | null | undefined; saving: boolean; error: string;
  onCancel: () => void; onSubmit: (config: Record<string, unknown>) => void;
}) {
  const [form, setForm] = useState({
    name: template?.name ?? '', type: normalizeType(template?.type) as string, maxBuyins: String(template?.maxBuyins ?? DEFAULT_MAX_BUYINS),
    entryValue: reais(template?.entryValue ?? 5000), reentryValue: reais(template?.reentryValue ?? 5000), addonValue: reais(template?.addonValue ?? 3000),
    pixKey: template?.pixKey ?? '', prizeBonus: '', prizeBonusNote: '', bonusValue: '', timeChip: '', topSpenderChips: '', startsAt: '', rakeEnabled: template?.rakeEnabled ?? false, rakePercent: template?.rakePercent ? String(template.rakePercent) : '',
  });
  // Modelos de torneio salvos: escolher um preenche o formulário e leva junto as fichas e a estrutura de blinds.
  type Model = { id: number; name: string; config: Record<string, unknown> };
  const [models, setModels] = useState<Model[]>([]);
  const [modelId, setModelId] = useState('');
  const [modelExtras, setModelExtras] = useState<Record<string, unknown>>({});
  useEffect(() => { void fetch('/api/tournament-models', { cache: 'no-store' }).then((r) => r.json()).then((d: { models?: Model[] }) => setModels(d.models ?? [])).catch(() => undefined); }, []);
  function applyModel(id: string) {
    setModelId(id);
    const m = models.find((x) => String(x.id) === id);
    if (!m) { setModelExtras({}); return; }
    const c = m.config; const num = (v: unknown) => Number(v) || 0; const opt = (v: unknown) => (num(v) ? String(num(v)) : '');
    setForm((f) => ({ ...f, name: String(c.name ?? m.name), type: normalizeType(String(c.type ?? '')) as string, maxBuyins: String(c.maxBuyins ?? DEFAULT_MAX_BUYINS),
      entryValue: reais(num(c.entryValue)), reentryValue: reais(num(c.reentryValue)), addonValue: reais(num(c.addonValue)),
      bonusValue: num(c.bonusValue) ? reais(num(c.bonusValue)) : '', timeChip: opt(c.timeChip), topSpenderChips: opt(c.topSpenderChips),
      pixKey: String(c.pixKey ?? ''), prizeBonus: num(c.prizeBonus) ? reais(num(c.prizeBonus)) : '', prizeBonusNote: String(c.prizeBonusNote ?? ''),
      rakeEnabled: Boolean(c.rakeEnabled), rakePercent: num(c.rakePercent) ? String(num(c.rakePercent)) : '' }));
    if (Array.isArray(c.payoutPercentages) && c.payoutPercentages.length) setPercentages(c.payoutPercentages.map(String));
    setModelExtras({ levels: c.levels, startingStack: c.startingStack, addonChips: c.addonChips, reentryChips: c.reentryChips, bonusChips: c.bonusChips });
  }
  async function deleteModel() {
    const m = models.find((x) => String(x.id) === modelId);
    if (!m || !confirm(`Apagar o modelo "${m.name}"?`)) return;
    const d = await fetch(`/api/tournament-models?id=${m.id}`, { method: 'DELETE' }).then((r) => r.json()) as { models?: Model[] };
    setModels(d.models ?? []); setModelId(''); setModelExtras({});
  }
  const [percentages, setPercentages] = useState<string[]>((template?.payoutPercentages?.length ? template.payoutPercentages : defaultPercentages(3)).map(String));

  const numbers = percentages.map((v) => Number(v) || 0);
  const sum = percentagesTotal(numbers);
  const percentOk = numbers.length > 0 && Math.abs(sum - 100) < 0.01;
  const rakeOk = !form.rakeEnabled || (Number(form.rakePercent) > 0 && Number(form.rakePercent) <= 50);
  const canSubmit = form.name.trim().length > 0 && percentOk && rakeOk ;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;
    onSubmit({
      ...modelExtras,
      name: form.name.trim(), type: form.type, maxBuyins: Number(form.maxBuyins) || DEFAULT_MAX_BUYINS,
      entryValue: Math.round(Number(form.entryValue) * 100), reentryValue: Math.round(Number(form.reentryValue) * 100), addonValue: Math.round(Number(form.addonValue) * 100),
      pixKey: form.pixKey.trim(), prizeBonus: Math.round(Number(form.prizeBonus) * 100) || 0, prizeBonusNote: form.prizeBonusNote.trim(), bonusValue: Math.round(Number(form.bonusValue) * 100) || 0, timeChip: Math.round(Number(form.timeChip)) || 0, topSpenderChips: Math.round(Number(form.topSpenderChips)) || 0, startsAt: fromLocalInput(form.startsAt) ?? 0, rakeEnabled: form.rakeEnabled, rakePercent: form.rakeEnabled ? Number(form.rakePercent) : 0,
      payoutPercentages: numbers,
    });
  }


  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[#020b08]/80 p-4 backdrop-blur-sm sm:p-8">
      <form onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="new-t-title" className="mx-auto w-full max-w-3xl text-left rounded-[22px] border border-white/10 bg-[#0c281f] p-5 shadow-2xl sm:p-7">
        <div className="mb-5 flex items-start justify-between gap-3">
          <div><p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#d7b66a]">Começar novo torneio</p><h2 id="new-t-title" className="mt-2 text-2xl font-semibold text-white">Configure antes de abrir</h2><p className="mt-1 text-xs text-[#8da79e]">Valores e premiação. A estrutura de blinds e as fichas vêm da preparação na aba Controle.</p></div>
          <button type="button" aria-label="Fechar" onClick={onCancel} className="grid size-8 shrink-0 place-items-center rounded-full border border-white/8 text-[#8da79e] hover:text-white"><X className="size-4" /></button>
        </div>

        {models.length > 0 && <div className="mb-5 flex flex-wrap items-end gap-2 rounded-xl border border-[#d7b66a]/25 bg-[#d7b66a]/6 p-3">
          <label className={`min-w-0 flex-1 ${labelClass}`}>Começar de um modelo<select className={fieldClass} value={modelId} onChange={(e) => applyModel(e.target.value)}><option value="">— Sem modelo —</option>{models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
          {modelId && <button type="button" onClick={() => void deleteModel()} className="h-10 text-xs text-[#e5a0a0] underline">Apagar modelo</button>}
          {modelId && <p className="w-full text-[11px] text-[#8da79e]">Valores, premiação, fichas e estrutura de blinds vêm do modelo. Ajuste a data e o que mais precisar.</p>}
        </div>}
        <div className="grid gap-4 sm:grid-cols-3">
          <label className={`sm:col-span-2 ${labelClass}`}>Nome do torneio *<input required autoFocus maxLength={80} placeholder="Ex.: Main Event de Dezembro" className={fieldClass} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label className={labelClass}>Tipo<select className={fieldClass} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>{TOURNAMENT_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>{form.type === 'Reentrada limitada' && <label className={labelClass}>Limite de entradas + reentradas<input type="number" min="2" max="20" className={fieldClass} value={form.maxBuyins || ''} onChange={(e) => setForm({ ...form, maxBuyins: e.target.value })} /></label>}<p className="text-[11px] text-[#8da79e] sm:col-span-full">{typeDescription(form.type || '', Number(form.maxBuyins) || null)}. A entrada ou reentrada dupla conta como 2.</p>
          {([['entryValue', 'Entrada (R$)'], ['reentryValue', 'Reentrada (R$)'], ['addonValue', 'Add-on (R$)']] as const).map(([key, label]) => <label key={key} className={labelClass}>{label}<input required type="number" min="0" step="0.01" className={fieldClass} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} /></label>)}
<label className={` ${labelClass}`}>Bônus buy-in (R$)<input type="number" min="0" step="0.01" placeholder="Sem bônus" className={fieldClass} value={form.bonusValue || ''} onChange={(e) => setForm({ ...form, bonusValue: e.target.value })} /></label>
            <label className={` ${labelClass}`}>Time chip (fichas)<input type="number" min="0" step="100" placeholder="Sem time chip" className={fieldClass} value={form.timeChip || ''} onChange={(e) => setForm({ ...form, timeChip: e.target.value })} /><span className="mt-1 block text-[11px] font-normal normal-case tracking-normal text-[#8da79e]">Fichas extras para quem fizer a entrada ainda no 1º nível.</span></label>
            <label className={` ${labelClass}`}>Prêmio do maior investimento (fichas)<input type="number" min="0" step="100" placeholder="Sem prêmio" className={fieldClass} value={form.topSpenderChips || ''} onChange={(e) => setForm({ ...form, topSpenderChips: e.target.value })} /><span className="mt-1 block text-[11px] font-normal normal-case tracking-normal text-[#8da79e]">Anunciado no painel no intervalo, quando todos tiverem pago.</span></label>
            <label className={` ${labelClass}`}>Data e hora do torneio<input type="datetime-local" className={fieldClass} value={form.startsAt || ''} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} /></label>
            <label className={` ${labelClass}`}>Incremento na premiação (R$)<input type="number" min="0" step="0.01" placeholder="0" className={fieldClass} value={form.prizeBonus || ''} onChange={(e) => setForm({ ...form, prizeBonus: e.target.value })} /></label>
            <label className={` ${labelClass}`}>De onde vem o incremento<input maxLength={80} placeholder="Ex.: Fundo do anual 2026" className={fieldClass} value={form.prizeBonusNote || ''} onChange={(e) => setForm({ ...form, prizeBonusNote: e.target.value })} /></label>
            <p className="text-[11px] text-[#8da79e] sm:col-span-full">O incremento é somado ao prêmio depois do rake (não paga rake). Use para fundos como o do torneio anual pago mês a mês.</p>
                      <label className={`sm:col-span-2 ${labelClass}`}>Chave Pix para receber<input maxLength={140} placeholder="CPF, telefone, e-mail ou chave aleatória" className={fieldClass} value={form.pixKey} onChange={(e) => setForm({ ...form, pixKey: e.target.value })} /></label>
          <div><p className={labelClass}>Rake</p><div className="mt-2 flex h-10 items-center gap-2">
            <button type="button" role="switch" aria-checked={form.rakeEnabled} aria-label="Descontar rake" onClick={() => setForm({ ...form, rakeEnabled: !form.rakeEnabled })} style={{ position: 'relative', width: 44, height: 24, flexShrink: 0, borderRadius: 999, border: 'none', padding: 0, cursor: 'pointer', background: form.rakeEnabled ? '#c9a45a' : 'rgb(255 255 255 / 16%)' }}><span aria-hidden style={{ position: 'absolute', top: 3, left: 3, width: 18, height: 18, borderRadius: 999, background: form.rakeEnabled ? '#171008' : '#d8cfb8', transform: form.rakeEnabled ? 'translateX(20px)' : 'translateX(0)', transition: 'transform 160ms ease' }} /></button>
            {form.rakeEnabled ? <><input aria-label="Percentual do rake" type="number" min="0.5" max="50" step="0.5" value={form.rakePercent} onChange={(e) => setForm({ ...form, rakePercent: e.target.value })} className="h-9 w-20 rounded-lg border border-white/10 bg-[#081f18] px-2 text-right font-mono text-sm text-white outline-none" /><span className="text-xs text-[#789087]">%</span></> : <span className="text-xs text-[#8da79e]">Sem rake</span>}
          </div></div>
        </div>

        <div className="mt-6 border-t border-white/8 pt-5">
          <div className="flex flex-wrap items-end justify-between gap-3"><div><h3 className="text-sm font-semibold text-white">Divisão da premiação</h3><p className="mt-1 text-xs text-[#718a81]">Percentual por posição; precisa somar 100%. Valores saem em reais terminados em 0 ou 5.</p></div>
            <label className={labelClass}>Lugares<input aria-label="Lugares premiados" type="number" min="1" max="20" className={`${fieldClass} w-24`} value={percentages.length || ''} onChange={(e) => setPercentages(defaultPercentages(Math.max(1, Math.min(20, Number(e.target.value) || 1))).map(String))} /></label></div>
          <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">{percentages.map((value, index) => <label key={index} className="rounded-xl border border-white/8 bg-black/10 px-3 py-2"><span className="text-[10px] font-bold uppercase tracking-[.12em] text-[#d7b66a]">{index + 1}º</span><span className="mt-1 flex items-center gap-1"><input aria-label={`Percentual do ${index + 1}º lugar`} type="number" min="0" max="100" step="0.01" value={value} onChange={(e) => setPercentages(percentages.map((item, i) => i === index ? e.target.value : item))} className="h-8 w-full rounded-lg border border-white/10 bg-[#081f18] px-2 text-right font-mono text-sm text-white outline-none" /><span className="text-xs text-[#789087]">%</span></span></label>)}</div>
          <p className={`mt-2 text-xs font-semibold ${percentOk ? 'text-[#65d19e]' : 'text-[#e5a0a0]'}`}>Total: {sum.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%</p>
        </div>

        {error && <p className="mt-4 rounded-xl border border-[#d88383]/25 bg-[#d88383]/10 px-4 py-3 text-sm text-[#e5a0a0]">{error}</p>}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/8 pt-5">
          <p className="text-xs text-[#8da79e]">Entrada {money(Math.round(Number(form.entryValue) * 100) || 0)} · reentrada {money(Math.round(Number(form.reentryValue) * 100) || 0)} · add-on {money(Math.round(Number(form.addonValue) * 100) || 0)}</p>
          <div className="flex gap-2"><button type="button" onClick={onCancel} className="h-11 rounded-lg px-4 text-sm text-[#8da79e] hover:text-white">Cancelar</button><button type="submit" disabled={saving || !canSubmit} className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#d7b66a] px-5 text-sm font-bold text-[#14251e] hover:bg-[#e5c779] disabled:opacity-40"><Sparkles className="size-4" /> {saving ? 'Criando…' : 'Começar torneio'}</button></div>
        </div>
      </form>
    </div>
  );
}

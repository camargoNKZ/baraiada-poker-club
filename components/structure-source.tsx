'use client';

import { Bookmark, Clock3, ListOrdered, Plus, Save, SlidersHorizontal, Trash2, Wand2, X } from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { type BlindLevel, generateByRanges } from '@/lib/blinds';
import { PRESETS, recommendedDepth, suggestStructure } from '@/lib/blind-suggest';

type Template = { slot: number; name: string; levels: BlindLevel[]; updatedAt: number };
type Mode = 'suggest' | 'ranges' | 'models' | 'manual';

const fieldClass = 'mt-2 h-10 w-full rounded-xl border border-white/10 bg-[#081f18] px-3 text-sm text-white outline-none focus:border-[#d7b66a]/60';
const labelClass = 'text-[10px] font-bold uppercase tracking-[0.13em] text-[#789087]';
const chip = (active: boolean) => `inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${active ? 'bg-[#d7b66a] text-[#14251e]' : 'border border-white/10 text-[#c7d2cd] hover:bg-white/5'}`;

export function describe(levels: BlindLevel[]) {
  const play = levels.filter((l) => l.kind === 'level');
  const minutes = levels.reduce((s, l) => s + l.durationMinutes, 0);
  if (!play.length) return 'vazio';
  return `${play.length} níveis · ${levels.length - play.length} intervalos · ${play[0].smallBlind}/${play[0].bigBlind} até ${play.at(-1)!.smallBlind}/${play.at(-1)!.bigBlind} · ${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, '0')}`;
}

// Escolha da estrutura de blinds: sugestão pela duração, um dos 4 modelos salvos ou o gerador manual.
export function StructureSource({ current, onApply, manual, confirmReplace = false, defaultStack }: { current: BlindLevel[]; onApply: (levels: BlindLevel[]) => void; manual?: ReactNode; confirmReplace?: boolean; defaultStack?: number | null }) {
  const [mode, setMode] = useState<Mode>('suggest');
  const [input, setInput] = useState({ hours: '3', players: '12', stack: String(defaultStack || 20000) });
  const [chips, setChips] = useState<number[]>([]);
  useEffect(() => { void fetch('/api/settings/chips', { cache: 'no-store' }).then((r) => r.json()).then((d: { chips?: number[] }) => { if (d.chips?.length) setChips(d.chips); }).catch(() => undefined); }, []);
  const [templates, setTemplates] = useState<Template[]>([]);
  // Por faixas: "do nível 1 ao 10 a small sobe 500; do 11 ao 20 sobe 5.000".
  const [rangeForm, setRangeForm] = useState({ startSmall: '500', levelMinutes: '20', levelsPerBreak: '4', breakMinutes: '15', anteFromLevel: '4' });
  const [ranges, setRanges] = useState([{ untilLevel: '10', increment: '500' }, { untilLevel: '20', increment: '5000' }]);
  const rangeLevels = useMemo(() => generateByRanges({ startSmall: Number(rangeForm.startSmall), levelMinutes: Number(rangeForm.levelMinutes), levelsPerBreak: Number(rangeForm.levelsPerBreak), breakMinutes: Number(rangeForm.breakMinutes), anteFromLevel: Number(rangeForm.anteFromLevel), ranges: ranges.map((r) => ({ untilLevel: Number(r.untilLevel), increment: Number(r.increment) })) }), [rangeForm, ranges]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const suggestion = useMemo(() => suggestStructure({ hours: Number(input.hours), players: Number(input.players), stack: Number(input.stack), chips }), [input, chips]);

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/blind-templates', { cache: 'no-store' });
      const data = await response.json() as { templates?: Template[]; error?: string };
      if (response.ok) setTemplates(data.templates ?? []); else setMessage(data.error || 'Não foi possível carregar os modelos.');
    } catch { setMessage('Erro de conexão ao carregar os modelos.'); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  function apply(levels: BlindLevel[], label: string) {
    if (confirmReplace && !confirm(`Substituir a estrutura atual por “${label}”? Edições não salvas serão perdidas.`)) return;
    onApply(levels.map((l) => ({ ...l })));
    setMessage(`Estrutura “${label}” aplicada${confirmReplace ? '. Confira na tabela e clique em Salvar.' : '.'}`);
  }

  async function saveTo(slot: number, existing?: Template) {
    const name = prompt(`Nome do modelo ${slot}:`, existing?.name ?? '')?.trim();
    if (!name) return;
    if (existing && !confirm(`Substituir o modelo “${existing.name}” pela estrutura atual?`)) return;
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/blind-templates', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slot, name, levels: current }) });
      const data = await response.json() as { templates?: Template[]; error?: string };
      if (!response.ok) throw new Error(data.error || 'Não foi possível salvar.');
      setTemplates(data.templates ?? []); setMessage(`Modelo “${name}” salvo.`);
    } catch (reason) { setMessage(reason instanceof Error ? reason.message : 'Erro ao salvar.'); }
    finally { setBusy(false); }
  }

  async function remove(t: Template) {
    if (!confirm(`Apagar o modelo “${t.name}”?`)) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/blind-templates?slot=${t.slot}`, { method: 'DELETE' });
      const data = await response.json() as { templates?: Template[]; error?: string };
      if (!response.ok) throw new Error(data.error || 'Não foi possível apagar.');
      setTemplates(data.templates ?? []); setMessage(`Modelo “${t.name}” apagado.`);
    } catch (reason) { setMessage(reason instanceof Error ? reason.message : 'Erro ao apagar.'); }
    finally { setBusy(false); }
  }

  const hours = Number(input.hours);
  const stackValue = Number(input.stack) || 0;
  const range = recommendedDepth(hours || 3);
  const fmt = (n: number) => n.toLocaleString('pt-BR');
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={chip(mode === 'suggest')} onClick={() => setMode('suggest')}><Clock3 className="size-3.5" /> Pela duração</button>
        <button type="button" className={chip(mode === 'ranges')} onClick={() => setMode('ranges')}><ListOrdered className="size-3.5" /> Por faixas</button>
        <button type="button" className={chip(mode === 'models')} onClick={() => setMode('models')}><Bookmark className="size-3.5" /> Meus modelos{templates.length ? ` (${templates.length}/4)` : ''}</button>
        {manual && <button type="button" className={chip(mode === 'manual')} onClick={() => setMode('manual')}><SlidersHorizontal className="size-3.5" /> Manual</button>}
      </div>

      {mode === 'suggest' && <div className="mt-4">
        <p className="text-xs text-[#8da79e]">Escolha quanto tempo o torneio deve durar. A estrutura segue o padrão dos torneios ao vivo: stack inicial de 50 BB (turbo) a 150 BB (main event), subida num ritmo constante, intervalo a cada ~1h30 e ante a partir do 4º nível. Os blinds usam as fichas do clube (Configuração → Fichas): o small blind mínimo é a menor ficha.</p>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {PRESETS.map((p) => <button key={p.key} type="button" onClick={() => setInput({ ...input, hours: String(p.hours) })} className={`rounded-xl border p-3 text-left transition ${hours === p.hours ? 'border-[#d7b66a] bg-[#d7b66a]/12' : 'border-white/10 hover:bg-white/5'}`}><p className="text-sm font-semibold text-white">{p.label} · {p.hours}h</p><p className="mt-0.5 text-[11px] text-[#8da79e]">{p.detail}</p></button>)}
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <label className={labelClass}>Duração desejada (horas)<input type="number" min="1" max="12" step="any" className={fieldClass} value={input.hours} onChange={(e) => setInput({ ...input, hours: e.target.value })} /></label>
          <label className={labelClass}>Jogadores esperados<input type="number" min="2" max="500" className={fieldClass} value={input.players} onChange={(e) => setInput({ ...input, players: e.target.value })} /></label>
          <label className={labelClass}>Fichas iniciais (stack)<input type="number" min="100" step="any" className={fieldClass} value={input.stack} onChange={(e) => setInput({ ...input, stack: e.target.value })} /><span className={`mt-1 block text-[11px] font-semibold normal-case tracking-normal ${suggestion.depthBB >= range.min && suggestion.depthBB <= range.max ? 'text-[#65d19e]' : 'text-[#e3c578]'}`}>= {suggestion.depthBB} BB · recomendado para {range.label}: {range.min}–{range.max} BB{suggestion.depthBB < range.min ? ` · com o small blind mínimo de ${fmt(chips[0] ?? 100)}, use ${fmt(suggestion.recommendedStack)} fichas` : ''}</span></label>
        </div>
        <div className="mt-3 rounded-xl border border-[#d7b66a]/25 bg-[#d7b66a]/[.06] p-4">
          <p className="text-sm font-semibold text-white">{suggestion.plannedLevels} níveis de {suggestion.levelMinutes} min · intervalo de {suggestion.breakMinutes} min a cada {suggestion.levelsPerBreak} níveis</p>
          <p className="mt-1 text-xs text-[#c7d2cd]">Blinds de {suggestion.startBlinds} até {suggestion.endBlinds} no tempo previsto (+3 níveis extras caso demore) · sobe ~{suggestion.increasePercent}% por nível · ~{suggestion.totalChips.toLocaleString('pt-BR')} fichas em jogo contando reentradas.</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <div className="rounded-lg border border-white/8 bg-black/15 px-3 py-2"><p className="text-[10px] font-bold uppercase tracking-[.12em] text-[#d7b66a]">Fichas por jogador ({fmt(stackValue)})</p><p className="mt-1 text-xs text-white">{suggestion.chips.map((c) => `${c.count} × ${fmt(c.value)}`).join(' · ')}</p><p className="mt-0.5 text-[11px] text-[#8da79e]">{suggestion.chips.reduce((sum, c) => sum + c.count, 0)} fichas em {suggestion.chips.length} cores. Tire a cor menor da mesa quando o small blind não precisar mais dela.</p></div>
            <div className="rounded-lg border border-white/8 bg-black/15 px-3 py-2"><p className="text-[10px] font-bold uppercase tracking-[.12em] text-[#d7b66a]">Reentrada e add-on</p><p className="mt-1 text-xs text-white">Reentrada: {fmt(stackValue)} fichas (o mesmo stack)</p><p className="text-xs text-white">Add-on: {fmt(suggestion.addon.min)} a {fmt(suggestion.addon.max)} fichas</p><p className="mt-0.5 text-[11px] text-[#8da79e]">O add-on costuma dar de 50% a 100% do stack inicial.</p></div>
          </div>
          <p className="mt-2 font-mono text-[11px] leading-relaxed text-[#8da79e]">{suggestion.levels.map((l) => l.kind === 'break' ? '☕' : `${l.smallBlind}/${l.bigBlind}`).join('  ·  ')}</p>
          <button type="button" onClick={() => apply(suggestion.levels, `${input.hours}h`)} className="mt-3 inline-flex h-10 items-center gap-2 rounded-lg bg-[#d7b66a] px-4 text-sm font-bold text-[#14251e] hover:bg-[#e5c779]"><Wand2 className="size-4" /> Usar esta estrutura</button>
        </div>
      </div>}

      {mode === 'ranges' && <div className="mt-4">
        <p className="text-xs text-[#8da79e]">Defina quanto a small blind sobe a cada nível em cada faixa. A big blind é sempre o dobro da small.</p>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
          <label className={labelClass}>Small inicial<input type="number" min="1" step="any" className={fieldClass} value={rangeForm.startSmall} onChange={(e) => setRangeForm({ ...rangeForm, startSmall: e.target.value })} /></label>
          <label className={labelClass}>Minutos por nível<input type="number" min="1" step="any" className={fieldClass} value={rangeForm.levelMinutes} onChange={(e) => setRangeForm({ ...rangeForm, levelMinutes: e.target.value })} /></label>
          <label className={labelClass}>Intervalo a cada (níveis)<input type="number" min="0" step="any" className={fieldClass} value={rangeForm.levelsPerBreak} onChange={(e) => setRangeForm({ ...rangeForm, levelsPerBreak: e.target.value })} /></label>
          <label className={labelClass}>Minutos de intervalo<input type="number" min="1" step="any" className={fieldClass} value={rangeForm.breakMinutes} onChange={(e) => setRangeForm({ ...rangeForm, breakMinutes: e.target.value })} /></label>
          <label className={labelClass}>Ante a partir do nível<input type="number" min="0" step="any" className={fieldClass} value={rangeForm.anteFromLevel} onChange={(e) => setRangeForm({ ...rangeForm, anteFromLevel: e.target.value })} /></label>
        </div>
        <p className="mt-1 text-[11px] text-[#60786f]">Intervalo a cada 0 = sem intervalos. Ante a partir do nível 0 = sem ante (o ante, quando há, é igual à big blind).</p>
        <div className="mt-4 space-y-2">
          {ranges.map((r, i) => {
            const from = i === 0 ? 1 : (Number(ranges[i - 1].untilLevel) || 0) + 1;
            return <div key={i} className="flex flex-wrap items-center gap-2 rounded-xl border border-white/8 bg-black/10 p-3 text-sm text-[#c7d2cd]">
              <span>Do nível <strong className="text-white">{from}</strong> até o nível</span>
              <input aria-label={`Faixa ${i + 1}: até o nível`} type="number" min={from} className="h-10 w-20 rounded-lg border border-white/10 bg-[#081f18] px-2 text-right font-mono text-white" value={r.untilLevel} onChange={(e) => setRanges(ranges.map((x, j) => j === i ? { ...x, untilLevel: e.target.value } : x))} />
              <span>a small sobe</span>
              <input aria-label={`Faixa ${i + 1}: aumento da small`} type="number" min="0" className="h-10 w-28 rounded-lg border border-white/10 bg-[#081f18] px-2 text-right font-mono text-white" value={r.increment} onChange={(e) => setRanges(ranges.map((x, j) => j === i ? { ...x, increment: e.target.value } : x))} />
              <span>por nível</span>
              {ranges.length > 1 && <button type="button" aria-label={`Remover faixa ${i + 1}`} onClick={() => setRanges(ranges.filter((_, j) => j !== i))} className="ml-auto grid size-8 place-items-center rounded-lg text-[#d88383] hover:bg-[#d88383]/10"><X className="size-4" /></button>}
            </div>;
          })}
          <button type="button" onClick={() => setRanges([...ranges, { untilLevel: String((Number(ranges.at(-1)?.untilLevel) || 0) + 10), increment: ranges.at(-1)?.increment ?? '0' }])} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/10 px-3 text-xs font-semibold text-[#c7d2cd] hover:bg-white/5"><Plus className="size-3.5" /> Adicionar faixa</button>
        </div>
        <div className="mt-3 rounded-xl border border-[#d7b66a]/25 bg-[#d7b66a]/[.06] p-4">
          <p className="text-sm font-semibold text-white">{describe(rangeLevels)}</p>
          <p className="mt-2 font-mono text-[11px] leading-relaxed text-[#8da79e]">{rangeLevels.map((l) => l.kind === 'break' ? '☕' : `${l.smallBlind.toLocaleString('pt-BR')}/${l.bigBlind.toLocaleString('pt-BR')}`).join('  ·  ')}</p>
          <button type="button" onClick={() => apply(rangeLevels, 'por faixas')} className="mt-3 inline-flex h-10 items-center gap-2 rounded-lg bg-[#d7b66a] px-4 text-sm font-bold text-[#14251e] hover:bg-[#e5c779]"><Wand2 className="size-4" /> Usar esta estrutura</button>
        </div>
      </div>}

      {mode === 'models' && <div className="mt-4">
        <p className="text-xs text-[#8da79e]">Guarde até 4 estruturas que vocês montarem. “Salvar a atual aqui” grava a estrutura que está na tabela{confirmReplace ? '' : ' (a escolhida acima)'}.</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {[1, 2, 3, 4].map((slot) => {
            const t = templates.find((x) => x.slot === slot);
            return <div key={slot} className={`rounded-xl border p-3 ${t ? 'border-white/12 bg-black/10' : 'border-dashed border-white/10'}`}>
              <p className="text-[10px] font-bold uppercase tracking-[.12em] text-[#d7b66a]">Modelo {slot}</p>
              <p className="mt-1 text-sm font-semibold text-white">{t ? t.name : 'Vazio'}</p>
              <p className="mt-0.5 text-[11px] text-[#8da79e]">{t ? describe(t.levels) : 'Monte uma estrutura e salve aqui.'}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {t && <button type="button" disabled={busy} onClick={() => apply(t.levels, t.name)} className="h-8 rounded-lg bg-[#d7b66a] px-3 text-xs font-bold text-[#14251e] hover:bg-[#e5c779] disabled:opacity-50">Usar</button>}
                <button type="button" disabled={busy || !current.some((l) => l.kind === 'level')} onClick={() => void saveTo(slot, t)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/10 px-3 text-xs font-semibold text-[#c7d2cd] hover:bg-white/5 disabled:opacity-50"><Save className="size-3" /> {t ? 'Substituir pela atual' : 'Salvar a atual aqui'}</button>
                {t && <button type="button" disabled={busy} aria-label={`Apagar modelo ${t.name}`} onClick={() => void remove(t)} className="grid size-8 place-items-center rounded-lg text-[#d88383] hover:bg-[#d88383]/10 disabled:opacity-50"><Trash2 className="size-3.5" /></button>}
              </div>
            </div>;
          })}
        </div>
      </div>}

      {mode === 'manual' && manual && <div className="mt-4">{manual}</div>}
      {message && <p className="mt-3 text-xs text-[#d7b66a]">{message}</p>}
    </div>
  );
}

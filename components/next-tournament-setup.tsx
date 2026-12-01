'use client';

import { useCallback, useEffect, useState } from 'react';
import { BlindStructureEditor } from '@/components/blind-structure-editor';
import { ChipsPanel } from '@/components/chips-panel';
import type { BlindLevel } from '@/lib/blinds';
import type { NextSetup } from '@/lib/next-setup';

// Aba Controle sem torneio: prepara a estrutura de blinds, o stack e o add-on do próximo torneio.
// "Começar novo torneio" usa o que estiver salvo aqui.
export function NextTournamentSetup({ entryValue, addonValue }: { entryValue: number; addonValue: number }) {
  const [setup, setSetup] = useState<NextSetup | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { void fetch('/api/settings/next', { cache: 'no-store' }).then((r) => r.json()).then((d: NextSetup) => setSetup(d)).catch(() => setError('Não foi possível carregar a preparação.')); }, []);

  const save = useCallback(async (patch: Partial<NextSetup> | { blindLevels: Omit<BlindLevel, 'id'>[] }) => {
    setSaving(true); setError('');
    try {
      const response = await fetch('/api/settings/next', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(patch) });
      const data = await response.json() as NextSetup & { error?: string };
      if (!response.ok) { setError(data.error || 'Não foi possível salvar.'); return false; }
      setSetup(data); return true;
    } catch { setError('Erro de conexão.'); return false; }
    finally { setSaving(false); }
  }, []);

  if (!setup) return error ? <p className="mt-4 text-sm text-[#d88383]">{error}</p> : null;
  return (
    <section className="mt-6 text-left">
      <div className="mb-4"><p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#d7b66a]">Preparação do próximo torneio</p><p className="mt-1 text-sm text-[#789087]">Monte a estrutura de blinds e as fichas antes de começar. O novo torneio já nasce com o que estiver salvo aqui.</p></div>
      {error && <p className="mb-3 rounded-xl border border-[#d88383]/25 bg-[#d88383]/10 px-4 py-3 text-sm text-[#e5a0a0]">{error}</p>}
      <ChipsPanel key={`${setup.startingStack}-${setup.addonChips}-${setup.reentryChips}-${setup.bonusChips}`} entryValue={entryValue} addonValue={addonValue} startingStack={setup.startingStack} addonChips={setup.addonChips} reentryChips={setup.reentryChips} bonusChips={setup.bonusChips} saving={saving} onSave={(values) => save(values)} />
      <BlindStructureEditor key={JSON.stringify(setup.blindLevels)} levels={setup.blindLevels} currentIndex={-1} saving={saving} startingStack={setup.startingStack} onSave={(levels) => save({ blindLevels: levels })} />
    </section>
  );
}

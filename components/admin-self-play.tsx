'use client';
import { BubbleVotePrompt } from '@/components/bubble-save-card';

import { MyPrizes, type PrizeItem } from '@/components/my-prizes';
import { AddonPrompt, type ClaimStatus, PaymentAlert, shouldAskAddon, shouldShowPaymentAlert } from '@/components/payment-alert';
import { useLiveRefresh } from '@/hooks/use-live-refresh';
import { CircleDollarSign, Copy, Flag, LoaderCircle, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { money } from '@/lib/tournament';

type Tournament = { id: number; reentryChips?: number | null; bonusValue?: number; bonusChips?: number | null; startsAt?: number | null; startingStack?: number | null; addonChips?: number | null; entryDoubleValue?: number; name: string; type: string; entryValue: number; reentryValue: number; addonValue: number; payoutPlaces: number; eliminationOpen: boolean; entryOpen: boolean; rebuyOpen: boolean; addonOpen: boolean; pixKey: string };
type PlayerRow = { id: number; bonusBuys?: number; addonDeclined: boolean; status: string; entries: number; reentries: number; addons: number; chips: number; tableNo: string; selfEliminated: boolean; farewellMessage: string };
type Accounting = { charged: number; paid: number; balance: number };
type ExtractItem = { id: number; kind: string; quantity: number; totalAmount: number; createdAt: number };
type SelfProfile = { name: string; nickname: string; phone: string; email: string };
type SelfState = {
  needsProfile: boolean;
  admin?: SelfProfile;
  profile?: SelfProfile;
  roleLabel?: string;
  tournament?: Tournament | null;
  player?: PlayerRow | null;
  accounting?: Accounting;
  extract?: ExtractItem[];
  pool?: number;
  paymentClaim?: ClaimStatus;
  prizes?: PrizeItem[];
  requests?: { id: number; kind: string; quantity: number; withBonus: boolean; status: string; requestedAt: number }[];
  bubble?: import('@/lib/bubble').BubbleProposal | null;
};

export function AdminSelfPlay() {
  const [state, setState] = useState<SelfState | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [nickname, setNickname] = useState('');
  const [phone, setPhone] = useState('');
  const [eliminating, setEliminating] = useState(false);
  const [farewell, setFarewell] = useState('');

  const refresh = useCallback(async () => {
    try {
      const response = await fetch('/api/admin/self', { cache: 'no-store' });
      const data = await response.json() as SelfState & { error?: string };
      if (!response.ok) throw new Error(data.error || 'Não foi possível carregar seus dados.');
      setState(data); setError('');
      if (data.needsProfile && data.admin) { setNickname(data.admin.nickname || ''); setPhone(data.admin.phone || ''); }
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Erro de conexão.'); }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);
  useLiveRefresh(refresh);

  async function linkProfile() {
    setBusy(true); setError('');
    const response = await fetch('/api/admin/self', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'link', nickname, phone }) });
    const data = await response.json() as SelfState & { error?: string };
    setBusy(false);
    if (!response.ok) { setError(data.error || 'Não foi possível vincular o cadastro.'); return; }
    setState(data); setError('');
  }

  async function declineAddon() {
    setBusy(true); setError('');
    const response = await fetch('/api/admin/self', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'declineAddon' }) });
    const data = await response.json() as SelfState & { error?: string };
    setBusy(false);
    if (!response.ok) { setError(data.error || 'Não foi possível registrar sua resposta.'); return; }
    setState(data); setError('');
  }

  const [wantBonus, setWantBonus] = useState(false);
  // Pedidos aguardando o Financeiro (a equipe também precisa de aprovação).
  const pendingKinds = new Set((state?.requests ?? []).filter((r) => r.status === 'pending').flatMap((r) => r.withBonus ? [r.kind, 'bonus'] : [r.kind]));
  async function launch(kind: 'entry' | 'reentry' | 'addon' | 'bonus', quantity: number) {
    setBusy(true); setError('');
    const response = await fetch('/api/admin/self', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'launch', kind, quantity, withBonus: kind === 'entry' && wantBonus }) });
    const data = await response.json() as SelfState & { error?: string };
    setBusy(false);
    if (!response.ok) { setError(data.error || 'Não foi possível enviar o pedido.'); return; }
    setState(data); setError(''); setWantBonus(false);
  }

  async function reportElimination() {
    setBusy(true); setError('');
    const response = await fetch('/api/admin/self', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'eliminate', message: farewell }) });
    const data = await response.json() as SelfState & { error?: string };
    setBusy(false);
    if (!response.ok) { setError(data.error || 'Não foi possível reportar a eliminação.'); return; }
    setState(data); setError(''); setEliminating(false); setFarewell('');
  }

  if (!state) return <div className="panel grid min-h-[240px] place-items-center rounded-[22px] border border-white/8"><LoaderCircle className="size-6 animate-spin text-[#d7b66a]" /></div>;

  // Quantas fichas cada compra dá (stack inicial para entrada/reentrada; fichas do add-on).
  const stackChips = state?.tournament?.startingStack ?? 0;
  const addonChipsValue = state?.tournament?.addonChips ?? 0;
  const fichasFor = (n: number) => stackChips ? ` · ${(stackChips * n).toLocaleString('pt-BR')} fichas` : '';
  const rebuyChips = state?.tournament?.reentryChips || stackChips;
  const rebuyFichas = (n: number) => rebuyChips ? ` · ${(rebuyChips * n).toLocaleString('pt-BR')} fichas` : '';
  const addonFichas = () => addonChipsValue ? ` · +${addonChipsValue.toLocaleString('pt-BR')} fichas` : '';
  return (
    <section className="mx-auto max-w-2xl">
      {error && <div className="mb-4 rounded-xl border border-[#d88383]/25 bg-[#d88383]/10 px-4 py-3 text-sm text-[#e5a0a0]">{error}</div>}

      {state.needsProfile ? (
        <div className="panel rounded-[22px] border border-[#c9a45a]/20 p-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#e3c578]"><Copy className="size-4" /> Vincule seu cadastro de jogador</div>
          <p className="mt-2 text-xs text-[#a48e6a]">Como administrador você também joga — confirme seu apelido e telefone para liberar seus lançamentos de entrada, reentrada e add-on.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div><label className="mb-1 block text-[10px] font-bold uppercase tracking-[.1em] text-[#6f887f]">Apelido</label><input value={nickname} onChange={(e) => setNickname(e.target.value)} className="h-10 w-full rounded-lg border border-white/10 bg-[#081f18] px-3 text-sm text-white" placeholder="Apelido" /></div>
            <div><label className="mb-1 block text-[10px] font-bold uppercase tracking-[.1em] text-[#6f887f]">Telefone</label><input value={phone} onChange={(e) => setPhone(e.target.value)} className="h-10 w-full rounded-lg border border-white/10 bg-[#081f18] px-3 text-sm text-white" placeholder="Telefone" /></div>
          </div>
          <Button disabled={busy} onClick={linkProfile} className="mt-4 h-10 bg-[#d7b66a] px-4 font-bold text-[#14251e] hover:bg-[#e5c779]">Vincular cadastro</Button>
        </div>
      ) : !state.tournament ? (
        <><MyPrizes prizes={state.prizes} /><div className="panel rounded-[22px] border border-[#c9a45a]/20 px-6 py-12 text-center text-sm text-[#a48e6a]">Nenhum torneio ativo no momento.</div></>
      ) : (
        <>
          <MyPrizes prizes={state.prizes} />
          <BubbleVotePrompt proposal={state.bubble} onVoted={() => void refresh()} />
          {state.player && shouldAskAddon({ addonOpen: state.tournament.addonOpen, status: state.player.status, entries: state.player.entries, addons: state.player.addons, addonDeclined: state.player.addonDeclined, addonPending: pendingKinds.has('addon') }) ? <AddonPrompt addonValue={state.tournament.addonValue} addonChips={state.tournament.addonChips} busy={busy} onYes={() => launch('addon', 1)} onNo={declineAddon} /> : null}
          {state.player && state.accounting && !shouldAskAddon({ addonOpen: state.tournament.addonOpen, status: state.player.status, entries: state.player.entries, addons: state.player.addons, addonDeclined: state.player.addonDeclined, addonPending: pendingKinds.has('addon') }) && shouldShowPaymentAlert({ balance: state.accounting.balance, addons: state.player.addons, addonDeclined: state.player.addonDeclined, purchasesOver: !state.tournament.rebuyOpen && state.tournament.eliminationOpen , eliminated: state.player.status === 'eliminated'}) && <PaymentAlert spent={{ charged: state.accounting.charged, paid: state.accounting.paid }} balance={state.accounting.balance} pixKey={state.tournament.pixKey} claim={state.paymentClaim} onClaimed={() => void refresh()} />}
          <section className="panel mb-4 rounded-[22px] border border-[#c9a45a]/20 p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#d7b66a]">{state.tournament.type}</p><h1 className="mt-1 break-words text-xl font-semibold">{state.tournament.name}</h1></div>
              <div className="rounded-xl border border-white/8 bg-black/10 px-4 py-2 text-right"><p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#6f887f]">Premiação até o momento</p><p className="text-lg font-bold text-[#e3c578]">{money(state.pool ?? 0)}</p></div>
            </div>

            {state.player && (
              <div className="mt-5 grid grid-cols-3 gap-3">
                {[['Status', state.player.status === 'active' ? 'Em jogo' : state.player.status === 'eliminated' ? 'Eliminado' : 'Aguardando entrada'], ['Mesa', state.player.tableNo || '—'], ['Lançamentos', `${state.player.entries} ${state.player.entries === 1 ? 'entrada' : 'entradas'} · ${state.player.reentries} ${state.player.reentries === 1 ? 'reentrada' : 'reentradas'} · ${state.player.addons} add-on`]].map(([label, value]) => (
                  <div key={label} className="rounded-xl border border-white/8 bg-black/10 p-3"><p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#6f887f]">{label}</p><p className="mt-1 text-sm font-semibold text-[#e7ece9]">{value}</p></div>
                ))}
              </div>
            )}

            {(state.requests ?? []).some((r) => r.status === 'pending') && <div className="mt-5 rounded-xl border border-[#e3c578]/30 bg-[#e3c578]/8 p-3 text-sm text-[#e3c578]"><p className="font-semibold">Aguardando aprovação do Financeiro:</p><p className="mt-1 text-xs text-[#f0e1b5]">{(state.requests ?? []).filter((r) => r.status === 'pending').map((r) => `${({ entry: 'Entrada', reentry: 'Reentrada', addon: 'Add-on', bonus: 'Bônus buy-in' } as Record<string, string>)[r.kind] ?? r.kind}${r.quantity > 1 && r.kind !== 'addon' ? ' dupla' : ''}${r.withBonus ? ' + bônus' : ''}`).join(' · ')}</p><p className="mt-1 text-[11px] text-[#c7ae7e]">A equipe também passa pela aprovação. Outra pessoa do Financeiro ou outro administrador aprova.</p></div>}
            <div className="mt-5 flex flex-wrap gap-2 border-t border-white/8 pt-5">
              {!state.player || state.player.entries < 1 ? (
                state.tournament.entryOpen && <>
                  {(state.tournament.bonusValue ?? 0) > 0 && <label className="flex w-full cursor-pointer items-start gap-2 rounded-xl border border-[#e3c578]/30 bg-[#e3c578]/8 p-3 text-sm text-[#f7edcf]"><input type="checkbox" checked={wantBonus} onChange={(e) => setWantBonus(e.target.checked)} className="mt-0.5 size-4 accent-[#d7b66a]" /><span>Bônus buy-in ({money(state.tournament.bonusValue ?? 0)}{state.tournament.bonusChips ? ` · +${state.tournament.bonusChips.toLocaleString('pt-BR')} fichas` : ''} · concorre ao sorteio)<span className="block text-xs text-[#c7ae7e]">Marque para lançar junto com a entrada. Só uma vez.</span></span></label>}
                  <Button disabled={busy} onClick={() => launch('entry', 1)} className="h-auto min-h-10 max-w-full whitespace-normal py-2 text-left bg-[#d7b66a] px-4 font-bold text-[#14251e] hover:bg-[#e5c779]"><CircleDollarSign className="size-4" /> Solicitar entrada ({money(state.tournament.entryValue)}{fichasFor(1)})</Button>
                  <Button disabled={busy} onClick={() => launch('entry', 2)} className="h-auto min-h-10 max-w-full whitespace-normal py-2 text-left bg-[#d7b66a] px-4 font-bold text-[#14251e] hover:bg-[#e5c779]"><CircleDollarSign className="size-4" /> Solicitar entrada dupla ({money((state.tournament.entryDoubleValue ?? state.tournament.entryValue * 2))}{fichasFor(2)})</Button>
                </>
              ) : (
                <>
                  {/* Cada botão só aparece enquanto a ação está disponível. */}
                  {state.tournament.rebuyOpen && (state.player?.addons ?? 0) < 1 && <>
                    <Button disabled={busy} onClick={() => launch('reentry', 1)} variant="outline" className="h-auto min-h-10 max-w-full whitespace-normal py-2 text-left border-white/10 bg-white/[.03] px-4 text-white hover:bg-white/8"><CircleDollarSign className="size-4" /> Solicitar reentrada ({money(state.tournament.reentryValue)}{rebuyFichas(1)})</Button>
                    <Button disabled={busy} onClick={() => launch('reentry', 2)} variant="outline" className="h-auto min-h-10 max-w-full whitespace-normal py-2 text-left border-white/10 bg-white/[.03] px-4 text-white hover:bg-white/8"><CircleDollarSign className="size-4" /> Solicitar reentrada dupla ({money(state.tournament.reentryValue * 2)}{rebuyFichas(2)})</Button>
                  </>}
                  {/* Sem resposta ainda, o add-on é oferecido pela pergunta do intervalo; depois do "não", o botão permite mudar de ideia. */}
                  {(state.tournament.bonusValue ?? 0) > 0 && ((state.player?.bonusBuys ?? 0) > 0 || (state.tournament.entryOpen && (state.player?.addons ?? 0) < 1)) && (
                    <label className={`flex w-full items-start gap-2 rounded-xl border border-[#e3c578]/30 bg-[#e3c578]/8 p-3 text-sm text-[#f7edcf] ${(state.player?.bonusBuys ?? 0) > 0 ? '' : 'cursor-pointer'}`}>
                      <input type="checkbox" checked={(state.player?.bonusBuys ?? 0) > 0 || pendingKinds.has('bonus') || wantBonus} disabled={busy || (state.player?.bonusBuys ?? 0) > 0 || pendingKinds.has('bonus')} onChange={(e) => { if ((state.player?.entries ?? 0) < 1) setWantBonus(e.target.checked); else if (e.target.checked && confirm('Comprar o bônus buy-in? Só pode ser comprado uma vez.')) void launch('bonus', 1); }} className="mt-0.5 size-4 accent-[#d7b66a]" />
                      <span>Bônus buy-in ({money(state.tournament.bonusValue ?? 0)}{state.tournament.bonusChips ? ` · +${state.tournament.bonusChips.toLocaleString('pt-BR')} fichas` : ''} · concorre ao sorteio)<span className="block text-xs text-[#c7ae7e]">{(state.player?.bonusBuys ?? 0) > 0 ? '✓ Bônus adquirido.' : (state.player?.entries ?? 0) < 1 ? 'Marque para lançar junto com a entrada. Só uma vez.' : 'Opcional · só pode ser comprado uma vez.'}</span></span>
                    </label>
                  )}
                  {state.tournament.addonOpen && (state.player?.addons ?? 0) < 1 && state.player?.addonDeclined && (
                    <Button disabled={busy} onClick={() => launch('addon', 1)} variant="outline" className="h-auto min-h-10 max-w-full whitespace-normal py-2 text-left border-white/10 bg-white/[.03] px-4 text-white hover:bg-white/8"><Sparkles className="size-4" /> Solicitar add-on ({money(state.tournament.addonValue)}{addonFichas()})</Button>
                  )}
                  {state.tournament.eliminationOpen && state.player?.status === 'active' && (
                    <Button disabled={busy} onClick={() => setEliminating(true)} variant="outline" className="h-10 border-[#d88383]/30 bg-[#d88383]/8 px-4 text-[#e5a0a0] hover:bg-[#d88383]/15"><Flag className="size-4" /> Reportar eliminação</Button>
                  )}
                </>
              )}
            </div>

            {eliminating && (
              <div className="mt-4 rounded-xl border border-[#d88383]/25 bg-[#d88383]/8 p-4">
                <p className="mb-2 text-xs font-semibold text-[#e5a0a0]">Confirmar eliminação — você será marcado como eliminado deste torneio.</p>
                <textarea value={farewell} onChange={(e) => setFarewell(e.target.value)} maxLength={240} placeholder="Mensagem de despedida (opcional)" className="h-20 w-full rounded-lg border border-white/10 bg-[#081f18] p-3 text-sm text-white placeholder:text-[#526960]" />
                <div className="mt-3 flex gap-2">
                  <Button disabled={busy} onClick={reportElimination} className="h-9 bg-[#d88383] px-4 font-bold text-[#2b0f0f] hover:bg-[#e5a0a0]">Confirmar eliminação</Button>
                  <Button type="button" disabled={busy} onClick={() => { setEliminating(false); setFarewell(''); }} variant="ghost" className="h-9 text-[#8da79e] hover:bg-white/5 hover:text-white">Cancelar</Button>
                </div>
              </div>
            )}

            {state.player?.status === 'eliminated' && (
              state.player.selfEliminated ? (
                <div className="mt-4 rounded-xl border border-white/8 bg-black/10 p-4 text-sm text-[#a48e6a]">Você reportou sua eliminação.{state.player.farewellMessage && <span className="mt-1 block italic text-[#dce5e1]">"{state.player.farewellMessage}"</span>}</div>
              ) : (
                <div className="mt-4 rounded-xl border border-[#e3c578]/25 bg-[#e3c578]/8 p-4 text-sm text-[#e3c578]">Sua eliminação foi lançada por um administrador — como não foi você quem reportou, você fica inelegível para pontos neste torneio.</div>
              )
            )}
          </section>

          {state.player && (
            <section className="panel rounded-[22px] border border-white/8">
              <div className="border-b border-white/8 p-5"><div className="flex items-center justify-between gap-2"><h2 className="text-sm font-semibold text-white">Meus gastos</h2><a href="/minha-area" className="text-xs font-semibold text-[#d7b66a] hover:underline">Minha área →</a></div></div>
              <div className="grid grid-cols-3 gap-3 p-5">
                <div><p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#6f887f]">Cobrado</p><p className="mt-1 font-mono text-sm font-semibold text-white">{money(state.accounting?.charged ?? 0)}</p></div>
                <div><p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#6f887f]">Pago</p><p className="mt-1 font-mono text-sm font-semibold text-[#65d19e]">{money(state.accounting?.paid ?? 0)}</p></div>
                <div><p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#6f887f]">Saldo a pagar</p><p className={`mt-1 font-mono text-sm font-semibold ${(state.accounting?.balance ?? 0) > 0 ? 'text-[#e3c578]' : 'text-[#65d19e]'}`}>{money(state.accounting?.balance ?? 0)}</p></div>
              </div>
              <div className="divide-y divide-white/6 border-t border-white/8">
                {(state.extract ?? []).map((item) => <div key={item.id} className="flex items-center justify-between px-5 py-2.5 text-xs"><div><p className="text-[#dce5e1]">{item.kind}{item.quantity > 1 ? ` × ${item.quantity}` : ''}</p><p className="text-[#698179]">{new Date(item.createdAt).toLocaleString('pt-BR')}</p></div><strong className="font-mono text-white">{money(item.totalAmount)}</strong></div>)}
                {!(state.extract ?? []).length && <div className="px-5 py-6 text-center text-xs text-[#60786f]">Nenhum lançamento ainda.</div>}
              </div>
            </section>
          )}
        </>
      )}
    </section>
  );
}

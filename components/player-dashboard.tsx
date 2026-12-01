'use client';

import { MyPrizes, type PrizeItem } from '@/components/my-prizes';
import { AddonPrompt, type ClaimStatus, PaymentAlert, shouldAskAddon, shouldShowPaymentAlert } from '@/components/payment-alert';
import { useLiveRefresh } from '@/hooks/use-live-refresh';
import { BarChart3, CircleDollarSign, Clock3, ExternalLink, Flag, LoaderCircle, LogOut, Sparkles, Trophy, Tv, UserPlus } from 'lucide-react';
import { allowsReentry, remainingBuyins } from '@/lib/tournament-type';
import { PushToggle } from '@/components/push-toggle';
import { BubbleVotePrompt } from '@/components/bubble-save-card';
import { MyArea } from '@/components/my-area';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { getSupabaseBrowser } from '@/lib/supabase-browser';
import { money } from '@/lib/tournament';
import type { PlayerProfile } from '@/lib/player-auth';

type Tournament = { id: number; reentryChips?: number | null; bonusValue?: number; bonusChips?: number | null; startsAt?: number | null; startingStack?: number | null; addonChips?: number | null; entryDoubleValue?: number; name: string; type: string; maxBuyins: number | null; entryValue: number; reentryValue: number; addonValue: number; payoutPlaces: number; eliminationOpen: boolean; entryOpen: boolean; rebuyOpen: boolean; addonOpen: boolean; pixKey: string };
type PlayerRow = { id: number; bonusBuys?: number; addonDeclined: boolean; status: string; entries: number; reentries: number; addons: number; chips: number; tableNo: string; selfEliminated: boolean; farewellMessage: string };
type PlayerRequest = { id: number; kind: string; quantity: number; withBonus?: boolean; status: string; note: string; requestedAt: number; resolvedAt: number | null };
type Accounting = { charged: number; paid: number; balance: number };
type ExtractItem = { id: number; kind: string; quantity: number; totalAmount: number; createdAt: number };
type JogadorState = { profile: PlayerProfile; roleLabel: string; tournament: Tournament | null; player: PlayerRow | null; requests: PlayerRequest[]; accounting: Accounting; extract: ExtractItem[]; pool: number; paymentClaim: ClaimStatus; prizes: PrizeItem[]; bubble?: import('@/lib/bubble').BubbleProposal | null };

const kindLabel: Record<string, string> = { register: 'Inscrição', entry: 'Entrada', reentry: 'Reentrada', addon: 'Add-on', bonus: 'Bônus buy-in' };
const requestLabel = (kind: string, quantity: number, withBonus = false) => `${kindLabel[kind] ?? kind}${quantity > 1 && (kind === 'entry' || kind === 'reentry') ? ' dupla' : ''}${withBonus ? ' + bônus' : ''}`;
const statusLabel: Record<string, { label: string; className: string }> = {
  pending: { label: 'Aguardando aprovação', className: 'bg-[#e3c578]/15 text-[#e3c578]' },
  approved: { label: 'Aprovado', className: 'bg-[#65d19e]/15 text-[#65d19e]' },
  rejected: { label: 'Recusado', className: 'bg-[#d88383]/15 text-[#d88383]' },
};

export function PlayerDashboard({ profile }: { profile: PlayerProfile }) {
  const [state, setState] = useState<JogadorState | null>(null);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [eliminating, setEliminating] = useState(false);
  const [farewell, setFarewell] = useState('');
  const [tab, setTab] = useState<'jogo' | 'area'>('jogo');
  const [wantBonus, setWantBonus] = useState(false);
  const router = useRouter();

  const refresh = useCallback(async () => {
    try {
      const response = await fetch('/api/jogador/state', { cache: 'no-store' });
      const data = await response.json() as JogadorState & { error?: string };
      if (!response.ok) throw new Error(data.error || 'Não foi possível carregar seus dados.');
      setState(data); setError('');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Erro de conexão.'); }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);
  useLiveRefresh(refresh);

  async function sendRequest(kind: string, quantity = 1) {
    setSending(true); setError('');
    // A entrada leva junto o bônus buy-in quando o checkbox está marcado.
    const response = await fetch('/api/jogador/requests', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind, quantity, withBonus: kind === 'entry' && wantBonus }) });
    const data = await response.json() as { ok?: boolean; error?: string };
    setSending(false);
    if (!response.ok) { setError(data.error || 'Não foi possível enviar a solicitação.'); return; }
    void refresh();
  }

  async function reportElimination() {
    setSending(true); setError('');
    const response = await fetch('/api/jogador/eliminate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ message: farewell }) });
    const data = await response.json() as { ok?: boolean; error?: string };
    setSending(false);
    if (!response.ok) { setError(data.error || 'Não foi possível reportar a eliminação.'); return; }
    setEliminating(false); setFarewell('');
    void refresh();
  }

  async function logout() {
    await getSupabaseBrowser().auth.signOut();
    router.push('/login');
    router.refresh();
  }

  if (!state) return <main className="display-bg grid min-h-screen place-items-center text-[#f0e1b5]"><div className="text-center"><LoaderCircle className="mx-auto size-7 animate-spin text-[#d7b66a]" /><p className="mt-3 text-sm text-[#a48e6a]">Carregando…</p>{error && <p className="mt-2 text-xs text-[#c36a56]">{error}</p>}</div></main>;

  const pendingKinds = new Set(state.requests.filter((item) => item.status === 'pending').map((item) => item.kind));
  // Pergunta do add-on no 1º intervalo e, depois da resposta, o alerta de pagamento.
  // Quantas fichas cada compra dá (stack inicial para entrada/reentrada; fichas do add-on).
  const stackChips = state?.tournament?.startingStack ?? 0;
  const addonChipsValue = state?.tournament?.addonChips ?? 0;
  const fichasFor = (n: number) => stackChips ? ` · ${(stackChips * n).toLocaleString('pt-BR')} fichas` : '';
  const rebuyChips = state?.tournament?.reentryChips || stackChips;
  const rebuyFichas = (n: number) => rebuyChips ? ` · ${(rebuyChips * n).toLocaleString('pt-BR')} fichas` : '';
  const addonFichas = () => addonChipsValue ? ` · +${addonChipsValue.toLocaleString('pt-BR')} fichas` : '';
  const askAddon = Boolean(state.tournament && state.player && shouldAskAddon({ addonOpen: state.tournament.addonOpen, status: state.player.status, entries: state.player.entries, addons: state.player.addons, addonDeclined: state.player.addonDeclined, addonPending: pendingKinds.has('addon') }));
  // Bônus buy-in (checkbox separado, uma única vez): comprado, pedido (sozinho ou junto com a entrada) ou disponível.
  const bonusOffered = Boolean(state?.tournament && (state.tournament.bonusValue ?? 0) > 0);
  const bonusBought = (state?.player?.bonusBuys ?? 0) > 0;
  const bonusPending = Boolean(state?.requests.some((r) => r.status === 'pending' && (r.kind === 'bonus' || r.withBonus)));
  const bonusLabel = state?.tournament ? `Bônus buy-in (${money(state.tournament.bonusValue ?? 0)}${state.tournament.bonusChips ? ` · +${state.tournament.bonusChips.toLocaleString('pt-BR')} fichas` : ''} · concorre ao sorteio do brinde)` : '';
  // Quantas compras (entrada + reentradas) ainda cabem pelo tipo do torneio; null = sem limite.
  const buyinsLeft = state?.tournament && state.player ? remainingBuyins(state.tournament.type, state.tournament.maxBuyins, state.player.entries, state.player.reentries) : null;
  async function declineAddon() {
    setSending(true); setError('');
    const response = await fetch('/api/jogador/addon-decision', { method: 'POST' });
    const data = await response.json() as { ok?: boolean; error?: string };
    setSending(false);
    if (!response.ok) { setError(data.error || 'Não foi possível registrar sua resposta.'); return; }
    void refresh();
  }

  return (
    <main className="display-bg min-h-screen px-5 py-8 text-[#f0e1b5]">
      <div className={`mx-auto ${tab === 'area' ? 'max-w-4xl' : 'max-w-2xl'}`}>
        <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="size-11 overflow-hidden rounded-full border-2 border-[#c9a45a]"><img src="/baraiada-logo.jpg" alt="Baraiada Poker Club" width="44" height="44" className="size-full object-cover" /></span>
            <div><p className="flex items-center gap-2 text-sm font-semibold">{state.profile.name}<span className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-[.08em] ${state.roleLabel === 'Jogador' ? 'bg-[#65d19e]/12 text-[#65d19e]' : 'bg-[#d7b66a]/15 text-[#d7b66a]'}`}>{state.roleLabel}</span></p><p className="text-xs text-[#a48e6a]">{state.profile.email}</p></div>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <PushToggle context="app" label="Avisos" /><a href="/painel" target="_blank" className="flex items-center gap-1.5 rounded-full border border-white/10 px-3 py-2 text-xs font-semibold text-[#a48e6a] hover:text-[#f0e1b5]"><Tv className="size-3.5" /> Painel <ExternalLink className="size-3" /></a>
            <a href="/ranking" target="_blank" className="flex items-center gap-1.5 rounded-full border border-white/10 px-3 py-2 text-xs font-semibold text-[#a48e6a] hover:text-[#f0e1b5]"><Trophy className="size-3.5" /> Ranking <ExternalLink className="size-3" /></a>
            <button onClick={logout} className="flex items-center gap-1.5 rounded-full border border-white/10 px-3 py-2 text-xs font-semibold text-[#a48e6a] hover:text-[#f0e1b5]"><LogOut className="size-3.5" /> Sair</button>
          </div>
        </header>

        <nav aria-label="Seções" className="mb-6 flex rounded-full border border-white/8 bg-white/[0.035] p-1">
          {([['jogo', 'Meu jogo', CircleDollarSign], ['area', 'Minha área', BarChart3]] as const).map(([key, label, Icon]) => (
            <button key={key} type="button" onClick={() => setTab(key)} className={`flex flex-1 items-center justify-center gap-2 rounded-full px-3 py-2 text-xs font-semibold transition ${tab === key ? 'bg-[#c9a45a] text-[#171008]' : 'text-[#a48e6a] hover:text-[#f0e1b5]'}`}><Icon className="size-3.5" /> {label}</button>
          ))}
        </nav>

        {/* Avisos do intervalo aparecem em qualquer aba. */}
            <BubbleVotePrompt proposal={state.bubble} onVoted={() => void refresh()} />
            {state.tournament && askAddon && <AddonPrompt addonValue={state.tournament.addonValue} addonChips={state.tournament.addonChips} busy={sending} onYes={() => sendRequest('addon', 1)} onNo={declineAddon} />}
            {state.tournament && !askAddon && state.player && shouldShowPaymentAlert({ balance: state.accounting.balance, addons: state.player.addons, addonDeclined: state.player.addonDeclined, purchasesOver: !state.tournament.rebuyOpen && state.tournament.eliminationOpen , eliminated: state.player.status === 'eliminated'}) && <PaymentAlert spent={{ charged: state.accounting.charged, paid: state.accounting.paid }} balance={state.accounting.balance} pixKey={state.tournament.pixKey} claim={state.paymentClaim} onClaimed={() => void refresh()} />}
        {tab === 'area' ? <MyArea embedded /> : <>

        {error && <div className="mb-4 rounded-xl border border-[#d88383]/25 bg-[#d88383]/10 px-4 py-3 text-sm text-[#e5a0a0]">{error}</div>}

        <MyPrizes prizes={state.prizes} />

        {!state.tournament ? (
          <div className="panel rounded-[22px] border border-[#c9a45a]/20 px-6 py-12 text-center">
            <Trophy className="mx-auto size-7 text-[#d7b66a]" />
            <p className="mt-3 text-sm text-[#a48e6a]">Nenhum torneio ativo no momento. Volte mais tarde ou confira o <a href="/ranking" className="underline">ranking anual</a>.</p>
          </div>
        ) : (
          <>
            <section className="panel mb-4 rounded-[22px] border border-[#c9a45a]/20 p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#d7b66a]">{state.tournament.type}</p><h1 className="mt-1 break-words text-xl font-semibold">{state.tournament.name}</h1></div>
                {state.tournament.startingStack ? <div className="rounded-xl border border-white/8 bg-black/10 px-4 py-2 text-right"><p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#6f887f]">Fichas</p><p className="font-mono text-sm font-semibold text-white">{state.tournament.startingStack.toLocaleString('pt-BR')}{state.tournament.addonChips ? <span className="text-xs font-normal text-[#8da79e]"> · add-on +{state.tournament.addonChips.toLocaleString('pt-BR')}</span> : null}</p></div> : null}<div className="rounded-xl border border-white/8 bg-black/10 px-4 py-2 text-right"><p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#6f887f]">Premiação até o momento</p><p className="text-lg font-bold text-[#e3c578]">{money(state.pool)}</p></div>
              </div>

              {!state.player ? (
                pendingKinds.has('register') || pendingKinds.has('entry') ? (
                  <div className="mt-5 flex items-center gap-2 rounded-xl bg-[#e3c578]/10 px-4 py-3 text-sm text-[#e3c578]"><Clock3 className="size-4" /> Sua entrada foi solicitada e está aguardando aprovação. Ao ser aprovada, você já fica inscrito no torneio.</div>
                ) : (
                  <div className="mt-5">
                    <p className="mb-3 text-xs text-[#789087]">{state.tournament.entryOpen ? 'Você ainda não está no torneio. Solicite sua entrada para se inscrever.' : 'Você não está inscrito neste torneio.'}</p>
                    {state.tournament.entryOpen && bonusOffered && <label className="mb-3 flex cursor-pointer items-start gap-2 rounded-xl border border-[#e3c578]/30 bg-[#e3c578]/8 p-3 text-sm text-[#f7edcf]"><input type="checkbox" checked={wantBonus} onChange={(e) => setWantBonus(e.target.checked)} className="mt-0.5 size-4 accent-[#d7b66a]" /><span>{bonusLabel}<span className="block text-xs text-[#c7ae7e]">Opcional · só pode ser comprado uma vez.</span></span></label>}{state.tournament.entryOpen && <div className="flex flex-wrap gap-2">
                      <Button disabled={sending} onClick={() => sendRequest('entry', 1)} className="h-auto min-h-10 max-w-full whitespace-normal py-2 text-left bg-[#d7b66a] px-5 font-bold text-[#14251e] hover:bg-[#e5c779]"><UserPlus className="size-4" /> Solicitar entrada ({money(state.tournament.entryValue)}{fichasFor(1)})</Button>
                      {state.tournament.type !== 'Freezeout' && <Button disabled={sending} onClick={() => sendRequest('entry', 2)} className="h-auto min-h-10 max-w-full whitespace-normal py-2 text-left bg-[#d7b66a] px-5 font-bold text-[#14251e] hover:bg-[#e5c779]"><UserPlus className="size-4" /> Solicitar entrada dupla ({money((state.tournament.entryDoubleValue ?? state.tournament.entryValue * 2))}{fichasFor(2)})</Button>}
                    </div>}
                  </div>
                )
              ) : (
                <>
                  <div className="mt-5 grid grid-cols-2 gap-3">
                    {[['Status', state.player.status === 'active' ? 'Em jogo' : state.player.status === 'eliminated' ? 'Eliminado' : 'Aguardando entrada'], ['Mesa', state.player.tableNo || '—'], ['Lançamentos', `${state.player.entries} ${state.player.entries === 1 ? 'entrada' : 'entradas'} · ${state.player.reentries} ${state.player.reentries === 1 ? 'reentrada' : 'reentradas'} · ${state.player.addons} add-on`]].map(([label, value]) => (
                      <div key={label} className={`rounded-xl border border-white/8 bg-black/10 p-3 ${label === 'Lançamentos' ? 'col-span-2' : ''}`}><p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#6f887f]">{label}</p><p className="mt-1 text-sm font-semibold text-[#e7ece9]">{value}</p></div>
                    ))}
                  </div>
                  <div className="mt-5 flex flex-wrap gap-2 border-t border-white/8 pt-5">
                    {state.player.entries < 1 ? (<>
                      {state.tournament.entryOpen && bonusOffered && !pendingKinds.has('entry') && <label className="flex w-full cursor-pointer items-start gap-2 rounded-xl border border-[#e3c578]/30 bg-[#e3c578]/8 p-3 text-sm text-[#f7edcf]"><input type="checkbox" checked={wantBonus} onChange={(e) => setWantBonus(e.target.checked)} className="mt-0.5 size-4 accent-[#d7b66a]" /><span>{bonusLabel}<span className="block text-xs text-[#c7ae7e]">Opcional · só pode ser comprado uma vez.</span></span></label>}
                      {pendingKinds.has('entry') ? <span className="flex items-center gap-2 text-sm text-[#e3c578]"><Clock3 className="size-4" /> Entrada solicitada, aguardando aprovação.</span>
                      : state.tournament.entryOpen && <>
                        <Button disabled={sending} onClick={() => sendRequest('entry', 1)} className="h-auto min-h-10 max-w-full whitespace-normal py-2 text-left bg-[#d7b66a] px-4 font-bold text-[#14251e] hover:bg-[#e5c779]"><CircleDollarSign className="size-4" /> Solicitar entrada ({money(state.tournament.entryValue)}{fichasFor(1)})</Button>
                        {state.tournament.type !== 'Freezeout' && <Button disabled={sending} onClick={() => sendRequest('entry', 2)} className="h-auto min-h-10 max-w-full whitespace-normal py-2 text-left bg-[#d7b66a] px-4 font-bold text-[#14251e] hover:bg-[#e5c779]"><CircleDollarSign className="size-4" /> Solicitar entrada dupla ({money((state.tournament.entryDoubleValue ?? state.tournament.entryValue * 2))}{fichasFor(2)})</Button>}
                      </>}
                    </>
                    ) : (
                      <>
                        {/* Cada botão só aparece enquanto a ação está disponível. */}
                        {bonusOffered && (bonusBought || bonusPending || (state.tournament.entryOpen && state.player.addons < 1)) && (
                          <label className={`flex w-full items-start gap-2 rounded-xl border border-[#e3c578]/30 bg-[#e3c578]/8 p-3 text-sm text-[#f7edcf] ${bonusBought || bonusPending ? '' : 'cursor-pointer'}`}>
                            <input type="checkbox" checked={bonusBought || bonusPending} disabled={sending || bonusBought || bonusPending} onChange={(e) => { if (e.target.checked && confirm(`Comprar o ${bonusLabel}? Só pode ser comprado uma vez.`)) void sendRequest('bonus'); }} className="mt-0.5 size-4 accent-[#d7b66a]" />
                            <span>{bonusLabel}<span className="block text-xs text-[#c7ae7e]">{bonusBought ? '✓ Bônus adquirido · você está no sorteio.' : bonusPending ? 'Pedido enviado, aguardando aprovação.' : 'Opcional · só pode ser comprado uma vez.'}</span></span>
                          </label>
                        )}
                        {/* O add-on é a última compra: depois de pedido ou feito, some a reentrada. */}
                        {state.tournament.rebuyOpen && allowsReentry(state.tournament.type) && buyinsLeft !== 0 && state.player.addons < 1 && !pendingKinds.has('addon') && (pendingKinds.has('reentry')
                          ? <span className="flex items-center gap-2 text-sm text-[#e3c578]"><Clock3 className="size-4" /> Reentrada solicitada, aguardando aprovação.</span>
                          : <>
                            <Button disabled={sending} onClick={() => sendRequest('reentry', 1)} variant="outline" className="h-auto min-h-10 max-w-full whitespace-normal py-2 text-left border-white/10 bg-white/[.03] px-4 text-white hover:bg-white/8"><CircleDollarSign className="size-4" /> Solicitar reentrada ({money(state.tournament.reentryValue)}{rebuyFichas(1)})</Button>
                            {(buyinsLeft === null || buyinsLeft >= 2) && <Button disabled={sending} onClick={() => sendRequest('reentry', 2)} variant="outline" className="h-auto min-h-10 max-w-full whitespace-normal py-2 text-left border-white/10 bg-white/[.03] px-4 text-white hover:bg-white/8"><CircleDollarSign className="size-4" /> Solicitar reentrada dupla ({money(state.tournament.reentryValue * 2)}{rebuyFichas(2)})</Button>}
                            {buyinsLeft !== null && <span className="flex items-center text-xs text-[#8da79e]">Restam {buyinsLeft} {buyinsLeft === 1 ? 'reentrada' : 'reentradas'} ({state.tournament.maxBuyins} no total com a entrada)</span>}
                          </>)}
                        {!askAddon && state.tournament.addonOpen && state.player.addons < 1 && (
                          <Button disabled={sending || pendingKinds.has('addon')} onClick={() => sendRequest('addon')} variant="outline" className="h-auto min-h-10 max-w-full whitespace-normal py-2 text-left border-white/10 bg-white/[.03] px-4 text-white hover:bg-white/8"><Sparkles className="size-4" /> {pendingKinds.has('addon') ? 'Add-on solicitado' : `Solicitar add-on (${money(state.tournament.addonValue)}${addonFichas()})`}</Button>
                        )}
                        {state.tournament.eliminationOpen && state.player.status === 'active' && (
                          <Button disabled={sending} onClick={() => setEliminating(true)} variant="outline" className="h-10 border-[#d88383]/30 bg-[#d88383]/8 px-4 text-[#e5a0a0] hover:bg-[#d88383]/15"><Flag className="size-4" /> Reportar eliminação</Button>
                        )}
                      </>
                    )}
                  </div>

                  {eliminating && (
                    <div className="mt-4 rounded-xl border border-[#d88383]/25 bg-[#d88383]/8 p-4">
                      <p className="mb-2 text-xs font-semibold text-[#e5a0a0]">Confirmar eliminação — você será marcado como eliminado deste torneio.</p>
                      <textarea value={farewell} onChange={(e) => setFarewell(e.target.value)} maxLength={240} placeholder="Mensagem de despedida (opcional)" className="h-20 w-full rounded-lg border border-white/10 bg-[#081f18] p-3 text-sm text-white placeholder:text-[#526960]" />
                      <div className="mt-3 flex gap-2">
                        <Button disabled={sending} onClick={reportElimination} className="h-9 bg-[#d88383] px-4 font-bold text-[#2b0f0f] hover:bg-[#e5a0a0]">Confirmar eliminação</Button>
                        <Button type="button" disabled={sending} onClick={() => { setEliminating(false); setFarewell(''); }} variant="ghost" className="h-9 text-[#8da79e] hover:bg-white/5 hover:text-white">Cancelar</Button>
                      </div>
                    </div>
                  )}

                  {state.player.status === 'eliminated' && (
                    state.player.selfEliminated ? (
                      <div className="mt-4 rounded-xl border border-white/8 bg-black/10 p-4 text-sm text-[#a48e6a]">Você reportou sua eliminação.{state.player.farewellMessage && <span className="mt-1 block italic text-[#dce5e1]">"{state.player.farewellMessage}"</span>}{state.tournament.rebuyOpen && allowsReentry(state.tournament.type) && buyinsLeft !== 0 && state.player.addons < 1 && <span className="mt-2 block font-semibold text-[#e3c578]">Quer voltar? Peça uma reentrada acima — vale até o fim do 1º intervalo, quantas vezes quiser. Quando for aprovada, você volta para o jogo.</span>}</div>
                    ) : (
                      <div className="mt-4 rounded-xl border border-[#e3c578]/25 bg-[#e3c578]/8 p-4 text-sm text-[#e3c578]">Sua eliminação foi lançada por um administrador — como não foi você quem reportou, você fica inelegível para pontos neste torneio.</div>
                    )
                  )}
                </>
              )}
            </section>

            {state.player && (
              <section className="panel mb-4 rounded-[22px] border border-white/8">
                <div className="border-b border-white/8 p-5"><h2 className="text-sm font-semibold text-white">Meus gastos</h2></div>
                <div className="grid grid-cols-3 gap-3 p-5">
                  <div><p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#6f887f]">Cobrado</p><p className="mt-1 font-mono text-sm font-semibold text-white">{money(state.accounting.charged)}</p></div>
                  <div><p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#6f887f]">Pago</p><p className="mt-1 font-mono text-sm font-semibold text-[#65d19e]">{money(state.accounting.paid)}</p></div>
                  <div><p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#6f887f]">Saldo a pagar</p><p className={`mt-1 font-mono text-sm font-semibold ${state.accounting.balance > 0 ? 'text-[#e3c578]' : 'text-[#65d19e]'}`}>{money(state.accounting.balance)}</p></div>
                </div>
                <div className="divide-y divide-white/6 border-t border-white/8">
                  {state.extract.map((item) => <div key={item.id} className="flex items-center justify-between px-5 py-2.5 text-xs"><div><p className="text-[#dce5e1]">{item.kind}{item.quantity > 1 ? ` × ${item.quantity}` : ''}</p><p className="text-[#698179]">{new Date(item.createdAt).toLocaleString('pt-BR')}</p></div><strong className={`font-mono ${item.totalAmount < 0 ? 'text-[#65d19e]' : 'text-white'}`}>{money(item.totalAmount)}</strong></div>)}
                  {!state.extract.length && <div className="px-5 py-6 text-center text-xs text-[#60786f]">Nenhum lançamento ainda.</div>}
                </div>
              </section>
            )}

            <section className="panel rounded-[22px] border border-white/8">
              <div className="border-b border-white/8 p-5"><h2 className="text-sm font-semibold text-white">Minhas solicitações</h2></div>
              <div className="divide-y divide-white/6">
                {state.requests.map((item) => {
                  const status = statusLabel[item.status] ?? statusLabel.pending;
                  return <div key={item.id} className="flex items-center justify-between px-5 py-3 text-sm"><div><p className="font-medium text-[#dce5e1]">{requestLabel(item.kind, item.quantity, item.withBonus)}</p><p className="text-xs text-[#698179]">{new Date(item.requestedAt).toLocaleString('pt-BR')}</p></div><span className={`rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-[.08em] ${status.className}`}>{status.label}</span></div>;
                })}
                {!state.requests.length && <div className="px-5 py-8 text-center text-sm text-[#60786f]">Suas solicitações vão aparecer aqui.</div>}
              </div>
            </section>
          </>
        )}
        </>}
      </div>
    </main>
  );
}

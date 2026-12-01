// Mensagens prontas para o grupo do WhatsApp (abre o WhatsApp com o texto preenchido).
const brl = (cents: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
const medal = (position: number) => ['🥇', '🥈', '🥉'][position - 1] ?? `${position}º`;

export function openWhatsApp(text: string) {
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
}

type Announce = { name: string; entryValue: number; reentryValue: number; addonValue: number; pixKey?: string; startingStack?: number | null; reentryChips?: number | null; addonChips?: number | null; bonusValue?: number; bonusChips?: number | null; timeChip?: number | null; startsAt?: number | null };
const k = (chips?: number | null) => chips ? ` — ${chips >= 1000 && chips % 1000 === 0 ? `${chips / 1000}k` : chips.toLocaleString('pt-BR')} fichas` : '';

// Mensagem de divulgação no estilo do flyer: data/hora, buy-in, rebuy, add-on (com fichas) e bônus.
export function announcementText(t: Announce, origin: string) {
  const when = t.startsAt ? `📅 ${new Date(t.startsAt).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' })} • ${new Date(t.startsAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })}` : '';
  const rebuyChips = t.reentryChips || t.startingStack;
  return [
    '♠️ *Baraiada Poker Club*',
    `*${t.name}* está com inscrições abertas!`,
    when,
    '',
    `• Buy-in simples: ${brl(t.entryValue)}${k(t.startingStack)}`,
    `• Buy-in duplo: ${brl(t.entryValue * 2)}${k(t.startingStack ? t.startingStack * 2 : null)}`,
    `• Rebuy simples: ${brl(t.reentryValue)}${k(rebuyChips)} (até o fim do 1º intervalo)`,
    `• Rebuy duplo: ${brl(t.reentryValue * 2)}${k(rebuyChips ? rebuyChips * 2 : null)}`,
    `• Add-on: ${brl(t.addonValue)}${k(t.addonChips)} (só no 1º intervalo)`,
    t.timeChip ? `⏱️ Time chip: +${t.timeChip.toLocaleString('pt-BR')} fichas para quem entrar no 1º nível` : '',
    t.bonusValue ? `⭐ Bônus buy-in: ${brl(t.bonusValue)}${t.bonusChips ? ` — +${t.bonusChips >= 1000 && t.bonusChips % 1000 === 0 ? `${t.bonusChips / 1000}k` : t.bonusChips.toLocaleString('pt-BR')} fichas no stack inicial` : ''} + sorteio de brinde no intervalo` : '',
    t.pixKey ? `Pix: ${t.pixKey}` : '',
    '',
    `Faça sua inscrição: ${origin}/jogador`,
    `Acompanhe ao vivo: ${origin}/painel`,
  ].filter((line, i, all) => line || (all[i - 1] && i > 0)).join('\n');
}

export function resultText(t: { name: string; finishedAt: number | null }, results: { position: number; playerName: string; prize: number }[], origin: string) {
  const date = t.finishedAt ? ` (${new Date(t.finishedAt).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })})` : '';
  const podium = results.filter((r) => r.prize > 0 || r.position <= 3).map((r) => `${medal(r.position)} ${r.playerName}${r.prize ? ` — ${brl(r.prize)}` : ''}`);
  return ['♠️ *Baraiada Poker Club*', `🏆 Resultado: *${t.name}*${date}`, '', ...podium, '', 'Parabéns aos premiados!', `Ranking: ${origin}/ranking`].join('\n');
}

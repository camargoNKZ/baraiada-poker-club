import { redirect } from 'next/navigation';

// As solicitações agora ficam na aba Ao vivo do controle.
export default async function SolicitacoesPage({ searchParams }: { searchParams: Promise<{ ver?: string }> }) {
  const { ver } = await searchParams;
  redirect(`/controle${ver ? `?ver=${encodeURIComponent(ver)}` : ''}#solicitacoes`);
}

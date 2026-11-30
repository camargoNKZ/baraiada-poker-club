import { redirect } from 'next/navigation';

// O histórico agora é uma aba de Equipe.
export default async function HistoricoPage({ searchParams }: { searchParams: Promise<{ torneio?: string }> }) {
  const { torneio } = await searchParams;
  redirect(`/controle/admins?aba=historico${torneio ? `&torneio=${encodeURIComponent(torneio)}` : ''}`);
}

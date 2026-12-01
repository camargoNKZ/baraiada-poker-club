import { redirect } from 'next/navigation';

// As solicitações agora ficam na tela Financeiro.
export default async function SolicitacoesPage({ searchParams }: { searchParams: Promise<{ ver?: string }> }) {
  const { ver } = await searchParams;
  redirect(`/controle/financeiro${ver ? `?ver=${encodeURIComponent(ver)}` : ''}`);
}

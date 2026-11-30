import { redirect } from 'next/navigation';

// "Minha área" da equipe agora é uma aba do Meu Jogo.
export default async function MinhaAreaControlePage({ searchParams }: { searchParams: Promise<{ ver?: string }> }) {
  const { ver } = await searchParams;
  redirect(`/controle/meu-jogo?aba=area${ver ? `&ver=${encodeURIComponent(ver)}` : ''}`);
}

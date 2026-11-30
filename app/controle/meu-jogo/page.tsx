import { redirect } from 'next/navigation';
import { getAdminUser, nonStaffRedirectPath, resolveViewAs } from '@/lib/admin-auth';
import { SiteHeader } from '@/components/site-header';
import { AdminSelfPlay } from '@/components/admin-self-play';
import { MyArea } from '@/components/my-area';
import { PageTabs } from '@/components/page-tabs';

export const dynamic = 'force-dynamic';

// Meu Jogo (lançamentos no torneio atual) e Minha área (estatísticas do ano) numa página só, em abas.
export default async function MeuJogoPage({ searchParams }: { searchParams: Promise<{ ver?: string; aba?: string }> }) {
  const admin = await getAdminUser();
  if (!admin) redirect(await nonStaffRedirectPath());
  const { ver, aba } = await searchParams;
  const { viewAs, can } = resolveViewAs(admin, ver);
  const suffix = viewAs === 'admin' ? '' : `ver=${viewAs}`;
  const area = aba === 'area';
  return (
    <main className="display-bg min-h-screen text-[#f0e1b5]">
      <SiteHeader adminEmail={admin.email} permissions={can} viewAs={viewAs} canPreview={admin.isAdmin} />
      <PageTabs active={area ? 'area' : 'jogo'} tabs={[{ key: 'jogo', label: 'Meu jogo', href: `/controle/meu-jogo${suffix ? `?${suffix}` : ''}` }, { key: 'area', label: 'Minha área', href: `/controle/meu-jogo?aba=area${suffix ? `&${suffix}` : ''}` }]} />
      <div className="px-5 py-8">
        {area ? <div className="mx-auto max-w-4xl"><MyArea embedded /></div> : <AdminSelfPlay />}
      </div>
    </main>
  );
}

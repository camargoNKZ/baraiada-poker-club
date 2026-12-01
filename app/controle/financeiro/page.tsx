import { redirect } from 'next/navigation';
import { getAdminUser, nonStaffRedirectPath, resolveViewAs } from '@/lib/admin-auth';
import { SiteHeader } from '@/components/site-header';
import { FinanceDashboard } from '@/components/finance-dashboard';

export const dynamic = 'force-dynamic';

// Tela do Financeiro: solicitações, pagamentos informados e entrega de fichas.
export default async function FinanceiroPage({ searchParams }: { searchParams: Promise<{ ver?: string }> }) {
  const admin = await getAdminUser();
  if (!admin) redirect(await nonStaffRedirectPath());
  const { viewAs, can } = resolveViewAs(admin, (await searchParams).ver);
  if (!can.finance) redirect(viewAs === 'admin' ? '/controle' : `/controle?ver=${viewAs}`);
  return (
    <main className="display-bg min-h-screen text-[#f0e1b5]">
      <SiteHeader adminEmail={admin.email} permissions={can} viewAs={viewAs} canPreview={admin.isAdmin} />
      <FinanceDashboard />
    </main>
  );
}

import { redirect } from 'next/navigation';
import { getAdminUser, nonStaffRedirectPath } from '@/lib/admin-auth';
import { getSupabase } from '@/lib/supabase-server';
import { loadMembers } from '@/lib/roles';
import { SiteHeader } from '@/components/site-header';
import { AdminsPanel } from '@/components/admins-panel';
import { AuditLogView, type AuditEntry } from '@/components/audit-log';
import { PageTabs } from '@/components/page-tabs';

export const dynamic = 'force-dynamic';

// Equipe: cargos e convites (aba Equipe) e o histórico de ações (aba Histórico).
export default async function AdminsPage({ searchParams }: { searchParams: Promise<{ aba?: string; torneio?: string }> }) {
  const admin = await getAdminUser();
  if (!admin) redirect(await nonStaffRedirectPath());
  if (!admin.can.admin) redirect('/controle');
  const { aba, torneio } = await searchParams;
  const db = getSupabase();
  const tabs = <PageTabs active={aba === 'historico' ? 'historico' : 'equipe'} tabs={[{ key: 'equipe', label: 'Equipe', href: '/controle/admins' }, { key: 'historico', label: 'Histórico', href: '/controle/admins?aba=historico' }]} />;

  if (aba === 'historico') {
    const tournamentsResult = await db.from('tournaments').select('id, name, status').order('id', { ascending: false }).limit(50);
    const tournaments = (tournamentsResult.data ?? []) as { id: number; name: string; status: string }[];
    // Padrão: torneio ativo (ou o mais recente). "todos" mostra tudo.
    const selected = torneio === 'todos' ? 'todos' : String(Number(torneio) || (tournaments.find((t) => t.status === 'active') ?? tournaments[0])?.id || 'todos');
    let query = db.from('audit_log').select('id, tournament_id, actor_name, action, summary, created_at').order('created_at', { ascending: false }).limit(1000);
    if (selected !== 'todos') query = query.eq('tournament_id', Number(selected));
    // Ações do administrador master (organização do torneio) não aparecem aqui.
    const masters = await db.from('admin_profiles').select('user_id').eq('is_master', true);
    const masterIds = (masters.data ?? []).map((m) => m.user_id as string);
    if (masterIds.length) query = query.or(`actor_id.is.null,actor_id.not.in.(${masterIds.join(',')})`);
    const { data } = await query;
    return <main className="min-h-screen bg-background text-foreground"><SiteHeader adminEmail={admin.email} permissions={admin.can} canPreview={admin.isAdmin} />{tabs}<AuditLogView entries={(data ?? []) as AuditEntry[]} tournaments={tournaments} selected={selected} /></main>;
  }

  const { tournament, members } = await loadMembers(db);
  return <main className="min-h-screen bg-background text-foreground"><SiteHeader adminEmail={admin.email} permissions={admin.can} canPreview={admin.isAdmin} />{tabs}<AdminsPanel initialMembers={members} tournament={tournament} currentUserId={admin.id} /></main>;
}

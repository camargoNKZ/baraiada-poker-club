import Link from 'next/link';

// Abas simples por endereço (?aba=...), usadas em Equipe e Meu Jogo.
export function PageTabs({ tabs, active }: { tabs: { key: string; label: string; href: string }[]; active: string }) {
  return (
    <nav aria-label="Seções" className="mx-auto max-w-[1500px] px-5 pt-6 lg:px-8">
      <div className="inline-flex w-full rounded-full border border-white/8 bg-white/[.035] p-1 sm:w-auto">
        {tabs.map((t) => <Link key={t.key} href={t.href} className={`flex-1 rounded-full px-5 py-2 text-center text-sm font-semibold transition sm:flex-none ${active === t.key ? 'bg-[#c9a45a] text-[#171008]' : 'text-[#a48e6a] hover:text-[#f0e1b5]'}`}>{t.label}</Link>)}
      </div>
    </nav>
  );
}

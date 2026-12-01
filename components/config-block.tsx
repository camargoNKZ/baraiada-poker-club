'use client';

import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';

// Bloco recolhível da aba Configuração. O conteúdo continua montado quando fechado (o "Salvar alterações" lê tudo).
export function ConfigBlock({ title, hint, defaultOpen = false, children, className = '' }: { title: string; hint?: string; defaultOpen?: boolean; children: ReactNode; className?: string }) {
  return (
    <details open={defaultOpen} className={`group mb-4 rounded-[22px] border border-white/8 bg-white/[.015] ${className}`}>
      <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-4 sm:px-6 [&::-webkit-details-marker]:hidden">
        <div className="min-w-0 flex-1"><h2 className="text-base font-semibold text-white">{title}</h2>{hint && <p className="mt-0.5 truncate text-xs text-[#718a81]">{hint}</p>}</div>
        <ChevronDown className="size-5 shrink-0 text-[#a48e6a] transition-transform group-open:rotate-180" />
      </summary>
      <div className="px-2 pb-2 sm:px-3 sm:pb-3">{children}</div>
    </details>
  );
}

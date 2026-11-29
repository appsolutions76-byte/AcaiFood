"use client";

import React, { useCallback, useEffect, useState } from "react";
import { getAuthHeaders } from "@/store/useAppStore";

// R59 — Admin: parceiros com CPF/CNPJ vazio ou inválido (não conseguem abrir a conta Asaas)

const REASON_LABEL: Record<string, string> = {
  EMPTY: 'Sem CPF/CNPJ',
  WRONG_LENGTH: 'Tamanho errado',
  BAD_DIGITS: 'Números inválidos',
};
const ROLE_LABEL: Record<string, string> = {
  PARTNER: 'Loja/Batedeira', SUPPLIER: 'Fornecedor', COURIER: 'Motorista',
};

const waMessage = (name: string) =>
  `Olá, ${name || 'tudo bem'}! Somos o AçaíFood. Para abrir sua conta de pagamento e receber pelo app, ` +
  `entre no seu painel, vá em "Minha conta Asaas" e digite o seu CPF (ou CNPJ) correto. ` +
  `Depois é só enviar o documento com foto e a selfie. Qualquer dúvida, responda esta mensagem.`;

export function AdminDocumentIssuesSection() {
  const [issues, setIssues] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/document-issues', { headers: await getAuthHeaders(), cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.success) setIssues(json.issues || []);
      else setError(json?.error || 'Não foi possível carregar a lista.');
    } catch (_e) {
      setError('Não foi possível carregar a lista.');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);

  return (
    <div className="bg-white dark:bg-zinc-900 p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-3 mt-6">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-bold text-zinc-900 dark:text-white">🪪 Parceiros com CPF/CNPJ pendente ({issues.length})</h3>
          <p className="text-xs text-zinc-500 mt-1">Sem CPF/CNPJ válido o parceiro não abre a conta Asaas. Ele mesmo corrige no painel, em &quot;Minha conta Asaas&quot;, enquanto ainda não tiver subconta.</p>
        </div>
        <button onClick={load} disabled={loading} className="px-3 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-xs font-bold cursor-pointer">{loading ? '...' : '🔄'}</button>
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
      {!error && issues.length === 0 ? (
        <p className="text-xs text-zinc-500">{loading ? 'Carregando…' : 'Nenhum parceiro com CPF/CNPJ pendente.'}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs min-w-[720px]">
            <thead className="text-[10px] uppercase text-zinc-500 text-left">
              <tr><th className="p-2">Nome</th><th className="p-2">Tipo</th><th className="p-2">Cidade</th><th className="p-2">Problema</th><th className="p-2">Subconta</th><th className="p-2">Contato</th></tr>
            </thead>
            <tbody>
              {issues.map((u: any) => {
                const tel = String(u.phone || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
                return (
                  <tr key={u.id} className="border-t border-zinc-100 dark:border-zinc-800">
                    <td className="p-2 font-bold text-zinc-900 dark:text-white">{u.name || '—'}</td>
                    <td className="p-2">{ROLE_LABEL[String(u.role || '').toUpperCase()] || u.role}</td>
                    <td className="p-2">{[u.bairro, u.cidade].filter(Boolean).join(' · ') || '—'}</td>
                    <td className="p-2">{REASON_LABEL[u.reason] || u.reason}{u.docMasked ? ` (${u.docMasked})` : ''}</td>
                    <td className="p-2">{u.hasAsaasAccount ? <span className="text-amber-600 font-bold">Já tem — corrigir pelo suporte</span> : 'Ainda não'}</td>
                    <td className="p-2">
                      {tel.length >= 10 ? (
                        <a href={`https://wa.me/55${tel}?text=${encodeURIComponent(waMessage(u.name))}`} target="_blank" rel="noopener noreferrer" className="text-emerald-600 font-bold">WhatsApp</a>
                      ) : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

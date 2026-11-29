"use client";

import React, { useState } from "react";
import { getAuthHeaders } from "@/store/useAppStore";

// R60 — Botão do Admin: gera senha provisória para quem esqueceu a senha.
// O usuário é obrigado a criar uma senha nova no primeiro acesso.

export function AdminTempPasswordButton({ userId, userName, phone }: { userId: string; userName?: string; phone?: string }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ tempPassword: string; email: string | null } | null>(null);
  const [copied, setCopied] = useState(false);

  const generate = async () => {
    if (!window.confirm(`Gerar uma senha provisória para ${userName || 'este usuário'}?\n\nA senha atual dele deixa de funcionar na hora. No próximo acesso ele terá de criar uma senha nova.`)) return;
    setBusy(true);
    try {
      const res = await fetch('/api/admin/temp-password', {
        method: 'POST',
        headers: await getAuthHeaders(),
        body: JSON.stringify({ userId })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        alert(data?.error || 'Não foi possível gerar a senha provisória.');
        return;
      }
      setResult({ tempPassword: data.tempPassword, email: data.email || null });
    } catch (_e) {
      alert('Sem conexão. Tente novamente.');
    } finally {
      setBusy(false);
    }
  };

  const message = result
    ? `Olá, ${userName || 'tudo bem'}! Somos o AçaíFood. Sua senha provisória é: ${result.tempPassword}\n` +
      `Entre em https://www.acaifood.app.br/login com o e-mail ${result.email || 'do seu cadastro'} e essa senha. ` +
      `Logo em seguida o app vai pedir para você criar uma senha nova, só sua.`
    : '';
  const tel = String(phone || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');

  const copy = async () => {
    try { await navigator.clipboard.writeText(message); setCopied(true); setTimeout(() => setCopied(false), 2500); }
    catch (_e) { window.prompt('Copie a mensagem:', message); }
  };

  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={generate}
        title="Gerar senha provisória (esqueceu a senha)"
        className="px-2 py-1.5 text-[10px] font-bold rounded shadow-sm bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200 disabled:opacity-50"
      >
        {busy ? '⏳...' : '🔑 Senha'}
      </button>
      {result && (
        <div className="fixed inset-0 z-[10000] bg-black/60 flex items-center justify-center p-4 text-left" role="dialog" aria-modal="true">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-2xl w-full max-w-sm p-5 space-y-3">
            <h3 className="font-extrabold text-zinc-900 dark:text-white">🔑 Senha provisória gerada</h3>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">Envie para {userName || 'o usuário'}. Ela só aparece agora.</p>
            <p className="text-2xl font-mono font-black text-center tracking-widest text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-950/40 rounded-xl py-3 select-all">{result.tempPassword}</p>
            {result.email && <p className="text-[11px] text-zinc-500 text-center">Login: {result.email}</p>}
            <div className="flex gap-2">
              <button type="button" onClick={copy} className="flex-1 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs font-bold cursor-pointer">{copied ? '✅ Copiado' : '📋 Copiar mensagem'}</button>
              {tel.length >= 10 && (
                <a href={`https://wa.me/55${tel}?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer" className="flex-1 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold text-center">WhatsApp</a>
              )}
            </div>
            <button type="button" onClick={() => setResult(null)} className="w-full py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 text-xs font-bold cursor-pointer">Fechar</button>
          </div>
        </div>
      )}
    </>
  );
}

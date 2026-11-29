"use client";

import React, { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { supabase, getAuthHeaders } from '@/lib/supabase';

// R60 — Quem entrou com a senha provisória gerada pelo suporte precisa criar uma senha nova
// antes de usar o app (marca app_metadata.must_change_password, gravada pelo servidor).

const SKIP_PATHS = ['/redefinir-senha', '/politica-de-privacidade', '/termos-de-uso', '/excluir-conta'];

export function ForcePasswordChangeGate() {
  const pathname = usePathname() || '';
  const [mustChange, setMustChange] = useState(false);
  const [pwd, setPwd] = useState('');
  const [pwd2, setPwd2] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const skip = SKIP_PATHS.some(p => pathname.startsWith(p));

  useEffect(() => {
    if (skip) return;
    const readFlag = (session: any) => setMustChange(session?.user?.app_metadata?.must_change_password === true);
    supabase.auth.getSession().then(({ data }) => readFlag(data?.session)).catch(() => {});
    const { data: sub } = supabase.auth.onAuthStateChange((_event: string, session: any) => readFlag(session));
    return () => { sub?.subscription?.unsubscribe?.(); };
  }, [skip]);

  if (skip || !mustChange) return null;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (pwd.length < 6) { setError('A senha precisa ter pelo menos 6 caracteres.'); return; }
    if (pwd !== pwd2) { setError('As duas senhas não são iguais.'); return; }
    setSaving(true);
    try {
      const res = await fetch('/api/user/change-temp-password', {
        method: 'POST',
        headers: await getAuthHeaders(),
        body: JSON.stringify({ newPassword: pwd })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setError(data?.error || 'Não foi possível salvar a senha nova. Tente novamente.');
        return;
      }
      // Atualiza o token (a marca some do JWT) sem deslogar
      await supabase.auth.refreshSession().catch(() => null);
      setMustChange(false);
      setPwd(''); setPwd2('');
      alert('Senha nova salva! Use ela nos próximos acessos.');
    } catch (_e) {
      setError('Sem conexão. Tente novamente.');
    } finally {
      setSaving(false);
    }
  };

  const input = 'mt-1 block w-full border border-zinc-300 dark:border-zinc-700 rounded-xl p-3 bg-zinc-50 dark:bg-zinc-800 dark:text-white outline-none focus:ring-2 focus:ring-purple-500 text-sm';

  return (
    <div className="fixed inset-0 z-[10000] bg-black/70 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <form onSubmit={save} className="bg-white dark:bg-zinc-900 rounded-2xl shadow-2xl w-full max-w-sm p-5 space-y-3 border border-purple-200 dark:border-purple-900">
        <h2 className="text-lg font-extrabold text-zinc-900 dark:text-white">🔑 Crie a sua senha nova</h2>
        <p className="text-xs text-zinc-600 dark:text-zinc-400">Você entrou com uma senha provisória enviada pelo suporte do AçaíFood. Para continuar, escolha uma senha só sua.</p>
        <div>
          <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300">Senha nova</label>
          <input type="password" autoComplete="new-password" minLength={6} required value={pwd} onChange={e => setPwd(e.target.value)} className={input} />
        </div>
        <div>
          <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300">Repita a senha nova</label>
          <input type="password" autoComplete="new-password" minLength={6} required value={pwd2} onChange={e => setPwd2(e.target.value)} className={input} />
        </div>
        {error && <p className="text-xs font-bold text-red-600">{error}</p>}
        <button type="submit" disabled={saving} className="w-full py-3 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:bg-zinc-400 text-white font-bold text-sm cursor-pointer">
          {saving ? 'Salvando…' : 'Salvar senha nova'}
        </button>
      </form>
    </div>
  );
}

export default ForcePasswordChangeGate;

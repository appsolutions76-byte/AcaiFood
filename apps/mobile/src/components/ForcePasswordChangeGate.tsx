"use client";

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { CheckCircle2, LogOut, X } from 'lucide-react';
import { supabase, getAuthHeaders } from '@/lib/supabase';
import { useAppStore } from '@/store/useAppStore';

// R60 — Quem entrou com a senha provisória gerada pelo suporte precisa criar uma senha nova
// antes de usar o app (marca app_metadata.must_change_password, gravada pelo servidor).

const SKIP_PATHS = [
  '/login',
  '/cadastro',
  '/redefinir-senha',
  '/politica-de-privacidade',
  '/termos-de-uso',
  '/apresentacao',
  '/excluir-conta',
];

const dismissKey = (userId: string) => `acaifood_pwd_gate_dismissed_${userId}`;

export function ForcePasswordChangeGate() {
  const pathname = usePathname() || '';
  const router = useRouter();
  const [mustChange, setMustChange] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [pwd, setPwd] = useState('');
  const [pwd2, setPwd2] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const completedRef = useRef(false);
  const userIdRef = useRef('');
  const userEmailRef = useRef('');

  const skip = SKIP_PATHS.some(p => pathname.startsWith(p));

  const verifyAndSync = useCallback(async (session: any) => {
    const user = session?.user;
    if (!user?.id) {
      if (userIdRef.current) {
        try { sessionStorage.removeItem(dismissKey(userIdRef.current)); } catch (_e) {}
      }
      userIdRef.current = '';
      userEmailRef.current = '';
      completedRef.current = false;
      setMustChange(false);
      setDismissed(false);
      setSessionExpired(false);
      return;
    }

    if (user.email) userEmailRef.current = String(user.email);

    if (userIdRef.current !== user.id) {
      userIdRef.current = user.id;
      completedRef.current = false;
      setSessionExpired(false);
      let wasDismissed = false;
      try { wasDismissed = sessionStorage.getItem(dismissKey(user.id)) === '1'; } catch (_e) {}
      setDismissed(wasDismissed);
    }

    if (completedRef.current) {
      setMustChange(false);
      return;
    }

    const flaggedLocally = user.app_metadata?.must_change_password === true;
    if (!flaggedLocally) {
      setMustChange(false);
      return;
    }

    // Confirma no servidor para não travar a tela com JWT antigo/expirado em cache
    try {
      const { data: liveData, error: liveErr } = await supabase.auth.getUser();
      if (liveErr || !liveData?.user) {
        setMustChange(false);
        return;
      }
      if (liveData.user.email) userEmailRef.current = String(liveData.user.email);
      if (liveData.user.app_metadata?.must_change_password !== true) {
        completedRef.current = true;
        setMustChange(false);
        await supabase.auth.refreshSession().catch(() => null);
        return;
      }
      setMustChange(true);
    } catch (_e) {
      // Em falha temporária de rede, respeita a flag local sem travar o fechamento manual
      setMustChange(true);
    }
  }, []);

  useEffect(() => {
    if (skip) return;
    supabase.auth.getSession().then(({ data }) => verifyAndSync(data?.session)).catch(() => {});
    // Correção 11/12/2026: o callback de onAuthStateChange precisa ser síncrono.
    // Chamar getUser()/refreshSession() direto aqui dentro pode travar o cliente do
    // Supabase (deadlock do lock de auth). Por isso o trabalho é adiado com setTimeout.
    const pending: ReturnType<typeof setTimeout>[] = [];
    const { data: sub } = supabase.auth.onAuthStateChange((event: string, session: any) => {
      const next = event === 'SIGNED_OUT' ? null : session;
      pending.push(setTimeout(() => { verifyAndSync(next).catch(() => {}); }, 0));
    });
    return () => {
      pending.forEach(clearTimeout);
      sub?.subscription?.unsubscribe?.();
    };
  }, [skip, verifyAndSync]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  const closeModal = useCallback(() => {
    if (saving) return;
    try {
      if (userIdRef.current) sessionStorage.setItem(dismissKey(userIdRef.current), '1');
    } catch (_e) {}
    setDismissed(true);
    setMustChange(false);
    setError(null);
  }, [saving]);

  useEffect(() => {
    if (skip || !mustChange || dismissed) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [skip, mustChange, dismissed, closeModal]);

  const handleRelogin = async () => {
    setMustChange(false);
    setDismissed(true);
    setSessionExpired(false);
    setError(null);
    try { useAppStore.getState().logout(); } catch (_e) {}
    await supabase.auth.signOut().catch(() => null);
    router.push('/login');
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSessionExpired(false);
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
      if (res.status === 401) {
        setSessionExpired(true);
        setError('Sua sessão expirou. Clique em "Entrar novamente" para continuar.');
        return;
      }
      if (!res.ok || !data?.success) {
        setError(data?.error || 'Não foi possível salvar a senha nova. Tente novamente.');
        return;
      }

      completedRef.current = true;
      const emailToSignIn = String(data?.email || userEmailRef.current || '').trim().toLowerCase();

      // Atualiza o token (a marca must_change_password some do JWT).
      // Se o Supabase invalidar a sessão antiga após a troca de senha, refaz login silenciosamente com a senha nova.
      const { data: refreshed } = await supabase.auth.refreshSession().catch(() => ({ data: { session: null } }));
      const stillFlagged = refreshed?.session?.user?.app_metadata?.must_change_password === true;
      if ((!refreshed?.session || stillFlagged) && emailToSignIn) {
        await supabase.auth.signInWithPassword({ email: emailToSignIn, password: pwd }).catch(() => null);
      }

      try {
        if (userIdRef.current) sessionStorage.removeItem(dismissKey(userIdRef.current));
      } catch (_e) {}

      // Fecha automaticamente sem travar com window.alert()
      setMustChange(false);
      setDismissed(true);
      setPwd('');
      setPwd2('');
      setError(null);
      setToast('Senha nova salva! Use ela nos próximos acessos.');
    } catch (_e) {
      setError('Sem conexão. Tente novamente.');
    } finally {
      setSaving(false);
    }
  };

  const input = 'mt-1 block w-full border border-zinc-300 dark:border-zinc-700 rounded-xl p-3 bg-zinc-50 dark:bg-zinc-800 dark:text-white outline-none focus:ring-2 focus:ring-purple-500 text-sm';

  const showModal = !skip && mustChange && !dismissed;

  if (!showModal && !toast) return null;

  return (
    <>
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[10001] w-[calc(100%-2rem)] max-w-sm bg-emerald-600 text-white px-4 py-3 rounded-xl shadow-2xl flex items-center justify-between gap-2 text-xs font-bold">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={16} className="shrink-0" />
            <span>{toast}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Fechar aviso"
            className="p-1 rounded-lg hover:bg-white/20 transition cursor-pointer shrink-0"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {showModal && (
        <div
          className="fixed inset-0 z-[10000] bg-black/70 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeModal();
          }}
        >
          <form onSubmit={save} className="relative bg-white dark:bg-zinc-900 rounded-2xl shadow-2xl w-full max-w-sm p-5 space-y-3 border border-purple-200 dark:border-purple-900">
            <button
              type="button"
              onClick={closeModal}
              disabled={saving}
              aria-label="Fechar"
              title="Fechar"
              className="absolute top-3 right-3 p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 transition cursor-pointer"
            >
              <X size={18} />
            </button>

            <h2 className="text-lg font-extrabold text-zinc-900 dark:text-white pr-8">🔑 Crie a sua senha nova</h2>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">Você entrou com uma senha provisória enviada pelo suporte do AçaíFood. Para continuar, escolha uma senha só sua.</p>
            <div>
              <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300">Senha nova</label>
              <input type="password" autoComplete="new-password" minLength={6} required value={pwd} onChange={e => setPwd(e.target.value)} className={input} />
            </div>
            <div>
              <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300">Repita a senha nova</label>
              <input type="password" autoComplete="new-password" minLength={6} required value={pwd2} onChange={e => setPwd2(e.target.value)} className={input} />
            </div>
            {error && <p className="text-xs font-bold text-red-600 dark:text-red-400">{error}</p>}
            <button type="submit" disabled={saving} className="w-full py-3 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:bg-zinc-400 text-white font-bold text-sm cursor-pointer transition">
              {saving ? 'Salvando…' : 'Salvar senha nova'}
            </button>

            {sessionExpired ? (
              <button
                type="button"
                onClick={handleRelogin}
                className="w-full py-2.5 rounded-xl border border-amber-400 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer hover:bg-amber-100 dark:hover:bg-amber-900/50 transition"
              >
                <LogOut size={14} />
                Entrar novamente
              </button>
            ) : (
              <button
                type="button"
                onClick={closeModal}
                disabled={saving}
                className="w-full py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 font-semibold text-xs cursor-pointer transition"
              >
                Fechar
              </button>
            )}
          </form>
        </div>
      )}
    </>
  );
}

export default ForcePasswordChangeGate;

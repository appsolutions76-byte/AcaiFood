"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { KeyRound } from "lucide-react";
import { supabase, getAuthHeaders } from "@/lib/supabase";
import { useAppStore } from "@/store/useAppStore";

// R60 — Página do link "Esqueci minha senha" enviado por e-mail pelo Supabase Auth.
// Aceita os dois formatos de link do Supabase: #access_token=...&type=recovery e ?code=...

type Stage = "checking" | "ready" | "invalid" | "done";

function RedefinirSenhaForm() {
  const router = useRouter();
  const [stage, setStage] = useState<Stage>("checking");
  const [pwd, setPwd] = useState("");
  const [pwd2, setPwd2] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const hash = typeof window !== "undefined" ? window.location.hash : "";
    const search = typeof window !== "undefined" ? window.location.search : "";

    // Link vencido ou já usado: o Supabase devolve o erro no endereço
    const linkHasError = /error_code=|error=access_denied/.test(hash + search);

    const { data: sub } = supabase.auth.onAuthStateChange((event: string, session: any) => {
      if (cancelled) return;
      if ((event === "PASSWORD_RECOVERY" || event === "SIGNED_IN") && session) setStage("ready");
    });

    (async () => {
      try {
        if (linkHasError) { await Promise.resolve(); if (!cancelled) setStage("invalid"); return; }
        const code = new URLSearchParams(search).get("code");
        if (code) {
          const { error: exErr } = await supabase.auth.exchangeCodeForSession(code);
          if (exErr && !cancelled) { setStage("invalid"); return; }
        }
        // Dá tempo para o supabase-js ler o #access_token do endereço
        for (let i = 0; i < 10 && !cancelled; i++) {
          const { data } = await supabase.auth.getSession();
          if (data?.session) { setStage("ready"); return; }
          await new Promise(r => setTimeout(r, 300));
        }
        if (!cancelled) setStage(s => (s === "checking" ? "invalid" : s));
      } catch (_e) {
        if (!cancelled) setStage("invalid");
      }
    })();

    return () => { cancelled = true; sub?.subscription?.unsubscribe?.(); };
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (pwd.length < 6) { setError("A senha precisa ter pelo menos 6 caracteres."); return; }
    if (pwd !== pwd2) { setError("As duas senhas não são iguais."); return; }
    setSaving(true);
    try {
      // Se a conta tinha senha provisória pendente, troca pelo endpoint do servidor para limpar must_change_password junto
      let updatedViaServer = false;
      const { data: sessData } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
      if (sessData?.session?.user?.app_metadata?.must_change_password === true) {
        const res = await fetch("/api/user/change-temp-password", {
          method: "POST",
          headers: await getAuthHeaders(),
          body: JSON.stringify({ newPassword: pwd }),
        }).catch(() => null);
        const resData = res ? await res.json().catch(() => ({})) : {};
        if (res?.ok && resData?.success) {
          updatedViaServer = true;
        }
      }

      if (!updatedViaServer) {
        const { error: updErr } = await supabase.auth.updateUser({ password: pwd });
        if (updErr) {
          const msg = String(updErr.message || "").toLowerCase();
          setError(
            msg.includes("different") || msg.includes("same")
              ? "A senha nova precisa ser diferente da anterior."
              : msg.includes("weak")
                ? "Escolha uma senha mais forte (misture letras e números)."
                : "Não foi possível salvar a senha. Peça um link novo e tente de novo."
          );
          return;
        }
      }
      // Sai da sessão do link e manda para o login com a senha nova
      try { useAppStore.getState().logout(); } catch (_e) {}
      await supabase.auth.signOut().catch(() => null);
      setStage("done");
    } catch (_e) {
      setError("Sem conexão. Tente novamente.");
    } finally {
      setSaving(false);
    }
  };

  const input = "mt-1 block w-full border border-zinc-300 dark:border-zinc-700 rounded-xl p-3 bg-zinc-50 dark:bg-zinc-800 dark:text-white outline-none focus:ring-2 focus:ring-purple-500 text-sm";

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-zinc-950 flex flex-col justify-center py-12 px-4">
      <div className="mx-auto w-full max-w-md bg-white dark:bg-zinc-900 p-6 rounded-2xl shadow border border-zinc-200 dark:border-zinc-800 space-y-4">
        <h1 className="text-2xl font-extrabold text-zinc-900 dark:text-white flex items-center gap-2"><KeyRound size={22} /> Criar senha nova</h1>

        {stage === "checking" && <p className="text-sm text-zinc-500">Conferindo o seu link…</p>}

        {stage === "invalid" && (
          <div className="space-y-3">
            <p className="text-sm text-zinc-700 dark:text-zinc-300">Este link não vale mais: ele vence depois de um tempo e só pode ser usado uma vez.</p>
            <Link href="/login?esqueci=1" className="block w-full text-center py-3 rounded-xl bg-purple-600 text-white font-bold text-sm">Pedir um link novo</Link>
          </div>
        )}

        {stage === "ready" && (
          <form onSubmit={save} className="space-y-3">
            <div>
              <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">Senha nova</label>
              <input type="password" autoComplete="new-password" minLength={6} required value={pwd} onChange={e => setPwd(e.target.value)} className={input} />
            </div>
            <div>
              <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">Repita a senha nova</label>
              <input type="password" autoComplete="new-password" minLength={6} required value={pwd2} onChange={e => setPwd2(e.target.value)} className={input} />
            </div>
            {error && <p className="text-xs font-bold text-red-600">{error}</p>}
            <button type="submit" disabled={saving} className="w-full py-3 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:bg-zinc-400 text-white font-bold text-sm cursor-pointer">
              {saving ? "Salvando…" : "Salvar senha nova"}
            </button>
          </form>
        )}

        {stage === "done" && (
          <div className="space-y-3">
            <p className="text-sm text-emerald-700 dark:text-emerald-400 font-bold">✅ Senha nova salva! Agora é só entrar com ela.</p>
            <button type="button" onClick={() => router.push("/login")} className="w-full py-3 rounded-xl bg-purple-600 text-white font-bold text-sm cursor-pointer">Ir para o login</button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function RedefinirSenhaPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center text-sm font-bold text-zinc-500">Carregando...</div>}>
      <RedefinirSenhaForm />
    </Suspense>
  );
}

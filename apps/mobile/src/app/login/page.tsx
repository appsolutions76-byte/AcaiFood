"use client";

import React, { useState, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useAppStore, getAuthHeaders, getLastLoginErrorKind } from "@/store/useAppStore";
import { supabase } from "@/lib/supabase";
import { KeyRound, Mail, BookOpen, ArrowLeft } from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { PartnerManualModal } from "@/components/PartnerManualModal";
import { AppSolutionsBrandCard } from "@/components/AppSolutionsBrandCard";
import { AsaasPartnerBadge } from "@/components/AsaasPartnerBadge";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const returnUrl = searchParams.get('returnUrl') || searchParams.get('redirect') || '';
  const loginWithCredentials = useAppStore((state: any) => state.loginWithCredentials);
  
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);
  const [loginManualOpen, setLoginManualOpen] = useState(false);
  // R60 — Esqueci minha senha
  const [forgotOpen, setForgotOpen] = useState(searchParams.get('esqueci') === '1');
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotSending, setForgotSending] = useState(false);
  const [forgotSent, setForgotSent] = useState(false);

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = forgotEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      alert("Informe o e-mail do seu cadastro.");
      return;
    }
    setForgotSending(true);
    try {
      // Resposta sempre igual (não revela se o e-mail existe)
      await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: `${window.location.origin}/redefinir-senha`,
      });
    } catch (_e) {
      // segue para a mesma mensagem
    } finally {
      setForgotSending(false);
      setForgotSent(true);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loggingIn) return;
    setError("");
    setLoggingIn(true);
    let success = false;
    try {
      // Correção 11/12/2026: limite de espera para não travar o botão se o servidor demorar
      success = await Promise.race([
        loginWithCredentials(email, password),
        new Promise<boolean>((_, reject) => setTimeout(() => reject(new Error('TIMEOUT')), 20000)),
      ]);
    } catch (_e) {
      setLoggingIn(false);
      setError("O servidor está demorando para responder. Verifique sua internet e tente novamente em instantes.");
      return;
    }
    if (!success) setLoggingIn(false);
    if (success) {
      const store = useAppStore.getState();
      const user = store.currentUser;
      const roleStr = String(user?.role || '').toLowerCase();
      const veicStr = String(user?.veiculo || '').toLowerCase();

      if (roleStr !== 'admin' && roleStr !== 'cliente' && roleStr !== '' && user?.id) {
        try {
          const controller = new AbortController();
          const actTimer = setTimeout(() => controller.abort(), 12000);
          const actRes = await fetch(`/api/asaas/activation?userId=${user.id}`, {
            headers: await getAuthHeaders(),
            signal: controller.signal,
          }).finally(() => clearTimeout(actTimer));
          const actData = await actRes.json();
          if (actData?.activationEnabled && !actData?.userStatus?.isPaid) {
            router.push(`/cadastro?pendingUserId=${user.id}${returnUrl ? `&returnUrl=${encodeURIComponent(returnUrl)}` : ''}`);
            return;
          }
        } catch (_actErr) {
          console.warn("Aviso ao checar ativação no login:", _actErr);
        }
      }

      if (returnUrl && returnUrl.startsWith('/convite/')) {
        router.push(returnUrl);
      } else if (roleStr === 'admin') router.push('/admin');
      else if (roleStr === 'loja') router.push('/parceiros/batedeira');
      else if (roleStr === 'fornecedor') router.push('/parceiros/fornecedor');
      else if (roleStr === 'caminhao' || (roleStr === 'motorista' && (veicStr.includes('caminh') || veicStr.includes('caçamb')))) router.push('/parceiros/caminhao');
      else if (roleStr === 'motoboy' || roleStr === 'motorista') router.push('/parceiros/motoboy');
      else {
        // Cliente
        if (returnUrl && returnUrl.startsWith('/')) {
          router.push(returnUrl);
        } else {
          router.push('/');
        }
      }
    } else {
      const kind = getLastLoginErrorKind();
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
      if (offline || kind === 'network') {
        setError("Não foi possível conectar ao servidor. Verifique sua internet e tente novamente em instantes.");
      } else {
        setError("E-mail ou senha incorretos.");
      }
    }
  };

  const cadastroHref = returnUrl 
    ? `/cadastro?returnUrl=${encodeURIComponent(returnUrl)}` 
    : '/cadastro';

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-zinc-950 flex flex-col justify-center py-12 sm:px-6 lg:px-8 relative">
      <PartnerManualModal isOpen={loginManualOpen} onClose={() => setLoginManualOpen(false)} role="login" />
      <div className="absolute top-4 right-4 flex items-center gap-2">
        <Link 
          href={returnUrl || '/'} 
          className="text-xs bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 px-3 py-1.5 rounded-xl font-bold flex items-center gap-1 shadow-xs hover:bg-zinc-100 transition"
        >
          <ArrowLeft size={13} /> Início
        </Link>
        <ThemeToggle />
      </div>
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="flex flex-col justify-center items-center mb-4 text-center">
          <img src="/banner.png?v=6" alt="Marca Oficial AçaíFood" className="w-40 h-40 rounded-2xl shadow-xl border-2 border-purple-500 object-contain" />
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 font-medium mt-2 max-w-xs">AçaíFood © 2026 • Tecnologia, Logística e Sustentabilidade da Cadeia do Açaí.</p>
        </div>
        <h2 className="text-center text-3xl font-extrabold text-zinc-900 dark:text-white">
          Entrar no AçaíFood
        </h2>
        <p className="mt-2 text-center text-sm text-zinc-600 dark:text-zinc-400">
          Ou <Link href={cadastroHref} className="font-medium text-purple-600 hover:text-purple-500">crie sua conta gratuitamente</Link>
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white dark:bg-zinc-900 py-8 px-4 shadow sm:rounded-2xl sm:px-10 border border-zinc-200 dark:border-zinc-800">
          <form className="space-y-6" onSubmit={handleLogin}>
            {error && (
              <div className="bg-red-50 text-red-700 p-3 rounded-lg text-sm font-bold border border-red-200 text-center">
                {error}
              </div>
            )}
            <div>
              <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">
                E-mail
              </label>
              <div className="mt-1 relative rounded-md shadow-sm">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <Mail className="h-5 w-5 text-zinc-400" />
                </div>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  className="block w-full pl-10 sm:text-sm border-zinc-300 dark:border-zinc-700 rounded-xl p-3 bg-zinc-50 dark:bg-zinc-800 dark:text-white focus:ring-purple-500 focus:border-purple-500 outline-none border"
                  placeholder="seu@email.com"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">
                Senha
              </label>
              <div className="mt-1 relative rounded-md shadow-sm">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <KeyRound className="h-5 w-5 text-zinc-400" />
                </div>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  className="block w-full pl-10 sm:text-sm border-zinc-300 dark:border-zinc-700 rounded-xl p-3 bg-zinc-50 dark:bg-zinc-800 dark:text-white focus:ring-purple-500 focus:border-purple-500 outline-none border"
                  placeholder="••••••••"
                />
              </div>
            </div>

            <div>
              <button
                type="submit"
                disabled={loggingIn}
                className="w-full flex justify-center py-3 px-4 border border-transparent rounded-xl shadow-sm text-sm font-medium text-white bg-purple-600 hover:bg-purple-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-purple-500 transition active:scale-95 cursor-pointer disabled:opacity-60"
              >
                {loggingIn ? 'Entrando...' : 'Entrar na Plataforma'}
              </button>
            </div>
          </form>

          <div className="mt-4 text-center">
            <button
              type="button"
              onClick={() => { setForgotOpen(v => !v); setForgotSent(false); if (!forgotEmail) setForgotEmail(email); }}
              className="text-sm font-bold text-purple-600 hover:text-purple-500 cursor-pointer"
            >
              Esqueci minha senha
            </button>
          </div>

          {forgotOpen && (
            <div className="mt-3 p-4 rounded-xl border border-purple-200 dark:border-purple-900 bg-purple-50 dark:bg-purple-950/30 space-y-3">
              {forgotSent ? (
                <>
                  <p className="text-sm text-zinc-800 dark:text-zinc-200 font-bold">📧 Se este e-mail estiver cadastrado, enviamos um link para criar uma senha nova.</p>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400">Olhe também a caixa de spam. Não chegou em alguns minutos? Fale com o suporte do AçaíFood (Instagram @acaifoodapp ou appsolutions76@gmail.com): enviamos uma senha provisória.</p>
                </>
              ) : (
                <form onSubmit={handleForgot} className="space-y-2">
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300">E-mail do cadastro</label>
                  <input
                    type="email"
                    required
                    value={forgotEmail}
                    onChange={e => setForgotEmail(e.target.value)}
                    className="block w-full sm:text-sm border-zinc-300 dark:border-zinc-700 rounded-xl p-3 bg-white dark:bg-zinc-800 dark:text-white focus:ring-purple-500 focus:border-purple-500 outline-none border"
                    placeholder="seu@email.com"
                  />
                  <button
                    type="submit"
                    disabled={forgotSending}
                    className="w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:bg-zinc-400 text-white text-sm font-bold cursor-pointer"
                  >
                    {forgotSending ? "Enviando…" : "Enviar link para o meu e-mail"}
                  </button>
                </form>
              )}
            </div>
          )}

          <div className="mt-4">
            <button
              type="button"
              onClick={() => setLoginManualOpen(true)}
              className="w-full flex justify-center items-center gap-2 py-2.5 px-4 border border-amber-300 dark:border-amber-700 rounded-xl text-sm font-bold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 hover:bg-amber-100 dark:hover:bg-amber-900/40 transition active:scale-95 cursor-pointer"
            >
              <BookOpen size={16} />
              Manual de Uso &amp; Cadastro
            </button>
          </div>
        </div>

        <div className="mt-8 flex flex-col items-center justify-center space-y-4">
          <AppSolutionsBrandCard />
          <AsaasPartnerBadge variant="footer" className="mt-2" />
        </div>

        <p className="text-center text-xs text-zinc-700 dark:text-zinc-300 font-medium mt-6">
          AçaíFood © 2026 • Tecnologia, Logística e Sustentabilidade da Cadeia do Açaí.
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center text-sm font-bold text-zinc-500">Carregando...</div>}>
      <LoginForm />
    </Suspense>
  );
}

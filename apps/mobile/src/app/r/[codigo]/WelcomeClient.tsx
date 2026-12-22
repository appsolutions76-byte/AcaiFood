'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { Sparkles, Download, UserPlus, ArrowRight, Copy, Check } from 'lucide-react';

interface WelcomeClientProps {
  partnerName: string;
  referralCode: string;
  cookieDays?: number;
}

export default function WelcomeClient({ partnerName, referralCode, cookieDays = 7 }: WelcomeClientProps) {
  const router = useRouter();
  const [countdown, setCountdown] = useState(5);
  const [copiedCode, setCopiedCode] = useState(false);

  const signupHref = `/cadastro?ref=${encodeURIComponent(referralCode)}`;
  const playStoreReferrer = `utm_source=affiliate&utm_medium=referral&utm_content=${encodeURIComponent(referralCode)}`;
  const playStoreHref = `https://play.google.com/store/apps/details?id=br.app.acaifood&referrer=${encodeURIComponent(playStoreReferrer)}`;

  useEffect(() => {
    // Grava o cookie e salva no localStorage para compatibilidade máxima
    if (typeof document !== 'undefined') {
      const maxAge = cookieDays * 24 * 60 * 60;
      document.cookie = `affiliate_ref=${encodeURIComponent(referralCode)}; path=/; max-age=${maxAge}; SameSite=Lax`;
      try {
        localStorage.setItem('affiliate_ref', referralCode);
        localStorage.setItem(
          'acaifood_utm_v1',
          JSON.stringify({
            utm_source: 'affiliate',
            utm_medium: 'referral',
            utm_content: referralCode,
            saved_at: new Date().toISOString()
          })
        );
      } catch (_e) {}
    }

    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [referralCode, cookieDays]);

  useEffect(() => {
    if (countdown === 0) {
      router.push(signupHref);
    }
  }, [countdown, router, signupHref]);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(referralCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2500);
    } catch (_e) {}
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-purple-950 via-zinc-950 to-black text-white flex flex-col items-center justify-center p-4 relative overflow-hidden">
      {/* Luz de fundo decorativa */}
      <div className="absolute top-1/4 -left-20 w-80 h-80 bg-purple-600/20 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 -right-20 w-80 h-80 bg-amber-500/15 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-md bg-zinc-900/90 border border-purple-500/30 rounded-3xl p-6 sm:p-8 backdrop-blur-xl shadow-2xl flex flex-col items-center text-center relative z-10 animate-fade-in">
        {/* Logo / Ícone */}
        <div className="w-24 h-24 mb-4 rounded-3xl bg-gradient-to-tr from-purple-700 to-purple-500 p-0.5 shadow-lg shadow-purple-600/30 flex items-center justify-center">
          <div className="w-full h-full bg-zinc-950 rounded-[22px] flex items-center justify-center overflow-hidden relative">
            <Image
              src="/icon.png"
              alt="AçaíFood Logo"
              width={72}
              height={72}
              className="object-contain"
              priority
            />
          </div>
        </div>

        {/* Tag de Convite Especial */}
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-500/15 border border-purple-500/30 text-purple-300 text-xs font-semibold mb-4">
          <Sparkles size={14} className="text-purple-400" />
          <span>Convite Especial</span>
        </div>

        {/* Título com Nome do Parceiro */}
        <h1 className="text-xl sm:text-2xl font-black text-white mb-2 leading-tight">
          Você foi convidado por <span className="text-transparent bg-clip-text bg-gradient-to-r from-purple-400 to-amber-300">{partnerName}</span> para conhecer o AçaíFood!
        </h1>

        {/* Subtexto */}
        <p className="text-sm text-zinc-400 mb-5 font-medium">
          O aplicativo de açaí de Belém do Pará
        </p>

        {/* Countdown pill */}
        <div className="w-full bg-zinc-800/80 border border-zinc-700/60 rounded-xl py-2 px-3 mb-5 text-xs text-zinc-300 flex items-center justify-center gap-2">
          <div className="w-2 h-2 rounded-full bg-purple-400 animate-ping" />
          <span>
            Abrindo seu cadastro com convite em <strong className="text-purple-300 font-bold">{countdown}s</strong>...
          </span>
        </div>

        {/* Ações: cadastro primeiro para garantir o vínculo do parceiro */}
        <div className="w-full space-y-3">
          {/* Botão primário: Cadastrar agora (garante o vínculo mesmo no navegador do Instagram/WhatsApp) */}
          <Link
            href={signupHref}
            className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-purple-600 to-purple-700 hover:from-purple-500 hover:to-purple-600 text-white font-bold text-sm shadow-lg shadow-purple-900/40 flex items-center justify-center gap-2.5 transition transform active:scale-95"
          >
            <UserPlus size={18} />
            <span>Cadastrar agora (recomendado)</span>
            <ArrowRight size={16} />
          </Link>

          {/* Botão secundário: Play Store com referrer oficial */}
          <a
            href={playStoreHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={handleCopyCode}
            className="w-full py-3.5 px-4 rounded-2xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-100 font-bold text-sm flex items-center justify-center gap-2.5 transition transform active:scale-95"
          >
            <Download size={18} />
            <span>Baixar na Play Store</span>
          </a>

          <Link
            href={`/?ref=${encodeURIComponent(referralCode)}`}
            className="text-xs text-purple-400 hover:text-purple-300 hover:underline pt-1 block font-medium transition"
          >
            Ou explorar o cardápio de batedeiras/lojas →
          </Link>
        </div>

        {/* Código copiável caso a pessoa instale o app antes de cadastrar */}
        <div className="mt-5 w-full bg-zinc-950/70 border border-zinc-800 rounded-xl p-3 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-zinc-400">
              Código de indicação: <strong className="font-mono text-purple-300">{referralCode}</strong>
            </span>
            <button
              type="button"
              onClick={handleCopyCode}
              className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[10px] font-bold text-zinc-200 inline-flex items-center gap-1 transition cursor-pointer"
            >
              {copiedCode ? <><Check size={12} className="text-emerald-400" /> Copiado</> : <><Copy size={12} /> Copiar</>}
            </button>
          </div>
          <p className="text-[10px] text-zinc-500 text-left leading-relaxed">
            Se preferir baixar o app na Play Store antes de criar sua conta, informe o código acima no campo &ldquo;Código de indicação&rdquo; no cadastro.
          </p>
        </div>
      </div>
    </div>
  );
}

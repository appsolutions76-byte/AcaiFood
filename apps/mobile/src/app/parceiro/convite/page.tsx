'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import {
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Lock,
  Mail,
  User,
  Phone,
  Megaphone,
  ArrowRight,
  ShieldCheck,
  Loader2,
  MapPin,
} from 'lucide-react';

function ConviteAfiliadoForm() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams?.get('token') || '';

  const [loadingToken, setLoadingToken] = useState(true);
  const [tokenValid, setTokenValid] = useState(false);
  const [partnerData, setPartnerData] = useState<{
    name: string;
    contact?: string;
    referral_code?: string;
    commission_pct?: number;
    commission_months?: number;
    bonus_per_store?: number;
    bonus_per_courier?: number;
    bonus_per_client?: number;
    commission_basis?: 'platform_revenue' | 'net_revenue' | 'mixed';
  } | null>(null);
  const [tokenError, setTokenError] = useState('');

  // Form states
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [cidade, setCidade] = useState('Belém');
  const [bairro, setBairro] = useState('Centro');
  const [howWillPromote, setHowWillPromote] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [agreedTerms, setAgreedTerms] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [success, setSuccess] = useState(false);

  // Validação do token na carga
  useEffect(() => {
    if (!token) {
      setLoadingToken(false);
      setTokenValid(false);
      setTokenError('Link de convite inválido ou incompleto (token ausente).');
      return;
    }

    async function checkToken() {
      try {
        const res = await fetch(`/api/affiliates/invite-check?token=${encodeURIComponent(token)}`);
        const data = await res.json();
        if (res.ok && data.valid) {
          setTokenValid(true);
          setPartnerData(data.partner);
          setName(data.partner?.name || '');
          setPhone(data.partner?.contact || '');
        } else {
          setTokenValid(false);
          setTokenError(data.error || 'Convite inválido ou prazo expirado.');
        }
      } catch (err: any) {
        setTokenValid(false);
        setTokenError('Erro ao verificar convite. Tente novamente mais tarde.');
      } finally {
        setLoadingToken(false);
      }
    }

    checkToken();
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');

    if (!name.trim() || !email.trim() || !password) {
      setSubmitError('Preencha todos os campos obrigatórios.');
      return;
    }

    if (password.length < 8) {
      setSubmitError('A senha deve possuir pelo menos 8 caracteres.');
      return;
    }

    if (password !== confirmPassword) {
      setSubmitError('As senhas não coincidem.');
      return;
    }

    if (!agreedTerms) {
      setSubmitError('Você deve ler e concordar com o Termo de Ciência e Parceria Comercial para continuar.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/affiliates/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim(),
          cidade: cidade.trim() || 'Belém',
          bairro: bairro.trim() || 'Centro',
          how_will_promote: howWillPromote.trim(),
          password,
          agreed_terms: true,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Falha ao registrar parceiro afiliado.');
      }

      setSuccess(true);
    } catch (err: any) {
      setSubmitError(err.message || 'Erro inesperado.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingToken) {
    return (
      <div className="min-h-screen bg-zinc-950 text-white flex flex-col items-center justify-center p-4">
        <Loader2 className="w-10 h-10 text-purple-500 animate-spin mb-4" />
        <p className="text-zinc-400 text-sm">Validando convite de parceiro...</p>
      </div>
    );
  }

  if (!tokenValid) {
    return (
      <div className="min-h-screen bg-zinc-950 text-white flex flex-col items-center justify-center p-4">
        <div className="max-w-md w-full bg-zinc-900 border border-red-500/30 rounded-3xl p-6 sm:p-8 text-center shadow-2xl">
          <div className="w-16 h-16 rounded-full bg-red-500/10 border border-red-500/20 text-red-400 mx-auto flex items-center justify-center mb-4">
            <AlertCircle size={32} />
          </div>
          <h1 className="text-xl font-black text-white mb-2">Convite Indisponível</h1>
          <p className="text-sm text-zinc-400 mb-6">{tokenError}</p>
          <div className="space-y-3">
            <Link
              href="/"
              className="block w-full py-3 px-4 rounded-xl bg-purple-600 hover:bg-purple-500 font-bold text-sm text-white transition text-center"
            >
              Ir para o Início
            </Link>
            <a
              href="mailto:appsolutions76@gmail.com?subject=Ajuda%20com%20convite%20de%20parceiro%20A%C3%A7a%C3%ADFood"
              className="block w-full py-3 px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 font-medium text-xs text-zinc-300 transition text-center"
            >
              Falar com o Suporte (appsolutions76@gmail.com)
            </a>
          </div>
        </div>
      </div>
    );
  }

  if (success) {
    return (
      <div className="min-h-screen bg-zinc-950 text-white flex flex-col items-center justify-center p-4">
        <div className="max-w-md w-full bg-zinc-900 border border-emerald-500/30 rounded-3xl p-6 sm:p-8 text-center shadow-2xl">
          <div className="w-16 h-16 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 mx-auto flex items-center justify-center mb-4">
            <CheckCircle2 size={32} />
          </div>
          <h1 className="text-2xl font-black text-white mb-2">Cadastro Realizado!</h1>
          <p className="text-sm text-zinc-300 mb-4">
            Parabéns, <strong className="text-white">{name}</strong>! Seus dados foram registrados com sucesso no programa de parceiros AçaíFood.
          </p>
          <div className="bg-zinc-800/80 border border-zinc-700 rounded-2xl p-4 text-xs text-zinc-400 mb-6 text-left space-y-1.5">
            <p>• Seu código de indicação preliminar: <strong className="text-purple-300 font-mono">{partnerData?.referral_code}</strong></p>
            <p>• Sua conta será ativada pelo administrador após a conferência das regras da parceria e da sua chave Pix de mesma titularidade.</p>
            <p>• Você já pode acessar a plataforma para acompanhar o status.</p>
          </div>
          <Link
            href="/login"
            className="block w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-purple-600 to-purple-700 hover:from-purple-500 hover:to-purple-600 font-bold text-sm text-white transition text-center shadow-lg shadow-purple-900/30"
          >
            Fazer Login
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-purple-950/40 via-zinc-950 to-black text-white flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-lg bg-zinc-900/90 border border-purple-500/30 rounded-3xl p-6 sm:p-8 backdrop-blur-xl shadow-2xl">
        
        {/* Cabeçalho */}
        <div className="flex items-center gap-3 mb-6 pb-6 border-b border-zinc-800">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-purple-700 to-purple-500 p-0.5 shadow-md shrink-0 flex items-center justify-center">
            <div className="w-full h-full bg-zinc-950 rounded-[14px] flex items-center justify-center overflow-hidden">
              <Image src="/icon.png" alt="AçaíFood" width={42} height={42} className="object-contain" />
            </div>
          </div>
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-purple-500/15 border border-purple-500/30 text-purple-300 text-[10px] font-bold uppercase tracking-wider mb-1">
              <Sparkles size={11} /> Programa de Afiliados
            </div>
            <h1 className="text-lg sm:text-xl font-black text-white">Cadastro de Parceiro</h1>
            <p className="text-xs text-zinc-400">Complete seus dados para começar a divulgar</p>
          </div>
        </div>

        {submitError && (
          <div className="mb-6 p-3.5 bg-red-950/60 border border-red-500/40 rounded-xl text-red-300 text-xs flex items-center gap-2">
            <AlertCircle size={16} className="shrink-0 text-red-400" />
            <span>{submitError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Nome completo */}
          <div>
            <label className="block text-xs font-bold text-zinc-300 mb-1.5 flex items-center gap-1.5">
              <User size={13} className="text-purple-400" /> Nome Completo *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Seu nome completo"
              className="w-full bg-zinc-800/90 border border-zinc-700/80 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 transition"
            />
          </div>

          {/* E-mail */}
          <div>
            <label className="block text-xs font-bold text-zinc-300 mb-1.5 flex items-center gap-1.5">
              <Mail size={13} className="text-purple-400" /> E-mail de Acesso *
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="seuemail@exemplo.com"
              className="w-full bg-zinc-800/90 border border-zinc-700/80 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 transition"
            />
          </div>

          {/* WhatsApp / Contato */}
          <div>
            <label className="block text-xs font-bold text-zinc-300 mb-1.5 flex items-center gap-1.5">
              <Phone size={13} className="text-purple-400" /> WhatsApp / Telefone
            </label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="(91) 98000-0000"
              className="w-full bg-zinc-800/90 border border-zinc-700/80 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 transition"
            />
          </div>

          {/* Cidade e Bairro */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1.5 flex items-center gap-1.5">
                <MapPin size={13} className="text-purple-400" /> Cidade *
              </label>
              <input
                type="text"
                required
                value={cidade}
                onChange={(e) => setCidade(e.target.value)}
                placeholder="Ex: Belém"
                className="w-full bg-zinc-800/90 border border-zinc-700/80 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 transition"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1.5 flex items-center gap-1.5">
                <MapPin size={13} className="text-purple-400" /> Bairro *
              </label>
              <input
                type="text"
                required
                value={bairro}
                onChange={(e) => setBairro(e.target.value)}
                placeholder="Ex: Centro"
                className="w-full bg-zinc-800/90 border border-zinc-700/80 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 transition"
              />
            </div>
          </div>

          {/* Como pretende divulgar */}
          <div>
            <label className="block text-xs font-bold text-zinc-300 mb-1.5 flex items-center gap-1.5">
              <Megaphone size={13} className="text-purple-400" /> Como pretende divulgar o AçaíFood?
            </label>
            <textarea
              rows={2}
              value={howWillPromote}
              onChange={(e) => setHowWillPromote(e.target.value)}
              placeholder="Ex: Redes sociais (Instagram, TikTok), grupos de WhatsApp de Belém, panfletagem em comércios locais..."
              className="w-full bg-zinc-800/90 border border-zinc-700/80 rounded-xl px-3.5 py-2 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 transition resize-none"
            />
          </div>

          {/* Senha e confirmação */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1.5 flex items-center gap-1.5">
                <Lock size={13} className="text-purple-400" /> Senha (mín. 8) *
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••"
                className="w-full bg-zinc-800/90 border border-zinc-700/80 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 transition"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1.5 flex items-center gap-1.5">
                <Lock size={13} className="text-purple-400" /> Confirmar Senha *
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••"
                className="w-full bg-zinc-800/90 border border-zinc-700/80 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 transition"
              />
            </div>
          </div>

          {/* TERMO DE CIÊNCIA E REGRAS PERSONALIZADAS DO ADMIN */}
          <div className="pt-2">
            <div className="bg-purple-950/40 border border-purple-500/30 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-purple-500/20 pb-2">
                <span className="text-xs font-bold text-purple-300 flex items-center gap-1.5">
                  <ShieldCheck size={14} className="text-purple-400" /> Suas Condições de Parceria:
                </span>
                <span className="text-[10px] bg-purple-500/20 text-purple-200 px-2 py-0.5 rounded font-mono">
                  Definido pelo Admin
                </span>
              </div>

              {(() => {
                const storeBonus = Number(partnerData?.bonus_per_store || 0);
                const courierBonus = Number(partnerData?.bonus_per_courier ?? partnerData?.bonus_per_client ?? 0);
                const months = partnerData?.commission_months || 6;
                const basisLabel =
                  partnerData?.commission_basis === 'net_revenue'
                    ? 'da receita líquida do indicado'
                    : partnerData?.commission_basis === 'mixed'
                      ? 'conforme base por indicado'
                      : 'da taxa da plataforma';
                return (
                  <div className="space-y-2 text-center text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div className="bg-zinc-900/80 p-3 rounded-xl border border-zinc-800 flex flex-col items-center justify-center">
                        <span className="block text-[10px] text-zinc-400">Comissão Pedido</span>
                        <strong className="text-purple-300 font-black text-base my-0.5">
                          {((partnerData?.commission_pct || 0.015) * 100).toFixed(1)}%
                        </strong>
                        <span className="block text-[9px] text-zinc-500">{basisLabel}</span>
                      </div>
                      <div className="bg-zinc-900/80 p-3 rounded-xl border border-zinc-800 flex flex-col items-center justify-center">
                        <span className="block text-[10px] text-zinc-400">Vigência</span>
                        <strong className="text-white font-black text-base my-0.5">{months} meses</strong>
                        <span className="block text-[9px] text-zinc-500">a contar da ativação</span>
                      </div>
                      <div className="bg-zinc-950/85 p-3 rounded-xl border border-zinc-800 flex flex-col justify-between">
                        <div>
                          <span className="block text-[10px] text-zinc-400 font-semibold">Base de R$ 0,00/mês</span>
                          <span className="block text-xs text-purple-300 font-bold mt-0.5">R$ 0,00 / mês</span>
                        </div>
                        <div className="mt-1.5 pt-1.5 border-t border-zinc-800/80">
                          <span className="block text-[9px] text-zinc-500 uppercase tracking-wider">
                            Total acumulado
                          </span>
                          <strong className="text-base font-black text-emerald-400">R$ 0,00</strong>
                        </div>
                      </div>
                    </div>

                    {(storeBonus > 0 || courierBonus > 0) && (
                      <div className={`grid ${storeBonus > 0 && courierBonus > 0 ? 'grid-cols-2' : 'grid-cols-1'} gap-2`}>
                        {storeBonus > 0 && (
                          <div className="bg-zinc-900/80 p-2 rounded-xl border border-zinc-800">
                            <span className="block text-[10px] text-zinc-400">Bônus Batedeira/Loja</span>
                            <strong className="text-emerald-400 font-bold text-sm">
                              R$ {storeBonus.toFixed(2)}
                            </strong>
                          </div>
                        )}
                        {courierBonus > 0 && (
                          <div className="bg-zinc-900/80 p-2 rounded-xl border border-zinc-800">
                            <span className="block text-[10px] text-zinc-400">Bônus Entregador</span>
                            <strong className="text-emerald-400 font-bold text-sm">
                              R$ {courierBonus.toFixed(2)}
                            </strong>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="bg-amber-950/30 border border-amber-500/30 rounded-xl p-2.5 text-[11px] text-amber-200 leading-relaxed">
                🚨 <strong>Aviso Importante:</strong> As comissões e bônus só são computados e liberados após a <strong>conclusão real e entrega física (com validação de PIN de 4 dígitos)</strong> das vendas das batedeiras/lojas, compras dos clientes e corridas dos entregadores. Cadastros inativos não geram comissões. Saques via Pix a partir de R$ 20,00 para mesma titularidade de CPF/CNPJ.
              </div>

              <label className="flex items-start gap-2 cursor-pointer pt-1 text-left text-xs text-zinc-300 select-none">
                <input
                  type="checkbox"
                  required
                  checked={agreedTerms}
                  onChange={(e) => setAgreedTerms(e.target.checked)}
                  className="mt-0.5 rounded border-zinc-700 text-purple-600 focus:ring-purple-500 h-4 w-4 shrink-0 bg-zinc-800 cursor-pointer"
                />
                <span>
                  Declaro que li, compreendi e concordo com o <strong>Termo de Ciência e Parceria Comercial da AçaíFood</strong>.
                </span>
              </label>
            </div>
          </div>

          <div className="pt-3">
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-purple-600 to-purple-700 hover:from-purple-500 hover:to-purple-600 disabled:opacity-50 text-white font-bold text-sm shadow-lg shadow-purple-900/40 flex items-center justify-center gap-2 transition cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>Cadastrando...</span>
                </>
              ) : (
                <>
                  <span>Concluir Cadastro de Parceiro</span>
                  <ArrowRight size={16} />
                </>
              )}
            </button>
          </div>
        </form>

        <div className="mt-6 pt-4 border-t border-zinc-800 text-center">
          <p className="text-xs text-zinc-500">
            Já possui cadastro?{' '}
            <Link href="/login" className="text-purple-400 hover:underline font-bold">
              Fazer login
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

export default function ConviteAfiliadoPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center">
          <Loader2 className="w-8 h-8 text-purple-500 animate-spin" />
        </div>
      }
    >
      <ConviteAfiliadoForm />
    </Suspense>
  );
}

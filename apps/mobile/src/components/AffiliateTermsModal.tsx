'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import {
  FileText,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Percent,
  DollarSign,
  Zap,
  Lock,
  Loader2,
  X,
  TrendingUp,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';

interface AffiliateTermsModalProps {
  isOpen: boolean;
  isMandatory?: boolean;
  onClose?: () => void;
  partnerName: string;
  referralCode: string;
  rules?: {
    commission_pct?: number;
    commission_months?: number;
    bonus_per_store?: number;
    bonus_per_courier?: number;
    bonus_per_client?: number;
  };
  totalEarned?: number;
  alreadyAccepted?: boolean;
  acceptedAt?: string | null;
  onAccepted?: () => void;
}

export function AffiliateTermsModal({
  isOpen,
  isMandatory = false,
  onClose,
  partnerName,
  referralCode,
  rules,
  totalEarned = 0,
  alreadyAccepted = false,
  acceptedAt,
  onAccepted,
}: AffiliateTermsModalProps) {
  const [agreed, setAgreed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!isOpen) return null;

  const pctDecimal = Number(rules?.commission_pct) || 0;
  const pctFormatted = (pctDecimal * 100).toFixed(1);
  const monthsFormatted = Number(rules?.commission_months) || 6;
  const storeBonusVal = Number(rules?.bonus_per_store || 0);
  const courierBonusVal = Number(rules?.bonus_per_courier ?? rules?.bonus_per_client ?? 0);
  const storeBonusFormatted = storeBonusVal.toFixed(2);
  const courierBonusFormatted = courierBonusVal.toFixed(2);

  const formatBRL = (value: number) =>
    value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  const sampleScenarios = [
    { label: 'Iniciante', monthlyBase: 1000 },
    { label: 'Ativo', monthlyBase: 5000 },
    { label: 'Destaque', monthlyBase: 20000 },
  ].map((s) => ({
    ...s,
    monthlyGain: s.monthlyBase * pctDecimal,
    accumulatedGain: s.monthlyBase * pctDecimal * monthsFormatted,
  }));

  const visibleCardsCount = 2 + (storeBonusVal > 0 ? 1 : 0) + (courierBonusVal > 0 ? 1 : 0);
  const gridColsClass =
    visibleCardsCount === 4
      ? 'grid-cols-2 sm:grid-cols-4'
      : visibleCardsCount === 3
      ? 'grid-cols-2 sm:grid-cols-3'
      : 'grid-cols-2';

  const handleAccept = async () => {
    if (!agreed) {
      setErrorMsg('Marque a caixa de seleção confirmando a leitura e aceite.');
      return;
    }

    try {
      setSubmitting(true);
      setErrorMsg('');

      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch('/api/affiliates/terms-accept', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token || ''}`,
        },
      });

      const resData = await res.json();
      if (!res.ok) {
        throw new Error(resData.error || 'Falha ao registrar aceite');
      }

      if (onAccepted) {
        onAccepted();
      }
      if (onClose) {
        onClose();
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao processar aceite');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-zinc-900 border border-purple-500/40 rounded-3xl max-w-2xl w-full shadow-2xl overflow-hidden flex flex-col my-auto max-h-[92vh]">
        {/* Topo / Cabeçalho */}
        <div className="p-5 sm:p-6 bg-gradient-to-r from-purple-950/80 via-zinc-900 to-zinc-900 border-b border-zinc-800 flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-purple-600/20 border border-purple-500/30 flex items-center justify-center overflow-hidden shrink-0">
              <Image src="/icon.png" alt="AçaíFood" width={32} height={32} className="object-contain" />
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-purple-500/20 border border-purple-500/30 text-purple-300 text-[10px] font-bold uppercase tracking-wider mb-1">
                <ShieldCheck size={12} />
                {alreadyAccepted ? 'Termo Aceito & Válido' : 'Ciência & Acordo Obrigatório'}
              </div>
              <h2 className="text-base sm:text-lg font-black text-white">
                Termo de Ciência e Parceria Comercial
              </h2>
              <p className="text-xs text-zinc-400">
                Parceiro: <strong className="text-white">{partnerName}</strong> | Código: <span className="font-mono text-purple-300">{referralCode}</span>
              </p>
            </div>
          </div>

          {!isMandatory && onClose && (
            <button
              onClick={onClose}
              className="p-2 rounded-xl bg-zinc-800 text-zinc-400 hover:text-white hover:bg-zinc-700 transition cursor-pointer"
            >
              <X size={18} />
            </button>
          )}
        </div>

        {/* Corpo com Rolagem */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-4 text-xs text-zinc-300 leading-relaxed">
          
          {/* Card Dinâmico com os parâmetros ajustados pelo Admin */}
          <div className="bg-purple-950/30 border border-purple-500/30 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-purple-500/20 pb-2">
              <span className="text-xs font-bold text-purple-300 flex items-center gap-1.5">
                <Percent size={14} /> Suas Regras Oficiais Definidas pela Administração:
              </span>
              <span className="text-[10px] bg-purple-500/20 text-purple-200 px-2 py-0.5 rounded-md font-mono">
                Espelhado do Painel Admin
              </span>
            </div>

            <div className={`grid ${gridColsClass} gap-2.5 pt-1 text-center`}>
              <div className="bg-zinc-950/70 p-3 rounded-xl border border-zinc-800">
                <span className="block text-[10px] text-zinc-400">Comissão por Pedido</span>
                <strong className="text-base font-black text-purple-300">{pctFormatted}%</strong>
                <span className="block text-[9px] text-zinc-500 mt-0.5">da taxa da plataforma</span>
              </div>
              <div className="bg-zinc-950/70 p-3 rounded-xl border border-zinc-800">
                <span className="block text-[10px] text-zinc-400">Tempo de Vigência</span>
                <strong className="text-base font-black text-white">{monthsFormatted} meses</strong>
                <span className="block text-[9px] text-zinc-500 mt-0.5">por cada indicado</span>
              </div>
              {storeBonusVal > 0 && (
                <div className="bg-zinc-950/70 p-3 rounded-xl border border-zinc-800">
                  <span className="block text-[10px] text-zinc-400">Bônus por Batedeira</span>
                  <strong className="text-base font-black text-emerald-400">R$ {storeBonusFormatted}</strong>
                  <span className="block text-[9px] text-zinc-500 mt-0.5">após vendas iniciais</span>
                </div>
              )}
              {courierBonusVal > 0 && (
                <div className="bg-zinc-950/70 p-3 rounded-xl border border-zinc-800">
                  <span className="block text-[10px] text-zinc-400">Bônus por Entregador</span>
                  <strong className="text-base font-black text-emerald-400">R$ {courierBonusFormatted}</strong>
                  <span className="block text-[9px] text-zinc-500 mt-0.5">após 1ª entrega concluída</span>
                </div>
              )}
            </div>

            {/* AMOSTRA DE VALOR ACUMULADO PELO PERCENTUAL */}
            {pctDecimal > 0 && (
              <div className="mt-2 pt-3 border-t border-purple-500/20 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-emerald-300 flex items-center gap-1.5">
                    <TrendingUp size={13} className="text-emerald-400" />
                    Amostra de Acúmulo Estimado ({pctFormatted}% × {monthsFormatted} meses)
                  </span>
                  {Number(totalEarned) > 0 && (
                    <span className="text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-full font-bold">
                      Seu acumulado atual: {formatBRL(Number(totalEarned))}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-center">
                  {sampleScenarios.map((scenario) => (
                    <div
                      key={scenario.label}
                      className="bg-zinc-950/80 border border-zinc-800/90 rounded-xl p-2.5 flex flex-col justify-between"
                    >
                      <span className="text-[10px] text-zinc-400 font-semibold">
                        Base de {formatBRL(scenario.monthlyBase)}/mês
                      </span>
                      <span className="text-[11px] text-purple-300 font-bold mt-1">
                        {formatBRL(scenario.monthlyGain)} / mês
                      </span>
                      <div className="mt-1.5 pt-1.5 border-t border-zinc-800/80">
                        <span className="block text-[9px] text-zinc-500 uppercase tracking-wider">
                          Acumulado em {monthsFormatted}m
                        </span>
                        <strong className="text-sm font-black text-emerald-400">
                          {formatBRL(scenario.accumulatedGain)}
                        </strong>
                      </div>
                    </div>
                  ))}
                </div>

                <p className="text-[10px] text-zinc-400 leading-snug">
                  *Simulação ilustrativa conforme a base mensal movimentada pelos pedidos concluídos dos seus indicados. O ganho real acompanha o volume efetivo de compras, vendas e entregas finalizadas.
                </p>
              </div>
            )}
          </div>

          {/* ALERTA DE OURO: COMISSÕES SOMENTE APÓS CONCLUSÃO REAL */}
          <div className="bg-amber-950/40 border border-amber-500/40 rounded-2xl p-4 text-amber-200 space-y-2">
            <div className="flex items-center gap-2 font-black text-amber-300 text-xs uppercase tracking-wide">
              <AlertTriangle size={16} className="text-amber-400 shrink-0" />
              Regra de Ouro: Comissões Somente em Ação Concluída
            </div>
            <p className="text-xs text-amber-100/90 leading-relaxed">
              O simples cadastro de usuários através do seu link <strong>NÃO gera crédito financeiro</strong>.
              As comissões só são geradas e liberadas para saque quando seus indicados estiverem <strong>efetivamente comprando, vendendo ou transportando</strong> na plataforma:
            </p>
            <ul className="list-disc list-inside space-y-1 text-xs text-amber-200/90 pl-1">
              <li><strong>Batedeiras / Lojas:</strong> comissão recorrente sobre cada venda concluída{storeBonusVal > 0 ? ` (mais bônus de ativação de R$ ${storeBonusFormatted} após vendas iniciais)` : ''}.</li>
              <li><strong>Entregadores:</strong> comissão recorrente sobre cada entrega concluída com PIN{courierBonusVal > 0 ? ` (mais bônus de ativação de R$ ${courierBonusFormatted} após a 1ª corrida concluída)` : ''}.</li>
              <li><strong>Clientes:</strong> comissão recorrente creditada a cada pedido <strong>entregue fisicamente com conferência de PIN de 4 dígitos</strong> e pagamento aprovado.</li>
            </ul>
          </div>

          {/* Texto das Cláusulas */}
          <div className="space-y-3 bg-zinc-950/50 p-4 rounded-2xl border border-zinc-800/80">
            <h4 className="font-bold text-white text-xs uppercase tracking-wider text-purple-300">
              1. Natureza da Parceria & Remuneração
            </h4>
            <p>
              Esta parceria é mercantil e autônoma, sem subordinação ou vínculo de emprego. A remuneração do afiliado decorre <strong>exclusivamente da receita de intermediação retida pela AçaíFood</strong>, sem qualquer prejuízo ou desconto sobre os preços praticados pelas batedeiras ou sobre as taxas devidas aos entregadores parceiros.
            </p>

            <h4 className="font-bold text-white text-xs uppercase tracking-wider text-purple-300 pt-1">
              2. Prazo e Permanência
            </h4>
            <p>
              Você receberá a comissão recorrente de <strong>{pctFormatted}%</strong> sobre todos os pedidos concluídos de cada usuário que você indicou durante o prazo de <strong>{monthsFormatted} meses</strong> a contar da data de cadastro do indicado.
            </p>

            <h4 className="font-bold text-white text-xs uppercase tracking-wider text-purple-300 pt-1">
              3. Saques via Pix e Mesma Titularidade (Banco Central)
            </h4>
            <p>
              O valor mínimo acumulado para solicitação de saque é de <strong>R$ 20,00</strong>. Em conformidade com a regulamentação do Banco Central (Resolução BCB nº 1/2020), o resgate via Pix deve obrigatoriamente ser transferido para conta bancária de <strong>mesma titularidade (mesmo CPF ou CNPJ)</strong> do parceiro cadastrado.
            </p>

            <h4 className="font-bold text-white text-xs uppercase tracking-wider text-purple-300 pt-1">
              4. Boas Práticas e Conduta Antifraude
            </h4>
            <p>
              É estritamente vedada a prática de SPAM, auto-indicação com contas falsas ou promessas enganosas. A constatação de qualquer tentativa de fraude acarretará o cancelamento imediato da parceria e a perda de eventuais saldos ilegítimos.
            </p>
          </div>

          {alreadyAccepted && acceptedAt && (
            <div className="p-3 bg-emerald-950/50 border border-emerald-500/30 rounded-xl text-emerald-300 flex items-center gap-2 text-xs">
              <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
              <span>
                Você aceitou este termo em <strong>{new Date(acceptedAt).toLocaleDateString('pt-BR')} às {new Date(acceptedAt).toLocaleTimeString('pt-BR')}</strong>.
              </span>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 bg-red-950/60 border border-red-500/40 rounded-xl text-red-300 flex items-center gap-2 text-xs">
              <AlertTriangle size={16} className="text-red-400 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>

        {/* Rodapé de Ação */}
        <div className="p-4 sm:p-5 bg-zinc-950 border-t border-zinc-800 flex flex-col sm:flex-row items-center justify-between gap-3">
          {!alreadyAccepted ? (
            <>
              <label className="flex items-start gap-2.5 cursor-pointer text-left select-none text-xs text-zinc-300">
                <input
                  type="checkbox"
                  checked={agreed}
                  onChange={(e) => setAgreed(e.target.checked)}
                  className="mt-0.5 rounded border-zinc-700 text-purple-600 focus:ring-purple-500 h-4 w-4 shrink-0 bg-zinc-800 cursor-pointer"
                />
                <span>
                  Declaro que li, compreendi e <strong>concordo com o tempo de permanência ({monthsFormatted} meses), o percentual ({pctFormatted}%)</strong> e que as comissões só são geradas após a conclusão real dos pedidos.
                </span>
              </label>

              <button
                onClick={handleAccept}
                disabled={!agreed || submitting}
                className="w-full sm:w-auto px-6 py-3 rounded-xl bg-gradient-to-r from-purple-600 to-purple-700 hover:from-purple-500 hover:to-purple-600 disabled:opacity-40 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-purple-900/30 transition cursor-pointer shrink-0"
              >
                {submitting ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    <span>Registrando Aceite...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={15} />
                    <span>Concordar e Acessar Painel</span>
                  </>
                )}
              </button>
            </>
          ) : (
            <div className="w-full flex justify-end">
              <button
                onClick={onClose}
                className="px-6 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs transition cursor-pointer"
              >
                Fechar
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

import { createClient } from '@supabase/supabase-js';
import { timingSafeEqual } from 'crypto';

// R64 (auditoria M6): comparação de segredos em tempo constante
export function safeEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

export function isAuthorizedRequest(request: Request): boolean {
  // Segredo interno — lido APENAS de env do servidor (nunca exposto no client)
  const internalSecret = process.env.INTERNAL_API_SECRET || '';

  const headerToken = request.headers.get('x-internal-secret');
  if (headerToken && internalSecret && safeEqual(headerToken, internalSecret)) return true;

  // Cron da Vercel: envia `Authorization: Bearer <CRON_SECRET>`
  const cronSecret = process.env.CRON_SECRET || '';
  if (cronSecret && safeEqual(request.headers.get('authorization') || '', `Bearer ${cronSecret}`)) return true;

  return false;
}

function getJwtAal(token: string): string | null {
  try {
    const payload = token.split('.')[1] || '';
    const b64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const json = typeof atob === 'function'
      ? atob(padded)
      : Buffer.from(padded, 'base64').toString('utf8');
    const claims = JSON.parse(json);
    return typeof claims?.aal === 'string' ? claims.aal : null;
  } catch {
    return null;
  }
}

export interface AuthResult {
  authorized: boolean;
  source?: 'internal_secret' | 'cron_secret' | 'user_jwt';
  user?: any;
  profile?: any;
  resolvedRole?: string;
  error?: string;
}

/**
 * Helper centralizado para verificar se a requisição autenticada pertence a um administrador
 * ou chamada interna autorizada (evita divergência entre `role === 'admin'` e `is_admin === true`).
 */
export function isAdminAuth(auth: AuthResult): boolean {
  if (!auth.authorized) return false;
  if (auth.source === 'internal_secret') return true;
  if (auth.resolvedRole === 'admin') return true;
  if (auth.profile?.is_admin === true) return true;
  const rawRole = String(auth.profile?.role || '').toLowerCase();
  return rawRole === 'admin' || rawRole === 'administrador';
}

/**
 * Autoriza requisições aceitando:
 * 1. Tokens de segurança estáticos de servidor (internal_secret ou cron_secret).
 * 2. Tokens JWT do Supabase passados pelo Header Authorization: Bearer <token>.
 */
const BLOCKED_STATUSES = ['blocked', 'bloqueado', 'suspended', 'suspenso'];

export async function authorizeRequest(
  request: Request,
  allowedRoles?: ('admin' | 'loja' | 'fornecedor' | 'motorista' | 'cliente' | 'afiliado')[],
  options?: { allowBlocked?: boolean; allowCron?: boolean }
): Promise<AuthResult> {
  // 1. Validar tokens secretos de servidor (chamadas internas; cron_secret só quando explicitamente permitido — R79 AL-01)
  const internalSecret = process.env.INTERNAL_API_SECRET || '';
  const headerToken = request.headers.get('x-internal-secret');
  if (headerToken && internalSecret && safeEqual(headerToken, internalSecret)) {
    return { authorized: true, source: 'internal_secret' };
  }

  if (options?.allowCron) {
    const cronSecret = process.env.CRON_SECRET || '';
    if (cronSecret && safeEqual(request.headers.get('authorization') || '', `Bearer ${cronSecret}`)) {
      return { authorized: true, source: 'cron_secret' };
    }
  }

  // 2. Validar JWT do Supabase (ações iniciadas do frontend no browser)
  const authHeader = request.headers.get('Authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (supabaseUrl && supabaseAnonKey) {
      try {
        const supabase = createClient(supabaseUrl, supabaseAnonKey, {
          global: {
            headers: {
              Authorization: `Bearer ${token}`
            }
          }
        });

        const { data: { user }, error } = await supabase.auth.getUser();
        if (!error && user) {
          // Só colunas não sensíveis (users tem GRANT por coluna desde a migration 20261006030000)
          const { data: profile } = await supabase
            .from('users')
            .select('id, name, role, is_admin, status')
            .eq('id', user.id)
            .maybeSingle();

          if (profile) {
            // Conta bloqueada/suspensa pela moderação não usa a API (o bloqueio não é só visual)
            if (!options?.allowBlocked && BLOCKED_STATUSES.includes(String(profile.status || '').toLowerCase())) {
              return { authorized: false, error: 'Sua conta está bloqueada ou suspensa. Fale com o suporte.' };
            }
            const rawRole = String(profile.role || '').toLowerCase();
            let userRole = 
              (rawRole === 'admin' || rawRole === 'administrador') ? 'admin' :
              (rawRole === 'partner' || rawRole === 'loja' || rawRole === 'batedeira') ? 'loja' :
              (rawRole === 'supplier' || rawRole === 'fornecedor') ? 'fornecedor' :
              (rawRole === 'courier' || rawRole === 'motorista' || rawRole === 'motoboy' || rawRole === 'caminhao' || rawRole === 'driver') ? 'motorista' :
              (rawRole === 'afiliado' || rawRole === 'affiliate') ? 'afiliado' :
              'cliente';

            // Reconhecer parceiro afiliado ativo mesmo que role na users seja CLIENT
            if (userRole === 'cliente' && allowedRoles && allowedRoles.includes('afiliado')) {
              try {
                const { data: affCheck } = await supabase
                  .from('partner_affiliates')
                  .select('id')
                  .eq('user_id', user.id)
                  .eq('status', 'active')
                  .maybeSingle();
                if (affCheck) {
                  userRole = 'afiliado';
                }
              } catch (_e) {}
            }

            if (allowedRoles && allowedRoles.length > 0) {
              const isAdminAuth = allowedRoles.includes('admin') && (
                userRole === 'admin' || 
                profile.is_admin === true
              );

              if (!allowedRoles.includes(userRole as any) && !isAdminAuth) {
                return { authorized: false, error: 'Acesso negado para este perfil de usuário' };
              }

              // MFA obrigatório para administradores (Anexo I, item 3 do contrato BaaS):
              // toda operação de admin exige sessão aal2 (TOTP verificado). Sem fator
              // cadastrado ou com erro na checagem, a requisição é recusada.
              // Conta de admin (role admin ou is_admin) sempre exige aal2 quando a rota aceita admin
              const actingAsAdmin = isAdminAuth;
              if (actingAsAdmin) {
                // O JWT já foi validado por getUser(); o nível de garantia vem no claim `aal`.
                const aal2 = getJwtAal(token) === 'aal2';
                if (!aal2) {
                  return {
                    authorized: false,
                    error: 'MFA_REQUIRED: Autenticação de segundo fator (MFA TOTP) é obrigatória para operações de administração.'
                  };
                }
              }
            }

            return {
              authorized: true,
              source: 'user_jwt',
              user,
              profile,
              resolvedRole: userRole
            };
          }
        }
      } catch (err) {
        console.error("Erro na validação do JWT Supabase:", err);
      }
    }
  }

  // 3. Se não houver segredo interno válido nem JWT assinado pelo Supabase, rejeita a requisição
  return { authorized: false, error: 'Não autorizado: credenciais de acesso inválidas ou sessão expirada' };
}

export function unauthorizedResponse(message?: string) {
  return new Response(
    JSON.stringify({ error: message || 'Não autorizado' }),
    { status: 401, headers: { 'Content-Type': 'application/json' } }
  );
}

/**
 * Valida se a requisição é um webhook legítimo do Asaas.
 * Verifica o token configurado no ambiente de produção.
 */
export function isValidAsaasWebhook(request: Request): boolean {
  const allowedTokens = new Set([
    process.env.ASAAS_WEBHOOK_TOKEN,
    process.env.ASAAS_WEBHOOK_TOKEN_PREVIOUS,
    process.env.WEBHOOK_SECRET
  ].filter(Boolean) as string[]);

  if (allowedTokens.size === 0) {
    console.warn("⚠️ [Webhook Asaas] Nenhum ASAAS_WEBHOOK_TOKEN configurado no servidor.");
    return false;
  }

  // Verificar header asaas-access-token ou access_token (método oficial do Asaas)
  const asaasToken = request.headers.get('asaas-access-token') || request.headers.get('access_token');
  const matchesAllowed = (candidate: string) =>
    Array.from(allowedTokens).some((t) => safeEqual(candidate.trim(), t.trim()));

  if (asaasToken && matchesAllowed(asaasToken)) {
    return true;
  }

  // Compatibilidade: token na URL ainda é aceito, mas fica registrado para migrar ao header
  // (o token na URL aparece em logs). Configure o token no campo "Token de autenticação" do webhook no Asaas.
  try {
    const url = new URL(request.url);
    const queryToken = url.searchParams.get('wh_token') || url.searchParams.get('token');
    if (queryToken && matchesAllowed(queryToken)) {
      console.warn('[Webhook Asaas] Token recebido pela URL. Migre para o header asaas-access-token.');
      return true;
    }
  } catch {
    // Ignora erro de parsing de URL se houver
  }

  return false;
}


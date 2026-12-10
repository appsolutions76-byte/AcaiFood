import { createClient, SupabaseClient } from "@supabase/supabase-js";

let adminClientInstance: SupabaseClient | null = null;

const cleanEnvStr = (val?: string) => (val || "").replace(/^["']|["']$/g, "").trim();

/**
 * Retorna uma instância singleton do Supabase Client com Service Role (Server-side only).
 * Garante bypass total de RLS para operações administrativas (limpeza de pedidos, balanços, repasses).
 */
export function getSupabaseAdmin(): SupabaseClient {
  if (adminClientInstance) {
    return adminClientInstance;
  }

  const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const rawServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const rawAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  const supabaseUrl = cleanEnvStr(rawUrl) || "https://placeholder.supabase.co";
  const cleanServiceKey = cleanEnvStr(rawServiceKey);

  // R64 (auditoria M5): sem a service_role o servidor NÃO cai mais para a chave anônima
  // em produção — isso fazia rotas financeiras falharem em silêncio. Durante o build
  // (CI) e em desenvolvimento local o comportamento antigo continua.
  const isBuildPhase = process.env.NEXT_PHASE === "phase-production-build";
  if (!cleanServiceKey && process.env.VERCEL_ENV === "production" && !isBuildPhase) {
    console.error("[supabaseAdmin] SUPABASE_SERVICE_ROLE_KEY não configurada em PRODUÇÃO.");
    throw new Error("Configuração do servidor incompleta (SUPABASE_SERVICE_ROLE_KEY).");
  }
  if (!cleanServiceKey) {
    console.warn("[supabaseAdmin] SUPABASE_SERVICE_ROLE_KEY ausente: usando chave anônima (só para build/desenvolvimento).");
  }
  const serviceRoleKey = cleanServiceKey || cleanEnvStr(rawAnonKey) || "placeholder-key";

  adminClientInstance = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  return adminClientInstance;
}

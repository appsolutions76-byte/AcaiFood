-- R86: Controle mensal de emissão de NFS-e (Notas Fiscais de Serviço) por tomador (CPF/CNPJ)
-- Permite ao contador/admin registrar o status de emissão (PENDING / ISSUED / EXEMPT),
-- número da NFS-e, série/código de verificação, data de emissão, valor emitido e observações.

CREATE TABLE IF NOT EXISTS public.fiscal_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  month text NOT NULL CHECK (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  tax_key text NOT NULL,
  partner_ids text[] NOT NULL DEFAULT '{}',
  documento text,
  tomador_nome text,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ISSUED', 'EXEMPT')),
  nfse_number text,
  nfse_series text,
  issued_at timestamptz,
  issued_amount numeric(12, 2),
  notes text,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fiscal_invoices_month_tax_key_unique UNIQUE (month, tax_key)
);

CREATE INDEX IF NOT EXISTS idx_fiscal_invoices_month ON public.fiscal_invoices (month);
CREATE INDEX IF NOT EXISTS idx_fiscal_invoices_status ON public.fiscal_invoices (month, status);

ALTER TABLE public.fiscal_invoices ENABLE ROW LEVEL SECURITY;

-- Acesso exclusivo via service_role (API /api/admin/fiscal-close/* já valida admin JWT + MFA)
REVOKE ALL ON public.fiscal_invoices FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.fiscal_invoices TO service_role;

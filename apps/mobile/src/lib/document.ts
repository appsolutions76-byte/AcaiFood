// R59 — Validador único de CPF/CNPJ (cadastro, cartão da conta Asaas e servidor).

export const onlyDocDigits = (value: unknown): string => String(value ?? '').replace(/\D/g, '');

export function isValidCpf(value: unknown): boolean {
  const cpf = onlyDocDigits(value);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const digit = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(cpf[i]) * (len + 1 - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return digit(9) === Number(cpf[9]) && digit(10) === Number(cpf[10]);
}

export function isValidCnpj(value: unknown): boolean {
  const cnpj = onlyDocDigits(value);
  if (cnpj.length !== 14 || /^(\d)\1{13}$/.test(cnpj)) return false;
  const digit = (len: number) => {
    const weights = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(cnpj[i]) * weights[i];
    const r = sum % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return digit(12) === Number(cnpj[12]) && digit(13) === Number(cnpj[13]);
}

export function isValidCpfCnpj(value: unknown): boolean {
  const d = onlyDocDigits(value);
  return d.length === 11 ? isValidCpf(d) : d.length === 14 ? isValidCnpj(d) : false;
}

/** Mensagem em PT-BR para o usuário quando o documento não é válido; null se estiver ok. */
export function cpfCnpjErrorMessage(value: unknown): string | null {
  const d = onlyDocDigits(value);
  if (!d) return 'Informe o seu CPF ou CNPJ.';
  if (d.length !== 11 && d.length !== 14) return 'O CPF deve ter 11 dígitos e o CNPJ 14 dígitos.';
  if (d.length === 11 && !isValidCpf(d)) return 'CPF inválido. Confira os números e tente novamente.';
  if (d.length === 14 && !isValidCnpj(d)) return 'CNPJ inválido. Confira os números e tente novamente.';
  return null;
}

/** Máscara enquanto digita: 000.000.000-00 (até 11 dígitos) ou 00.000.000/0000-00 (12 a 14). */
export function formatCpfCnpj(value: unknown): string {
  const d = onlyDocDigits(value).slice(0, 14);
  if (d.length <= 11) {
    return d
      .replace(/^(\d{3})(\d)/, '$1.$2')
      .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
      .replace(/\.(\d{3})(\d{1,2})$/, '.$1-$2');
  }
  return d
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d{1,2})$/, '$1-$2');
}

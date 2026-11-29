/**
 * Utilitários para validação de documentos e chaves Pix.
 * R59: a conferência de CPF/CNPJ fica num validador único (lib/document.ts).
 */
import { isValidCpfCnpj } from '@/lib/document';

export function validateCpfCnpjDigits(val?: string | null): boolean {
  return isValidCpfCnpj(val);
}

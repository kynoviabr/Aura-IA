/** Lê um número digitado com vírgula ou ponto ("49,90", "1.000" não: use só um separador decimal). Vazio ou texto vira null. */
export function parseNumber(v: string): number | null {
  const t = v.trim().replace(/\s/g, '');
  if (!t) return null;
  if (!/^[+\-−]?\d+([.,]\d+)?$/.test(t)) return null;
  const n = Number(t.replace('−', '-').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

type Rule = { required?: boolean; min?: number; max?: number; integer?: boolean; nonZero?: boolean };

/** Erro de um campo numérico em português, ou null quando está certo. */
export function numberError(v: string, r: Rule = {}): string | null {
  if (!v.trim()) return r.required ? 'Preencha este campo.' : null;
  const n = parseNumber(v);
  if (n === null) return 'Digite um número.';
  if (r.integer && !Number.isInteger(n)) return 'Use um número inteiro.';
  if (r.nonZero && n === 0) return 'Use um número diferente de zero.';
  if (r.min !== undefined && n < r.min) return `Use no mínimo ${r.min.toLocaleString('pt-BR')}.`;
  if (r.max !== undefined && n > r.max) return `Use no máximo ${r.max.toLocaleString('pt-BR')}.`;
  return null;
}

export function textError(v: string, r: { required?: boolean; min?: number; max?: number } = {}): string | null {
  const t = v.trim();
  if (!t) return r.required ? 'Preencha este campo.' : null;
  if (r.min && t.length < r.min) return `Use pelo menos ${r.min} caracteres.`;
  if (r.max && t.length > r.max) return `Use no máximo ${r.max} caracteres.`;
  return null;
}

export function httpsError(v: string): string | null {
  const t = v.trim();
  if (!t) return null;
  try {
    const u = new URL(t);
    return u.protocol === 'https:' && u.hostname.includes('.') ? null : 'O endereço deve começar com https://';
  } catch {
    return 'Endereço inválido. Ex.: https://exemplo.com/functions/v1/aura-webhook';
  }
}

export function emailError(v: string, required = true): string | null {
  const t = v.trim();
  if (!t) return required ? 'Preencha este campo.' : null;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t) ? null : 'E-mail inválido.';
}

export function slugError(v: string): string | null {
  if (!v.trim()) return 'Preencha este campo.';
  return /^[a-z0-9-]{2,40}$/.test(v) ? null : 'Só letras minúsculas, números e hífen (2 a 40).';
}

/** Os 4 últimos dígitos de um telefone (para confirmar ações graves). */
export function lastDigits(phone: string | null | undefined, n = 4): string {
  return String(phone || '').replace(/\D/g, '').slice(-n);
}

import { supabase } from './supabase';

/** Erro de uma chamada ao Console: mensagem em português, código e situação HTTP (403, 404…). */
export class ConsoleError extends Error {
  constructor(message: string, public code?: string, public status?: number) { super(message); }
}

/** Situação HTTP do erro (0 = sem resposta do servidor, por exemplo sem internet). */
export function errorStatus(e: unknown): number {
  return e instanceof ConsoleError ? e.status ?? 0 : 0;
}

/** Chama a função console-api da Aura IA (confere o login e o papel da pessoa). */
export async function consoleApi<T = Record<string, unknown>>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.functions.invoke('console-api', { body: { action, ...payload } });
  if (error) {
    const ctx = (error as { context?: unknown }).context;
    if (typeof Response !== 'undefined' && ctx instanceof Response) {
      const body = (await ctx.clone().json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
      if (body?.error?.message) throw new ConsoleError(body.error.message, body.error.code, ctx.status);
      throw new ConsoleError(`O servidor respondeu com erro (${ctx.status}).`, 'http_error', ctx.status);
    }
    throw new ConsoleError('Não conseguimos falar com o servidor da Aura. Confira a internet e tente de novo.', 'network', 0);
  }
  return data as T;
}

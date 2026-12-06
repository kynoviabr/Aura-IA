import { describe, expect, it } from 'vitest';
import { emailError, httpsError, lastDigits, numberError, parseNumber, slugError, textError } from '@/lib/validate';

describe('validação dos formulários', () => {
  it('lê números com vírgula ou ponto e recusa texto', () => {
    expect(parseNumber('49,90')).toBe(49.9);
    expect(parseNumber(' 500 ')).toBe(500);
    expect(parseNumber('-200')).toBe(-200);
    expect(parseNumber('−200')).toBe(-200);
    expect(parseNumber('abc')).toBeNull();
    expect(parseNumber('1.000,50')).toBeNull();
    expect(parseNumber('')).toBeNull();
  });
  it('explica o erro do número', () => {
    expect(numberError('', { required: true })).toBe('Preencha este campo.');
    expect(numberError('', {})).toBeNull();
    expect(numberError('abc')).toBe('Digite um número.');
    expect(numberError('2,5', { integer: true })).toBe('Use um número inteiro.');
    expect(numberError('0', { nonZero: true })).toBe('Use um número diferente de zero.');
    expect(numberError('0', { min: 1 })).toBe('Use no mínimo 1.');
    expect(numberError('2000000', { max: 1000000 })).toBe('Use no máximo 1.000.000.');
    expect(numberError('15', { min: 1, max: 100, integer: true })).toBeNull();
  });
  it('texto, endereço, e-mail e identificador', () => {
    expect(textError(' ', { required: true })).toBe('Preencha este campo.');
    expect(textError('a', { min: 2 })).toBe('Use pelo menos 2 caracteres.');
    expect(httpsError('')).toBeNull();
    expect(httpsError('http://x.com')).toBe('O endereço deve começar com https://');
    expect(httpsError('https://x.supabase.co/functions/v1/aura-webhook')).toBeNull();
    expect(httpsError('nada')).toMatch(/inválido/);
    expect(emailError('a@b.co')).toBeNull();
    expect(emailError('a@b')).toBe('E-mail inválido.');
    expect(slugError('belariz')).toBeNull();
    expect(slugError('Belariz')).toMatch(/minúsculas/);
  });
  it('últimos dígitos do telefone', () => {
    expect(lastDigits('5511950210668')).toBe('0668');
    expect(lastDigits('+55 (11) 95021-0668')).toBe('0668');
    expect(lastDigits(null)).toBe('');
  });
});

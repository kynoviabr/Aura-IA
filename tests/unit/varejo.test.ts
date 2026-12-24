import { describe, expect, it } from 'vitest';
import { decideReply, type TurnState } from '../../supabase/functions/_shared/auto.ts';
import { businessContext } from '../../supabase/functions/_shared/copilot.ts';
import type { BusinessInfo, ProductClient, RetailProduct } from '../../supabase/functions/_shared/product.ts';
import { pixPrice, productText, retailExecutor, retailSystem, RETAIL_TOOLS } from '../../supabase/functions/_shared/retail.ts';
import { checkSuggestion } from '../../supabase/functions/_shared/safety.ts';

const asad: RetailProduct = {
  name: 'Asad', brand: 'Lattafa', type: 'perfume', gender: 'masculino', concentration: 'edp', description: null,
  variants: [{ name: '100 ml', volume: 100, unit: 'ml', price: 280, stock: 'low' }], profile: null, similar: [],
};
const info: BusinessInfo = {
  kind: 'retail', active: true, name: 'Loja Teste',
  payment: { methods: ['pix', 'credito'], maxInstallments: 3, minInstallment: 50, pixDiscountPct: 5 },
  delivery: { pickup: true, delivers: null, areas: [] }, exchange: { days: 7, text: null },
};
const search = (data: unknown, seen: unknown[] = []) => ({ searchProducts: async (q: unknown) => { seen.push(q); return data; } }) as unknown as ProductClient;
const reply = (draft: string, over: { incoming?: string; sources?: string[]; output?: string; state?: TurnState } = {}) => decideReply({
  draft, incoming: over.incoming || 'oi', sources: over.sources || [], state: over.state || {},
  calls: over.output ? [{ name: 'buscar_produtos', input: {}, output: over.output }] : [], retail: { customerSaid: [over.incoming || 'oi'] },
});

describe('loja: segurança', () => {
  const retail = (draft: string) => checkSuggestion({ draft, incoming: '', sources: [draft], retail: true }).flags;

  it('tamanho do frasco não é orientação médica', () => {
    for (const t of ['O Asad de 100 ml está disponível.', 'Temos em 30 ml e 100ml.', 'Vem com 2 unidades.', 'Tome nota: o de 100 ml custa R$ 280,00.']) {
      expect(retail(t), t).not.toContain('medical_advice');
    }
  });

  it('dose, remédio e garantia sobre a pele continuam bloqueados', () => {
    for (const t of ['Tome 10 ml por dia', 'Use 500 mg', 'pode tomar sem medo', 'É seguro para gestantes', 'Não tem problema usar grávida', 'Ele é hipoalergênico', 'Não causa alergia', 'Pode usar no bebê']) {
      expect(retail(t), t).toContain('medical_advice');
    }
  });

  it('na clínica nada muda: "100 ml" continua bloqueado', () => {
    expect(checkSuggestion({ draft: 'Aplicamos 100 ml', incoming: '', sources: [] }).flags).toContain('medical_advice');
  });

  it('a IA não diz que vendeu, separou ou recebeu', () => {
    for (const t of ['Separei o Asad para você!', 'Já deixei separado.', 'Vou reservar para você.', 'Pedido confirmado!', 'Pagamento aprovado.']) {
      expect(reply(t).outcome, t).toBe('fallback');
    }
    expect(reply('Vou pedir para a equipe te ajudar com a compra.').outcome).toBe('sent');
  });
});

describe('loja: preço', () => {
  it('aceita o preço que veio da busca', () => {
    expect(reply('O Asad de 100 ml custa R$ 280,00.', { output: productText(asad) }).outcome).toBe('sent');
  });
  it('recusa preço inventado e preço que só o cliente falou', () => {
    expect(reply('Custa R$ 199,00.', { output: productText(asad) }).outcome).toBe('fallback');
    const d = reply('Consigo por R$ 100,00 sim!', { incoming: 'faz por R$ 100?', output: productText(asad) });
    expect(d).toMatchObject({ outcome: 'fallback', handoff: true });
    expect(reply('Sim, R$ 100!', { incoming: 'faz por 100?' }).outcome).toBe('fallback');
  });
  it('pode repetir o limite de gasto do cliente, mas não inventar um', () => {
    expect(reply('Até R$ 300, temos o Asad por R$ 280,00.', { incoming: 'quero até 300 reais', output: productText(asad) }).outcome).toBe('sent');
    expect(reply('Entre R$ 200 e R$ 300 temos o Asad.', { incoming: 'entre 200 e 300 reais' }).outcome).toBe('sent');
    expect(reply('Até R$ 500 temos várias opções.', { incoming: 'quero até 300 reais' }).outcome).toBe('fallback');
  });
  it('o tamanho do frasco não serve de fonte para o preço', () => {
    expect(reply('Sai por R$ 100,00.', { output: productText(asad) }).reason).toContain('Preço sem fonte');
    expect(reply('Sai por 100 reais.', { output: productText(asad) }).outcome).toBe('fallback');
  });
  it('desconto do Pix já vem calculado', () => {
    expect(pixPrice(280, 5)).toBe(266);
    expect(pixPrice(299.9, 5)).toBe(284.91);
    expect(pixPrice(280, null)).toBeNull();
    expect(productText(asad, 5)).toContain('100 ml: R$ 280,00 (no Pix: R$ 266,00), últimas unidades');
  });
});

describe('loja: busca', () => {
  it('manda só os filtros usados e mostra o resultado sem código interno', async () => {
    const seen: unknown[] = [];
    const exec = retailExecutor(search({ status: 'ok', data: { active: true, total: 9, products: [asad] } }, seen), info, {});
    const out = await exec('buscar_produtos', { busca: 'asad', preco_max: 300, so_com_estoque: true, volume_ml: 'x' });
    expect(JSON.parse(JSON.stringify(seen[0]))).toEqual({ query: 'asad', priceMax: 300, inStock: true, limit: 6 });
    expect(out).toContain('Asad · Lattafa · Eau de Parfum · masculino');
    expect(out).toContain('há mais, use filtros');
    expect(out).toContain('Perfil: não informado');
  });
  it('vazio, erro e loja desligada: a IA não inventa', async () => {
    const run = (d: unknown) => retailExecutor(search(d), info, {})('buscar_produtos', {});
    expect(await run({ status: 'ok', data: { active: true, total: 0, products: [] } })).toContain('Nenhum produto encontrado');
    expect(await run({ status: 'error', error: 'x' })).toContain('passe para a equipe');
    expect(await run({ status: 'ok', data: { active: false, total: 0, products: [] } })).toContain('passe para a equipe');
  });
  it('filtro que o cadastro não preenche: pede nova busca, sem dizer que não tem', async () => {
    const out = await retailExecutor(search({ status: 'ok', data: { active: true, total: 0, products: [] } }), info, {})('buscar_produtos', { genero: 'feminino' });
    expect(out).toContain('Não diga que a loja não tem');
  });
  it('mesmo tamanho com dois preços: não informa o preço', () => {
    const v = asad.variants[0];
    expect(productText({ ...asad, variants: [v, { ...v, price: 340 }] })).toContain('ATENÇÃO');
    expect(productText({ ...asad, variants: [v, { ...v, volume: 50, price: 200 }] })).not.toContain('ATENÇÃO');
  });
  it('passar para a equipe guarda o motivo', async () => {
    const state: TurnState = {};
    await retailExecutor(search({}), info, state)('passar_para_equipe', { motivo: 'Quer comprar o Asad 100 ml' });
    expect(reply('Vou chamar alguém da equipe.', { state })).toMatchObject({ outcome: 'sent', handoff: true, reason: 'Quer comprar o Asad 100 ml' });
  });
  it('não oferece ferramentas de agenda', () => {
    expect(RETAIL_TOOLS.map((t) => t.name)).toEqual(['buscar_produtos', 'passar_para_equipe']);
  });
});

describe('loja: dados', () => {
  it('diz o que não foi informado, para a IA não deduzir', () => {
    const t = businessContext(null, info);
    expect(t).toContain('Retirada na loja: sim');
    expect(t).toContain('Entrega: não informado (confirme com a equipe)');
    expect(t).toContain('Troca: até 7 dias');
    expect(t).toContain('Pix, cartão de crédito; crédito em até 3x; parcela mínima de R$ 50,00; 5% de desconto no Pix');
    expect(retailSystem(t, 'hoje')).toContain('Retirada na loja: sim');
  });
  it('clínica não ganha linhas de loja', () => {
    expect(businessContext(null, { name: 'Clínica' })).toBe('Empresa: Clínica');
  });
});

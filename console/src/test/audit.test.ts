import { describe, expect, it } from 'vitest';
import { ACTION_LABEL, auditTarget } from '@/lib/audit';

describe('histórico do Console', () => {
  it('tem nome para as ações novas', () => {
    expect(ACTION_LABEL.channel_disconnected).toBe('Desconectou o número');
    expect(ACTION_LABEL.turns_viewed).toBe('Abriu as respostas da IA');
    expect(ACTION_LABEL.eval_rated).toBe('Avaliou resposta de IA');
  });
  it('mostra o telefone formatado e o nome da empresa', () => {
    expect(auditTarget({ target_type: 'channel', target_label: '5511950210668 · Clínica Bella' })).toBe('(11) 95021-0668 · Clínica Bella');
    expect(auditTarget({ target_type: 'workspace', target_label: 'Clínica Bella' })).toBe('Clínica Bella');
    expect(auditTarget({ target_type: 'settings', target_label: null })).toBeNull();
  });
});

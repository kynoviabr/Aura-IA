import { phone } from './format';

export type AuditEntry = {
  id: number; actor_email: string | null; action: string; target_type: string | null; target_id: string | null;
  target_label: string | null; detail: Record<string, unknown>; created_at: string;
};

export const ACTION_LABEL: Record<string, string> = {
  provider_key_set: 'Cadastrou chave de IA', provider_updated: 'Alterou provedor de IA', credits_granted: 'Adicionou créditos', wallet_updated: 'Alterou carteira',
  package_saved: 'Salvou pacote', app_created: 'Criou aplicação', app_updated: 'Alterou aplicação', app_key_rotated: 'Gerou nova chave de aplicação',
  events_retried: 'Reenviou avisos', alert_resolved: 'Resolveu alerta', settings_saved: 'Alterou parâmetros', user_invited: 'Convidou pessoa',
  user_removed: 'Removeu pessoa', templates_created: 'Criou modelos de mensagem', eval_started: 'Rodou avaliação de IA',
  channel_disconnected: 'Desconectou o número', eval_rated: 'Avaliou resposta de IA', turns_viewed: 'Abriu as respostas da IA',
};

/** Nome do alvo para o Histórico: telefone formatado no caso de número. */
export function auditTarget(e: Pick<AuditEntry, 'target_type' | 'target_label'>): string | null {
  if (!e.target_label) return null;
  if (e.target_type === 'channel') {
    const [tel, ...rest] = e.target_label.split(' · ');
    return [/^\d{10,13}$/.test(tel) ? phone(tel) : tel, ...rest].join(' · ');
  }
  return e.target_label;
}


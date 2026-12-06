// Quem pode fazer o quê no Console da Aura IA. Um lugar só: a função console-api confere aqui
// antes de cada ação. Esconder o botão na tela é só conforto; a regra de verdade é esta.

export type Role = 'owner' | 'operator' | 'viewer';

const ALL: Role[] = ['owner', 'operator', 'viewer'];
const WRITE: Role[] = ['owner', 'operator'];
const OWNER: Role[] = ['owner'];

export const ACTION_ROLES: Record<string, Role[]> = {
  // Leitura: toda a equipe
  me: ALL, overview: ALL, alerts_count: ALL, workspaces: ALL, workspace: ALL, channel_templates: ALL,
  packages: ALL, apps: ALL, app_events: ALL, providers: ALL, alerts: ALL, settings: ALL,
  eval_pairs: ALL, eval_runs: ALL, eval_run: ALL, audit: ALL,

  // Texto das respostas da IA aos pacientes (D7): só Dono e Operador, e fica no histórico
  turns_view: WRITE,

  // Operação do dia a dia
  channel_check: WRITE, channel_templates_create: WRITE, grant_credits: WRITE, wallet_update: WRITE,
  app_retry: WRITE, provider_test: WRITE, alert_resolve: WRITE, eval_start: WRITE, eval_rate: WRITE,

  // Só o Dono: o que para um cliente, mexe em chave, preço ou equipe
  channel_disconnect: OWNER, package_save: OWNER, app_create: OWNER, app_update: OWNER, app_rotate_key: OWNER,
  provider_set_key: OWNER, provider_update: OWNER, settings_save: OWNER, user_invite: OWNER, user_remove: OWNER,
};

export type Check = 'ok' | 'unknown' | 'forbidden';

/** Confere se o papel pode fazer a ação. Ação fora da lista é recusada. */
export function checkAction(action: string, role: Role): Check {
  const roles = Object.prototype.hasOwnProperty.call(ACTION_ROLES, action) ? ACTION_ROLES[action] : undefined;
  if (!roles) return 'unknown';
  return roles.includes(role) ? 'ok' : 'forbidden';
}

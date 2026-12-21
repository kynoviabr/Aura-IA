import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ACTION_ROLES, checkAction } from '../../supabase/functions/_shared/console-roles.ts';

const source = readFileSync(new URL('../../supabase/functions/console-api/index.ts', import.meta.url), 'utf8');
const actionsInCode = [...source.matchAll(/case '([a-z_]+)':/g)].map((m) => m[1]);

const READ = ['me', 'overview', 'alerts_count', 'workspaces', 'workspace', 'channel_templates', 'packages', 'apps', 'app_events',
  'providers', 'alerts', 'settings', 'eval_pairs', 'eval_runs', 'eval_run', 'audit'];
const OWNER_ONLY = ['channel_disconnect', 'package_save', 'app_create', 'app_update', 'app_rotate_key', 'provider_set_key',
  'provider_update', 'settings_save', 'user_invite', 'user_remove'];

describe('papéis do Console', () => {
  it('toda ação da console-api está na tabela, e a tabela não tem ação sobrando', () => {
    expect(actionsInCode.length).toBeGreaterThan(30);
    expect(new Set(actionsInCode)).toEqual(new Set(Object.keys(ACTION_ROLES)));
  });

  it('a console-api confere o papel antes de qualquer ação', () => {
    const handle = source.slice(source.indexOf('async function handle'));
    expect(handle.indexOf('checkAction(action, me.role)')).toBeGreaterThan(-1);
    expect(handle.indexOf('checkAction(action, me.role)')).toBeLessThan(handle.indexOf('switch (action)'));
  });

  it('Leitura só lê', () => {
    for (const a of Object.keys(ACTION_ROLES)) expect(checkAction(a, 'viewer')).toBe(READ.includes(a) ? 'ok' : 'forbidden');
  });

  it('Leitura não vê o texto das respostas da IA aos pacientes', () => {
    expect(checkAction('turns_view', 'viewer')).toBe('forbidden');
    expect(checkAction('turns_view', 'operator')).toBe('ok');
    expect(checkAction('turns_view', 'owner')).toBe('ok');
  });

  it('Operador não faz o que é só do Dono', () => {
    for (const a of OWNER_ONLY) expect(checkAction(a, 'operator')).toBe('forbidden');
    expect(checkAction('grant_credits', 'operator')).toBe('ok');
    expect(checkAction('alert_resolve', 'operator')).toBe('ok');
  });

  it('Dono faz tudo', () => {
    for (const a of Object.keys(ACTION_ROLES)) expect(checkAction(a, 'owner')).toBe('ok');
  });

  it('ação desconhecida é recusada, até nomes do próprio objeto', () => {
    expect(checkAction('drop_everything', 'owner')).toBe('unknown');
    expect(checkAction('constructor', 'owner')).toBe('unknown');
    expect(checkAction('__proto__', 'owner')).toBe('unknown');
  });

  it('o texto ao paciente não sai na lista da empresa', () => {
    expect(source).toMatch(/turns: \(turns \|\| \[\]\)\.map\(turnSummary\)/);
  });
});

\set ON_ERROR_STOP on
BEGIN;
CREATE FUNCTION pg_temp.ok(v boolean, msg text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF v IS DISTINCT FROM true THEN RAISE EXCEPTION 'ASSERT: %', msg; END IF; RAISE NOTICE 'PASS: %', msg; END $$;
CREATE FUNCTION pg_temp.audits(p_action text) RETURNS bigint LANGUAGE sql AS $$ SELECT count(*) FROM public.audit_log WHERE action = p_action $$;

-- Cenário: um produto, uma clínica com número, dois donos e um operador.
SELECT private.create_app_key('clinova', 'Clinova');
INSERT INTO public.workspaces (id, app_id, external_id, name) SELECT '00000000-0000-0000-0000-0000000000c1', id, 'clinic-1', 'Clínica Bella' FROM public.apps;
INSERT INTO public.channels (id, workspace_id, provider_account_id, phone_number, status, health)
  VALUES ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'acc-1', '5511950210668', 'connected', 'error');
INSERT INTO public.alerts (id, severity, kind, target_type, target_id, workspace_id, title) VALUES
  ('00000000-0000-0000-0000-0000000000a1', 'critical', 'channel_unhealthy', 'channel', '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'Número com erro'),
  ('00000000-0000-0000-0000-0000000000a2', 'warning', 'wallet_low', 'workspace', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000c1', 'Crédito acabando');
INSERT INTO public.console_users (user_id, email, role) VALUES
  ('00000000-0000-0000-0000-00000000000a', 'dono@kynovia.test', 'owner'),
  ('00000000-0000-0000-0000-00000000000b', 'dona2@kynovia.test', 'owner'),
  ('00000000-0000-0000-0000-00000000000c', 'operador@kynovia.test', 'operator');
INSERT INTO public.ai_eval_runs (id, title, models) VALUES ('00000000-0000-0000-0000-0000000000e1', 'Copiloto: Haiku × Luna', '[]');
INSERT INTO public.ai_eval_results (id, run_id, scenario_id, scenario_title, category, provider, model)
  VALUES ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000e1', 's1', 'Preço da limpeza', 'preco', 'anthropic', 'claude-haiku-5-5');

-- Tudo abaixo roda como o servidor (service_role), igual à função console-api.
SET LOCAL ROLE service_role;

-- Selo do menu: críticos e de atenção separados
SELECT pg_temp.ok((SELECT (o ->> 'alerts_critical')::int = 1 AND (o ->> 'alerts_attention')::int = 1 FROM (SELECT public.aura_console_overview() o) t), 'overview counts critical and attention');

-- Carteira
SELECT public.aura_console_wallet_update('00000000-0000-0000-0000-00000000000a', 'dono@kynovia.test', '00000000-0000-0000-0000-0000000000c1', false);
SELECT pg_temp.ok((SELECT NOT hard_stop FROM public.credit_wallets) AND pg_temp.audits('wallet_updated') = 1, 'wallet updated with audit');
DO $$ BEGIN PERFORM public.aura_console_wallet_update(NULL, NULL, gen_random_uuid(), true); RAISE EXCEPTION 'ASSERT: wallet unknown';
EXCEPTION WHEN no_data_found THEN RAISE NOTICE 'PASS: wallet of unknown workspace refused'; END $$;
SELECT pg_temp.ok(pg_temp.audits('wallet_updated') = 1, 'refused wallet leaves no audit');

-- Alerta resolvido à mão
SELECT public.aura_console_alert_resolve('00000000-0000-0000-0000-00000000000c', 'operador@kynovia.test', '00000000-0000-0000-0000-0000000000a2');
SELECT pg_temp.ok((SELECT status = 'resolved' FROM public.alerts WHERE id = '00000000-0000-0000-0000-0000000000a2') AND pg_temp.audits('alert_resolved') = 1, 'alert resolved with audit');
DO $$ BEGIN PERFORM public.aura_console_alert_resolve(NULL, NULL, '00000000-0000-0000-0000-0000000000a2'); RAISE EXCEPTION 'ASSERT: resolve twice';
EXCEPTION WHEN no_data_found THEN RAISE NOTICE 'PASS: already resolved alert refused'; END $$;
SELECT pg_temp.ok(pg_temp.audits('alert_resolved') = 1, 'second resolve leaves no audit');

-- Parâmetros
SELECT public.aura_console_settings_save('00000000-0000-0000-0000-00000000000a', 'dono@kynovia.test',
  '{"credits_per_usd": 1200, "wallet_low_percent": 15, "copilot_model": {"provider": "anthropic", "model": "claude-haiku-5-5"}, "hacker": 1}');
SELECT pg_temp.ok((SELECT value = '1200' FROM public.platform_settings WHERE key = 'credits_per_usd')
  AND NOT EXISTS (SELECT 1 FROM public.platform_settings WHERE key = 'hacker') AND pg_temp.audits('settings_saved') = 1, 'settings saved, unknown key ignored');
DO $$ BEGIN PERFORM public.aura_console_settings_save(NULL, NULL, '{"wallet_low_percent": 10, "credits_per_usd": 0}'); RAISE EXCEPTION 'ASSERT: bad rate';
EXCEPTION WHEN invalid_parameter_value THEN RAISE NOTICE 'PASS: invalid rate refused'; END $$;
SELECT pg_temp.ok((SELECT value = '15' FROM public.platform_settings WHERE key = 'wallet_low_percent') AND pg_temp.audits('settings_saved') = 1, 'refused settings change nothing');
DO $$ BEGIN PERFORM public.aura_console_settings_save(NULL, NULL, '{"auto_model": {"provider": "x", "model": "y"}}'); RAISE EXCEPTION 'ASSERT: bad model';
EXCEPTION WHEN invalid_parameter_value THEN RAISE NOTICE 'PASS: unknown model refused'; END $$;

-- Equipe
SELECT public.aura_console_user_upsert('00000000-0000-0000-0000-00000000000a', 'dono@kynovia.test', '00000000-0000-0000-0000-00000000000d', 'Nova@Kynovia.test', 'viewer');
SELECT pg_temp.ok((SELECT email = 'nova@kynovia.test' AND role = 'viewer' FROM public.console_users WHERE user_id = '00000000-0000-0000-0000-00000000000d')
  AND pg_temp.audits('user_invited') = 1, 'user invited with audit');
DO $$ BEGIN PERFORM public.aura_console_user_upsert(NULL, NULL, gen_random_uuid(), 'x@y.z', 'admin'); RAISE EXCEPTION 'ASSERT: bad role';
EXCEPTION WHEN invalid_parameter_value THEN RAISE NOTICE 'PASS: invalid role refused'; END $$;
DO $$ BEGIN PERFORM public.aura_console_user_remove('00000000-0000-0000-0000-00000000000a', NULL, '00000000-0000-0000-0000-00000000000a'); RAISE EXCEPTION 'ASSERT: self';
EXCEPTION WHEN invalid_parameter_value THEN RAISE NOTICE 'PASS: cannot remove self'; END $$;
SELECT public.aura_console_user_remove('00000000-0000-0000-0000-00000000000a', 'dono@kynovia.test', '00000000-0000-0000-0000-00000000000b');
SELECT pg_temp.ok(NOT EXISTS (SELECT 1 FROM public.console_users WHERE user_id = '00000000-0000-0000-0000-00000000000b') AND pg_temp.audits('user_removed') = 1, 'owner removed while another owner exists');
DO $$ BEGIN PERFORM public.aura_console_user_remove('00000000-0000-0000-0000-00000000000c', NULL, '00000000-0000-0000-0000-00000000000a'); RAISE EXCEPTION 'ASSERT: last owner';
EXCEPTION WHEN invalid_parameter_value THEN RAISE NOTICE 'PASS: last owner cannot be removed'; END $$;
DO $$ BEGIN PERFORM public.aura_console_user_upsert(NULL, NULL, '00000000-0000-0000-0000-00000000000a', 'dono@kynovia.test', 'operator'); RAISE EXCEPTION 'ASSERT: demote last owner';
EXCEPTION WHEN invalid_parameter_value THEN RAISE NOTICE 'PASS: last owner cannot be demoted'; END $$;
SELECT pg_temp.ok(pg_temp.audits('user_removed') = 1 AND pg_temp.audits('user_invited') = 1, 'refused team changes leave no audit');

-- Número desconectado
SELECT public.aura_console_channel_mark_disconnected('00000000-0000-0000-0000-00000000000a', 'dono@kynovia.test', '00000000-0000-0000-0000-0000000000d1', 'removed');
SELECT pg_temp.ok((SELECT status = 'disconnected' AND provider_account_id IS NULL FROM public.channels)
  AND (SELECT status = 'resolved' FROM public.alerts WHERE id = '00000000-0000-0000-0000-0000000000a1')
  AND (SELECT detail ->> 'phone_number' = '5511950210668' FROM public.audit_log WHERE action = 'channel_disconnected'), 'channel disconnected, alerts closed, audited');
DO $$ BEGIN PERFORM public.aura_console_channel_mark_disconnected(NULL, NULL, gen_random_uuid(), 'none'); RAISE EXCEPTION 'ASSERT: unknown channel';
EXCEPTION WHEN no_data_found THEN RAISE NOTICE 'PASS: unknown channel refused'; END $$;

-- Avaliação
SELECT public.aura_console_eval_rate('00000000-0000-0000-0000-00000000000c', 'operador@kynovia.test', '00000000-0000-0000-0000-0000000000e2', 1);
SELECT pg_temp.ok((SELECT rating = 1 AND rated_by = 'operador@kynovia.test' FROM public.ai_eval_results) AND pg_temp.audits('eval_rated') = 1, 'eval rated with audit');
DO $$ BEGIN PERFORM public.aura_console_eval_rate(NULL, NULL, '00000000-0000-0000-0000-0000000000e2', 5); RAISE EXCEPTION 'ASSERT: bad rating';
EXCEPTION WHEN invalid_parameter_value THEN RAISE NOTICE 'PASS: invalid rating refused'; END $$;

-- Histórico com nomes
SELECT pg_temp.ok((SELECT target_label = '5511950210668 · Clínica Bella' FROM public.aura_console_audit_list(50) WHERE action = 'channel_disconnected'), 'audit shows phone and clinic');
SELECT pg_temp.ok((SELECT target_label = 'Clínica Bella' FROM public.aura_console_audit_list(50) WHERE action = 'wallet_updated'), 'audit shows clinic name');
SELECT pg_temp.ok((SELECT target_label = 'dona2@kynovia.test' FROM public.aura_console_audit_list(50) WHERE action = 'user_removed'), 'removed user shown by e-mail');
SELECT pg_temp.ok((SELECT target_label = 'Parâmetros' FROM public.aura_console_audit_list(50) WHERE action = 'settings_saved'), 'settings label');
SELECT pg_temp.ok((SELECT count(*) = 2 FROM public.aura_console_audit_list(2)), 'audit limit respected');
RESET ROLE;

-- Ninguém de fora chama as funções novas
SET LOCAL ROLE anon;
DO $$ BEGIN PERFORM public.aura_console_alert_resolve(NULL, NULL, gen_random_uuid()); RAISE EXCEPTION 'ASSERT: anon write';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'PASS: anon cannot write'; END $$;
DO $$ BEGIN PERFORM * FROM public.aura_console_audit_list(10); RAISE EXCEPTION 'ASSERT: anon audit';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'PASS: anon cannot read audit'; END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
DO $$ BEGIN PERFORM public.aura_console_user_remove(NULL, NULL, gen_random_uuid()); RAISE EXCEPTION 'ASSERT: authenticated write';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'PASS: logged-in user cannot call directly'; END $$;
DO $$ BEGIN PERFORM public.aura_console_overview(); RAISE EXCEPTION 'ASSERT: authenticated overview';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'PASS: logged-in user cannot read overview'; END $$;
DO $$ BEGIN PERFORM private.console_audit(NULL, NULL, 'x', 'x', 'x'); RAISE EXCEPTION 'ASSERT: private audit';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'PASS: nobody writes history directly'; END $$;
RESET ROLE;
ROLLBACK;

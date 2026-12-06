-- Aura IA · Console: cada alteração feita pelo Console grava a mudança E o histórico na mesma transação.
-- Se uma parte falhar, nada fica gravado. Também: histórico com o nome do alvo (não o id) e o total de
-- alertas de "atenção" para o selo do menu.
-- Todas as funções: search_path vazio, nomes com esquema, só service_role executa (a função console-api).

-- ---------- Histórico (uso interno) ----------
CREATE FUNCTION private.console_audit(p_actor uuid, p_actor_email text, p_action text, p_target_type text, p_target_id text,
  p_detail jsonb DEFAULT '{}'::jsonb)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  INSERT INTO public.audit_log (actor, actor_email, action, target_type, target_id, detail)
  VALUES (p_actor, p_actor_email, p_action, p_target_type, p_target_id, coalesce(p_detail, '{}'::jsonb))
$$;

-- ---------- Carteira: parar a IA quando o crédito acabar ----------
CREATE FUNCTION public.aura_console_wallet_update(p_actor uuid, p_actor_email text, p_workspace_id uuid, p_hard_stop boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.workspaces WHERE id = p_workspace_id) THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO public.credit_wallets (workspace_id, hard_stop) VALUES (p_workspace_id, p_hard_stop)
  ON CONFLICT (workspace_id) DO UPDATE SET hard_stop = excluded.hard_stop, updated_at = now();
  PERFORM private.console_audit(p_actor, p_actor_email, 'wallet_updated', 'workspace', p_workspace_id::text,
    jsonb_build_object('hard_stop', p_hard_stop));
END;
$$;

-- ---------- Alerta resolvido à mão ----------
CREATE FUNCTION public.aura_console_alert_resolve(p_actor uuid, p_actor_email text, p_alert_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_title text;
BEGIN
  UPDATE public.alerts SET status = 'resolved', resolved_at = now()
  WHERE id = p_alert_id AND status = 'open'
  RETURNING title INTO v_title;
  IF v_title IS NULL THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  PERFORM private.console_audit(p_actor, p_actor_email, 'alert_resolved', 'alert', p_alert_id::text, jsonb_build_object('title', v_title));
END;
$$;

-- ---------- Parâmetros da plataforma ----------
CREATE FUNCTION public.aura_console_settings_save(p_actor uuid, p_actor_email text, p_settings jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_key text;
  v_value jsonb;
  v_saved jsonb := '{}'::jsonb;
BEGIN
  FOR v_key, v_value IN SELECT key, value FROM jsonb_each(coalesce(p_settings, '{}'::jsonb)) LOOP
    IF v_key = 'credits_per_usd' THEN
      IF jsonb_typeof(v_value) <> 'number' OR (v_value #>> '{}')::numeric NOT BETWEEN 1 AND 1000000
        OR (v_value #>> '{}')::numeric <> trunc((v_value #>> '{}')::numeric) THEN
        RAISE EXCEPTION 'invalid_setting:credits_per_usd' USING ERRCODE = '22023';
      END IF;
    ELSIF v_key = 'wallet_low_percent' THEN
      IF jsonb_typeof(v_value) <> 'number' OR (v_value #>> '{}')::numeric NOT BETWEEN 1 AND 100 THEN
        RAISE EXCEPTION 'invalid_setting:wallet_low_percent' USING ERRCODE = '22023';
      END IF;
    ELSIF v_key = 'alert_emails' THEN
      IF jsonb_typeof(v_value) <> 'array' THEN RAISE EXCEPTION 'invalid_setting:alert_emails' USING ERRCODE = '22023'; END IF;
    ELSIF v_key IN ('copilot_model', 'auto_model') THEN
      IF NOT EXISTS (SELECT 1 FROM public.model_prices WHERE provider = v_value ->> 'provider' AND model = v_value ->> 'model') THEN
        RAISE EXCEPTION 'invalid_model' USING ERRCODE = '22023';
      END IF;
    ELSE
      CONTINUE; -- chave fora da lista: ignora
    END IF;
    INSERT INTO public.platform_settings (key, value, updated_at, updated_by) VALUES (v_key, v_value, now(), p_actor)
    ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = now(), updated_by = p_actor;
    v_saved := v_saved || jsonb_build_object(v_key, v_value);
  END LOOP;
  PERFORM private.console_audit(p_actor, p_actor_email, 'settings_saved', 'settings', '*', v_saved);
END;
$$;

-- ---------- Equipe do Console ----------
-- Convite: a conta é criada pelo Auth (na função console-api); aqui fica o papel e o histórico.
CREATE FUNCTION public.aura_console_user_upsert(p_actor uuid, p_actor_email text, p_user_id uuid, p_email text, p_role text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_old text;
BEGIN
  IF p_role NOT IN ('owner', 'operator', 'viewer') THEN RAISE EXCEPTION 'invalid_role' USING ERRCODE = '22023'; END IF;
  SELECT role INTO v_old FROM public.console_users WHERE user_id = p_user_id FOR UPDATE;
  IF v_old = 'owner' AND p_role <> 'owner'
    AND (SELECT count(*) FROM public.console_users WHERE role = 'owner') <= 1 THEN
    RAISE EXCEPTION 'last_owner' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.console_users (user_id, email, role) VALUES (p_user_id, lower(p_email), p_role)
  ON CONFLICT (user_id) DO UPDATE SET email = excluded.email, role = excluded.role;
  PERFORM private.console_audit(p_actor, p_actor_email, 'user_invited', 'console_user', p_user_id::text,
    jsonb_build_object('email', lower(p_email), 'role', p_role, 'previous_role', v_old));
END;
$$;

CREATE FUNCTION public.aura_console_user_remove(p_actor uuid, p_actor_email text, p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_row public.console_users;
BEGIN
  IF p_user_id = p_actor THEN RAISE EXCEPTION 'self' USING ERRCODE = '22023'; END IF;
  SELECT * INTO v_row FROM public.console_users WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  IF v_row.role = 'owner' AND (SELECT count(*) FROM public.console_users WHERE role = 'owner') <= 1 THEN
    RAISE EXCEPTION 'last_owner' USING ERRCODE = '22023';
  END IF;
  DELETE FROM public.console_users WHERE user_id = p_user_id;
  PERFORM private.console_audit(p_actor, p_actor_email, 'user_removed', 'console_user', p_user_id::text,
    jsonb_build_object('email', v_row.email, 'role', v_row.role));
END;
$$;

-- ---------- Número desconectado pelo Console ----------
-- A conta já foi solta na Zernio (pela função console-api); aqui marca o número, fecha os alertas e grava o histórico.
CREATE FUNCTION public.aura_console_channel_mark_disconnected(p_actor uuid, p_actor_email text, p_channel_id uuid, p_provider_result text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_ch public.channels;
BEGIN
  SELECT * INTO v_ch FROM public.channels WHERE id = p_channel_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  UPDATE public.channels SET status = 'disconnected', health = 'disconnected', health_detail = 'Desconectado pelo Console',
    provider_account_id = NULL, health_checked_at = now(), updated_at = now()
  WHERE id = p_channel_id;
  -- Desconexão de propósito não é problema: fecha os alertas do número.
  UPDATE public.alerts SET status = 'resolved', resolved_at = now()
  WHERE kind IN ('channel_disconnected', 'channel_unhealthy') AND target_type = 'channel'
    AND target_id = p_channel_id::text AND status = 'open';
  PERFORM private.console_audit(p_actor, p_actor_email, 'channel_disconnected', 'channel', p_channel_id::text,
    jsonb_build_object('workspace_id', v_ch.workspace_id, 'phone_number', v_ch.phone_number,
      'previous_status', v_ch.status, 'provider', p_provider_result));
END;
$$;

-- ---------- Avaliação de IA: 👍/👎 ----------
CREATE FUNCTION public.aura_console_eval_rate(p_actor uuid, p_actor_email text, p_result_id uuid, p_rating integer)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_rating IS NOT NULL AND p_rating NOT IN (1, -1) THEN RAISE EXCEPTION 'invalid_rating' USING ERRCODE = '22023'; END IF;
  UPDATE public.ai_eval_results SET rating = p_rating, rated_by = CASE WHEN p_rating IS NULL THEN NULL ELSE p_actor_email END
  WHERE id = p_result_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  PERFORM private.console_audit(p_actor, p_actor_email, 'eval_rated', 'eval_result', p_result_id::text,
    jsonb_build_object('rating', p_rating));
END;
$$;

-- ---------- Histórico com o nome do alvo ----------
CREATE FUNCTION public.aura_console_audit_list(p_limit integer DEFAULT 200)
RETURNS TABLE (id bigint, actor_email text, action text, target_type text, target_id text, target_label text, detail jsonb, created_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT a.id,
    coalesce(a.actor_email, cu.email),
    a.action, a.target_type, a.target_id,
    coalesce(CASE a.target_type
      WHEN 'workspace' THEN (SELECT w.name FROM public.workspaces w WHERE w.id::text = a.target_id)
      WHEN 'channel' THEN (SELECT concat_ws(' · ', coalesce(c.phone_number, a.detail ->> 'phone_number'), w.name)
        FROM public.channels c JOIN public.workspaces w ON w.id = c.workspace_id WHERE c.id::text = a.target_id)
      WHEN 'app' THEN (SELECT p.name FROM public.apps p WHERE p.id::text = a.target_id OR p.slug = a.target_id LIMIT 1)
      WHEN 'package' THEN (SELECT k.name FROM public.credit_packages k WHERE k.id::text = a.target_id)
      WHEN 'console_user' THEN (SELECT u.email FROM public.console_users u WHERE u.user_id::text = a.target_id)
      WHEN 'alert' THEN (SELECT l.title FROM public.alerts l WHERE l.id::text = a.target_id)
      WHEN 'ai_provider' THEN CASE a.target_id WHEN 'anthropic' THEN 'Claude (Anthropic)' WHEN 'openai' THEN 'OpenAI' END
      WHEN 'eval' THEN (SELECT r.title FROM public.ai_eval_runs r WHERE r.id::text = a.target_id)
      WHEN 'eval_result' THEN (SELECT concat_ws(' · ', x.scenario_title, x.model) FROM public.ai_eval_results x WHERE x.id::text = a.target_id)
      WHEN 'settings' THEN 'Parâmetros'
    END,
    a.detail ->> 'phone_number', a.detail ->> 'email', a.detail ->> 'title', a.detail ->> 'name',
    CASE WHEN a.target_id = '*' THEN NULL ELSE a.target_id END),
    a.detail, a.created_at
  FROM public.audit_log a
  LEFT JOIN public.console_users cu ON cu.user_id = a.actor
  ORDER BY a.created_at DESC, a.id DESC
  LIMIT least(greatest(coalesce(p_limit, 200), 1), 500)
$$;

-- ---------- Visão geral: alertas de atenção para o selo do menu ----------
-- Mesma função da tela inicial (a migração antiga não muda; aqui ela é recriada com um campo a mais).
CREATE OR REPLACE FUNCTION public.aura_console_overview()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'apps', (SELECT count(*) FROM public.apps WHERE is_active),
    'workspaces', (SELECT count(*) FROM public.workspaces WHERE status = 'active'),
    'channels_connected', (SELECT count(*) FROM public.channels WHERE status = 'connected'),
    'channels_problem', (SELECT count(*) FROM public.channels WHERE status = 'disconnected' OR health IN ('error', 'disconnected', 'warning')),
    'messages_today', (SELECT count(*) FROM public.messages WHERE sent_at >= date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'),
    'messages_in_today', (SELECT count(*) FROM public.messages WHERE direction = 'incoming' AND sent_at >= date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'),
    'ai_cost_month_usd', (SELECT coalesce(sum(cost_usd), 0) FROM public.ai_usage WHERE created_at >= date_trunc('month', now())),
    'ai_credits_month', (SELECT coalesce(sum(credits), 0) FROM public.ai_usage WHERE created_at >= date_trunc('month', now())),
    'ai_calls_month', (SELECT count(*) FROM public.ai_usage WHERE created_at >= date_trunc('month', now()) AND feature NOT IN ('ping')),
    'alerts_open', (SELECT count(*) FROM public.alerts WHERE status = 'open'),
    'alerts_critical', (SELECT count(*) FROM public.alerts WHERE status = 'open' AND severity = 'critical'),
    'alerts_attention', (SELECT count(*) FROM public.alerts WHERE status = 'open' AND severity = 'warning'),
    'events_pending', (SELECT count(*) FROM public.app_events WHERE status = 'pending'),
    'events_failed', (SELECT count(*) FROM public.app_events WHERE status = 'failed'),
    'wallets_empty', (SELECT count(*) FROM public.credit_wallets WHERE balance <= 0)
  )
$$;

-- ---------- Permissões: só o servidor ----------
REVOKE EXECUTE ON FUNCTION private.console_audit(uuid, text, text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION
  public.aura_console_wallet_update(uuid, text, uuid, boolean),
  public.aura_console_alert_resolve(uuid, text, uuid),
  public.aura_console_settings_save(uuid, text, jsonb),
  public.aura_console_user_upsert(uuid, text, uuid, text, text),
  public.aura_console_user_remove(uuid, text, uuid),
  public.aura_console_channel_mark_disconnected(uuid, text, uuid, text),
  public.aura_console_eval_rate(uuid, text, uuid, integer),
  public.aura_console_audit_list(integer),
  public.aura_console_overview()
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION
  public.aura_console_wallet_update(uuid, text, uuid, boolean),
  public.aura_console_alert_resolve(uuid, text, uuid),
  public.aura_console_settings_save(uuid, text, jsonb),
  public.aura_console_user_upsert(uuid, text, uuid, text, text),
  public.aura_console_user_remove(uuid, text, uuid),
  public.aura_console_channel_mark_disconnected(uuid, text, uuid, text),
  public.aura_console_eval_rate(uuid, text, uuid, integer),
  public.aura_console_audit_list(integer),
  public.aura_console_overview()
TO service_role;

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, KeyRound, Loader2, PlugZap } from 'lucide-react';
import { PageHeader } from '@/components/ui/page-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { BrandButton } from '@/components/ui/brand-button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import { StatusPill } from '@/components/StatusPill';
import { Field, RoleNotice } from '@/components/Field';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { QueryState } from '@/components/QueryState';
import { useAuth } from '@/contexts/AuthContext';
import { consoleApi } from '@/lib/api';
import { ago, dateTime, num, PROVIDER_LABEL, usd } from '@/lib/format';
import { numberError, parseNumber } from '@/lib/validate';
import { cn } from '@/lib/utils';

type Provider = {
  provider: string; enabled: boolean; status: string; key_hint: string | null; last_check_at: string | null; last_ok_at: string | null; last_error: string | null;
  balance_usd: number | null; balance_set_at: string | null; low_balance_usd: number; recharge_url: string;
};
type Price = { provider: string; model: string; label: string; input_per_mtok: number; cached_input_per_mtok: number; output_per_mtok: number; active: boolean };
type TestResult = { test: { ok: boolean; error?: string; latencyMs: number } };

/** Chaves da OpenAI e do Claude: cadastro seguro, teste, saldo estimado e recarga. */
export default function ProvidersPage() {
  const query = useQuery({ queryKey: ['providers'], queryFn: () => consoleApi<{ providers: Provider[]; prices: Price[] }>('providers') });
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => consoleApi<{ settings: Record<string, unknown> }>('settings') });
  // Provedores em uso pelo copiloto ou pelo automático: desligar um deles tem efeito na hora.
  const inUse = new Set(['copilot_model', 'auto_model'].map((k) => (settings.data?.settings[k] as { provider?: string } | undefined)?.provider).filter(Boolean) as string[]);
  return (
    <div>
      <PageHeader title="Provedores de IA" description="As chaves ficam guardadas criptografadas e são testadas a cada 15 minutos. Os provedores não informam o saldo por API: registre o valor ao recarregar e a Aura desconta o que consome." />
      <QueryState query={query} errorClassName="rounded-card border bg-card shadow-card"
        skeleton={<div className="grid gap-4 lg:grid-cols-2" aria-busy="true" aria-label="Carregando"><Skeleton className="h-[420px] rounded-card" /><Skeleton className="h-[420px] rounded-card" /></div>}>
        {(data) => (
          <>
            <div className="grid gap-4 lg:grid-cols-2">{data.providers.map((p) => <ProviderCard key={p.provider} p={p} inUse={inUse.has(p.provider)} />)}</div>
            <Card className="mt-4 shadow-card">
              <CardHeader className="pb-2"><CardTitle className="text-base">Preços por milhão de tokens (US$)</CardTitle><p className="text-xs text-muted-foreground">Usados para calcular o custo de cada uso e os créditos cobrados.</p></CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="py-1">Modelo</th><th className="py-1">Provedor</th><th className="py-1 text-right">Entrada</th><th className="py-1 text-right">Entrada em cache</th><th className="py-1 text-right">Saída</th></tr></thead>
                  <tbody className="divide-y tabular-nums">{data.prices.map((m) => (
                    <tr key={m.model}><td className="py-1.5 font-medium">{m.label}<span className="ml-1 text-xs text-muted-foreground">{m.model}</span></td><td className="py-1.5">{PROVIDER_LABEL[m.provider]}</td><td className="py-1.5 text-right">{num(m.input_per_mtok, 2)}</td><td className="py-1.5 text-right">{num(m.cached_input_per_mtok, 2)}</td><td className="py-1.5 text-right">{num(m.output_per_mtok, 2)}</td></tr>
                  ))}</tbody>
                </table>
              </CardContent>
            </Card>
          </>
        )}
      </QueryState>
    </div>
  );
}

function ProviderCard({ p, inUse }: { p: Provider; inUse: boolean }) {
  const { can } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [key, setKey] = useState('');
  const [balance, setBalance] = useState('');
  const [low, setLow] = useState(String(p.low_balance_usd ?? 10).replace('.', ','));
  const [tried, setTried] = useState<{ balance?: boolean; low?: boolean; key?: boolean }>({});
  const refresh = () => { qc.invalidateQueries({ queryKey: ['providers'] }); qc.invalidateQueries({ queryKey: ['overview'] }); };
  const fail = (e: unknown) => toast({ title: 'Não foi possível', description: (e as Error).message, variant: 'destructive' });
  const testMsg = (r: TestResult) =>
    toast({ title: r.test.ok ? 'Chave funcionando' : 'Chave com problema', description: r.test.ok ? `Resposta em ${r.test.latencyMs} ms` : r.test.error, variant: r.test.ok ? undefined : 'destructive' });

  const saveKey = useMutation({ mutationFn: () => consoleApi<TestResult>('provider_set_key', { provider: p.provider, key: key.trim() }), onSuccess: (r) => { setKey(''); setTried({}); testMsg(r); refresh(); }, onError: fail });
  const test = useMutation({ mutationFn: () => consoleApi<TestResult>('provider_test', { provider: p.provider }), onSuccess: (r) => { testMsg(r); refresh(); }, onError: fail });
  const update = useMutation({
    mutationFn: (patch: Record<string, unknown>) => consoleApi('provider_update', { provider: p.provider, ...patch }),
    onSuccess: (_r, patch) => { toast({ title: 'Salvo' }); if ('balanceUsd' in patch) setBalance(''); setTried({}); refresh(); },
    onError: fail,
  });

  const tone = !p.key_hint ? 'off' : p.status === 'ok' ? 'ok' : p.status === 'error' ? 'bad' : 'warn';
  const owner = can(['owner']);
  const lowNow = p.balance_usd !== null && Number(p.balance_usd) < Number(p.low_balance_usd);
  const errors = {
    balance: numberError(balance, { required: true, min: 0 }),
    low: numberError(low, { required: true, min: 0 }),
    key: key.trim().length < 20 ? 'A chave tem pelo menos 20 caracteres.' : null,
  };
  const pendingField = update.isPending ? Object.keys(update.variables || {})[0] : null;
  const enabledValue = update.isPending && pendingField === 'enabled' ? !!update.variables?.enabled : p.enabled;

  const [confirmOff, setConfirmOff] = useState(false);
  const toggle = (v: boolean) => {
    if (!v && inUse) { setConfirmOff(true); return; }
    update.mutate({ enabled: v });
  };

  return (
    <Card className="shadow-card">
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0 pb-2">
        <div><CardTitle className="text-base">{PROVIDER_LABEL[p.provider]}</CardTitle><p className="text-xs text-muted-foreground">{p.key_hint ? `Chave ${p.key_hint}` : 'Nenhuma chave cadastrada'} · testada {ago(p.last_check_at)}</p></div>
        <StatusPill tone={tone}>{!p.key_hint ? 'Sem chave' : p.status === 'ok' ? 'Funcionando' : p.status === 'error' ? 'Com erro' : 'Não testada'}</StatusPill>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {p.last_error && <p className="rounded-lg bg-[hsl(var(--danger-bg))] p-2 text-xs text-[hsl(var(--danger-text))]">{p.last_error}</p>}
        {!owner && <RoleNotice>Só um Dono pode trocar a chave, o saldo e ligar ou desligar o provedor.</RoleNotice>}

        <div className="rounded-lg border p-3">
          <div className="flex items-center justify-between gap-3">
            <div><p className="font-medium" id={`use-${p.provider}`}>Usar este provedor</p><p className="text-xs text-muted-foreground">Ligado: entra no teste automático e pode ser usado pela IA.</p></div>
            <div className="flex items-center gap-2">
              {pendingField === 'enabled' && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" aria-hidden="true" />}
              <Switch aria-labelledby={`use-${p.provider}`} checked={enabledValue} disabled={!owner || !p.key_hint || update.isPending} onCheckedChange={toggle} />
            </div>
          </div>
          {p.enabled && inUse && (
            <p className="mt-2 rounded-lg bg-[hsl(var(--warning-bg))] px-2 py-1.5 text-xs text-[hsl(var(--warning))]">
              Em uso pelo copiloto ou pelo atendimento automático (Configurações → Parâmetros). Desligado, o atendimento automático para de responder até você trocar o modelo.
            </p>
          )}
        </div>

        <div className="rounded-lg border p-3">
          <p className="label-stripe">Saldo estimado</p>
          <p className={cn('font-heading text-2xl font-bold tabular-nums', lowNow && 'text-[hsl(var(--danger-text))]')}>{p.balance_usd === null ? '—' : usd(p.balance_usd)}</p>
          <p className="text-xs text-muted-foreground">{p.balance_set_at ? `Registrado em ${dateTime(p.balance_set_at)}, menos o consumo desde então.` : 'Registre o saldo atual para acompanhar.'} Alerta abaixo de {usd(p.low_balance_usd)}.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <a href={p.recharge_url} target="_blank" rel="noreferrer"
              className="inline-flex h-9 items-center justify-center gap-2 rounded-btn bg-primary px-3.5 text-xs font-semibold text-primary-foreground shadow-stripe-sm transition-all hover:bg-primary-dark focus-visible:outline-none focus-visible:shadow-focus-ring">
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /> Recarregar no site
            </a>
          </div>
          {owner && (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <form noValidate onSubmit={(e) => { e.preventDefault(); setTried((t) => ({ ...t, balance: true })); if (!errors.balance && !update.isPending) update.mutate({ balanceUsd: parseNumber(balance) }); }}>
                <Field label="Saldo atual no site (US$)" labelClassName="text-xs" error={tried.balance ? errors.balance : null}>
                  {(f) => (
                    <div className="flex gap-1"><Input {...f} inputMode="decimal" value={balance} onChange={(e) => setBalance(e.target.value)} placeholder="ex.: 50" />
                      <BrandButton type="submit" size="sm" variant="outline" className="h-[42px]" disabled={update.isPending}>{pendingField === 'balanceUsd' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Salvar'}</BrandButton></div>
                  )}
                </Field>
              </form>
              <form noValidate onSubmit={(e) => { e.preventDefault(); setTried((t) => ({ ...t, low: true })); if (!errors.low && !update.isPending) update.mutate({ lowBalanceUsd: parseNumber(low) }); }}>
                <Field label="Avisar abaixo de (US$)" labelClassName="text-xs" error={tried.low ? errors.low : null}>
                  {(f) => (
                    <div className="flex gap-1"><Input {...f} inputMode="decimal" value={low} onChange={(e) => setLow(e.target.value)} />
                      <BrandButton type="submit" size="sm" variant="outline" className="h-[42px]" disabled={update.isPending}>{pendingField === 'lowBalanceUsd' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Salvar'}</BrandButton></div>
                  )}
                </Field>
              </form>
            </div>
          )}
        </div>

        {owner && (
          <form noValidate onSubmit={(e) => { e.preventDefault(); setTried((t) => ({ ...t, key: true })); if (!errors.key && !saveKey.isPending) saveKey.mutate(); }}>
            <Field label={p.key_hint ? 'Trocar a chave' : 'Cadastrar a chave'} error={tried.key ? errors.key : null} hint="A chave é guardada criptografada e nunca mais aparece inteira.">
              {(f) => (
                <div className="flex gap-2">
                  <Input {...f} type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder={p.provider === 'anthropic' ? 'sk-ant-…' : 'sk-…'} />
                  <BrandButton type="submit" className="shrink-0 whitespace-nowrap" disabled={saveKey.isPending}>{saveKey.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />} Salvar e testar</BrandButton>
                </div>
              )}
            </Field>
          </form>
        )}
        {p.key_hint && can(['owner', 'operator']) && (
          <BrandButton size="sm" variant="outline" disabled={test.isPending} onClick={() => test.mutate()}>{test.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PlugZap className="h-3.5 w-3.5" />} Testar agora</BrandButton>
        )}
        <ConfirmDialog open={confirmOff} onOpenChange={setConfirmOff} tone="danger" pending={update.isPending}
          title={`Desligar ${PROVIDER_LABEL[p.provider]}?`}
          description={<p>Ele está em uso pelo copiloto ou pelo atendimento automático. Desligado, o atendimento automático das empresas para de responder até você escolher outro modelo em Configurações → Parâmetros.</p>}
          confirmLabel="Desligar" onConfirm={() => update.mutate({ enabled: false }, { onSettled: () => setConfirmOff(false) })} />
      </CardContent>
    </Card>
  );
}

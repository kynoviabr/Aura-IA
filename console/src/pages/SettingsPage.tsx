import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { History, Loader2, Trash2, UserPlus, Users } from 'lucide-react';
import { PageHeader } from '@/components/ui/page-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { BrandButton } from '@/components/ui/brand-button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useToast } from '@/hooks/use-toast';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Field, RoleNotice } from '@/components/Field';
import { LinesSkeleton, QueryState } from '@/components/QueryState';
import { useAuth } from '@/contexts/AuthContext';
import { consoleApi } from '@/lib/api';
import { dateTime, ROLE_LABEL } from '@/lib/format';
import { ACTION_LABEL, auditTarget, type AuditEntry } from '@/lib/audit';
import { emailError, numberError, parseNumber } from '@/lib/validate';

type SettingsData = { settings: Record<string, unknown>; users: { user_id: string; email: string; role: string; created_at: string }[] };

const AI_MODELS = [
  { value: 'anthropic|claude-haiku-5-5', label: 'Claude Haiku 5.5 (rápido e barato)' },
  { value: 'anthropic|claude-sonnet-5-5', label: 'Claude Sonnet 5.5 (mais caprichado)' },
  { value: 'openai|gpt-6-luna', label: 'GPT-6 Luna (rápido e barato)' },
  { value: 'openai|gpt-6.1-terra', label: 'GPT-6.1 Terra (mais caprichado)' },
];
const ROLE_OPTIONS = [['owner', 'Dono (tudo)'], ['operator', 'Operador'], ['viewer', 'Só leitura']] as const;

export default function SettingsPage() {
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => consoleApi<SettingsData>('settings') });
  const [tab, setTab] = useState('params');
  const [dirty, setDirty] = useState(false);
  const [leaveTo, setLeaveTo] = useState<string | null>(null);
  const [formKey, setFormKey] = useState(0);
  const changeTab = (v: string) => {
    if (dirty && tab === 'params' && v !== 'params') { setLeaveTo(v); return; }
    setTab(v);
  };
  return (
    <div>
      <PageHeader title="Configurações" description="Parâmetros da plataforma, equipe com acesso ao Console e histórico de alterações." />
      <Tabs value={tab} onValueChange={changeTab}>
        <TabsList><TabsTrigger value="params">Parâmetros</TabsTrigger><TabsTrigger value="team">Equipe</TabsTrigger><TabsTrigger value="audit">Histórico</TabsTrigger></TabsList>
        <TabsContent value="params">
          <Card className="shadow-card">
            <QueryState query={settings} skeleton={<LinesSkeleton rows={5} />}>
              {(d) => <Params key={formKey} settings={d.settings} onDirty={setDirty} />}
            </QueryState>
          </Card>
        </TabsContent>
        <TabsContent value="team"><Team query={settings} /></TabsContent>
        <TabsContent value="audit"><Audit /></TabsContent>
      </Tabs>
      <ConfirmDialog open={!!leaveTo} onOpenChange={(v) => { if (!v) setLeaveTo(null); }}
        title="Descartar as alterações?" description={<p>Você mudou os parâmetros e não salvou. Se sair agora, as mudanças se perdem.</p>}
        confirmLabel="Descartar e sair" onConfirm={() => { setFormKey((k) => k + 1); setDirty(false); setTab(leaveTo!); setLeaveTo(null); }} />
    </div>
  );
}

function modelOf(v: unknown, fallback: string) {
  const m = v as { provider?: string; model?: string } | undefined;
  return m?.provider && m.model ? `${m.provider}|${m.model}` : fallback;
}

function Params({ settings, onDirty }: { settings: Record<string, unknown>; onDirty: (v: boolean) => void }) {
  const { can } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const owner = can(['owner']);
  const initial = useMemo(() => ({
    rate: String(settings.credits_per_usd ?? 1000),
    lowPct: String(settings.wallet_low_percent ?? 20),
    copilot: modelOf(settings.copilot_model, 'anthropic|claude-haiku-5-5'),
    auto: modelOf(settings.auto_model, 'anthropic|claude-sonnet-5-5'),
  }), [settings]);
  const [form, setForm] = useState(initial);
  const [tried, setTried] = useState(false);
  useEffect(() => { setForm(initial); }, [initial]);
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);
  useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const errors = {
    rate: numberError(form.rate, { required: true, integer: true, min: 1, max: 1_000_000 }),
    lowPct: numberError(form.lowPct, { required: true, min: 1, max: 100 }),
  };
  const show = (k: keyof typeof errors) => (tried ? errors[k] : null);
  const save = useMutation({
    mutationFn: () => consoleApi('settings_save', { settings: {
      credits_per_usd: parseNumber(form.rate), wallet_low_percent: parseNumber(form.lowPct),
      copilot_model: { provider: form.copilot.split('|')[0], model: form.copilot.split('|')[1] },
      auto_model: { provider: form.auto.split('|')[0], model: form.auto.split('|')[1] },
    } }),
    onSuccess: () => { toast({ title: 'Parâmetros salvos' }); setTried(false); qc.invalidateQueries({ queryKey: ['settings'] }); qc.invalidateQueries({ queryKey: ['audit'] }); },
    onError: (e) => toast({ title: 'Não foi possível', description: (e as Error).message, variant: 'destructive' }),
  });
  const submit = () => { setTried(true); if (!Object.values(errors).some(Boolean) && !save.isPending) save.mutate(); };
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <CardContent className="space-y-4 p-5">
      {!owner && <RoleNotice>Só um Dono pode alterar estes parâmetros.</RoleNotice>}
      <form noValidate className="grid gap-4 md:grid-cols-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <Field label="Créditos por US$ 1 de custo de IA" required={owner} error={show('rate')} hint="1.000 = 1 crédito cobre US$ 0,001 de custo real. A margem fica no preço do pacote.">
          <Input disabled={!owner} inputMode="numeric" value={form.rate} onChange={(e) => set('rate')(e.target.value)} />
        </Field>
        <Field label="Alerta de crédito baixo (% do último pacote)" required={owner} error={show('lowPct')} hint="De 1 a 100.">
          <Input disabled={!owner} inputMode="numeric" value={form.lowPct} onChange={(e) => set('lowPct')(e.target.value)} />
        </Field>
        <Field label='Modelo do copiloto ("Sugerir resposta")' hint="O provedor precisa estar ligado em Provedores de IA.">
          {(f) => (
            <Select disabled={!owner} value={form.copilot} onValueChange={set('copilot')}>
              <SelectTrigger {...f}><SelectValue /></SelectTrigger>
              <SelectContent>{AI_MODELS.map((m) => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}</SelectContent>
            </Select>
          )}
        </Field>
        <Field label="Modelo do atendimento automático" hint='Responde sozinho e marca horários. Recomendado: um modelo "mais caprichado".'>
          {(f) => (
            <Select disabled={!owner} value={form.auto} onValueChange={set('auto')}>
              <SelectTrigger {...f}><SelectValue /></SelectTrigger>
              <SelectContent>{AI_MODELS.map((m) => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}</SelectContent>
            </Select>
          )}
        </Field>
        {owner && (
          <div className="flex flex-wrap items-center gap-3 md:col-span-2">
            <BrandButton type="submit" disabled={save.isPending || !dirty}>{save.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Salvar parâmetros</BrandButton>
            {dirty && !save.isPending && <span className="text-xs text-[hsl(var(--warning))]">Você tem alterações não salvas.</span>}
            {dirty && <button type="button" className="text-xs text-muted-foreground hover:underline" onClick={() => { setForm(initial); setTried(false); }}>Desfazer</button>}
          </div>
        )}
      </form>
    </CardContent>
  );
}

function Team({ query }: { query: UseQueryResult<SettingsData> }) {
  const { can, me } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const owner = can(['owner']);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('operator');
  const [tried, setTried] = useState(false);
  const [removing, setRemoving] = useState<{ user_id: string; email: string } | null>(null);
  const fail = (e: unknown) => toast({ title: 'Não foi possível', description: (e as Error).message, variant: 'destructive' });
  const invite = useMutation({
    mutationFn: () => consoleApi('user_invite', { email: email.trim(), role, redirectTo: `${window.location.origin}/nova-senha` }),
    onSuccess: () => { toast({ title: 'Convite enviado', description: 'A pessoa recebe um e-mail para criar a senha.' }); setEmail(''); setTried(false); qc.invalidateQueries({ queryKey: ['settings'] }); },
    onError: fail,
  });
  const remove = useMutation({
    mutationFn: (userId: string) => consoleApi('user_remove', { userId }),
    onSuccess: () => { setRemoving(null); toast({ title: 'Acesso removido' }); qc.invalidateQueries({ queryKey: ['settings'] }); },
    onError: fail,
  });
  const emailErr = emailError(email);
  const submit = () => { setTried(true); if (!emailErr && !invite.isPending) invite.mutate(); };

  return (
    <Card className="shadow-card">
      <CardHeader className="pb-2"><CardTitle className="text-base">Quem acessa o Console</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <QueryState query={query} skeleton={<LinesSkeleton rows={3} className="p-0" />}
          isEmpty={(d) => d.users.length === 0} empty={{ icon: Users, title: 'Ninguém na equipe ainda' }}>
          {(d) => (
            <ul className="divide-y rounded-lg border">
              {d.users.map((u) => (
                <li key={u.user_id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                  <div className="min-w-0"><p className="truncate font-medium">{u.email}{u.user_id === me?.id && <span className="ml-1 text-xs font-normal text-muted-foreground">(você)</span>}</p><p className="text-xs text-muted-foreground">{ROLE_LABEL[u.role] || u.role} · desde {dateTime(u.created_at)}</p></div>
                  {owner && u.user_id !== me?.id && (
                    <button className="rounded-btn p-2 text-muted-foreground hover:bg-muted hover:text-destructive" aria-label={`Remover ${u.email}`} onClick={() => setRemoving(u)}><Trash2 className="h-4 w-4" /></button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </QueryState>
        {owner ? (
          <form noValidate className="flex flex-wrap items-start gap-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
            <Field className="min-w-[220px] flex-1" label="E-mail" required error={tried ? emailErr : null}>
              <Input type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="pessoa@kynovia.com.br" />
            </Field>
            <Field label="Papel" required>
              {(f) => (
                <Select value={role} onValueChange={setRole}><SelectTrigger {...f} className="w-[160px]"><SelectValue /></SelectTrigger>
                  <SelectContent>{ROLE_OPTIONS.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select>
              )}
            </Field>
            <BrandButton type="submit" className="mt-[22px]" disabled={invite.isPending}>{invite.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />} Convidar</BrandButton>
          </form>
        ) : <RoleNotice>Só um Dono pode convidar ou remover pessoas.</RoleNotice>}
        <p className="text-xs text-muted-foreground">Dono: tudo, inclusive chaves e pacotes. Operador: créditos, verificações e alertas. Só leitura: vê tudo e não altera nada.</p>
      </CardContent>
      <ConfirmDialog open={!!removing} onOpenChange={(v) => { if (!v) setRemoving(null); }} tone="danger" pending={remove.isPending}
        title={`Remover o acesso de ${removing?.email ?? ''}?`}
        description={<p>A pessoa sai do Console na hora. Dá para convidar de novo depois.</p>}
        confirmLabel="Remover" onConfirm={() => removing && remove.mutate(removing.user_id)} />
    </Card>
  );
}

function Audit() {
  const query = useQuery({ queryKey: ['audit'], queryFn: () => consoleApi<{ entries: AuditEntry[] }>('audit') });
  return (
    <Card className="shadow-card"><CardContent className="p-0">
      <QueryState query={query} skeleton={<LinesSkeleton rows={6} />}
        isEmpty={(d) => d.entries.length === 0} empty={{ icon: History, title: 'Nenhuma alteração registrada ainda' }}>
        {(d) => (
          <ul className="divide-y">
            {d.entries.map((e) => {
              const target = auditTarget(e);
              return (
                <li key={e.id} className="px-5 py-2.5 text-sm">
                  <p><b>{e.actor_email || 'Sistema'}</b> · {ACTION_LABEL[e.action] || e.action}{target && <span className="text-muted-foreground"> · {target}</span>}</p>
                  <p className="text-xs text-muted-foreground tabular-nums">{dateTime(e.created_at)}</p>
                </li>
              );
            })}
          </ul>
        )}
      </QueryState>
    </CardContent></Card>
  );
}

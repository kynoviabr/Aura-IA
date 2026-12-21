import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Bot, Coins, Eye, FileText, Loader2, RefreshCw, Stethoscope, Unplug } from 'lucide-react';
import { PageHeader } from '@/components/ui/page-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { BrandButton } from '@/components/ui/brand-button';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { StatusPill } from '@/components/StatusPill';
import { UsageChart, type UsageDay } from '@/components/UsageChart';
import { AlertList, type Alert } from '@/components/AlertList';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState, ErrorState, LinesSkeleton, QueryState } from '@/components/QueryState';
import { Field, RoleNotice } from '@/components/Field';
import { useAuth } from '@/contexts/AuthContext';
import { consoleApi } from '@/lib/api';
import { ago, brl, channelState, dateTime, FEATURE_LABEL, num, phone, usd } from '@/lib/format';
import { lastDigits, numberError, parseNumber, textError } from '@/lib/validate';
import { cn } from '@/lib/utils';

type Detail = {
  workspace: { id: string; name: string; external_id: string; status: string; timezone: string; created_at: string; ai_mode?: string; app: { name: string; slug: string } };
  channel: null | { id: string; status: string; health: string; health_detail: string | null; health_checked_at: string | null; phone_number: string | null;
    display_name: string | null; connected_at: string | null; last_inbound_at: string | null; last_outbound_at: string | null; last_error: string | null; last_error_at: string | null };
  wallet: null | { balance: number; hard_stop: boolean; last_grant: number | null };
  ledger: { id: number; kind: string; amount: number; balance_after: number; note: string | null; created_at: string }[];
  usage: UsageDay[];
  alerts: Alert[];
  breakdown: Record<string, { calls: number; cost_usd: number; credits: number; input: number; output: number }>;
  suggestions?: { total: number; sent: number; sent_edited: number; errors: number };
  turns?: Turn[];
};
/** Resposta automática sem o texto ao paciente (o texto vem à parte, em "Ver mensagens"). */
type Turn = {
  id: string; outcome: 'sent' | 'fallback' | 'skipped' | 'error'; handoff: boolean; has_text: boolean; has_error: boolean;
  tools: { name: string }[]; booking_id: string | null; latency_ms: number | null; model: string; created_at: string;
};
type TurnText = { id: string; sent_text: string | null; error: string | null };
const TURN_LABEL: Record<Turn['outcome'], { label: string; tone: 'ok' | 'warn' | 'bad' }> = {
  sent: { label: 'Respondeu', tone: 'ok' }, fallback: { label: 'Passou para a equipe', tone: 'warn' },
  skipped: { label: 'Não respondeu', tone: 'warn' }, error: { label: 'Erro', tone: 'bad' },
};
const TOOL_LABEL: Record<string, string> = {
  verificar_horarios: 'consultou agenda', agendar: 'agendou', meus_agendamentos: 'viu agendamentos',
  cancelar_agendamento: 'cancelou', passar_para_equipe: 'chamou a equipe',
};
const AI_MODE: Record<string, string> = { off: 'Desligada', copilot: 'Sugerir resposta', auto: 'Automático' };
type Pkg = { id: string; name: string; credits: number; price_brl: number; active: boolean };
type Template = { name: string; language: string; category: string; status: string; body: string };

const KIND_LABEL: Record<string, string> = { purchase: 'Compra de pacote', bonus: 'Bônus', adjustment: 'Ajuste', usage: 'Uso' };
const TEMPLATE_STATUS: Record<string, { label: string; tone: 'ok' | 'warn' | 'bad' | 'off' }> = {
  APPROVED: { label: 'Aprovado', tone: 'ok' }, PENDING: { label: 'Em revisão', tone: 'warn' }, REJECTED: { label: 'Recusado', tone: 'bad' },
};

export default function WorkspaceDetailPage() {
  const { id = '' } = useParams();
  const query = useQuery({ queryKey: ['workspace', id], queryFn: () => consoleApi<Detail>('workspace', { id }) });
  return (
    <div>
      <Link to="/empresas" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" /> Empresas</Link>
      <QueryState query={query} skeleton={<DetailSkeleton />} backTo={{ to: '/empresas', label: 'Voltar para Empresas' }} errorClassName="rounded-card border bg-card shadow-card">
        {(data) => <WorkspaceDetail id={id} data={data} />}
      </QueryState>
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div aria-busy="true" aria-label="Carregando">
      <Skeleton className="mb-8 h-10 w-72" />
      <div className="grid gap-4 lg:grid-cols-2"><Skeleton className="h-[260px] rounded-card" /><Skeleton className="h-[260px] rounded-card" /></div>
      <Skeleton className="mt-4 h-[280px] rounded-card" />
    </div>
  );
}

function WorkspaceDetail({ id, data }: { id: string; data: Detail }) {
  const { can } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [grantOpen, setGrantOpen] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const ch = data.channel;
  const writer = can(['owner', 'operator']);
  const templates = useQuery({
    queryKey: ['templates', ch?.id], enabled: !!ch?.id && ch.status === 'connected',
    queryFn: () => consoleApi<{ templates: Template[] }>('channel_templates', { id: ch!.id }),
  });
  const refresh = () => { qc.invalidateQueries({ queryKey: ['workspace', id] }); qc.invalidateQueries({ queryKey: ['workspaces'] }); };
  const fail = (e: unknown) => toast({ title: 'Não foi possível', description: (e as Error).message, variant: 'destructive' });

  const check = useMutation({
    mutationFn: () => consoleApi<{ health: string; detail: string | null }>('channel_check', { id: ch!.id }),
    onSuccess: (r) => { toast({ title: r.health === 'healthy' ? 'Número funcionando' : 'Número com problema', description: r.detail || undefined }); refresh(); },
    onError: fail,
  });
  const disconnect = useMutation({
    mutationFn: () => consoleApi<{ ok: boolean }>('channel_disconnect', { id: ch!.id }),
    onSuccess: () => { setConfirmDisconnect(false); toast({ title: 'Número desconectado', description: 'Agora ele pode ser conectado em outra empresa.' }); refresh(); },
    onError: fail,
  });
  const createTemplates = useMutation({
    mutationFn: () => consoleApi<{ result: { created: string[]; existing: string[]; failed: { name: string; error: string }[] } }>('channel_templates_create', { id: ch!.id }),
    onSuccess: (r) => {
      toast({ title: `${r.result.created.length} modelo(s) enviados para aprovação`, description: r.result.failed.length ? `Falharam: ${r.result.failed.map((f) => `${f.name} (${f.error})`).join(', ')}` : undefined });
      templates.refetch();
    },
    onError: fail,
  });
  const hardStop = useMutation({
    mutationFn: (v: boolean) => consoleApi('wallet_update', { workspaceId: id, hardStop: v }),
    onSuccess: refresh, onError: fail,
  });

  const st = channelState(ch?.status, ch?.health);
  const balance = data.wallet ? Number(data.wallet.balance) : null;
  const monthCost = data.usage.reduce((s, d) => s + Number(d.cost_usd), 0);
  const monthCredits = data.usage.reduce((s, d) => s + Number(d.credits), 0);
  const digits = lastDigits(ch?.phone_number);
  const hardStopValue = hardStop.isPending ? !!hardStop.variables : (data.wallet?.hard_stop ?? true);

  return (
    <div>
      <PageHeader title={data.workspace.name} description={`${data.workspace.app.name} · código no produto: ${data.workspace.external_id}`}>
        <StatusPill tone={st.tone}>{st.label}</StatusPill>
      </PageHeader>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="shadow-card">
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0 pb-2">
            <CardTitle className="text-base">WhatsApp</CardTitle>
            <div className="flex flex-wrap gap-2">
              {ch && !['not_started', 'disconnected'].includes(ch.status) && writer && (
                <BrandButton size="sm" variant="outline" onClick={() => check.mutate()} disabled={check.isPending}>
                  {check.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Stethoscope className="h-3.5 w-3.5" />} Verificar agora
                </BrandButton>
              )}
              {ch && ch.status !== 'not_started' && ch.status !== 'disconnected' && can(['owner']) && (
                <BrandButton size="sm" variant="ghost" className="text-destructive hover:bg-destructive/10" onClick={() => setConfirmDisconnect(true)} disabled={disconnect.isPending}>
                  <Unplug className="h-3.5 w-3.5" /> Desconectar número
                </BrandButton>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {!ch ? <EmptyState className="py-6" icon={Unplug} title="Sem número conectado" text="A clínica conecta o WhatsApp pelo produto. Quando conectar, a situação aparece aqui." /> : (
              <>
                <Row label="Número" value={ch.phone_number ? phone(ch.phone_number) : '—'} />
                <Row label="Nome no WhatsApp" value={ch.display_name || '—'} />
                <Row label="Conectado em" value={dateTime(ch.connected_at)} />
                <Row label="Última mensagem recebida" value={ago(ch.last_inbound_at)} />
                <Row label="Última mensagem enviada" value={ago(ch.last_outbound_at)} />
                <Row label="Última verificação" value={ago(ch.health_checked_at)} />
                {ch.health_detail && <p className="rounded-lg bg-[hsl(var(--warning-bg))] p-2 text-xs text-[hsl(var(--warning))]">{ch.health_detail}</p>}
                {ch.last_error && <p className="rounded-lg bg-[hsl(var(--danger-bg))] p-2 text-xs text-[hsl(var(--danger-text))]">Último erro de envio ({ago(ch.last_error_at)}): {ch.last_error}</p>}
              </>
            )}
          </CardContent>
        </Card>

        <Card className="shadow-card">
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0 pb-2">
            <CardTitle className="text-base">Créditos de IA</CardTitle>
            {writer && <BrandButton size="sm" onClick={() => setGrantOpen(true)}><Coins className="h-3.5 w-3.5" /> Adicionar créditos</BrandButton>}
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div>
              <p className="label-stripe">Saldo</p>
              <p className={cn('font-heading text-3xl font-bold tabular-nums', balance !== null && balance <= 0 && 'text-[hsl(var(--danger-text))]')}>{balance === null ? '—' : num(balance, 1)}</p>
              <p className="text-xs text-muted-foreground">Últimos 30 dias: <span className="tabular-nums">{num(monthCredits, 1)}</span> créditos · custo real <span className="tabular-nums">{usd(monthCost)}</span></p>
            </div>
            <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
              <div>
                <p className="font-medium" id="hard-stop-label">Parar a IA quando o crédito acabar</p>
                <p className="text-xs text-muted-foreground">Desligado: a empresa continua usando e o saldo fica negativo (ex.: contrato mensal).</p>
              </div>
              <div className="flex items-center gap-2">
                {hardStop.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" aria-hidden="true" />}
                <Switch aria-labelledby="hard-stop-label" checked={hardStopValue} disabled={!writer || hardStop.isPending} onCheckedChange={(v) => hardStop.mutate(v)} />
              </div>
            </div>
            {!writer && <RoleNotice>Só Dono e Operador podem mudar os créditos desta empresa.</RoleNotice>}
            {data.ledger.length > 0 && (
              <ul className="divide-y rounded-lg border">
                {data.ledger.slice(0, 8).map((l) => (
                  <li key={l.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                    <span>{KIND_LABEL[l.kind] || l.kind}{l.note && <span className="text-muted-foreground"> · {l.note}</span>}</span>
                    <span className="whitespace-nowrap tabular-nums"><b className={Number(l.amount) < 0 ? 'text-[hsl(var(--danger-text))]' : 'text-[hsl(var(--success))]'}>{Number(l.amount) > 0 ? '+' : ''}{num(l.amount, 1)}</b> <span className="text-muted-foreground">· {dateTime(l.created_at)}</span></span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="mt-4 shadow-card">
        <CardHeader className="pb-2"><CardTitle className="text-base">Uso de IA · últimos 30 dias</CardTitle></CardHeader>
        <CardContent>
          <UsageChart data={data.usage} />
          {!!data.suggestions?.total && (
            <p className="mt-3 text-sm text-muted-foreground tabular-nums">
              Copiloto: <b className="text-foreground">{num(data.suggestions.total)}</b> sugestões ·{' '}
              <b className="text-foreground">{num(data.suggestions.sent)}</b> enviadas sem mudar ·{' '}
              <b className="text-foreground">{num(data.suggestions.sent_edited)}</b> enviadas com ajuste ·{' '}
              {num(Math.round(((data.suggestions.sent + data.suggestions.sent_edited) / data.suggestions.total) * 100))}% aproveitadas
              {data.suggestions.errors > 0 && <> · {num(data.suggestions.errors)} com erro</>}
            </p>
          )}
          {Object.keys(data.breakdown).length > 0 && (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="py-1">Uso · modelo</th><th className="py-1 text-right">Usos</th><th className="py-1 text-right">Tokens (entrada/saída)</th><th className="py-1 text-right">Custo</th><th className="py-1 text-right">Créditos</th></tr></thead>
                <tbody className="divide-y tabular-nums">
                  {Object.entries(data.breakdown).map(([k, v]) => {
                    const [feature, model] = k.split(' · ');
                    return <tr key={k}><td className="py-1.5">{FEATURE_LABEL[feature] || feature} · {model}</td><td className="py-1.5 text-right">{num(v.calls)}</td><td className="py-1.5 text-right">{num(v.input)} / {num(v.output)}</td><td className="py-1.5 text-right">{usd(v.cost_usd)}</td><td className="py-1.5 text-right">{num(v.credits, 1)}</td></tr>;
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Turns workspaceId={id} turns={data.turns || []} aiMode={data.workspace.ai_mode} />

      {ch?.status === 'connected' && (
        <Card className="mt-4 shadow-card">
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0 pb-2">
            <CardTitle className="text-base">Modelos de mensagem (Meta)</CardTitle>
            {writer && (
              <BrandButton size="sm" variant="outline" onClick={() => createTemplates.mutate()} disabled={createTemplates.isPending}>
                {createTemplates.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} Criar modelos padrão que faltam
              </BrandButton>
            )}
          </CardHeader>
          <CardContent className="p-0">
            <QueryState query={templates} skeleton={<LinesSkeleton rows={3} />}
              isEmpty={(d) => d.templates.length === 0}
              empty={{ icon: FileText, title: 'Nenhum modelo neste número', text: writer ? 'Use "Criar modelos padrão que faltam" para enviar os modelos da Aura para aprovação.' : 'Peça a um Dono ou Operador para criar os modelos padrão.' }}>
              {(d) => (
                <ul className="divide-y">
                  {d.templates.map((t) => {
                    const s = TEMPLATE_STATUS[t.status] || { label: t.status || '—', tone: 'off' as const };
                    return (
                      <li key={`${t.name}-${t.language}`} className="flex items-start justify-between gap-3 px-5 py-3">
                        <div className="min-w-0"><p className="text-sm font-medium">{t.name} <span className="text-xs text-muted-foreground">· {t.language} · {t.category}</span></p><p className="truncate text-xs text-muted-foreground">{t.body}</p></div>
                        <StatusPill tone={s.tone}>{s.label}</StatusPill>
                      </li>
                    );
                  })}
                </ul>
              )}
            </QueryState>
          </CardContent>
        </Card>
      )}

      <Card className="mt-4 shadow-card">
        <CardHeader className="pb-0"><CardTitle className="text-base">Alertas desta empresa</CardTitle></CardHeader>
        <CardContent className="p-0 pt-2"><AlertList alerts={data.alerts} empty="Nenhum alerta para esta empresa." /></CardContent>
      </Card>

      <GrantDialog open={grantOpen} onOpenChange={setGrantOpen} workspaceId={id} onDone={refresh} />
      {ch && (
        <ConfirmDialog
          open={confirmDisconnect} onOpenChange={setConfirmDisconnect} tone="danger" pending={disconnect.isPending}
          title={`Desconectar o WhatsApp de ${data.workspace.name}?`}
          description={<>
            <p>O número <b className="text-foreground">{ch.phone_number ? phone(ch.phone_number) : 'desta empresa'}</b> para de receber e enviar mensagens na hora.</p>
            <p className="mt-2">Para voltar, a clínica precisa conectar de novo pelo produto.</p>
          </>}
          typeToConfirm={digits || data.workspace.name}
          typeLabel={digits ? <>Para confirmar, digite os 4 últimos dígitos do número (<b>{digits}</b>)</> : undefined}
          confirmLabel="Desconectar" onConfirm={() => disconnect.mutate()} />
      )}
    </div>
  );
}

/** Respostas automáticas. O texto ao paciente só aparece em "Ver mensagens" (Dono e Operador), e fica no histórico. */
function Turns({ workspaceId, turns, aiMode }: { workspaceId: string; turns: Turn[]; aiMode?: string }) {
  const { can } = useAuth();
  const [show, setShow] = useState(false);
  const texts = useQuery({
    // Cada abertura fica no Histórico: busca uma vez por clique, sem repetir ao voltar para a aba.
    queryKey: ['turns-text', workspaceId], enabled: show, staleTime: Infinity, gcTime: 0, refetchOnWindowFocus: false, refetchOnReconnect: false, retry: false,
    queryFn: () => consoleApi<{ turns: TurnText[] }>('turns_view', { id: workspaceId }),
  });
  const byId = new Map((texts.data?.turns || []).map((t) => [t.id, t]));
  const writer = can(['owner', 'operator']);
  const anyText = turns.some((t) => t.has_text || t.has_error);

  return (
    <Card className="mt-4 shadow-card">
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-2 space-y-0 pb-2">
        <div>
          <CardTitle className="text-base">Atendimento automático</CardTitle>
          <p className="mt-1 text-sm text-muted-foreground">
            Modo da IA: <b className="text-foreground">{AI_MODE[String(aiMode)] || '—'}</b> (a empresa escolhe no produto).
          </p>
        </div>
        {writer && anyText && (show
          ? <BrandButton size="sm" variant="outline" onClick={() => setShow(false)}>Esconder mensagens</BrandButton>
          : <BrandButton size="sm" variant="outline" onClick={() => setShow(true)}><Eye className="h-3.5 w-3.5" /> Ver mensagens</BrandButton>)}
      </CardHeader>
      <CardContent className="space-y-3">
        {show && <p className="text-xs text-muted-foreground">As mensagens são de pacientes reais. Quem abre fica registrado no Histórico.</p>}
        {show && texts.isError && <ErrorState className="py-4" error={texts.error} onRetry={() => texts.refetch()} />}
        {!turns.length ? <EmptyState className="py-6" icon={Bot} title="Nenhuma resposta automática ainda" text="Quando a IA responder um paciente desta empresa, o resultado aparece aqui." /> : (
          <ul className="divide-y rounded-lg border">
            {turns.map((t) => {
              const text = byId.get(t.id);
              return (
                <li key={t.id} className="space-y-1 px-4 py-2.5 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill tone={TURN_LABEL[t.outcome].tone}>{TURN_LABEL[t.outcome].label}</StatusPill>
                    {t.handoff && <StatusPill tone="warn">Equipe chamada</StatusPill>}
                    {t.booking_id && <StatusPill tone="ok">Agenda alterada</StatusPill>}
                    <span className="text-xs text-muted-foreground tabular-nums">{dateTime(t.created_at)} · {t.model}{t.latency_ms ? ` · ${(t.latency_ms / 1000).toFixed(1).replace('.', ',')} s` : ''}</span>
                  </div>
                  {t.tools.length > 0 && <p className="text-xs text-muted-foreground">Ações: {t.tools.map((x) => TOOL_LABEL[x.name] || x.name).join(', ')}</p>}
                  {show && texts.isLoading && (t.has_text || t.has_error) && <Skeleton className="h-4 w-2/3" />}
                  {text?.sent_text && <p className="whitespace-pre-wrap">{text.sent_text}</p>}
                  {text?.error && <p className="text-xs text-[hsl(var(--danger-text))]">{text.error}</p>}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return <div className="flex justify-between gap-3"><span className="text-muted-foreground">{label}</span><span className="text-right font-medium">{value}</span></div>;
}

function GrantDialog({ open, onOpenChange, workspaceId, onDone }: { open: boolean; onOpenChange: (v: boolean) => void; workspaceId: string; onDone: () => void }) {
  const { toast } = useToast();
  const [mode, setMode] = useState<'package' | 'manual'>('package');
  const [packageId, setPackageId] = useState('');
  const [amount, setAmount] = useState('');
  const [kind, setKind] = useState('bonus');
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const packages = useQuery({ queryKey: ['packages'], queryFn: () => consoleApi<{ packages: Pkg[] }>('packages'), enabled: open });
  const reset = () => { setNote(''); setAmount(''); setPackageId(''); setTried(false); };
  const grant = useMutation({
    mutationFn: () => consoleApi<{ balance: number }>('grant_credits', mode === 'package'
      ? { workspaceId, packageId, kind: 'purchase', note }
      : { workspaceId, amount: parseNumber(amount), kind, note }),
    onSuccess: (r) => { toast({ title: 'Créditos adicionados', description: `Novo saldo: ${num(r.balance, 1)}` }); onOpenChange(false); reset(); onDone(); },
    onError: (e) => toast({ title: 'Não foi possível', description: (e as Error).message, variant: 'destructive' }),
  });
  const active = (packages.data?.packages ?? []).filter((p) => p.active);
  const errors = {
    packageId: mode === 'package' && !packageId ? 'Escolha o pacote.' : null,
    amount: mode === 'manual' ? numberError(amount, { required: true, nonZero: true, min: kind === 'bonus' ? 0.001 : undefined }) : null,
    note: textError(note, { max: 300 }),
  };
  const show = (k: keyof typeof errors) => (tried ? errors[k] : null);
  const submit = () => {
    setTried(true);
    if (Object.values(errors).some(Boolean) || grant.isPending) return;
    grant.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!grant.isPending) { onOpenChange(v); if (!v) reset(); } }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Adicionar créditos</DialogTitle>
          <DialogDescription>Campos com <span className="text-[hsl(var(--danger-text))]">*</span> são obrigatórios.</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit(); }} noValidate>
          <div role="radiogroup" aria-label="Tipo de crédito" className="inline-flex rounded-pill bg-bg-subtle p-1 text-xs">
            {([['package', 'Pacote vendido'], ['manual', 'Bônus ou ajuste']] as const).map(([k, l]) => (
              <button key={k} type="button" role="radio" aria-checked={mode === k} onClick={() => { setMode(k); setTried(false); }}
                className={cn('rounded-pill px-3 py-1 font-medium transition-colors', mode === k ? 'bg-card text-foreground shadow-stripe-sm' : 'text-muted-foreground hover:text-foreground')}>{l}</button>
            ))}
          </div>
          {mode === 'package' ? (
            packages.isError ? <ErrorState className="py-4" error={packages.error} onRetry={() => packages.refetch()} />
              : packages.isLoading ? <Skeleton className="h-[42px]" />
              : active.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum pacote à venda. Crie em <Link className="text-primary hover:underline" to="/creditos">Créditos e pacotes</Link>.</p> : (
                <Field label="Pacote" required error={show('packageId')}>
                  {(f) => (
                    <Select value={packageId} onValueChange={setPackageId}><SelectTrigger {...f}><SelectValue placeholder="Escolha o pacote" /></SelectTrigger>
                      <SelectContent>{active.map((p) => <SelectItem key={p.id} value={p.id}>{p.name} · {num(p.credits)} créditos · {brl(p.price_brl)}</SelectItem>)}</SelectContent></Select>
                  )}
                </Field>
              )
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Tipo" required>
                {(f) => (
                  <Select value={kind} onValueChange={setKind}><SelectTrigger {...f}><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="bonus">Bônus (cortesia)</SelectItem><SelectItem value="adjustment">Ajuste (+ ou −)</SelectItem></SelectContent></Select>
                )}
              </Field>
              <Field label="Créditos" required error={show('amount')} hint={kind === 'adjustment' ? 'Use − para tirar créditos (ex.: −200).' : undefined}>
                <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={kind === 'adjustment' ? 'ex.: −200' : 'ex.: 500'} />
              </Field>
            </div>
          )}
          <Field label="Observação" error={show('note')} hint="Até 300 caracteres.">
            <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="ex.: Pix recebido em 08/11, NF 123" />
          </Field>
          <BrandButton type="submit" className="w-full" disabled={grant.isPending || (mode === 'package' && active.length === 0)}>
            {grant.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Adicionar
          </BrandButton>
        </form>
      </DialogContent>
    </Dialog>
  );
}

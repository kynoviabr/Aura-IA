import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppWindow, Inbox, KeyRound, Loader2, Pencil, Plus, RotateCcw } from 'lucide-react';
import { PageHeader } from '@/components/ui/page-header';
import { Card, CardContent } from '@/components/ui/card';
import { BrandButton } from '@/components/ui/brand-button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import { StatusPill } from '@/components/StatusPill';
import { SecretReveal } from '@/components/SecretReveal';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Field } from '@/components/Field';
import { LinesSkeleton, QueryState } from '@/components/QueryState';
import { useAuth } from '@/contexts/AuthContext';
import { consoleApi } from '@/lib/api';
import { ago, appState, dateTime, num } from '@/lib/format';
import { httpsError, slugError, textError } from '@/lib/validate';

type App = {
  id: string; slug: string; name: string; api_key_prefix: string | null; webhook_url: string | null; api_base_url: string | null; is_active: boolean; created_at: string;
  last_delivery_ok_at: string | null; last_delivery_error_at: string | null; last_delivery_error: string | null; pending: number; failed: number; workspaces: number;
};

/** Produtos que usam a Aura IA: chave de acesso, endereço de avisos e se os avisos estão chegando. */
export default function AppsPage() {
  const { can } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<App | 'new' | null>(null);
  const [reveal, setReveal] = useState<{ title: string; items: { label: string; value: string }[] } | null>(null);
  const [eventsOf, setEventsOf] = useState<App | null>(null);
  const [rotating, setRotating] = useState<App | null>(null);
  const query = useQuery({ queryKey: ['apps'], queryFn: () => consoleApi<{ apps: App[] }>('apps'), refetchInterval: 60_000 });
  const refresh = () => qc.invalidateQueries({ queryKey: ['apps'] });
  const fail = (e: unknown) => toast({ title: 'Não foi possível', description: (e as Error).message, variant: 'destructive' });
  const owner = can(['owner']);

  const rotate = useMutation({
    mutationFn: (a: App) => consoleApi<{ apiKey: string }>('app_rotate_key', { id: a.id }),
    onSuccess: (r, a) => { setRotating(null); setReveal({ title: `Nova chave do ${a.name}`, items: [{ label: 'AURA_API_KEY', value: r.apiKey }] }); refresh(); },
    onError: fail,
  });
  const retry = useMutation({
    mutationFn: (a: App) => consoleApi<{ retried: number }>('app_retry', { id: a.id }),
    onSuccess: (r) => { toast({ title: `${r.retried} aviso(s) colocados para reenviar` }); refresh(); },
    onError: fail,
  });

  return (
    <div>
      <PageHeader title="Aplicações conectadas" description="Os produtos da Kynovia que usam a Aura IA. Cada um tem a própria chave e recebe os avisos (mensagem nova, contato novo).">
        {owner && <BrandButton onClick={() => setEditing('new')}><Plus className="h-4 w-4" /> Nova aplicação</BrandButton>}
      </PageHeader>
      <QueryState query={query}
        skeleton={<div className="grid gap-4 lg:grid-cols-2" aria-busy="true" aria-label="Carregando"><Skeleton className="h-[230px] rounded-card" /><Skeleton className="h-[230px] rounded-card" /></div>}
        errorClassName="rounded-card border bg-card shadow-card"
        isEmpty={(d) => d.apps.length === 0}
        empty={{
          icon: AppWindow, title: 'Nenhuma aplicação conectada', className: 'rounded-card border bg-card shadow-card',
          text: owner ? 'Crie a aplicação de um produto (Clinova, Agenda+, Belariz) para gerar a chave dele.' : 'Peça a um Dono para conectar o primeiro produto.',
          action: owner ? <BrandButton size="sm" onClick={() => setEditing('new')}><Plus className="h-3.5 w-3.5" /> Nova aplicação</BrandButton> : undefined,
        }}>
        {(data) => (
          <div className="grid gap-4 lg:grid-cols-2">
            {data.apps.map((a) => {
              const st = appState(a);
              const retryingThis = retry.isPending && retry.variables?.id === a.id;
              return (
                <Card key={a.id} className="shadow-card"><CardContent className="space-y-3 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-heading text-lg font-semibold">{a.name}</p>
                      <p className="text-xs text-muted-foreground">{a.slug} · {num(a.workspaces)} empresa(s) · criada em {dateTime(a.created_at)}</p>
                    </div>
                    <StatusPill tone={st.tone}>{st.label}</StatusPill>
                  </div>
                  <div className="space-y-1 text-sm">
                    <p><span className="text-muted-foreground">Chave:</span> <code>{a.api_key_prefix}…</code></p>
                    <p className="truncate"><span className="text-muted-foreground">Avisos para:</span> {a.webhook_url || '—'}</p>
                    <p className="truncate"><span className="text-muted-foreground">API do produto (dados para a IA):</span> {a.api_base_url || '—'}</p>
                    <p><span className="text-muted-foreground">Último aviso entregue:</span> {ago(a.last_delivery_ok_at)}</p>
                    {a.last_delivery_error && <p className="text-xs text-[hsl(var(--danger-text))]">Último erro ({ago(a.last_delivery_error_at)}): {a.last_delivery_error}</p>}
                    <p className="text-xs text-muted-foreground tabular-nums">{num(a.pending)} na fila · {num(a.failed)} com falha</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <BrandButton size="sm" variant="outline" onClick={() => setEventsOf(a)}>Ver avisos</BrandButton>
                    {a.failed > 0 && can(['owner', 'operator']) && (
                      <BrandButton size="sm" variant="outline" disabled={retryingThis} onClick={() => retry.mutate(a)}>
                        {retryingThis ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />} Reenviar com falha
                      </BrandButton>
                    )}
                    {owner && <BrandButton size="sm" variant="outline" onClick={() => setEditing(a)}><Pencil className="h-3.5 w-3.5" /> Editar</BrandButton>}
                    {owner && (
                      <BrandButton size="sm" variant="ghost" className="ml-auto text-destructive hover:bg-destructive/10" onClick={() => setRotating(a)}>
                        <KeyRound className="h-3.5 w-3.5" /> Nova chave
                      </BrandButton>
                    )}
                  </div>
                </CardContent></Card>
              );
            })}
          </div>
        )}
      </QueryState>

      {editing && <AppDialog app={editing === 'new' ? null : editing} onClose={() => setEditing(null)}
        onCreated={(s, name) => setReveal({ title: `Chaves do ${name}`, items: [{ label: 'AURA_API_KEY', value: s.api_key }, { label: 'AURA_WEBHOOK_SECRET', value: s.webhook_secret }] })}
        onSaved={refresh} />}
      {reveal && <SecretReveal open title={reveal.title} items={reveal.items} onClose={() => setReveal(null)} />}
      {eventsOf && <EventsDialog app={eventsOf} onClose={() => setEventsOf(null)} />}
      <ConfirmDialog
        open={!!rotating} onOpenChange={(v) => { if (!v) setRotating(null); }} tone="danger" pending={rotate.isPending}
        title={`Gerar nova chave para ${rotating?.name ?? ''}?`}
        description={<p>A chave atual para de funcionar na hora. O produto fica sem falar com a Aura até você trocar a chave nos segredos dele.</p>}
        confirmLabel="Gerar nova chave" onConfirm={() => rotating && rotate.mutate(rotating)} />
    </div>
  );
}

function AppDialog({ app, onClose, onCreated, onSaved }: { app: App | null; onClose: () => void; onCreated: (s: { api_key: string; webhook_secret: string }, name: string) => void; onSaved: () => void }) {
  const { toast } = useToast();
  const [name, setName] = useState(app?.name || '');
  const [slug, setSlug] = useState(app?.slug || '');
  const [url, setUrl] = useState(app?.webhook_url || '');
  const [apiUrl, setApiUrl] = useState(app?.api_base_url || '');
  const [active, setActive] = useState(app?.is_active ?? true);
  const [tried, setTried] = useState(false);
  const save = useMutation({
    mutationFn: async () => app
      ? consoleApi('app_update', { id: app.id, name: name.trim(), webhookUrl: url.trim(), apiBaseUrl: apiUrl.trim(), isActive: active })
      : consoleApi<{ secrets: { api_key: string; webhook_secret: string } }>('app_create', { name: name.trim(), slug, webhookUrl: url.trim() }),
    onSuccess: (r) => { onSaved(); onClose(); if (!app) onCreated((r as { secrets: { api_key: string; webhook_secret: string } }).secrets, name); else toast({ title: 'Salvo' }); },
    onError: (e) => toast({ title: 'Não foi possível', description: (e as Error).message, variant: 'destructive' }),
  });
  const errors = {
    name: textError(name, { required: true, min: 2, max: 80 }),
    slug: app ? null : slugError(slug),
    url: httpsError(url),
    apiUrl: app ? httpsError(apiUrl) : null,
  };
  const show = (k: keyof typeof errors) => (tried ? errors[k] : null);
  const submit = () => { setTried(true); if (!Object.values(errors).some(Boolean) && !save.isPending) save.mutate(); };

  return (
    <Dialog open onOpenChange={(v) => { if (!v && !save.isPending) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{app ? `Editar ${app.name}` : 'Nova aplicação'}</DialogTitle>
          <DialogDescription>Campos com <span className="text-[hsl(var(--danger-text))]">*</span> são obrigatórios.</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" noValidate onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <Field label="Nome" required error={show('name')}><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="ex.: Belariz" /></Field>
          {!app && (
            <Field label="Identificador" required error={show('slug')} hint="Letras minúsculas, números e hífen. Não muda depois.">
              <Input value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} placeholder="ex.: belariz" />
            </Field>
          )}
          <Field label="Endereço de avisos (webhook)" error={show('url')}><Input inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…/functions/v1/aura-webhook" /></Field>
          {app && (
            <Field label="API do produto (dados para a IA)" error={show('apiUrl')} hint="Onde a Aura busca catálogo e dados da empresa. Assinado com o mesmo segredo dos avisos.">
              <Input inputMode="url" value={apiUrl} onChange={(e) => setApiUrl(e.target.value)} placeholder="https://…/functions/v1/aura-api" />
            </Field>
          )}
          {app && (
            <div className="flex items-center justify-between rounded-lg border p-3">
              <span className="text-sm" id="app-active-label">Aplicação ativa</span>
              <Switch aria-labelledby="app-active-label" checked={active} onCheckedChange={setActive} />
            </div>
          )}
          <BrandButton type="submit" className="w-full" disabled={save.isPending}>{save.isPending && <Loader2 className="h-4 w-4 animate-spin" />} {app ? 'Salvar' : 'Criar e gerar chaves'}</BrandButton>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type Ev = { id: string; type: string; status: string; attempts: number; last_error: string | null; created_at: string; delivered_at: string | null };
const EV_TONE: Record<string, 'ok' | 'warn' | 'bad'> = { delivered: 'ok', pending: 'warn', failed: 'bad' };
const EV_LABEL: Record<string, string> = { delivered: 'Entregue', pending: 'Na fila', failed: 'Falhou' };
const EV_TYPE: Record<string, string> = {
  'message.received': 'Mensagem recebida', 'message.sent': 'Mensagem enviada', 'message.status': 'Situação da mensagem',
  'message.delivered': 'Mensagem entregue', 'message.read': 'Mensagem lida', 'message.failed': 'Mensagem não entregue',
  'contact.created': 'Contato novo', 'conversation.handoff_requested': 'Pedido para a equipe assumir',
  'account.connected': 'Número conectado', 'account.disconnected': 'Número desconectado', 'account.permissions_changed': 'Permissões do número mudaram',
  'webhook.test': 'Teste de aviso',
};

function EventsDialog({ app, onClose }: { app: App; onClose: () => void }) {
  const query = useQuery({ queryKey: ['app-events', app.id], queryFn: () => consoleApi<{ events: Ev[] }>('app_events', { id: app.id }) });
  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>Últimos avisos para {app.name}</DialogTitle></DialogHeader>
        <QueryState query={query} skeleton={<LinesSkeleton rows={5} className="p-0" />}
          isEmpty={(d) => d.events.length === 0}
          empty={{ icon: Inbox, title: 'Nenhum aviso ainda', text: 'Os avisos aparecem quando chega mensagem ou contato novo numa empresa deste produto.' }}>
          {(data) => (
            <ul className="max-h-[60vh] divide-y overflow-y-auto">
              {data.events.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <div className="min-w-0"><p className="font-medium">{EV_TYPE[e.type] || e.type}</p><p className="text-xs text-muted-foreground">{dateTime(e.created_at)} · {e.attempts} tentativa(s){e.last_error && ` · ${e.last_error}`}</p></div>
                  <StatusPill tone={EV_TONE[e.status] || 'off'}>{EV_LABEL[e.status] || e.status}</StatusPill>
                </li>
              ))}
            </ul>
          )}
        </QueryState>
      </DialogContent>
    </Dialog>
  );
}

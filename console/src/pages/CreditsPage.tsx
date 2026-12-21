import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Building2, Loader2, Package, Pencil, Plus } from 'lucide-react';
import { PageHeader } from '@/components/ui/page-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { BrandButton } from '@/components/ui/brand-button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import { StatusPill } from '@/components/StatusPill';
import { Field } from '@/components/Field';
import { LinesSkeleton, QueryState } from '@/components/QueryState';
import { useAuth } from '@/contexts/AuthContext';
import { consoleApi } from '@/lib/api';
import { brl, num, usd } from '@/lib/format';
import { numberError, parseNumber, textError } from '@/lib/validate';
import { cn } from '@/lib/utils';
import type { WorkspaceRow } from './WorkspacesPage';

type Pkg = { id: string; name: string; credits: number; price_brl: number; active: boolean };

/** Pacotes de créditos de IA que a Kynovia vende, e o saldo de cada empresa. */
export default function CreditsPage() {
  const { can } = useAuth();
  const [editing, setEditing] = useState<Pkg | 'new' | null>(null);
  const packages = useQuery({ queryKey: ['packages'], queryFn: () => consoleApi<{ packages: Pkg[] }>('packages') });
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => consoleApi<{ settings: Record<string, unknown> }>('settings') });
  const workspaces = useQuery({ queryKey: ['workspaces'], queryFn: () => consoleApi<{ workspaces: WorkspaceRow[] }>('workspaces') });
  const rate = Number(settings.data?.settings.credits_per_usd ?? 1000);
  const owner = can(['owner']);

  return (
    <div>
      <PageHeader title="Créditos e pacotes" description={`Cada uso de IA consome créditos conforme o custo real (hoje: ${num(rate)} créditos = ${usd(1)} de custo). Você vende pacotes de créditos às empresas.`}>
        {owner && <BrandButton onClick={() => setEditing('new')}><Plus className="h-4 w-4" /> Novo pacote</BrandButton>}
      </PageHeader>

      <QueryState query={packages} errorClassName="rounded-card border bg-card shadow-card"
        skeleton={<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-busy="true" aria-label="Carregando">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[150px] rounded-card" />)}</div>}
        isEmpty={(d) => d.packages.length === 0}
        empty={{
          icon: Package, title: 'Nenhum pacote à venda', className: 'rounded-card border bg-card shadow-card',
          text: owner ? 'Crie um pacote para poder vender créditos de IA às empresas.' : 'Peça a um Dono para criar o primeiro pacote.',
          action: owner ? <BrandButton size="sm" onClick={() => setEditing('new')}><Plus className="h-3.5 w-3.5" /> Novo pacote</BrandButton> : undefined,
        }}>
        {(data) => (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {data.packages.map((p) => (
              <Card key={p.id} className={cn('shadow-card', !p.active && 'opacity-60')}><CardContent className="space-y-2 p-5">
                <div className="flex items-start justify-between gap-2"><p className="font-heading font-semibold">{p.name}</p>{!p.active && <StatusPill tone="off">Inativo</StatusPill>}</div>
                <p className="font-heading text-2xl font-bold tabular-nums">{num(p.credits)} <span className="text-sm font-medium text-muted-foreground">créditos</span></p>
                <p className="text-sm tabular-nums">{brl(p.price_brl)}</p>
                <p className="text-xs text-muted-foreground">Custo de IA coberto: até <span className="tabular-nums">{usd(Number(p.credits) / rate)}</span></p>
                {owner && <button className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline" onClick={() => setEditing(p)}><Pencil className="h-3 w-3" /> Editar</button>}
              </CardContent></Card>
            ))}
          </div>
        )}
      </QueryState>

      <Card className="mt-6 shadow-card">
        <CardHeader className="pb-2"><CardTitle className="text-base">Saldo por empresa</CardTitle></CardHeader>
        <CardContent className="p-0">
          <QueryState query={workspaces} skeleton={<LinesSkeleton rows={5} />}
            isEmpty={(d) => d.workspaces.length === 0}
            empty={{ icon: Building2, title: 'Nenhuma empresa ainda', text: 'Elas aparecem aqui quando uma clínica ativa o WhatsApp no produto.' }}>
            {(d) => {
              const rows = [...d.workspaces].sort((a, b) => Number(a.credit_balance ?? 0) - Number(b.credit_balance ?? 0));
              return (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[520px] text-sm">
                    <thead className="border-b bg-bg-subtle text-left text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="px-4 py-2.5">Empresa</th><th className="px-4 py-2.5">Produto</th><th className="px-4 py-2.5 text-right">Consumo no mês</th><th className="px-4 py-2.5 text-right">Saldo</th></tr></thead>
                    <tbody className="divide-y">{rows.map((w) => {
                      const bal = w.credit_balance === null ? null : Number(w.credit_balance);
                      return (
                        <tr key={w.id}>
                          <td className="px-4 py-2.5"><Link className="font-medium hover:text-primary" to={`/empresas/${w.id}`}>{w.name}</Link></td>
                          <td className="px-4 py-2.5 text-muted-foreground">{w.app_name}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap">{num(w.ai_credits_month, 1)} <span className="text-xs text-muted-foreground">({usd(w.ai_cost_month_usd)})</span></td>
                          <td className={cn('px-4 py-2.5 text-right font-medium tabular-nums', bal !== null && bal <= 0 && 'text-[hsl(var(--danger-text))]')}>{bal === null ? <span className="font-normal text-muted-foreground">sem carteira</span> : num(bal, 1)}</td>
                        </tr>
                      );
                    })}</tbody>
                  </table>
                </div>
              );
            }}
          </QueryState>
        </CardContent>
      </Card>
      {editing && <PackageDialog pkg={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function PackageDialog({ pkg, onClose }: { pkg: Pkg | null; onClose: () => void }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [name, setName] = useState(pkg?.name || '');
  const [credits, setCredits] = useState(pkg ? String(pkg.credits) : '');
  const [price, setPrice] = useState(pkg ? String(pkg.price_brl).replace('.', ',') : '');
  const [active, setActive] = useState(pkg?.active ?? true);
  const [tried, setTried] = useState(false);
  const save = useMutation({
    mutationFn: () => consoleApi('package_save', { id: pkg?.id, name: name.trim(), credits: parseNumber(credits), priceBrl: parseNumber(price), active }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['packages'] }); toast({ title: 'Pacote salvo' }); onClose(); },
    onError: (e) => toast({ title: 'Não foi possível', description: (e as Error).message, variant: 'destructive' }),
  });
  const errors = {
    name: textError(name, { required: true, min: 2, max: 80 }),
    credits: numberError(credits, { required: true, integer: true, min: 1 }),
    price: numberError(price, { required: true, min: 0 }),
  };
  const show = (k: keyof typeof errors) => (tried ? errors[k] : null);
  const submit = () => { setTried(true); if (!Object.values(errors).some(Boolean) && !save.isPending) save.mutate(); };

  return (
    <Dialog open onOpenChange={(v) => { if (!v && !save.isPending) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{pkg ? 'Editar pacote' : 'Novo pacote'}</DialogTitle>
          <DialogDescription>Campos com <span className="text-[hsl(var(--danger-text))]">*</span> são obrigatórios.</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" noValidate onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <Field label="Nome" required error={show('name')}><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="ex.: Essencial IA" /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Créditos" required error={show('credits')}><Input inputMode="numeric" value={credits} onChange={(e) => setCredits(e.target.value)} placeholder="ex.: 5000" /></Field>
            <Field label="Preço de venda (R$)" required error={show('price')}><Input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="ex.: 49,90" /></Field>
          </div>
          <div className="flex items-center justify-between rounded-lg border p-3"><span className="text-sm" id="pkg-active-label">Disponível para venda</span><Switch aria-labelledby="pkg-active-label" checked={active} onCheckedChange={setActive} /></div>
          <BrandButton type="submit" className="w-full" disabled={save.isPending}>{save.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Salvar</BrandButton>
        </form>
      </DialogContent>
    </Dialog>
  );
}

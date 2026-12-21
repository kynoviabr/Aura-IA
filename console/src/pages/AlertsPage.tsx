import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { PageHeader } from '@/components/ui/page-header';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AlertList, type Alert } from '@/components/AlertList';
import { LinesSkeleton, QueryState } from '@/components/QueryState';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { consoleApi } from '@/lib/api';

type Status = 'open' | 'resolved' | 'all';
const TABS: [Status, string][] = [['open', 'Abertos'], ['resolved', 'Resolvidos'], ['all', 'Todos']];

/** Alertas: abrem e fecham sozinhos (ex.: número reconectou, crédito recarregado); dá para fechar à mão. */
export default function AlertsPage() {
  const { can } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const status = (TABS.some(([k]) => k === params.get('situacao')) ? params.get('situacao') : 'open') as Status;
  const setStatus = (v: string) => { const n = new URLSearchParams(params); if (v === 'open') n.delete('situacao'); else n.set('situacao', v); setParams(n, { replace: true }); };
  const query = useQuery({ queryKey: ['alerts', status], queryFn: () => consoleApi<{ alerts: Alert[] }>('alerts', { status }), refetchInterval: 60_000 });
  const resolve = useMutation({
    mutationFn: (a: Alert) => consoleApi('alert_resolve', { id: a.id }),
    onSuccess: () => { toast({ title: 'Alerta resolvido' }); },
    onError: (e) => toast({ title: 'Não foi possível', description: (e as Error).message, variant: 'destructive' }),
    onSettled: () => { qc.invalidateQueries({ queryKey: ['alerts'] }); qc.invalidateQueries({ queryKey: ['overview'] }); qc.invalidateQueries({ queryKey: ['alerts-count'] }); },
  });
  return (
    <div>
      <PageHeader title="Alertas" description="Número desconectado, chave de IA com erro, crédito acabando, produto sem receber avisos. Fecham sozinhos quando o problema é resolvido." />
      <Tabs value={status} onValueChange={setStatus} className="mb-3">
        <TabsList>{TABS.map(([k, l]) => <TabsTrigger key={k} value={k}>{l}</TabsTrigger>)}</TabsList>
      </Tabs>
      <Card className="shadow-card"><CardContent className="p-0">
        <QueryState query={query} skeleton={<LinesSkeleton rows={4} />}>
          {(data) => (
            <AlertList alerts={data.alerts} resolvingId={resolve.isPending ? resolve.variables?.id : null}
              onResolve={can(['owner', 'operator']) ? (a) => { if (!resolve.isPending) resolve.mutate(a); } : undefined}
              empty={status === 'open' ? 'Nenhum alerta aberto. Tudo funcionando.' : status === 'resolved' ? 'Nenhum alerta resolvido ainda.' : 'Nenhum alerta registrado.'} />
          )}
        </QueryState>
      </CardContent></Card>
    </div>
  );
}

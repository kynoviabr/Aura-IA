import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { UseQueryResult } from '@tanstack/react-query';
import { AlertTriangle, Lock, RefreshCw, SearchX, type LucideIcon } from 'lucide-react';
import { BrandButton } from '@/components/ui/brand-button';
import { Skeleton } from '@/components/ui/skeleton';
import { errorStatus } from '@/lib/api';
import { cn } from '@/lib/utils';

export type EmptyProps = { icon: LucideIcon; title: string; text?: string; action?: ReactNode; className?: string };

/** Vazio: ícone do tipo sobre fundo suave da cor primária, título, uma frase e a ação que resolve. */
export function EmptyState({ icon: Icon, title, text, action, className }: EmptyProps) {
  return (
    <div className={cn('flex flex-col items-center gap-2 px-6 py-10 text-center', className)}>
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary"><Icon className="h-5 w-5" aria-hidden="true" /></span>
      <p className="font-medium">{title}</p>
      {text && <p className="max-w-md text-sm text-muted-foreground">{text}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/** Erro ao carregar: sem acesso (403), não encontrado (404) ou falha com "Tentar de novo". */
export function ErrorState({ error, onRetry, backTo, className }: { error: unknown; onRetry?: () => void; backTo?: { to: string; label: string }; className?: string }) {
  const status = errorStatus(error);
  if (status === 403) {
    return <EmptyState className={className} icon={Lock} title="Você não tem acesso a esta parte do Console." text="Peça a um Dono para mudar o seu papel." />;
  }
  if (status === 404) {
    return <EmptyState className={className} icon={SearchX} title="Não encontramos este item."
      text="Ele pode ter sido removido." action={backTo && <Link to={backTo.to} className="text-sm font-medium text-primary hover:underline">{backTo.label}</Link>} />;
  }
  return (
    <div role="alert" className={cn('flex flex-col items-center gap-2 px-6 py-10 text-center', className)}>
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[hsl(var(--danger-bg))] text-[hsl(var(--danger-text))]"><AlertTriangle className="h-5 w-5" aria-hidden="true" /></span>
      <p className="font-medium">Não foi possível carregar.</p>
      <p className="max-w-md text-xs text-muted-foreground">{(error as Error)?.message}</p>
      {onRetry && <BrandButton size="sm" variant="outline" className="mt-2" onClick={onRetry}><RefreshCw className="h-3.5 w-3.5" /> Tentar de novo</BrandButton>}
    </div>
  );
}

/** Esqueleto padrão: algumas linhas. */
export function LinesSkeleton({ rows = 3, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn('space-y-3 p-5', className)} aria-busy="true" aria-label="Carregando">
      {Array.from({ length: rows }, (_, i) => <Skeleton key={i} className={cn('h-4', i % 3 === 2 ? 'w-2/3' : 'w-full')} />)}
    </div>
  );
}

/**
 * Decide o que mostrar a partir de uma consulta: esqueleto na primeira carga, erro (sem acesso, não encontrado
 * ou "Tentar de novo"), vazio com ação, ou o conteúdo. Atualizações em segundo plano não piscam a tela.
 */
export function QueryState<T>({ query, skeleton, isEmpty, empty, backTo, errorClassName, children }: {
  query: UseQueryResult<T>;
  skeleton?: ReactNode;
  isEmpty?: (d: T) => boolean;
  empty?: EmptyProps;
  backTo?: { to: string; label: string };
  errorClassName?: string;
  children: (data: T) => ReactNode;
}) {
  if (query.data === undefined) {
    if (query.isError) return <ErrorState error={query.error} onRetry={() => query.refetch()} backTo={backTo} className={errorClassName} />;
    return <>{skeleton ?? <LinesSkeleton />}</>;
  }
  if (isEmpty && empty && isEmpty(query.data)) return <EmptyState {...empty} />;
  return <>{children(query.data)}</>;
}

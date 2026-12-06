import { cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from 'react';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

export type ControlProps = {
  id: string;
  'aria-invalid'?: boolean;
  'aria-required'?: boolean;
  'aria-describedby'?: string;
};

/**
 * Campo de formulário: rótulo visível ligado ao campo, * nos obrigatórios, dica e erro logo abaixo.
 * O filho (Input, Textarea…) recebe id e os aria-*. Para um Select, passe uma função e entregue
 * as propriedades ao SelectTrigger: {(p) => <Select…><SelectTrigger {...p}>…}
 */
export function Field({ label, required, hint, error, className, labelClassName, children }: {
  label: ReactNode; required?: boolean; hint?: ReactNode; error?: string | null; className?: string; labelClassName?: string;
  children: ReactElement | ((props: ControlProps) => ReactNode);
}) {
  const id = useId();
  const hintId = `${id}-dica`;
  const errorId = `${id}-erro`;
  const describedBy = [hint && !error ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined;
  const props: ControlProps = { id, 'aria-invalid': error ? true : undefined, 'aria-required': required || undefined, 'aria-describedby': describedBy };
  const control = typeof children === 'function'
    ? children(props)
    : isValidElement(children) ? cloneElement(children as ReactElement<Record<string, unknown>>, props) : children;
  return (
    <div className={cn('space-y-1.5', className)}>
      <Label htmlFor={id} className={labelClassName}>{label}{required && <span className="ml-0.5 text-[hsl(var(--danger-text))]" aria-hidden="true">*</span>}</Label>
      {control}
      {hint && !error && <p id={hintId} className="text-xs text-muted-foreground">{hint}</p>}
      {error && <p id={errorId} role="alert" className="text-xs font-medium text-[hsl(var(--danger-text))]">{error}</p>}
    </div>
  );
}

/** Faixa que explica por que a pessoa vê o formulário mas não pode mudar. */
export function RoleNotice({ children }: { children: ReactNode }) {
  return <p className="rounded-lg bg-bg-subtle px-3 py-2 text-xs text-[hsl(var(--text-secondary))]">{children}</p>;
}

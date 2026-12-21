import { useEffect, useId, useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { BrandButton } from '@/components/ui/brand-button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

/**
 * Janela de confirmação para ações que não têm volta fácil. Com `typeToConfirm`, o botão só
 * ativa depois de digitar o valor pedido. Enquanto `pending`, nada fecha e o botão fica travado.
 */
export function ConfirmDialog({ open, onOpenChange, title, description, confirmLabel, tone = 'default', typeToConfirm, typeLabel, pending, onConfirm }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  description: React.ReactNode;
  confirmLabel: string;
  tone?: 'danger' | 'default';
  typeToConfirm?: string;
  typeLabel?: React.ReactNode;
  pending?: boolean;
  onConfirm: () => void;
}) {
  const id = useId();
  const [typed, setTyped] = useState('');
  useEffect(() => { if (open) setTyped(''); }, [open]);
  const matches = !typeToConfirm || typed.trim().toLowerCase() === typeToConfirm.trim().toLowerCase();
  const danger = tone === 'danger';

  return (
    <AlertDialog open={open} onOpenChange={(v) => { if (!pending) onOpenChange(v); }}>
      <AlertDialogContent className="rounded-modal" onEscapeKeyDown={(e) => { if (pending) e.preventDefault(); }}>
        <AlertDialogHeader>
          <div className="flex items-start gap-3">
            {danger && <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[hsl(var(--danger-bg))] text-[hsl(var(--danger-text))]"><AlertTriangle className="h-4 w-4" aria-hidden="true" /></span>}
            <div className="space-y-2">
              <AlertDialogTitle className={cn(danger && 'text-[hsl(var(--danger-text))]')}>{title}</AlertDialogTitle>
              <AlertDialogDescription asChild><div className="text-sm text-muted-foreground">{description}</div></AlertDialogDescription>
            </div>
          </div>
        </AlertDialogHeader>
        {typeToConfirm && (
          <div className="space-y-1.5">
            <Label htmlFor={id}>{typeLabel || <>Para confirmar, digite <b>{typeToConfirm}</b></>}</Label>
            <Input id={id} autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} disabled={pending}
              onKeyDown={(e) => { if (e.key === 'Enter' && matches && !pending) onConfirm(); }} />
          </div>
        )}
        <AlertDialogFooter className="gap-2">
          <AlertDialogCancel disabled={pending} autoFocus={!typeToConfirm}>Cancelar</AlertDialogCancel>
          <BrandButton
            className={cn(danger && 'bg-destructive text-destructive-foreground hover:bg-destructive/90')}
            disabled={!matches || pending} onClick={onConfirm}>
            {pending && <Loader2 className="h-4 w-4 animate-spin" />} {confirmLabel}
          </BrandButton>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

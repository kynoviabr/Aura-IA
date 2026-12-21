import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { BrandButton } from '@/components/ui/brand-button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/Field';

const MIN = 10;

/** Link do e-mail (convite ou "esqueci a senha"): define a senha e entra. */
export default function NewPasswordPage() {
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [hasSession, setHasSession] = useState<boolean | null>(null);
  useEffect(() => {
    // O link do e-mail traz a sessão; sem ela, o link expirou ou já foi usado.
    supabase.auth.getSession().then(({ data }) => setHasSession(!!data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => { if (s) setHasSession(true); });
    return () => sub.subscription.unsubscribe();
  }, []);
  const tooShort = password.length > 0 && password.length < MIN;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (password.length < MIN) { setError(`Use pelo menos ${MIN} caracteres.`); return; }
    setBusy(true); setError('');
    const { error: err } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (err) setError(/session|expired|token/i.test(err.message) ? 'Este link expirou. Peça outro na tela de entrada.' : err.message);
    else navigate('/', { replace: true });
  };

  return (
    <div className="min-h-screen gradient-hero flex items-center justify-center p-4">
      <form noValidate onSubmit={save} className="glass w-full max-w-sm space-y-4 rounded-modal p-8 shadow-stripe-xl">
        <h1 className="font-heading text-xl font-bold">Criar senha do Console</h1>
        {hasSession === false && (
          <p role="alert" className="rounded-lg bg-[hsl(var(--warning-bg))] p-2 text-xs text-[hsl(var(--warning))]">
            Este link expirou ou já foi usado. <a className="font-medium underline" href="/">Peça outro na tela de entrada</a>.
          </p>
        )}
        <Field label="Nova senha" required error={error || null} hint={tooShort ? `Faltam ${MIN - password.length} caracteres.` : `Pelo menos ${MIN} caracteres.`}>
          <Input type="password" autoComplete="new-password" value={password} onChange={(e) => { setPassword(e.target.value); setError(''); }} />
        </Field>
        <BrandButton type="submit" className="w-full" disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />} Salvar e entrar</BrandButton>
      </form>
    </div>
  );
}

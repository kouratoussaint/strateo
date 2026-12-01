import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useAuth } from '../../auth/AuthProvider';
import { AUTH_ERROR_MESSAGES } from '../../auth/messages';
import { isPlausibleEmail } from '../../auth/password';
import type { AuthErrorKind } from '../../auth/types';
import { Alert, Button, TextField } from '../../components/ui';
import { AuthLayout, linkClass } from './AuthLayout';
import { absoluteUrl, CONFIRM_PATH } from './redirects';

export function SignInPage() {
  const { gateway } = useAuth();
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [error, setError] = useState<AuthErrorKind | null>(null);
  const [busy, setBusy] = useState(false);
  const [resent, setResent] = useState<'idle' | 'busy' | 'done'>('idle');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!isPlausibleEmail(email)) {
      setEmailError('Saisissez une adresse e-mail valide, par exemple nom@domaine.com.');
      return;
    }
    setEmailError(null);
    setBusy(true);
    const result = await gateway.signIn(email, password);
    setBusy(false);
    // En cas de succès, la session change et la route publique redirige d'elle-même.
    if (!result.ok) setError(result.error);
  };

  const resend = async () => {
    setResent('busy');
    const result = await gateway.resendConfirmation(email, absoluteUrl(CONFIRM_PATH));
    setResent('done');
    if (!result.ok && result.error !== 'unknown') setError(result.error);
  };

  const suite = params.get('suite');
  const signUpHref = suite ? `/inscription?suite=${encodeURIComponent(suite)}` : '/inscription';

  return (
    <AuthLayout
      title="Connexion"
      intro="Accédez à vos audits, recommandations et plans d’action."
      footer={
        <>
          <Link className={linkClass} to="/mot-de-passe-oublie">
            Mot de passe oublié ?
          </Link>
          <p className="text-fg-muted">
            Pas encore de compte ?{' '}
            <Link className={linkClass} to={signUpHref}>
              Créer un compte
            </Link>
          </p>
        </>
      }
    >
      {params.get('motdepasse') === 'modifie' ? (
        <Alert tone="success" title="Mot de passe modifié">
          Connectez-vous avec votre nouveau mot de passe.
        </Alert>
      ) : null}
      {error ? (
        <Alert
          tone="danger"
          title="Connexion impossible"
          action={
            error === 'email_not_confirmed' ? (
              <Button size="sm" variant="secondary" loading={resent === 'busy'} onClick={resend} disabled={resent === 'done'}>
                {resent === 'done' ? 'E-mail renvoyé' : 'Renvoyer l’e-mail de confirmation'}
              </Button>
            ) : undefined
          }
        >
          {AUTH_ERROR_MESSAGES[error]}
        </Alert>
      ) : null}
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        <TextField
          label="Adresse e-mail"
          type="email"
          autoComplete="email"
          inputMode="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={emailError}
        />
        <TextField
          label="Mot de passe"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <Button type="submit" block loading={busy} disabled={password.length === 0}>
          Se connecter
        </Button>
      </form>
    </AuthLayout>
  );
}

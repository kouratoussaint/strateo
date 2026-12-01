import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../../auth/AuthProvider';
import { AUTH_ERROR_MESSAGES } from '../../auth/messages';
import { isPlausibleEmail } from '../../auth/password';
import type { AuthErrorKind } from '../../auth/types';
import { Alert, Button, TextField } from '../../components/ui';
import { AuthLayout, linkClass } from './AuthLayout';
import { absoluteUrl, RESET_PATH } from './redirects';

export function ForgotPasswordPage() {
  const { gateway } = useAuth();
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [error, setError] = useState<AuthErrorKind | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!isPlausibleEmail(email)) {
      setEmailError('Saisissez une adresse e-mail valide, par exemple nom@domaine.com.');
      return;
    }
    setEmailError(null);
    setBusy(true);
    const result = await gateway.requestPasswordReset(email, absoluteUrl(RESET_PATH));
    setBusy(false);
    if (result.ok) setSent(true);
    else setError(result.error);
  };

  return (
    <AuthLayout
      title="Mot de passe oublié"
      intro="Indiquez l’adresse de votre compte : vous recevrez un lien pour choisir un nouveau mot de passe."
      footer={
        <Link className={linkClass} to="/connexion">
          Retour à la connexion
        </Link>
      }
    >
      {sent ? (
        <Alert tone="success" title="Demande enregistrée">
          Si un compte existe pour cette adresse, un e-mail vient d’être envoyé. Ouvrez le lien dans ce navigateur ; il
          n’est valable qu’une fois.
        </Alert>
      ) : (
        <>
          {error ? (
            <Alert tone="danger" title="Envoi impossible">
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
            <Button type="submit" block loading={busy}>
              Envoyer le lien
            </Button>
          </form>
        </>
      )}
    </AuthLayout>
  );
}

import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../../auth/AuthProvider';
import { AUTH_ERROR_MESSAGES } from '../../auth/messages';
import { isPasswordAcceptable, isPlausibleEmail } from '../../auth/password';
import type { AuthErrorKind } from '../../auth/types';
import { Alert, Button, TextField } from '../../components/ui';
import { DISPLAY_NAME_MAX } from '../../data/profiles';
import { AuthLayout, linkClass } from './AuthLayout';
import { PasswordChecklist } from './PasswordChecklist';
import { absoluteUrl, CONFIRM_PATH } from './redirects';

type FieldErrors = Partial<Record<'name' | 'email' | 'password' | 'confirm' | 'terms', string>>;

export function SignUpPage() {
  const { gateway } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [terms, setTerms] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<AuthErrorKind | null>(null);
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const validate = (): FieldErrors => {
    const e: FieldErrors = {};
    const trimmed = name.trim();
    if (trimmed.length === 0) e.name = 'Indiquez votre nom ou celui de votre activité.';
    else if ([...trimmed].length > DISPLAY_NAME_MAX) e.name = `${DISPLAY_NAME_MAX} caractères au maximum.`;
    if (!isPlausibleEmail(email)) e.email = 'Saisissez une adresse e-mail valide, par exemple nom@domaine.com.';
    if (!isPasswordAcceptable(password)) e.password = 'Le mot de passe ne respecte pas encore toutes les règles ci-dessous.';
    if (confirm !== password) e.confirm = 'Les deux mots de passe ne sont pas identiques.';
    if (!terms) e.terms = 'Vous devez accepter les conditions pour créer un compte.';
    return e;
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length > 0) return;
    setBusy(true);
    const result = await gateway.signUp({ email, password, displayName: name, redirectTo: absoluteUrl(CONFIRM_PATH) });
    setBusy(false);
    if (result.ok) setSentTo(email.trim());
    else setError(result.error);
  };

  if (sentTo !== null) {
    return (
      <AuthLayout
        title="Vérifiez votre boîte de réception"
        footer={
          <Link className={linkClass} to="/connexion">
            Retour à la connexion
          </Link>
        }
      >
        <Alert tone="success" title="Demande enregistrée">
          Si l’adresse {sentTo} peut être utilisée, un e-mail de confirmation vient d’y être envoyé. Ouvrez le lien qu’il
          contient dans ce navigateur pour activer votre compte. Pensez à regarder dans les courriers indésirables.
        </Alert>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Créer un compte"
      intro="Gratuit pendant la phase de test. Aucun mot de passe de réseau social ne vous sera demandé."
      footer={
        <p className="text-fg-muted">
          Déjà un compte ?{' '}
          <Link className={linkClass} to="/connexion">
            Se connecter
          </Link>
        </p>
      }
    >
      {error ? (
        <Alert tone="danger" title="Inscription impossible">
          {AUTH_ERROR_MESSAGES[error]}
        </Alert>
      ) : null}
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        <TextField
          label="Nom affiché"
          autoComplete="name"
          required
          maxLength={DISPLAY_NAME_MAX}
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={errors.name}
          help="Votre nom ou celui de votre activité."
        />
        <TextField
          label="Adresse e-mail"
          type="email"
          autoComplete="email"
          inputMode="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={errors.email}
        />
        <div className="flex flex-col gap-2">
          <TextField
            label="Mot de passe"
            type="password"
            autoComplete="new-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={errors.password}
            aria-describedby="regles-mot-de-passe"
          />
          <PasswordChecklist id="regles-mot-de-passe" password={password} />
        </div>
        <TextField
          label="Confirmer le mot de passe"
          type="password"
          autoComplete="new-password"
          required
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          error={errors.confirm}
        />
        <div className="flex flex-col gap-1">
          <label className="flex items-start gap-3 text-secondary text-fg">
            <input
              type="checkbox"
              className="mt-1 size-5 shrink-0 accent-(--st-primary)"
              checked={terms}
              onChange={(e) => setTerms(e.target.checked)}
              aria-invalid={errors.terms ? true : undefined}
              aria-describedby={errors.terms ? 'erreur-conditions' : undefined}
            />
            <span>
              J’accepte les{' '}
              <Link className={linkClass} to="/confidentialite">
                règles de confidentialité et d’utilisation
              </Link>
              .
            </span>
          </label>
          {errors.terms ? (
            <p id="erreur-conditions" className="text-secondary text-danger-fg">
              {errors.terms}
            </p>
          ) : null}
        </div>
        <Button type="submit" block loading={busy}>
          Créer mon compte
        </Button>
      </form>
    </AuthLayout>
  );
}

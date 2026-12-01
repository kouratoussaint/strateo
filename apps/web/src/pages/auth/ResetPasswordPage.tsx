import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../../auth/AuthProvider';
import { exchangeOnce, linkErrorFrom } from '../../auth/exchange';
import { AUTH_ERROR_MESSAGES } from '../../auth/messages';
import { isPasswordAcceptable } from '../../auth/password';
import type { AuthErrorKind } from '../../auth/types';
import { Alert, Button, LoadingState, TextField } from '../../components/ui';
import { AuthLayout, linkClass } from './AuthLayout';
import { PasswordChecklist } from './PasswordChecklist';

type Stage = { kind: 'checking' } | { kind: 'form' } | { kind: 'invalid'; error: AuthErrorKind };

/** Arrivée depuis le lien de réinitialisation : échange du code puis choix du nouveau mot de passe. */
export function ResetPasswordPage() {
  const { gateway, state } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [initial] = useState(() => ({
    code: new URLSearchParams(location.search).get('code'),
    linkError: linkErrorFrom(location.search, location.hash),
  }));
  // Résultat de l'échange du code (seulement si l'adresse en contient un).
  const [exchange, setExchange] = useState<Stage>({ kind: 'checking' });
  // Sans code : seul un utilisateur déjà authentifié par le lien peut changer son mot de passe.
  const stage: Stage = initial.linkError
    ? { kind: 'invalid', error: 'link_invalid' }
    : initial.code !== null
      ? exchange
      : state.status === 'loading'
        ? { kind: 'checking' }
        : state.status === 'signedIn'
          ? { kind: 'form' }
          : { kind: 'invalid', error: 'link_invalid' };
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({});
  const [error, setError] = useState<AuthErrorKind | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (initial.linkError) return;
    if (initial.code === null) return;
    let active = true;
    void exchangeOnce(gateway, initial.code).then((result) => {
      if (!active) return;
      setExchange(result.ok ? { kind: 'form' } : { kind: 'invalid', error: result.error });
      // Le code ne doit pas rester dans l'historique.
      void navigate(location.pathname, { replace: true });
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- échange unique au premier affichage
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const e: { password?: string; confirm?: string } = {};
    if (!isPasswordAcceptable(password)) e.password = 'Le mot de passe ne respecte pas encore toutes les règles ci-dessous.';
    if (confirm !== password) e.confirm = 'Les deux mots de passe ne sont pas identiques.';
    setErrors(e);
    if (Object.keys(e).length > 0) return;
    setBusy(true);
    const result = await gateway.updatePassword(password);
    if (!result.ok) {
      setBusy(false);
      setError(result.error);
      return;
    }
    await gateway.signOut();
    void navigate('/connexion?motdepasse=modifie', { replace: true });
  };

  if (stage.kind === 'checking') {
    return (
      <AuthLayout title="Nouveau mot de passe">
        <LoadingState label="Vérification du lien…" />
      </AuthLayout>
    );
  }

  if (stage.kind === 'invalid') {
    return (
      <AuthLayout
        title="Nouveau mot de passe"
        footer={
          <Link className={linkClass} to="/connexion">
            Retour à la connexion
          </Link>
        }
      >
        <Alert tone="danger" title="Lien inutilisable" action={<Button asChild variant="secondary" size="sm"><Link to="/mot-de-passe-oublie">Demander un nouveau lien</Link></Button>}>
          {AUTH_ERROR_MESSAGES[stage.error]}
        </Alert>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Nouveau mot de passe" intro="Choisissez un mot de passe que vous n’utilisez pas ailleurs.">
      {error ? (
        <Alert tone="danger" title="Modification impossible">
          {AUTH_ERROR_MESSAGES[error]}
        </Alert>
      ) : null}
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <TextField
            label="Nouveau mot de passe"
            type="password"
            autoComplete="new-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={errors.password}
            aria-describedby="regles-nouveau-mot-de-passe"
          />
          <PasswordChecklist id="regles-nouveau-mot-de-passe" password={password} />
        </div>
        <TextField
          label="Confirmer le nouveau mot de passe"
          type="password"
          autoComplete="new-password"
          required
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          error={errors.confirm}
        />
        <Button type="submit" block loading={busy}>
          Enregistrer le mot de passe
        </Button>
      </form>
    </AuthLayout>
  );
}

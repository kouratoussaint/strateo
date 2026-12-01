import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../../auth/AuthProvider';
import { exchangeOnce, linkErrorFrom } from '../../auth/exchange';
import { AUTH_ERROR_MESSAGES } from '../../auth/messages';
import type { AuthErrorKind } from '../../auth/types';
import { Alert, Button, LoadingState } from '../../components/ui';
import { AuthLayout, linkClass } from './AuthLayout';

type Stage = { kind: 'checking' } | { kind: 'confirmed' } | { kind: 'invalid'; error: AuthErrorKind };

/** Arrivée depuis le lien de confirmation d'adresse (flux PKCE). */
export function ConfirmEmailPage() {
  const { gateway, state } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [initial] = useState(() => ({
    code: new URLSearchParams(location.search).get('code'),
    linkError: linkErrorFrom(location.search, location.hash),
  }));
  const [stage, setStage] = useState<Stage>(() =>
    initial.linkError || initial.code === null ? { kind: 'invalid', error: 'link_invalid' } : { kind: 'checking' },
  );

  useEffect(() => {
    if (initial.linkError || initial.code === null) return;
    let active = true;
    void exchangeOnce(gateway, initial.code).then((result) => {
      if (!active) return;
      setStage(result.ok ? { kind: 'confirmed' } : { kind: 'invalid', error: result.error });
      void navigate(location.pathname, { replace: true });
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- échange unique au premier affichage
  }, []);

  if (stage.kind === 'checking') {
    return (
      <AuthLayout title="Confirmation de l’adresse">
        <LoadingState label="Vérification du lien…" />
      </AuthLayout>
    );
  }

  if (stage.kind === 'confirmed') {
    return (
      <AuthLayout title="Adresse confirmée">
        <Alert tone="success" title="Votre compte est activé">
          Vous pouvez maintenant utiliser Stratéo.
        </Alert>
        <Button asChild block>
          <Link to="/">Continuer</Link>
        </Button>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Confirmation de l’adresse"
      footer={
        <Link className={linkClass} to={state.status === 'signedIn' ? '/' : '/connexion'}>
          {state.status === 'signedIn' ? 'Aller à l’accueil' : 'Retour à la connexion'}
        </Link>
      }
    >
      <Alert tone="danger" title="Lien inutilisable">
        {AUTH_ERROR_MESSAGES[stage.error]} Depuis l’écran de connexion, vous pouvez demander un nouvel e-mail de confirmation.
      </Alert>
    </AuthLayout>
  );
}

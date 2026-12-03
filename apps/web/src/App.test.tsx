import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { readThemePreference } from './theme/theme';
import { fakeServices, onboard } from './test/fakes';
import { location, renderApp } from './test/render-app';

/** Libellé exact, astérisque des champs obligatoires compris. */
const label = (text: string) => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( \\*)?$`);
const type = (text: string, value: string) => fireEvent.change(screen.getByLabelText(label(text)), { target: { value } });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const heading = (name: string | RegExp) => screen.findByRole('heading', { level: 1, name });

function signedIn(displayName = 'Awa Ouédraogo') {
  const ctx = fakeServices();
  const account = ctx.auth.addAccount('awa@exemple.bf', 'Motdepasse1', { displayName });
  onboard(ctx, account);
  ctx.auth.signInAs(account);
  return { ...ctx, account };
}

describe('accès sans session', () => {
  it('renvoie vers la connexion et mémorise la page demandée', async () => {
    const ctx = fakeServices();
    onboard(ctx, ctx.auth.addAccount('awa@exemple.bf', 'Motdepasse1', { displayName: 'Awa' }));
    renderApp('/profil', ctx.services);
    await heading('Connexion');
    // L'adresse est relevée après l'affichage (effet) : attendre qu'elle soit à jour.
    await waitFor(() => expect(location.current).toBe('/connexion?suite=%2Fprofil'));
    type('Adresse e-mail', 'awa@exemple.bf');
    type('Mot de passe', 'Motdepasse1');
    click('Se connecter');
    await heading('Profil');
    expect(location.current).toBe('/profil');
  });

  it('affiche un message clair pour des identifiants incorrects, sans code technique', async () => {
    const { services, auth } = fakeServices();
    auth.addAccount('awa@exemple.bf', 'Motdepasse1');
    renderApp('/connexion', services);
    await heading('Connexion');
    type('Adresse e-mail', 'awa@exemple.bf');
    type('Mot de passe', 'mauvais');
    click('Se connecter');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Adresse e-mail ou mot de passe incorrect.');
    expect(alert.textContent).not.toMatch(/invalid_credentials|400/);
  });

  it('refuse une adresse mal formée avant tout appel', async () => {
    const { services, auth } = fakeServices();
    renderApp('/connexion', services);
    await heading('Connexion');
    type('Adresse e-mail', 'awa');
    type('Mot de passe', 'Motdepasse1');
    click('Se connecter');
    expect(await screen.findByText(/Saisissez une adresse e-mail valide/)).toBeInTheDocument();
    expect(auth.callsOf('signIn')).toHaveLength(0);
  });

  it('propose de renvoyer l’e-mail de confirmation si l’adresse n’est pas confirmée', async () => {
    const { services, auth } = fakeServices();
    auth.addAccount('awa@exemple.bf', 'Motdepasse1', { confirmed: false });
    renderApp('/connexion', services);
    await heading('Connexion');
    type('Adresse e-mail', 'awa@exemple.bf');
    type('Mot de passe', 'Motdepasse1');
    click('Se connecter');
    expect(await screen.findByText(/pas encore confirmée/)).toBeInTheDocument();
    click('Renvoyer l’e-mail de confirmation');
    expect(await screen.findByRole('button', { name: 'E-mail renvoyé' })).toBeDisabled();
    expect(auth.callsOf('resendConfirmation')[0]?.args).toEqual(['awa@exemple.bf', 'http://localhost:3000/auth/confirmation']);
  });

  it('un utilisateur connecté qui ouvre la page de connexion repart vers l’accueil', async () => {
    const { services } = signedIn();
    renderApp('/connexion', services);
    await heading('Bonjour Awa Ouédraogo');
    expect(location.current).toBe('/');
  });
});

describe('inscription', () => {
  it('valide chaque champ avant d’appeler le serveur', async () => {
    const { services, auth } = fakeServices();
    renderApp('/inscription', services);
    await heading('Créer un compte');
    type('Mot de passe', 'court');
    type('Confirmer le mot de passe', 'autre');
    click('Créer mon compte');
    expect(await screen.findByText('Indiquez votre nom ou celui de votre activité.')).toBeInTheDocument();
    expect(screen.getByText(/Saisissez une adresse e-mail valide/)).toBeInTheDocument();
    expect(screen.getByText(/ne respecte pas encore toutes les règles/)).toBeInTheDocument();
    expect(screen.getByText('Les deux mots de passe ne sont pas identiques.')).toBeInTheDocument();
    expect(screen.getByText(/accepter les conditions/)).toBeInTheDocument();
    expect(screen.getByLabelText(label('Mot de passe'))).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText(label('Mot de passe')).getAttribute('aria-describedby')).toContain('regles-mot-de-passe');
    expect(auth.callsOf('signUp')).toHaveLength(0);
  });

  it('affiche les règles du mot de passe pendant la saisie', async () => {
    const { services } = fakeServices();
    renderApp('/inscription', services);
    await heading('Créer un compte');
    type('Mot de passe', 'Abcdefghi1');
    const rules = screen.getByRole('list', { name: 'Règles du mot de passe' });
    expect(within(rules).getAllByText(/: respectée/)).toHaveLength(5);
  });

  it('crée le compte et répond de façon neutre, que l’adresse soit connue ou non', async () => {
    for (const existing of [false, true]) {
      const { services, auth } = fakeServices();
      if (existing) auth.addAccount('awa@exemple.bf', 'Ancien1motdepasse');
      const view = renderApp('/inscription', services);
      await heading('Créer un compte');
      type('Nom affiché', '  Awa  ');
      type('Adresse e-mail', 'awa@exemple.bf');
      type('Mot de passe', 'Motdepasse1');
      type('Confirmer le mot de passe', 'Motdepasse1');
      fireEvent.click(screen.getByRole('checkbox'));
      click('Créer mon compte');
      await heading('Vérifiez votre boîte de réception');
      expect(screen.getByRole('status')).toHaveTextContent('Si l’adresse awa@exemple.bf peut être utilisée');
      expect(auth.callsOf('signUp')[0]?.args[0]).toMatchObject({
        email: 'awa@exemple.bf',
        displayName: '  Awa  ',
        redirectTo: 'http://localhost:3000/auth/confirmation',
      });
      view.unmount();
    }
  });

  it('explique un refus du serveur (envoi d’e-mails pas encore ouvert)', async () => {
    const { services, auth } = fakeServices();
    auth.failNext.set('signUp', 'email_not_authorized');
    renderApp('/inscription', services);
    await heading('Créer un compte');
    type('Nom affiché', 'Awa');
    type('Adresse e-mail', 'awa@exemple.bf');
    type('Mot de passe', 'Motdepasse1');
    type('Confirmer le mot de passe', 'Motdepasse1');
    fireEvent.click(screen.getByRole('checkbox'));
    click('Créer mon compte');
    expect(await screen.findByRole('alert')).toHaveTextContent('L’envoi d’e-mails n’est pas encore ouvert');
  });
});

describe('confirmation de l’adresse', () => {
  it('active le compte avec le code du lien, une seule fois malgré le mode strict', async () => {
    const ctx = fakeServices();
    const { services, auth } = ctx;
    const account = auth.addAccount('awa@exemple.bf', 'Motdepasse1', { confirmed: false, displayName: 'Awa' });
    onboard(ctx, account);
    auth.codes.set('code-ok', account.id);
    renderApp('/auth/confirmation?code=code-ok', services);
    await heading('Adresse confirmée');
    expect(auth.callsOf('exchangeCode')).toHaveLength(1);
    await waitFor(() => expect(location.current).toBe('/auth/confirmation'));
    fireEvent.click(screen.getByRole('link', { name: 'Continuer' }));
    await heading('Bonjour Awa');
  });

  it.each(['/auth/confirmation?code=perime', '/auth/confirmation?error=access_denied&error_code=otp_expired', '/auth/confirmation'])(
    'signale un lien inutilisable (%s)',
    async (path) => {
      const { services } = fakeServices();
      renderApp(path, services);
      expect(await screen.findByRole('alert')).toHaveTextContent('Ce lien n’est plus valide');
    },
  );
});

describe('mot de passe oublié et réinitialisation', () => {
  it('répond de façon neutre à une demande de lien', async () => {
    const { services, auth } = fakeServices();
    renderApp('/mot-de-passe-oublie', services);
    await heading('Mot de passe oublié');
    type('Adresse e-mail', 'inconnu@exemple.bf');
    click('Envoyer le lien');
    expect(await screen.findByRole('status')).toHaveTextContent('Si un compte existe pour cette adresse');
    expect(auth.callsOf('requestPasswordReset')[0]?.args).toEqual(['inconnu@exemple.bf', 'http://localhost:3000/reinitialiser']);
  });

  it('change le mot de passe depuis le lien puis demande une nouvelle connexion', async () => {
    const { services, auth } = fakeServices();
    const account = auth.addAccount('awa@exemple.bf', 'Ancien1motdepasse');
    auth.codes.set('code-reset', account.id);
    renderApp('/reinitialiser?code=code-reset', services);
    await heading('Nouveau mot de passe');
    await screen.findByLabelText(label('Nouveau mot de passe'));
    type('Nouveau mot de passe', 'Nouveau1motdepasse');
    type('Confirmer le nouveau mot de passe', 'Nouveau1motdepasse');
    click('Enregistrer le mot de passe');
    expect(await screen.findByText('Connectez-vous avec votre nouveau mot de passe.')).toBeInTheDocument();
    expect(location.current).toBe('/connexion?motdepasse=modifie');
    expect(account.password).toBe('Nouveau1motdepasse');
    expect(auth.user).toBeNull();
    expect(auth.callsOf('exchangeCode')).toHaveLength(1);
  });

  it('refuse un lien invalide ou absent et propose d’en demander un nouveau', async () => {
    for (const path of ['/reinitialiser?code=faux', '/reinitialiser']) {
      const { services } = fakeServices();
      const view = renderApp(path, services);
      expect(await screen.findByRole('alert')).toHaveTextContent('Ce lien n’est plus valide');
      expect(screen.getByRole('link', { name: 'Demander un nouveau lien' })).toHaveAttribute('href', '/mot-de-passe-oublie');
      view.unmount();
    }
  });
});

describe('application connectée', () => {
  it('affiche l’en-tête, l’accueil et seulement les modules disponibles', async () => {
    const { services } = signedIn();
    renderApp('/', services);
    await heading('Bonjour Awa Ouédraogo');
    const nav = screen.getByRole('navigation', { name: 'Navigation principale' });
    expect(within(nav).getAllByRole('link').map((l) => l.textContent)).toEqual(['Accueil', 'Audits', 'Conseils', 'Outils', 'Profil']);
    expect(within(nav).getByRole('link', { name: 'Accueil' })).toHaveAttribute('aria-current', 'page');
    const mobile = screen.getByRole('navigation', { name: 'Navigation principale mobile' });
    expect(within(mobile).getAllByRole('link').map((l) => l.textContent)).toEqual(['Accueil', 'Audits', 'Conseils', 'Outils', 'Profil']);
    for (const future of ['Clients', 'Coach IA', 'Calendrier éditorial', 'Studio']) {
      expect(screen.queryByRole('link', { name: future })).not.toBeInTheDocument();
    }
    // Centre de notifications dans l'en-tête (ADR-0037), hors de la navigation principale.
    expect(within(screen.getByRole('banner')).getByRole('link', { name: 'Notifications' })).toHaveAttribute('href', '/notifications');
    expect(document.body.textContent).not.toMatch(/\d+\s*\/\s*100|%/);
    expect(document.title).toBe('Accueil · Stratéo');
  });

  it('modifie le nom affiché et signale les erreurs', async () => {
    const { services, profiles } = signedIn();
    renderApp('/profil', services);
    await heading('Profil');
    expect(screen.getByText('awa@exemple.bf')).toBeInTheDocument();
    const field = await screen.findByLabelText('Nom affiché');
    expect(field).toHaveValue('Awa Ouédraogo');
    fireEvent.change(field, { target: { value: '  ' } });
    click('Enregistrer');
    expect(await screen.findByText('Le nom affiché ne peut pas être vide.')).toBeInTheDocument();
    profiles.failNext = 'network';
    fireEvent.change(field, { target: { value: 'Awa O.' } });
    click('Enregistrer');
    expect(await screen.findByRole('alert')).toHaveTextContent('Vérifiez votre accès à Internet');
    click('Enregistrer');
    expect(await screen.findByText('Nom enregistré')).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Navigation principale' })).getByRole('link', { name: 'Accueil' }));
    await heading('Bonjour Awa O.');
  });

  it('utilise le thème sombre par défaut (ADR-0055) puis mémorise clair et système', async () => {
    const { services } = signedIn();
    renderApp('/profil', services);
    await heading('Profil');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(screen.getByRole('button', { name: 'Sombre' })).toHaveAttribute('aria-pressed', 'true');
    click('Clair');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(readThemePreference()).toBe('light');
    click('Système');
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
    expect(readThemePreference()).toBe('system');
  });

  it('se déconnecte et n’expose pas les données mises en cache au compte suivant', async () => {
    const ctx = signedIn('Awa');
    const { services, auth } = ctx;
    const other = auth.addAccount('ali@exemple.bf', 'Motdepasse2', { displayName: 'Ali' });
    onboard(ctx, other, 'smm', { name: 'Client d’Ali' });
    renderApp('/', services);
    await heading('Bonjour Awa');
    fireEvent.click(screen.getByRole('link', { name: 'Profil et paramètres' }));
    await heading('Profil');
    click('Se déconnecter');
    await heading('Connexion');
    expect(auth.user).toBeNull();
    type('Adresse e-mail', other.email);
    type('Mot de passe', 'Motdepasse2');
    click('Se connecter');
    await heading('Profil');
    expect(screen.getByText('ali@exemple.bf')).toBeInTheDocument();
    expect(await screen.findByLabelText('Nom affiché')).toHaveValue('Ali');
    expect(screen.queryByDisplayValue('Awa')).not.toBeInTheDocument();
  });

  it('suit une session fermée ailleurs (expiration, autre onglet)', async () => {
    const { services, auth } = signedIn();
    renderApp('/profil', services);
    await heading('Profil');
    act(() => {
      void auth.signOut();
    });
    await heading('Connexion');
  });
});

describe('navigation générale', () => {
  it('redirige les anciennes adresses par ancre', async () => {
    const { services } = fakeServices();
    renderApp('/#/design-system', services);
    await heading('Design System Stratéo');
    expect(location.current).toBe('/design-system');
  });

  it('affiche une page introuvable', async () => {
    const { services } = fakeServices();
    renderApp('/nimporte-quoi', services);
    await heading('Page introuvable');
  });

  it('propose un lien d’évitement pour la navigation clavier', async () => {
    const { services } = fakeServices();
    renderApp('/connexion', services);
    await heading('Connexion');
    const skip = screen.getByRole('link', { name: 'Aller au contenu' });
    expect(skip).toHaveAttribute('href', '#contenu');
    fireEvent.click(skip);
    expect(document.getElementById('contenu')).toHaveFocus();
  });

  it('changement de page : le focus passe au contenu principal (clavier, lecteurs d’écran), pas au premier affichage', async () => {
    const { services } = signedIn();
    renderApp('/', services);
    await heading('Bonjour Awa Ouédraogo');
    const main = document.getElementById('contenu');
    expect(main).not.toHaveFocus();
    const nav = screen.getByRole('navigation', { name: 'Navigation principale' });
    within(nav).getByRole('link', { name: 'Audits' }).focus();
    fireEvent.click(within(nav).getByRole('link', { name: 'Audits' }));
    await heading('Audits');
    expect(main).toHaveFocus();
    expect(document.title).toBe('Audits · Stratéo');
  });

  it('donne accès aux règles de confidentialité sans compte', async () => {
    const { services } = fakeServices();
    renderApp('/inscription', services);
    await heading('Créer un compte');
    fireEvent.click(screen.getByRole('link', { name: 'règles de confidentialité et d’utilisation' }));
    await heading('Confidentialité et utilisation');
    expect(screen.getByText(/ne vous demande jamais le mot de passe d’un réseau social/)).toBeInTheDocument();
  });
});

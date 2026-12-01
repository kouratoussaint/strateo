import type { AuthErrorKind } from './types';

/** Messages affichés : ce qui s'est passé et quoi faire, sans code technique ni indice sur l'existence d'un compte. */
export const AUTH_ERROR_MESSAGES: Readonly<Record<AuthErrorKind, string>> = {
  invalid_credentials: 'Adresse e-mail ou mot de passe incorrect.',
  email_not_confirmed: 'Votre adresse e-mail n’est pas encore confirmée. Ouvrez le lien reçu par e-mail ou demandez un nouvel envoi.',
  weak_password: 'Ce mot de passe est refusé : choisissez-en un plus long ou moins courant.',
  same_password: 'Le nouveau mot de passe doit être différent de l’ancien.',
  invalid_email: 'Cette adresse e-mail n’est pas valide.',
  email_not_authorized:
    'L’envoi d’e-mails n’est pas encore ouvert pour cette adresse : la configuration de l’envoi est en cours. Réessayez plus tard.',
  rate_limited: 'Trop de tentatives en peu de temps. Patientez quelques minutes avant de réessayer.',
  link_invalid: 'Ce lien n’est plus valide (déjà utilisé ou expiré). Demandez-en un nouveau.',
  link_other_browser:
    'Ce lien doit être ouvert dans le navigateur où la demande a été faite. Ouvrez-le dans ce navigateur, ou faites une nouvelle demande ici.',
  reauthentication: 'Pour des raisons de sécurité, reconnectez-vous puis recommencez.',
  signup_disabled: 'Les inscriptions sont momentanément fermées.',
  network: 'Connexion impossible. Vérifiez votre accès à Internet puis réessayez.',
  unknown: 'Une erreur inattendue est survenue. Réessayez dans un instant.',
};

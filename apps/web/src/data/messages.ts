import { DataError } from './profiles';

export const DATA_ERROR_MESSAGES: Readonly<Record<DataError['kind'], string>> = {
  network: 'Connexion impossible. Vérifiez votre accès à Internet puis réessayez.',
  forbidden: 'Accès refusé. Reconnectez-vous si le problème persiste.',
  not_found: 'Élément introuvable.',
  invalid: 'Valeur refusée : vérifiez la saisie.',
  duplicate: 'Cet élément existe déjà.',
  conflict: 'Cet élément a été modifié entre-temps (autre appareil ou autre membre) : la version à jour est affichée.',
  unknown: 'Une erreur inattendue est survenue. Réessayez dans un instant.',
};

export const dataErrorMessage = (error: unknown): string =>
  DATA_ERROR_MESSAGES[error instanceof DataError ? error.kind : 'unknown'];

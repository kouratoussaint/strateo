/** Pages d'arrivée des liens envoyés par e-mail (à déclarer dans les URL de redirection autorisées de Supabase). */
export const CONFIRM_PATH = '/auth/confirmation';
export const RESET_PATH = '/reinitialiser';

export const absoluteUrl = (path: string): string => new URL(path, window.location.origin).toString();

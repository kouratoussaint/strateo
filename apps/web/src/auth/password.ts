/**
 * Politique de mot de passe, identique à la configuration Supabase (`supabase/config.jsonc` :
 * minimum_password_length 10, password_requirements lower_upper_letters_digits). Le serveur reste juge ;
 * cette vérification sert seulement à guider la saisie.
 */
export const PASSWORD_MIN_LENGTH = 10;
/** Limite de l'algorithme de hachage côté serveur (72 octets). */
export const PASSWORD_MAX_BYTES = 72;

export type PasswordRule = { readonly id: 'length' | 'lower' | 'upper' | 'digit' | 'max'; readonly label: string; readonly ok: boolean };

export function passwordRules(password: string): PasswordRule[] {
  const bytes = new TextEncoder().encode(password).length;
  return [
    { id: 'length', label: `Au moins ${PASSWORD_MIN_LENGTH} caractères`, ok: [...password].length >= PASSWORD_MIN_LENGTH },
    { id: 'lower', label: 'Une lettre minuscule', ok: /[a-z]/.test(password) },
    { id: 'upper', label: 'Une lettre majuscule', ok: /[A-Z]/.test(password) },
    { id: 'digit', label: 'Un chiffre', ok: /[0-9]/.test(password) },
    { id: 'max', label: `${PASSWORD_MAX_BYTES} octets au maximum`, ok: bytes <= PASSWORD_MAX_BYTES },
  ];
}

export const isPasswordAcceptable = (password: string): boolean => passwordRules(password).every((r) => r.ok);

/** Validation volontairement simple : le serveur confirme l'adresse par e-mail. */
export function isPlausibleEmail(email: string): boolean {
  const e = email.trim();
  return e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
}

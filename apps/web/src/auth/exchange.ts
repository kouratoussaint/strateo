import type { AuthGateway, AuthOutcome } from './types';

/**
 * Un code reçu par e-mail ne s'échange qu'une fois : le résultat est mémorisé pour que le double rendu
 * du mode strict de React ou un nouvel affichage de la page ne provoquent pas de second échange.
 */
const exchanges = new Map<string, Promise<AuthOutcome>>();

export function exchangeOnce(gateway: AuthGateway, code: string): Promise<AuthOutcome> {
  let pending = exchanges.get(code);
  if (pending === undefined) {
    pending = gateway.exchangeCode(code);
    exchanges.set(code, pending);
  }
  return pending;
}

/** Erreur renvoyée par Supabase dans l'URL de retour (paramètres ou fragment). */
export function linkErrorFrom(search: string, hash: string): string | null {
  for (const source of [search, hash.startsWith('#') ? hash.slice(1) : hash]) {
    const params = new URLSearchParams(source);
    const code = params.get('error_code') ?? params.get('error');
    if (code) return code;
  }
  return null;
}

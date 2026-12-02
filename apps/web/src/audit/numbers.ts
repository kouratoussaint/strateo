/**
 * Lecture d'un nombre saisi en français (ex. 1 500 ; 12,5 ; 1 234 567). Vide = non relevé (undefined),
 * jamais 0 ; invalide = NaN (erreur à afficher).
 */
export function parseFrenchNumber(raw: string): number | undefined {
  const s = raw.trim();
  if (s === '') return undefined;
  const normalized = s.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(normalized)) return Number.NaN;
  return Number(normalized);
}

export const isInvalidNumber = (raw: string): boolean => Number.isNaN(parseFrenchNumber(raw));

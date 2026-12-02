import { CORE_SCORING } from "@strateo/audit-engine";
import { criterionLabel } from "./framework";

/**
 * Textes enregistrés rendus lisibles à la lecture (ADR-0054). Les audits enregistrés avant les règles 1.1 portent
 * des codes internes, la grille de notation en guise de justification et des dates ISO : on les présente sans rien
 * inventer (une justification qui n'était que la grille devient absente, jamais une observation supposée).
 */

const longDate = new Intl.DateTimeFormat("fr-FR", {
  dateStyle: "long",
  timeZone: "UTC",
});
const frDate = (iso: string): string =>
  longDate.format(new Date(`${iso}T00:00:00Z`));
const ISO = "(\\d{4}-\\d{2}-\\d{2})";

/** Indicateur de suivi : « Critère X ≥ N » et « Critère X évalué… » réécrits avec le libellé du critère. */
export function readableKpi(kpi: string | null): string | null {
  if (kpi === null) return null;
  return kpi
    .replace(
      /Critère ([A-Z]+_\d{3}) ≥ (\d+)/g,
      (_, id: string, n: string) =>
        `« ${criterionLabel(id)} » noté ${n}/100 ou plus au prochain audit`,
    )
    .replace(
      /Critère ([A-Z]+_\d{3})/g,
      (_, id: string) => `« ${criterionLabel(id)} »`,
    );
}

const GRID_NOTES = new Set(
  CORE_SCORING.specs
    .map((s) => s.note)
    .filter((n): n is string => typeof n === "string"),
);

/** Justification d'un critère : la grille de notation recopiée par d'anciens audits n'est pas une observation. */
export const readableJustification = (text: string | null): string | null =>
  text === null || GRID_NOTES.has(text) ? null : text;

/** Provenance d'une source : période et dates en français, pluriel accordé. */
export function readableProvenance(text: string): string {
  return text
    .replace(
      new RegExp(`${ISO} → ${ISO}`, "g"),
      (_, a: string, b: string) => `du ${frDate(a)} au ${frDate(b)}`,
    )
    .replace(new RegExp(`\\b${ISO}\\b`, "g"), (_, a: string) => frDate(a))
    .replace(
      /\b(\d+) publication\(s\)/g,
      (_, n: string) => `${n} publication${Number(n) > 1 ? "s" : ""}`,
    );
}

/** Recommandations déjà triées : un même constat n'apparaît qu'une fois (la plus prioritaire est gardée). */
export function withoutDuplicates<T extends { readonly observation: string }>(
  sorted: readonly T[],
): T[] {
  const seen = new Set<string>();
  return sorted.filter((r) => {
    const key = r.observation.trim().toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

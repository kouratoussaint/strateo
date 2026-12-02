import { describe, expect, it } from "vitest";
import { runCoreAudit, type AuditData } from "../src/index.ts";
import { framework, readJson } from "./helpers.ts";

/**
 * Recommandations « donnée à fournir » justes (ADR-0054) : publications complètes et statistiques fournies, sans
 * objectifs chiffrés. Avant : « Publications non fournies », « Statistiques non fournies » et « Liste des publications
 * incomplète » s'affichaient quand même. Parité Dart (missing_data_test.dart).
 */
describe("données fournies : aucune recommandation ne prétend le contraire", () => {
  it("cas 26 du corpus (audit complet, liste complète, statistiques) sans objectifs", () => {
    const cases = readJson<{ cases: { id: number; data: AuditData }[] }>(
      "tests/fixtures/audit/parity-corpus.json",
    ).cases;
    const data = {
      ...(cases.find((c) => c.id === 26) as { data: AuditData }).data,
      objectives: undefined,
    } as unknown as AuditData;
    const r = runCoreAudit(framework, data);
    const titles = r.recommendations.recommendations.map((x) => x.title);
    expect(r.facts["content.posts_analyzed"]).toBeDefined();
    expect(titles).not.toContain("Publications non fournies");
    expect(titles).not.toContain("Statistiques non fournies");
    expect(titles).not.toContain("Liste des publications incomplète");
    // L'engagement n'est pas noté faute d'objectif : c'est ce qui est dit.
    expect(
      r.criteria.find((c) => c.criterionId === "ENGAGEMENT_001")?.status,
    ).toBe("unavailable");
    expect(titles).toContain("Objectif d’engagement non indiqué");
    // Indicateurs lisibles : aucun code interne de critère.
    for (const x of r.recommendations.recommendations)
      expect(x.kpi ?? "").not.toMatch(/[A-Z]+_\d{3}/);
  });
});

describe("critère non disponible : faits de la grille non fournis (ADR-0054)", () => {
  it("audit vide : faits du nom manquants pour PROFILE_001 ; rien de manquant pour un critère noté", () => {
    const r = runCoreAudit(framework, {
      type: "full",
      platform: "Instagram",
      sector: null,
      period: { start: "2026-11-01", end: "2026-11-30" },
    } as unknown as AuditData);
    const c = (id: string) => r.criteria.find((x) => x.criterionId === id)!;
    expect(c("PROFILE_001").status).toBe("unavailable");
    expect(c("PROFILE_001").missing).toEqual([
      "profile.name_present",
      "profile.name_matches_brand",
    ]);
    expect(
      r.criteria
        .filter((x) => x.status !== "unavailable")
        .every((x) => x.missing.length === 0),
    ).toBe(true);
  });
});

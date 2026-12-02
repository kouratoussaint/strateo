import { CORE_SCORING } from "@strateo/audit-engine";
import { describe, expect, it } from "vitest";
import { criterionLabel } from "./framework";
import {
  readableJustification,
  readableKpi,
  readableProvenance,
  withoutDuplicates,
} from "./readable";

describe("audits enregistrés rendus lisibles (ADR-0054)", () => {
  it("indicateur : plus aucun code de critère", () => {
    const label = criterionLabel("COMMERCE_008");
    expect(readableKpi("Critère COMMERCE_008 ≥ 75")).toBe(
      `« ${label} » noté 75/100 ou plus au prochain audit`,
    );
    expect(readableKpi("Critère COMMERCE_008 évalué au prochain audit")).toBe(
      `« ${label} » évalué au prochain audit`,
    );
    expect(readableKpi("Taux d’engagement d’au moins 2 %")).toBe(
      "Taux d’engagement d’au moins 2 %",
    );
    expect(readableKpi(null)).toBeNull();
  });

  it("justification : la grille de notation recopiée disparaît, une observation reste", () => {
    const grid = CORE_SCORING.specs.find((s) => s.note)?.note ?? "";
    expect(grid).not.toBe("");
    expect(readableJustification(grid)).toBeNull();
    expect(readableJustification("Biographie présente : oui")).toBe(
      "Biographie présente : oui",
    );
    expect(readableJustification(null)).toBeNull();
  });

  it("provenance : dates en français et pluriel accordé", () => {
    expect(
      readableProvenance(
        "Statistiques du compte Instagram, 2026-11-01 → 2026-11-30 (saisie)",
      ),
    ).toBe(
      "Statistiques du compte Instagram, du 1 novembre 2026 au 30 novembre 2026 (saisie)",
    );
    expect(
      readableProvenance(
        "14 publication(s) TikTok, liste complète de la période",
      ),
    ).toBe("14 publications TikTok, liste complète de la période");
    expect(readableProvenance("1 publication(s) TikTok")).toBe(
      "1 publication TikTok",
    );
    expect(readableProvenance("Publication du 2026-11-03")).toBe(
      "Publication du 3 novembre 2026",
    );
  });

  it("constats en double : le premier (le plus prioritaire) est gardé", () => {
    const list = [
      { id: "a", observation: "Hashtags trop nombreux" },
      { id: "b", observation: "Confiance à renforcer" },
      { id: "c", observation: "hashtags trop nombreux " },
    ];
    expect(withoutDuplicates(list).map((r) => r.id)).toEqual(["a", "b"]);
  });
});

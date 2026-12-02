import { describe, expect, it } from 'vitest';
import { applyAccountImport, editedAccount, emptyDraft, toAuditData, type AuditDraft } from '../audit/draft';
import { guessAccountMapping, rowsToAccountStats } from './account';
import { parseCsv } from './csv';

/** Série quotidienne : une ligne par jour du `from` au `to` (AAAA-MM-JJ), abonnés croissants, 10 interactions par jour. */
function series(from: string, to: string, edit: (date: string, row: string[]) => string[] | null = (_d, r) => r): string {
  const lines = ['Date;Abonnés;Interactions;Portée'];
  let followers = 1000;
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86_400_000) {
    const date = new Date(t).toISOString().slice(0, 10);
    const [y, m, d] = date.split('-');
    const row = edit(date, [`${d}/${m}/${y}`, String(followers), '10', '500']);
    if (row) lines.push(row.join(';'));
    followers += 5;
  }
  return lines.join('\n');
}

const read = (csv: string, periodStart = '2026-11-01', periodEnd = '2026-11-30') => {
  const table = parseCsv(csv);
  return rowsToAccountStats(table, guessAccountMapping(table.headers), { order: 'dmy', periodStart, periodEnd });
};

describe('statistiques du compte importées', () => {
  it('correspondance proposée (français, anglais) ; la portée n’est pas proposée', () => {
    expect(guessAccountMapping(['Date', 'Abonnés', 'Interactions', 'Portée'])).toEqual({ date: 0, followers: 1, interactions: 2 });
    expect(guessAccountMapping(['Day', 'Lifetime followers', 'Engagements'])).toEqual({ date: 0, followers: 1, interactions: 2 });
    expect(guessAccountMapping(['Jour', 'Total abonnés (lifetime)', 'Reach'])).toEqual({ date: 0, followers: 1, interactions: null });
  });

  it('série complète avec la veille : début = veille, fin = dernier jour, interactions = somme des 30 jours', () => {
    const r = read(series('2026-10-31', '2026-11-30'));
    expect(r.followersStart).toEqual({ value: 1000, basis: 'total du 31/10/2026, veille du début' });
    expect(r.followersEnd).toEqual({ value: 1150, basis: 'total du 30/11/2026, dernier jour' });
    expect(r.interactions).toEqual({ value: 300, basis: 'somme des 30 jours de la période' });
    expect([r.daysCovered, r.periodDays]).toEqual([30, 30]);
  });

  it('sans la veille : premier jour ; jour manquant : interactions N/D (aucune somme partielle) ; fin absente : N/D', () => {
    const r = read(series('2026-11-01', '2026-11-29', (d, row) => (d === '2026-11-10' ? null : row)));
    expect(r.followersStart).toEqual({ value: 1000, basis: 'total du 01/11/2026, premier jour' });
    expect(r.followersEnd).toEqual({ value: null, reason: 'aucun total lisible au 30/11/2026' });
    expect(r.interactions).toEqual({ value: null, reason: '2 jour(s) de la période sans valeur lisible : total non calculé' });
    expect(r.daysCovered).toBe(28);
  });

  it('valeur illisible signalée et jamais lue comme 0 ; date en double écartée', () => {
    const r = read(
      series('2026-11-01', '2026-11-30', (d, row) => (d === '2026-11-30' ? [row[0] as string, '1,234', '10', '0'] : d === '2026-11-05' ? [row[0] as string, row[1] as string, 'dix', '0'] : row)) +
        '\n01/11/2026;999;10;0',
    );
    expect(r.followersEnd.value).toBeNull();
    expect(r.followersStart).toEqual({ value: null, reason: 'aucun total lisible au 01/11/2026 ni la veille' });
    expect(r.interactions.value).toBeNull();
    expect(r.duplicates).toBe(1);
    expect(r.issues.map((i) => [i.row, i.field, i.value])).toEqual([
      [6, 'interactions', 'dix'],
      [31, 'followers', '1,234'],
    ]);
  });

  it('dans la saisie : source « export » si tout en vient, « saisie » si des valeurs sont gardées ; modification après coup', () => {
    const base: AuditDraft = { ...emptyDraft({ type: 'full', platform: 'Instagram', periodStart: '2026-11-01', periodEnd: '2026-11-30' }), attested: true };
    const label = 'export « stats.csv », empreinte SHA-256 0123456789ab';
    const pure = applyAccountImport(base, { followersStart: 1000, followersEnd: 1150, interactions: 300 }, label);
    expect(pure.account).toMatchObject({ enabled: true, source: 'export', followersStart: '1000', followersEnd: '1150', interactions: '300', reach: '', importLabel: label });
    const ctx = { sector: 'mode', timezone: 'Africa/Ouagadougou', newId: () => crypto.randomUUID(), nowIso: '2026-12-02T10:00:00.000Z' };
    expect(toAuditData(pure, ctx).sources.map((s) => s.provenance)).toContain(
      `Statistiques du compte Instagram, 2026-11-01 → 2026-11-30 (export) (${label})`,
    );
    const withReach = applyAccountImport({ ...base, account: { ...base.account, reach: '9 000' } }, { followersEnd: 1150 }, label);
    expect(withReach.account).toMatchObject({ source: 'manual_entry', importLabel: `${label}, complété à la saisie`, reach: '9 000' });
    const edited = editedAccount(pure.account);
    expect(edited).toMatchObject({ source: 'manual_entry', importLabel: `${label}, puis modifié à la saisie` });
    expect(editedAccount(base.account)).toBe(base.account);
  });
});

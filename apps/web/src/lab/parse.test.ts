import { describe, expect, it } from 'vitest';
import { parseCount, parseDecimal, parseFormat, parseList, parseLocalDateTime, parsePosts, splitCaptions, toUtcMs } from './parse';

describe('splitCaptions', () => {
  it('sépare sur les lignes « --- » et ignore les segments vides', () => {
    expect(splitCaptions('Première\nsur deux lignes\n---\nDeuxième\n  ---  \n\n---\n')).toEqual([
      'Première\nsur deux lignes',
      'Deuxième',
    ]);
  });

  it('ne coupe pas un tiret dans le texte', () => {
    expect(splitCaptions('Promo -20 % --- ce week-end')).toEqual(['Promo -20 % --- ce week-end']);
  });

  it('renvoie une liste vide pour un texte blanc', () => {
    expect(splitCaptions('  \n \n')).toEqual([]);
  });
});

describe('parseList', () => {
  it('accepte virgules, points-virgules et retours à la ligne', () => {
    expect(parseList(' poulet braisé, livraison;\n Ouaga 2000 ,, ')).toEqual(['poulet braisé', 'livraison', 'Ouaga 2000']);
  });
});

describe('parseDecimal', () => {
  it('lit les nombres à la française et à point', () => {
    expect(parseDecimal('12,5')).toEqual({ value: 12.5, error: null });
    expect(parseDecimal('1 200')).toEqual({ value: 1200, error: null });
    expect(parseDecimal('1 200,75')).toEqual({ value: 1200.75, error: null });
    expect(parseDecimal('-3.25')).toEqual({ value: -3.25, error: null });
  });

  it('vide = N/D (null), jamais 0', () => {
    expect(parseDecimal('   ')).toEqual({ value: null, error: null });
  });

  it('refuse le texte et les séparateurs multiples', () => {
    expect(parseDecimal('douze').error).not.toBeNull();
    expect(parseDecimal('1,2,3').error).not.toBeNull();
    expect(parseDecimal('12 %').error).not.toBeNull();
  });
});

describe('parseCount', () => {
  it('accepte les entiers positifs, refuse décimales et négatifs', () => {
    expect(parseCount('2 100')).toEqual({ value: 2100, error: null });
    expect(parseCount('')).toEqual({ value: null, error: null });
    expect(parseCount('12,5').error).not.toBeNull();
    expect(parseCount('-4').error).not.toBeNull();
  });
});

describe('parseFormat', () => {
  it('reconnaît les noms français et anglais, sans tenir compte des accents ni de la casse', () => {
    expect(parseFormat('Vidéo')).toBe('video');
    expect(parseFormat('CARROUSEL')).toBe('carousel');
    expect(parseFormat('Reels')).toBe('reel');
    expect(parseFormat('texte')).toBe('text');
    expect(parseFormat('gif')).toBeNull();
    expect(parseFormat('')).toBeNull();
  });
});

describe('dates', () => {
  it('lit AAAA-MM-JJ et JJ/MM/AAAA, heure facultative', () => {
    expect(parseLocalDateTime('2026-11-03 18:30')).toEqual({ year: 2026, month: 11, day: 3, hour: 18, minute: 30 });
    expect(parseLocalDateTime('05/11/2026')).toEqual({ year: 2026, month: 11, day: 5, hour: null, minute: null });
    expect(parseLocalDateTime('05/11/2026 7h05')).toEqual({ year: 2026, month: 11, day: 5, hour: 7, minute: 5 });
  });

  it('refuse les dates et heures inexistantes', () => {
    expect(parseLocalDateTime('2026-02-29')).toBeNull();
    expect(parseLocalDateTime('31/04/2026')).toBeNull();
    expect(parseLocalDateTime('2026-11-03 24:00')).toBeNull();
    expect(parseLocalDateTime('2026-11-03 10:60')).toBeNull();
    expect(parseLocalDateTime('hier')).toBeNull();
  });

  it('convertit l’heure locale de l’espace en UTC', () => {
    const t = parseLocalDateTime('2026-11-03 01:30');
    if (t === null) throw new Error('date attendue');
    expect(toUtcMs(t, 0)).toBe(Date.UTC(2026, 10, 3, 1, 30));
    // UTC+1 : 01:30 locale = 00:30 UTC.
    expect(toUtcMs(t, 60)).toBe(Date.UTC(2026, 10, 3, 0, 30));
  });
});

describe('parsePosts', () => {
  it('lit les publications, ignore en-tête, lignes vides et commentaires', () => {
    const r = parsePosts(
      [
        'date;format;réactions;commentaires;partages;enregistrements;portée',
        '# exemple',
        '2026-11-03 18:30;image;120;14;3;5;2 100',
        '',
        '05/11/2026;Reel;340;22;9;;5400',
        ';texte',
      ].join('\n'),
    );
    expect(r.errors).toEqual([]);
    expect(r.allTimed).toBe(false);
    expect(r.posts).toEqual([
      {
        id: 'ligne-3',
        publishedAtMs: Date.UTC(2026, 10, 3, 18, 30),
        format: 'image',
        metrics: { reactions: 120, comments: 14, shares: 3, saves: 5, reach: 2100 },
      },
      {
        id: 'ligne-5',
        publishedAtMs: Date.UTC(2026, 10, 5),
        format: 'reel',
        metrics: { reactions: 340, comments: 22, shares: 9, saves: null, reach: 5400 },
      },
      {
        id: 'ligne-6',
        publishedAtMs: null,
        format: 'text',
        metrics: { reactions: null, comments: null, shares: null, saves: null, reach: null },
      },
    ]);
  });

  it('accepte la tabulation et la virgule comme séparateurs', () => {
    const r = parsePosts('2026-11-03 10:00\tvideo\t5\n2026-11-04 11:00,lien,7');
    expect(r.errors).toEqual([]);
    expect(r.allTimed).toBe(true);
    expect(r.posts.map((p) => [p.format, p.metrics?.reactions])).toEqual([
      ['video', 5],
      ['link', 7],
    ]);
  });

  it('signale chaque ligne fautive avec son numéro, sans l’ignorer en silence', () => {
    const r = parsePosts(['2026-13-01;image', '2026-11-03;gif', '2026-11-03;image;douze', '2026-11-03;image;1;2;3;4;5;6'].join('\n'));
    expect(r.posts).toEqual([]);
    expect(r.errors.map((e) => e.line)).toEqual([1, 2, 3, 4]);
    expect(r.errors.map((e) => e.message)).toEqual([
      expect.stringMatching(/Date invalide/),
      expect.stringMatching(/Format « gif » inconnu/),
      expect.stringMatching(/réactions/),
      expect.stringMatching(/8 colonnes/),
    ]);
  });
});

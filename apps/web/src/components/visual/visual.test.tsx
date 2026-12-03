import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { scoreTrend } from '../../pages/WorkspacePage';
import type { AuditSummary } from '../../data/audits';
import { canonicalPlatform, initials, ScoreRing, SocialIcon, toneForScore, WorkspaceAvatar } from '.';

const audit = (id: string, score: number | null, status: AuditSummary['status'] = 'completed'): AuditSummary => ({
  id,
  workspaceId: 'w',
  type: 'full',
  platform: 'Instagram',
  periodStart: '2026-11-01',
  periodEnd: '2026-11-30',
  status,
  completedAt: '2026-12-01T00:00:00Z',
  scoreStatus: score === null ? 'insufficient_coverage' : 'complete',
  globalScore: score,
  coverage: 80,
});

describe('éléments visuels (ADR-0055)', () => {
  it('initiales : avant le tiret descriptif, deux lettres au plus', () => {
    expect(initials('Maison Lysa — pagnes tissés de Ouagadougou')).toBe('ML');
    expect(initials('Faso Style')).toBe('FS');
    expect(initials('élan')).toBe('É');
  });

  it('avatar décoratif ; logo du kit s’il existe', () => {
    const { container } = render(<WorkspaceAvatar name="Faso Style" logoSrc="data:image/png;base64,AAAA" />);
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelector('img')).toHaveAttribute('alt', '');
  });

  it('anneau : N/D jamais affiché comme 0, annoncé en texte ; décoratif si la valeur est écrite à côté', () => {
    render(<ScoreRing score={null} />);
    expect(screen.getByRole('img', { name: 'Score non disponible' })).toHaveTextContent('N/D');
    render(<ScoreRing score={64.4} />);
    expect(screen.getByRole('img', { name: 'Score 64 sur 100' })).toBeInTheDocument();
    const { container } = render(<ScoreRing score={80} decorative />);
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
    expect(toneForScore(null)).toBeNull();
    expect(toneForScore(90)).toBe('mint');
  });

  it('pastilles des réseaux : nom canonique, annoncées seulement sur demande', () => {
    expect(canonicalPlatform('instagram')).toBe('Instagram');
    expect(canonicalPlatform('Autre')).toBe('Autre');
    render(<SocialIcon platform="tiktok" label />);
    expect(screen.getByRole('img', { name: 'TikTok' })).toBeInTheDocument();
    const { container } = render(<SocialIcon platform="LinkedIn" />);
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
    expect(container).toHaveTextContent('in');
  });

  it('évolution du score : deux scores publiés nécessaires, jamais d’écart inventé', () => {
    expect(scoreTrend([])).toBeNull();
    expect(scoreTrend([audit('a', null)])).toBeNull();
    expect(scoreTrend([audit('b', 64)])).toEqual({ latest: audit('b', 64), delta: null });
    expect(scoreTrend([audit('c', 64), audit('x', null), audit('d', 52)])?.delta).toBe(12);
    expect(scoreTrend([audit('e', 70, 'in_progress' as AuditSummary['status']), audit('f', 60)])?.latest.id).toBe('f');
  });
});

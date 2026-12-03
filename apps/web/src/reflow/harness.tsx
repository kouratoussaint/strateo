import '@fontsource-variable/inter';
import '../styles/global.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { App } from '../App';
import { fakeServices, onboard } from '../test/fakes';

/**
 * Banc d'essai de la mise en page (phase 10, WCAG 1.4.10) : l'application complète avec les doubles de test, à
 * l'adresse `?route=` et dans la situation `?situation=` (déconnecté, nouveau compte, entreprise, SMM, administrateur).
 * Servi par le serveur de développement seulement (reflow/index.html) : jamais dans le build de production.
 */
const params = new URLSearchParams(window.location.search);
const route = params.get('route') ?? '/';
const situation = params.get('situation') ?? 'entreprise';

const ctx = fakeServices();
const account = ctx.auth.addAccount('awa@exemple.bf', 'Motdepasse1', { displayName: 'Awa Ouédraogo' });
const recs = [
  {
    criterion_id: 'P01',
    rule_id: 'R1',
    observation: 'Bio sans appel à l’action ni moyen de contact visible',
    action: 'Ajouter un lien WhatsApp et une phrase d’appel à l’action à la bio',
    priority: 80,
    priority_level: 'high',
    effort: 'low',
    kpi: 'Clics sur le lien',
  },
  {
    criterion_id: 'P02',
    rule_id: 'R2',
    observation: 'Photo de profil absente',
    action: 'Ajouter le logo en photo de profil',
    priority: 95,
    priority_level: 'very_high',
    effort: 'low',
    kpi: null,
  },
];

if (situation !== 'deconnecte' && situation !== 'nouveau') {
  onboard(ctx, account, situation === 'smm' ? 'smm' : 'business', {
    id: 'ws-1',
    name: 'Maison Lysa — pagnes tissés de Ouagadougou',
    objectives: [
      {
        id: 'o1',
        objective: 'Recevoir plus de commandes sur WhatsApp chaque semaine',
        metric: 'Commandes reçues sur WhatsApp',
        target: 25,
        deadline: '2027-03-31',
        status: 'active',
      },
      { id: 'o2', objective: 'Faire connaître la nouvelle collection', metric: null, target: null, deadline: null, status: 'achieved' },
    ],
    socials: [
      {
        id: 's1',
        platform: 'Instagram',
        profileUrl: 'https://www.instagram.com/maison.lysa.ouagadougou/',
        handle: '@maison.lysa.ouagadougou',
      },
    ],
  });
  ctx.audits.seed('audit-1', 'ws-1', recs);
  // Démonstration visuelle (ADR-0055) : un audit complet noté et son prédécesseur, données fictives du banc d'essai.
  const dim = (id: string, score: number | null, coverage: number | null) => ({
    dimension_id: id,
    weight: 1,
    excluded: false,
    score,
    coverage,
    evaluated_count: score === null ? 0 : 3,
    unavailable_count: score === null ? 3 : 1,
    not_applicable_count: 0,
  });
  const crit = (id: string, score: number | null, justification: string) => ({
    criterion_id: id,
    status: score === null ? 'unavailable' : 'evaluated',
    score,
    method: 'algorithmic',
    justification,
    evidence_ids: [],
  });
  const rec = (criterion: string, observation: string, action: string, level: string, priority: number, effort = 'low') => ({
    criterion_id: criterion,
    rule_id: `DEMO_${criterion}`,
    observation,
    action,
    priority,
    priority_level: level,
    effort,
    kpi: null,
    basis: 'criterion',
  });
  ctx.audits.seed('audit-0', 'ws-1', [], {
    type: 'full',
    platform: 'Instagram',
    period_start: '2026-09-01',
    period_end: '2026-09-30',
    completed_at: '2026-10-02T10:00:00Z',
    score: { status: 'complete', global_score: 52, coverage: 78, weights_source: 'default', engine_version: 'demo' },
  });
  ctx.audits.seed(
    'audit-2',
    'ws-1',
    [
      rec('VISUAL_001', 'Couleurs hors de la charte sur 5 visuels', 'Reprendre la palette du kit de marque sur chaque visuel', 'high', 82),
      rec('REGULARITY_001', 'Publication irrégulière', 'Publier 3 contenus par semaine, les mêmes jours', 'high', 78, 'medium'),
      rec('COMMERCE_001', 'Peu d’appels à l’action', 'Terminer chaque publication par une invitation à commander', 'medium', 60),
      rec('CONTENT_002', 'Légendes trop longues', 'Garder l’essentiel dans les deux premières lignes', 'low', 35),
    ],
    {
      type: 'full',
      platform: 'Instagram',
      period_start: '2026-11-01',
      period_end: '2026-11-30',
      completed_at: '2026-12-02T10:00:00Z',
      score: { status: 'complete', global_score: 64, coverage: 86, reliability: 0.82, weights_source: 'default', engine_version: 'demo' },
      dimensions: [dim('profile', 72, 100), dim('visual', 58, 90), dim('content', 61, 85), dim('engagement', 67, 80), dim('regularity', 49, 100), dim('commerce', 45, 75)],
      criteria: [
        crit('PROFILE_001', 100, 'Nom commercial présent : oui · Identique au nom de marque : oui'),
        crit('VISUAL_001', 40, 'Part des visuels aux couleurs de la charte : 58 %'),
        crit('ENGAGEMENT_002', 70, 'Réactions par publication : 34'),
        crit('SERVICE_002', null, 'Données manquantes pour le noter : « Taux de réponse aux messages ».'),
      ],
    },
  );
  ctx.brand.kits.set('ws-1', { brandName: 'Maison Lysa', palette: ['#041B3D', '#FFFFFF', '#E8A33D'], fonts: ['Inter', 'Playfair Display'], notes: 'Ton chaleureux.', logo: null });
  ctx.notifications.add(account.id, {
    type: 'task_due',
    title: 'Tâche à faire avant demain : ajouter le logo en photo de profil',
    body: 'Plan d’action de Maison Lysa',
    workspaceId: 'ws-1',
  });
  ctx.notifications.add(account.id, { type: 'sync_completed', title: 'Audit envoyé', workspaceId: 'ws-1' });
  if (situation === 'admin') ctx.admin.admins.add(account.id);
}
if (situation !== 'deconnecte') ctx.auth.signInAs(account);

const container = document.getElementById('root');
if (!container) throw new Error('Élément #root introuvable');
createRoot(container).render(
  <StrictMode>
    <MemoryRouter initialEntries={[route]}>
      <App services={ctx.services} />
    </MemoryRouter>
  </StrictMode>,
);

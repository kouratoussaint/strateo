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

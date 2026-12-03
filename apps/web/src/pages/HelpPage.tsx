import { LifeBuoy } from 'lucide-react';
import { IconTile } from '../components/visual';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Card } from '../components/ui';
import { usePageTitle } from '../hooks/usePageTitle';

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <Card className="flex flex-col gap-3 p-6">
      <h2 id={id} className="text-h3 font-semibold text-fg">
        {title}
      </h2>
      <div className="flex flex-col gap-2 text-fg">{children}</div>
    </Card>
  );
}

const link = 'font-medium text-primary-fg underline underline-offset-4';

/**
 * Aide : fonctionnement réel de Stratéo (audit, score, conseils, hors connexion, données). Uniquement ce que
 * l'application fait aujourd'hui ; aucune fonction à venir n'y est annoncée.
 */
export function HelpPage() {
  usePageTitle('Aide');
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="flex items-center gap-3 text-h1 font-bold text-fg">
          <IconTile icon={LifeBuoy} tone="blue" size="lg" />
          Aide
        </h1>
        <p className="text-fg-muted">Comment Stratéo analyse vos réseaux sociaux, et ce que veulent dire ses résultats.</p>
      </div>

      <nav aria-label="Sommaire de l’aide">
        <ul className="flex flex-wrap gap-x-4 gap-y-2 text-secondary">
          <li>
            <a className={link} href="#aide-audit">
              Réaliser un audit
            </a>
          </li>
          <li>
            <a className={link} href="#aide-score">
              Le Stratéo Score
            </a>
          </li>
          <li>
            <a className={link} href="#aide-conseils">
              Conseils et plan d’action
            </a>
          </li>
          <li>
            <a className={link} href="#aide-hors-connexion">
              Sans connexion
            </a>
          </li>
          <li>
            <a className={link} href="#aide-donnees">
              Vos données
            </a>
          </li>
        </ul>
      </nav>

      <Section id="aide-audit" title="Réaliser un audit">
        <p>
          Un audit porte sur un espace (votre activité, ou celle d’un client), un réseau et une période. Choisissez le type d’audit : complet, profil,
          visuels, textes et légendes, performances, publicité créative ou prospect.
        </p>
        <p>
          Les données viennent de vous : saisie guidée, export CSV ou Excel de vos publications ou des statistiques du compte, textes d’un PDF ou
          d’une capture d’écran (texte des captures et des PDF scannés reconnu sur l’appareil, à vérifier), images publiées. Stratéo ne se connecte
          pas à vos comptes et ne vous demande jamais le mot de passe d’un réseau social.
        </p>
        <p>
          Audit automatique (YouTube pour l’instant) : tapez le nom du profil, son @nom ou son adresse, choisissez-le parmi les résultats ; ses
          données publiques (profil, abonnés, vidéos de la période) sont lues par l’API officielle du réseau puis préparées pour l’audit. Un nombre
          masqué par le profil reste non disponible (N/D). Le nombre de recherches par jour est limité.
        </p>
        <p>
          Avant l’analyse, vous vérifiez ce qui a été lu ou saisi. L’analyse (Stratéo Core) se fait sur votre appareil, sans intelligence artificielle
          ; seuls les résultats sont enregistrés.
        </p>
      </Section>

      <Section id="aide-score" title="Le Stratéo Score">
        <p>
          Le score va de 0 à 100. Il résume 80 critères répartis en 8 dimensions pondérées : profil, visuel, contenu, engagement, régularité,
          commerce, référencement et service client. Il ne mesure que ce que vos données permettent d’observer ; il ne garantit ni ventes ni
          résultats.
        </p>
        <dl className="flex flex-col gap-2">
          <div>
            <dt className="font-semibold">N/D (non disponible)</dt>
            <dd className="text-fg-muted">La donnée manque. Le critère n’est jamais compté comme 0 ; il réduit la couverture.</dd>
          </div>
          <div>
            <dt className="font-semibold">N/A (non applicable)</dt>
            <dd className="text-fg-muted">Le critère ne concerne pas cet audit ou ce réseau ; il est retiré du calcul.</dd>
          </div>
          <div>
            <dt className="font-semibold">Couverture</dt>
            <dd className="text-fg-muted">
              Part des critères applicables qui ont pu être évalués. Sous 40 %, le score n’est pas publié ; sous 80 %, il est signalé comme partiel.
            </dd>
          </div>
          <div>
            <dt className="font-semibold">Niveaux</dt>
            <dd className="text-fg-muted">90 et plus : excellent ; 80 : très bon ; 65 : bon ; 50 : à améliorer ; en dessous : insuffisant.</dd>
          </div>
          <div>
            <dt className="font-semibold">Fiabilité</dt>
            <dd className="text-fg-muted">
              Indication de la solidité des sources (un export pèse plus qu’une saisie). C’est une convention, pas une probabilité.
            </dd>
          </div>
        </dl>
        <p>
          Deux audits ne se comparent que sur le même réseau, la même méthode et des périodes de durée comparable ; la comparaison porte sur les
          critères évalués dans les deux.
        </p>
      </Section>

      <Section id="aide-conseils" title="Conseils et plan d’action">
        <p>
          Chaque conseil part d’un constat tiré de vos données et précise l’action, l’effort, un coût indicatif et l’indicateur à suivre. Sa priorité
          combine l’impact, l’urgence, la facilité et le coût. La page{' '}
          <Link className={link} to="/conseils">
            Conseils
          </Link>{' '}
          réunit ceux du dernier audit de chaque espace.
        </p>
        <p>
          Depuis le résultat d’un audit, retenez les conseils à suivre : ils deviennent un plan d’action sur 30 jours, avec des tâches datées dont
          vous suivez l’avancement. Le rapport PDF reprend le score, ses limites, les conseils et le plan.
        </p>
      </Section>

      <Section id="aide-hors-connexion" title="Sans connexion">
        <p>
          Les données déjà consultées restent lisibles sur l’appareil. Un audit, un plan d’action ou l’état d’une tâche enregistrés sans réseau sont
          gardés sur l’appareil et envoyés au retour de la connexion, sans doublon. Les autres modifications demandent une connexion.
        </p>
      </Section>

      <Section id="aide-donnees" title="Vos données">
        <p>
          Chaque espace est isolé : seules les personnes qui y ont accès voient ses audits. Depuis votre{' '}
          <Link className={link} to="/profil">
            profil
          </Link>
          , vous pouvez exporter vos données ou supprimer votre compte ; un espace se supprime depuis sa fiche. Les règles complètes sont dans la page{' '}
          <Link className={link} to="/confidentialite">
            Confidentialité
          </Link>
          .
        </p>
      </Section>
    </div>
  );
}

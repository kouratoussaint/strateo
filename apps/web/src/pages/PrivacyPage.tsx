import type { ReactNode } from 'react';
import { usePageTitle } from '../hooks/usePageTitle';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-h3 font-semibold text-fg">{title}</h2>
      <div className="flex flex-col gap-2 text-fg-muted">{children}</div>
    </section>
  );
}

/**
 * Règles de confidentialité de la version de test : uniquement ce que l'application fait réellement.
 * Une version validée juridiquement (obligations locales) est requise avant la bêta publique.
 */
export function PrivacyPage() {
  usePageTitle('Confidentialité');
  return (
    <main id="contenu" tabIndex={-1} className="mx-auto flex max-w-3xl flex-col gap-6 p-(--st-screen-margin) py-10">
      <a href="/" className="text-secondary text-primary-fg underline underline-offset-4">
        ← Retour
      </a>
      <h1 className="text-h1 font-bold text-fg">Confidentialité et utilisation</h1>
      <p className="text-secondary text-fg-muted">Version de test. Ce texte décrit le fonctionnement actuel de l’application.</p>
      <Section title="Données de votre compte">
        <p>Adresse e-mail, nom affiché et préférences. Le mot de passe est géré par le service d’authentification et n’est jamais stocké en clair.</p>
      </Section>
      <Section title="Réseaux sociaux">
        <p>
          Stratéo ne vous demande jamais le mot de passe d’un réseau social. Les audits reposent sur les données que vous saisissez ou importez, et
          sur l’adresse publique d’un profil.
        </p>
      </Section>
      <Section title="Hébergement et isolation">
        <p>
          Les données sont enregistrées dans une base PostgreSQL hébergée par Supabase, dans l’Union européenne. Chaque espace (entreprise, créateur,
          client ou prospect) est isolé : seules les personnes qui en sont membres peuvent y accéder. Les logos que vous ajoutez (kit de marque d’un
          espace, logo de vos rapports) sont réduits et nettoyés sur votre appareil avant l’envoi (métadonnées supprimées, dont une éventuelle
          position), puis supprimés avec l’espace ou le compte.
        </p>
      </Section>
      <Section title="Intelligence artificielle">
        <p>
          L’analyse repose par défaut sur le moteur Stratéo Core, qui fonctionne sans service d’IA externe. Aucune donnée n’est transmise à un
          fournisseur d’IA sans votre consentement explicite.
        </p>
      </Section>
      <Section title="Recherche d’un profil">
        <p>
          Quand vous recherchez un profil YouTube, votre recherche (ou l’identifiant de la chaîne choisie) passe par le serveur de Stratéo, qui
          interroge l’API officielle de YouTube (Google) avec la clé de Stratéo ; vous restez connecté sans transmettre aucun mot de passe. Seules des
          données publiques sont lues ; rien n’est conservé en dehors de l’audit que vous enregistrez. Un compteur quotidien de recherches est tenu
          par compte, sans le texte des recherches.
        </p>
      </Section>
      <Section title="Images et documents importés">
        <p>
          Les visuels, PDF et captures d’écran que vous importez dans un audit sont lus sur votre appareil. Le texte d’une capture ou des pages d’un
          PDF scanné est reconnu localement (Tesseract) ; ni l’image ni son texte ne sont envoyés : seuls les textes que vous retenez et vérifiez, les
          mesures et l’empreinte du fichier sont enregistrés avec l’audit. Le module de lecture est téléchargé depuis Stratéo au premier usage, puis
          gardé par le navigateur.
        </p>
      </Section>
      <Section title="Stockage dans ce navigateur">
        <p>
          Votre session de connexion et vos préférences (thème, confort) sont conservées dans ce navigateur. La déconnexion supprime la session de cet
          appareil. Les fichiers de l’application y sont aussi gardés pour l’ouvrir sans réseau ; ils ne contiennent aucune de vos données. Pour
          relire sans réseau ce que vous avez déjà consulté (profil, espaces, audits, plans d’action), une copie de ces données y est conservée sept
          jours au plus et supprimée à la déconnexion. Un audit enregistré hors connexion reste sur cet appareil jusqu’à son envoi ou son abandon.
        </p>
      </Section>
      <Section title="Résultats et recommandations">
        <p>
          Le Stratéo Score et les recommandations sont calculés à partir des données disponibles, avec leurs preuves et leurs limites. Ils ne
          garantissent ni ventes ni résultats.
        </p>
      </Section>
    </main>
  );
}

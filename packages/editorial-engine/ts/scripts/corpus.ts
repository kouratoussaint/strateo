import { analyzeText, analyzeTexts } from '../src/index.ts';
import { int, mulberry32, pick } from './random.ts';

export const PARITY_SEED = 20261201;
export const TEXT_CASES = 250;
export const SET_CASES = 30;

/** Fragments réalistes (français d'Afrique de l'Ouest, typographie variée) assemblés au hasard. */
const FRAGMENTS = [
  'Bonjour', 'à tous', 'Nouvelle collection', 'disponible', 'en boutique', 'Commandez', 'commandez vite', 'Réservez',
  'inscrivez‑vous', 'abonnez-vous', 'Lien en bio', 'Écrivez-nous', 'sur WhatsApp', 'Appelez le', '70 12 34 56',
  '+226 76 00 11 22', '0022670123456', '25.30.40.50', '01.12.2026', '15 000 FCFA', '5000F', '2.500 f cfa', '49,99 €',
  '-20%', '30 % de réduction', 'PROMO', 'Black Friday', 'livraison gratuite', 'Orange Money', 'paiement à la livraison',
  'Ouvert', 'du lundi au samedi', 'de 8h à 18h30', '7j/7', '24h/24', 'quartier Gounghin', 'Ouagadougou', 'Bobo-Dioulasso',
  'à côté de la pharmacie', '#Mode', '#mode', '#PagneFaso', '#2026', '#Faso_Danfani', '@amina.bf', '@1234',
  'contact@boutique.bf', 'https://boutique.bf/pagnes', 'www.exemple.com', 'wa.me/22670000000', 'bit.ly/abc',
  'satisfait ou remboursé', 'garantie 1 an', 'Merci', 'pour votre confiance', 'J’ai adoré', 'c’est génial',
  'AUJOURD\'HUI', 'Qualité', 'prix imbattable', '🔥', '😍', '👍🏽', '❤️', '👨‍👩‍👧', '🚚', 'Quelle couleur préférez-vous',
  'Dites-nous', 'votre avis', 'Formation', 'formations certifiantes', 'couture', 'broderie', 'pagne', 'pagnes',
  'tissu', 'modèle', 'Demandez un devis', 'Téléchargez l’application', 'Œuvre', 'Noël', 'ÉTÉ', 'naïf', 'Ça',
];
const SEPARATORS = [' ', ' ', ' ', ', ', '. ', ' ! ', ' ? ', '\n', '\n\n', ' ', ' !', ' - ', '… ', ' : '];
const KEYWORDS = ['pagne', 'Formation', 'couture traditionnelle', 'modèle', 'livraison', 'Ouagadougou', 'tissu'];

export function randomText(rand: () => number): string {
  const n = int(rand, 0, 25);
  let out = '';
  for (let i = 0; i < n; i++) out += pick(rand, FRAGMENTS) + pick(rand, SEPARATORS);
  return rand() < 0.3 ? out.toUpperCase() : out;
}

export function randomKeywords(rand: () => number): string[] {
  return KEYWORDS.filter(() => rand() < 0.4);
}

export function buildCorpus() {
  const rand = mulberry32(PARITY_SEED);
  const text = Array.from({ length: TEXT_CASES }, (_, id) => {
    const t = randomText(rand);
    const keywords = randomKeywords(rand);
    return { id, text: t, keywords, expected: analyzeText(t, { keywords }) };
  });
  const sets = Array.from({ length: SET_CASES }, (_, id) => {
    const texts = Array.from({ length: int(rand, 0, 12) }, () => (rand() < 0.15 ? '' : randomText(rand)));
    if (texts.length > 2 && rand() < 0.5) texts.push(texts[0]!);
    const keywords = randomKeywords(rand);
    const { items: _items, ...expected } = analyzeTexts(texts, { keywords });
    return { id, texts, keywords, expected };
  });
  return { generator: 'mulberry32', seed: PARITY_SEED, text, sets };
}

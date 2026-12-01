// GÉNÉRÉ par scripts/generate-lexicon.mjs depuis frameworks/editorial-lexicon.json — ne pas modifier à la main.

export const LEXICON_VERSION = "1.0.0";

export const FOLD: Readonly<Record<string, string>> = {
  "\u00e0": "a",
  "\u00e1": "a",
  "\u00e2": "a",
  "\u00e3": "a",
  "\u00e4": "a",
  "\u00e5": "a",
  "\u00e6": "ae",
  "\u00e7": "c",
  "\u00e8": "e",
  "\u00e9": "e",
  "\u00ea": "e",
  "\u00eb": "e",
  "\u00ec": "i",
  "\u00ed": "i",
  "\u00ee": "i",
  "\u00ef": "i",
  "\u00f1": "n",
  "\u00f2": "o",
  "\u00f3": "o",
  "\u00f4": "o",
  "\u00f5": "o",
  "\u00f6": "o",
  "\u0153": "oe",
  "\u00f9": "u",
  "\u00fa": "u",
  "\u00fb": "u",
  "\u00fc": "u",
  "\u00fd": "y",
  "\u00ff": "y",
  "\u2019": "'",
  "\u2018": "'",
  "\u02bc": "'",
  "`": "'",
  "\u2010": "-",
  "\u2011": "-",
  "\u2012": "-",
  "\u2013": "-",
  "\u2014": "-",
  "\u00a0": " ",
  "\u202f": " ",
  "\u2009": " ",
};

export const CTA_CATEGORIES = ["contact", "order", "booking", "signup", "visit", "engagement", "follow", "quote", "download"] as const;
export type CtaCategory = (typeof CTA_CATEGORIES)[number];

export const CTA: Readonly<Record<CtaCategory, readonly string[]>> = {
  contact: ["contactez", "contactez-nous", "contacte-nous", "contactez moi", "appelez", "appelez-nous", "appelle-nous", "ecrivez-nous", "ecris-nous", "ecrivez nous en prive", "envoyez-nous un message", "envoyez un message", "message prive", "en prive", "inbox", "dm", "whatsapp", "joignez-nous", "joignable", "contact us", "call now", "dm us"],
  order: ["commandez", "commandez maintenant", "commander", "passez commande", "passez vos commandes", "achetez", "acheter", "ajoutez au panier", "disponible a la commande", "precommandez", "precommande", "order now", "shop now", "buy now"],
  booking: ["reservez", "reservez maintenant", "reserver", "reservation", "prenez rendez-vous", "prendre rendez-vous", "rdv", "book now"],
  signup: ["inscrivez-vous", "inscris-toi", "s'inscrire", "inscription", "inscriptions ouvertes", "sign up", "register"],
  visit: ["cliquez", "cliquez ici", "lien en bio", "lien dans la bio", "lien en commentaire", "visitez", "rendez-vous sur", "en savoir plus", "decouvrez", "plus d'infos", "plus d'informations", "passez nous voir", "venez nous voir", "learn more", "link in bio"],
  engagement: ["commentez", "partagez", "likez", "aimez la page", "identifiez", "taguez", "dites-nous", "donnez votre avis", "votre avis", "repondez", "votez", "comment below", "share"],
  follow: ["abonnez-vous", "abonne-toi", "suivez-nous", "suis-nous", "rejoignez-nous", "rejoins-nous", "activez la cloche", "follow us", "subscribe"],
  quote: ["demandez un devis", "devis gratuit", "demandez votre devis", "sur devis", "get a quote"],
  download: ["telechargez", "telecharger", "telechargez l'application", "download"],
};

export const PROMOTION: readonly string[] = ["promo", "promos", "promotion", "promotions", "reduction", "reductions", "remise", "soldes", "offre speciale", "offre limitee", "offre exceptionnelle", "code promo", "black friday", "bon plan", "bons plans", "prix casse", "prix casses", "destockage", "liquidation", "2 pour 1", "deux pour un", "gratuit", "gratuite", "offert", "offerte", "cadeau", "discount"];

export const TRUST: readonly string[] = ["garantie", "garanti", "satisfait ou rembourse", "rembourse", "paiement a la livraison", "livraison gratuite", "avis clients", "avis client", "temoignage", "temoignages", "certifie", "certifiee", "agree", "agrement", "service apres-vente", "sav", "annees d'experience", "ans d'experience", "clients satisfaits", "references"];

export const PAYMENT_DELIVERY: readonly string[] = ["livraison", "livrons", "livree", "expedition", "retrait en boutique", "orange money", "moov money", "mobile money", "wave", "sank money", "paiement", "payer", "payable", "especes", "carte bancaire", "virement"];

export const OPENING_HOURS: readonly string[] = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche", "ouvert", "ouverte", "ouverture", "fermeture", "horaires", "horaire", "7j/7", "7 jours sur 7", "24h/24", "24 heures sur 24", "tous les jours", "jours feries"];

export const LOCATION: readonly string[] = ["quartier", "secteur", "rue", "avenue", "boulevard", "pres de", "a cote de", "en face de", "derriere", "carrefour", "rond-point", "zone", "cite", "situe a", "situee a", "situes a", "adresse", "localisation", "google maps", "maps", "ouagadougou", "ouaga", "bobo-dioulasso", "koudougou", "abidjan", "dakar", "bamako", "niamey", "lome", "cotonou"];

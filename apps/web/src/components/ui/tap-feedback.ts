import { createContext, useContext } from 'react';

/**
 * Retour sonore d'un appui sur un bouton (son « tap », ADR-0051) : fourni par les préférences de confort, désactivé par
 * défaut ; sans fournisseur, rien.
 */
export const TapFeedbackContext = createContext<() => void>(() => undefined);

export const useTapFeedback = () => useContext(TapFeedbackContext);

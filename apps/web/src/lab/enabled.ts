/**
 * Le laboratoire des moteurs est un outil interne (ADR-0014) : présent en développement et dans les tests,
 * absent des builds de production sauf si VITE_LABORATOIRE=1. Vite remplace ces valeurs à la compilation :
 * quand la condition est fausse, la page et les moteurs qu'elle importe sont retirés du paquet.
 */
export const LABORATOIRE_ENABLED: boolean = import.meta.env.DEV || import.meta.env.VITE_LABORATOIRE === '1';

export const LABORATOIRE_ROUTE = '#/laboratoire';

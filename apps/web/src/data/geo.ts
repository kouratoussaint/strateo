/**
 * Pays proposés à la création d'un espace (marché initial : Afrique francophone) et fuseau horaire IANA
 * par défaut. Le fuseau reste modifiable ; le serveur vérifie qu'il existe.
 */
export type Country = { readonly code: string; readonly label: string; readonly timezone: string };

export const COUNTRIES: readonly Country[] = [
  { code: 'BF', label: 'Burkina Faso', timezone: 'Africa/Ouagadougou' },
  { code: 'BJ', label: 'Bénin', timezone: 'Africa/Porto-Novo' },
  { code: 'CM', label: 'Cameroun', timezone: 'Africa/Douala' },
  { code: 'CG', label: 'Congo', timezone: 'Africa/Brazzaville' },
  { code: 'CI', label: 'Côte d’Ivoire', timezone: 'Africa/Abidjan' },
  { code: 'GA', label: 'Gabon', timezone: 'Africa/Libreville' },
  { code: 'GN', label: 'Guinée', timezone: 'Africa/Conakry' },
  { code: 'ML', label: 'Mali', timezone: 'Africa/Bamako' },
  { code: 'MR', label: 'Mauritanie', timezone: 'Africa/Nouakchott' },
  { code: 'NE', label: 'Niger', timezone: 'Africa/Niamey' },
  { code: 'CD', label: 'République démocratique du Congo', timezone: 'Africa/Kinshasa' },
  { code: 'SN', label: 'Sénégal', timezone: 'Africa/Dakar' },
  { code: 'TD', label: 'Tchad', timezone: 'Africa/Ndjamena' },
  { code: 'TG', label: 'Togo', timezone: 'Africa/Lome' },
  { code: 'BE', label: 'Belgique', timezone: 'Europe/Brussels' },
  { code: 'CA', label: 'Canada', timezone: 'America/Toronto' },
  { code: 'FR', label: 'France', timezone: 'Europe/Paris' },
  { code: 'CH', label: 'Suisse', timezone: 'Europe/Zurich' },
];

export const DEFAULT_COUNTRY = 'BF';

export const countryByCode = (code: string | null | undefined): Country | undefined => COUNTRIES.find((c) => c.code === code);

/** Fuseaux proposés : ceux des pays de la liste, sans doublon, triés. */
export const TIMEZONES: readonly string[] = [...new Set(COUNTRIES.map((c) => c.timezone))].sort();

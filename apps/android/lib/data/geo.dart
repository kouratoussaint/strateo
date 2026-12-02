/// Pays proposés à la création d'un espace et fuseau IANA par défaut (miroir de apps/web/src/data/geo.ts).
class Country {
  const Country(this.code, this.label, this.timezone);

  final String code;
  final String label;
  final String timezone;
}

const countries = [
  Country('BF', 'Burkina Faso', 'Africa/Ouagadougou'),
  Country('BJ', 'Bénin', 'Africa/Porto-Novo'),
  Country('CM', 'Cameroun', 'Africa/Douala'),
  Country('CG', 'Congo', 'Africa/Brazzaville'),
  Country('CI', 'Côte d’Ivoire', 'Africa/Abidjan'),
  Country('GA', 'Gabon', 'Africa/Libreville'),
  Country('GN', 'Guinée', 'Africa/Conakry'),
  Country('ML', 'Mali', 'Africa/Bamako'),
  Country('MR', 'Mauritanie', 'Africa/Nouakchott'),
  Country('NE', 'Niger', 'Africa/Niamey'),
  Country('CD', 'République démocratique du Congo', 'Africa/Kinshasa'),
  Country('SN', 'Sénégal', 'Africa/Dakar'),
  Country('TD', 'Tchad', 'Africa/Ndjamena'),
  Country('TG', 'Togo', 'Africa/Lome'),
  Country('BE', 'Belgique', 'Europe/Brussels'),
  Country('CA', 'Canada', 'America/Toronto'),
  Country('FR', 'France', 'Europe/Paris'),
  Country('CH', 'Suisse', 'Europe/Zurich'),
];

const defaultCountry = 'BF';

Country? countryByCode(String? code) => countries.where((c) => c.code == code).firstOrNull;

/// Fuseaux proposés : ceux des pays de la liste, sans doublon, triés.
final List<String> timezones = ({for (final c in countries) c.timezone}.toList()..sort());

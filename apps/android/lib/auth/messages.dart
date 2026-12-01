import 'auth_types.dart';

/// Messages identiques à ceux du Web (apps/web/src/auth/messages.ts), adaptés au mobile.
const authErrorMessages = {
  AuthErrorKind.invalidCredentials: 'Adresse e-mail ou mot de passe incorrect.',
  AuthErrorKind.emailNotConfirmed:
      "Votre adresse e-mail n'est pas encore confirmée. Ouvrez le lien reçu par e-mail ou demandez un nouvel envoi.",
  AuthErrorKind.weakPassword: 'Ce mot de passe est refusé : choisissez-en un plus long ou moins courant.',
  AuthErrorKind.samePassword: "Le nouveau mot de passe doit être différent de l'ancien.",
  AuthErrorKind.invalidEmail: "Cette adresse e-mail n'est pas valide.",
  AuthErrorKind.emailNotAuthorized:
      "L'envoi d'e-mails n'est pas encore ouvert pour cette adresse : la configuration de l'envoi est en cours. "
      'Réessayez plus tard.',
  AuthErrorKind.rateLimited: 'Trop de tentatives en peu de temps. Patientez quelques minutes avant de réessayer.',
  AuthErrorKind.linkInvalid: "Ce lien n'est plus valide (déjà utilisé ou expiré). Demandez-en un nouveau.",
  AuthErrorKind.linkOtherDevice:
      'Ce lien doit être ouvert sur l’appareil où la demande a été faite. Ouvrez-le sur cet appareil, ou faites une '
      'nouvelle demande ici.',
  AuthErrorKind.reauthentication: 'Pour des raisons de sécurité, reconnectez-vous puis recommencez.',
  AuthErrorKind.signupDisabled: 'Les inscriptions sont momentanément fermées.',
  AuthErrorKind.network: 'Connexion impossible. Vérifiez votre accès à Internet puis réessayez.',
  AuthErrorKind.unknown: 'Une erreur inattendue est survenue. Réessayez dans un instant.',
};

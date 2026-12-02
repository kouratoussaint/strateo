/** Sons fournis par le kit (design/audio), servis depuis /sounds/ et chargés seulement s'ils sont activés. */
export const SOUNDS = ['startup', 'success', 'audit_complete', 'report_ready', 'notification', 'warning', 'offline', 'tap'] as const;
export type SoundName = (typeof SOUNDS)[number];

export type SoundPlayer = (name: SoundName, volume: number) => void;

const cache = new Map<SoundName, HTMLAudioElement>();

/**
 * Lecture d'un son court. Le navigateur n'autorise le son qu'après une interaction de l'utilisateur : les sons ne sont
 * déclenchés qu'en réponse à ses actions. Un échec de lecture (son bloqué, fichier absent) est ignoré sans erreur.
 */
export const htmlAudioPlayer: SoundPlayer = (name, volume) => {
  if (typeof Audio === 'undefined') return;
  let audio = cache.get(name);
  if (!audio) {
    audio = new Audio(`${import.meta.env.BASE_URL}sounds/${name}.wav`);
    audio.preload = 'auto';
    cache.set(name, audio);
  }
  audio.volume = Math.min(1, Math.max(0, volume));
  audio.currentTime = 0;
  const played = audio.play();
  if (played && typeof played.catch === 'function') played.catch(() => undefined);
};

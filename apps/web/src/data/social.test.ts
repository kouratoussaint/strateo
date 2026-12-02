import { describe, expect, it } from 'vitest';
import { checkProfileUrl, handleFromUrl } from './social';

describe('adresse de profil social', () => {
  it.each([
    ['Instagram', 'https://www.instagram.com/maison.lysa/?igsh=abc#x', 'https://www.instagram.com/maison.lysa'],
    ['Facebook', ' https://web.facebook.com/MaisonLysa ', 'https://web.facebook.com/MaisonLysa'],
    ['Facebook', 'https://fb.com/maisonlysa/', 'https://fb.com/maisonlysa'],
    ['TikTok', 'https://www.tiktok.com/@maisonlysa', 'https://www.tiktok.com/@maisonlysa'],
    ['LinkedIn', 'https://bf.linkedin.com/company/maison-lysa', 'https://bf.linkedin.com/company/maison-lysa'],
    ['YouTube', 'https://youtube.com/@MaisonLysa?si=1', 'https://youtube.com/@MaisonLysa'],
  ] as const)('%s : %s', (platform, raw, expected) => {
    expect(checkProfileUrl(platform, raw)).toEqual({ ok: true, url: expected });
  });

  it.each([
    ['Instagram', 'instagram.com/maison', 'invalid'],
    ['Instagram', 'http://instagram.com/maison', 'https'],
    ['Instagram', 'https://instagram.com.pirate.bf/maison', 'domain'],
    ['Instagram', 'https://facebook.com/maison', 'domain'],
    ['Facebook', 'https://notfacebook.com/maison', 'domain'],
    ['Facebook', 'https://user:pass@facebook.com/maison', 'invalid'],
    ['Facebook', 'https://facebook.com:8443/maison', 'invalid'],
    ['TikTok', 'https://www.tiktok.com/', 'no_path'],
    ['YouTube', `https://youtube.com/${'a'.repeat(490)}`, 'too_long'],
  ] as const)('%s : %s refusée (%s)', (platform, raw, reason) => {
    expect(checkProfileUrl(platform, raw)).toEqual({ ok: false, reason });
  });

  it('déduit le nom du compte seulement quand c’est sans ambiguïté', () => {
    expect(handleFromUrl('Instagram', 'https://www.instagram.com/maison.lysa')).toBe('@maison.lysa');
    expect(handleFromUrl('TikTok', 'https://www.tiktok.com/@maisonlysa')).toBe('@maisonlysa');
    expect(handleFromUrl('YouTube', 'https://youtube.com/channel/UC123')).toBeNull();
    expect(handleFromUrl('Facebook', 'https://facebook.com/profile.php')).toBeNull();
  });
});

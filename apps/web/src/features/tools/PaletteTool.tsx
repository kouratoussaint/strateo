import { contrastRatioHex } from '@strateo/visual-engine';
import { useState } from 'react';
import { Badge, TextField } from '../../components/ui';
import { formatNumber } from '../../lab/format';
import { BrandColorsPicker } from './BrandColorsPicker';

const HEX = /^#[0-9A-Fa-f]{6}$/;
const norm = (v: string) => (v.startsWith('#') ? v : `#${v}`).toUpperCase();

/** Seuils WCAG 2.x (rapport de contraste minimal). */
export const WCAG_LEVELS = [
  { label: 'Texte courant, niveau AA', min: 4.5 },
  { label: 'Grand texte (24 px, ou 18,66 px gras), niveau AA', min: 3 },
  { label: 'Texte courant, niveau AAA', min: 7 },
  { label: 'Grand texte, niveau AAA', min: 4.5 },
] as const;

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const valid = HEX.test(norm(value));
  return (
    <div className="flex items-end gap-3">
      <input
        type="color"
        aria-label={`${label} (sélecteur)`}
        value={valid ? norm(value).toLowerCase() : '#000000'}
        onChange={(e) => onChange(e.target.value.toUpperCase())}
        className="h-(--st-size-touch-min) w-14 shrink-0 cursor-pointer rounded-button border border-input bg-surface"
      />
      <TextField
        label={label}
        value={value}
        maxLength={7}
        error={valid ? undefined : 'Code couleur attendu : # suivi de 6 caractères.'}
        onChange={(e) => onChange(e.target.value.trim())}
      />
    </div>
  );
}

/** Outil palette : contraste entre deux couleurs (WCAG) et contrastes d'une palette de marque. */
export function PaletteTool() {
  const [text, setText] = useState('#041B3D');
  const [background, setBackground] = useState('#FFFFFF');
  const [brand, setBrand] = useState<readonly string[]>([]);
  const fg = norm(text);
  const bg = norm(background);
  const ratio = HEX.test(fg) && HEX.test(bg) ? contrastRatioHex(fg, bg) : null;
  const pairs = brand.flatMap((a, i) => brand.slice(i + 1).map((b) => ({ a, b, ratio: contrastRatioHex(a, b) })));
  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <ColorField label="Couleur du texte" value={text} onChange={setText} />
        <ColorField label="Couleur du fond" value={background} onChange={setBackground} />
      </div>
      {ratio !== null ? (
        <section aria-label="Contraste" className="flex flex-col gap-4">
          <div className="rounded-card border border-border p-6" style={{ color: fg, backgroundColor: bg }}>
            <p className="text-h2 font-bold">Exemple de titre</p>
            <p>Exemple de texte courant sur ce fond.</p>
          </div>
          <p className="text-h3 font-semibold text-fg">Rapport de contraste : {formatNumber(ratio)} : 1</p>
          <ul className="flex flex-col gap-2">
            {WCAG_LEVELS.map((l) => (
              <li key={l.label} className="flex flex-wrap items-center gap-2">
                <Badge tone={ratio >= l.min ? 'success' : 'danger'}>{ratio >= l.min ? 'Conforme' : 'Insuffisant'}</Badge>
                <span className="text-fg">
                  {l.label} (au moins {formatNumber(l.min)} : 1)
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section aria-label="Palette d’un kit de marque" className="flex flex-col gap-3">
        <h3 className="text-h3 font-semibold text-fg">Palette d’un kit de marque</h3>
        <BrandColorsPicker onChange={setBrand} />
        {brand.length >= 2 ? (
          <table className="w-full text-left">
            <caption className="sr-only">Contraste entre les couleurs de la palette</caption>
            <thead>
              <tr className="text-secondary text-fg-muted">
                <th scope="col" className="py-2">Couleurs</th>
                <th scope="col" className="py-2">Contraste</th>
                <th scope="col" className="py-2">Texte courant (AA)</th>
              </tr>
            </thead>
            <tbody>
              {pairs.map((p) => (
                <tr key={`${p.a}-${p.b}`} className="border-t border-border">
                  <td className="py-2 font-mono text-fg">
                    {p.a} / {p.b}
                  </td>
                  <td className="py-2 text-fg">{formatNumber(p.ratio)} : 1</td>
                  <td className="py-2">
                    <Badge tone={p.ratio >= 4.5 ? 'success' : 'danger'}>{p.ratio >= 4.5 ? 'Conforme' : 'Insuffisant'}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : brand.length === 1 ? (
          <p className="text-fg-muted">Une seule couleur dans ce kit : ajoutez-en d’autres pour comparer leurs contrastes.</p>
        ) : null}
      </section>
    </div>
  );
}


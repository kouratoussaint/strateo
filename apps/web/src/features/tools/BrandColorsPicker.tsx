import { useEffect, useState } from 'react';
import { SelectField } from '../../components/ui';
import { useBrandKit } from '../../data/useBrand';
import { useWorkspaces } from '../../data/useWorkspaces';

function KitColors({ workspaceId, onChange }: { workspaceId: string; onChange: (colors: readonly string[]) => void }) {
  const kit = useBrandKit(workspaceId);
  const colors = kit.data?.palette;
  useEffect(() => onChange(colors ?? []), [colors, onChange]);
  if (kit.isPending) return <p className="text-fg-muted">Chargement du kit de marque…</p>;
  if (kit.isLoadingError) return <p className="text-fg-muted">Kit de marque indisponible.</p>;
  if (!colors || colors.length === 0) return <p className="text-fg-muted">Aucune couleur dans le kit de marque de cet espace.</p>;
  return (
    <ul className="flex flex-wrap gap-3" aria-label="Couleurs du kit de marque">
      {colors.map((c) => (
        <li key={c} className="flex items-center gap-2">
          <span aria-hidden className="size-6 rounded-sm border border-border" style={{ backgroundColor: c }} />
          <span className="font-mono text-secondary text-fg">{c}</span>
        </li>
      ))}
    </ul>
  );
}

/** Choix d'un espace dont les couleurs du kit de marque servent de référence (ADR-0033). */
export function BrandColorsPicker({ onChange }: { onChange: (colors: readonly string[]) => void }) {
  const workspaces = useWorkspaces();
  const [selected, setSelected] = useState('');
  useEffect(() => {
    if (selected === '') onChange([]);
  }, [selected, onChange]);
  const options = (workspaces.data ?? []).map((w) => ({ value: w.id, label: w.name }));
  return (
    <div className="flex flex-col gap-3">
      <SelectField
        label="Couleurs de marque de l’espace"
        value={selected}
        onChange={(e) => setSelected(e.target.value)}
        options={[{ value: '', label: 'Aucun' }, ...options]}
      />
      {selected ? <KitColors workspaceId={selected} onChange={onChange} /> : null}
    </div>
  );
}

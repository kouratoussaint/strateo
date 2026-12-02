-- Nom de marque déclaré dans le kit (ADR-0054). L'audit comparait le nom du profil au nom de l'espace, étiquette
-- interne souvent descriptive (« Maison Lysa — pagnes tissés »), d'où un faux « Nom différent du kit de marque » en
-- priorité haute. Désormais seul un nom de marque saisi est comparé ; sans lui, rien n'est noté. Non destructif.
alter table public.brand_kits
  add column brand_name text check (brand_name is null or char_length(btrim(brand_name)) between 1 and 120);

comment on column public.brand_kits.brand_name is 'Nom de la marque tel qu''il doit apparaître sur les réseaux (comparé au nom du profil par l''audit).';

-- Règles de recommandation structurées (ADR-0013) : condition exécutable, base de la règle,
-- entrées de priorité chiffrées, filtres de plateforme et de secteur. Ajouts de colonnes uniquement.

alter table public.recommendation_rules
  add column condition jsonb check (condition is null or jsonb_typeof(condition) = 'object'),
  add column basis text check (basis in ('observation', 'criterion', 'objective', 'trend', 'standard',
    'platform_guideline', 'convention', 'missing_data')),
  add column effort text check (effort in ('low', 'medium', 'high')),
  add column override text check (override in ('critical', 'confidentiality')),
  add column platforms text[] check (platforms is null or platforms <@ array['Facebook', 'Instagram', 'TikTok', 'LinkedIn', 'YouTube']::text[]),
  add column sectors text[],
  add column exclude_sectors text[],
  add column example text check (example is null or char_length(example) between 1 and 300);

-- Entrées de priorité : objet {impact, urgency, ease, affordability}, entiers 0–100.
create or replace function private.valid_priority_inputs(p jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p is null or (
    jsonb_typeof(p) = 'object'
    and (select count(*) from jsonb_object_keys(p)) = 4
    and (select bool_and(jsonb_typeof(p -> k) = 'number' and (p ->> k)::numeric between 0 and 100
                         and (p ->> k)::numeric = trunc((p ->> k)::numeric))
         from unnest(array['impact', 'urgency', 'ease', 'affordability']) as k)
  );
$$;

alter table public.recommendation_rules
  add constraint recommendation_rules_priority_inputs_check check (private.valid_priority_inputs(priority_inputs)),
  add constraint recommendation_rules_basis_evidence_check check (basis is null or requires_evidence = (basis <> 'missing_data'));

-- Base de la règle conservée avec la recommandation (affichage « seuil indicatif à calibrer »).
alter table public.recommendations
  add column basis text check (basis in ('observation', 'criterion', 'objective', 'trend', 'standard',
    'platform_guideline', 'convention', 'missing_data')),
  add column reasons jsonb not null default '[]' check (jsonb_typeof(reasons) = 'array');

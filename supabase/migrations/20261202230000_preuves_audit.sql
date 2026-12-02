-- Preuves d'un audit reliées directement à leur audit (ADR-0053).
-- audit_evidence n'était reliée qu'à audit_sources : PostgREST refusait d'imbriquer les preuves dans un audit
-- (erreur PGRST200), et l'écran d'un audit enregistré restait « indisponible » sur Android comme sur le Web.
-- Non destructif : ajoute une clé étrangère, vérifiée sur les lignes existantes (toutes écrites par save_core_audit
-- avec le couple espace/audit de leur source, lui-même relié à l'audit).
alter table public.audit_evidence
  add constraint audit_evidence_audit_fkey
  foreign key (workspace_id, audit_id) references public.audits (workspace_id, id) on delete cascade;

create index if not exists audit_evidence_audit_idx on public.audit_evidence (workspace_id, audit_id);

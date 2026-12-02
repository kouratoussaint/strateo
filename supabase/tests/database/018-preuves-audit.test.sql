-- Preuves reliées à leur audit (ADR-0053) : relation directe, nécessaire à l'écran d'un audit enregistré.
begin;
select plan(2);
select fk_ok('public', 'audit_evidence', array['workspace_id', 'audit_id'], 'public', 'audits', array['workspace_id', 'id'],
  'audit_evidence (espace, audit) → audits');
select has_index('public', 'audit_evidence', 'audit_evidence_audit_idx', 'index des preuves par audit');
select * from finish();
rollback;

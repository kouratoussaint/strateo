-- Phase 9 : suppression d'un audit de l'historique, avec ce qui en dérive (ADR-0025).
-- SECURITY INVOKER : la RLS s'applique (private.can_write). Additive uniquement : aucune donnée existante modifiée.

create or replace function public.delete_audit(p_audit uuid)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'authentification requise' using errcode = '42501';
  end if;
  if p_audit is null then
    raise exception 'audit invalide' using errcode = '22023';
  end if;
  select a.workspace_id into v_ws from public.audits a where a.id = p_audit;
  if not found then
    -- Déjà supprimé (ou invisible) : rien à faire, une nouvelle tentative ne signale pas d'erreur.
    return false;
  end if;
  if not private.can_write(v_ws) then
    raise exception 'suppression non autorisée' using errcode = '42501';
  end if;
  -- Les plans d'action créés à partir de l'audit sont supprimés avec lui (tâches en cascade).
  delete from public.action_plans p where p.workspace_id = v_ws and p.audit_id = p_audit;
  delete from public.audits a where a.id = p_audit and a.workspace_id = v_ws;
  if not found then
    raise exception 'suppression non autorisée' using errcode = '42501';
  end if;
  return true;
end;
$$;

revoke all on function public.delete_audit(uuid) from public, anon;
grant execute on function public.delete_audit(uuid) to authenticated;

comment on function public.delete_audit(uuid) is
  'Supprime un audit, ses résultats et ses plans d''action en une transaction ; idempotent ; RLS appliquée (ADR-0025).';

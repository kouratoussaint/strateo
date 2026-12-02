-- Phase 9 : suppression du compte par son titulaire (ADR-0027). Additive : une fonction, aucune donnée modifiée.
-- Effet : espaces dont l'utilisateur est propriétaire supprimés (cascade), adhésions aux autres espaces retirées,
-- profil et identifiants supprimés ; fichiers du Storage purgés ensuite par un traitement serveur (pending_storage).

create or replace function public.delete_my_account(p_confirm text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_ws uuid;
begin
  if v_user is null then
    raise exception 'authentification requise' using errcode = '42501';
  end if;
  if p_confirm is distinct from 'SUPPRIMER' then
    raise exception 'confirmation invalide : saisir SUPPRIMER' using errcode = '22023';
  end if;

  for v_ws in select w.id from public.workspaces w where w.owner_id = v_user loop
    insert into public.deletion_requests (user_id, workspace_id, scope) values (v_user, v_ws, 'workspace');
    delete from public.workspaces w where w.id = v_ws;
  end loop;

  insert into public.deletion_requests (user_id, scope) values (v_user, 'account');
  insert into public.security_logs (event, user_id) values ('account.deleted', v_user);

  -- Identifiants de connexion : la suppression se propage au profil, aux adhésions et aux sessions.
  delete from auth.users u where u.id = v_user;
end;
$$;

revoke all on function public.delete_my_account(text) from public, anon;
grant execute on function public.delete_my_account(text) to authenticated;

comment on function public.delete_my_account(text) is
  'Supprime le compte de l''appelant, ses espaces et ses adhésions ; confirmation « SUPPRIMER » (ADR-0027).';

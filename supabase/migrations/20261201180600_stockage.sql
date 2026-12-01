-- Stratéo — Stockage privé par espace. Chemin obligatoire : <workspace_id>/<…>.
-- Accès uniquement via la session de l'utilisateur (RLS) ou des URL signées courtes.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('workspace-files', 'workspace-files', false, 10485760, array[
  'image/png', 'image/jpeg', 'image/webp', 'application/pdf', 'text/csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create or replace function private.storage_workspace(p_name text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_first text := split_part(p_name, '/', 1);
begin
  if v_first !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' or position('/' in p_name) = 0 then
    return null;
  end if;
  return v_first::uuid;
end;
$$;
revoke all on function private.storage_workspace(text) from public;
grant execute on function private.storage_workspace(text) to authenticated, service_role;

create policy workspace_files_select on storage.objects for select to authenticated
  using (bucket_id = 'workspace-files' and private.is_member(private.storage_workspace(name)));
create policy workspace_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'workspace-files' and private.can_write(private.storage_workspace(name)));
create policy workspace_files_update on storage.objects for update to authenticated
  using (bucket_id = 'workspace-files' and private.can_write(private.storage_workspace(name)))
  with check (bucket_id = 'workspace-files' and private.can_write(private.storage_workspace(name)));
create policy workspace_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'workspace-files' and private.can_write(private.storage_workspace(name)));

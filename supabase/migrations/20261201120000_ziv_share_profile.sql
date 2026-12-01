-- ZIV : partager un profil à un ami (jouer l'entremetteur), demande d'Avishay du 01/12/2026.
-- Un membre envoie un lien (iMessage, WhatsApp…) : l'ami ouvre ZIV sur ce profil, ou s'inscrit puis y arrive.
-- Confidentialité :
--  - le lien porte un jeton aléatoire, jamais l'identifiant du membre ;
--  - l'aperçu public (sans compte) ne donne que le prénom de la personne et sa ville, et le prénom de qui partage :
--    ni photo, ni âge, ni réponse, ni vie juive ;
--  - on ne peut partager que ce qu'on voit soi-même (visible_members : blocages, pause, profils suspendus) ;
--    un membre « discret » (Cercle) n'est jamais partageable ;
--  - à l'ouverture, l'ami ne voit le profil que s'il le pourrait de toute façon (visible_members, dans son sens à lui)
--    et que « Je recherche » correspond dans les deux sens ; sinon un statut clair, sans rien révéler de plus.

create table public.profile_shares (
  token text primary key default left(replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''), 24),
  member_id text not null references public.members(id) on delete cascade,
  shared_by text not null references public.members(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (member_id, shared_by)
);
create index profile_shares_shared_by on public.profile_shares(shared_by);
-- Aucune lecture directe : tout passe par les fonctions ci-dessous.
alter table public.profile_shares enable row level security;
revoke all on public.profile_shares from anon, authenticated;

-- Un profil qu'on peut montrer à quelqu'un d'autre (règles communes au partage et à l'aperçu).
create function public.shareable(m public.members) returns boolean
language sql stable set search_path = '' as $$
  select m.onboarded and not m.suspended and jsonb_array_length(m.photos) > 0
     and not coalesce((m.privacy->>'paused')::boolean, false)
     and not (coalesce((m.privacy->>'discreet')::boolean, false) and public.member_plan(m) = 'cercle');
$$;
revoke execute on function public.shareable(public.members) from public, anon, authenticated;

-- Je partage un profil que je vois : un lien par (profil, moi), réutilisé.
create function public.share_profile(target text) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  me text := (auth.uid())::text;
  t text;
begin
  if me is null then raise exception 'signed_out'; end if;
  if not exists (select 1 from public.visible_members() v where v.id = target and public.shareable(v)) then
    raise exception 'unavailable';
  end if;
  insert into public.profile_shares (member_id, shared_by) values (target, me)
  on conflict (member_id, shared_by) do update set created_at = now()
  returning token into t;
  return t;
end $$;
revoke execute on function public.share_profile(text) from public, anon;
grant execute on function public.share_profile(text) to authenticated;

-- Aperçu sans compte : prénom, ville, et prénom de qui partage. Rien d'autre.
create function public.shared_profile_preview(share_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select jsonb_build_object('status', 'ok', 'firstName', m.first_name, 'regionCode', m.region_code, 'sharedBy', s.first_name)
    from public.profile_shares ps
    join public.members m on m.id = ps.member_id
    join public.members s on s.id = ps.shared_by
    where ps.token = share_token and public.shareable(m) and not s.suspended
  ), jsonb_build_object('status', 'unavailable'));
$$;
revoke execute on function public.shared_profile_preview(text) from public;
grant execute on function public.shared_profile_preview(text) to anon, authenticated;

-- Ouverture par un membre connecté : où aller, ou pourquoi pas.
-- ok (id du profil) · self · not_seeking (« Je recherche » ne correspond pas) · unavailable (masqué, bloqué, supprimé, lien inconnu).
create function public.open_shared_profile(share_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me public.members;
  ps public.profile_shares;
  m public.members;
  by_name text;
begin
  if auth.uid() is null then raise exception 'signed_out'; end if;
  select * into ps from public.profile_shares where token = share_token;
  if not found then return jsonb_build_object('status', 'unavailable'); end if;
  select first_name into by_name from public.members where id = ps.shared_by;
  if ps.member_id = (auth.uid())::text then return jsonb_build_object('status', 'self', 'sharedBy', by_name); end if;
  select * into m from public.visible_members() v where v.id = ps.member_id and public.shareable(v);
  if not found then return jsonb_build_object('status', 'unavailable', 'sharedBy', by_name); end if;
  select * into me from public.members where id = (auth.uid())::text;
  if not found or not public.seeks_match(me, m) then
    return jsonb_build_object('status', 'not_seeking', 'firstName', m.first_name, 'sharedBy', by_name);
  end if;
  return jsonb_build_object('status', 'ok', 'id', m.id, 'firstName', m.first_name, 'sharedBy', by_name);
end $$;
revoke execute on function public.open_shared_profile(text) from public, anon;
grant execute on function public.open_shared_profile(text) to authenticated;

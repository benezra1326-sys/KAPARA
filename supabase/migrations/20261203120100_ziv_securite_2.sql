-- ZIV : deuxième audit de sécurité (3 décembre 2026). Chaque faille ci-dessous a été reproduite
-- sur la vraie base avec deux comptes de test (supprimés ensuite). Rapport : docs/securite.md.
--
--  1. member_cards(null) renvoyait TOUT le catalogue (56 profils au lieu de 8 « Pour toi ») :
--     un compte gratuit contournait villes, genre et nombre de profils du jour.
--  2. Un compte gratuit lisait directement la table likes : qui l'a liké, avec le mot laissé,
--     sans payer « Voir qui vous a liké ».
--  3. Un membre bloqué pouvait encore liker la personne qui l'avait bloqué (conversation créée)
--     et continuer à lui écrire.
--  4. Une conversation fermée (« ne plus discuter ») pouvait être rouverte par l'autre personne.
--  5. Pas de taille maximale pour le contenu d'un like ni pour une photo du profil (300 Ko acceptés).
--  6. Compte créé par e-mail (déjà confirmé, sans preuve) puis la vraie personne se connecte avec
--     Google : Supabase relie les deux, l'auteur du faux compte garde son mot de passe et entre
--     dans le compte de la victime. Désormais, le mot de passe est effacé et les sessions coupées.
--  7. Nombre de fichiers illimité dans le stockage des photos.
-- Tout est rejouable (create or replace, drop … if exists).

-- ── 1. member_cards : uniquement des profils demandés un par un (50 au plus) ───────────────────
create or replace function public.member_cards(ids text[] default null::text[])
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when ids is null or cardinality(ids) = 0 or cardinality(ids) > 50 then '[]'::jsonb else (
    select coalesce(jsonb_agg(public.public_card(m, (auth.uid())::text) order by m.is_demo, m.created_at desc), '[]'::jsonb)
    from public.visible_members() m
    where m.id = any(ids)) end;
$$;

-- Prénoms des personnes que j'ai bloquées (l'écran « Bloqués » passait par le catalogue complet).
create or replace function public.my_blocks()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('userId', b.blocked_id, 'firstName', coalesce(m.first_name, ''), 'blockedAt', b.created_at)
                            order by b.created_at desc), '[]'::jsonb)
  from public.blocks b left join public.members m on m.id = b.blocked_id
  where b.blocker_id = (auth.uid())::text;
$$;

-- ── Petites fonctions pour les règles d'accès (elles ne parlent que de moi) ─────────────────────
-- Ai-je liké cette personne ?
create or replace function public.i_liked(other text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.likes l where l.from_id = (auth.uid())::text and l.to_id = other);
$$;
-- Un blocage existe-t-il entre cette personne et moi, dans un sens ou dans l'autre ?
create or replace function public.blocked_with(other text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.blocks b
                 where (b.blocker_id = (auth.uid())::text and b.blocked_id = other)
                    or (b.blocker_id = other and b.blocked_id = (auth.uid())::text));
$$;
-- Ce profil m'est-il visible (pas bloqué, pas en pause, pas suspendu, profil complet) ?
create or replace function public.can_see(other text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.visible_members() v where v.id = other);
$$;

-- ── 2 et 3. Likes ──────────────────────────────────────────────────────────────────────────────
-- Lecture : mes likes ; ceux reçus seulement quand c'est réciproque (la liste complète des likes
-- reçus passe par likes_inbox(), qui applique la formule).
drop policy if exists "likes : les miens et ceux reçus" on public.likes;
drop policy if exists "likes : les miens et les réciproques" on public.likes;
create policy "likes : les miens et les réciproques" on public.likes for select to authenticated
  using (from_id = (select auth.uid())::text
         or (to_id = (select auth.uid())::text and public.i_liked(from_id))
         or (select public.is_admin()));

-- Envoi : seulement vers un profil que je peux voir (donc jamais vers qui m'a bloqué).
drop policy if exists "likes : j'envoie" on public.likes;
drop policy if exists "likes : j'envoie à un profil visible" on public.likes;
create policy "likes : j'envoie à un profil visible" on public.likes for insert to authenticated
  with check (from_id = (select auth.uid())::text and public.can_see(to_id));

-- Contenu d'un like : un petit objet (ce qui est liké), jamais un fichier déguisé.
alter table public.likes drop constraint if exists likes_target_shape;
alter table public.likes add constraint likes_target_shape
  check (jsonb_typeof(target) = 'object' and pg_column_size(target) <= 1024);

-- Pas de conversation entre deux personnes dont l'une a bloqué l'autre, même si les likes existent.
create or replace function public.on_like()
returns trigger language plpgsql security definer set search_path = '' as $$
declare conv uuid; other public.likes;
begin
  select * into other from public.likes l where l.from_id = new.to_id and l.to_id = new.from_id;
  if found
     and not exists (select 1 from public.members m where m.id in (new.from_id, new.to_id) and m.is_demo)
     and not exists (select 1 from public.blocks b where (b.blocker_id = new.from_id and b.blocked_id = new.to_id)
                                                   or (b.blocker_id = new.to_id and b.blocked_id = new.from_id)) then
    insert into public.conversations (a_id, b_id, origin)
    values (least(new.from_id, new.to_id), greatest(new.from_id, new.to_id), 'like')
    on conflict (a_id, b_id) do nothing
    returning id into conv;
    -- New conversation: the words left with each like open it, earliest first.
    if conv is not null then
      insert into public.messages (conversation_id, sender_id, body, created_at)
      select conv, x.from_id, x.comment, x.created_at
      from (values (other.from_id, other.comment, other.created_at), (new.from_id, new.comment, new.created_at)) as x(from_id, comment, created_at)
      where nullif(btrim(x.comment), '') is not null
      order by x.created_at;
    end if;
  end if;
  return new;
end $$;

-- ── 3. Messages : plus rien ne part vers quelqu'un qui m'a bloqué (ou que j'ai bloqué) ─────────
drop policy if exists "messages : participant écrit si ouverte" on public.messages;
create policy "messages : participant écrit si ouverte" on public.messages for insert to authenticated
  with check (
    sender_id = (select auth.uid())::text
    and exists (
      select 1 from public.conversations c
      where c.id = messages.conversation_id and c.closed_at is null
        and ((select auth.uid())::text = c.a_id or (select auth.uid())::text = c.b_id)
        and not public.direct_awaiting_reply(c, (select auth.uid())::text)
        and not public.blocked_with(case when c.a_id = (select auth.uid())::text then c.b_id else c.a_id end)));

-- ── 4. Une conversation fermée le reste ────────────────────────────────────────────────────────
create or replace function public.conversations_close_only()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.is_admin()
     and old.closed_at is not null and new.closed_at is distinct from old.closed_at then
    perform public.security_refuse('conversation_reopen', (auth.uid())::text, 'conversation_closed');
  end if;
  return new;
end $$;
drop trigger if exists conversations_close_only on public.conversations;
create trigger conversations_close_only before update on public.conversations
  for each row execute function public.conversations_close_only();

-- ── 5. Profil : photos sans champ caché, ville au bon format, prénom sans balise ───────────────
create or replace function public.members_validate()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  me text := (auth.uid())::text;
  ph jsonb;
  u text;
  own text;
begin
  if me is null or public.is_admin() then return new; end if;
  if tg_op = 'UPDATE' then new.created_at := old.created_at; end if;
  if new.last_seen_at > now() + interval '5 minutes' then new.last_seen_at := now(); end if;
  new.photos := coalesce(new.photos, '[]'::jsonb);
  if jsonb_typeof(new.photos) <> 'array' or jsonb_array_length(new.photos) > 9 or pg_column_size(new.photos) > 8000 then
    perform public.security_refuse('profile_photos', me, 'invalid_profile');
  end if;
  own := 'https://gvtixevqemhsahhxiqsr.supabase.co/storage/v1/object/public/photos/' || new.id || '/';
  for ph in select * from jsonb_array_elements(new.photos) loop
    u := case when jsonb_typeof(ph) = 'object' then coalesce(ph->>'url', '') else '' end;
    if not ((left(u, length(own)) = own and substr(u, length(own) + 1) ~ '^[A-Za-z0-9._-]{1,120}$')
            or u ~ '^kapara-demo://[a-z0-9/_-]{1,80}\.(jpg|png|webp)$')
       or char_length(coalesce(ph->>'caption', '')) > 200
       or char_length(coalesce(ph->>'id', '')) > 200
       or exists (select 1 from jsonb_object_keys(ph) k where k not in ('id', 'url', 'caption', 'isDemo')) then
      perform public.security_refuse('profile_photo_url', me, 'invalid_profile');
    end if;
  end loop;
  if (new.prompts is not null and (jsonb_typeof(new.prompts) <> 'array' or jsonb_array_length(new.prompts) > 10 or pg_column_size(new.prompts) > 10000))
     or (new.jewish_life is not null and (jsonb_typeof(new.jewish_life) <> 'object' or pg_column_size(new.jewish_life) > 8000))
     or (new.preferences is not null and (jsonb_typeof(new.preferences) <> 'object' or pg_column_size(new.preferences) > 8000))
     or (new.privacy is not null and (jsonb_typeof(new.privacy) <> 'object' or pg_column_size(new.privacy) > 4000))
     or (new.consents is not null and (jsonb_typeof(new.consents) <> 'object' or pg_column_size(new.consents) > 4000))
     or coalesce(cardinality(new.languages), 0) > 12
     or exists (select 1 from unnest(new.languages) l where char_length(l) > 16)
     or coalesce(cardinality(new.seeks), 0) > 3
     or exists (select 1 from unnest(new.seeks) s where s not in ('woman', 'man', 'nonbinary'))
     or (new.region_code is not null and new.region_code !~ '^[a-z]{2}-[a-z0-9-]{2,40}$')
     or coalesce(new.first_name, '') ~ '[<>{}[:cntrl:]]'
     or char_length(coalesce(new.provider, '')) > 32 then
    perform public.security_refuse('profile_shape', me, 'invalid_profile');
  end if;
  if new.plan_source = 'demo' and new.plan <> 'free'
     and (tg_op = 'INSERT' or old.plan_source is distinct from 'demo' or new.plan_until is distinct from old.plan_until)
     and not public.demo_payments_on() then
    perform public.security_refuse('demo_payment', me, 'payments_unavailable');
  end if;
  return new;
end $$;

-- ── 6. Compte e-mail « squatté » puis relié à Google : on coupe l'accès de l'imposteur ────────
-- Les comptes e-mail sont créés déjà confirmés (fonction signup, pas encore d'envoi d'e-mails),
-- donc sans preuve que l'adresse appartient à celui qui l'a saisie. Quand la vraie personne se
-- connecte ensuite avec Google (adresse prouvée), Supabase relie les deux : on efface alors le
-- mot de passe choisi avant elle et on ferme toutes les sessions ouvertes jusque-là.
create or replace function public.on_identity_linked()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.provider <> 'email'
     and exists (select 1 from auth.identities i where i.user_id = new.user_id and i.provider = 'email' and i.id <> new.id) then
    update auth.users set encrypted_password = null where id = new.user_id and coalesce(encrypted_password, '') <> '';
    delete from auth.refresh_tokens where user_id = new.user_id::text;
    delete from auth.sessions where user_id = new.user_id;
    insert into public.security_events (kind, member_id, details)
    values ('identity_linked_password_cleared', new.user_id::text, jsonb_build_object('provider', new.provider));
  end if;
  return new;
end $$;
drop trigger if exists on_identity_linked on auth.identities;
create trigger on_identity_linked after insert on auth.identities
  for each row execute function public.on_identity_linked();

-- ── 7. Stockage des photos : 24 fichiers au plus par membre ────────────────────────────────────
create or replace function public.photos_quota()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.bucket_id = 'photos' and auth.uid() is not null
     and (select count(*) from storage.objects o where o.bucket_id = 'photos' and o.name like (auth.uid())::text || '/%') >= 24 then
    perform public.security_refuse('photos_quota', (auth.uid())::text, 'too_many_photos');
  end if;
  return new;
end $$;
drop trigger if exists photos_quota on storage.objects;
create trigger photos_quota before insert on storage.objects
  for each row execute function public.photos_quota();

-- ── Droits ─────────────────────────────────────────────────────────────────────────────────────
revoke execute on function public.member_cards(text[]) from public, anon;
grant execute on function public.member_cards(text[]) to authenticated;
revoke execute on function public.my_blocks() from public, anon;
grant execute on function public.my_blocks() to authenticated;
do $$ declare f text; begin
  foreach f in array array['public.i_liked(text)', 'public.blocked_with(text)', 'public.can_see(text)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  foreach f in array array['public.conversations_close_only()', 'public.on_identity_linked()', 'public.photos_quota()', 'public.on_like()', 'public.members_validate()'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;

-- ZIV : un j'aime en un geste, un mot ensuite (03/12).
-- Le j'aime part tout de suite (double-tap ou cœur) ; pendant quelques
-- secondes l'app propose « Ajouter un mot ? ». Ce mot s'ajoute au j'aime déjà
-- envoyé : il ne compte pas une deuxième réaction du jour et ne touche ni à la
-- rose ni à l'élément aimé. Les likes n'ont pas de droit UPDATE côté client :
-- cette fonction est la seule façon d'y écrire, et seulement sur son propre
-- j'aime, sans mot, envoyé il y a moins de 30 minutes.
create or replace function public.like_add_word(to_member text, word text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me text := (auth.uid())::text;
  w text := nullif(btrim(coalesce(word, '')), '');
begin
  if me is null then raise exception 'signed_out' using errcode = '42501'; end if;
  if w is null then raise exception 'empty_word' using errcode = '22023'; end if;
  if char_length(w) > 200 then raise exception 'comment_too_long' using errcode = '22023'; end if;
  update public.likes l set comment = w
   where l.from_id = me and l.to_id = to_member
     and l.comment is null and l.created_at > now() - interval '30 minutes';
  if not found then raise exception 'like_not_found' using errcode = 'P0002'; end if;
end $$;

revoke execute on function public.like_add_word(text, text) from public, anon;
grant execute on function public.like_add_word(text, text) to authenticated;

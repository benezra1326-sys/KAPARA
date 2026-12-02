-- ZIV, 2/12/2026 (Avishay) : en gratuit, on voit tout le monde.
-- Choisir le genre et la ville est réservé à Plus et Cercle, partout dans l'app :
--   - Live : déjà appliqué (live_here ignore want_gender / want_region sans can_filter_live()).
--   - Pour toi, autre ville : déjà appliqué (for_you refuse premium_required / otherCity).
--   - Pour toi et Live « Je recherche » : nouveau. Sans abonnement, mon côté est ouvert
--     à tous les genres ; le choix de l'autre personne (ses « Je recherche ») reste respecté.
-- Changement additif : seeks_match reste tel quel (utilisé quand on regarde quelqu'un d'autre).

-- Ce que je cherche, tel que le serveur l'applique : mon choix si mon offre le permet, sinon tout le monde.
create or replace function public.viewer_seeks(me public.members)
returns text[] language sql stable set search_path = '' as $$
  select case when public.can_filter_live() then public.effective_seeks(me)
              else array['woman', 'man', 'nonbinary'] end;
$$;

-- « Je recherche » dans les deux sens, vu par la personne connectée (me = auth.uid()).
create or replace function public.viewer_seeks_match(me public.members, other public.members)
returns boolean language sql stable set search_path = '' as $$
  select other.gender is not null
     and other.gender = any(public.viewer_seeks(me))
     and (me.gender is null or me.gender = any(public.effective_seeks(other)));
$$;

revoke all on function public.viewer_seeks(public.members) from public, anon;
revoke all on function public.viewer_seeks_match(public.members, public.members) from public, anon;
grant execute on function public.viewer_seeks(public.members) to authenticated;
grant execute on function public.viewer_seeks_match(public.members, public.members) to authenticated;

-- Pour toi (for_you) et Live au hasard (live_search) : même corps qu'avant, seule la règle
-- « Je recherche » de la personne connectée passe par viewer_seeks_match.
do $$
declare
  f text;
  def text;
begin
  foreach f in array array['public.for_you(integer, text)', 'public.live_search(integer, boolean)'] loop
    if to_regprocedure(f) is null then continue; end if;
    def := pg_get_functiondef(to_regprocedure(f));
    def := replace(def, 'public.seeks_match(me, v)', 'public.viewer_seeks_match(me, v)');
    def := replace(def, 'public.seeks_match(mine, m)', 'public.viewer_seeks_match(mine, m)');
    execute def;
  end loop;
end $$;

-- Aperçu « compte gratuit » pour l'administrateur (Avishay, 2/12) : son compte est admin,
-- donc tout lui était ouvert (ville, genre…). Avec members.privacy.previewFree = true,
-- l'offre de l'admin redevient celle de son abonnement réel (gratuit) pour Pour toi, le Live
-- et la page des offres ; ses pouvoirs d'administration (tableau de bord, modération) restent.
-- Un membre ne peut que se retirer des droits : aucun risque à le laisser écrire ce drapeau.
create or replace function public.plan_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_admin() and not coalesce((
    select (m.privacy->>'previewFree')::boolean from public.members m where m.id = (auth.uid())::text), false);
$$;
revoke all on function public.plan_admin() from public, anon;
grant execute on function public.plan_admin() to authenticated;

create or replace function public.my_plan_id()
returns text language sql stable security definer set search_path = '' as $$
  select case when public.plan_admin() then 'cercle'
    else coalesce((select public.member_plan(m) from public.members m where m.id = (auth.uid())::text), 'free') end;
$$;

create or replace function public.can_filter_live()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.plan_admin() or coalesce((select live_filters from public.plans where id = public.my_plan_id()), false);
$$;

create or replace function public.can_browse_other_city()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.plan_admin() or coalesce((select other_city from public.plans where id = public.my_plan_id()), false);
$$;

-- my_plan : isAdmin suit l'aperçu, et adminPreviewFree dit à l'app qu'il est actif.
do $$
declare def text;
begin
  def := pg_get_functiondef(to_regprocedure('public.my_plan()'));
  def := replace(def, '''isAdmin'', public.is_admin(),', '''isAdmin'', public.plan_admin(), ''adminPreviewFree'', public.is_admin() and not public.plan_admin(),');
  execute def;
end $$;

-- ZIV : un gratuit généreux (Avishay, 04/12 : « bien plus que 20 actions dans un compte gratuit »).
-- Gratuit : 30 réactions par jour (au lieu de 10), 12 profils par jour dans Pour toi (au lieu de 8).
-- Plus : 100 réactions par jour (au lieu de 60), 25 profils (au lieu de 20). Cercle inchangé (illimité, 40).
-- Les Croisés (5 en gratuit, 10 en Plus) sont décidés par l'app (@kapara/config), rien en base.
-- Une sélection du jour déjà tirée est complétée jusqu'à la nouvelle limite (for_you, 03/12).
update public.plans set likes_per_day = 30, picks_per_day = 12 where id = 'free';
update public.plans set likes_per_day = 100, picks_per_day = 25 where id = 'plus';

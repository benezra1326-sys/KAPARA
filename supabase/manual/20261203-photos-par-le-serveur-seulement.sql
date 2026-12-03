-- À coller dans Supabase SEULEMENT APRÈS : (1) déploiement de la fonction `photo`
-- (supabase functions deploy photo) et (2) mise en ligne de l'app qui l'utilise.
-- Avant, l'app envoyait les photos directement : ce script le lui interdirait.
--
-- Effet : plus personne ne peut déposer un fichier dans le bucket `photos` lui-même.
-- Seule la fonction `photo` (qui vérifie que c'est un vrai JPEG et retire EXIF/GPS) y écrit.
-- Les membres gardent le droit de voir et de supprimer leurs propres photos.
drop policy if exists "photos : j'ajoute dans mon dossier" on storage.objects;
drop policy if exists "photos : je remplace les miennes" on storage.objects;
update storage.buckets set allowed_mime_types = array['image/jpeg'], file_size_limit = 5242880 where id = 'photos';

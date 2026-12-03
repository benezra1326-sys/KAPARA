-- ZIV: Homme / Femme only (03/12). Preferences drop "nonbinary"; a profile still using it
-- stops the migration (its gender is the member's to choose, never ours).
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "Profile" WHERE "gender"::text = 'nonbinary') THEN
    RAISE EXCEPTION 'Profiles still use gender nonbinary: ask those members to choose before migrating';
  END IF;
END $$;
UPDATE "Preferences" SET "genders" = array_remove("genders", 'nonbinary');
ALTER TYPE "Gender" RENAME TO "Gender_old";
CREATE TYPE "Gender" AS ENUM ('woman', 'man');
ALTER TABLE "Preferences" ALTER COLUMN "genders" TYPE "Gender"[] USING ("genders"::text[]::"Gender"[]);
ALTER TABLE "Profile" ALTER COLUMN "gender" TYPE "Gender" USING ("gender"::text::"Gender");
DROP TYPE "Gender_old";

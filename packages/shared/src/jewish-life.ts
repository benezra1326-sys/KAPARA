import { z } from 'zod';
import { sensitive } from './visibility';

/**
 * Optional, nuanced questions about Jewish life. Option ids are stable keys;
 * labels live in i18n catalogues so each country can phrase them its own way.
 * Never binary, always skippable, always editable, never inferred.
 */
export const PracticeRelation = z.enum([
  'cultural', 'traditional', 'masorti', 'liberal_reform', 'modern_orthodox',
  'orthodox', 'haredi', 'spiritual', 'exploring', 'secular', 'other',
]);
export const ImportanceOfJewishPartner = z.enum([
  'essential', 'important', 'open_to_jewish_life', 'not_a_criterion',
]);
export const ShabbatPractice = z.enum([
  'full_observance', 'friday_dinner', 'sometimes', 'family_occasions', 'not_currently', 'other',
]);
export const HolidaysPractice = z.enum([
  'all_major', 'high_holidays_and_pesach', 'some', 'cultural_only', 'not_currently',
]);
export const KashrutPractice = z.enum([
  'strict_home_and_out', 'kosher_home_flexible_out', 'no_pork_seafood', 'vegetarian_for_kashrut', 'not_kosher', 'other',
]);
export const CommunityAttendance = z.enum([
  'weekly', 'monthly', 'holidays', 'events_only', 'rarely', 'none',
]);
export const TraditionPlace = z.enum(['central', 'important', 'occasional', 'personal_choice']);
export const RelationshipIntent = z.enum([
  'marriage', 'long_term', 'see_where_it_goes', 'friendship_first', 'not_sure_yet',
]);
export const ChildrenWish = z.enum([
  'want', 'have_and_want_more', 'have_no_more', 'open', 'dont_want', 'not_sure',
]);


/* Profile answers added 03/12 (benchmark « Les questions et les critères »). */
export const Situation = z.enum(['never_married', 'divorced', 'widowed']);
export const Education = z.enum(['high_school', 'vocational', 'bachelor', 'master', 'doctorate', 'yeshiva_seminary', 'other']);
export const Smoking = z.enum(['never', 'socially', 'regularly', 'quitting']);
export const Drinking = z.enum(['never', 'rarely', 'socially', 'regularly']);
export const LivingPlan = z.enum(['stay', 'aliyah', 'open_to_move', 'not_sure']);
export const MoveHorizon = z.enum(['within_1y', 'in_1_3y', 'in_3_5y', 'someday']);
export const Houppa = z.enum(['wanted', 'indifferent', 'no']);
export const KidsSchool = z.enum(['jewish', 'public', 'decide_together']);
export const ConversionOpenness = z.enum(['yes', 'maybe', 'no']);
export const HebrewLevel = z.enum(['none', 'basics', 'conversational', 'fluent', 'native']);

export const JewishLife = z.object({
  practice: sensitive(PracticeRelation),
  partnerImportance: sensitive(ImportanceOfJewishPartner),
  shabbat: sensitive(ShabbatPractice),
  holidays: sensitive(HolidaysPractice),
  kashrutHome: sensitive(KashrutPractice),
  kashrutOutside: sensitive(KashrutPractice),
  community: sensitive(CommunityAttendance),
  communityName: sensitive(z.string().max(80)),
  traditionPlace: sensitive(TraditionPlace),
  culturalBackground: sensitive(z.array(z.string().max(40)).max(6)), // free tags, member-provided only
  relationshipIntent: sensitive(RelationshipIntent),
  children: sensitive(ChildrenWish),
  houppa: sensitive(Houppa),
  kidsSchool: sensitive(KidsSchool),
  livingPlan: sensitive(LivingPlan),
  moveHorizon: sensitive(MoveHorizon),
  hebrew: sensitive(HebrewLevel),
  conversionOpenness: sensitive(ConversionOpenness),
  // Personal, not religious (not GDPR art. 9), but stored the same way: optional, member-controlled visibility.
  situation: sensitive(Situation),
  height: sensitive(z.number().int().min(120).max(230)), // cm
  job: sensitive(z.string().max(60)),
  education: sensitive(Education),
  smoking: sensitive(Smoking),
  drinking: sensitive(Drinking),
});
export type JewishLife = z.infer<typeof JewishLife>;

/** Answers that say nothing about religion: no special-category consent screen, shown to members by default. */
export const PERSONAL_FIELDS = ['situation', 'height', 'job', 'education', 'smoking', 'drinking'] as const satisfies readonly (keyof JewishLife)[];

export const JEWISH_LIFE_FIELDS = Object.keys(JewishLife.shape) as (keyof JewishLife)[];

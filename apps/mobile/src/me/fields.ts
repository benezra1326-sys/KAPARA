import type { TFunction } from 'i18next';
import {
  ChildrenWish, CommunityAttendance, ConversionOpenness, Drinking, Education, HebrewLevel, HolidaysPractice, Houppa, ImportanceOfJewishPartner,
  KashrutPractice, KidsSchool, LivingPlan, MoveHorizon, PERSONAL_FIELDS, PracticeRelation, RelationshipIntent,
  ShabbatPractice, Situation, Smoking, TraditionPlace, type JewishLife,
} from '@kapara/shared';

export type JLKey = keyof JewishLife;
export type FieldKind = 'single' | 'text' | 'tags' | 'height';
type Answers = Partial<JewishLife>;
export interface FieldMeta {
  key: JLKey; kind: FieldKind; options?: readonly string[];
  /** Adaptive questions: hidden while this returns false (an answer already given is kept). */
  showIf?: (a: Answers) => boolean;
}

const val = (a: Answers, k: JLKey) => (a[k]?.preferNotToSay ? null : a[k]?.value);
/** Personal answers (height, job…): no religious data, so no special-category consent screen. */
export const isPersonal = (k: string) => (PERSONAL_FIELDS as readonly string[]).includes(k);
const OBSERVANT = ['traditional', 'masorti', 'modern_orthodox', 'orthodox', 'haredi'];
export const HEIGHT = { min: 140, max: 210, default: 170 } as const;

/**
 * UI metadata for the Jewish-life questions. Option ids come from the shared
 * zod enums; labels live in i18n (`jl.options.<key>.<id>`) so each locale or
 * country can phrase movements and practices its own way.
 */
export const FIELD_GROUPS: { id: string; fields: FieldMeta[] }[] = [
  { id: 'tradition', fields: [
    { key: 'practice', kind: 'single', options: PracticeRelation.options },
    { key: 'partnerImportance', kind: 'single', options: ImportanceOfJewishPartner.options },
    // Asked only to traditionaliste members or more observant (Avishay, 3/12).
    { key: 'conversionOpenness', kind: 'single', options: ConversionOpenness.options, showIf: (a) => OBSERVANT.includes(String(val(a, 'practice'))) },
    { key: 'traditionPlace', kind: 'single', options: TraditionPlace.options },
  ] },
  { id: 'rhythm', fields: [
    { key: 'shabbat', kind: 'single', options: ShabbatPractice.options },
    { key: 'holidays', kind: 'single', options: HolidaysPractice.options },
  ] },
  { id: 'kashrut', fields: [
    { key: 'kashrutHome', kind: 'single', options: KashrutPractice.options },
    // A member with no kashrut at home isn't asked about outside (benchmark: adaptive questions).
    { key: 'kashrutOutside', kind: 'single', options: KashrutPractice.options, showIf: (a) => val(a, 'kashrutHome') !== 'not_kosher' },
  ] },
  { id: 'community', fields: [
    { key: 'community', kind: 'single', options: CommunityAttendance.options },
    { key: 'communityName', kind: 'text' },
    { key: 'culturalBackground', kind: 'tags' },
  ] },
  { id: 'future', fields: [
    { key: 'relationshipIntent', kind: 'single', options: RelationshipIntent.options },
    { key: 'children', kind: 'single', options: ChildrenWish.options },
    { key: 'houppa', kind: 'single', options: Houppa.options },
    { key: 'kidsSchool', kind: 'single', options: KidsSchool.options },
  ] },
  { id: 'place', fields: [
    { key: 'livingPlan', kind: 'single', options: LivingPlan.options },
    { key: 'moveHorizon', kind: 'single', options: MoveHorizon.options, showIf: (a) => ['aliyah', 'open_to_move'].includes(String(val(a, 'livingPlan'))) },
    { key: 'hebrew', kind: 'single', options: HebrewLevel.options },
  ] },
];

/** "Ma vie" (/profile/about): personal answers, shown on the profile like Hinge's info line. */
export const ABOUT_GROUPS: { id: string; fields: FieldMeta[] }[] = [
  { id: 'about', fields: [
    { key: 'situation', kind: 'single', options: Situation.options },
    { key: 'height', kind: 'height' },
    { key: 'job', kind: 'text' },
    { key: 'education', kind: 'single', options: Education.options },
  ] },
  { id: 'habits', fields: [
    { key: 'smoking', kind: 'single', options: Smoking.options },
    { key: 'drinking', kind: 'single', options: Drinking.options },
  ] },
];

/** Every Jewish-life question (Vie juive page and its counters). */
export const JEWISH_FIELDS: FieldMeta[] = FIELD_GROUPS.flatMap((g) => g.fields);
export const ABOUT_FIELDS: FieldMeta[] = ABOUT_GROUPS.flatMap((g) => g.fields);
export const ALL_FIELDS: FieldMeta[] = [...ABOUT_FIELDS, ...JEWISH_FIELDS];
export const shown = (f: FieldMeta, a: Answers) => !f.showIf || f.showIf(a);
export const fieldMeta = (key: string) => ALL_FIELDS.find((f) => f.key === key);

/** Asked during onboarding; everything else lives in the profile editor. */
export const ONBOARDING_FIELDS: JLKey[] = ['practice', 'partnerImportance', 'shabbat', 'kashrutHome', 'relationshipIntent'];

/** Cultural/community ties offered as suggestions; members can type their own. */
export const CULTURAL_TAG_SUGGESTIONS = ['sephardi', 'ashkenazi', 'mizrahi', 'tunisian', 'moroccan', 'algerian', 'israeli', 'russian_speaking', 'italian', 'yemenite', 'ethiopian', 'mixed'] as const;

/** Languages a member can list (ISO 639-1 / 639-3 for Ladino & Yiddish). */
export const LANGUAGE_OPTIONS = ['fr', 'en', 'he', 'es', 'ru', 'ar', 'it', 'de', 'pt', 'yi', 'lad'] as const;

/** Human label for a member's own answer (editor and privacy lists). */
export function answerLabel(t: TFunction, meta: FieldMeta, f?: { value: unknown; preferNotToSay?: boolean }): string {
  if (!f) return t('edit.notAnswered');
  if (f.preferNotToSay) return t('common.preferNotToSay');
  const v = f.value;
  if (v === null || v === undefined || (Array.isArray(v) && !v.length)) return t('edit.notAnswered');
  if (Array.isArray(v)) return v.map((x) => t(`jl.tags.${x}`, { defaultValue: x })).join(', ');
  if (meta.kind === 'height' && typeof v === 'number') return heightLabel(t, v);
  return meta.kind === 'single' ? t(`jl.options.${meta.key}.${String(v)}`) : String(v);
}

/** 178 → « 1,78 m » (fr/he) or « 178 cm » per locale. */
export const heightLabel = (t: TFunction, cm: number) => t('jl.heightValue', { cm, m: (cm / 100).toFixed(2).replace('.', t('jl.decimal')) });


/** Prompts shown on a profile (the API accepts up to 4; the benchmark keeps 3). */
export const MAX_PROMPTS = 3;

import type { Href } from 'expo-router';
import { ALL_FIELDS, MAX_PROMPTS } from './fields';
import { storesData, type MyProfile } from './store';

/** Photos worth having: one makes the profile visible, three make it convincing. */
export const GOOD_PHOTOS = 3;

export type StepId = 'photo' | 'photos' | 'headline' | 'prompt' | 'prompts' | 'jewish';
export interface Step { id: StepId; done: boolean; href: Href }

/**
 * What makes a profile complete, in the order a member should do it. Shared
 * by "Moi" and "Mon profil" so both point to the same next step. Vie juive
 * counts once (any answer), since every question there is optional.
 */
export function profileSteps(me: Pick<MyProfile, 'photos' | 'headline' | 'prompts' | 'jewishLife'>): Step[] {
  const photos = me.photos.filter((p) => (p as { status?: string }).status !== 'error').length;
  return [
    { id: 'photo', done: photos >= 1, href: '/profile/edit' },
    { id: 'headline', done: !!me.headline.trim(), href: '/profile/basics' },
    { id: 'prompt', done: me.prompts.length >= 1, href: '/profile/prompt' },
    { id: 'photos', done: photos >= GOOD_PHOTOS, href: '/profile/edit' },
    { id: 'jewish', done: jewishAnswered(me) > 0, href: '/profile/jewish' },
    { id: 'prompts', done: me.prompts.length >= MAX_PROMPTS, href: '/profile/prompt' },
  ];
}

export function jewishAnswered(me: Pick<MyProfile, 'jewishLife'>): number {
  return ALL_FIELDS.filter((f) => { const v = me.jewishLife[f.key]; return !!v && storesData(v); }).length;
}

/** 0–100, and the first step not done yet (undefined when everything is there). */
export function completion(me: Pick<MyProfile, 'photos' | 'headline' | 'prompts' | 'jewishLife'>) {
  const steps = profileSteps(me);
  const done = steps.filter((s) => s.done).length;
  return { percent: Math.round((done / steps.length) * 100), next: steps.find((s) => !s.done), steps };
}

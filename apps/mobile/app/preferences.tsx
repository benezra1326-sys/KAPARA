import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View, type ScrollViewInstance } from 'react-native';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { MATCHABLE_FIELDS, type MatchableField } from '@kapara/shared';
import { hitSlop, radius, space } from '@kapara/design';
import { DEMO_MODE } from '../src/api/client';
import { CLOUD } from '../src/cloud/client';
import {
  AGE_MAX, AGE_MIN, CRITERIA, DISTANCE_STEPS, GENDERS, criterionOf, samePrefs, useSavePreferences, usePreferences, withCriterion,
  type Criterion, type Prefs,
} from '../src/me/preferences';
import { useTheme } from '../src/theme';
import { Button, ChoiceList, Chips, CitySheet, EmptyState, Icon, Row, Screen, Section, Sheet, Text } from '../src/ui';
import { useBrowseRegion } from '../src/me/browse';
import { cityOf } from '../src/me/identity';
import { meStore, storesData, useMe, type SensitiveField } from '../src/me/store';
import { useSaveMe } from '../src/me/api';
import { openPaywall, usePlan } from '../src/premium/store';

/**
 * "Qui je recherche": who the member wants to meet. Two blocks only:
 * l'essentiel (ville, genre, âge, distance) and "ce qui compte pour moi"
 * (projet de vie, vie juive), each criterion being sans importance, une
 * préférence or indispensable. Everything saves by itself (Avishay, 3/12:
 * one save model, no "Enregistrer" to forget). Only answers other members
 * chose to share for matching are compared; someone who hasn't answered is
 * never excluded.
 */
const SAVE_DELAY = 700;
const LIFE: MatchableField[] = ['relationshipIntent', 'children'];

export default function PreferencesScreen() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const q = usePreferences();
  const save = useSavePreferences();
  const saveMe = useSaveMe();
  const [draft, setDraft] = useState<Prefs | null>(null);
  const [editing, setEditing] = useState<MatchableField | null>(null);
  const [cityOpen, setCityOpen] = useState(false);
  const [allCriteria, setAllCriteria] = useState(false);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const browse = useBrowseRegion();
  const me = useMe();
  // Choosing the gender is paid (Avishay, 2/12): free sees everyone. The database applies the same rule.
  const plan = usePlan();
  const choose = plan.data?.liveFiltersAllowed ?? false;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<Prefs | null>(null);

  useEffect(() => { if (q.data && !draft) setDraft(q.data); }, [q.data, draft]);

  const isValid = (p: Prefs) => p.genders.length > 0 && p.ageMin <= p.ageMax;
  const valid = !!draft && isValid(draft);

  const flush = () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const p = pending.current;
    pending.current = null;
    if (!p) return;
    setStatus('saving');
    save.mutate(p, {
      onSuccess: () => { if (!pending.current) setStatus('saved'); },
      onError: () => setStatus('error'),
    });
  };
  // Leaving saves what is still waiting: nothing is ever lost by closing.
  useEffect(() => () => flush(), []); // eslint-disable-line react-hooks/exhaustive-deps

  const update = (next: Prefs, now = false) => {
    setDraft(next);
    if (!isValid(next) || samePrefs(next, q.data ?? next) && !q.data?.isDefault && !pending.current) return;
    pending.current = next;
    setStatus('saving');
    if (timer.current) clearTimeout(timer.current);
    if (now) flush(); else timer.current = setTimeout(flush, SAVE_DELAY);
  };

  // Opened from a shared link or after a reload, the web demo has no screen to go back to.
  const close = () => { flush(); if (router.canGoBack()) router.back(); else router.replace('/moi'); };

  if (q.isLoading || (!draft && !q.isError)) {
    return <Screen back="back" title={t('preferences.title')}><ActivityIndicator style={{ marginTop: space.xxxl }} color={c.accent} /></Screen>;
  }
  if (q.isError || !draft) {
    return (
      <Screen back="back" title={t('preferences.title')}>
        <EmptyState title={t('errors.network')} action={{ label: t('common.retry'), onPress: () => void q.refetch() }} />
      </Screen>
    );
  }

  const set = (patch: Partial<Prefs>) => update({ ...draft, ...patch });
  const toggleGender = (g: string) => set({ genders: draft.genders.includes(g as Prefs['genders'][number]) ? draft.genders.filter((x) => x !== g) : [...draft.genders, g as Prefs['genders'][number]] });
  const saveCriterion = (key: MatchableField, cr: Criterion) => {
    setEditing(null);
    update(withCriterion(draft, key, cr), true);
    void Haptics.selectionAsync();
  };
  // One tap: my own answer (already given, already consented) now counts for suggestions too.
  const useMine = (key: MatchableField) => {
    const f = meStore.get().jewishLife[key];
    if (!f) return;
    meStore.setField(key, { ...f, useForMatching: true }, false);
    saveMe.mutate({ answers: { [key]: meStore.get().jewishLife[key] ?? null } });
  };
  const life = CRITERIA.filter((k) => LIFE.includes(k));
  const jewish = CRITERIA.filter((k) => !LIFE.includes(k));
  const activeJewish = jewish.filter((k) => criterionOf(draft, k).mode !== 'none');
  const criterionRows = (keys: MatchableField[]) => keys.map((key, i) => {
    const cr = criterionOf(draft, key);
    return (
      <Row key={key} first={i === 0} title={t(`jl.short.${key}`)} onPress={() => setEditing(key)} value={summary(t, key, cr)}
        trailing={cr.mode === 'dealbreaker' ? <Tag label={t('preferences.mode.dealbreaker')} strong /> : cr.mode === 'soft' ? <Tag label={t(`preferences.weight.${cr.weight}`)} /> : undefined} />
    );
  });

  return (
    <Screen
      title={t('preferences.title')}
      right={<Button kind="ghost" label={t('common.done')} onPress={close} />}
    >
      <View style={{ paddingHorizontal: space.xl, gap: space.sm, marginBottom: space.xl }}>
        <Text tone="textMuted">{t('preferences.intro')}</Text>
        <SaveLine status={status} onRetry={() => { pending.current = draft; flush(); }} />
        {DEMO_MODE && !CLOUD ? (
          <View style={{ paddingHorizontal: space.lg, paddingVertical: space.sm, borderRadius: radius.md, backgroundColor: c.surfaceAlt }}>
            <Text variant="caption" tone="textMuted">{t('preferences.demoNotice')}</Text>
          </View>
        ) : null}
      </View>

      <Heading title={t('preferences.basicsTitle')} intro={t('preferences.basicsIntro')} />
      <Block title={t('preferences.cityBlock')} value={cityOf(browse.code)}>
        <Text variant="caption" tone="textMuted">{t('preferences.cityNote', { home: cityOf(browse.home) })}</Text>
        <Button kind="secondary" icon="pin" label={t('preferences.change')} onPress={() => setCityOpen(true)} style={{ alignSelf: 'flex-start' }} />
        <CitySheet visible={cityOpen} onClose={() => setCityOpen(false)} />
      </Block>

      <Block title={t('profile.seeking')} value={choose ? undefined : t('preferences.everyone')}>
        {choose ? (
          <>
            <Chips label={t('profile.seeking')} values={draft.genders} onToggle={toggleGender}
              options={GENDERS.map((g) => ({ id: g, label: t(`profile.gender.${g}`) }))} />
            {!valid ? <Text variant="caption" style={{ color: c.danger }} accessibilityLiveRegion="polite">{t('preferences.gendersRequired')}</Text> : null}
          </>
        ) : (
          <>
            <Text variant="caption" tone="textMuted">{t('preferences.genderLocked')}</Text>
            <Button kind="secondary" icon="lock" label={t('preferences.unlockFilters')} onPress={() => openPaywall('gender')} style={{ alignSelf: 'flex-start' }} />
          </>
        )}
      </Block>

      <Block title={t('preferences.age')} value={t('preferences.ageRange', { min: draft.ageMin, max: draft.ageMax })}>
        <View style={{ flexDirection: 'row', gap: space.md }}>
          <Stepper label={t('preferences.ageFrom')} value={draft.ageMin} min={AGE_MIN} max={draft.ageMax} onChange={(ageMin) => set({ ageMin })} />
          <Stepper label={t('preferences.ageTo')} value={draft.ageMax} min={draft.ageMin} max={AGE_MAX} onChange={(ageMax) => set({ ageMax })} />
        </View>
      </Block>

      {/* The real backend matches by city only: no distance setting that would do nothing. */}
      {!CLOUD ? <Block title={t('preferences.distance')} value={t('preferences.distanceKm', { km: draft.maxDistanceKm })} hint={t('preferences.distanceHint')}>
        <Chips label={t('preferences.distance')} values={[String(draft.maxDistanceKm)]}
          onToggle={(id) => set({ maxDistanceKm: Number(id) })}
          options={DISTANCE_STEPS.map((km) => ({ id: String(km), label: t('preferences.km', { km }) }))} />
      </Block> : null}

      <Heading title={t('preferences.criteria')} intro={t('preferences.criteriaIntro')} />
      {life.length ? <Section title={t('jl.groups.future')}>{criterionRows(life)}</Section> : null}
      {/* Only the criteria in use are listed; the others are one tap away (8 "Sans importance" rows were too long). */}
      <Section title={t('jewishLife.sectionTitle')} footnote={t('preferences.dealbreakersHint')}>
        {criterionRows(allCriteria ? jewish : activeJewish)}
        {!allCriteria && activeJewish.length < jewish.length ? (
          <Row first={!activeJewish.length} title={t(activeJewish.length ? 'preferences.moreCriteria' : 'preferences.addCriteria', { n: jewish.length - activeJewish.length })}
            value={t('preferences.criteriaExamples')} onPress={() => setAllCriteria(true)} trailing={<Text tone="accent" variant="heading">＋</Text>} />
        ) : null}
      </Section>

      {editing ? (
        <CriterionSheet field={editing} initial={criterionOf(draft, editing)} mine={me.jewishLife[editing]} consented={!!me.consents[editing]} onClose={() => setEditing(null)}
          onUseMine={() => useMine(editing)}
          onDone={(cr) => saveCriterion(editing, cr)}
          onAnswer={() => { const key = editing; setEditing(null); router.push({ pathname: '/profile/field/[key]', params: { key } }); }} />
      ) : null}
    </Screen>
  );
}

function Heading({ title, intro }: { title: string; intro?: string }) {
  return (
    <View style={{ paddingHorizontal: space.xl, gap: space.xs, marginBottom: space.md, marginTop: space.sm }}>
      <Text variant="heading" accessibilityRole="header">{title}</Text>
      {intro ? <Text tone="textMuted">{intro}</Text> : null}
    </View>
  );
}

/** "Enregistré automatiquement" / "Enregistrement…" / failure with retry. */
function SaveLine({ status, onRetry }: { status: 'idle' | 'saving' | 'saved' | 'error'; onRetry: () => void }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  if (status === 'error') {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }} accessibilityLiveRegion="polite">
        <Text variant="caption" style={{ color: c.danger, flex: 1 }}>{t('preferences.saveFailed')}</Text>
        <Button kind="ghost" label={t('common.retry')} onPress={onRetry} />
      </View>
    );
  }
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }} accessibilityLiveRegion="polite">
      {status === 'saved' ? <Icon name="check" size={14} color={c.accent} /> : null}
      <Text variant="caption" tone={status === 'saved' ? 'accent' : 'textSubtle'}>
        {t(status === 'saving' ? 'preferences.saving' : status === 'saved' ? 'preferences.savedAll' : 'preferences.autosave')}
      </Text>
    </View>
  );
}

function summary(t: TFunction, key: MatchableField, cr: Criterion) {
  if (cr.mode === 'none') return t('preferences.mode.none');
  return cr.values.map((v) => t(`jl.options.${key}.${v}`)).join(', ');
}

function Block({ title, value, hint, children }: { title: string; value?: string; hint?: string; children: React.ReactNode }) {
  const { c } = useTheme();
  return (
    <View style={{ marginHorizontal: space.lg, marginBottom: space.lg, padding: space.xl, gap: space.md, borderRadius: radius.lg, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.md }}>
        <Text variant="overline" tone="textSubtle" accessibilityRole="header">{title}</Text>
        {value ? <Text variant="quote">{value}</Text> : null}
      </View>
      {children}
      {hint ? <Text variant="caption" tone="textSubtle">{hint}</Text> : null}
    </View>
  );
}

function Tag({ label, strong }: { label: string; strong?: boolean }) {
  const { c } = useTheme();
  return (
    <View style={{ paddingHorizontal: space.md, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: strong ? c.text : c.accentSoft }}>
      <Text variant="caption" style={{ color: strong ? c.bg : c.text }}>{label}</Text>
    </View>
  );
}

/** −/+ control; exposed to screen readers as a single adjustable value. */
function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  const { c } = useTheme();
  const step = (d: number) => { const n = Math.min(max, Math.max(min, value + d)); if (n !== value) { void Haptics.selectionAsync(); onChange(n); } };
  const btn = (d: number, glyph: string, disabled: boolean) => (
    <Pressable onPress={() => step(d)} disabled={disabled} accessibilityElementsHidden importantForAccessibility="no"
      style={({ pressed }) => ({ width: hitSlop, height: hitSlop, borderRadius: hitSlop / 2, alignItems: 'center', justifyContent: 'center',
        backgroundColor: pressed ? c.surfaceAlt : c.bg, borderWidth: 1, borderColor: c.border, opacity: disabled ? 0.35 : 1 })}>
      <Text variant="heading">{glyph}</Text>
    </Pressable>
  );
  return (
    <View accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ min, max, now: value }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
      style={{ flex: 1, gap: space.sm }}>
      <Text variant="caption" tone="textMuted">{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        {btn(-1, '−', value <= min)}
        <Text variant="title" style={{ fontVariant: ['tabular-nums'] }}>{value}</Text>
        {btn(1, '+', value >= max)}
      </View>
    </View>
  );
}

function CriterionSheet({ field, initial, mine, consented, onClose, onDone, onAnswer, onUseMine }: {
  field: MatchableField; initial: Criterion; mine?: SensitiveField; consented: boolean; onClose: () => void; onDone: (c: Criterion) => void; onAnswer: () => void; onUseMine: () => void;
}) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const [cr, setCr] = useState<Criterion>(initial);
  const scroll = useRef<ScrollViewInstance>(null);
  const options = MATCHABLE_FIELDS[field] as readonly string[];
  const toggle = (v: string) => setCr({ ...cr, values: cr.values.includes(v) ? cr.values.filter((x) => x !== v) : [...cr.values, v] });
  const needsValues = cr.mode !== 'none' && !cr.values.length;
  const canUse = !!mine && consented && storesData(mine) && !mine.preferNotToSay && typeof mine.value === 'string';
  return (
    <Sheet visible onClose={onClose}>
      <Text variant="heading" accessibilityRole="header">{t(`jl.short.${field}`)}</Text>
      <ScrollView ref={scroll} style={{ flexShrink: 1 }} contentContainerStyle={{ gap: space.lg }}>
      <ChoiceList label={t(`jl.short.${field}`)} value={cr.mode} onChange={(mode) => {
        setCr({ ...cr, mode: mode as Criterion['mode'] });
        // The answers to pick appear under the three modes: bring them into view on a phone.
        if (mode !== 'none') setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
      }}
        options={(['none', 'soft', 'dealbreaker'] as const).map((m) => ({ id: m, label: t(`preferences.mode.${m}`), hint: t(`preferences.modeHint.${m}`) }))} />
      {cr.mode !== 'none' ? (
        <View style={{ gap: space.md }}>
          <Text variant="label">{t(cr.mode === 'dealbreaker' ? 'preferences.valuesDealbreaker' : 'preferences.valuesSoft')}</Text>
          <Chips label={t(`jl.short.${field}`)} values={cr.values} onToggle={toggle}
            options={options.map((v) => ({ id: v, label: t(`jl.options.${field}.${v}`) }))} />
          {cr.mode === 'soft' ? (
            <>
              <Text variant="label">{t('preferences.importance')}</Text>
              <Chips label={t('preferences.importance')} values={[String(cr.weight)]} onToggle={(w) => setCr({ ...cr, weight: Number(w) as Criterion['weight'] })}
                options={([1, 2, 3] as const).map((w) => ({ id: String(w), label: t(`preferences.weight.${w}`) }))} />
            </>
          ) : <Text variant="caption" tone="textMuted">{t('preferences.dealbreakersHint')}</Text>}
        </View>
      ) : null}
        {cr.mode !== 'none' && !(mine && storesData(mine) && mine.useForMatching) ? (
          <View style={{ padding: space.lg, gap: space.sm, borderRadius: radius.md, backgroundColor: c.surfaceAlt }}>
            {canUse ? (
              <>
                <Text variant="caption" tone="textMuted">{t('preferences.useMineHint', { answer: t(`jl.options.${field}.${String(mine!.value)}`) })}</Text>
                <Button kind="secondary" label={t('preferences.useMine')} onPress={onUseMine} style={{ alignSelf: 'flex-start' }} />
              </>
            ) : (
              <>
                <Text variant="caption" tone="textMuted">{t('preferences.yourAnswerHint')}</Text>
                <Button kind="secondary" label={t('preferences.yourAnswer')} onPress={onAnswer} style={{ alignSelf: 'flex-start' }} />
              </>
            )}
          </View>
        ) : cr.mode !== 'none' && mine?.useForMatching ? <Text variant="caption" tone="accent">{t('preferences.mineUsed')}</Text> : null}
      </ScrollView>
      {needsValues ? <Text variant="caption" style={{ color: c.danger }} accessibilityLiveRegion="polite">{t('preferences.pickOne')}</Text> : null}
      <Button label={t('common.save')} disabled={needsValues} onPress={() => onDone(cr)} />
    </Sheet>
  );
}

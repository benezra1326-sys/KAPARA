import { Image } from 'expo-image';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { REGIONS } from '@kapara/config';
import { fonts, radius, shadow, space } from '@kapara/design';
import { notify } from '../account/confirm';
import {
  adminReviews, adminVerifications, decideReview, decideVerification, loadTrustSettings, saveTrustSetting,
  type LiveSlot, type PendingReview, type PendingVerification, type TrustSettings,
} from '../cloud/trust';
import { useTheme } from '../theme';
import { Button, Text } from '../ui';
import { SwitchRow } from '../ui/Rows';

const cityOf = (code: string) => REGIONS.find((r) => r.code === code)?.city ?? code;

/** Administration, « Confiance » tab: launch switches, selfies to check, new profiles to review. */
export function TrustTab() {
  return (
    <View style={{ gap: space.xl }}>
      <Settings />
      <Verifications />
      <Reviews />
    </View>
  );
}

function Panel({ children, style }: { children: ReactNode; style?: object }) {
  const { c } = useTheme();
  return <View style={[{ backgroundColor: c.surface, borderRadius: radius.lg, padding: space.xl, gap: space.md }, shadow.card, style]}>{children}</View>;
}

function Settings() {
  const { t } = useTranslation();
  const [s, setS] = useState<TrustSettings | null>(null);
  useEffect(() => { void loadTrustSettings().then(setS); }, []);
  if (!s) return null;
  const change = <K extends keyof TrustSettings>(k: K, v: TrustSettings[K]) => {
    const before = s;
    setS({ ...s, [k]: v });
    void saveTrustSetting(k, v).catch(() => { setS(before); notify(t('common.error'), t('errors.generic')); });
  };
  return (
    <View style={{ gap: space.md }}>
      <Text variant="heading">{t('trust.admin.settingsTitle')}</Text>
      <Panel style={{ padding: 0, gap: 0 }}>
        <SwitchRow first title={t('trust.admin.reviewNew')} description={t(s.reviewNewProfiles ? 'trust.admin.reviewNewOn' : 'trust.admin.reviewNewOff')}
          value={s.reviewNewProfiles} onValueChange={(v) => change('reviewNewProfiles', v)} />
        <SwitchRow title={t('trust.admin.liveVerified')} description={t(s.liveVerifiedOnly ? 'trust.admin.liveVerifiedOn' : 'trust.admin.liveVerifiedOff')}
          value={s.liveVerifiedOnly} onValueChange={(v) => change('liveVerifiedOnly', v)} />
        <SwitchRow title={t('trust.admin.liveSlots')} description={t(s.liveMode === 'slots' ? 'trust.admin.liveSlotsOn' : 'trust.admin.liveSlotsOff', { slots: describeSlots(s.liveSlots, t) })}
          value={s.liveMode === 'slots'} onValueChange={(v) => change('liveMode', v ? 'slots' : 'open')} />
      </Panel>
      <SlotsEditor slots={s.liveSlots} onSave={(v) => change('liveSlots', v)} />
    </View>
  );
}

export function describeSlots(slots: LiveSlot[], t: TFunction) {
  return slots.map((x) => t('trust.slot', { day: t(`trust.days.${x.dow}`), start: x.start, end: x.end })).join(', ') || t('trust.admin.noSlot');
}

/** Slots as text, one per line: « jeudi 21:00-22:30 ». Days 0 (Sunday) to 6. */
function SlotsEditor({ slots, onSave }: { slots: LiveSlot[]; onSave: (v: LiveSlot[]) => void }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const toText = (l: LiveSlot[]) => l.map((x) => `${x.dow} ${x.start}-${x.end}`).join('\n');
  const [text, setText] = useState(toText(slots));
  const parse = (): LiveSlot[] | null => {
    const out: LiveSlot[] = [];
    for (const line of text.split('\n').map((x) => x.trim()).filter(Boolean)) {
      const m = /^([0-6])\s+([01]?\d|2[0-3]):([0-5]\d)\s*-\s*([01]?\d|2[0-3]):([0-5]\d)$/.exec(line);
      if (!m) return null;
      out.push({ dow: Number(m[1]), start: `${m[2]!.padStart(2, '0')}:${m[3]}`, end: `${m[4]!.padStart(2, '0')}:${m[5]}` });
    }
    return out;
  };
  return (
    <Panel>
      <Text variant="bodyStrong">{t('trust.admin.slotsTitle')}</Text>
      <Text variant="caption" tone="textMuted">{t('trust.admin.slotsHelp')}</Text>
      <TextInput value={text} onChangeText={setText} multiline accessibilityLabel={t('trust.admin.slotsTitle')}
        style={{ minHeight: 88, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, padding: space.md, color: c.text, fontFamily: fonts.body, fontSize: 16, textAlignVertical: 'top' }} />
      <Button kind="secondary" label={t('trust.admin.slotsSave')} onPress={() => {
        const v = parse();
        if (!v) { notify(t('common.error'), t('trust.admin.slotsInvalid')); return; }
        onSave(v);
      }} />
    </Panel>
  );
}

function Verifications() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const [list, setList] = useState<PendingVerification[] | null>(null);
  const load = useCallback(() => { void adminVerifications().then(setList, () => setList([])); }, []);
  useEffect(load, [load]);
  const decide = async (v: PendingVerification, approve: boolean, reason?: 'no_match' | 'wrong_pose' | 'unclear') => {
    try { await decideVerification(v.id, approve, reason); setList((l) => (l ?? []).filter((x) => x.id !== v.id)); }
    catch { notify(t('common.error'), t('errors.generic')); }
  };
  return (
    <View style={{ gap: space.md }}>
      <Text variant="heading">{t('trust.admin.verificationsTitle', { count: list?.length ?? 0 })}</Text>
      <Text tone="textMuted">{t('trust.admin.verificationsIntro')}</Text>
      {list && list.length === 0 ? <Panel><Text tone="textMuted">{t('trust.admin.verificationsEmpty')}</Text></Panel> : null}
      {(list ?? []).map((v) => (
        <Panel key={v.id}>
          <Text variant="bodyStrong">{v.firstName} · {t('trust.admin.pose', { pose: t(`trust.pose.${v.pose}`) })}</Text>
          <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
            <Shot uri={v.selfieUrl} label={t('trust.admin.selfie')} accent={c.accent} />
            {v.photos.slice(0, 3).map((p, i) => <Shot key={p.url} uri={p.url} label={i === 0 ? t('trust.admin.profilePhotos') : ''} />)}
          </View>
          <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
            <Button label={t('trust.admin.approve')} onPress={() => void decide(v, true)} style={{ flexGrow: 1 }} />
            <Button kind="secondary" label={t('trust.verify.rejected.no_match')} onPress={() => void decide(v, false, 'no_match')} style={{ flexGrow: 1 }} />
            <Button kind="secondary" label={t('trust.verify.rejected.wrong_pose')} onPress={() => void decide(v, false, 'wrong_pose')} style={{ flexGrow: 1 }} />
            <Button kind="secondary" label={t('trust.verify.rejected.unclear')} onPress={() => void decide(v, false, 'unclear')} style={{ flexGrow: 1 }} />
          </View>
        </Panel>
      ))}
    </View>
  );
}

function Shot({ uri, label, accent }: { uri?: string; label: string; accent?: string }) {
  const { c } = useTheme();
  return (
    <View style={{ width: 132, gap: space.xs }}>
      <Image source={uri ? { uri } : undefined} style={{ width: 132, height: 165, borderRadius: radius.md, backgroundColor: c.surfaceAlt, borderWidth: accent ? 2 : 0, borderColor: accent }} contentFit="cover" accessibilityLabel={label} />
      <Text variant="caption" tone="textMuted" style={{ fontFamily: fonts.bodyMedium }}>{label}</Text>
    </View>
  );
}

function Reviews() {
  const { t } = useTranslation();
  const [list, setList] = useState<PendingReview[] | null>(null);
  const load = useCallback(() => { void adminReviews().then(setList, () => setList([])); }, []);
  useEffect(load, [load]);
  const decide = async (r: PendingReview, approve: boolean) => {
    try { await decideReview(r.memberId, approve); setList((l) => (l ?? []).filter((x) => x.memberId !== r.memberId)); }
    catch { notify(t('common.error'), t('errors.generic')); }
  };
  return (
    <View style={{ gap: space.md }}>
      <Text variant="heading">{t('trust.admin.reviewsTitle', { count: list?.length ?? 0 })}</Text>
      <Text tone="textMuted">{t('trust.admin.reviewsIntro')}</Text>
      {list && list.length === 0 ? <Panel><Text tone="textMuted">{t('trust.admin.reviewsEmpty')}</Text></Panel> : null}
      {(list ?? []).map((r) => (
        <Panel key={r.memberId}>
          <Text variant="bodyStrong">{r.firstName}{r.age ? `, ${r.age}` : ''} · {cityOf(r.regionCode)}{r.onboarded ? '' : ` · ${t('trust.admin.notFinished')}`}</Text>
          {r.headline ? <Text tone="textMuted">{r.headline}</Text> : null}
          <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
            {r.photos.slice(0, 4).map((p) => <Shot key={p.url} uri={p.url} label="" />)}
          </View>
          {r.prompts.slice(0, 3).map((p) => <Text key={p.id} variant="caption">« {p.answer} »</Text>)}
          <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
            <Button label={t('trust.admin.publish')} onPress={() => void decide(r, true)} style={{ flexGrow: 1 }} />
            <Button kind="secondary" label={t('trust.admin.keepHidden')} onPress={() => void decide(r, false)} style={{ flexGrow: 1 }} />
          </View>
        </Panel>
      ))}
    </View>
  );
}

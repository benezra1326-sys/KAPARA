import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useCallback, useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { radius, space } from '@kapara/design';
import { CLOUD } from '../src/cloud/client';
import { myVerification, sendSelfie, startVerification, type Verification } from '../src/cloud/trust';
import { reencode } from '../src/me/photos';
import { useTheme } from '../src/theme';
import { Button, EmptyState, Screen, Text } from '../src/ui';

/**
 * Selfie verification. The server draws a gesture; the member takes a selfie
 * making it; a person compares it with the profile photos. The selfie is only
 * seen by the moderation team and deleted as soon as they decide. No face
 * template is computed or kept.
 */
export default function Verify() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const [v, setV] = useState<Verification | null>(null);
  const [shot, setShot] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try { setV(await myVerification()); } catch { setError('offline'); }
  }, []);
  useEffect(() => { if (CLOUD) void load(); }, [load]);

  const begin = async () => {
    setBusy(true); setError(null);
    try { setV(await startVerification()); } catch { setError('offline'); } finally { setBusy(false); }
  };

  const takeSelfie = async () => {
    setError(null);
    if (Platform.OS !== 'web') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) { setError('camera'); return; }
    }
    try {
      const r = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], cameraType: ImagePicker.CameraType.front, quality: 1, exif: false });
      const a = r.canceled ? undefined : r.assets[0];
      if (a) setShot(await reencode(a.uri, a.width, a.height));
    } catch { setError('camera'); }
  };

  const send = async () => {
    if (!shot) return;
    setBusy(true); setError(null);
    try { await sendSelfie(shot); setShot(null); await load(); } catch { setError('send'); } finally { setBusy(false); }
  };

  if (!CLOUD) {
    return <Screen back="back" title={t('trust.verify.title')}><EmptyState title={t('trust.verify.unavailable')} /></Screen>;
  }

  const status = v?.status;
  return (
    <Screen back="back" title={t('trust.verify.title')} subtitle={t('trust.verify.subtitle')}>
      <View style={{ paddingHorizontal: space.xl, gap: space.lg, paddingBottom: space.xxxl }}>
        {!v ? <Text tone="textMuted">{t('common.loading')}</Text> : null}

        {status === 'approved' ? (
          <Card>
            <Text variant="heading">{t('trust.verify.approvedTitle')}</Text>
            <Text tone="textMuted">{t('trust.verify.approvedBody')}</Text>
          </Card>
        ) : null}

        {status === 'pending' ? (
          <Card>
            <Text variant="heading">{t('trust.verify.pendingTitle')}</Text>
            <Text tone="textMuted">{t('trust.verify.pendingBody')}</Text>
          </Card>
        ) : null}

        {status === 'none' || status === 'rejected' || status === 'rate_limited' ? (
          <>
            {status === 'rejected' ? (
              <Card tone="danger">
                <Text variant="bodyStrong">{t('trust.verify.rejectedTitle')}</Text>
                <Text tone="textMuted">{t(`trust.verify.rejected.${v?.rejectReason ?? 'other'}`)}</Text>
              </Card>
            ) : null}
            {status === 'rate_limited' ? <Card tone="danger"><Text>{t('trust.verify.rateLimited')}</Text></Card> : null}
            <Text>{t('trust.verify.why')}</Text>
            <Step n={1} text={t('trust.verify.step1')} />
            <Step n={2} text={t('trust.verify.step2')} />
            <Step n={3} text={t('trust.verify.step3')} />
            <Text variant="caption" tone="textSubtle">{t('trust.verify.privacy')}</Text>
            <Button label={t('trust.verify.start')} loading={busy} onPress={() => void begin()} />
          </>
        ) : null}

        {status === 'awaiting_selfie' && v?.pose ? (
          <>
            <View style={{ borderRadius: radius.lg, backgroundColor: c.accent, padding: space.xl, gap: space.sm }}>
              <Text variant="caption" style={{ color: c.onAccent }}>{t('trust.verify.poseLabel')}</Text>
              <Text variant="title" style={{ color: c.onAccent }}>{t(`trust.pose.${v.pose}`)}</Text>
            </View>
            <Text tone="textMuted">{t('trust.verify.poseHint')}</Text>
            {shot ? (
              <>
                <Image source={{ uri: shot }} style={{ width: '100%', aspectRatio: 3 / 4, borderRadius: radius.lg, backgroundColor: c.surfaceAlt }} contentFit="cover" accessibilityLabel={t('trust.verify.preview')} />
                <Button label={t('trust.verify.send')} loading={busy} onPress={() => void send()} />
                <Button kind="ghost" label={t('trust.verify.retake')} onPress={() => void takeSelfie()} />
              </>
            ) : (
              <Button label={t('trust.verify.take')} onPress={() => void takeSelfie()} />
            )}
            <Text variant="caption" tone="textSubtle">{t('trust.verify.privacy')}</Text>
          </>
        ) : null}

        {error ? <Text tone="danger" accessibilityRole="alert">{t(`trust.verify.error.${error}`)}</Text> : null}
      </View>
    </Screen>
  );
}

function Card({ children, tone }: { children: React.ReactNode; tone?: 'danger' }) {
  const { c } = useTheme();
  return (
    <View style={{ backgroundColor: c.surface, borderRadius: radius.lg, padding: space.xl, gap: space.sm, borderWidth: tone ? 1 : 0, borderColor: tone ? c.danger : 'transparent' }}>
      {children}
    </View>
  );
}

function Step({ n, text }: { n: number; text: string }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start' }}>
      <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
        <Text variant="label" style={{ color: c.accent }}>{n}</Text>
      </View>
      <Text style={{ flex: 1 }}>{text}</Text>
    </View>
  );
}

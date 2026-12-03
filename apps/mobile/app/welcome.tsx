import { useEffect, useState } from 'react';
import { Platform, Share, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { APP } from '@kapara/config';
import { fonts, palette, radius, space } from '@kapara/design';
import { CLOUD } from '../src/cloud/client';
import { myWelcome, type Welcome } from '../src/cloud/trust';
import { notify } from '../src/account/confirm';
import { BrandMark } from '../src/ui/Logo';
import { Button, EmptyState, Screen, Text } from '../src/ui';

/**
 * « Bienvenue dans ZIV »: a card made to be screenshotted for a story, with the
 * member number and the founder badge (the first members). Never shows anything
 * private: first name, member number, month of arrival, verified or not.
 */
export default function WelcomeCard() {
  const { t, i18n } = useTranslation();
  const [w, setW] = useState<Welcome | null | undefined>(undefined);
  useEffect(() => { if (CLOUD) void myWelcome().then(setW, () => setW(null)); else setW(null); }, []);

  if (w === undefined) return <Screen back="back" title={t('trust.welcome.title')}><Text tone="textMuted" style={{ paddingHorizontal: space.xl }}>{t('common.loading')}</Text></Screen>;
  if (w === null) return <Screen back="back" title={t('trust.welcome.title')}><EmptyState title={t('trust.welcome.unavailable')} /></Screen>;

  const month = new Date(w.joinedAt).toLocaleDateString(i18n.language, { month: 'long', year: 'numeric' });
  const share = async () => {
    const text = t('trust.welcome.shareText', { app: APP.name, url: APP.webUrl });
    if (Platform.OS === 'web') {
      const nav = typeof navigator !== 'undefined' ? navigator : undefined;
      if (nav?.share) { try { await nav.share({ text }); return; } catch { /* fall back to copy */ } }
      try { await nav?.clipboard?.writeText(text); notify(t('trust.welcome.copied'), text); } catch { notify(t('trust.welcome.copied'), text); }
      return;
    }
    await Share.share({ message: text });
  };

  return (
    <Screen back="back" title={t('trust.welcome.title')}>
      <View style={{ paddingHorizontal: space.xl, gap: space.lg, paddingBottom: space.xxxl, alignItems: 'center' }}>
        <View accessibilityRole="image" accessibilityLabel={t('trust.welcome.a11y', { name: w.firstName, number: w.number })}
          style={{ width: '100%', maxWidth: 380, aspectRatio: 9 / 14, borderRadius: radius.xl, backgroundColor: palette.grenat, padding: space.xxl, justifyContent: 'space-between', overflow: 'hidden' }}>
          <View style={{ position: 'absolute', right: -80, top: -80, width: 260, height: 260, borderRadius: 130, backgroundColor: palette.grenatLift, opacity: 0.55 }} />
          <View style={{ position: 'absolute', left: -60, bottom: -110, width: 240, height: 240, borderRadius: 120, borderWidth: 1, borderColor: 'rgba(251,247,240,0.25)' }} />
          <BrandMark size={44} />
          <View style={{ gap: space.md }}>
            <Text style={{ color: palette.grenatRose, fontFamily: fonts.bodyMedium, fontSize: 14 }}>{t('trust.welcome.kicker')}</Text>
            <Text style={{ color: palette.ivory, fontFamily: fonts.display, fontSize: 40, lineHeight: 44, letterSpacing: -0.8 }}>{t('trust.welcome.hello', { name: w.firstName })}</Text>
            <Text style={{ color: 'rgba(251,247,240,0.82)', fontSize: 16, lineHeight: 24 }}>{t('trust.welcome.line', { app: APP.name })}</Text>
          </View>
          <View style={{ gap: space.sm }}>
            {w.founder ? (
              <View style={{ alignSelf: 'flex-start', borderRadius: radius.pill, borderWidth: 1, borderColor: palette.grenatRose, paddingHorizontal: space.md, paddingVertical: 4 }}>
                <Text style={{ color: palette.grenatRose, fontFamily: fonts.bodySemibold, fontSize: 13 }}>{t('trust.welcome.founder', { number: w.number })}</Text>
              </View>
            ) : (
              <Text style={{ color: palette.grenatRose, fontFamily: fonts.bodySemibold, fontSize: 13 }}>{t('trust.welcome.member', { number: w.number })}</Text>
            )}
            <Text style={{ color: 'rgba(251,247,240,0.7)', fontSize: 13 }}>
              {t('trust.welcome.since', { month })}{w.verified ? ` · ${t('trust.welcome.verified')}` : ''}
            </Text>
          </View>
        </View>
        <Text variant="caption" tone="textMuted" style={{ textAlign: 'center', maxWidth: 380 }}>{t('trust.welcome.screenshot')}</Text>
        {w.review === 'pending' ? <Text variant="caption" tone="textMuted" style={{ textAlign: 'center', maxWidth: 380 }}>{t('trust.welcome.inReview')}</Text> : null}
        <View style={{ width: '100%', maxWidth: 380 }}>
          <Button label={t('trust.welcome.share')} onPress={() => void share()} />
        </View>
      </View>
    </Screen>
  );
}

import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { space } from '@kapara/design';
import { Button, Text } from '../ui';
import { shareProfile } from './share';

/**
 * "Partager ce profil": play matchmaker. Sends a friend a link that opens
 * this profile in ZIV (after sign-up if needed), so they can like it.
 */
export function ShareProfileButton({ profileId, firstName, kind = 'ghost' }: { profileId: string; firstName: string; kind?: 'ghost' | 'secondary' }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const press = async () => {
    setBusy(true); setNotice(null);
    try {
      const r = await shareProfile(profileId, (url) => `${t('share.message', { name: firstName })}${url ? `\n${url}` : ''}`);
      if (r === 'copied') setNotice({ text: t('share.copied') });
    } catch {
      setNotice({ text: t('share.failed'), error: true });
    } finally { setBusy(false); }
  };
  return (
    <View style={{ alignItems: 'center', gap: space.xs }}>
      <Button kind={kind} icon="share" label={t('share.button', { name: firstName })} loading={busy}
        accessibilityHint={t('share.hint', { name: firstName })} onPress={() => void press()} />
      {notice ? <Text variant="caption" tone={notice.error ? 'danger' : 'textMuted'} accessibilityLiveRegion="polite" style={{ textAlign: 'center' }}>{notice.text}</Text> : null}
    </View>
  );
}

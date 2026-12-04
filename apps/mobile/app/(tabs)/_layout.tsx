import { useQueryClient } from '@tanstack/react-query';
import { Redirect, router, Tabs } from 'expo-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuthStatus } from '../../src/account';
import { meStore, useMe } from '../../src/me/store';
import { pendingShare } from '../../src/social/share';
import { useInboxLive } from '../../src/social/api';
import { useRedeemPending } from '../../src/premium/rewards';
import { useTheme } from '../../src/theme';
import { AppNav, useLayout } from '../../src/ui';

export const unstable_settings = { initialRouteName: 'index' };

/** Four tabs: Pour toi (with Croisés inside), Live, Messages, Moi. */
export default function TabsLayout() {
  const { c } = useTheme();
  const { t } = useTranslation();
  const { isDesktop } = useLayout();
  const status = useAuthStatus();
  const qc = useQueryClient();
  const onboarded = useMe((s) => s.onboarded);
  useInboxLive();
  const redeem = useRedeemPending();
  // A profile shared by a friend before sign-up: opened once the profile is ready.
  useEffect(() => {
    if (status !== 'signedIn' || !onboarded) return;
    void pendingShare.get().then((token) => { if (token) router.push({ pathname: '/s/[token]', params: { token } }); });
    // A friend's invitation link opened before sign-up: tie the account to that friend.
    redeem.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, onboarded]);
  // Signed out (by the member, or because the session expired): nothing of the
  // previous account stays in memory.
  useEffect(() => { if (status === 'signedOut') { qc.clear(); meStore.reset(); } }, [status, qc]);
  if (status === 'loading') return null; // the splash background stays while the keychain is read
  if (status === 'signedOut') return <Redirect href="/onboarding" />;
  return (
    <Tabs
      tabBar={(props) => <AppNav {...props} />}
      screenOptions={{
        headerShown: false,
        // Desktop: the navigation becomes a sidebar (see AppNav).
        tabBarPosition: isDesktop ? 'left' : 'bottom',
        sceneStyle: { backgroundColor: c.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t('tabs.forYou') }} />
      <Tabs.Screen name="live" options={{ title: t('tabs.live') }} />
      <Tabs.Screen name="messages" options={{ title: t('tabs.messages') }} />
      <Tabs.Screen name="moi" options={{ title: t('tabs.me') }} />
      {/* Reached from « Pour toi » (Sélection · Croisés); no tab of its own. */}
      <Tabs.Screen name="croises" options={{ title: t('tabs.crossed') }} />
    </Tabs>
  );
}

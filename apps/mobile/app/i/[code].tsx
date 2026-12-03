import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { useAuthStatus } from '../../src/account';
import { useMe } from '../../src/me/store';
import { pendingInvite } from '../../src/premium/rewards';

/**
 * A friend's invitation link (/i/<code>). The code is kept on the device;
 * once the profile is ready, the app ties the account to the friend who
 * invited it (see the tabs layout). When the new profile is verified, that
 * friend earns a week of Plus. Nothing to show here: straight on.
 */
export default function Invite() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const status = useAuthStatus();
  const onboarded = useMe((s) => s.onboarded);
  useEffect(() => {
    if (!code || status === 'loading') return;
    void pendingInvite.set(code).then(() => {
      if (status === 'signedOut') router.replace({ pathname: '/onboarding', params: { intent: 'create' } });
      else router.replace('/');
    });
  }, [code, status, onboarded]);
  return null;
}

import { Redirect } from 'expo-router';

/**
 * Credits are no longer sold (Avishay, 02/12): writing without a match is part
 * of Plus and Cercle, as on Hinge. An old link to /credits lands on the
 * membership page, opened on that reason.
 */
export default function Credits() {
  return <Redirect href={{ pathname: '/premium', params: { reason: 'direct' } }} />;
}

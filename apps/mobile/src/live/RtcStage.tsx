import { Image } from 'expo-image';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Platform, Pressable, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { APP } from '@kapara/config';
import { space } from '@kapara/design';
import { Text } from '../ui';
import { photoSource } from '../demo/images';
import { flagCall, rtcSessions, type RtcView } from './rtc';
import { RtcVideo } from './RtcVideo';
import { StageBackdrop, pipStyle, type CallMediaProps } from './stage';
import { useLiveStore } from './LiveProvider';
import { guardSupported } from './guard/classifier';
import { useStreamGuard } from './guard/useStreamGuard';

const idle: RtcView = { status: 'connecting', issue: null, local: null, remote: null, peerCamera: false, selfBlocked: false, peerFlagged: false };
const noop = () => () => undefined;
const VEIL_MS = 3_000;
/** If the on-device check cannot start (old browser), the veil falls back to its timer. */
const VEIL_MAX_MS = 10_000;
const INK = '#F5EFE8';

/** A real, direct call: the other person full screen when their camera is on, me in the corner. */
export function RtcStage({ peer, videoAllowed, micOn, cameraOn, frontCamera, top, onIssue }: CallMediaProps) {
  const { t } = useTranslation();
  const store = useLiveStore();
  const session = useSyncExternalStore(rtcSessions.subscribe, rtcSessions.get, rtcSessions.get);
  const view = useSyncExternalStore(session?.subscribe ?? noop, session?.get ?? (() => idle), session?.get ?? (() => idle));

  useEffect(() => { session?.setMic(micOn); }, [session, micOn]);
  useEffect(() => { session?.setCamera(videoAllowed && cameraOn, frontCamera); }, [session, videoAllowed, cameraOn, frontCamera]);
  useEffect(() => { onIssue(view.issue); }, [view.issue, onIssue]);

  // Protection: my own camera is checked on my phone before and while it is sent.
  // A doubtful image pauses sending at once; confirmed sexual content cuts my camera
  // for the rest of the call. No image ever leaves the phone for this check.
  const onSelfConfirmed = useCallback(() => {
    if (!session) return;
    session.blockCamera();
    void flagCall(session.callId, 'self');
  }, [session]);
  const self = useStreamGuard(view.local, videoAllowed && !view.selfBlocked, onSelfConfirmed);
  useEffect(() => { session?.setOutgoingPaused(self.verdict === 'explicit'); }, [session, self.verdict]);

  const peerVideo = videoAllowed && view.peerCamera && !!view.remote?.getVideoTracks().length;
  // And the other person's video is checked here too (in case their phone does not do it).
  const onPeerConfirmed = useCallback(() => { if (session) void flagCall(session.callId, 'peer'); }, [session]);
  const other = useStreamGuard(view.remote, peerVideo && !view.peerFlagged, onPeerConfirmed);
  const peerBlocked = view.peerFlagged || other.confirmed;
  const doubtful = other.verdict !== 'ok';

  // The other person's video starts veiled until the first image has been checked (or a few
  // seconds where the check is not available), and can be hidden again at any time.
  const [veiled, setVeiled] = useState(true);
  const [hidden, setHidden] = useState(false);
  const [forced, setForced] = useState(false);
  useEffect(() => {
    if (!peerVideo) { setVeiled(true); return; }
    if (guardSupported && other.checked) { setVeiled(false); return; }
    const id = setTimeout(() => setVeiled(false), guardSupported ? VEIL_MAX_MS : VEIL_MS);
    return () => clearTimeout(id);
  }, [peerVideo, other.checked]);
  useEffect(() => { if (!doubtful) setForced(false); }, [doubtful]);
  const covered = peerBlocked || (doubtful && !forced) || veiled || hidden;
  // Anything the check flagged is covered by an opaque screen, never a see-through blur.
  const opaque = peerBlocked || doubtful || Platform.OS !== 'web';

  const [leaving, setLeaving] = useState(false);
  const hangUpAndReport = async () => { setLeaving(true); await store.report('inappropriate'); };

  return (
    <>
      <StageBackdrop peer={peer} dim={videoAllowed ? 0.45 : 0.6} />
      {peerVideo && view.remote ? (
        <Animated.View entering={FadeIn.duration(450)} exiting={FadeOut} style={{ position: 'absolute', inset: 0 }}>
          {peerBlocked ? null : <RtcVideo stream={view.remote} style={covered && Platform.OS === 'web' ? { filter: 'blur(36px)' } : undefined} />}
          <LinearGradient colors={['rgba(20,17,24,0.5)', 'transparent', 'transparent', 'rgba(20,17,24,0.85)']} locations={[0, 0.22, 0.6, 1]}
            style={{ position: 'absolute', inset: 0 }} pointerEvents="none" />
          {covered ? (
            <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', gap: space.md,
              backgroundColor: opaque ? 'rgba(20,17,24,0.97)' : 'rgba(20,17,24,0.35)' }} accessibilityRole={peerBlocked || doubtful ? 'alert' : undefined}>
              <Text variant="bodyStrong" style={{ color: INK, textAlign: 'center', paddingHorizontal: space.xl }}>
                {peerBlocked ? t('trust.guard.blockedTitle')
                  : doubtful ? t('trust.guard.doubtTitle')
                  : hidden ? t('trust.live.veilHidden')
                  : guardSupported ? t('trust.guard.checking', { name: peer.firstName })
                  : t('trust.live.veil', { name: peer.firstName })}
              </Text>
              {peerBlocked ? (
                <>
                  <Text variant="caption" style={{ color: 'rgba(245,239,232,0.78)', textAlign: 'center', paddingHorizontal: space.xl }}>
                    {t('trust.guard.blockedBody', { name: peer.firstName, app: APP.name })}
                  </Text>
                  <Pressable onPress={() => void hangUpAndReport()} disabled={leaving} accessibilityRole="button"
                    style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: space.xl, borderRadius: 999, backgroundColor: '#C8424F' }}>
                    <Text variant="label" style={{ color: INK }}>{t('trust.guard.hangUpReport')}</Text>
                  </Pressable>
                </>
              ) : doubtful ? (
                <>
                  <Text variant="caption" style={{ color: 'rgba(245,239,232,0.78)', textAlign: 'center', paddingHorizontal: space.xl }}>
                    {t('trust.guard.doubtBody')}
                  </Text>
                  {other.verdict === 'suggestive' ? (
                    <Pressable onPress={() => setForced(true)} accessibilityRole="button"
                      style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: space.xl, borderRadius: 999, backgroundColor: 'rgba(245,239,232,0.16)' }}>
                      <Text variant="label" style={{ color: INK }}>{t('trust.live.veilShow')}</Text>
                    </Pressable>
                  ) : null}
                </>
              ) : (
                <Pressable onPress={() => { setVeiled(false); setHidden(false); }} accessibilityRole="button"
                  style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: space.xl, borderRadius: 999, backgroundColor: 'rgba(245,239,232,0.16)' }}>
                  <Text variant="label" style={{ color: INK }}>{t('trust.live.veilShow')}</Text>
                </Pressable>
              )}
            </View>
          ) : (
            <Pressable onPress={() => setHidden(true)} accessibilityRole="button" accessibilityLabel={t('trust.live.veilHide')}
              style={{ position: 'absolute', left: space.lg, top: top + 64, minHeight: 48, justifyContent: 'center', paddingHorizontal: space.md, borderRadius: 999, backgroundColor: 'rgba(20,17,24,0.55)' }}>
              <Text variant="caption" style={{ color: INK }}>{t('trust.live.veilHide')}</Text>
            </Pressable>
          )}
        </Animated.View>
      ) : videoAllowed ? (
        // Video is on for the call, but the other person keeps their camera off: their portrait, said plainly.
        <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', gap: space.md }} pointerEvents="none">
          <View style={{ width: 132, height: 132, borderRadius: 66, overflow: 'hidden', borderWidth: 2, borderColor: 'rgba(255,255,255,0.22)', backgroundColor: '#30222D' }}>
            {peer.photoUrl ? <Image source={photoSource(peer.photoUrl)} style={{ flex: 1 }} contentFit="cover" /> : null}
          </View>
          <Text variant="caption" style={{ color: 'rgba(245,239,232,0.72)' }}>{t('call.peerCameraOff', { name: peer.firstName })}</Text>
        </View>
      ) : null}

      {videoAllowed ? (
        <View style={[pipStyle, { top: top + 64, alignItems: 'center', justifyContent: 'center' }]}>
          {view.local ? <RtcVideo stream={view.local} mirror={frontCamera} />
            : <Text variant="caption" style={{ color: 'rgba(255,255,255,0.8)', textAlign: 'center', padding: space.sm }}>{t(view.selfBlocked ? 'trust.guard.selfCut' : 'call.cameraOff')}</Text>}
          {view.local && self.verdict === 'explicit' ? (
            <View style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(20,17,24,0.92)', alignItems: 'center', justifyContent: 'center', padding: space.sm }}>
              <Text variant="caption" style={{ color: INK, textAlign: 'center' }}>{t('trust.guard.selfPaused')}</Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {session && view.status === 'connecting' ? (
        <View style={{ position: 'absolute', top: top + 64, left: 0, right: 0, alignItems: 'center' }} pointerEvents="none">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.xs + 2, borderRadius: 999, backgroundColor: 'rgba(20,17,24,0.6)' }}>
            <ActivityIndicator size="small" color={INK} />
            <Text variant="caption" style={{ color: INK }}>{t('call.connecting')}</Text>
          </View>
        </View>
      ) : null}
    </>
  );
}

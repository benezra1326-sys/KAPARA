import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Modal, Pressable, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { CallReportReason, type CallSnapshot } from '@kapara/shared';
import { APP } from '@kapara/config';
import { palette, radius, space } from '@kapara/design';
import { CallMedia } from '../../src/live/CallMedia';
import { Icon, type IconName } from '../../src/live/icons';
import { useLive, useLiveStore } from '../../src/live/LiveProvider';
import { Pulse } from '../../src/live/Pulse';
import type { MediaIssue } from '../../src/live/stage';
import { formatDuration, useNow } from '../../src/live/useNow';
import { Button, DemoBadge, Text } from '../../src/ui';
import { photoSource } from '../../src/demo/images';
import { imageFade } from '../../src/ui/imageFade';

/** The call screen is always dark and quiet, whatever the app theme: the person comes first. */
const INK = '#F5EFE8';
const INK_MUTED = 'rgba(245,239,232,0.72)';
const GLASS = 'rgba(255,255,255,0.12)';
const OLIVE = '#8DB28F';
const RED = '#C8424F';

export default function CallScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const store = useLiveStore();
  const s = useLive();
  const now = useNow(1000);
  const [micOn, setMicOn] = useState(true);
  // Height left for the person between the chips and the controls: the photo shrinks to fit
  // so that the name and the timer never slide under the buttons (iPhone, test 03/12).
  const [centerH, setCenterH] = useState(0);
  const [cameraOn, setCameraOn] = useState(true);
  const [front, setFront] = useState(true);
  const [issue, setIssue] = useState<MediaIssue | null>(null);
  const [reporting, setReporting] = useState(false);
  const [reported, setReported] = useState(false);
  const onIssue = useCallback((i: MediaIssue | null) => setIssue(i), []);

  const call = s.call;
  const back = useCallback(() => { store.clearEnded(); router.canGoBack() ? router.back() : router.replace('/live'); }, [router, store]);

  // Sexual content detected on my camera: it stays off for the rest of the call.
  useEffect(() => { if (issue === 'camera_blocked') setCameraOn(false); }, [issue]);
  // A new video round always starts with my camera on (I just accepted it).
  useEffect(() => { if (call?.state === 'video_on') setCameraOn(true); }, [call?.state]);
  // As soon as the call stops (I hang up, the other person hangs up, or nobody took it),
  // I am straight back on my page: no end screen to close (Avishay, 03/12). A real conversation
  // leaves a small line on Live; a call that never started leaves nothing.
  const hadCall = useRef(false);
  const left = useRef(false);
  if (call) hadCall.current = true;
  useEffect(() => {
    if (call || !hadCall.current || left.current) return;
    left.current = true;
    if (!s.lastEnded || s.lastEnded.durationSec === 0) store.clearEnded();
    router.canGoBack() ? router.back() : router.replace('/live');
  }, [call, s.lastEnded, router, store]);

  // Leaving: the dark background only, for the instant it takes to go back.
  if (!call && hadCall.current) return <View style={{ flex: 1, backgroundColor: palette.night }} />;
  if (!call) {
    const ended = s.lastEnded;
    return (
      <View style={{ flex: 1, backgroundColor: palette.night }}>
        {ended ? <StageBackdropLite url={ended.peer.photoUrl} /> : null}
        <View style={{ flex: 1, padding: space.xl, paddingTop: insets.top + space.xxxl, paddingBottom: insets.bottom + space.xl, justifyContent: 'space-between' }}>
          <Animated.View entering={FadeIn.duration(320)} style={{ alignItems: 'center', gap: space.md, marginTop: space.xxxl }}>
            {ended ? <Avatar url={ended.peer.photoUrl} size={112} /> : null}
            <Text variant="title" style={{ color: INK, textAlign: 'center' }} accessibilityRole="header">
              {reported && ended ? t('call.reportDone', { name: ended.peer.firstName })
                : !ended ? t('call.notFound')
                : ended.state === 'ended' ? t('call.endedTitle') : t('call.declinedTitle')}
            </Text>
            {ended && !reported ? (
              <Text style={{ color: INK_MUTED, textAlign: 'center' }}>
                {t(`live.lastCall.${ended.state}`, { name: ended.peer.firstName, duration: formatDuration(ended.durationSec) })}
              </Text>
            ) : null}
          </Animated.View>
          <View style={{ gap: space.sm }}>
            {/* Reporting stays possible after the call: persisted by the server like any report. */}
            {ended && !reported && !ended.peer.isDemo ? (
              <Button kind="ghost" label={t('beta.report.afterCall', { name: ended.peer.firstName })}
                onPress={() => router.push({ pathname: '/safety/report', params: { userId: ended.peer.userId, name: ended.peer.firstName, context: 'live' } })} />
            ) : null}
            <Button label={t('call.back')} onPress={back} />
          </View>
        </View>
      </View>
    );
  }

  const peer = call.peer;
  const videoAllowed = call.state === 'video_on';
  const secs = s.connectedAt ? Math.floor((now - s.connectedAt) / 1000) : 0;
  const incomingInvite = call.state === 'invited' && call.direction === 'incoming';
  // Live: the other person accepted my like; the call waits for me to take it.
  const toConfirm = call.state === 'accepted' && call.direction === 'outgoing';
  const ringing = call.state === 'invited' || call.state === 'accepted';
  const peerAsksVideo = call.state === 'video_requested' && call.videoRequestedBy === 'peer';
  const status = statusLine(call, t, secs);
  const incomingVideo = incomingInvite && call.mode === 'video';
  // Simulated only when the media says so (a real call between two members is never a demo).
  const demoCall = s.join ? s.join.mode === 'demo' : s.mode === 'demo' && call.peer.isDemo;
  // Name, badge and status take about 230 points under the photo (with its rings).
  const photo = centerH ? Math.max(56, Math.min(152, Math.round(centerH - 230))) : 152;
  const halo = photo < 120 ? 16 : 48; // small screens: the rings hug the photo

  return (
    <View style={{ flex: 1, backgroundColor: palette.night }} accessibilityViewIsModal>
      <CallMedia peer={peer} join={s.join} videoAllowed={videoAllowed} micOn={micOn} cameraOn={cameraOn} frontCamera={front} top={insets.top} onIssue={onIssue} />

      {/* Top bar: what is being shared right now, always visible. */}
      {/* Top chips, centre and controls flow in the page (not absolute) so that long
          labels wrap without covering each other on any screen size. */}
      <View style={{ paddingTop: insets.top + space.md, paddingHorizontal: space.lg, gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' }}>
        {/* Once connected, the microphone and camera chips below already say it. */}
        {ringing ? (
          <Chip icon={call.mode === 'video' ? 'video' : 'audio'} label={call.mode === 'video' ? t('call.videoCall') : t('call.audioCall')} color={INK} />
        ) : videoAllowed ? (
          <Chip icon="video" label={t('call.videoOnBadge')} color={OLIVE} />
        ) : null}
        {demoCall ? <Chip label={t('call.demoBanner')} color={palette.grenatRose} /> : s.join?.mode === 'webrtc' ? <Chip icon="shield" label={t('call.direct')} color={INK_MUTED} /> : null}
      </View>
      {/* My own microphone and camera, always stated in words (not only by an icon). */}
      {!ringing ? (
        <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
          <Chip icon={micOn ? 'mic' : 'micOff'} label={t(micOn ? 'call.micState' : 'call.micOffState')} color={micOn ? INK : palette.grenatRose} />
          <Chip icon={videoAllowed && cameraOn ? 'video' : 'videoOff'} label={t(!videoAllowed ? 'call.camNever' : cameraOn ? 'call.camState' : 'call.camOffState')} color={videoAllowed && cameraOn ? OLIVE : INK} />
        </View>
      ) : null}
      </View>

      {/* Center: the person. Hidden behind real video when it is on. */}
      {!videoAllowed ? (
        <View onLayout={(e) => setCenterH(e.nativeEvent.layout.height)}
          style={{ flex: 1, minHeight: 0, alignItems: 'center', justifyContent: 'center', gap: space.lg, paddingHorizontal: space.xl, paddingVertical: space.md }}>
          <View style={{ width: photo + halo, height: photo + halo, alignItems: 'center', justifyContent: 'center' }}>
            <Pulse color={call.state === 'invited' ? palette.grenatRose : OLIVE} size={photo + Math.min(16, halo)} rings={3} active={call.state !== 'accepted'} />
            <Avatar url={peer.photoUrl} size={photo} />
          </View>
          <View style={{ alignItems: 'center', gap: space.xs }}>
            {incomingInvite ? <Text variant="overline" style={{ color: palette.grenatRose }}>{t('call.incomingOverline')}</Text> : null}
            {toConfirm ? <Text variant="overline" style={{ color: OLIVE }}>{t('call.confirmOverline')}</Text> : null}
            <Text variant="hero" style={{ color: INK, textAlign: 'center' }} accessibilityRole="header">{peer.firstName}</Text>
            {peer.isDemo ? <DemoBadge /> : null}
            <Text style={{ color: INK_MUTED, textAlign: 'center' }} accessibilityLiveRegion="polite">{status}</Text>
          </View>
        </View>
      ) : (
        <View style={{ flex: 1, justifyContent: 'flex-end', paddingHorizontal: space.xl, paddingBottom: space.lg }}>
          <Text variant="heading" style={{ color: INK }}>{peer.firstName}</Text>
          <Text variant="caption" style={{ color: INK_MUTED }} accessibilityLiveRegion="polite">{status}</Text>
        </View>
      )}

      {videoAllowed && cameraOn && !demoCall ? (
        <Pressable onPress={() => setFront((v) => !v)} accessibilityRole="button" accessibilityLabel={t('call.flip')} hitSlop={8}
          style={{ position: 'absolute', right: space.lg + 30, top: insets.top + 64 + 152 + space.sm, width: 48, height: 48, borderRadius: 24,
            backgroundColor: 'rgba(20,17,24,0.6)', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="flip" size={22} color="#fff" />
        </Pressable>
      ) : null}

      {issue ? (
        <Animated.View entering={FadeInDown} exiting={FadeOut} style={{ position: 'absolute', left: space.lg, right: space.lg, bottom: insets.bottom + 210,
          padding: space.lg, borderRadius: radius.md, backgroundColor: 'rgba(20,17,24,0.92)', borderWidth: 1, borderColor: GLASS, gap: space.sm }} accessibilityRole="alert">
          <Text variant="caption" style={{ color: INK }}>{t(`call.issues.${issue}`, { app: APP.name })}</Text>
          {issue === 'mic_denied' || issue === 'camera_denied' ? (
            <Pressable onPress={() => void Linking.openSettings()} accessibilityRole="button" hitSlop={8}>
              <Text variant="label" style={{ color: palette.grenatRose }}>{t('call.openSettings')}</Text>
            </Pressable>
          ) : null}
        </Animated.View>
      ) : null}

      {s.error ? (
        <Pressable onPress={() => store.clearError()} accessibilityRole="alert"
          style={{ position: 'absolute', left: space.lg, right: space.lg, top: insets.top + 64, padding: space.md, borderRadius: radius.md, backgroundColor: 'rgba(200,66,79,0.9)' }}>
          <Text variant="caption" style={{ color: '#fff' }}>{t(`live.errors.${s.error}`, { defaultValue: t('live.errors.unknown') })}</Text>
        </Pressable>
      ) : null}

      {/* Controls */}
      <View style={{ paddingHorizontal: space.xl, paddingBottom: insets.bottom + space.xl, gap: space.xl }}>
        {toConfirm ? (
          <Animated.View entering={FadeInDown.duration(280)} style={{ gap: space.lg }}>
            <Text variant="caption" style={{ color: INK_MUTED, textAlign: 'center' }}>{t('call.confirmHint')}</Text>
            <View style={{ flexDirection: 'row', gap: space.md }}>
              <PillButton label={t('call.confirmDecline')} onPress={() => void store.confirm(false)} bg={GLASS} />
              <PillButton label={t('call.confirmAccept')} icon="video" onPress={() => void store.confirm(true)} bg={OLIVE} fg={palette.night} />
            </View>
          </Animated.View>
        ) : incomingInvite ? (
          <Animated.View entering={FadeInDown.duration(280)} style={{ gap: space.lg }}>
            <Text variant="caption" style={{ color: INK_MUTED, textAlign: 'center' }}>{incomingVideo ? t('call.incomingVideoHint') : t('call.incomingHint')}</Text>
            {incomingVideo ? (
              <View style={{ gap: space.md }}>
                <View style={{ flexDirection: 'row', gap: space.md }}>
                  <PillButton label={t('call.answerAudio')} icon="audio" onPress={() => void store.respond(true, false)} bg={GLASS} />
                  <PillButton label={t('call.answerVideo')} icon="video" onPress={() => void store.respond(true, true)} bg={OLIVE} fg={palette.night} />
                </View>
                <Pressable onPress={() => void store.respond(false)} accessibilityRole="button" hitSlop={8} style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center' }}>
                  <Text variant="label" style={{ color: INK_MUTED }}>{t('call.decline')}</Text>
                </Pressable>
              </View>
            ) : (
              <View style={{ flexDirection: 'row', gap: space.md }}>
                <PillButton label={t('call.decline')} onPress={() => void store.respond(false)} bg={GLASS} />
                <PillButton label={t('call.accept')} icon="phone" onPress={() => void store.respond(true)} bg={OLIVE} fg={palette.night} />
              </View>
            )}
          </Animated.View>
        ) : ringing ? (
          <View style={{ alignItems: 'center' }}>
            <RoundButton icon="hangup" label={t('call.cancel')} onPress={() => void store.hangup()} bg={RED} size={72} />
          </View>
        ) : (
          <>
            <View style={{ flexDirection: 'row', justifyContent: 'space-evenly' }}>
              <RoundButton icon={micOn ? 'mic' : 'micOff'} label={micOn ? t('call.mute') : t('call.unmute')} onPress={() => setMicOn((v) => !v)} active={!micOn} />
              {videoAllowed ? (
                <>
                  <RoundButton icon={cameraOn ? 'video' : 'videoOff'} label={cameraOn ? t('call.turnCameraOff') : t('call.turnCameraOn')} onPress={() => setCameraOn((v) => !v)} active={!cameraOn} />
                  <RoundButton icon="audio" label={t('call.backToAudio')} onPress={() => void store.stopVideo()} />
                </>
              ) : (
                <RoundButton icon="video" label={t('call.proposeVideo')} onPress={() => void store.requestVideo()} disabled={call.state !== 'connected'} />
              )}
              <RoundButton icon="shield" label={t('call.more')} onPress={() => setReporting(true)} />
            </View>
            <View style={{ alignItems: 'center' }}>
              <RoundButton icon="hangup" label={t('call.hangup')} onPress={() => void store.hangup()} bg={RED} size={72} />
            </View>
          </>
        )}
      </View>

      {/* Video consent: asked by the other person, answered by me. My camera stays off until I accept. */}
      <Modal visible={peerAsksVideo} transparent animationType="slide" onRequestClose={() => void store.respondVideo(false)}>
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' }}>
          <View style={{ backgroundColor: palette.plum, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: space.xl, paddingBottom: insets.bottom + space.xl, gap: space.lg }}
            accessibilityViewIsModal>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
              <Avatar url={peer.photoUrl} size={48} />
              <Text variant="heading" style={{ color: INK, flex: 1 }} accessibilityRole="header">{t('call.videoRequestTitle', { name: peer.firstName })}</Text>
            </View>
            <Text style={{ color: INK_MUTED }}>{t('call.videoRequestBody')}</Text>
            {demoCall ? <Text variant="caption" style={{ color: palette.grenatRose }}>{t('call.demoBanner')}</Text> : null}
            <View style={{ flexDirection: 'row', gap: space.md }}>
              <PillButton label={t('call.declineVideo')} onPress={() => void store.respondVideo(false)} bg={GLASS} />
              <PillButton label={t('call.acceptVideo')} icon="video" onPress={() => void store.respondVideo(true)} bg={OLIVE} fg={palette.night} />
            </View>
          </View>
        </View>
      </Modal>

      <ReportSheet visible={reporting} name={peer.firstName} bottom={insets.bottom}
        onClose={() => setReporting(false)}
        onSend={async (reason) => { setReporting(false); if (await store.report(reason)) setReported(true); }} />
    </View>
  );
}

function statusLine(call: CallSnapshot, t: TFunction, secs: number): string {
  const name = call.peer.firstName;
  switch (call.state) {
    case 'invited':
      if (call.direction === 'outgoing') return call.mode === 'video' ? t('call.outgoingVideo') : call.mode === 'audio' ? t('call.outgoingAudio') : t('call.outgoingHint');
      return call.mode === 'video' ? t('call.incomingVideoTitle', { name }) : t('call.incomingTitle', { name });
    case 'accepted': return call.direction === 'outgoing' ? t('call.confirmTitle', { name }) : t('call.waitingConfirm', { name });
    case 'video_requested': return call.videoRequestedBy === 'me' ? t('call.videoPending', { name }) : formatDuration(secs);
    default: return formatDuration(secs);
  }
}

function ReportSheet({ visible, name, bottom, onClose, onSend }: { visible: boolean; name: string; bottom: number; onClose: () => void; onSend: (r: CallReportReason) => void }) {
  const { t } = useTranslation();
  const [reason, setReason] = useState<CallReportReason | null>(null);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' }} onPress={onClose} accessibilityLabel={t('call.close')} />
      <View style={{ backgroundColor: palette.plum, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: space.xl, paddingBottom: bottom + space.xl, gap: space.md }} accessibilityViewIsModal>
        <Text variant="heading" style={{ color: INK }} accessibilityRole="header">{t('call.reportTitle', { name })}</Text>
        <Text variant="caption" style={{ color: INK_MUTED }}>{t('call.reportBody', { name })}</Text>
        <View accessibilityRole="radiogroup" style={{ gap: space.xs }}>
          {CallReportReason.options.map((r) => (
            <Pressable key={r} onPress={() => setReason(r)} accessibilityRole="radio" accessibilityState={{ checked: reason === r }}
              style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, borderRadius: radius.sm,
                backgroundColor: reason === r ? GLASS : 'transparent' }}>
              <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: reason === r ? palette.grenatRose : INK_MUTED, alignItems: 'center', justifyContent: 'center' }}>
                {reason === r ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: palette.grenatRose }} /> : null}
              </View>
              <Text style={{ color: INK }}>{t(`call.reasons.${r}`)}</Text>
            </Pressable>
          ))}
        </View>
        <PillButton label={t('call.reportSend')} onPress={() => reason && onSend(reason)} bg={RED} disabled={!reason} />
      </View>
    </Modal>
  );
}

function Avatar({ url, size }: { url?: string; size: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: palette.plumHigh, borderWidth: 2, borderColor: 'rgba(255,255,255,0.22)' }}>
      {url ? <Image source={photoSource(url)} style={{ flex: 1 }} contentFit="cover" transition={imageFade(300)} accessibilityIgnoresInvertColors /> : null}
    </View>
  );
}

function StageBackdropLite({ url }: { url?: string }) {
  return url ? <Image source={photoSource(url)} style={{ position: 'absolute', inset: 0, opacity: 0.25 }} blurRadius={30} contentFit="cover" /> : null;
}

function Chip({ label, icon, color }: { label: string; icon?: IconName; color: string }) {
  return (
    <View style={{ maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.md, paddingVertical: space.xs + 2, borderRadius: radius.pill, backgroundColor: 'rgba(20,17,24,0.55)', borderWidth: 1, borderColor: GLASS }}>
      {icon ? <Icon name={icon} size={14} color={color} /> : null}
      <Text variant="caption" style={{ color, flexShrink: 1 }}>{label}</Text>
    </View>
  );
}

function RoundButton({ icon, label, onPress, bg = GLASS, size = 60, active, disabled }: { icon: IconName; label: string; onPress: () => void; bg?: string; size?: number; active?: boolean; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled, selected: active }}
      style={({ pressed }) => ({ alignItems: 'center', gap: space.xs, opacity: disabled ? 0.4 : 1, transform: [{ scale: pressed ? 0.94 : 1 }], maxWidth: 88 })}>
      <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: active ? INK : bg }}>
        <Icon name={icon} size={size > 64 ? 30 : 24} color={active ? palette.night : '#fff'} />
      </View>
      <Text variant="caption" style={{ color: INK_MUTED, textAlign: 'center', fontSize: 11, lineHeight: 14 }} numberOfLines={2}>{label}</Text>
    </Pressable>
  );
}

function PillButton({ label, onPress, bg, fg = INK, icon, disabled }: { label: string; onPress: () => void; bg: string; fg?: string; icon?: IconName; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }}
      style={({ pressed }) => ({ flex: 1, minHeight: 56, borderRadius: radius.pill, backgroundColor: bg, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
        gap: space.sm, paddingHorizontal: space.lg, opacity: disabled ? 0.45 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
      {icon ? <Icon name={icon} size={20} color={fg} /> : null}
      <Text variant="label" style={{ color: fg, textAlign: 'center' }}>{label}</Text>
    </Pressable>
  );
}

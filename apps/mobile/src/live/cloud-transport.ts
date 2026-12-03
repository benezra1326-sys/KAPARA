import type { RealtimeChannel } from '@supabase/supabase-js';
import { RULES } from '@kapara/config';
import type { CallMode, CallReportReason, CallSnapshot, LiveMember, LiveSearchFilters, LiveSettings } from '@kapara/shared';
import { IS_PRODUCTION } from '../env';
import { sb } from '../cloud/client';
import { cloud } from '../cloud/data';
import { DemoTransport, isDemoLiveMember, LIVE_SUGGESTIONS } from './demo-transport';
import { RtcSession, rtcSessions } from './rtc';
import { Emitter, type Ack, type LiveServerEvent, type LiveTransport } from './transport';

type Row = { id: string; caller_id: string; callee_id: string; state: string; video_requested_by: string | null; context?: string };
const TERMINAL = new Set(['ended', 'declined', 'expired']);
const ACTIVE = new Set(['connected', 'video_requested', 'video_on']);

/**
 * Real backend (Supabase) build.
 * - Calls with a real member (someone I have a conversation with) are REAL:
 *   the database keeps the call's state, the phones talk directly (WebRTC).
 * - Live "au hasard" is real too: present members get random video requests
 *   (live_here / live_search / live_leave). When nobody is there, the member
 *   can try it with fictional profiles, announced as a demo.
 */
export class CloudTransport implements LiveTransport {
  readonly kind = 'server' as const;
  private readonly demo = new DemoTransport();
  private readonly events = new Emitter<LiveServerEvent>();
  private ch: RealtimeChannel | null = null;
  private me: string | null = null;
  private call: { id: string; state: string; vrb: string | null; initiator: boolean } | null = null;
  private session: RtcSession | null = null;
  private ping?: ReturnType<typeof setInterval>;
  private ttl?: ReturnType<typeof setTimeout>;
  private hereAt = 0;
  private demoSearch = false;

  constructor() { this.demo.on((e) => this.events.emit(e)); }

  on(l: (e: LiveServerEvent) => void) { return this.events.on(l); }

  async connect() {
    await this.demo.connect();
    const { data } = await sb.auth.getUser();
    this.me = data.user?.id ?? null;
    if (!this.me) return;
    await sb.realtime.setAuth();
    // Only my own calls reach me (row-level security on public.calls).
    this.ch = sb.channel(`calls:${this.me}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'calls' }, (p) => void this.onRow(p.new as Row))
      .subscribe();
  }

  disconnect() {
    this.demo.disconnect();
    if (this.hereAt) void this.leave();
    this.endLocal();
    if (this.ch) void sb.removeChannel(this.ch);
    this.ch = null;
  }

  /* --- Live lobby: still the demo --- */
  status() { return this.demo.status(); }
  getSettings() { return this.demo.getSettings(); }
  saveSettings(s: LiveSettings) { return this.demo.saveSettings(s); }
  setPresence(a: boolean) { return this.demo.setPresence(a); }
  heartbeat() { return this.demo.heartbeat(); }
  list() { return this.demo.list(); }
  simulateIncoming() { this.demo.simulateIncoming(); }

  private isDemoCall(id: string) { return id.startsWith('demo-'); }

  /* --- Live "au hasard" --- */
  // 'live_soon': the database functions are not installed yet (PGRST202): a calm notice, not an error.
  async search(o: { fresh: boolean; filters: LiveSearchFilters; want: number; demo?: boolean }) {
    if (o.demo) {
      if (!this.demoSearch) { this.demoSearch = true; await this.leave(); }
      return this.demo.search(o);
    }
    if (this.demoSearch) { this.demoSearch = false; await this.demo.searchStop(); }
    // Being present = others may send me requests too. Refreshed every ~15 s.
    if (o.fresh || Date.now() - this.hereAt > 15_000) {
      const { data, error } = await sb.rpc('live_here', { want_gender: o.filters.gender ?? null, want_region: o.filters.regionCode ?? null });
      if (error) return { ok: false as const, error: missing(error) ? 'live_soon' : 'offline' };
      if (!(data as Ack).ok) return data as Ack<{ pending: CallSnapshot[] }>;
      this.hereAt = Date.now();
    }
    const { data, error } = await sb.rpc('live_search', { want: o.want, fresh: o.fresh });
    if (error) return { ok: false as const, error: missing(error) ? 'live_soon' : 'offline' };
    const r = data as { ok: boolean; error?: string; pending?: CallSnapshot[] };
    if (!r.ok) return { ok: false as const, error: r.error ?? 'unknown' };
    return { ok: true as const, pending: r.pending ?? [] };
  }

  async searchStop() {
    this.demoSearch = false;
    await this.demo.searchStop();
    await this.leave();
  }

  /* --- Live with a choice: proposed profiles, up to 5 calls ringing at once --- */
  private isDemoMember(id: string) { return isDemoLiveMember(id); }
  /** Fictional profiles complete the list outside production (badge « démo », simulated call announced). */
  private get withDemo() { return !IS_PRODUCTION; }

  async liveHere(filters: LiveSearchFilters): Promise<Ack> {
    const { data, error } = await sb.rpc('live_here', { want_gender: filters.gender ?? null, want_region: filters.regionCode ?? null });
    if (error) return { ok: false, error: missing(error) ? 'live_soon' : 'offline' };
    if ((data as Ack).ok) this.hereAt = Date.now();
    return data as Ack;
  }

  async liveSuggestions(filters: LiveSearchFilters): Promise<Ack<{ members: LiveMember[] }>> {
    const realSide = await this.realSuggestions(filters);
    if (!this.withDemo) return realSide;
    // Outside production the screen is never empty: real members online first, then
    // fictional profiles (badge « démo », simulated call announced) up to a full list.
    // A failure on the real side (function not installed, network) never hides them.
    const real = realSide.ok ? realSide.members.filter((m) => !m.isDemo) : [];
    const demo = await this.demo.liveSuggestions(filters);
    const fill = (demo.ok ? demo.members : []).filter((m) => !real.some((r) => r.userId === m.userId));
    return { ok: true, members: [...real, ...fill].slice(0, Math.max(real.length, LIVE_SUGGESTIONS)) };
  }

  /** Real members present in Live now, at random (database: live_here + live_suggestions). */
  private async realSuggestions(filters: LiveSearchFilters): Promise<Ack<{ members: LiveMember[] }>> {
    const here = await this.liveHere(filters);
    if (!here.ok) return here;
    const { data, error } = await sb.rpc('live_suggestions', { max_count: LIVE_SUGGESTIONS });
    if (error) return { ok: false, error: missing(error) ? 'live_soon' : 'offline' };
    const r = data as { ok: boolean; error?: string; members?: LiveMember[] } | null;
    if (!r?.ok) return { ok: false, error: r?.error ?? 'unknown' };
    return { ok: true, members: r.members ?? [] };
  }

  async liveCall(peerId: string): Promise<Ack<{ pending: CallSnapshot[] }>> {
    if (this.isDemoMember(peerId)) {
      const r = await this.demo.liveCall(peerId);
      return r.ok ? this.livePending() : r;
    }
    const { data, error } = await sb.rpc('live_call', { peer: peerId });
    if (error) return { ok: false, error: missing(error) ? 'live_soon' : 'offline' };
    const r = data as { ok: boolean; error?: string };
    if (!r.ok) return { ok: false, error: r.error ?? 'unknown' };
    return this.livePending();
  }

  async livePending(): Promise<Ack<{ pending: CallSnapshot[]; recent?: CallSnapshot[] }>> {
    const demo = await this.demo.livePending();
    const { data, error } = await sb.rpc('live_pending');
    if (error && !missing(error)) return { ok: false, error: 'offline' };
    const r = (data as { pending?: CallSnapshot[]; recent?: CallSnapshot[] } | null) ?? {};
    return {
      ok: true,
      pending: [...(r.pending ?? []), ...(demo.ok ? demo.pending : [])],
      recent: [...(r.recent ?? []), ...(demo.ok ? demo.recent ?? [] : [])],
    };
  }

  liveCancel(callId: string): Promise<Ack> {
    return this.isDemoCall(callId) ? this.demo.liveCancel(callId) : this.rpc('call_end', { call_id: callId });
  }

  async searchFiltersAllowed() {
    const { data, error } = await sb.rpc('live_filters_allowed');
    return !error && data === true;
  }

  private async leave() {
    this.hereAt = 0;
    await sb.rpc('live_leave').then(() => undefined, () => undefined);
  }

  /* --- Calls --- */
  async invite(to: string, mode: CallMode): Promise<Ack<{ call: CallSnapshot }>> {
    if (isDemoLiveMember(to)) {
      // A fictional Live member is not reachable for real; Live without a setting turned on would refuse anyway.
      return this.demo.invite(to, mode);
    }
    const { data, error } = await sb.rpc('call_start', { peer: to, call_mode: mode });
    if (error) return { ok: false, error: 'offline' };
    const r = data as { ok: boolean; error?: string; call?: CallSnapshot };
    if (!r.ok || !r.call) return { ok: false, error: r.error ?? 'not_available' };
    this.track(r.call, true);
    // Expire my own invitation if nobody answers.
    this.ttl = setTimeout(() => { if (this.call?.id === r.call!.callId && this.call.state === 'invited') void this.rpc('call_end', { call_id: r.call!.callId, reason: 'expired' }); },
      RULES.liveInviteTtlSeconds * 1000);
    setTimeout(() => this.events.emit({ type: 'join', callId: r.call!.callId, join: { mode: 'webrtc', room: r.call!.callId, initiator: true } }), 0);
    return { ok: true, call: r.call };
  }

  respond(callId: string, accept: boolean, video = false) {
    return this.isDemoCall(callId) ? this.demo.respond(callId, accept, video) : this.rpc('call_respond', { call_id: callId, accept, with_video: video });
  }
  videoRequest(callId: string) { return this.isDemoCall(callId) ? this.demo.videoRequest(callId) : this.rpc('call_video', { call_id: callId, action: 'request' }); }
  videoRespond(callId: string, accept: boolean) {
    return this.isDemoCall(callId) ? this.demo.videoRespond(callId, accept) : this.rpc('call_video', { call_id: callId, action: accept ? 'accept' : 'decline' });
  }
  videoStop(callId: string) { return this.isDemoCall(callId) ? this.demo.videoStop(callId) : this.rpc('call_video', { call_id: callId, action: 'stop' }); }
  confirm(callId: string, accept: boolean) {
    return this.isDemoCall(callId) ? this.demo.confirm(callId, accept) : this.rpc('call_confirm', { call_id: callId, accept });
  }
  hangup(callId: string) { return this.isDemoCall(callId) ? this.demo.hangup(callId) : this.rpc('call_end', { call_id: callId }); }

  async report(callId: string, reason: CallReportReason): Promise<Ack> {
    if (this.isDemoCall(callId)) return this.demo.report(callId);
    const view = await this.view(callId);
    const r = await this.rpc('call_end', { call_id: callId });
    if (view) {
      const r2 = reason === 'inappropriate' ? 'inappropriate_content' : reason;
      await cloud.report({ userId: view.peer.userId, reason: r2, details: 'Signalé pendant un appel', context: 'conversation', alsoBlock: true }).catch(() => undefined);
    }
    return view ? { ok: true } : r;
  }

  /* --- internals --- */
  private async rpc(fn: string, args: Record<string, unknown>): Promise<Ack> {
    const { data, error } = await sb.rpc(fn, args);
    if (error) return { ok: false, error: 'offline' };
    return (data as Ack) ?? { ok: true };
  }

  private async view(id: string): Promise<CallSnapshot | null> {
    const { data } = await sb.rpc('call_view', { call_id: id });
    return (data as CallSnapshot | null) ?? null;
  }

  private track(c: CallSnapshot, initiator: boolean) {
    this.call = { id: c.callId, state: c.state, vrb: null, initiator };
  }

  private async onRow(row: Row) {
    if (!row?.id || !this.me) return;
    // A Live request ringing for me whose caller just took another call: it goes quiet until they hang up.
    if (row.state === 'invited' && row.callee_id === this.me && this.call?.id === row.id) {
      const v = await this.view(row.id);
      if (v?.onHold && this.call?.id === row.id) {
        this.events.emit({ type: 'state', call: { ...v, state: 'expired' } });
        this.endLocal();
      }
      return;
    }
    // A new invitation for me (or one that rings again), while I am free.
    if (row.state === 'invited' && row.callee_id === this.me && !this.call) {
      const v = await this.view(row.id);
      if (!v || v.state !== 'invited' || v.onHold) return;
      this.track(v, false);
      this.events.emit({ type: 'invited', call: v });
      setTimeout(() => this.events.emit({ type: 'join', callId: v.callId, join: { mode: 'webrtc', room: v.callId, initiator: false } }), 0);
      // If the caller disappears without cancelling, the ring stops by itself.
      this.ttl = setTimeout(() => {
        if (this.call?.id === v.callId && this.call.state === 'invited') {
          this.events.emit({ type: 'state', call: { ...v, state: 'expired' } });
          this.endLocal();
        }
      }, RULES.liveInviteTtlSeconds * 1000);
      return;
    }
    // Live: one of my requests was accepted. I confirm it before anything starts (I then make the offer).
    if (row.caller_id === this.me && row.context === 'live' && (row.state === 'accepted' || ACTIVE.has(row.state)) && !this.call) {
      this.call = { id: row.id, state: 'invited', vrb: null, initiator: true };
      // My other requests (simulated ones too) stay active: they wait until I hang up.
      this.events.emit({ type: 'join', callId: row.id, join: { mode: 'webrtc', room: row.id, initiator: true } });
    }
    if (this.call?.id !== row.id) return;
    // Keep-alive pings only touch updated_at: nothing to show.
    if (row.state === this.call.state && row.video_requested_by === this.call.vrb) return;
    this.call.state = row.state; this.call.vrb = row.video_requested_by;
    const v = await this.view(row.id);
    const snapshot: CallSnapshot | null = v ? { ...v, state: row.state as CallSnapshot['state'] } : null;
    if (ACTIVE.has(row.state)) this.startMedia();
    // I accepted a Live request: the caller has 30 s to take the call, otherwise it stops.
    if (row.state === 'accepted' && row.callee_id === this.me) {
      clearTimeout(this.ttl);
      const id = row.id;
      this.ttl = setTimeout(() => {
        if (this.call?.id === id && this.call.state === 'accepted') void this.rpc('call_end', { call_id: id });
      }, 35_000);
    }
    if (snapshot) this.events.emit({ type: 'state', call: snapshot });
    if (TERMINAL.has(row.state)) this.endLocal();
  }

  private startMedia() {
    if (!this.call || this.session) return;
    clearTimeout(this.ttl);
    const id = this.call.id;
    const s = new RtcSession(id, this.call.initiator, () => void this.rpc('call_end', { call_id: id }));
    this.session = s;
    rtcSessions.set(s);
    void s.start();
    this.ping = setInterval(() => void sb.rpc('call_ping', { call_id: id }), 20_000);
  }

  private endLocal() {
    clearTimeout(this.ttl); clearInterval(this.ping);
    this.session?.close();
    this.session = null;
    rtcSessions.set(null);
    this.call = null;
  }
}

/** PostgREST: the function does not exist (yet) in the database. */
function missing(e: { code?: string; message?: string }) {
  return e.code === 'PGRST202' || /could not find the function/i.test(e.message ?? '');
}

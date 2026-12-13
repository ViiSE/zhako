import { activeRoom } from "../rtc/connection";
import {
  mapScreenError,
  startScreenCapture,
  stopScreenCapture,
  streamHasAudio,
  type ScreenState,
} from "../rtc/screen";
import { remoteScreenAudio } from "../rtc/remote-screen-audio";
import { ru } from "../i18n/ru";
import { session } from "./session.svelte";

export type ScreenStatus = "idle" | "starting" | "active";

type RemoteScreen = {
  stream: MediaStream | null;
  hasAudio: boolean;
  active: boolean;
};

class ScreenStore {
  status = $state<ScreenStatus>("idle");
  error = $state<string | null>(null);
  presenterId = $state<string | null>(null);
  hasAudio = $state(false);
  volume = $state(80);
  audioMuted = $state(false);
  selfStream = $state<MediaStream | null>(null);
  remotes = $state<Record<string, RemoteScreen>>({});

  get active(): boolean {
    return this.presenterId !== null;
  }

  get isSelfPresenter(): boolean {
    return this.presenterId !== null && this.presenterId === session.userId;
  }

  get presenterStream(): MediaStream | null {
    if (!this.presenterId) return null;
    if (this.presenterId === session.userId) return this.selfStream;
    return this.remotes[this.presenterId]?.stream ?? null;
  }

  get canStart(): boolean {
    return this.status === "idle" && this.presenterId === null;
  }

  clearError(): void {
    this.error = null;
  }

  /** Starts capture and shares it with every peer. Call from a click handler. */
  async start(withAudio = false): Promise<boolean> {
    if (this.status !== "idle" || this.presenterId !== null) return false;

    this.status = "starting";
    this.error = null;

    let stream: MediaStream;
    try {
      stream = await startScreenCapture(withAudio);
    } catch (error) {
      this.error = mapScreenError(error).message;
      this.status = "idle";
      return false;
    }

    const room = activeRoom.current;
    if (!room || !session.userId) {
      stopScreenCapture(stream);
      this.error = ru.screen.errors.notConnected;
      this.status = "idle";
      return false;
    }

    this.selfStream = stream;
    this.presenterId = session.userId;
    this.hasAudio = streamHasAudio(stream);
    this.status = "active";

    const videoTrack = stream.getVideoTracks()[0];
    if (videoTrack) {
      videoTrack.onended = () => {
        // The user stopped sharing from the native capture UI.
        if (this.selfStream === stream) void this.stop();
      };
    }

    try {
      await room.addScreenStream(stream);
      return true;
    } catch {
      await room.removeScreenStream(stream).catch(() => {});
      this.selfStream = null;
      this.presenterId = null;
      this.status = "idle";
      this.hasAudio = false;
      stopScreenCapture(stream);
      this.error = ru.screen.errors.addFailed;
      return false;
    }
  }

  /** Stops the local demo, if any. Idempotent and safe after a room leave. */
  async stop(): Promise<void> {
    const stream = this.selfStream;
    const wasSelf = this.presenterId === session.userId;

    this.selfStream = null;
    if (wasSelf) {
      this.presenterId = null;
      this.hasAudio = false;
      this.status = "idle";
    }

    if (!stream) return;

    const room = activeRoom.current;
    if (room) {
      try {
        await room.removeScreenStream(stream);
      } catch {
        // The peer connection may already be gone; local cleanup still runs.
      }
    }
    stopScreenCapture(stream);
  }

  attachRemote(userId: string, stream: MediaStream, hasAudio: boolean): void {
    if (!userId || userId === session.userId) return;

    const previous = this.remotes[userId];
    if (previous?.stream && previous.stream !== stream) stopScreenCapture(previous.stream);

    this.remotes = {
      ...this.remotes,
      [userId]: { stream, hasAudio, active: true },
    };

    if (hasAudio) remoteScreenAudio.attach(userId, stream);
    else remoteScreenAudio.detach(userId);

    if (this.presenterId === null) {
      this.presenterId = userId;
      this.hasAudio = hasAudio;
    } else if (this.presenterId === userId) {
      this.hasAudio = hasAudio;
    }
  }

  setRemoteState(userId: string, state: ScreenState): void {
    if (!userId || userId === session.userId) return;

    if (!state.active) {
      this.detachRemote(userId);
      return;
    }

    const previous = this.remotes[userId];
    this.remotes = {
      ...this.remotes,
      [userId]: {
        stream: previous?.stream ?? null,
        hasAudio: state.hasAudio,
        active: true,
      },
    };

    if (state.hasAudio && previous?.stream) remoteScreenAudio.attach(userId, previous.stream);
    else if (!state.hasAudio) remoteScreenAudio.detach(userId);

    if (this.presenterId === null) {
      this.presenterId = userId;
      this.hasAudio = state.hasAudio;
    } else if (this.presenterId === userId) {
      this.hasAudio = state.hasAudio;
    }
  }

  detachRemote(userId: string): void {
    const remote = this.remotes[userId];
    if (!remote) return;

    const next = { ...this.remotes };
    delete next[userId];
    this.remotes = next;

    remoteScreenAudio.detach(userId);
    if (remote.stream) stopScreenCapture(remote.stream);
    if (this.presenterId === userId) {
      this.presenterId = null;
      this.hasAudio = false;
    }
  }

  setVolume(percent: number): void {
    this.volume = Math.min(100, Math.max(0, Math.round(percent)));
    remoteScreenAudio.setVolume(this.volume);
  }

  setAudioMuted(muted: boolean): void {
    this.audioMuted = muted;
    remoteScreenAudio.setMuted(muted);
  }

  /** Drops all local state without touching the room. Used on leave. */
  reset(): void {
    const streams = new Set<MediaStream>();
    if (this.selfStream) streams.add(this.selfStream);
    for (const remote of Object.values(this.remotes)) {
      if (remote.stream) streams.add(remote.stream);
    }
    for (const stream of streams) stopScreenCapture(stream);

    remoteScreenAudio.stopAll();
    this.selfStream = null;
    this.remotes = {};
    this.presenterId = null;
    this.hasAudio = false;
    this.status = "idle";
    this.error = null;
  }
}

export const screen = new ScreenStore();

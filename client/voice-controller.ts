import type { PluginClientContext, PluginComposer } from "@getpaseo/plugin/client";
import { useSyncExternalStore } from "react";
import { type Locale, type MessageKey, translate } from "../shared/i18n";
import {
  type FinishIntent,
  kMaxPromptChars,
  kMaxPromptContextChars,
  readinessRpc,
  resultRpc,
  transcribeRpc,
} from "../shared/rpc";
import { levelStore } from "./level-store";
import { type ActiveRecording, isRecorderError, type Recording, startRecording } from "./recorder";

export type { FinishIntent } from "../shared/rpc";

// Clips shorter than this are almost always accidental taps.
const kMinDurationMillis = 600;

// Retries for collecting a result across a dropped connection.
const kMaxResultFailures = 20;
const kResultRetryMillis = 3000;

// Paseo clamps a focus selection to the prompt length, so this puts the
// cursor at the end without knowing the current prompt.
const kEndOfPrompt = Number.MAX_SAFE_INTEGER;

/** Last known daemon readiness; unknown until the first check returns. */
export type Readiness = { kind: "unknown" } | { kind: "ready" } | { kind: "blocked"; detail: string };

export type Phase = "idle" | "starting" | "recording" | "stopping";

/** Something the user should see; shown once by whichever surface is up. */
export interface Notice {
  id: number;
  kind: "error" | "info";
  message: string;
}

/**
 * A composer item instance's view of its composer. The item writes the
 * handle on every render and clears `mounted` when it unmounts, so the
 * handle's `prompt` is current exactly while `mounted` is true.
 */
export interface ComposerBox {
  handle: PluginComposer;
  mounted: boolean;
}

/**
 * Where a recording's text goes. A pill names its agent exactly. A composer
 * item carries its own composer in `box`, plus the agent it was matched to,
 * if any: that agent adds conversation context and a timeline row, allows
 * sending, and is the way back to the composer once the item has unmounted.
 */
export interface Target {
  agentId: string | null;
  box: ComposerBox | null;
}

/** A finished recording being transcribed, until its text has landed. */
export interface Job {
  id: number;
  target: Target;
  intent: FinishIntent;
}

export interface VoiceState {
  phase: Phase;
  /** Whole seconds recorded, while recording. */
  seconds: number;
  /** The running recording's target, while one runs. */
  recording: Target | null;
  jobs: readonly Job[];
  readiness: Readiness;
  /** Tidied text that could not be put in its composer; recoverable. */
  pending: string | null;
  notice: Notice | null;
  /**
   * Whether a composer item is mounted in a wide layout, where its toolbar
   * control replaces the pill. Phones mount items only inside the sheet.
   */
  toolbarShown: boolean;
}

const kInitial: VoiceState = {
  phase: "idle",
  seconds: 0,
  recording: null,
  jobs: [],
  readiness: { kind: "unknown" },
  pending: null,
  notice: null,
  toolbarShown: false,
};

// Wide items unmount and remount briefly, e.g. when the user switches tabs;
// waiting before showing the pills again keeps them from flashing.
const kToolbarReleaseMillis = 400;

/** Joins dictated text onto what the composer already holds. */
export function appendPrompt(current: string, text: string): string {
  return current + separatorFor(current) + text;
}

// Text ending in a newline or space already separates the next words.
function separatorFor(current: string): string {
  return !current || /\s$/.test(current) ? "" : " ";
}

function sameJson(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

/** Whether two handles show the same composer state. */
export function sameComposerState(left: PluginComposer, right: PluginComposer): boolean {
  return (
    left.context === right.context &&
    left.prompt === right.prompt &&
    left.attachments.length === right.attachments.length &&
    left.agent.provider === right.agent.provider &&
    left.agent.model === right.agent.model &&
    left.agent.mode === right.agent.mode &&
    left.agent.thinking === right.agent.thinking &&
    sameJson(left.agent.options, right.agent.options) &&
    sameJson(left.agent.metadata, right.agent.metadata)
  );
}

/** Only a known agent can receive a prompt; drafts are not agents yet. */
export function canSend(target: Target): boolean {
  return target.agentId !== null;
}

/**
 * Whether `target` belongs to the surface described by `box` and `agentId`.
 * A phone remounts its controls sheet, so an item that comes back to an
 * unmounted draft target of its own kind adopts it: the text then lands
 * through the live handle instead of a stale one.
 */
export function targetsSurface(
  target: Target,
  box: ComposerBox | null,
  agentId: string | null,
): boolean {
  if (box && target.box === box) return true;
  if (agentId !== null && target.agentId === agentId) return true;
  // A second instance of the same draft, such as the overflow sheet's on a
  // wide layout, shows the same recording; the first keeps delivering.
  if (
    box !== null &&
    target.agentId === null &&
    target.box?.mounted === true &&
    box.handle.context !== "agent" &&
    sameComposerState(target.box.handle, box.handle)
  ) {
    return true;
  }
  // Same kind and same prompt: a different draft is not mistaken for it.
  const adoptable =
    box !== null &&
    target.agentId === null &&
    target.box !== null &&
    !target.box.mounted &&
    box.handle.context !== "agent" &&
    target.box.handle.context === box.handle.context &&
    target.box.handle.prompt === box.handle.prompt;
  if (adoptable) target.box = box;
  return adoptable;
}

/**
 * The one voice recorder of this client, shared by every pill and composer
 * item. State lives outside React so surfaces that mount twice, or not at
 * all, see the same recording.
 *
 * Written as a closure rather than a class: Hermes in the Paseo app cannot
 * parse `class`, and the plugin compiler does not lower it.
 */
export function createVoiceController(
  client: PluginClientContext,
  locale: () => Locale,
  knownAgentIds: () => Iterable<string>,
) {
  let state: VoiceState = kInitial;
  let recording: ActiveRecording | null = null;
  let noticeIds = 0;
  let jobIds = 0;
  let toolbarClaims = 0;
  let toolbarRelease: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;
  const listeners = new Set<() => void>();

  const t = (key: MessageKey, params?: Record<string, string | number>) =>
    translate(locale(), key, params);

  const set = (patch: Partial<VoiceState>) => {
    if (stopped) return;
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };

  const notify = (kind: Notice["kind"], message: string) => {
    set({ notice: { id: ++noticeIds, kind, message } });
  };

  const describe = (error: unknown): string => {
    if (isRecorderError(error)) {
      if (error.recorderFailure === "permission") return t("recorder.permissionDenied");
      if (error.recorderFailure === "no-file") return t("recorder.noFile");
      return t("recorder.unavailable", { detail: error.message });
    }
    return error instanceof Error ? error.message : String(error);
  };

  const setReadiness = (next: Readiness) => {
    const current = state.readiness;
    const changed =
      next.kind !== current.kind ||
      (next.kind === "blocked" && current.kind === "blocked" && next.detail !== current.detail);
    if (changed) set({ readiness: next });
  };

  const checkReadiness = async (refresh: boolean): Promise<Readiness> => {
    try {
      const result = await client.rpc(readinessRpc, { refresh });
      setReadiness(result.ready ? { kind: "ready" } : { kind: "blocked", detail: result.detail });
    } catch (error) {
      // An unreachable plugin backend blocks recording just the same.
      setReadiness({ kind: "blocked", detail: describe(error) });
    }
    return state.readiness;
  };

  const agentComposer = (agentId: string): PluginComposer | null =>
    client.composers({ agentId })[0] ?? null;

  const isFocusedAgent = (agentId: string): boolean => {
    const focused = client.composers({ focused: true })[0];
    return focused !== undefined && focused === agentComposer(agentId);
  };

  /**
   * The agent whose composer `own` probably is. Items are not told their
   * agent; the item the user just pressed is almost always in the focused
   * agent's composer, so accept that agent when its composer shows the same
   * state. In a split layout with identical composers this can name the
   * other pane's agent; the item's own handle still receives inserted text.
   */
  const agentOf = (own: PluginComposer): string | null => {
    if (own.context !== "agent") return null;
    const focused = client.composers({ focused: true })[0];
    if (!focused || !sameComposerState(focused, own)) return null;
    for (const agentId of knownAgentIds()) {
      if (agentComposer(agentId) === focused) return agentId;
    }
    return null;
  };

  /**
   * The composer to write to, and whether its `prompt` is current: the
   * item's own while it is mounted, else the agent's by reference, else the
   * item's last handle, whose prompt may be stale.
   */
  const resolve = (target: Target): { composer: PluginComposer; fresh: boolean } | null => {
    if (target.box?.mounted) return { composer: target.box.handle, fresh: true };
    const referenced = target.agentId ? agentComposer(target.agentId) : null;
    if (referenced) return { composer: referenced, fresh: true };
    return target.box ? { composer: target.box.handle, fresh: false } : null;
  };

  const byReference = (target: Target, composer: PluginComposer): boolean =>
    target.box?.mounted !== true && target.agentId !== null && composer !== target.box?.handle;

  /** Puts the cursor at the end; focus is best-effort and may not apply. */
  const focusEnd = (composer: PluginComposer): Promise<boolean> =>
    composer.focus({ selection: { start: kEndOfPrompt, end: kEndOfPrompt } }).then(
      () => true,
      () => false,
    );

  /**
   * Appends `text` to a composer whose prompt is current. Reading the prompt
   * rather than inserting at the cursor matters on the web, where an
   * unfocused input reports its cursor at the start.
   */
  const appendFresh = (composer: PluginComposer, text: string): void => {
    composer.setPrompt(appendPrompt(composer.prompt, text));
  };

  const keep = (text: string, message: string) => {
    set({ pending: text });
    notify("error", message);
  };

  const deliver = async (target: Target, text: string): Promise<void> => {
    if (stopped) return;
    const resolved = resolve(target);
    if (!resolved) {
      keep(text, t("insert.gone"));
      return;
    }
    const { composer, fresh } = resolved;
    try {
      if (fresh) {
        appendFresh(composer, text);
        // Focusing an agent by reference navigates to it; only do that when
        // the user is still there, otherwise the text waits in its composer.
        const navigates = byReference(target, composer) && !isFocusedAgent(target.agentId ?? "");
        if (!navigates) await focusEnd(composer);
        return;
      }
      // Known only from an earlier render, so its prompt may be stale: put
      // the cursor at the end, then insert there. A composer that cannot
      // take focus is off screen; keep the text rather than guess.
      if (!(await focusEnd(composer))) {
        keep(text, t("insert.offscreen"));
        return;
      }
      composer.insertText(separatorFor(composer.prompt) + text);
    } catch (error) {
      keep(text, t("insert.failed", { detail: describe(error) }));
    }
  };

  /** Clears a sent prompt, unless the user has typed on since `snapshot`. */
  const clearSent = (target: Target, snapshot: string): void => {
    const resolved = resolve(target);
    if (!resolved?.fresh || resolved.composer.prompt !== snapshot || !snapshot) return;
    try {
      resolved.composer.setPrompt("");
    } catch {
      // A locked or vanished composer keeps its text; nothing is lost.
    }
  };

  // A phone that went to the background drops its connection; keep asking
  // for a while, since the daemon holds the result for ten minutes.
  const collect = async (jobId: string) => {
    let failures = 0;
    for (;;) {
      try {
        const result = await client.rpc(resultRpc, { jobId });
        failures = 0;
        if (result.status !== "pending") return result;
      } catch (error) {
        if (stopped || ++failures > kMaxResultFailures) throw error;
        await new Promise((resolve) => setTimeout(resolve, kResultRetryMillis));
      }
    }
  };

  const process = async (job: Job, clip: Recording, prompt: string): Promise<void> => {
    const { target, intent } = job;
    try {
      // Sending makes the typed text part of the message, so all of it goes;
      // inserting only needs the end as context.
      const promptContext =
        intent === "send"
          ? prompt.slice(-kMaxPromptChars)
          : prompt.slice(-kMaxPromptContextChars);
      const { jobId } = await client.rpc(transcribeRpc, {
        audioBase64: clip.base64,
        audioFormat: clip.format,
        durationMillis: clip.durationMillis,
        agentId: target.agentId ?? undefined,
        intent,
        promptContext,
      });
      const result = await collect(jobId);
      if (result.status === "ready") await deliver(target, result.text);
      else if (result.status === "sent") clearSent(target, prompt);
      else if (result.status === "discarded") {
        // An agent's discarded text is in its timeline row; a draft has no
        // timeline, so the text waits for "Insert last voice prompt".
        if (!target.agentId && result.text) set({ pending: result.text });
      } else if (intent === "discard") {
        // Quiet: the user threw the recording away. A failure is still in
        // the agent's timeline row.
      } else if (result.status === "empty") {
        notify("info", t("result.empty"));
      } else if (result.status === "failed") {
        notify("error", t("result.failed", { detail: result.error }));
      }
    } catch (error) {
      if (intent !== "discard") notify("error", t("result.failed", { detail: describe(error) }));
    } finally {
      set({ jobs: state.jobs.filter((entry) => entry !== job) });
      // A failed transcription invalidates the daemon's verdict; pick it up.
      void checkReadiness(false);
    }
  };

  const onLevel = (level: number, elapsedMillis: number) => {
    levelStore.push(level, elapsedMillis);
    const seconds = Math.floor(elapsedMillis / 1000);
    if (state.phase === "recording" && seconds !== state.seconds) set({ seconds });
  };

  /** Starts recording for `target`. Rejects for immediate failures only. */
  const start = async (target: Target): Promise<void> => {
    if (state.phase !== "idle") return;
    // A new recording supersedes a notice nobody has seen yet.
    set({ phase: "starting", seconds: 0, notice: null, recording: target });
    // Recheck when blocked so a fixed setup records at once; otherwise reuse
    // the daemon's cached verdict and refuse before opening the microphone.
    const verdict = await checkReadiness(state.readiness.kind === "blocked");
    if (verdict.kind === "blocked") {
      set({ phase: "idle", recording: null });
      throw new Error(t("record.blockedDetail", { detail: verdict.detail }));
    }
    levelStore.begin(target.agentId);
    let active: ActiveRecording;
    try {
      active = await startRecording(onLevel);
    } catch (error) {
      levelStore.end();
      set({ phase: "idle", recording: null });
      throw new Error(describe(error));
    }
    if (stopped) {
      active.cancel();
      levelStore.end();
      return;
    }
    recording = active;
    set({ phase: "recording", seconds: 0 });
  };

  /**
   * Stops the recording and hands it off with the chosen intent. Returns
   * once the clip is in hand; the job's progress shows through `jobs`.
   */
  const finish = async (intent: FinishIntent): Promise<void> => {
    const active = recording;
    const target = state.recording;
    if (state.phase !== "recording" || !active || !target) return;
    if (intent === "send" && !canSend(target)) throw new Error(t("finish.cannotSend"));
    recording = null;
    levelStore.end();
    const job: Job = { id: ++jobIds, target, intent };
    // The job shows from the press, so the control turns busy at once. A
    // discard is background work the user does not wait for.
    const jobs = intent === "discard" ? state.jobs : [...state.jobs, job];
    set({ phase: "stopping", recording: null, jobs });
    // Snapshot the prompt now: a send includes it, and clears it only if
    // the user has not typed on by the time the daemon has sent.
    const prompt = resolve(target)?.composer.prompt ?? "";
    let clip: Recording;
    try {
      clip = await active.stop();
      if (clip.durationMillis < kMinDurationMillis) throw new Error(t("recorder.tooShort"));
    } catch (error) {
      set({ jobs: state.jobs.filter((entry) => entry !== job) });
      throw new Error(describe(error));
    } finally {
      set({ phase: "idle", seconds: 0 });
    }
    void process(job, clip, prompt);
  };

  /**
   * Discards the recording from the composer, but not the speech: it is
   * still transcribed in the background and kept, in the agent's timeline
   * or the pending slot, so a mistaken tap can be recovered. A clip too
   * short to transcribe is dropped silently.
   */
  const discard = async (): Promise<void> => {
    try {
      await finish("discard");
    } catch {
      // Nothing to recover from a clip that could not be kept.
    }
  };

  /** Puts the recovered text at the end of a composer whose prompt is current. */
  const insertPendingAt = async (composer: PluginComposer | null): Promise<void> => {
    const text = state.pending;
    if (!text) return;
    if (!composer) throw new Error(t("insert.gone"));
    try {
      appendFresh(composer, text);
    } catch (error) {
      throw new Error(t("insert.failed", { detail: describe(error) }));
    }
    set({ pending: null });
    await focusEnd(composer);
  };

  return {
    getState: (): VoiceState => state,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start,
    finish,
    discard,
    agentOf,
    insertPending: (composer: PluginComposer) => insertPendingAt(composer),
    insertPendingInto: (agentId: string) => insertPendingAt(agentComposer(agentId)),
    discardPending(): void {
      set({ pending: null });
    },
    /**
     * Counts a mounted wide-layout composer item; returns its release. A
     * count, because Paseo can mount an item twice (toolbar and sheet).
     */
    claimToolbar(): () => void {
      toolbarClaims += 1;
      if (toolbarRelease) clearTimeout(toolbarRelease);
      toolbarRelease = null;
      if (!state.toolbarShown) set({ toolbarShown: true });
      let released = false;
      return () => {
        if (released) return;
        released = true;
        toolbarClaims -= 1;
        if (toolbarClaims > 0) return;
        if (toolbarRelease) clearTimeout(toolbarRelease);
        toolbarRelease = setTimeout(() => {
          toolbarRelease = null;
          if (toolbarClaims === 0) set({ toolbarShown: false });
        }, kToolbarReleaseMillis);
      };
    },
    /** Marks a notice shown; false when another surface already showed it. */
    takeNotice(id: number): boolean {
      if (state.notice?.id !== id) return false;
      set({ notice: null });
      return true;
    },
    checkReadiness(refresh: boolean): void {
      void checkReadiness(refresh);
    },
    /** Drops the recording; a transcription in flight finishes silently. */
    dispose(): void {
      if (toolbarRelease) clearTimeout(toolbarRelease);
      recording?.cancel();
      recording = null;
      levelStore.end();
      stopped = true;
      listeners.clear();
    },
  };
}

export type VoiceController = ReturnType<typeof createVoiceController>;

export function useVoiceState(controller: VoiceController): VoiceState {
  return useSyncExternalStore(controller.subscribe, controller.getState, controller.getState);
}

export function formatElapsed(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

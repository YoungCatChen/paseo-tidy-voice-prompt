import { type PluginComposerItemProps, useComposer } from "@getpaseo/plugin/client";
import { Action, Icon, useToast } from "@getpaseo/plugin/client/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { LevelBars } from "./level-meter";
import { type Translate, useTranslate } from "./locale";
import {
  canSend,
  type ComposerBox,
  type FinishIntent,
  formatElapsed,
  type Job,
  targetsSurface,
  type VoiceController,
  type VoiceState,
  useVoiceState,
} from "./voice-controller";

type Theme = PluginComposerItemProps["theme"];

// Capsule geometry, sized to the composer toolbar's 28pt pointer controls.
const kCapsuleHeight = 28;
const kDisc = 24;
const kTimerWidth = 34;

/**
 * Keeps a box pointing at this instance's composer handle. The handle is
 * replaced on every composer change, so the box is updated during render;
 * `mounted` drops when the instance unmounts, e.g. when a phone's controls
 * sheet closes mid-transcription.
 */
function useComposerBox(): ComposerBox {
  const composer = useComposer();
  const box = useRef<ComposerBox>({ handle: composer, mounted: true }).current;
  box.handle = composer;
  useEffect(() => {
    box.mounted = true;
    return () => {
      box.mounted = false;
    };
  }, [box]);
  return box;
}

/** Shows each controller notice once, from whichever instance is mounted. */
function useNotices(controller: VoiceController, noticeId: number | null): void {
  const toast = useToast();
  useEffect(() => {
    const notice = controller.getState().notice;
    if (!notice || notice.id !== noticeId || !controller.takeNotice(notice.id)) return;
    if (notice.kind === "error") toast.error(notice.message);
    else toast.show(notice.message, { variant: "info" });
  }, [controller, noticeId, toast]);
}

/** Runs a press, toasting a rejection the way Paseo's own controls do. */
function usePress(): (run: () => Promise<void> | void) => void {
  const toast = useToast();
  return useCallback(
    (run) => {
      Promise.resolve()
        .then(run)
        .catch((error: unknown) =>
          toast.error(error instanceof Error ? error.message : String(error)),
        );
    },
    [toast],
  );
}

/**
 * A pressable with opacity feedback for press, hover, and disabled. Paseo's
 * controls do this themselves; a custom component has to.
 */
function Button({
  label,
  disabled,
  onPress,
  style,
  children,
}: {
  label: string;
  disabled?: boolean;
  onPress(): void;
  style: object;
  children: React.ReactNode;
}) {
  const [hovered, setHovered] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      style={({ pressed }) => [
        style,
        { opacity: disabled ? 0.4 : pressed ? 0.65 : hovered ? 0.85 : 1 },
      ]}
    >
      {children}
    </Pressable>
  );
}

interface Surface {
  /** The recording this composer owns, if it is the one running. */
  recording: boolean;
  /** The finished recording of this composer being transcribed. */
  job: Job | null;
  /** Whether a finished recording of this composer may be sent. */
  sendable: boolean;
}

function useSurface(
  controller: VoiceController,
  state: VoiceState,
  box: ComposerBox,
): Surface {
  // A phone remounts the sheet that holds this item, so a new instance
  // takes over a draft recording its earlier instance started.
  const ownAgent = controller.agentOf(box.handle);
  const owns = (target: Job["target"]) => targetsSurface(target, box, ownAgent);
  const recording = state.recording !== null && owns(state.recording);
  return {
    recording,
    job: state.jobs.find((job) => owns(job.target)) ?? null,
    sendable: recording && state.recording !== null && canSend(state.recording),
  };
}

function capsuleStyles(theme: Theme) {
  const disc = {
    width: kDisc,
    height: kDisc,
    borderRadius: kDisc / 2,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  };
  return {
    capsule: {
      height: kCapsuleHeight,
      borderRadius: kCapsuleHeight / 2,
      paddingHorizontal: 2,
      flexDirection: "row" as const,
      alignItems: "center" as const,
      gap: 4,
      backgroundColor: theme.colors.accent,
    },
    meter: { flexDirection: "row" as const, alignItems: "center" as const, gap: 6, paddingHorizontal: 2 },
    timer: {
      minWidth: kTimerWidth,
      color: theme.colors.accentForeground,
      fontSize: 13,
      fontWeight: "600" as const,
      fontVariant: ["tabular-nums" as const],
    },
    disc,
    // A tint of the accent's foreground over the accent: derived from theme
    // tokens, so it holds in light and dark themes alike.
    wash: {
      position: "absolute" as const,
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      borderRadius: kDisc / 2,
      backgroundColor: theme.colors.accentForeground,
    },
    solid: { ...disc, backgroundColor: theme.colors.accentForeground },
    busy: {
      height: kCapsuleHeight,
      borderRadius: kCapsuleHeight / 2,
      paddingHorizontal: 10,
      flexDirection: "row" as const,
      alignItems: "center" as const,
      gap: 6,
      backgroundColor: theme.colors.accent,
    },
    busyText: { color: theme.colors.accentForeground, fontSize: 13, fontWeight: "600" as const },
  };
}

// One family for the actions: solid accentForeground discs with accent
// glyphs. At 28pt a tinted disc beside a solid one read as two styles, and
// a white glyph on a light tint loses contrast on bright accents (Claude).
// Discard stays a faint tint, the lowest emphasis of the same disc shape.
const kDiscardTint = 0.12;

type Tone = "quiet" | "action" | "primary";

/** One capsule button: a disc whose emphasis is set by `tone` alone. */
function Disc({
  theme,
  styles,
  tone,
  icon,
  label,
  disabled,
  onPress,
}: {
  theme: Theme;
  styles: ReturnType<typeof capsuleStyles>;
  tone: Tone;
  icon: string;
  label: string;
  disabled: boolean;
  onPress(): void;
}) {
  const solid = tone !== "quiet";
  const glyph = solid ? theme.colors.accent : theme.colors.accentForeground;
  // Send leads by position and a slightly larger glyph.
  const size = tone === "primary" ? 16 : 15;
  return (
    <Button
      label={label}
      disabled={disabled}
      onPress={onPress}
      style={solid ? styles.solid : styles.disc}
    >
      {solid ? null : <View style={[styles.wash, { opacity: kDiscardTint }]} />}
      <Icon name={icon} size={size} color={glyph} />
    </Button>
  );
}

/** The toolbar's recording capsule: ✕ | level and time | ✓ | ↑. */
function Capsule({
  theme,
  t,
  seconds,
  starting,
  sendable,
  onFinish,
  onDiscard,
}: {
  theme: Theme;
  t: Translate;
  seconds: number;
  starting: boolean;
  sendable: boolean;
  onFinish(intent: FinishIntent): void;
  onDiscard(): void;
}) {
  const styles = useMemo(() => capsuleStyles(theme), [theme]);
  const fg = theme.colors.accentForeground;
  const common = { theme, styles, disabled: starting };
  return (
    <View
      style={styles.capsule}
      accessibilityLabel={t("record.recordingElapsed", { elapsed: formatElapsed(seconds) })}
    >
      <Disc {...common} tone="quiet" icon="X" label={t("finish.discard")} onPress={onDiscard} />
      <View style={styles.meter}>
        <LevelBars width={14} height={14} color={fg} silentColor={theme.colors.statusWarning} />
        <Text style={styles.timer} numberOfLines={1}>
          {formatElapsed(seconds)}
        </Text>
      </View>
      {/* Without send, insert is the one way forward and takes the lead. */}
      <Disc
        {...common}
        tone={sendable ? "action" : "primary"}
        icon="Check"
        label={t("finish.insert")}
        onPress={() => onFinish("insert")}
      />
      {sendable ? (
        <Disc
          {...common}
          tone="primary"
          icon="ArrowUp"
          label={t("finish.send")}
          onPress={() => onFinish("send")}
        />
      ) : null}
    </View>
  );
}

function CapsuleBusy({ theme, t, intent }: { theme: Theme; t: Translate; intent: FinishIntent }) {
  const styles = useMemo(() => capsuleStyles(theme), [theme]);
  const label = intent === "send" ? t("record.transcribingSend") : t("record.transcribingInto");
  return (
    <View style={styles.busy} accessibilityLabel={label} accessibilityLiveRegion="polite">
      <ActivityIndicator size="small" color={theme.colors.accentForeground} />
      <Text style={styles.busyText} numberOfLines={1}>
        {intent === "send" ? t("record.toSend") : t("record.toInput")}
      </Text>
    </View>
  );
}

function cardStyles(theme: Theme) {
  const row = {
    minHeight: 48,
    borderRadius: 14,
    paddingHorizontal: 16,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
  };
  return {
    card: {
      gap: 8,
      padding: 12,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface1,
    },
    header: {
      minHeight: 32,
      flexDirection: "row" as const,
      alignItems: "center" as const,
      gap: 10,
      paddingHorizontal: 4,
    },
    title: { flex: 1, color: theme.colors.foreground, fontSize: 15, fontWeight: "600" as const },
    timer: {
      color: theme.colors.foregroundMuted,
      fontSize: 15,
      fontVariant: ["tabular-nums" as const],
    },
    primary: { ...row, backgroundColor: theme.colors.accent },
    primaryText: { color: theme.colors.accentForeground, fontSize: 15, fontWeight: "600" as const },
    quiet: { ...row, minHeight: 44, justifyContent: "center" as const },
    quietText: { color: theme.colors.foregroundMuted, fontSize: 15 },
  };
}

/** The sheet's recording card: a header, then large labelled choices. */
function Card({
  theme,
  t,
  seconds,
  starting,
  sendable,
  onFinish,
  onDiscard,
}: {
  theme: Theme;
  t: Translate;
  seconds: number;
  starting: boolean;
  sendable: boolean;
  onFinish(intent: FinishIntent): void;
  onDiscard(): void;
}) {
  const styles = useMemo(() => cardStyles(theme), [theme]);
  // Both finishes are actions of one family, as in the capsule: labelled
  // accent rows. Discard is the quiet text row below them.
  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <LevelBars
          width={18}
          height={18}
          color={theme.colors.statusDanger}
          silentColor={theme.colors.statusWarning}
        />
        <Text style={styles.title}>{t("record.recording")}</Text>
        <Text style={styles.timer}>{formatElapsed(seconds)}</Text>
      </View>
      <Button
        label={t("finish.insert")}
        disabled={starting}
        onPress={() => onFinish("insert")}
        style={styles.primary}
      >
        <Icon name="Check" size={18} color={theme.colors.accentForeground} />
        <Text style={styles.primaryText}>{t("finish.insert")}</Text>
      </Button>
      {sendable ? (
        <Button
          label={t("finish.send")}
          disabled={starting}
          onPress={() => onFinish("send")}
          style={styles.primary}
        >
          <Icon name="ArrowUp" size={18} color={theme.colors.accentForeground} />
          <Text style={styles.primaryText}>{t("finish.send")}</Text>
        </Button>
      ) : null}
      <Button
        label={t("finish.discard")}
        disabled={starting}
        onPress={onDiscard}
        style={styles.quiet}
      >
        <Text style={styles.quietText}>{t("finish.discard")}</Text>
      </Button>
    </View>
  );
}

function CardBusy({ theme, t, intent }: { theme: Theme; t: Translate; intent: FinishIntent }) {
  const styles = useMemo(() => cardStyles(theme), [theme]);
  const label = intent === "send" ? t("record.transcribingSend") : t("record.transcribingInto");
  return (
    <View style={styles.card} accessibilityLiveRegion="polite">
      <View style={styles.header}>
        <ActivityIndicator size="small" color={theme.colors.foregroundMuted} />
        <Text style={styles.title}>{label}</Text>
      </View>
    </View>
  );
}

/** The microphone control in every composer: agent, draft, and New workspace. */
export function createDictateItem(controller: VoiceController) {
  return function DictateItem({ theme, layout }: PluginComposerItemProps) {
    const t = useTranslate();
    const box = useComposerBox();
    const state = useVoiceState(controller);
    const press = usePress();
    useNotices(controller, state.notice?.id ?? null);
    const surface = useSurface(controller, state, box);

    useEffect(() => {
      if (controller.getState().readiness.kind === "unknown") controller.checkReadiness(false);
    }, []);

    // A wide layout keeps this item mounted to measure it, whether it sits
    // in the toolbar or its overflow sheet; a phone mounts it only in the
    // open sheet. Paseo says nothing more, so `compact` stands in for
    // "the toolbar shows this", and the pills hide while it does.
    useEffect(() => (layout.compact ? undefined : controller.claimToolbar()), [layout.compact]);

    // Resolved at press time: which agent this composer belongs to can only
    // be inferred, and only while the user is looking at it. Starting does
    // not focus the input, which would close a phone's controls sheet.
    const onStart = useCallback(
      () => controller.start({ agentId: controller.agentOf(box.handle), box }),
      [box],
    );
    const onFinish = useCallback(
      (intent: FinishIntent) => press(() => controller.finish(intent)),
      [press],
    );
    const onDiscard = useCallback(() => controller.discard(), []);

    if (surface.job) {
      const Busy = layout.compact ? CardBusy : CapsuleBusy;
      return <Busy theme={theme} t={t} intent={surface.job.intent} />;
    }
    if (surface.recording) {
      const Recording = layout.compact ? Card : Capsule;
      return (
        <Recording
          theme={theme}
          t={t}
          seconds={state.seconds}
          starting={state.phase !== "recording"}
          sendable={surface.sendable}
          onFinish={onFinish}
          onDiscard={onDiscard}
        />
      );
    }
    const elsewhere = state.phase !== "idle";
    const blocked = !elsewhere && state.readiness.kind === "blocked";
    const title = elsewhere
      ? t("record.elsewhere")
      : blocked
        ? t("record.blocked")
        : t("record.startHint");
    return (
      <Action
        title={title}
        icon={blocked ? "TriangleAlert" : "Mic"}
        disabled={elsewhere}
        onPress={onStart}
      />
    );
  };
}

/**
 * Recovers text that could not be put in its composer. Renders nothing,
 * and so takes no room, unless such text is waiting.
 */
export function createPendingItem(controller: VoiceController) {
  return function PendingItem(_props: PluginComposerItemProps) {
    const t = useTranslate();
    const composer = useComposer();
    const state = useVoiceState(controller);
    const onPress = useCallback(() => controller.insertPending(composer), [composer]);
    if (state.pending === null || state.phase !== "idle") return null;
    return <Action title={t("pending.insert")} icon="TextCursorInput" onPress={onPress} />;
  };
}

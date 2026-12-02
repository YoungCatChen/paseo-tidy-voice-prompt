import type {
  PluginButton,
  PluginButtonBehavior,
  PluginButtonMenuEntry,
  PluginButtonRegistration,
  PluginClientContext,
} from "@getpaseo/plugin/client";
import { type Locale, type MessageKey, translate } from "../shared/i18n";
import { PillLevelIcon } from "./level-meter";
import { formatElapsed, type VoiceController, type VoiceState } from "./voice-controller";

/** Which behavior a pill shows; the behavior object changes only with it. */
type Mode = "idle" | "recording" | "pending";

interface AgentPill {
  registration: PluginButtonRegistration;
  mode: Mode;
  /** Locale the behavior's menu titles were built in. */
  behaviorLocale: Locale;
  /** Inputs of the last published label, title and icon. */
  key: string;
}

/**
 * Maintains one voice prompt pill per running agent, drawn from the shared
 * voice controller. On a phone the composer item lives in a sheet, so the
 * pill is the one control and status that is always on screen; on wide
 * layouts the toolbar control replaces it and the pill hides.
 */
export function createVoicePromptPills(
  client: PluginClientContext,
  controller: VoiceController,
  locale: () => Locale,
) {
  const pills = new Map<string, AgentPill>();

  const t = (key: MessageKey, params?: Record<string, string | number>) =>
    translate(locale(), key, params);

  const start = (agentId: string) => controller.start({ agentId, box: null });

  const recordingMenu = (): PluginButtonMenuEntry[] => [
    {
      kind: "item",
      id: "finish-insert",
      title: t("finish.insert"),
      icon: "Check",
      behavior: { kind: "action", onPress: () => controller.finish("insert") },
    },
    {
      kind: "item",
      id: "finish-send",
      title: t("finish.send"),
      icon: "ArrowUp",
      behavior: { kind: "action", onPress: () => controller.finish("send") },
    },
    { kind: "separator", id: "discard-divider" },
    {
      kind: "item",
      id: "discard",
      title: t("finish.discard"),
      icon: "X",
      behavior: { kind: "action", onPress: () => controller.discard() },
    },
  ];

  const pendingMenu = (agentId: string): PluginButtonMenuEntry[] => [
    {
      kind: "item",
      id: "insert-pending",
      title: t("pending.insert"),
      icon: "TextCursorInput",
      behavior: { kind: "action", onPress: () => controller.insertPendingInto(agentId) },
    },
    {
      kind: "item",
      id: "record",
      title: t("record.start"),
      icon: "Mic",
      behavior: { kind: "action", onPress: () => start(agentId) },
    },
    { kind: "separator", id: "discard-divider" },
    {
      kind: "item",
      id: "discard-pending",
      title: t("pending.discard"),
      icon: "Trash2",
      behavior: { kind: "action", onPress: () => controller.discardPending() },
    },
  ];

  const modeOf = (agentId: string, state: VoiceState): Mode => {
    if (state.recording?.agentId === agentId) return "recording";
    if (state.phase === "idle" && state.pending !== null) return "pending";
    return "idle";
  };

  const behaviorFor = (agentId: string, mode: Mode, state: VoiceState): PluginButtonBehavior => {
    if (mode === "recording") return { kind: "menu", items: recordingMenu() };
    if (mode === "pending") return { kind: "menu", items: pendingMenu(agentId) };
    return {
      kind: "action",
      onPress: () => {
        // Starting again acknowledges an error the pill was showing.
        const notice = controller.getState().notice;
        if (notice?.kind === "error") controller.takeNotice(notice.id);
        return start(agentId);
      },
    };
  };

  /** Label, title and icon: safe to update while a menu is open. */
  const face = (agentId: string, mode: Mode, state: VoiceState) => {
    const mine = mode === "recording";
    const job = state.jobs.find((entry) => entry.target.agentId === agentId);
    const blocked = state.phase === "idle" && state.readiness.kind === "blocked";
    // An error no surface has shown yet, e.g. while a phone's controls sheet
    // is closed. The pill keeps it visible until something shows it.
    const failure =
      mode === "idle" && state.phase === "idle" && state.notice?.kind === "error"
        ? state.notice
        : null;
    const busyElsewhere = mode === "idle" && state.phase !== "idle";
    const label = mine
      ? formatElapsed(state.seconds)
      : job
        ? job.intent === "send"
          ? t("record.toSend")
          : t("record.toInput")
        : mode === "pending"
          ? t("pending.label")
          : failure
            ? t("record.failedLabel")
            : t("record.label");
    const title = mine
      ? t("record.recordingElapsed", { elapsed: formatElapsed(state.seconds) })
      : job
        ? job.intent === "send"
          ? t("record.transcribingSend")
          : t("record.transcribingInto")
        : blocked
          ? t("record.blocked")
          : mode === "pending"
            ? t("pending.title")
            : failure
              ? failure.message
              : busyElsewhere
                ? t("record.elsewhere")
                : t("record.startHint");
    const icon: PluginButton["icon"] = job
      ? "LoaderCircle"
      : (blocked || failure) && !mine
        ? "TriangleAlert"
        : mode === "pending"
          ? "TextCursorInput"
          : PillLevelIcon;
    // Starting or stopping, or another composer recording, holds the pill.
    const disabled = !mine && (job !== undefined || busyElsewhere);
    // A wide composer shows the toolbar control, which does everything the
    // pill does; one button reads better than two.
    const visible = !state.toolbarShown;
    return {
      key: [label, title, typeof icon === "string" ? icon : "meter", disabled, visible].join("|"),
      patch: { label, title, icon, disabled, visible },
    };
  };

  const render = (force = false) => {
    const state = controller.getState();
    const current = locale();
    for (const [agentId, pill] of pills) {
      const mode = modeOf(agentId, state);
      const { key, patch } = face(agentId, mode, state);
      // Replacing the behavior closes an open menu, so only do it when the
      // pill changes mode; timer ticks only touch the label.
      if (force || mode !== pill.mode || current !== pill.behaviorLocale) {
        pill.mode = mode;
        pill.behaviorLocale = current;
        pill.key = key;
        pill.registration.update({ ...patch, behavior: behaviorFor(agentId, mode, state) });
      } else if (key !== pill.key) {
        pill.key = key;
        pill.registration.update(patch);
      }
    }
  };

  const unsubscribe = controller.subscribe(() => render());

  const remove = (agentId: string): void => {
    pills.get(agentId)?.registration.remove();
    pills.delete(agentId);
  };

  return {
    register(agent: { id: string; workspaceId?: string | null }): void {
      if (!agent.workspaceId || pills.has(agent.id)) return;
      const state = controller.getState();
      const mode = modeOf(agent.id, state);
      const { key, patch } = face(agent.id, mode, state);
      const registration = client.addComposerPill({
        id: "dictate",
        workspaceId: agent.workspaceId,
        agentId: agent.id,
        button: { ...patch, behavior: behaviorFor(agent.id, mode, state) },
      });
      pills.set(agent.id, { registration, mode, behaviorLocale: locale(), key });
      if (state.readiness.kind === "unknown") controller.checkReadiness(false);
    },
    remove,
    clear(): void {
      for (const agentId of [...pills.keys()]) remove(agentId);
    },
    /** Agents that currently have a pill: the running agents. */
    agentIds(): Iterable<string> {
      return pills.keys();
    },
    /** Re-renders every pill, e.g. after the UI language changes. */
    relabel(): void {
      render(true);
    },
    dispose(): void {
      unsubscribe();
      for (const agentId of [...pills.keys()]) remove(agentId);
    },
  };
}

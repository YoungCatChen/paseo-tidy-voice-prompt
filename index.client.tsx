import type { PluginClientContext } from "@getpaseo/plugin/client";
import { settingsRpc } from "@getpaseo/plugin";
import { type Locale, translate } from "./shared/i18n";
import { voicePromptSettings } from "./shared/settings";
import { jobRowSchema, kTimelineKind, kTimelineVersion } from "./shared/timeline";
import { createDictateItem, createPendingItem } from "./client/composer-item";
import { currentPaseoLocale, onPaseoLocaleChange, refreshPaseoLocale } from "./client/locale";
import { createVoicePromptPills } from "./client/pills";
import { onSettingsSaved } from "./client/readiness-bus";
import { PreferencesScreen } from "./client/settings-screen";
import { VoicePromptRow } from "./client/timeline-row";
import { createVoiceController } from "./client/voice-controller";

export default function contribute(client: PluginClientContext) {
  // Strings built outside React (pill labels, notices) resolve the plugin's
  // language override, else Paseo's language, and refresh when either changes.
  let override: Locale | null = null;
  const locale = (): Locale => override ?? currentPaseoLocale();
  // The pills track the running agents, which the controller needs to match
  // a composer item to its agent.
  let agentIds: () => Iterable<string> = () => [];
  const controller = createVoiceController(client, locale, () => agentIds());
  const pills = createVoicePromptPills(client, controller, locale);
  agentIds = () => pills.agentIds();
  const lifetime = new AbortController();
  let stopped = false;
  let removeSettings: (() => void) | null = null;

  const registerSettingsScreen = () => {
    removeSettings?.();
    removeSettings = client.addSettingsScreen({
      id: "preferences",
      title: translate(locale(), "settings.title"),
      icon: "Mic",
      Component: PreferencesScreen,
    });
  };
  const relabel = () => {
    if (stopped) return;
    pills.relabel();
    registerSettingsScreen();
  };

  registerSettingsScreen();
  const removeLocaleListener = onPaseoLocaleChange(relabel);
  const removeSavedListener = onSettingsSaved(() => controller.checkReadiness(true));
  void refreshPaseoLocale();
  // The settings document is shared with the daemon; read the override once.
  // Changes made in the settings screen apply to pills on the next reload.
  void client
    .rpc(settingsRpc(voicePromptSettings.id).read, {})
    .then((state) => {
      if (state.status !== "ready") return;
      const choice = (state.values as { uiLanguage?: unknown }).uiLanguage;
      override = choice === "en" || choice === "zh-CN" ? choice : null;
      if (override) relabel();
    })
    .catch(() => {});

  const removeRenderer = client.addTimelineRenderer({
    kind: kTimelineKind,
    version: kTimelineVersion,
    schema: jobRowSchema,
    Component: VoicePromptRow,
  });
  // The pending item comes first so recovering text sits before the mic.
  const removePendingItem = client.addComposerItem({
    id: "insert-pending",
    Component: createPendingItem(controller),
  });
  const removeDictateItem = client.addComposerItem({
    id: "dictate",
    Component: createDictateItem(controller),
  });

  void client.paseo.agents
    .list({ subscribe: {}, signal: lifetime.signal })
    .then(({ subscription }) => {
      subscription.subscribe({
        snapshot: ({ entries }) => {
          pills.clear();
          for (const { agent } of entries) pills.register(agent);
        },
        update: (message) => {
          if (message.type !== "agent_update") return;
          const update = message.payload;
          if (update.kind === "remove") pills.remove(update.agentId);
          else pills.register(update.agent);
        },
      });
      return undefined;
    })
    .catch((error: unknown) => {
      if (!stopped) console.error("[tidy-voice-prompt] agent observation failed", error);
    });

  return () => {
    stopped = true;
    lifetime.abort();
    removeLocaleListener();
    removeSavedListener();
    pills.dispose();
    controller.dispose();
    removePendingItem();
    removeDictateItem();
    removeRenderer();
    removeSettings?.();
  };
}

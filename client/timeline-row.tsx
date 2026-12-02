import type { PluginTimelineItemProps } from "@getpaseo/plugin/client";
import { copyText, Icon, useToast } from "@getpaseo/plugin/client/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { MessageKey } from "../shared/i18n";
import type { JobRow } from "../shared/timeline";
import { useTranslate } from "./locale";

// Since 0.2 the daemon appends rows only for discarded recordings and
// failures; the other states come from rows earlier versions saved.
const kTitleKeys: Record<JobRow["state"], MessageKey> = {
  transcribing: "row.transcribing",
  composed: "row.composed",
  review: "row.reviewExpired",
  sent: "row.sent",
  discarded: "row.discarded",
  empty: "row.empty",
  failed: "row.failed",
};

const kCopiedMillis = 1500;

type Theme = PluginTimelineItemProps<JobRow>["theme"];

/** An icon-only copy button, like a code block's: muted until hovered. */
function CopyButton({
  text,
  theme,
  compact,
}: {
  text: string;
  theme: Theme;
  compact: boolean;
}) {
  const t = useTranslate();
  const toast = useToast();
  const [hovered, setHovered] = useState(false);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const copy = useCallback(async () => {
    try {
      await copyText(text);
    } catch {
      toast.error(t("row.copyFailed"));
      return;
    }
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), kCopiedMillis);
  }, [t, text, toast]);
  const size = compact ? 40 : 28;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={copied ? t("row.copied") : t("row.copy")}
      onPress={() => void copy()}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: 6,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: hovered || pressed ? theme.colors.surface2 : "transparent",
      })}
    >
      {({ pressed }) => (
        <Icon
          name={copied ? "Check" : "Copy"}
          size={14}
          color={
            copied
              ? theme.colors.statusSuccess
              : hovered || pressed
                ? theme.colors.foreground
                : theme.colors.foregroundMuted
          }
        />
      )}
    </Pressable>
  );
}

export function VoicePromptRow({ item, theme, layout }: PluginTimelineItemProps<JobRow>) {
  const t = useTranslate();
  const row = item.data;
  // Rows from earlier versions in other states stay open, as they were.
  const collapsible = row.state === "discarded";
  const [expanded, setExpanded] = useState(!collapsible);
  const [showRaw, setShowRaw] = useState(false);

  const styles = useMemo(
    () => ({
      // One card in both states; collapsing only hides the body.
      row: {
        gap: 6,
        paddingVertical: 4,
        paddingHorizontal: 8,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: theme.colors.border,
        backgroundColor: theme.colors.surface1,
      },
      header: {
        minHeight: layout.compact ? 40 : 28,
        flexDirection: "row" as const,
        alignItems: "center" as const,
        gap: 6,
      },
      toggle: {
        flex: 1,
        minWidth: 0,
        flexDirection: "row" as const,
        alignItems: "center" as const,
        gap: 6,
      },
      title: { color: theme.colors.foregroundMuted, fontSize: 12, flexShrink: 0 },
      preview: {
        flex: 1,
        minWidth: 0,
        color: theme.colors.foregroundMuted,
        fontSize: 12,
        opacity: 0.8,
      },
      body: { gap: 6, paddingLeft: 20, paddingBottom: 6 },
      text: { color: theme.colors.foreground },
      error: { color: theme.colors.statusDanger, fontSize: 12 },
      rawToggle: { alignSelf: "flex-start" as const, paddingVertical: 2 },
      muted: { color: theme.colors.foregroundMuted, fontSize: 12 },
    }),
    [theme, layout.compact],
  );

  const seconds = Math.max(1, Math.round(row.durationMillis / 1000));
  const title = t(kTitleKeys[row.state], { seconds });
  // A sent prompt is already shown as the user's message.
  const showText = Boolean(row.text) && row.state !== "sent";
  const glyph = theme.colors.foregroundMuted;
  return (
    <View style={styles.row}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          accessibilityLabel={title}
          disabled={!collapsible}
          onPress={() => setExpanded((value) => !value)}
          style={styles.toggle}
        >
          {collapsible ? (
            <Icon name={expanded ? "ChevronDown" : "ChevronRight"} size={14} color={glyph} />
          ) : null}
          <Icon name="Mic" size={14} color={glyph} />
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          {!expanded && showText ? (
            <Text style={styles.preview} numberOfLines={1} ellipsizeMode="tail">
              {row.text}
            </Text>
          ) : null}
        </Pressable>
        {showText ? <CopyButton text={row.text} theme={theme} compact={layout.compact} /> : null}
      </View>
      {expanded ? (
        <View style={styles.body}>
          {/* Outside any Pressable so it can be drag- or long-press-selected. */}
          {showText ? (
            <Text selectable style={styles.text}>
              {row.text}
            </Text>
          ) : null}
          {row.error ? (
            <Text selectable style={styles.error}>
              {row.error}
            </Text>
          ) : null}
          {row.raw ? (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: showRaw }}
                onPress={() => setShowRaw((value) => !value)}
                style={styles.rawToggle}
              >
                <Text style={styles.muted}>
                  {showRaw ? "▾" : "▸"} {t("row.raw")}
                </Text>
              </Pressable>
              {showRaw ? (
                <Text selectable style={styles.muted}>
                  {row.raw}
                </Text>
              ) : null}
            </>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

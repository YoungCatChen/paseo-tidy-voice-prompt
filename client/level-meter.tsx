import type { PluginButtonIconProps } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/react-native";
import { useMemo } from "react";
import { View } from "react-native";
import { useLevels } from "./level-store";

const kBarCount = 4;

/**
 * Live input level bars of the running recording, in a fixed `width` by
 * `height` box so layouts around it do not shift. Bars turn to
 * `silentColor` after sustained silence.
 */
export function LevelBars({
  width,
  height,
  color,
  silentColor,
}: {
  width: number;
  height: number;
  color: string;
  silentColor: string;
}) {
  const snapshot = useLevels();
  const barColor = snapshot.silent ? silentColor : color;
  const styles = useMemo(
    () => ({
      row: {
        width,
        height,
        flexDirection: "row" as const,
        alignItems: "center" as const,
        justifyContent: "space-between" as const,
      },
      bar: {
        width: Math.max(2, Math.round(width / (kBarCount * 2 - 1))),
        borderRadius: 2,
        backgroundColor: barColor,
      },
    }),
    [width, height, barColor],
  );
  const levels = snapshot.levels.slice(-kBarCount);
  return (
    <View style={styles.row}>
      {levels.map((level, index) => (
        // A floor keeps bars visible during pauses, so the meter reads as live.
        <View
          key={index}
          style={[styles.bar, { height: Math.max(3, height * (0.25 + 0.75 * level)) }]}
        />
      ))}
    </View>
  );
}

/**
 * Pill icon: a microphone, and live level bars on the pill of the agent the
 * running recording is for.
 */
export function PillLevelIcon(props: PluginButtonIconProps) {
  const { size, color, theme } = props;
  const snapshot = useLevels();
  const mine = props.context === "agent" && snapshot.active && snapshot.agentId === props.agentId;
  if (!mine) return <Icon name="Mic" size={size} color={color} />;
  return (
    <LevelBars
      width={size}
      height={size}
      color={theme.colors.statusDanger}
      silentColor={theme.colors.statusWarning}
    />
  );
}

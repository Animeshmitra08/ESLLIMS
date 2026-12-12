import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Card, Icon, Text } from "react-native-paper";

import type { IconName } from "@/constants/icons";
import { theme } from "@/constants/theme";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Good morning" etc., with a matching icon. */
const partOfDay = (hour: number): { text: string; icon: IconName } => {
  if (hour < 5) return { text: "Good night", icon: "weather-night" };
  if (hour < 12) return { text: "Good morning", icon: "weather-sunny" };
  if (hour < 17) return { text: "Good afternoon", icon: "white-balance-sunny" };
  if (hour < 21) return { text: "Good evening", icon: "weather-sunset" };
  return { text: "Good night", icon: "weather-night" };
};

/** "10:42" and "AM". */
const formatTime = (date: Date) => {
  const hours = date.getHours() % 12 || 12;
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return { time: `${hours}:${minutes}`, period: date.getHours() < 12 ? "AM" : "PM" };
};

/** "Friday, 11 Dec 2026". */
const formatDate = (date: Date) =>
  `${DAYS[date.getDay()]}, ${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;

/** The current time, updated at the start of every minute. */
function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const date = new Date();
      setNow(date);
      // Next update right when the minute changes.
      timer = setTimeout(tick, 60_000 - (date.getSeconds() * 1000 + date.getMilliseconds()));
    };
    timer = setTimeout(tick, 60_000 - (Date.now() % 60_000));
    return () => clearTimeout(timer);
  }, []);
  return now;
}

type Props = {
  userName: string;
  role?: string;
};

/** Home's greeting: good morning/afternoon, the user's name, and a live date and time. */
export default function GreetingCard({ userName, role }: Props) {
  const now = useNow();
  const greeting = partOfDay(now.getHours());
  const { time, period } = formatTime(now);
  const date = formatDate(now);

  return (
    <Card
      mode="contained"
      style={styles.card}
      accessible
      accessibilityLabel={`${greeting.text}. Welcome back, ${userName}. ${date}, ${time} ${period}`}
    >
      <Card.Content style={styles.content}>
        <View style={styles.topRow}>
          <View style={styles.pill}>
            <Icon source={greeting.icon} size={16} color={theme.colors.onPrimaryContainer} />
            <Text variant="labelLarge" style={styles.onCard}>
              {greeting.text}
            </Text>
          </View>
          <View style={styles.clock}>
            <Text variant="headlineSmall" style={[styles.onCard, styles.time]}>
              {time}
            </Text>
            <Text variant="labelMedium" style={[styles.onCard, styles.period]}>
              {period}
            </Text>
          </View>
        </View>

        <View>
          <Text variant="bodyLarge" style={[styles.onCard, styles.soft]}>
            Welcome back,
          </Text>
          <Text variant="headlineMedium" numberOfLines={1} style={[styles.onCard, styles.name]}>
            {userName}
          </Text>
          {role ? (
            <Text variant="bodySmall" numberOfLines={1} style={[styles.onCard, styles.soft]}>
              {role}
            </Text>
          ) : null}
        </View>

        <View style={styles.divider} />

        <View style={styles.dateRow}>
          <Icon source="calendar-month-outline" size={18} color={theme.colors.onPrimaryContainer} />
          <Text variant="bodyMedium" style={styles.onCard}>
            {date}
          </Text>
        </View>
      </Card.Content>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: theme.colors.primaryContainer,
    borderRadius: 20,
  },
  content: {
    gap: 12,
    paddingVertical: 16,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  // White pill so the greeting stands out on the blue.
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.6)",
  },
  clock: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 4,
  },
  time: {
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  period: {
    opacity: 0.8,
  },
  onCard: {
    color: theme.colors.onPrimaryContainer,
  },
  soft: {
    opacity: 0.8,
  },
  name: {
    fontWeight: "700",
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: theme.colors.onPrimaryContainer,
    opacity: 0.25,
  },
  dateRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
});

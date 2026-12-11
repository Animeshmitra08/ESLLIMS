import { useCallback, useEffect, useMemo, useState } from "react";
import { KeyboardAvoidingView, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import {
  ActivityIndicator,
  Button,
  Checkbox,
  Divider,
  HelperText,
  List,
  Searchbar,
  Text,
  TextInput,
} from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";

import { layout, theme } from "@/constants/theme";
import {
  getFirebaseToken,
  postNotification,
  type FirebaseTokenTypes,
} from "@/services/ApiServices";
import { NOTIFICATION_CHANNEL_ID } from "@/services/notificationHandlers";

/** Every device registered under one role, shown as a single row. */
type RoleGroup = {
  role: string;
  tokens: string[];
};

type Status = { type: "success" | "error"; message: string } | null;

const TITLE_MAX = 100;
const BODY_MAX = 500;

// Devices registered before roles were saved are grouped under this name.
const NO_ROLE = "No role";

/**
 * `userlog` is a JSON string ({"USER_NAME":"…","ROLE_NAME":"…"}) for devices
 * registered by this app, or a plain user ID (no role) for older registrations.
 */
const parseRole = (userlog: string): string | null => {
  try {
    const parsed = JSON.parse(userlog);
    if (typeof parsed?.ROLE_NAME === "string" && parsed.ROLE_NAME.trim()) {
      return parsed.ROLE_NAME.trim();
    }
  } catch {
    // Not JSON: a plain user ID.
  }
  return null;
};

/**
 * Groups FCM tokens by role, sorted by name with "No role" last. Each token
 * counts once; the backend can hold the same token more than once.
 */
const toRoleGroups = (records: FirebaseTokenTypes[]): RoleGroup[] => {
  const seen = new Set<string>();
  const byRole = new Map<string, string[]>();
  for (const record of records) {
    const token = record.firebaseToken;
    if (!token || seen.has(token)) continue;
    seen.add(token);
    const role = parseRole(record.userlog) ?? NO_ROLE;
    const tokens = byRole.get(role);
    if (tokens) tokens.push(token);
    else byRole.set(role, [token]);
  }
  return [...byRole]
    .map(([role, tokens]) => ({ role, tokens }))
    .sort((a, b) =>
      a.role === NO_ROLE ? 1 : b.role === NO_ROLE ? -1 : a.role.localeCompare(b.role)
    );
};

const recipientCount = (count: number) => `${count} ${count === 1 ? "recipient" : "recipients"}`;

const toMessage = (error: unknown, fallback: string) => {
  if (typeof error === "string" && error.trim()) return error;
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) return message;
  }
  return fallback;
};

export default function SendNotificationScreen() {
  const [groups, setGroups] = useState<RoleGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Selected role names.
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");

  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<Status>(null);

  const loadRecipients = useCallback(async () => {
    try {
      const records = await getFirebaseToken();
      const next = toRoleGroups(Array.isArray(records) ? records : []);
      setGroups(next);
      // Keep only selected roles that still have devices.
      setSelected((prev) => new Set(next.filter((g) => prev.has(g.role)).map((g) => g.role)));
      setLoadError(null);
    } catch (error) {
      setLoadError(toMessage(error, "Couldn't load devices. Check your connection and try again."));
    }
  }, []);

  useEffect(() => {
    loadRecipients().finally(() => setLoading(false));
  }, [loadRecipients]);

  const refresh = async () => {
    setRefreshing(true);
    await loadRecipients();
    setRefreshing(false);
  };

  const totalRecipients = groups.reduce((sum, g) => sum + g.tokens.length, 0);

  const selectedTokens = useMemo(
    () => groups.filter((g) => selected.has(g.role)).flatMap((g) => g.tokens),
    [groups, selected]
  );

  const visibleGroups = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return groups;
    return groups.filter((g) => g.role.toLowerCase().includes(query));
  }, [groups, search]);

  const allVisibleSelected =
    visibleGroups.length > 0 && visibleGroups.every((g) => selected.has(g.role));

  const toggleRole = (role: string) => {
    setStatus(null);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(role)) next.delete(role);
      else next.add(role);
      return next;
    });
  };

  const toggleAllVisible = () => {
    setStatus(null);
    setSelected((prev) => {
      const next = new Set(prev);
      visibleGroups.forEach((g) => (allVisibleSelected ? next.delete(g.role) : next.add(g.role)));
      return next;
    });
  };

  const canSend = !sending && selectedTokens.length > 0 && !!title.trim() && !!body.trim();

  const send = async () => {
    if (!title.trim() || !body.trim()) {
      setStatus({ type: "error", message: "Enter a title and a message." });
      return;
    }
    if (selectedTokens.length === 0) {
      setStatus({ type: "error", message: "Select at least one role." });
      return;
    }

    setSending(true);
    setStatus(null);
    try {
      await postNotification({
        token: selectedTokens,
        title: title.trim(),
        body: body.trim(),
        channelId: NOTIFICATION_CHANNEL_ID,
      });
      setStatus({
        type: "success",
        message: `Notification sent to ${recipientCount(selectedTokens.length)}.`,
      });
      setTitle("");
      setBody("");
      setSelected(new Set());
    } catch (error) {
      setStatus({ type: "error", message: toMessage(error, "Couldn't send the notification.") });
    } finally {
      setSending(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={["bottom", "left", "right"]}>
      <KeyboardAvoidingView style={styles.root} behavior="padding">
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={refresh}
              tintColor={theme.colors.primary}
              colors={[theme.colors.primary]}
            />
          }
        >
          {/* ── Message ── */}
          <Text variant="titleMedium" style={styles.sectionTitle}>
            Message
          </Text>
          <TextInput
            mode="outlined"
            label="Title"
            placeholder="e.g. Sample ready for analysis"
            value={title}
            onChangeText={(text) => {
              setTitle(text);
              setStatus(null);
            }}
            maxLength={TITLE_MAX}
            returnKeyType="next"
          />
          <TextInput
            mode="outlined"
            label="Message"
            placeholder="Write the notification text"
            value={body}
            onChangeText={(text) => {
              setBody(text);
              setStatus(null);
            }}
            maxLength={BODY_MAX}
            multiline
            style={styles.textArea}
          />
          <HelperText type="info" style={styles.counter}>
            {body.length}/{BODY_MAX}
          </HelperText>

          {/* ── Recipients ── */}
          <View style={styles.sectionHeader}>
            <Text variant="titleMedium">
              Recipients
              {totalRecipients ? (
                <Text variant="bodyMedium" style={styles.muted}>
                  {`  ${selectedTokens.length}/${totalRecipients}`}
                </Text>
              ) : null}
            </Text>
            {visibleGroups.length > 0 && (
              <Button compact onPress={toggleAllVisible}>
                {allVisibleSelected ? "Deselect all" : "Select all"}
              </Button>
            )}
          </View>

          {groups.length > 0 && (
            <Searchbar
              value={search}
              onChangeText={setSearch}
              placeholder="Search by role"
              autoCapitalize="none"
              autoCorrect={false}
              elevation={0}
              style={styles.search}
            />
          )}

          {loading ? (
            <ActivityIndicator style={styles.loader} />
          ) : loadError ? (
            <View style={styles.inlineMessage}>
              <HelperText type="error" padding="none">
                {loadError}
              </HelperText>
              <Button compact mode="outlined" onPress={refresh}>
                Retry
              </Button>
            </View>
          ) : visibleGroups.length === 0 ? (
            <Text variant="bodyMedium" style={[styles.muted, styles.emptyText]}>
              {groups.length ? "No roles match your search." : "No registered devices yet."}
            </Text>
          ) : (
            visibleGroups.map((g, index) => {
              const checked = selected.has(g.role);
              return (
                <View key={g.role}>
                  {index > 0 && <Divider />}
                  <List.Item
                    title={g.role}
                    onPress={() => toggleRole(g.role)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked }}
                    style={styles.recipient}
                    left={() => (
                      <Checkbox.Android
                        status={checked ? "checked" : "unchecked"}
                        onPress={() => toggleRole(g.role)}
                      />
                    )}
                    right={() => (
                      <Text variant="labelMedium" style={[styles.muted, styles.count]}>
                        {recipientCount(g.tokens.length)}
                      </Text>
                    )}
                  />
                </View>
              );
            })
          )}
        </ScrollView>

        {/* ── Send ── */}
        <View style={styles.footer}>
          {status && (
            <HelperText
              type={status.type === "error" ? "error" : "info"}
              padding="none"
              style={status.type === "success" && styles.success}
            >
              {status.message}
            </HelperText>
          )}
          <Button
            mode="contained"
            icon="send"
            onPress={send}
            loading={sending}
            disabled={!canSend}
            contentStyle={styles.buttonContent}
          >
            Send{selectedTokens.length ? ` to ${selectedTokens.length}` : ""}
          </Button>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  scroll: {
    padding: layout.gutter,
    width: "100%",
    maxWidth: layout.maxWidth,
    alignSelf: "center",
  },
  sectionTitle: {
    marginBottom: 4,
  },
  textArea: {
    marginTop: 12,
    minHeight: 120,
  },
  counter: {
    textAlign: "right",
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 16,
    marginBottom: 8,
  },
  muted: {
    color: theme.colors.onSurfaceVariant,
  },
  search: {
    // White so it stands out on the grey screen background.
    backgroundColor: theme.colors.surface,
    marginBottom: 4,
  },
  loader: {
    paddingVertical: 24,
  },
  inlineMessage: {
    alignItems: "flex-start",
    gap: 8,
    paddingVertical: 8,
  },
  emptyText: {
    paddingVertical: 16,
    textAlign: "center",
  },
  recipient: {
    paddingLeft: 0,
    paddingRight: 0,
  },
  count: {
    alignSelf: "center",
  },
  footer: {
    gap: 4,
    padding: layout.gutter,
    paddingBottom: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.outlineVariant,
    backgroundColor: theme.colors.surface,
  },
  success: {
    color: theme.colors.tertiary,
  },
  buttonContent: {
    height: 48,
  },
});

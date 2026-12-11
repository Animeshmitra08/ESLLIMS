import { useEffect, useRef, useState } from "react";
import {
  Image,
  Keyboard,
  KeyboardAvoidingView,
  type LayoutChangeEvent,
  type TextInput as RNTextInput,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Button, HelperText, Text, TextInput } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";

import { theme } from "@/constants/theme";
import { useAuth } from "@/context/AuthContext";

// Space kept between the bottom of the form and the top of the keyboard.
const FORM_KEYBOARD_GAP = 16;

// esl_logo.png is 180×180 px with its own light background and padding around
// the mark, so it's shown as a rounded tile.
const LOGO_SIZE = 88;

export default function LoginScreen() {
  const [userId, setUserId] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const passwordRef = useRef<RNTextInput>(null);
  const scrollRef = useRef<ScrollView>(null);
  const viewportHeight = useRef(0);
  const formBottom = useRef(0);
  const { signIn } = useAuth();

  // While the keyboard is open, scroll only as far as needed for the bottom of
  // the form (the Log in button) to sit just above the keyboard. Called from
  // the keyboard event and from layout changes, because the
  // KeyboardAvoidingView shrinks the ScrollView after the keyboard event fires.
  const scrollFormIntoView = () => {
    if (!Keyboard.isVisible()) return;
    const offset = formBottom.current + FORM_KEYBOARD_GAP - viewportHeight.current;
    if (offset > 0) scrollRef.current?.scrollTo({ y: offset, animated: true });
  };

  const handleViewportLayout = (e: LayoutChangeEvent) => {
    viewportHeight.current = e.nativeEvent.layout.height;
    scrollFormIntoView();
  };

  const handleFormLayout = (e: LayoutChangeEvent) => {
    const { y, height } = e.nativeEvent.layout;
    formBottom.current = y + height;
    scrollFormIntoView();
  };

  useEffect(() => {
    const sub = Keyboard.addListener("keyboardDidShow", scrollFormIntoView);
    return () => sub.remove();
  }, []);

  const handleLogin = async () => {
    if (loading) return;
    if (!userId.trim() || !password) {
      setError("Please enter your User ID and Password.");
      return;
    }
    setError(null);
    setLoading(true);
    // On success the route guard in _layout.tsx switches to the home screen.
    try {
      await signIn(userId, password);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Login failed. Please try again.");
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.root}>
      {/* "padding" on both platforms: the app is edge-to-edge on Android, so
          the window doesn't resize for the keyboard by itself. */}
      <KeyboardAvoidingView style={styles.root} behavior="padding">
        <ScrollView
          ref={scrollRef}
          onLayout={handleViewportLayout}
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          <View style={styles.header}>
            <Image
              source={require("@/assets/images/icon.png")}
              style={styles.logo}
              resizeMode="cover"
              accessibilityLabel="ESL logo"
            />
            <Text variant="headlineMedium" style={styles.title}>
              ESL LIMS
            </Text>
            <Text variant="bodyMedium" style={styles.muted}>
              Laboratory Information Management System
            </Text>
          </View>

          <View onLayout={handleFormLayout}>
            <TextInput
              mode="outlined"
              label="User ID"
              value={userId}
              onChangeText={setUserId}
              left={<TextInput.Icon icon="account-outline" />}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="username"
              textContentType="username"
              returnKeyType="next"
              onSubmitEditing={() => passwordRef.current?.focus()}
              submitBehavior="submit"
              style={styles.input}
            />

            <TextInput
              ref={passwordRef}
              mode="outlined"
              label="Password"
              value={password}
              onChangeText={setPassword}
              left={<TextInput.Icon icon="lock-outline" />}
              right={
                <TextInput.Icon
                  icon={showPassword ? "eye-off-outline" : "eye-outline"}
                  onPress={() => setShowPassword((v) => !v)}
                  accessibilityLabel={showPassword ? "Hide password" : "Show password"}
                />
              }
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="password"
              textContentType="password"
              returnKeyType="go"
              onSubmitEditing={handleLogin}
              error={!!error}
              style={styles.input}
            />

            <HelperText type="error" visible={!!error} style={styles.error}>
              {error}
            </HelperText>

            <Button
              mode="contained"
              onPress={handleLogin}
              loading={loading}
              disabled={loading}
              contentStyle={styles.buttonContent}
            >
              Log in
            </Button>
          </View>

          <Text variant="bodySmall" style={[styles.muted, styles.footer]}>
            © {new Date().getFullYear()} ESL LIMS
          </Text>
        </ScrollView>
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
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingVertical: 32,
    width: "100%",
    maxWidth: 420,
    alignSelf: "center",
  },
  header: {
    alignItems: "center",
    marginBottom: 40,
  },
  logo: {
    width: LOGO_SIZE,
    height: LOGO_SIZE,
    borderRadius: 20,
    marginBottom: 20,
  },
  title: {
    fontWeight: "600",
    letterSpacing: 1,
  },
  muted: {
    color: theme.colors.onSurfaceVariant,
    textAlign: "center",
    marginTop: 4,
  },
  input: {
    marginTop: 12,
  },
  error: {
    marginBottom: 8,
  },
  buttonContent: {
    height: 48,
  },
  footer: {
    marginTop: 40,
  },
});

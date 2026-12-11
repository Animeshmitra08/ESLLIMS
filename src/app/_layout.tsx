import { useEffect } from "react";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { PaperProvider } from "react-native-paper";

import { theme } from "@/constants/theme";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { SampleProvider } from "@/context/SampleContext";

// Keep the splash screen up until the saved session has been checked, so the
// login screen doesn't flash for users who are already logged in.
SplashScreen.preventAutoHideAsync();

function RootNavigator() {
  const { user, isRestoring } = useAuth();
  const isLoggedIn = user !== null;

  useEffect(() => {
    if (!isRestoring) SplashScreen.hide();
  }, [isRestoring]);

  if (isRestoring) return null;

  // Changing a guard redirects automatically: logging in leaves the login
  // screen for the drawer, and logging out returns to login.
  // Every screen draws its own Paper Appbar, so the stack header stays off.
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: theme.colors.background },
      }}
    >
      <Stack.Protected guard={!isLoggedIn}>
        <Stack.Screen name="index" />
      </Stack.Protected>
      <Stack.Protected guard={isLoggedIn}>
        <Stack.Screen name="(drawer)" />
        <Stack.Screen name="group/[title]" />
        <Stack.Screen name="sample/[sampleId]" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <PaperProvider theme={theme}>
      <StatusBar style="dark" />
      <AuthProvider>
        <SampleProvider>
          <RootNavigator />
        </SampleProvider>
      </AuthProvider>
    </PaperProvider>
  );
}

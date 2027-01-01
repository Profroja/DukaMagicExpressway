import * as Notifications from "expo-notifications";
import { router, Stack } from "expo-router";
import { useEffect } from "react";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { SplashOverlay } from "@/components/SplashOverlay";
import { Colors } from "@/constants/theme";
import { LanguageProvider } from "@/lib/i18n";
import { setupNotifications } from "@/lib/notifications";
import { StaffProvider, useStaff } from "@/lib/staff";
import { StoreProvider, useStore } from "@/lib/store";

// Keep the native splash up until the animated one is drawn.
SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ duration: 300, fade: true });

function AppShell() {
  const { ready } = useStore();
  const { session } = useStaff();

  // Permission + channel + background checks, and open an order when its alert is tapped.
  useEffect(() => {
    setupNotifications().catch(() => {});
    const open = (response: Notifications.NotificationResponse | null) => {
      const data = response?.notification.request.content.data;
      if (typeof data?.staffOrderId === "string")
        router.push({ pathname: "/staff/[id]", params: { id: data.staffOrderId } });
      else if (typeof data?.orderId === "string")
        router.push({ pathname: "/track/[id]", params: { id: data.orderId } });
    };
    open(Notifications.getLastNotificationResponse());
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, []);

  // Signed in as staff: the app opens on the staff screens.
  const signedIn = !!session;
  useEffect(() => {
    if (signedIn) router.replace("/staff");
  }, [signedIn]);
  return (
    <>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerShadowVisible: false,
          headerTintColor: Colors.navy,
          headerTitleStyle: { fontWeight: "800", color: Colors.navy },
          headerBackButtonDisplayMode: "minimal",
          contentStyle: { backgroundColor: Colors.background },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="listing/[id]" options={{ title: "" }} />
        <Stack.Screen name="restaurant/[id]" options={{ title: "" }} />
        <Stack.Screen name="category/[index]" options={{ headerShown: false }} />
        <Stack.Screen name="categories" options={{ title: "" }} />
        <Stack.Screen name="search" options={{ title: "" }} />
        <Stack.Screen name="staff/login" options={{ title: "" }} />
        <Stack.Screen name="staff/index" options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="staff/[id]" options={{ title: "" }} />
        <Stack.Screen name="staff/work" options={{ headerShown: false }} />
        <Stack.Screen name="staff/stores" options={{ title: "" }} />
        <Stack.Screen name="staff/products" options={{ title: "" }} />
        <Stack.Screen
          name="track/[id]"
          options={{ headerShown: false, presentation: "fullScreenModal", gestureEnabled: false }}
        />
      </Stack>
      <SplashOverlay ready={ready} />
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <LanguageProvider>
        <StoreProvider>
          <StaffProvider>
            <AppShell />
          </StaffProvider>
        </StoreProvider>
      </LanguageProvider>
    </SafeAreaProvider>
  );
}

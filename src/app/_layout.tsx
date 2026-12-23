import { useEffect, useState } from 'react';
import { Stack, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';
import * as SplashScreen from 'expo-splash-screen';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SessionProvider, useSession } from '../context/SessionContext';
import { BackButton, backToOnboardingStart } from '../components/BackButton';
import { Splash } from '../components/Splash';
import { SplashVideo } from '../components/SplashVideo';
import { setUpNotificationChannels } from '../lib/notifications';
import { configureGoogleSignIn } from '../lib/googleSignIn';
import { useOtaUpdates } from '../lib/otaUpdates';
// Registers the background location tasks (Live location, Safe Arrival) at start-up.
import '../lib/background';
import '../lib/sweep';
import { colors, font } from '../lib/theme';
import { t } from '../lib/i18n';

configureGoogleSignIn();
// Keep the native (green) splash up until the intro video's first frame is ready.
SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  useOtaUpdates();
  useEffect(() => {
    setUpNotificationChannels().catch(() => {});
  }, []);

  return (
    <SafeAreaProvider>
      <SessionProvider>
        <StatusBar style="dark" />
        <RootNavigator />
      </SessionProvider>
    </SafeAreaProvider>
  );
}

function RootNavigator() {
  const { initializing, circleLoading, user, circle, me } = useSession();
  const signedIn = user != null;
  const inCircle = signedIn && circle != null && me != null;
  useNotificationTaps(inCircle);

  // The intro video plays once per launch. It stays up until it has finished
  // (or been skipped) AND the app knows where to go; after that, a later wait
  // (checking the circle after signing in) uses the small loading screen.
  const [introDone, setIntroDone] = useState(false);
  const [launched, setLaunched] = useState(false);
  const busy = initializing || circleLoading;
  // Latch once: React allows this state update during render (no effect needed).
  if (!launched && introDone && !busy) setLaunched(true);

  // At launch: restore the Firebase session. After sign-in: check whether the
  // user already belongs to a family circle (users/{uid}.circleId, then the
  // circle and their member record). The guards below route on the result.
  if (!launched) {
    return (
      <SplashVideo
        finished={introDone}
        onFinish={() => setIntroDone(true)}
        label={circleLoading ? t("Getting your family circle ready…") : undefined}
      />
    );
  }
  if (circleLoading) return <Splash label={t("Getting your family circle ready…")} />;

  return (
    <Stack
      screenOptions={{
        headerTintColor: colors.primaryDark,
        headerTitleStyle: { fontSize: font.large, fontWeight: '700', color: colors.text },
        headerStyle: { backgroundColor: colors.background },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.background },
        headerBackButtonDisplayMode: 'minimal',
        headerTitleAlign: 'center',
      }}
    >
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      </Stack.Protected>

      <Stack.Protected guard={signedIn && !inCircle}>
        {/* onboarding/index sets its own Back: Sign-In is the screen before it, so Back signs out. */}
        <Stack.Screen name="onboarding/index" options={{ title: t("Set up your circle") }} />
        <Stack.Screen
          name="onboarding/create"
          options={{ title: t("Create a Family Circle"), headerLeft: () => <BackButton onPress={backToOnboardingStart} /> }}
        />
        <Stack.Screen
          name="onboarding/join"
          options={{ title: t("Join via Invitation Code"), headerLeft: () => <BackButton onPress={backToOnboardingStart} /> }}
        />
      </Stack.Protected>

      <Stack.Protected guard={inCircle}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="sos"
          options={{
            title: t("One-Tap SOS"),
            presentation: 'fullScreenModal',
            headerStyle: { backgroundColor: colors.dangerSoft },
          }}
        />
        <Stack.Screen name="routines" options={{ title: t("Routine Checklist") }} />
        <Stack.Screen
          name="compose"
          options={({ route }) => {
            const mode = (route.params as { mode?: string } | undefined)?.mode;
            return {
              title: mode === 'photo' ? t("Share a photo") : mode === 'voice' ? t("Voice message") : t("Share an update"),
              presentation: 'modal',
            };
          }}
        />
        <Stack.Screen name="notifications" options={{ title: t("Notifications") }} />
        <Stack.Screen name="more" options={{ title: t("More") }} />
        <Stack.Screen name="post/[id]" options={{ title: t("Update") }} />
        <Stack.Screen name="calendar" options={{ title: t("Family Calendar") }} />
        <Stack.Screen name="event" options={{ title: t("Calendar event"), presentation: 'modal' }} />
        <Stack.Screen name="settings/check-in-time" options={{ title: t("Check-in time") }} />
        <Stack.Screen name="settings/members" options={{ title: t("Family circle") }} />
        <Stack.Screen name="settings/plan" options={{ title: t("Choose a Plan") }} />
        <Stack.Screen name="settings/profile" options={{ title: t("My profile") }} />
        <Stack.Screen name="settings/text-size" options={{ title: t("Text size") }} />
        <Stack.Screen name="settings/language" options={{ title: 'Language · Wika' }} />
        <Stack.Screen name="settings/background" options={{ title: t("Keep alerts working") }} />
        <Stack.Screen name="settings/privacy" options={{ title: t("Privacy") }} />
        <Stack.Screen name="history" options={{ title: t("Check-in history") }} />
        <Stack.Screen name="pulse" options={{ title: t("Family Pulse") }} />
        <Stack.Screen name="safe-arrival" options={{ title: t("Safe Arrival") }} />
        <Stack.Screen name="place" options={{ title: t("Add a place"), presentation: 'modal' }} />
        <Stack.Screen name="status" options={{ title: t("My status"), presentation: 'modal' }} />
        <Stack.Screen name="share-location" options={{ title: t("Send my location"), presentation: 'modal' }} />
        <Stack.Screen name="voice-check-in" options={{ title: t("Check in by voice"), presentation: 'modal' }} />
        <Stack.Screen name="location-schedules" options={{ title: t("Location schedules") }} />
        <Stack.Screen name="settings/sms" options={{ title: t("SMS alerts") }} />
        <Stack.Screen name="reports" options={{ title: t("Activity reports") }} />
        <Stack.Screen name="support" options={{ title: t("Help & support") }} />
      </Stack.Protected>
    </Stack>
  );
}

/** Opens the right screen when a notification is tapped. */
function useNotificationTaps(ready: boolean) {
  const last = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!ready || !last) return;
    const url = last.notification.request.content.data?.url;
    if (typeof url === 'string' && url.startsWith('/')) {
      router.push(url as never);
    }
  }, [ready, last]);
}

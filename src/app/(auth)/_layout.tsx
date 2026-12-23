import { Stack } from 'expo-router';
import { BackButton } from '../../components/BackButton';
import { colors, font } from '../../lib/theme';
import { t } from '../../lib/i18n';

export default function AuthLayout() {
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
        // The same large "Back" on every sign-in screen (Sign-In itself has no header).
        headerLeft: () => <BackButton />,
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="sign-up" options={{ title: t("Create account") }} />
      <Stack.Screen name="phone" options={{ title: t("Sign in with phone") }} />
      <Stack.Screen name="forgot-password" options={{ title: t("Reset password") }} />
    </Stack>
  );
}

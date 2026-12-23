import { useCallback } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Stack, router, type Href } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { BackButton, useBackHandler } from '../../components/BackButton';
import { Body, Button, Screen, Title, styles, type IconName } from '../../components/ui';
import { useSession } from '../../context/SessionContext';
import { colors, radius, space } from '../../lib/theme';
import { t } from '../../lib/i18n';

/** The first screen after sign-in for someone not yet in a family circle. */
export default function Onboarding() {
  const { user, profile, signOut } = useSession();
  const firstName = (profile?.displayName ?? user?.displayName ?? '').split(' ')[0];

  // The screen before this one is Sign-In, so going back means signing out.
  // Ask first, so nobody loses their place by accident.
  const confirmBack = useCallback(() => {
    Alert.alert(t("Go back to sign in?"), t("You'll be signed out. You can sign in again any time."), [
      { text: t("Stay here"), style: 'cancel' },
      { text: t("Sign out"), style: 'destructive', onPress: () => signOut().catch(() => {}) },
    ]);
    return true; // handled: don't close the app
  }, [signOut]);
  useBackHandler(confirmBack);

  return (
    <Screen>
      <Stack.Screen options={{ headerLeft: () => <BackButton onPress={confirmBack} /> }} />
      <Title>{firstName ? t("Kumusta, {0}! 👋", [firstName]) : t("Kumusta! 👋")}</Title>
      <Body muted>
        {t("Each day you'll tap one big \"I'm Okay\" button. If you forget, your family circle gets a gentle alert so someone can check on you. Let's set up your family circle.")}
      </Body>

      <Choice
        icon="people"
        title={t("Create a Family Circle")}
        body={t("You're the first in your family here. You'll get a code to invite them.")}
        href="/onboarding/create"
        primary
      />
      <Choice
        icon="key"
        title={t("Join via Invitation Code")}
        body={t("A family member already set up KumustaCheck and gave you a 6-character code.")}
        href="/onboarding/join"
      />

      <View style={{ flex: 1 }} />
      <Button title={t("Sign out")} variant="ghost" onPress={confirmBack} />
    </Screen>
  );
}

function Choice({ icon, title, body, href, primary }: { icon: IconName; title: string; body: string; href: Href; primary?: boolean }) {
  const fg = primary ? colors.white : colors.primaryDark;
  return (
    <Pressable
      onPress={() => router.push(href)}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={body}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        padding: space.lg,
        borderRadius: radius.lg,
        borderWidth: 2,
        borderColor: colors.primary,
        backgroundColor: primary ? colors.primary : colors.surface,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <Ionicons name={icon} size={36} color={fg} />
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={[styles.heading, { color: fg }]}>{title}</Text>
        <Text style={[styles.hint, { color: primary ? colors.primarySoft : colors.textMuted }]}>{body}</Text>
      </View>
      <Ionicons name="chevron-forward" size={24} color={fg} />
    </Pressable>
  );
}

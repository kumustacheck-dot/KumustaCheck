import { useCallback } from 'react';
import { BackHandler, Pressable, Text } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { colors, font } from '../lib/theme';
import { t } from '../lib/i18n';

/** Go back one screen if there is one. Returns false when there's nowhere to go. */
export function goBack(): boolean {
  if (router.canGoBack()) {
    router.back();
    return true;
  }
  return false;
}

/**
 * Back from Create / Join: to the previous screen, or, when they were opened
 * without one (e.g. after the app restarts mid-onboarding), to the choice
 * between creating and joining. Returns true (handled) for useBackHandler.
 */
export function backToOnboardingStart(): boolean {
  if (!goBack()) router.replace('/onboarding');
  return true;
}

/**
 * A large, labelled "Back" for the header of the sign-in and onboarding
 * screens, easier for older users than the bare arrow. Without `onPress` it
 * goes to the previous screen.
 */
export function BackButton({ onPress, disabled }: { onPress?: () => void; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress ?? goBack}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={t("Back")}
      hitSlop={12}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 2,
        paddingVertical: 8,
        paddingRight: 12,
        opacity: disabled ? 0.4 : pressed ? 0.6 : 1,
      })}
    >
      <Ionicons name="chevron-back" size={28} color={colors.primaryDark} />
      <Text style={{ fontSize: font.body, fontWeight: '700', color: colors.primaryDark }}>{t("Back")}</Text>
    </Pressable>
  );
}

/**
 * Overrides the Android back button while this screen is focused. The
 * handler returns true when it handled the press, or false to let the default
 * (go to the previous screen) happen.
 */
export function useBackHandler(handler: () => boolean) {
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', handler);
      return () => sub.remove();
    }, [handler]),
  );
}

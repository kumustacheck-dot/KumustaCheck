import { useEffect, useState } from 'react';
import { ActivityIndicator, Animated, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, font, space } from '../lib/theme';

/** The app logo: the heart mark plus the KumustaCheck name. Also used on Sign-In. */
export function Logo({ size = 88 }: { size?: number }) {
  return (
    <View style={{ alignItems: 'center', gap: space.sm }} accessible accessibilityRole="image" accessibilityLabel="KumustaCheck">
      <Ionicons name="heart-circle" size={size} color={colors.primary} />
      <Text style={{ fontSize: font.huge, fontWeight: '800', color: colors.text }}>KumustaCheck</Text>
    </View>
  );
}

/**
 * Shown when the app opens, while we restore the Firebase session and check
 * whether the user already belongs to a family circle.
 */
export function Splash({ label }: { label?: string }) {
  const [opacity] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(opacity, { toValue: 1, duration: 400, useNativeDriver: true }).start();
  }, [opacity]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center', padding: space.lg }}>
      <Animated.View style={{ opacity, alignItems: 'center', gap: space.md }}>
        <Logo size={120} />
        <Text style={{ fontSize: font.body, color: colors.textMuted, textAlign: 'center' }}>
          A daily "I'm Okay" for the whole family.
        </Text>
      </Animated.View>
      <View style={{ position: 'absolute', bottom: 72, alignItems: 'center', gap: space.sm }}>
        <ActivityIndicator size="large" color={colors.primary} />
        {label ? <Text style={{ fontSize: font.small, color: colors.textMuted }}>{label}</Text> : null}
      </View>
    </View>
  );
}

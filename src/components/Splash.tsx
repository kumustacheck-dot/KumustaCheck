import { useEffect, useState } from 'react';
import { ActivityIndicator, Animated, Image, Text, View } from 'react-native';
import { colors, font, space } from '../lib/theme';
import { t } from '../lib/i18n';

const LOGO = require('../../assets/images/kumustacheck-logo.png');
/**
 * The logo artwork is 1080px square; its round emblem (rings, heart and name)
 * spans the middle 940px. Scaling the image up by this much and centring it
 * fills the circular frame with just the emblem, without the square corners.
 */
const EMBLEM_ZOOM = 1080 / 940;

/** The app logo (heart mark + KumustaCheck name) in a circle. Used on the Splash and Sign-In screens. */
export function Logo({ size = 168 }: { size?: number }) {
  const inner = size * EMBLEM_ZOOM;
  return (
    <View
      style={{
        width: size,
        aspectRatio: 1,
        borderRadius: 9999,
        overflow: 'hidden',
        alignSelf: 'center',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.primary,
      }}
      accessible
      accessibilityRole="image"
      accessibilityLabel={t("KumustaCheck")}
    >
      <Image source={LOGO} style={{ width: inner, height: inner }} resizeMode="cover" />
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
        <Logo size={200} />
        <Text style={{ fontSize: font.body, color: colors.textMuted, textAlign: 'center' }}>
          {t("A daily \"I'm Okay\" for the whole family.")}
        </Text>
      </Animated.View>
      <View style={{ position: 'absolute', bottom: 72, alignItems: 'center', gap: space.sm }}>
        <ActivityIndicator size="large" color={colors.primary} />
        {label ? <Text style={{ fontSize: font.small, color: colors.textMuted }}>{label}</Text> : null}
      </View>
    </View>
  );
}

import { Alert, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Body, Button, Card, Row, styles } from './ui';
import { useCircle } from '../context/SessionContext';
import { PLAN_BADGE, hasFeature, planFor, type Feature, type PlanId } from '../lib/plans';
import { colors, font, radius, space } from '../lib/theme';
import { fs } from '../lib/textSize';
import { t } from '../lib/i18n';

/** Small "BASIC" / "PLUS" / "PREMIUM" label, as on the mockup. */
export function PlanBadge({ plan, style }: { plan: PlanId; style?: object }) {
  const c = PLAN_BADGE[plan];
  return (
    <View
      style={[{ backgroundColor: c.bg, borderRadius: radius.round, paddingHorizontal: 8, paddingVertical: 2 }, style]}
      accessibilityLabel={t("{0} plan", [plan])}
    >
      <Text style={{ color: c.fg, fontSize: fs(12), fontWeight: '800', letterSpacing: 0.5 }}>{plan.toUpperCase()}</Text>
    </View>
  );
}

/** Badge for the plan that unlocks a feature. */
export function FeatureBadge({ feature }: { feature: Feature }) {
  return <PlanBadge plan={planFor(feature).id} />;
}

/**
 * Feature gate for the circle's current plan. `guard(feature, action)` runs
 * the action if unlocked, otherwise explains which plan unlocks it and offers
 * the plan screen (pilot mode: switching is free).
 */
export function useFeatureGate() {
  const { circle } = useCircle();
  const can = (feature: Feature) => hasFeature(circle.plan, feature);
  function guard(feature: Feature, action: () => void) {
    if (can(feature)) return action();
    const plan = planFor(feature);
    Alert.alert(t("{0} feature", [plan.name]), t("This is part of {0} (₱{1}/mo). In pilot mode you can switch plans for free to try it.", [plan.name, plan.monthlyPricePhp]), [
      { text: t("Not now"), style: 'cancel' },
      { text: t("See plans"), onPress: () => router.push('/settings/plan') },
    ]);
  }
  return { can, guard };
}

/** Shown in place of a feature the family's plan doesn't include. */
export function LockedFeature({ feature, title, description }: { feature: Feature; title: string; description: string }) {
  const plan = planFor(feature);
  return (
    <Card style={{ borderStyle: 'dashed' }}>
      <Row style={{ gap: space.sm }}>
        <Ionicons name="lock-closed" size={20} color={colors.textMuted} />
        <Text style={[styles.heading, { fontSize: font.body, flexShrink: 1 }]}>{title}</Text>
        <PlanBadge plan={plan.id} />
      </Row>
      <Body muted>{description}</Body>
      <Button title={t("Try {0}", [plan.name])} variant="secondary" onPress={() => router.push('/settings/plan')} />
    </Card>
  );
}

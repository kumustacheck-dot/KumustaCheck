import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { Button, ErrorText, Row, Screen, styles } from '../../components/ui';
import { useCircle } from '../../context/SessionContext';
import { setPlan } from '../../lib/api';
import { friendlyError } from '../../lib/errors';
import { PLANS, PLAN_ORDER, TRIAL_DAYS, type PlanId } from '../../lib/plans';
import { colors, font, radius, space } from '../../lib/theme';
import { fs } from '../../lib/textSize';
import { t } from '../../lib/i18n';

/**
 * Screen 10: Choose a Plan. PILOT MODE: there is no payment gateway. Tapping a
 * plan switches the family circle's tier in Firestore immediately, so pilot
 * testers and panelists can try both locked and unlocked states.
 */
export default function Plans() {
  const { circle, members, me } = useCircle();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [now] = useState(() => Date.now());

  const trialEnds = circle.trialEndsAt?.toDate();
  const trialDaysLeft = trialEnds ? Math.ceil((trialEnds.getTime() - now) / 86_400_000) : 0;
  const onTrial = circle.plan === 'plus' && trialDaysLeft > 0;

  async function switchTo(id: PlanId, trial = false) {
    setError('');
    setNotice('');
    setBusy(trial ? 'trial' : id);
    try {
      await setPlan(circle, me, id, trial);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setNotice(trial ? t("Family Plus trial started: {0} days free (pilot mode).", [TRIAL_DAYS]) : t("Switched to {0} (pilot mode).", [PLANS[id].name]));
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen>
      <View style={{ backgroundColor: colors.warningSoft, padding: space.md, borderRadius: radius.md, gap: 4 }}>
        <Row style={{ gap: space.sm }}>
          <Ionicons name="flask-outline" size={20} color={colors.warning} />
          <Text style={{ fontSize: font.body, color: colors.warning, fontWeight: '800' }}>{t("Pilot mode")}</Text>
        </Row>
        <Text style={{ fontSize: font.small, color: colors.text }}>
          {t("No payment is taken. Tap any plan to switch your family instantly and try its features.")}
        </Text>
      </View>
      {notice ? (
        <Text style={{ fontSize: font.body, color: colors.primaryDark, fontWeight: '700' }} accessibilityLiveRegion="polite">
          ✓ {notice}
        </Text>
      ) : null}
      <ErrorText>{error}</ErrorText>

      {PLAN_ORDER.map((id) => {
        const plan = PLANS[id];
        const current = circle.plan === id;
        const tooSmall = members.length > plan.maxMembers;
        const featured = id === 'plus';
        return (
          <Pressable
            key={id}
            onPress={() => !current && !tooSmall && !busy && switchTo(id)}
            disabled={current || tooSmall || busy != null}
            accessibilityRole="button"
            accessibilityState={{ selected: current, disabled: tooSmall }}
            accessibilityLabel={t("{0}, {1}, up to {2} members. {3}. {4}", [plan.name, plan.monthlyPricePhp === 0 ? 'free' : `${plan.monthlyPricePhp} pesos a month`, plan.maxMembers, plan.highlights.join(', '), current ? 'Current plan' : tooSmall ? 'Too many members for this plan' : 'Tap to switch'])}
            style={({ pressed }) => [
              styles.card,
              { gap: space.xs, opacity: pressed ? 0.85 : 1 },
              (current || featured) && { borderColor: colors.primary, borderWidth: 2 },
              tooSmall && { opacity: 0.55 },
            ]}
          >
            <Row style={{ justifyContent: 'space-between' }}>
              <Text style={[styles.body, { fontWeight: '800' }]}>{plan.name}</Text>
              {current ? (
                <Text style={{ color: colors.primary, fontWeight: '800', fontSize: fs(12) }}>
                  {onTrial && id === 'plus' ? t("TRIAL · {0} DAYS LEFT", [trialDaysLeft]) : t("CURRENT PLAN")}
                </Text>
              ) : featured ? (
                <View style={{ backgroundColor: colors.primary, borderRadius: radius.round, paddingHorizontal: 8, paddingVertical: 2 }}>
                  <Text style={{ color: colors.white, fontWeight: '800', fontSize: fs(12) }}>{TRIAL_DAYS} {t("DAYS FREE")}</Text>
                </View>
              ) : busy === id ? (
                <Text style={styles.hint}>{t("Switching…")}</Text>
              ) : null}
            </Row>
            <Text style={{ color: colors.primary }}>
              <Text style={{ fontSize: font.title, fontWeight: '800' }}>₱{plan.monthlyPricePhp}</Text>
              {plan.monthlyPricePhp > 0 && <Text style={{ fontSize: font.body, fontWeight: '700' }}>/mo</Text>}
              <Text style={{ fontSize: font.small, color: colors.textMuted }}>  {t("up to")}{' '}{plan.maxMembers} members</Text>
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {plan.highlights.map((h) => (
                <Row key={h} style={{ width: '50%', gap: 4, alignItems: 'flex-start', paddingVertical: 2 }}>
                  <Ionicons name="checkmark" size={18} color={colors.primary} />
                  <Text style={{ flex: 1, fontSize: font.small, color: colors.text }}>{h}</Text>
                </Row>
              ))}
            </View>
            {tooSmall && (
              <Text style={{ fontSize: font.small, color: colors.call }}>
                {t("Your circle has")}{' '}{members.length} {t("members. This plan allows")}{' '}{plan.maxMembers}.
              </Text>
            )}
          </Pressable>
        );
      })}

      <Button
        title={onTrial ? t("Family Plus trial: {0} days left", [trialDaysLeft]) : t("Start {0}-Day Free Trial (Pilot Mode)", [TRIAL_DAYS])}
        onPress={() => switchTo('plus', true)}
        loading={busy === 'trial'}
        disabled={busy != null || onTrial || members.length > PLANS.plus.maxMembers}
      />
      <Text style={{ fontSize: font.small, color: colors.textMuted, textAlign: 'center', marginBottom: space.md }}>
        {t("After launch, plans will be billed monthly through Google Play or the App Store after the trial. Cancel anytime; you keep the Free plan. During the pilot, nothing is billed.")}
      </Text>
    </Screen>
  );
}

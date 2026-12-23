import { useState } from 'react';
import { Alert, Switch, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { collection, limit, orderBy, query } from '@react-native-firebase/firestore';
import { Body, Button, Card, EmptyState, Row, Screen, styles } from '../../components/ui';
import { MemberAvatar } from '../../components/family';
import { LockedFeature, useFeatureGate } from '../../components/plan';
import { useCircle } from '../../context/SessionContext';
import { updateMyMember } from '../../lib/api';
import { sendTestSms } from '../../lib/notify';
import { relativeTime } from '../../lib/dates';
import { friendlyError } from '../../lib/errors';
import { db } from '../../lib/firebase';
import { formatPhone } from '../../lib/phone';
import { colors, font, radius, space } from '../../lib/theme';
import type { SmsMessage } from '../../lib/types';
import { useLiveQuery } from '../../lib/useLiveQuery';
import { fs } from '../../lib/textSize';
import { t } from '../../lib/i18n';

const KIND_LABEL: Record<SmsMessage['kind'], string> = {
  missed_checkin: t("Missed check-in"),
  sos: 'SOS',
  smart_alert: t("Smart alert"),
  trip: t("Safe Arrival"),
  test: t("Test"),
};

/** SMS notifications (Family Premium). Pilot mode: texts are simulated and shown in the outbox. */
export default function SmsSettings() {
  const { circle, me, members } = useCircle();
  const { can } = useFeatureGate();
  const enabled = can('smsNotifications');
  const [busy, setBusy] = useState(false);
  const [month] = useState(() => new Date().toISOString().slice(0, 7));
  const outbox = useLiveQuery<SmsMessage>(
    enabled ? query(collection(db, 'circles', circle.id, 'smsOutbox'), orderBy('createdAt', 'desc'), limit(40)) : null,
    `sms:${circle.id}:${enabled}`,
  );

  if (!enabled) {
    return (
      <Screen>
        <LockedFeature
          feature="smsNotifications"
          title={t("SMS alerts")}
          description={t("Missed check-ins, SOS alerts and safe arrivals also come as text messages, for relatives who might not see an app notification.")}
        />
      </Screen>
    );
  }

  const smsOn = me.smsAlerts !== false;

  async function test() {
    setBusy(true);
    try {
      const sent = await sendTestSms(circle.id, me);
      Alert.alert(sent ? t("Test SMS sent") : t("No SMS sent"), sent ? t("It appears in the outbox below (pilot mode).") : t("Check your mobile number."));
    } catch (e) {
      Alert.alert(t("Could not send test"), friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Card style={{ backgroundColor: '#FFF7E6', borderColor: '#F2C46D' }}>
        <Row style={{ alignItems: 'flex-start' }}>
          <Ionicons name="flask-outline" size={22} color={colors.call} />
          <Text style={[styles.body, { flex: 1 }]}>
            <Text style={{ fontWeight: '700' }}>{t("Pilot mode:")}{' '}</Text>
            {t("no real text messages are sent. Each SMS your family would receive is shown in the outbox below.")}
          </Text>
        </Row>
      </Card>

      <Card>
        <Row>
          <Ionicons name="chatbubble-ellipses-outline" size={26} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.body, { fontWeight: '700' }]}>{t("Text me alerts")}</Text>
            <Text style={styles.hint}>
              {me.phoneNumber ? t("To {0}", [formatPhone(me.phoneNumber)]) : t("Add your mobile number in My profile first")}
            </Text>
          </View>
          <Switch
            value={smsOn && !!me.phoneNumber}
            disabled={!me.phoneNumber}
            onValueChange={(v) => updateMyMember(circle.id, me.uid, { smsAlerts: v }).catch((e) => Alert.alert(t("Could not save"), friendlyError(e)))}
            trackColor={{ true: colors.primary, false: colors.border }}
            thumbColor={colors.white}
            accessibilityLabel={t("Text me alerts")}
          />
        </Row>
        {!me.phoneNumber && <Button title={t("Add my mobile number")} variant="secondary" onPress={() => router.push('/settings/profile')} />}
        <Body muted>{t("Sent for: missed check-ins, SOS, Smart Family Alerts, late trips and safe arrivals.")}</Body>
        <Button title={t("Send me a test SMS")} icon="send" variant="secondary" onPress={test} loading={busy} disabled={!smsOn || !me.phoneNumber} />
      </Card>

      <Card>
        <Text style={styles.heading}>{t("Who gets texts")}</Text>
        {members.map((m) => {
          const on = !!m.phoneNumber && m.smsAlerts !== false;
          return (
            <Row key={m.uid} style={{ paddingVertical: 4 }}>
              <MemberAvatar member={m} size={36} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.body, { fontWeight: '600' }]}>{m.uid === me.uid ? t("You") : m.displayName}</Text>
                <Text style={styles.hint}>{m.phoneNumber ? formatPhone(m.phoneNumber) : t("No mobile number")}</Text>
              </View>
              <Text style={{ fontSize: font.small, fontWeight: '700', color: on ? colors.primary : colors.textMuted }}>{on ? t("On") : t("Off")}</Text>
            </Row>
          );
        })}
        <Text style={styles.hint}>{t("SMS this month:")}{' '}{circle.smsCounts?.[month] ?? 0}</Text>
      </Card>

      <Text style={styles.heading}>{t("Simulated SMS outbox")}</Text>
      {outbox.data.length === 0 && !outbox.loading && (
        <EmptyState icon="chatbubbles-outline" title={t("No texts yet")} body={t("Texts appear here when an alert is sent, or when you send a test.")} />
      )}
      {outbox.data.map((sms) => (
        <View key={sms.id} style={{ gap: 4 }}>
          <Text style={styles.hint}>
            {sms.toUid === me.uid ? t("Sent to you") : t("Sent to {0}", [sms.toName])} · {formatPhone(sms.to)} · {relativeTime(sms.createdAt?.toDate()) || t("just now")}
          </Text>
          <View
            style={{
              alignSelf: 'flex-start',
              maxWidth: '92%',
              backgroundColor: sms.kind === 'sos' || sms.kind === 'smart_alert' ? '#FDECEC' : colors.primarySoft,
              borderRadius: radius.lg,
              borderTopLeftRadius: 4,
              padding: space.md,
            }}
          >
            <Text style={styles.body}>{sms.text}</Text>
          </View>
          <Text style={[styles.hint, { fontSize: fs(13) }]}>
            {KIND_LABEL[sms.kind]} · {sms.status === 'simulated' ? t("Simulated") : sms.status === 'sent' ? t("Sent") : t("Failed")}
          </Text>
        </View>
      ))}
    </Screen>
  );
}

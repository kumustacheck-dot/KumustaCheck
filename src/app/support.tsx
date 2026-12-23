import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { collection, query, where } from '@react-native-firebase/firestore';
import { Body, Button, Card, ErrorText, Field, Row, Screen, styles } from '../components/ui';
import { PlanBadge, useFeatureGate } from '../components/plan';
import { useCircle } from '../context/SessionContext';
import { sendSupportRequest } from '../lib/api';
import { relativeTime } from '../lib/dates';
import { friendlyError } from '../lib/errors';
import { db } from '../lib/firebase';
import { colors, font, radius, space } from '../lib/theme';
import type { SupportRequest } from '../lib/types';
import { useLiveQuery } from '../lib/useLiveQuery';
import { t } from '../lib/i18n';

const TOPICS = [t("Using the app"), t("Alerts not arriving"), t("Family circle & account"), t("Something else")];

/** Help & support. Family Premium requests are marked priority (priority customer support). */
export default function Support() {
  const { circle, me } = useCircle();
  const { can } = useFeatureGate();
  const priority = can('prioritySupport');
  const [topic, setTopic] = useState(TOPICS[0]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const mine = useLiveQuery<SupportRequest>(query(collection(db, 'supportRequests'), where('uid', '==', me.uid)), `support:${me.uid}`);
  const requests = [...mine.data].sort((a, b) => (b.createdAt?.toMillis() ?? Infinity) - (a.createdAt?.toMillis() ?? Infinity));

  async function send() {
    if (message.trim().length < 10) return setError(t("Please tell us a little more (at least 10 characters)."));
    setBusy(true);
    setError('');
    try {
      await sendSupportRequest(circle.id, me, priority, topic, message);
      setMessage('');
      setSent(true);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Card style={priority ? { borderColor: colors.primary, borderWidth: 2 } : undefined}>
        <Row>
          <Ionicons name={priority ? 'star' : 'help-buoy-outline'} size={26} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <Row style={{ gap: 6 }}>
              <Text style={[styles.body, { fontWeight: '700' }]}>{priority ? t("Priority support") : t("Standard support")}</Text>
              {priority && <PlanBadge plan="premium" />}
            </Row>
            <Text style={styles.hint}>
              {priority ? t("Your requests go to the front of the line. We aim to reply within 24 hours.") : t("We aim to reply within 3 working days.")}
            </Text>
          </View>
        </Row>
        {!priority && (
          <Pressable onPress={() => router.push('/settings/plan')} accessibilityRole="link">
            <Text style={{ color: colors.primary, fontWeight: '700', fontSize: font.small }}>{t("Family Premium includes priority support →")}</Text>
          </Pressable>
        )}
      </Card>

      <Card style={{ backgroundColor: '#FDECEC', borderColor: '#F3B9B9' }}>
        <Text style={styles.body}>
          <Text style={{ fontWeight: '700' }}>{t("In an emergency, call 911.")}</Text> {t("Support messages are not monitored around the clock.")}
        </Text>
      </Card>

      {sent ? (
        <Card>
          <Row>
            <Ionicons name="checkmark-circle" size={26} color={colors.primary} />
            <Text style={[styles.body, { flex: 1, fontWeight: '700' }]}>{t("Message sent. Our reply will appear below.")}</Text>
          </Row>
          <Button title={t("Send another message")} variant="secondary" onPress={() => setSent(false)} />
        </Card>
      ) : (
        <>
          <Text style={styles.label}>{t("What do you need help with?")}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {TOPICS.map((t) => {
              const sel = t === topic;
              return (
                <Pressable
                  key={t}
                  onPress={() => setTopic(t)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: sel }}
                  style={{
                    paddingHorizontal: space.md,
                    minHeight: 44,
                    justifyContent: 'center',
                    borderRadius: radius.round,
                    backgroundColor: sel ? colors.primarySoft : colors.surface,
                    borderWidth: 1,
                    borderColor: sel ? colors.primary : colors.border,
                  }}
                >
                  <Text style={{ fontSize: font.small, fontWeight: '700', color: sel ? colors.primaryDark : colors.text }}>{t}</Text>
                </Pressable>
              );
            })}
          </View>
          <Field
            label={t("Your message")}
            value={message}
            onChangeText={setMessage}
            multiline
            maxLength={1000}
            placeholder={t("Tell us what happened")}
            style={{ minHeight: 120 }}
          />
          <ErrorText>{error}</ErrorText>
          <Button title={t("Send message")} icon="send" onPress={send} loading={busy} />
        </>
      )}

      {requests.length > 0 && (
        <Card>
          <Text style={styles.heading}>{t("My messages")}</Text>
          {requests.map((r) => (
            <View key={r.id} style={{ paddingVertical: 4, gap: 2 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Text style={[styles.body, { fontWeight: '700', flex: 1 }]}>{r.topic}</Text>
                <Text style={[styles.hint, { color: r.status === 'open' ? colors.call : colors.primary }]}>
                  {r.status === 'open' ? t("Waiting for reply") : r.status === 'answered' ? t("Answered") : t("Closed")}
                </Text>
              </Row>
              <Text style={styles.hint} numberOfLines={2}>
                {r.priority ? t("★ Priority · ") : ''}
                {relativeTime(r.createdAt?.toDate()) || t("just now")} · {r.message}
              </Text>
              {r.reply ? (
                <View style={{ backgroundColor: colors.primarySoft, borderRadius: radius.md, padding: space.sm }}>
                  <Text style={styles.body}>{r.reply}</Text>
                </View>
              ) : null}
            </View>
          ))}
        </Card>
      )}
      <Body muted>{t("Replies from the KumustaCheck team appear here, under My messages.")}</Body>
    </Screen>
  );
}

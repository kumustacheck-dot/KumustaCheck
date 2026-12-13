import { useEffect, useRef, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { collection, limit, orderBy, query } from '@react-native-firebase/firestore';
import { Body, Button, Card, ErrorText, Heading, Loading, Row, Screen, styles } from '../components/ui';
import { CallButton, CallIconButton, MemberAvatar } from '../components/family';
import { useCircle } from '../context/SessionContext';
import { resolveSos, sendSos } from '../lib/api';
import { mapsUrl, relativeTime } from '../lib/dates';
import { friendlyError } from '../lib/errors';
import { db } from '../lib/firebase';
import { getCurrentLocation } from '../lib/location';
import { formatPhone } from '../lib/phone';
import { colors, font, radius, space } from '../lib/theme';
import type { Member, SosAlert } from '../lib/types';
import { useLiveQuery } from '../lib/useLiveQuery';

const COUNTDOWN_SECONDS = 5;

export default function SosScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { circle, me } = useCircle();
  const alerts = useLiveQuery<SosAlert>(
    query(collection(db, 'circles', circle.id, 'sos'), orderBy('createdAt', 'desc'), limit(10)),
    `sos:${circle.id}`,
  );
  const [sentId, setSentId] = useState<string | null>(null);

  if (alerts.loading) return <Loading />;

  const shownId = id ?? sentId;
  const shown =
    (shownId && alerts.data.find((a) => a.id === shownId)) || alerts.data.find((a) => !a.resolvedAt && a.uid === me.uid);

  if (shown) return <ActiveSos alert={shown} />;
  return <SendSos onSent={setSentId} />;
}

/** "KumustaCheck alerts your family. It is not an emergency service." + Call 911. */
function EmergencyFooter() {
  return (
    <Card>
      <Row>
        <Ionicons name="shield-outline" size={24} color={colors.danger} />
        <Text style={[styles.hint, { flex: 1 }]}>KumustaCheck alerts your family. It is not an emergency service.</Text>
        <Pressable
          onPress={() => Linking.openURL('tel:911')}
          accessibilityRole="button"
          accessibilityLabel="Call 911"
          style={({ pressed }) => ({
            backgroundColor: colors.black,
            borderRadius: radius.round,
            paddingHorizontal: space.md,
            minHeight: 44,
            justifyContent: 'center',
            opacity: pressed ? 0.8 : 1,
          })}
        >
          <Text style={{ color: colors.white, fontWeight: '800', fontSize: font.body }}>Call 911</Text>
        </Pressable>
      </Row>
    </Card>
  );
}

function ActiveSos({ alert }: { alert: SosAlert }) {
  const { circle, me, members } = useCircle();
  const mine = alert.uid === me.uid;
  const sender = members.find((m) => m.uid === alert.uid);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function onResolve() {
    setBusy(true);
    try {
      await resolveSos(circle.id, alert.id, me);
      router.back();
    } catch (e) {
      setError(friendlyError(e));
      setBusy(false);
    }
  }

  const resolved = !!alert.resolvedAt;
  return (
    <Screen>
      <Card style={{ backgroundColor: resolved ? colors.primarySoft : colors.dangerSoft, borderColor: resolved ? colors.primary : colors.danger }}>
        <Row>
          <Ionicons name={resolved ? 'shield-checkmark' : 'warning'} size={40} color={resolved ? colors.primary : colors.danger} />
          <View style={{ flex: 1 }}>
            <Heading>{resolved ? 'SOS resolved' : mine ? 'Your family has been alerted' : `${alert.displayName} needs help`}</Heading>
            <Body muted>Sent {relativeTime(alert.createdAt?.toDate()) || 'just now'}</Body>
          </View>
        </Row>
        {resolved ? (
          <Body>Marked safe by {alert.resolvedBy === me.uid ? 'you' : alert.resolvedByName}.</Body>
        ) : mine ? (
          <Body>Stay where you are if it's safe. Your family has been notified and can see your location.</Body>
        ) : (
          <Body>Please call {alert.displayName} now, or contact someone near them.</Body>
        )}
        {!resolved && !mine && sender && (
          <View style={{ alignItems: 'flex-start' }}>
            <CallButton member={sender} label={`Call ${sender.displayName.split(' ')[0]}`} />
          </View>
        )}
      </Card>

      {alert.location && (
        <Button
          title={mine ? 'View my shared location' : `Open ${alert.displayName}'s location`}
          icon="location"
          variant="secondary"
          onPress={() => Linking.openURL(mapsUrl(alert.location!.latitude, alert.location!.longitude))}
        />
      )}
      <ErrorText>{error}</ErrorText>
      {!resolved && (
        <Button title={mine ? "I'm safe now" : `${alert.displayName} is safe`} icon="shield-checkmark" onPress={onResolve} loading={busy} />
      )}
      {!resolved && <EmergencyFooter />}
      <Button title="Close" variant="ghost" onPress={() => router.back()} />
    </Screen>
  );
}

function SendSos({ onSent }: { onSent: (id: string) => void }) {
  const { circle, me, members } = useCircle();
  const recipients: Member[] = members.filter((m) => m.uid !== me.uid);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [error, setError] = useState('');
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  // Start reading the location as soon as the screen opens, to save time.
  const [locationPromise] = useState(() => getCurrentLocation().catch(() => null));

  useEffect(
    () => () => {
      if (timer.current) clearInterval(timer.current);
    },
    [],
  );

  async function send() {
    try {
      const location = await Promise.race([locationPromise, new Promise<null>((r) => setTimeout(() => r(null), 4000))]);
      const id = await sendSos(circle.id, me, location);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      onSent(id);
    } catch (e) {
      setError(friendlyError(e));
      setCountdown(null);
    }
  }

  function start() {
    setError('');
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    setCountdown(COUNTDOWN_SECONDS);
    timer.current = setInterval(() => {
      setCountdown((c) => {
        if (c == null) return null;
        if (c <= 1) {
          clearInterval(timer.current!);
          timer.current = null;
          send();
          return 0;
        }
        return c - 1;
      });
    }, 1000);
  }

  function cancel() {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    setCountdown(null);
  }

  const size = 200;
  const counting = countdown != null;

  return (
    <Screen>
      <View style={{ backgroundColor: colors.dangerSoft, borderRadius: radius.lg, padding: space.lg, alignItems: 'center', gap: space.md }}>
        <View style={{ width: size + 24, height: size + 24, borderRadius: (size + 24) / 2, backgroundColor: '#F8C9C4', alignItems: 'center', justifyContent: 'center' }}>
          <Pressable
            onPress={counting ? undefined : start}
            accessibilityRole="button"
            accessibilityLabel={counting ? `Sending SOS in ${countdown} seconds` : 'Send SOS'}
            style={({ pressed }) => ({
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: '#C62828',
              alignItems: 'center',
              justifyContent: 'center',
              transform: [{ scale: pressed ? 0.96 : 1 }],
            })}
          >
            <Text style={{ color: colors.white, fontSize: counting ? 96 : 56, fontWeight: '900', letterSpacing: 2 }}>
              {counting ? countdown : 'SOS'}
            </Text>
          </Pressable>
        </View>
        <Text style={{ fontSize: font.large, fontWeight: '800', color: '#B71C1C' }}>
          {counting ? (countdown === 0 ? 'Sending your SOS…' : `Sending in ${countdown}…`) : 'Need help?'}
        </Text>
        <Text style={{ fontSize: font.body, color: '#B71C1C', textAlign: 'center' }}>
          {counting
            ? 'Tap Cancel if this was a mistake.'
            : 'Tap SOS to alert your trusted contacts with your current location.'}
        </Text>
        {counting && countdown! > 0 && <Button title="Cancel" variant="secondary" onPress={cancel} style={{ alignSelf: 'stretch' }} />}
      </View>
      <ErrorText>{error}</ErrorText>

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <Text style={styles.heading}>Will be notified</Text>
          <Pressable onPress={() => router.push('/settings/members')} accessibilityRole="link" hitSlop={10}>
            <Text style={{ color: colors.primary, fontWeight: '700', fontSize: font.small, textDecorationLine: 'underline' }}>Edit</Text>
          </Pressable>
        </Row>
        {recipients.length === 0 && <Body muted>No one yet. Invite family members so someone receives your SOS.</Body>}
        {recipients.map((m, i) => (
          <Row key={m.uid} style={{ paddingVertical: space.xs }}>
            <MemberAvatar member={m} size={40} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.body, { fontWeight: '700' }]}>{m.displayName}</Text>
              <Text style={styles.hint}>
                {i === 0 ? 'Primary contact' : 'Backup contact'}
                {m.phoneNumber ? ` · ${formatPhone(m.phoneNumber)}` : ' · no number yet'}
              </Text>
            </View>
            <CallIconButton member={m} />
          </Row>
        ))}
      </Card>

      <EmergencyFooter />
      {!counting && <Button title="Close" variant="ghost" onPress={() => router.back()} />}
    </Screen>
  );
}

import { useState } from 'react';
import { Alert, Linking, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { collection, limit, orderBy, query } from '@react-native-firebase/firestore';
import { Body, Button, Card, ErrorText, Loading, Row, Screen, styles } from '../components/ui';
import { MemberAvatar } from '../components/family';
import { LockedFeature, PlanBadge, useFeatureGate } from '../components/plan';
import { useCircle } from '../context/SessionContext';
import { deletePlace } from '../lib/api';
import { AlreadyThereError, finishTrip, startTrip } from '../lib/background';
import { friendlyError } from '../lib/errors';
import { db } from '../lib/firebase';
import { colors, font, radius, space } from '../lib/theme';
import type { Place, Trip } from '../lib/types';
import { useLiveQuery } from '../lib/useLiveQuery';
import { fs } from '../lib/textSize';

function timeOf(d: Date | undefined) {
  return d ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
}

export default function SafeArrival() {
  const { circle, me, members } = useCircle();
  const { can, guard } = useFeatureGate();
  const enabled = can('safeArrival');
  const places = useLiveQuery<Place>(
    enabled ? query(collection(db, 'circles', circle.id, 'places'), orderBy('createdAt', 'asc')) : null,
    `places:${circle.id}:${enabled}`,
  );
  const trips = useLiveQuery<Trip>(
    enabled ? query(collection(db, 'circles', circle.id, 'trips'), orderBy('startedAt', 'desc'), limit(20)) : null,
    `trips:${circle.id}:${enabled}`,
  );
  const others = members.filter((m) => m.uid !== me.uid);
  const [placeId, setPlaceId] = useState<string | null>(null);
  const [notify, setNotify] = useState<string[] | null>(null); // null = everyone
  const [expectedIn, setExpectedIn] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!enabled) {
    return (
      <Screen>
        <LockedFeature
          feature="safeArrival"
          title="Safe Arrival"
          description="Your family is told automatically when you reach home, school or work."
        />
      </Screen>
    );
  }
  if (places.loading || trips.loading) return <Loading />;

  const myPlaces = places.data.filter((p) => p.ownerUid === me.uid);
  const selected = myPlaces.find((p) => p.id === placeId) ?? myPlaces[0] ?? null;
  const notifyUids = notify ?? others.map((m) => m.uid);
  const myActive = trips.data.find((t) => t.uid === me.uid && t.status === 'active');
  const recent = trips.data.filter((t) => t.status !== 'cancelled').slice(0, 6);

  async function onStart() {
    if (!selected) return setError('Add a place first, e.g. Home or School.');
    if (notifyUids.length === 0) return setError('Choose at least one family member to notify.');
    setError('');
    setBusy(true);
    try {
      const id = await startTrip(circle.id, me, selected, notifyUids, can('advancedLocationAlerts') ? expectedIn : null);
      if (!id) {
        Alert.alert(
          'Allow location "all the time"',
          'Safe Arrival needs background location to notice when you arrive. Choose "Allow all the time" in your phone settings, then try again.',
          [{ text: 'Not now', style: 'cancel' }, { text: 'Open settings', onPress: () => Linking.openSettings() }],
        );
      }
    } catch (e) {
      setError(e instanceof AlreadyThereError ? e.message : friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  function toggleNotify(uid: string) {
    setNotify((cur) => {
      const list = cur ?? others.map((m) => m.uid);
      return list.includes(uid) ? list.filter((u) => u !== uid) : [...list, uid];
    });
  }

  return (
    <Screen>
      <View style={{ backgroundColor: colors.primarySoft, borderRadius: radius.lg, paddingVertical: space.lg, alignItems: 'center', gap: space.sm }}>
        <Row style={{ gap: space.md }} accessible={false}>
          <Ionicons name="car-outline" size={52} color={colors.primary} />
          <Text style={{ color: colors.primary, fontSize: fs(28), letterSpacing: 4 }}>······</Text>
          <Ionicons name="location-outline" size={48} color={colors.primary} />
        </Row>
        <Text style={[styles.body, { fontWeight: '600' }]}>Your family is told when you arrive.</Text>
      </View>

      {myActive ? (
        <Card style={{ borderColor: colors.primary, borderWidth: 2 }}>
          <Text style={styles.heading}>On the way to {myActive.destinationName}</Text>
          <Body muted>
            Started {timeOf(myActive.startedAt?.toDate())}. Your family will be told when you arrive. Location is used only until then.
          </Body>
          {myActive.expectedBy && (
            <Body muted>
              {myActive.overdueAlertedAt
                ? 'Your family was told you have not arrived yet.'
                : `If you're not there by ${timeOf(myActive.expectedBy.toDate())}, your family will be alerted.`}
            </Body>
          )}
          <Button title="I've arrived" icon="checkmark" onPress={() => finishTrip(circle.id, myActive.id, 'arrived')} />
          <Button title="Cancel trip" variant="ghost" onPress={() => finishTrip(circle.id, myActive.id, 'cancelled')} />
        </Card>
      ) : (
        <>
          <Text style={styles.label}>Destination</Text>
          {selected ? (
            <View style={[styles.input, { justifyContent: 'center' }]}>
              <Text style={{ fontSize: font.body, color: colors.text }}>{selected.name}</Text>
            </View>
          ) : (
            <Body muted>No places yet. Add the places you often go to.</Body>
          )}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {myPlaces.map((p) => {
              const isSel = p.id === selected?.id;
              return (
                <Pressable
                  key={p.id}
                  onPress={() => setPlaceId(p.id)}
                  onLongPress={() =>
                    Alert.alert(`Delete "${p.name}"?`, undefined, [
                      { text: 'Cancel', style: 'cancel' },
                      { text: 'Delete', style: 'destructive', onPress: () => deletePlace(circle.id, p.id) },
                    ])
                  }
                  accessibilityRole="radio"
                  accessibilityState={{ selected: isSel }}
                  accessibilityHint="Long press to delete"
                  style={{
                    paddingHorizontal: space.md,
                    minHeight: 44,
                    justifyContent: 'center',
                    borderRadius: radius.round,
                    backgroundColor: isSel ? colors.primarySoft : colors.surface,
                    borderWidth: 1,
                    borderColor: isSel ? colors.primary : colors.border,
                  }}
                >
                  <Text style={{ fontSize: font.small, fontWeight: '700', color: isSel ? colors.primaryDark : colors.text }}>{p.name}</Text>
                </Pressable>
              );
            })}
            <Pressable
              onPress={() => router.push('/place')}
              accessibilityRole="button"
              accessibilityLabel="Add a place"
              style={{ paddingHorizontal: space.md, minHeight: 44, justifyContent: 'center', borderRadius: radius.round, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.primary }}
            >
              <Text style={{ fontSize: font.small, fontWeight: '700', color: colors.primary }}>+ Add place</Text>
            </Pressable>
          </View>

          <Text style={styles.label}>Notify</Text>
          {others.length === 0 && <Body muted>Invite family members to your circle first.</Body>}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
            {others.map((m) => {
              const on = notifyUids.includes(m.uid);
              return (
                <Pressable
                  key={m.uid}
                  onPress={() => toggleNotify(m.uid)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={`Notify ${m.displayName}`}
                  style={{ alignItems: 'center', gap: 4, opacity: on ? 1 : 0.4 }}
                >
                  <View style={{ borderWidth: 3, borderColor: on ? colors.primary : 'transparent', borderRadius: 30 }}>
                    <MemberAvatar member={m} size={48} />
                  </View>
                  <Text style={{ fontSize: font.small, color: colors.text }}>{m.displayName.split(' ')[0]}</Text>
                </Pressable>
              );
            })}
          </View>
          <Row style={{ gap: 6 }}>
            <Text style={styles.label}>Alert family if I'm not there in</Text>
            <PlanBadge plan="premium" />
          </Row>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {([null, 30, 60, 120] as (number | null)[]).map((mins) => {
              const isSel = can('advancedLocationAlerts') && expectedIn === mins;
              return (
                <Pressable
                  key={String(mins)}
                  onPress={() => guard('advancedLocationAlerts', () => setExpectedIn(mins))}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: isSel }}
                  style={{
                    paddingHorizontal: space.md,
                    minHeight: 44,
                    justifyContent: 'center',
                    borderRadius: radius.round,
                    backgroundColor: isSel ? colors.primarySoft : colors.surface,
                    borderWidth: 1,
                    borderColor: isSel ? colors.primary : colors.border,
                  }}
                >
                  <Text style={{ fontSize: font.small, fontWeight: '700', color: isSel ? colors.primaryDark : colors.text }}>
                    {mins === null ? 'No alert' : mins < 60 ? `${mins} min` : `${mins / 60} hour${mins > 60 ? 's' : ''}`}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <ErrorText>{error}</ErrorText>
          <Button title="Start trip" onPress={onStart} loading={busy} disabled={!selected || others.length === 0} />
        </>
      )}

      {recent.length > 0 && (
        <Card>
          <Text style={styles.heading}>Recent trips</Text>
          {recent.map((t) => {
            const who = t.uid === me.uid ? 'You' : t.displayName;
            return (
              <Row key={t.id} style={{ paddingVertical: space.xs }}>
                <MemberAvatar member={{ uid: t.uid, displayName: t.displayName }} size={36} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.body, { fontWeight: '700' }]}>
                    {t.status === 'arrived' ? `${who} arrived at ${t.destinationName}` : `${who} → ${t.destinationName}`}
                  </Text>
                  <Text style={styles.hint}>
                    {t.status === 'arrived'
                      ? `${timeOf(t.arrivedAt?.toDate())} · started ${timeOf(t.startedAt?.toDate())}`
                      : `On the way · started ${timeOf(t.startedAt?.toDate())}`}
                  </Text>
                </View>
                {t.status === 'arrived' && <Ionicons name="checkmark" size={22} color={colors.primary} />}
              </Row>
            );
          })}
        </Card>
      )}
    </Screen>
  );
}

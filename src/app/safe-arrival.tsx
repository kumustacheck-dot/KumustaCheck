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
import { t } from '../lib/i18n';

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
          title={t("Safe Arrival")}
          description={t("Your family is told automatically when you reach home, school or work.")}
        />
      </Screen>
    );
  }
  if (places.loading || trips.loading) return <Loading />;

  const myPlaces = places.data.filter((p) => p.ownerUid === me.uid);
  const selected = myPlaces.find((p) => p.id === placeId) ?? myPlaces[0] ?? null;
  const notifyUids = notify ?? others.map((m) => m.uid);
  const myActive = trips.data.find((trip) => trip.uid === me.uid && trip.status === 'active');
  const recent = trips.data.filter((trip) => trip.status !== 'cancelled').slice(0, 6);

  async function onStart() {
    if (!selected) return setError(t("Add a place first, e.g. Home or School."));
    if (notifyUids.length === 0) return setError(t("Choose at least one family member to notify."));
    setError('');
    setBusy(true);
    try {
      const id = await startTrip(circle.id, me, selected, notifyUids, can('advancedLocationAlerts') ? expectedIn : null);
      if (!id) {
        Alert.alert(
          t("Allow location \"all the time\""),
          t("Safe Arrival needs background location to notice when you arrive. Choose \"Allow all the time\" in your phone settings, then try again."),
          [{ text: t("Not now"), style: 'cancel' }, { text: t("Open settings"), onPress: () => Linking.openSettings() }],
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
        <Text style={[styles.body, { fontWeight: '600' }]}>{t("Your family is told when you arrive.")}</Text>
      </View>

      {myActive ? (
        <Card style={{ borderColor: colors.primary, borderWidth: 2 }}>
          <Text style={styles.heading}>{t("On the way to")}{' '}{myActive.destinationName}</Text>
          <Body muted>
            {t("Started")}{' '}{timeOf(myActive.startedAt?.toDate())}. Your family will be told when you arrive. Location is used only until then.
          </Body>
          {myActive.expectedBy && (
            <Body muted>
              {myActive.overdueAlertedAt
                ? t("Your family was told you have not arrived yet.")
                : t("If you're not there by {0}, your family will be alerted.", [timeOf(myActive.expectedBy.toDate())])}
            </Body>
          )}
          <Button title={t("I've arrived")} icon="checkmark" onPress={() => finishTrip(circle.id, myActive.id, 'arrived')} />
          <Button title={t("Cancel trip")} variant="ghost" onPress={() => finishTrip(circle.id, myActive.id, 'cancelled')} />
        </Card>
      ) : (
        <>
          <Text style={styles.label}>{t("Destination")}</Text>
          {selected ? (
            <View style={[styles.input, { justifyContent: 'center' }]}>
              <Text style={{ fontSize: font.body, color: colors.text }}>{selected.name}</Text>
            </View>
          ) : (
            <Body muted>{t("No places yet. Add the places you often go to.")}</Body>
          )}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {myPlaces.map((p) => {
              const isSel = p.id === selected?.id;
              return (
                <Pressable
                  key={p.id}
                  onPress={() => setPlaceId(p.id)}
                  onLongPress={() =>
                    Alert.alert(t("Delete \"{0}\"?", [p.name]), undefined, [
                      { text: t("Cancel"), style: 'cancel' },
                      { text: t("Delete"), style: 'destructive', onPress: () => deletePlace(circle.id, p.id) },
                    ])
                  }
                  accessibilityRole="radio"
                  accessibilityState={{ selected: isSel }}
                  accessibilityHint={t("Long press to delete")}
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
              accessibilityLabel={t("Add a place")}
              style={{ paddingHorizontal: space.md, minHeight: 44, justifyContent: 'center', borderRadius: radius.round, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.primary }}
            >
              <Text style={{ fontSize: font.small, fontWeight: '700', color: colors.primary }}>{t("+ Add place")}</Text>
            </Pressable>
          </View>

          <Text style={styles.label}>{t("Notify")}</Text>
          {others.length === 0 && <Body muted>{t("Invite family members to your circle first.")}</Body>}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
            {others.map((m) => {
              const on = notifyUids.includes(m.uid);
              return (
                <Pressable
                  key={m.uid}
                  onPress={() => toggleNotify(m.uid)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={t("Notify {0}", [m.displayName])}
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
            <Text style={styles.label}>{t("Alert family if I'm not there in")}</Text>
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
                    {mins === null ? t("No alert") : mins < 60 ? t("{0} min", [mins]) : t("{0} hour{1}", [mins / 60, mins > 60 ? 's' : ''])}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <ErrorText>{error}</ErrorText>
          <Button title={t("Start trip")} onPress={onStart} loading={busy} disabled={!selected || others.length === 0} />
        </>
      )}

      {recent.length > 0 && (
        <Card>
          <Text style={styles.heading}>{t("Recent trips")}</Text>
          {recent.map((trip) => {
            const who = trip.uid === me.uid ? t("You") : trip.displayName;
            return (
              <Row key={trip.id} style={{ paddingVertical: space.xs }}>
                <MemberAvatar member={{ uid: trip.uid, displayName: trip.displayName }} size={36} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.body, { fontWeight: '700' }]}>
                    {trip.status === 'arrived' ? t("{0} arrived at {1}", [who, trip.destinationName]) : `${who} → ${trip.destinationName}`}
                  </Text>
                  <Text style={styles.hint}>
                    {trip.status === 'arrived'
                      ? t("{0} · started {1}", [timeOf(trip.arrivedAt?.toDate()), timeOf(trip.startedAt?.toDate())])
                      : t("On the way · started {0}", [timeOf(trip.startedAt?.toDate())])}
                  </Text>
                </View>
                {trip.status === 'arrived' && <Ionicons name="checkmark" size={22} color={colors.primary} />}
              </Row>
            );
          })}
        </Card>
      )}
    </Screen>
  );
}

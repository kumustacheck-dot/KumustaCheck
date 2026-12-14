import { useEffect, useState } from 'react';
import { Alert, Linking, Pressable, Switch, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { collection, limit, orderBy, query } from '@react-native-firebase/firestore';
import { Body, Button, Card, Row, Screen, styles, type IconName } from '../../components/ui';
import { MemberAvatar } from '../../components/family';
import { PlaceText } from '../../components/LocationLink';
import { FamilyMap, FamilyPinList, familyPins } from '../../components/FamilyMap';
import { PlanBadge, useFeatureGate } from '../../components/plan';
import { useCircle } from '../../context/SessionContext';
import { answerLocationRequest, requestLocation, updateMyMember } from '../../lib/api';
import { isSharingLocation, startLiveSharing, stopAllLocationSharing, stopLiveSharing } from '../../lib/background';
import { mapsUrl, relativeTime } from '../../lib/dates';
import { friendlyError } from '../../lib/errors';
import { mapsEnabled } from '../../lib/maps';
import { activeStatus, statusLabel } from '../../lib/memberStatus';
import { db } from '../../lib/firebase';
import { getCurrentLocation } from '../../lib/location';
import { describeDays } from '../../lib/schedules';
import type { PlanId } from '../../lib/plans';
import { colors, font, radius, space } from '../../lib/theme';
import type { LocationRequest, Member } from '../../lib/types';
import { useLiveQuery } from '../../lib/useLiveQuery';

/** Current time, refreshed every 30 seconds (live sharing expiry, "x min ago"). */
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** Caption under the family map or list. */
function locationHint(total: number, live: number) {
  if (total === 0) return 'No one is sharing a location right now.';
  const open = mapsEnabled ? 'Tap a pin for details' : 'Tap a name to open their location in Maps';
  if (live === 0) return `${open}.`;
  const others = total > live ? ' · others show their last shared location' : '';
  return `${live} sharing live${others}. ${open}.`;
}

export default function LocationScreen() {
  const { circle, me, members } = useCircle();
  const { can, guard } = useFeatureGate();
  const now = useNow();
  const [asking, setAsking] = useState(false);
  const [liveBusy, setLiveBusy] = useState(false);
  const [stopping, setStopping] = useState(false);
  const others = members.filter((m) => m.uid !== me.uid);

  const requests = useLiveQuery<LocationRequest>(
    query(collection(db, 'circles', circle.id, 'locationRequests'), orderBy('createdAt', 'desc'), limit(30)),
    `locreq:${circle.id}`,
  );
  const incoming = requests.data.filter((r) => r.toUid === me.uid && r.status === 'pending');
  const outgoing = requests.data.filter((r) => r.fromUid === me.uid).slice(0, 3);
  const pins = familyPins(members, now);
  const myStatus = activeStatus(me, now);
  const liveUntil = me.liveUntil?.toMillis() ?? 0;
  const myLive = liveUntil > now;

  async function ask(target: Member) {
    try {
      await requestLocation(circle.id, me, target);
      setAsking(false);
      Alert.alert('Request sent', `${target.displayName} will be asked to share their location.`);
    } catch (e) {
      Alert.alert('Could not send request', friendlyError(e));
    }
  }

  async function respond(req: LocationRequest, accept: boolean) {
    try {
      let loc = null;
      if (accept) {
        loc = await getCurrentLocation();
        if (!loc) return Alert.alert('Location unavailable', 'Please allow location access in your phone settings and try again.');
      }
      await answerLocationRequest(circle.id, req.id, me, loc);
    } catch (e) {
      Alert.alert('Could not respond', friendlyError(e));
    }
  }

  async function goLive(hours: number) {
    setLiveBusy(true);
    try {
      const ok = await startLiveSharing(circle.id, me.uid, hours);
      if (!ok) {
        Alert.alert(
          'Allow location "all the time"',
          'Live location needs background location access. Choose "Allow all the time" in your phone settings, then try again.',
          [{ text: 'Not now', style: 'cancel' }, { text: 'Open settings', onPress: () => Linking.openSettings() }],
        );
      }
    } catch (e) {
      Alert.alert('Could not start live location', friendlyError(e));
    } finally {
      setLiveBusy(false);
    }
  }

  function confirmStopSharing() {
    const hasSchedules = (me.locationSchedules?.length ?? 0) > 0;
    Alert.alert(
      'Stop sharing your location?',
      'Your family will no longer see where you are' +
        (myLive ? ', and live location turns off' : '') +
        (hasSchedules ? '. Your location schedules will be turned off too' : '') +
        ". We'll let them know you stopped. You can share again anytime.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Stop sharing',
          style: 'destructive',
          onPress: async () => {
            setStopping(true);
            try {
              await stopAllLocationSharing(circle.id, me);
              Alert.alert('Location sharing stopped', 'Your family has been told.');
            } catch (e) {
              Alert.alert('Could not stop sharing', friendlyError(e));
            } finally {
              setStopping(false);
            }
          },
        },
      ],
    );
  }

  function toggleLive(on: boolean) {
    guard('liveLocation', () => {
      if (!on) {
        setLiveBusy(true);
        stopLiveSharing(circle.id, me, circle.plan)
          .catch((e) => Alert.alert('Could not stop', friendlyError(e)))
          .finally(() => setLiveBusy(false));
        return;
      }
      Alert.alert('Share live location', 'Your family will see where you are until the time you choose. You can stop anytime.', [
        { text: 'Cancel', style: 'cancel' },
        { text: '1 hour', onPress: () => goLive(1) },
        { text: '4 hours', onPress: () => goLive(4) },
        { text: '24 hours', onPress: () => goLive(24) },
      ]);
    });
  }

  const liveUntilText = myLive
    ? `Visible until ${new Date(liveUntil).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · tap to stop`
    : 'Visible until you turn it off';

  const schedules = can('customSharingSchedules') ? me.locationSchedules ?? [] : [];
  const scheduleText =
    schedules.length === 0
      ? 'Share automatically at set times'
      : schedules.map((s) => `${s.label} (${describeDays(s.days)})`).join(' · ');

  return (
    <Screen>
      {can('liveLocation') ? (
        <View style={{ gap: space.xs }}>
          <FamilyMap pins={pins} myUid={me.uid} />
          {/* Without a map, the empty list already says no one has shared. */}
          {(mapsEnabled || pins.length > 0) && (
            <Text style={styles.hint}>
              {locationHint(pins.length, pins.filter((p) => p.live).length)}
            </Text>
          )}
        </View>
      ) : (
        <Card style={{ backgroundColor: colors.primarySoft, borderColor: colors.primaryHalo }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text style={styles.heading}>Last shared locations</Text>
            <Pressable onPress={() => guard('liveLocation', () => {})} accessibilityRole="button" accessibilityLabel="Live family map, Family Plus">
              <Row style={{ gap: 4 }}>
                <Ionicons name="map-outline" size={18} color={colors.primaryDark} />
                <PlanBadge plan="plus" />
              </Row>
            </Pressable>
          </Row>
          <FamilyPinList pins={pins} myUid={me.uid} emptyText="No one has shared a location yet." />
        </Card>
      )}

      {incoming.map((r) => (
        <Card key={r.id} style={{ borderColor: colors.primary, borderWidth: 2 }}>
          <Text style={[styles.body, { fontWeight: '700' }]}>{r.fromName} asked for your location</Text>
          <Body muted>Sent {relativeTime(r.createdAt?.toDate())}. Your location is sent once and not tracked.</Body>
          <Row>
            <Button title="Decline" variant="secondary" onPress={() => respond(r, false)} style={{ flex: 1 }} />
            <Button title="Share" icon="navigate" onPress={() => respond(r, true)} style={{ flex: 1 }} />
          </Row>
        </Card>
      ))}

      <Pressable
        onPress={() => router.push('/status')}
        accessibilityRole="button"
        accessibilityLabel={myStatus ? `My status: ${statusLabel(myStatus)}. Change` : 'Tell your family where you are or where you are going'}
        style={({ pressed }) => [
          {
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.md,
            padding: space.md,
            borderRadius: radius.lg,
            borderWidth: 1,
            borderColor: colors.primaryHalo,
            backgroundColor: colors.primarySoft,
            opacity: pressed ? 0.85 : 1,
          },
        ]}
      >
        <Ionicons name={myStatus?.kind === 'heading' ? 'navigate-outline' : 'flag-outline'} size={24} color={colors.primaryDark} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.body, { fontWeight: '700', color: colors.primaryDark }]}>
            {myStatus ? statusLabel(myStatus) : 'Where are you? Where are you going?'}
          </Text>
          <Text style={styles.hint}>
            {myStatus ? `${relativeTime(myStatus.at?.toDate()) || 'Just now'} · tap to change` : 'Tell your family in words, e.g. "At School" or "Heading home"'}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={colors.primaryDark} />
      </Pressable>

      <Row>
        <Button
          title="Send my location"
          icon="navigate"
          onPress={() => router.push('/share-location')}
          style={{ flex: 1, paddingHorizontal: space.sm }}
        />
        <Button
          title="Ask for location"
          variant="secondary"
          onPress={() => guard('onDemandLocation', () => setAsking((a) => !a))}
          style={{ flex: 1, paddingHorizontal: space.sm }}
        />
      </Row>

      {isSharingLocation(me, now) && (
        <Button
          title={stopping ? 'Stopping…' : 'Stop sharing my location'}
          icon="eye-off-outline"
          variant="dangerOutline"
          onPress={confirmStopSharing}
          loading={stopping}
        />
      )}

      {asking && (
        <Card>
          <Text style={styles.heading}>Whose location?</Text>
          {others.length === 0 && <Body muted>Invite family members first.</Body>}
          {others.map((m) => (
            <Row key={m.uid} style={{ paddingVertical: space.xs }}>
              <MemberAvatar member={m} size={36} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.body, { fontWeight: '700' }]}>{m.displayName}</Text>
                {!m.allowLocationRequests && <Text style={styles.hint}>Hasn't turned on location requests</Text>}
              </View>
              <Button
                title="Ask"
                variant="secondary"
                onPress={() => ask(m)}
                disabled={!m.allowLocationRequests}
                style={{ minHeight: 44, paddingHorizontal: space.md }}
              />
            </Row>
          ))}
        </Card>
      )}

      {outgoing.length > 0 && (
        <Card>
          <Text style={styles.heading}>My requests</Text>
          {outgoing.map((r) => (
            <Row key={r.id} style={{ justifyContent: 'space-between', paddingVertical: 4 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.body}>{r.toName}</Text>
                {r.status === 'shared' && <PlaceText point={r.location} prefix="Near " />}
              </View>
              {r.status === 'shared' && r.location ? (
                <Pressable onPress={() => Linking.openURL(mapsUrl(r.location!.latitude, r.location!.longitude))} accessibilityRole="link">
                  <Text style={{ color: colors.primary, fontWeight: '700', fontSize: font.small }}>Shared · Open map</Text>
                </Pressable>
              ) : (
                <Text style={[styles.hint, r.status === 'declined' && { color: colors.call }]}>
                  {r.status === 'declined' ? 'Declined' : 'Waiting…'}
                </Text>
              )}
            </Row>
          ))}
        </Card>
      )}

      <Card style={{ gap: 0 }}>
        <Text style={[styles.heading, { marginBottom: space.sm }]}>My sharing settings</Text>
        <SettingRow icon="location-outline" title="Share only when I tap" plan="free" subtitle="Free · your choice every time" value disabled />
        <SettingRow
          icon="chatbox-outline"
          title="Allow requests"
          plan="basic"
          subtitle="Family must ask; you approve each one"
          value={!!me.allowLocationRequests && can('onDemandLocation')}
          onChange={(v) =>
            guard('onDemandLocation', () =>
              updateMyMember(circle.id, me.uid, { allowLocationRequests: v }).catch((e) => Alert.alert('Could not save', friendlyError(e))),
            )
          }
        />
        <SettingRow
          icon="pulse-outline"
          title="Live location"
          plan="plus"
          subtitle={liveUntilText}
          value={myLive && can('liveLocation')}
          disabled={liveBusy}
          onChange={toggleLive}
        />
        <Pressable
          onPress={() => guard('customSharingSchedules', () => router.push('/location-schedules'))}
          accessibilityRole="button"
          accessibilityLabel="Location schedules, Family Premium. Share automatically at set times"
        >
          <SettingRow
            icon="time-outline"
            title="Location schedules"
            plan="premium"
            subtitle={scheduleText}
            chevron
          />
        </Pressable>
        <Pressable
          onPress={() => guard('safeArrival', () => router.push('/safe-arrival'))}
          accessibilityRole="button"
          accessibilityLabel="Safe Arrival, Family Plus. Tell family when you reach a place"
        >
          <SettingRow icon="flag-outline" title="Safe Arrival" plan="plus" subtitle="Tell family when you reach a place" chevron />
        </Pressable>
      </Card>

      <Text style={{ fontSize: font.small, color: colors.textMuted, marginBottom: space.md }}>
        You control what you share and with whom. Your location is only shared when you tap, approve a request, turn on live
        location, start a Safe Arrival trip, or during the schedules you set.
      </Text>
    </Screen>
  );
}

function SettingRow({
  icon,
  title,
  plan,
  subtitle,
  value,
  disabled,
  onChange,
  chevron,
}: {
  icon: IconName;
  title: string;
  plan: PlanId;
  subtitle: string;
  value?: boolean;
  disabled?: boolean;
  onChange?: (v: boolean) => void;
  chevron?: boolean;
}) {
  return (
    <Row style={{ paddingVertical: space.sm, borderTopWidth: 1, borderTopColor: colors.border }}>
      <View style={{ width: 40, height: 40, borderRadius: radius.md, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={20} color={colors.primary} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Row style={{ gap: 6, flexWrap: 'wrap' }}>
          <Text style={[styles.body, { fontWeight: '700' }]}>{title}</Text>
          <PlanBadge plan={plan} />
        </Row>
        <Text style={styles.hint}>{subtitle}</Text>
      </View>
      {chevron ? (
        <Ionicons name="chevron-forward" size={22} color={colors.textMuted} />
      ) : (
        <Switch
          value={!!value}
          onValueChange={onChange}
          disabled={disabled}
          trackColor={{ true: colors.primary, false: colors.border }}
          thumbColor={colors.white}
          accessibilityLabel={title}
        />
      )}
    </Row>
  );
}

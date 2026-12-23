// Home dashboard sections: what the family has been up to, at a glance.
// Each card reads live from Firestore and links to the full screen.
import { useState, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { collection, limit, orderBy, query } from '@react-native-firebase/firestore';
import { Body, Card, Row, styles, type IconName } from './ui';
import { MemberAvatar } from './family';
import { NOTICE_LOOK } from './noticeLook';
import { FeatureBadge, PlanBadge, useFeatureGate } from './plan';
import { useCircle } from '../context/SessionContext';
import { upcoming } from '../lib/calendar';
import { db } from '../lib/firebase';
import { formatTime, relativeTime } from '../lib/dates';
import type { Feature } from '../lib/plans';
import { colors, font, radius, space } from '../lib/theme';
import type { AppNotification, CalendarEvent, Post, Trip } from '../lib/types';
import { useLiveQuery } from '../lib/useLiveQuery';
import { readLocal, writeLocal } from '../lib/localStore';
import { fs } from '../lib/textSize';
import { t } from '../lib/i18n';
import { tidyNotice } from '../lib/noticeText';

/** Card title with an optional "See all" link on the right. */
function CardHeader({ icon, title, badge, linkLabel = t("See all"), href }: {
  icon: IconName;
  title: string;
  badge?: ReactNode;
  linkLabel?: string;
  href?: Href;
}) {
  return (
    <Row style={{ justifyContent: 'space-between' }}>
      <Row style={{ gap: space.sm, flexShrink: 1 }}>
        <Ionicons name={icon} size={22} color={colors.primary} />
        <Text style={[styles.heading, { flexShrink: 1 }]}>{title}</Text>
        {badge}
      </Row>
      {href && (
        <Pressable onPress={() => router.push(href)} accessibilityRole="link" hitSlop={10}>
          <Text style={{ color: colors.primaryDark, fontWeight: '700', fontSize: font.small }}>{linkLabel}</Text>
        </Pressable>
      )}
    </Row>
  );
}

/** The latest alerts and family activity from my notifications inbox. */
export function AlertsCard() {
  const { user, members } = useCircle();
  const items = useLiveQuery<AppNotification>(
    query(collection(db, 'users', user.uid, 'notifications'), orderBy('createdAt', 'desc'), limit(4)),
    `home-notifications:${user.uid}`,
  );
  const unread = items.data.filter((n) => !n.read).length;

  return (
    <Card>
      <CardHeader
        icon="notifications-outline"
        title={unread ? t("Alerts & activity ({0} new)", [unread]) : t("Alerts & activity")}
        href="/notifications"
      />
      {!items.loading && items.data.length === 0 && (
        <Body muted>{t("Check-ins, missed check-ins, SOS alerts and family news will show up here.")}</Body>
      )}
      {items.data.map((n) => {
        const look = NOTICE_LOOK[n.type] ?? NOTICE_LOOK.circle;
        const words = tidyNotice(n, members);
        return (
          <Pressable
            key={n.id}
            onPress={() => router.push((n.url || '/notifications') as Href)}
            accessibilityRole="button"
            accessibilityLabel={`${n.read ? '' : t("New. ")}${words.title}. ${words.body}`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm }}
          >
            <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: look.bg, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={look.icon} size={18} color={look.color} />
            </View>
            <View style={{ flex: 1 }}>
              <Row style={{ gap: 6, flexWrap: 'wrap' }}>
                <Text style={[styles.body, { fontWeight: n.read ? '600' : '800', flexShrink: 1 }]} numberOfLines={2}>
                  {words.title}
                </Text>
                {look.plan && <PlanBadge plan={look.plan} />}
              </Row>
              <Text style={styles.hint}>{relativeTime(n.createdAt?.toDate())}</Text>
            </View>
            {!n.read && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary }} />}
          </Pressable>
        );
      })}
    </Card>
  );
}

/** Safe Arrival trips in progress (Family Plus). Hidden when nobody is travelling. */
export function OnTheWayCard() {
  const { circle, members } = useCircle();
  const { can } = useFeatureGate();
  const enabled = can('safeArrival');
  const trips = useLiveQuery<Trip>(
    enabled ? query(collection(db, 'circles', circle.id, 'trips'), orderBy('startedAt', 'desc'), limit(20)) : null,
    `home-trips:${circle.id}:${enabled}`,
  );
  const active = trips.data.filter((trip) => trip.status === 'active');
  if (!enabled || active.length === 0) return null;

  return (
    <Card>
      <CardHeader icon="car-outline" title={t("On the way")} badge={<FeatureBadge feature="safeArrival" />} href="/safe-arrival" />
      {active.map((trip) => {
        const member = members.find((m) => m.uid === trip.uid) ?? { uid: trip.uid, displayName: trip.displayName };
        return (
          <Row key={trip.id} style={{ paddingVertical: space.xs }}>
            <MemberAvatar member={member} size={36} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.body, { fontWeight: '700' }]}>
                {trip.displayName} → {trip.destinationName}
              </Text>
              <Text style={styles.hint}>
                {t("Started")}{' '}{relativeTime(trip.startedAt?.toDate())}
                {trip.expectedBy ? t(" · expected by {0}", [trip.expectedBy.toDate().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })]) : ''}
              </Text>
            </View>
          </Row>
        );
      })}
    </Card>
  );
}

function postSummary(p: Post): string {
  if (p.type === 'photo') return p.text ? t("Photo: {0}", [p.text]) : t("Shared a photo");
  if (p.type === 'voice') return t("Sent a voice message");
  if (p.type === 'location') return p.text ? t("Location: {0}", [p.text]) : t("Shared their location");
  return p.text;
}

/** The newest posts from Family Updates. */
export function LatestUpdatesCard() {
  const { circle, members } = useCircle();
  const posts = useLiveQuery<Post>(
    query(collection(db, 'circles', circle.id, 'posts'), orderBy('createdAt', 'desc'), limit(2)),
    `home-posts:${circle.id}`,
  );

  return (
    <Card>
      <CardHeader icon="newspaper-outline" title={t("Family updates")} href="/feed" />
      {!posts.loading && posts.data.length === 0 && (
        <Pressable onPress={() => router.push({ pathname: '/compose', params: { mode: 'text' } })} accessibilityRole="button">
          <Body style={{ color: colors.primaryDark, fontWeight: '600' }}>{t("+ Share the first update with your family")}</Body>
        </Pressable>
      )}
      {posts.data.map((p) => {
        const member = members.find((m) => m.uid === p.authorId) ?? { uid: p.authorId, displayName: p.authorName };
        const hearts = Object.values(p.reactions ?? {}).filter(Boolean).length;
        return (
          <Pressable
            key={p.id}
            onPress={() => router.push(`/post/${p.id}`)}
            accessibilityRole="button"
            style={{ flexDirection: 'row', gap: space.md, paddingVertical: space.sm }}
          >
            <MemberAvatar member={member} size={36} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.hint}>
                <Text style={{ fontWeight: '700', color: colors.text }}>{p.authorName}</Text> · {relativeTime(p.createdAt?.toDate())}
              </Text>
              <Text style={styles.body} numberOfLines={2}>
                {postSummary(p)}
              </Text>
              {(hearts > 0 || (p.commentCount ?? 0) > 0) && (
                <Row style={{ gap: space.xs }}>
                  <Ionicons name="heart-outline" size={16} color={colors.textMuted} />
                  <Text style={styles.hint}>{hearts}</Text>
                  <Ionicons name="chatbubble-outline" size={15} color={colors.textMuted} style={{ marginLeft: space.sm }} />
                  <Text style={styles.hint}>{p.commentCount ?? 0}</Text>
                </Row>
              )}
            </View>
          </Pressable>
        );
      })}
    </Card>
  );
}

/** The next few Family Calendar events (Family Basic). */
export function ComingUpCard({ today }: { today: string }) {
  const { circle } = useCircle();
  const { can } = useFeatureGate();
  const enabled = can('familyCalendar');
  const events = useLiveQuery<CalendarEvent>(
    enabled ? collection(db, 'circles', circle.id, 'events') : null,
    `home-events:${circle.id}:${enabled}`,
  );
  if (!enabled) return null;
  const next = upcoming(events.data, today, 30).slice(0, 3);

  return (
    <Card>
      <CardHeader icon="calendar-outline" title={t("Coming up")} badge={<FeatureBadge feature="familyCalendar" />} href="/calendar" />
      {!events.loading && next.length === 0 && <Body muted>{t("Nothing on the family calendar in the next 30 days.")}</Body>}
      {next.map(({ event, date }) => {
        const d = new Date(`${date}T00:00:00`);
        return (
          <Row key={`${event.id}-${date}`} style={{ paddingVertical: space.xs }}>
            <View style={{ width: 44, alignItems: 'center' }}>
              <Text style={{ fontSize: fs(12), fontWeight: '700', color: colors.textMuted }}>
                {d.toLocaleDateString([], { month: 'short' }).toUpperCase()}
              </Text>
              <Text style={{ fontSize: font.large, fontWeight: '800', color: colors.text }}>{d.getDate()}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.body, { fontWeight: '700' }]}>{event.title}</Text>
              <Text style={styles.hint}>
                {event.kind === 'milestone' ? t("Milestone · ") : ''}
                {event.time ? formatTime(event.time) : t("All day")}
              </Text>
            </View>
          </Row>
        );
      })}
    </Card>
  );
}

interface Tile {
  title: string;
  icon: IconName;
  href: Href;
  feature?: Feature;
}

const TILES: Tile[] = [
  { title: t("Family updates"), icon: 'newspaper-outline', href: '/feed' },
  { title: t("Location"), icon: 'location-outline', href: '/location' },
  { title: t("Check-in history"), icon: 'time-outline', href: '/history' },
  { title: t("Routines"), icon: 'list-outline', href: '/routines' },
  { title: t("Calendar"), icon: 'calendar-outline', href: '/calendar', feature: 'familyCalendar' },
  { title: t("Safe Arrival"), icon: 'car-outline', href: '/safe-arrival', feature: 'safeArrival' },
  { title: t("Family Pulse"), icon: 'pulse-outline', href: '/pulse', feature: 'familyPulse' },
  { title: t("Reports"), icon: 'bar-chart-outline', href: '/reports', feature: 'activityReports' },
];

/** Shortcuts to every feature, with the plan label on the paid ones. */
/** All features as tiles. Tap the heading to hide or show them; the choice is remembered on this phone. */
export function FeatureGrid() {
  const { can, guard } = useFeatureGate();
  const [hidden, setHidden] = useState(() => readLocal().featuresHidden === true);
  function toggle() {
    setHidden(!hidden);
    writeLocal({ featuresHidden: !hidden });
  }
  return (
    <View style={{ gap: space.sm }}>
      <Pressable
        onPress={toggle}
        accessibilityRole="button"
        accessibilityState={{ expanded: !hidden }}
        accessibilityLabel={t("Everything in KumustaCheck")}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          minHeight: 48,
          paddingHorizontal: space.md,
          paddingVertical: space.sm,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surface,
          opacity: pressed ? 0.8 : 1,
        })}
      >
        <Row style={{ gap: space.sm, flex: 1 }}>
          <Ionicons name="apps-outline" size={22} color={colors.primary} />
          <Text style={[styles.heading, { flex: 1 }]}>{t("Everything in KumustaCheck")}</Text>
        </Row>
        <Row style={{ gap: 4 }}>
          <Text style={{ color: colors.primary, fontWeight: '700', fontSize: font.small }}>{hidden ? t("Show") : t("Hide")}</Text>
          <Ionicons name={hidden ? 'chevron-down' : 'chevron-up'} size={20} color={colors.primary} />
        </Row>
      </Pressable>
      {!hidden && (
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {TILES.map((tile) => {
          const locked = tile.feature != null && !can(tile.feature);
          const open = () => router.push(tile.href);
          return (
            <Pressable
              key={tile.title}
              onPress={() => (tile.feature ? guard(tile.feature, open) : open())}
              accessibilityRole="button"
              accessibilityLabel={`${tile.title}${locked ? t(", locked") : ''}`}
              style={({ pressed }) => ({
                flexBasis: '48%',
                flexGrow: 1,
                minHeight: 88,
                padding: space.md,
                gap: space.xs,
                borderRadius: radius.md,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.surface,
                opacity: pressed ? 0.8 : 1,
              })}
            >
              <Row style={{ justifyContent: 'space-between' }}>
                <Ionicons name={locked ? 'lock-closed-outline' : tile.icon} size={26} color={locked ? colors.textMuted : colors.primary} />
                {tile.feature && <FeatureBadge feature={tile.feature} />}
              </Row>
              <Text style={[styles.body, { fontWeight: '700', color: locked ? colors.textMuted : colors.text }]}>{tile.title}</Text>
            </Pressable>
          );
        })}
      </View>
      )}
    </View>
  );
}

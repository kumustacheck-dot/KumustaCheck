// Home dashboard sections: what the family has been up to, at a glance.
// Each card reads live from Firestore and links to the full screen.
import type { ReactNode } from 'react';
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
import { fs } from '../lib/textSize';

/** Card title with an optional "See all" link on the right. */
function CardHeader({ icon, title, badge, linkLabel = 'See all', href }: {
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
  const { user } = useCircle();
  const items = useLiveQuery<AppNotification>(
    query(collection(db, 'users', user.uid, 'notifications'), orderBy('createdAt', 'desc'), limit(4)),
    `home-notifications:${user.uid}`,
  );
  const unread = items.data.filter((n) => !n.read).length;

  return (
    <Card>
      <CardHeader
        icon="notifications-outline"
        title={unread ? `Alerts & activity (${unread} new)` : 'Alerts & activity'}
        href="/notifications"
      />
      {!items.loading && items.data.length === 0 && (
        <Body muted>Check-ins, missed check-ins, SOS alerts and family news will show up here.</Body>
      )}
      {items.data.map((n) => {
        const look = NOTICE_LOOK[n.type] ?? NOTICE_LOOK.circle;
        return (
          <Pressable
            key={n.id}
            onPress={() => router.push((n.url || '/notifications') as Href)}
            accessibilityRole="button"
            accessibilityLabel={`${n.read ? '' : 'New. '}${n.title}. ${n.body}`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm }}
          >
            <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: look.bg, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={look.icon} size={18} color={look.color} />
            </View>
            <View style={{ flex: 1 }}>
              <Row style={{ gap: 6, flexWrap: 'wrap' }}>
                <Text style={[styles.body, { fontWeight: n.read ? '600' : '800', flexShrink: 1 }]} numberOfLines={2}>
                  {n.title}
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
  const active = trips.data.filter((t) => t.status === 'active');
  if (!enabled || active.length === 0) return null;

  return (
    <Card>
      <CardHeader icon="car-outline" title="On the way" badge={<FeatureBadge feature="safeArrival" />} href="/safe-arrival" />
      {active.map((t) => {
        const member = members.find((m) => m.uid === t.uid) ?? { uid: t.uid, displayName: t.displayName };
        return (
          <Row key={t.id} style={{ paddingVertical: space.xs }}>
            <MemberAvatar member={member} size={36} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.body, { fontWeight: '700' }]}>
                {t.displayName} → {t.destinationName}
              </Text>
              <Text style={styles.hint}>
                Started {relativeTime(t.startedAt?.toDate())}
                {t.expectedBy ? ` · expected by ${t.expectedBy.toDate().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : ''}
              </Text>
            </View>
          </Row>
        );
      })}
    </Card>
  );
}

function postSummary(p: Post): string {
  if (p.type === 'photo') return p.text ? `📷 ${p.text}` : '📷 Shared a photo';
  if (p.type === 'voice') return '🎙️ Sent a voice message';
  if (p.type === 'location') return p.text ? `📍 ${p.text}` : '📍 Shared their location';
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
      <CardHeader icon="newspaper-outline" title="Family updates" href="/feed" />
      {!posts.loading && posts.data.length === 0 && (
        <Pressable onPress={() => router.push({ pathname: '/compose', params: { mode: 'text' } })} accessibilityRole="button">
          <Body style={{ color: colors.primaryDark, fontWeight: '600' }}>+ Share the first update with your family</Body>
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
                <Text style={styles.hint}>
                  ♡ {hearts} · 💬 {p.commentCount ?? 0}
                </Text>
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
      <CardHeader icon="calendar-outline" title="Coming up" badge={<FeatureBadge feature="familyCalendar" />} href="/calendar" />
      {!events.loading && next.length === 0 && <Body muted>Nothing on the family calendar in the next 30 days.</Body>}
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
                {event.kind === 'milestone' ? 'Milestone · ' : ''}
                {event.time ? formatTime(event.time) : 'All day'}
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
  { title: 'Family updates', icon: 'newspaper-outline', href: '/feed' },
  { title: 'Location', icon: 'location-outline', href: '/location' },
  { title: 'Check-in history', icon: 'time-outline', href: '/history' },
  { title: 'Routines', icon: 'list-outline', href: '/routines' },
  { title: 'Calendar', icon: 'calendar-outline', href: '/calendar', feature: 'familyCalendar' },
  { title: 'Safe Arrival', icon: 'car-outline', href: '/safe-arrival', feature: 'safeArrival' },
  { title: 'Family Pulse', icon: 'pulse-outline', href: '/pulse', feature: 'familyPulse' },
  { title: 'Reports', icon: 'bar-chart-outline', href: '/reports', feature: 'activityReports' },
];

/** Shortcuts to every feature, with the plan label on the paid ones. */
export function FeatureGrid() {
  const { can, guard } = useFeatureGate();
  return (
    <View style={{ gap: space.sm }}>
      <Text style={styles.heading}>Everything in KumustaCheck</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {TILES.map((t) => {
          const locked = t.feature != null && !can(t.feature);
          const open = () => router.push(t.href);
          return (
            <Pressable
              key={t.title}
              onPress={() => (t.feature ? guard(t.feature, open) : open())}
              accessibilityRole="button"
              accessibilityLabel={`${t.title}${locked ? ', locked' : ''}`}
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
                <Ionicons name={locked ? 'lock-closed-outline' : t.icon} size={26} color={locked ? colors.textMuted : colors.primary} />
                {t.feature && <FeatureBadge feature={t.feature} />}
              </Row>
              <Text style={[styles.body, { fontWeight: '700', color: locked ? colors.textMuted : colors.text }]}>{t.title}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

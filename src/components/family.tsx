import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Row, styles } from './ui';
import { LocationLink } from './LocationLink';
import { formatTime, relativeTime } from '../lib/dates';
import { activeStatus, statusLabel } from '../lib/memberStatus';
import { callMember } from '../lib/phone';
import { checkInStatus, type CheckInStatus } from '../lib/status';
import { colors, font, radius, space } from '../lib/theme';
import type { Member, Post } from '../lib/types';
import { useCircle } from '../context/SessionContext';
import { useMomentMedia } from '../lib/media';

// Soft avatar colours, one per member (stable by uid), as on the mockup.
const AVATAR_COLORS = ['#3F7FBF', '#B0417A', '#2E7D32', '#8E5CC2', '#C25A12', '#00838F'];
export function avatarColor(uid: string): string {
  let h = 0;
  for (const ch of uid) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

export function MemberAvatar({ member, size = 40 }: { member: { uid: string; displayName: string }; size?: number }) {
  return <Avatar name={member.displayName} size={size} color={avatarColor(member.uid)} />;
}

/** Orange "Call" pill used for missed check-ins and SOS. */
export function CallButton({ member, label = 'Call' }: { member: Member; label?: string }) {
  return (
    <Pressable
      onPress={() => callMember(member)}
      accessibilityRole="button"
      accessibilityLabel={`Call ${member.displayName}`}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: colors.call,
        paddingHorizontal: space.md,
        minHeight: 44,
        borderRadius: radius.round,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <Ionicons name="call" size={18} color={colors.white} />
      <Text style={{ color: colors.white, fontWeight: '700', fontSize: font.body }}>{label}</Text>
    </Pressable>
  );
}

/** Round green phone icon button, as on the SOS screen. */
export function CallIconButton({ member }: { member: Member }) {
  return (
    <Pressable
      onPress={() => callMember(member)}
      accessibilityRole="button"
      accessibilityLabel={`Call ${member.displayName}`}
      hitSlop={6}
      style={({ pressed }) => ({
        width: 48,
        height: 48,
        borderRadius: 24,
        backgroundColor: colors.primarySoft,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Ionicons name="call-outline" size={22} color={colors.primary} />
    </Pressable>
  );
}

function statusDetail(member: Member, status: CheckInStatus, today: string): string {
  if (status === 'ok' && member.lastCheckInAt) {
    return `Checked in at ${member.lastCheckInAt.toDate().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
  }
  if (status === 'missed') {
    const followUp = member.lastFollowUp?.date === today ? ` · ${member.lastFollowUp.byName} checked on them` : '';
    return `Missed ${formatTime(member.checkInTime)} check-in${followUp}`;
  }
  return `Due by ${formatTime(member.checkInTime)}`;
}

/** "At School · 20 min ago" / "Heading to Lola's house", when the member has a recent status. */
export function StatusLine({ member }: { member: Member }) {
  const s = activeStatus(member);
  if (!s) return null;
  const ago = relativeTime(s.at?.toDate());
  return (
    <Row style={{ gap: 4, marginTop: 2 }}>
      <Ionicons name={s.kind === 'at' ? 'flag' : 'navigate'} size={14} color={colors.primaryDark} />
      <Text style={{ fontSize: font.small, fontWeight: '700', color: colors.primaryDark, flexShrink: 1 }}>
        {statusLabel(s)}
        {ago ? <Text style={{ fontWeight: '400', color: colors.textMuted }}> · {ago}</Text> : null}
      </Text>
    </Row>
  );
}

/** One row of "Family today" on the Home dashboard. */
export function MemberStatusRow({ member, isMe, today }: { member: Member; isMe?: boolean; today: string }) {
  const status = checkInStatus(member);
  const detail = statusDetail(member, status, today);
  const label = status === 'ok' ? 'Safe' : status === 'missed' ? 'Missed' : 'Pending';
  return (
    <Row style={{ paddingVertical: space.sm }}>
      <View
        style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, flex: 1 }}
        accessible
        accessibilityLabel={`${member.displayName}${isMe ? ' (you)' : ''}: ${label}. ${detail}.`}
      >
        <MemberAvatar member={member} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.body, { fontWeight: '700' }]}>
            {member.displayName}
            {isMe ? ' (you)' : ''}
          </Text>
          <Text style={[styles.hint, status === 'missed' && { color: colors.call, fontWeight: '600' }]}>{detail}</Text>
          <StatusLine member={member} />
        </View>
      </View>
      {status === 'ok' ? (
        <Row style={{ gap: 4 }}>
          <Ionicons name="checkmark" size={20} color={colors.primary} />
          <Text style={{ color: colors.primary, fontWeight: '700', fontSize: font.small }}>Safe</Text>
        </Row>
      ) : status === 'missed' && !isMe ? (
        <CallButton member={member} />
      ) : (
        <Text style={{ color: colors.textMuted, fontSize: font.small, fontWeight: '600' }}>
          {status === 'missed' ? 'Missed' : 'Pending'}
        </Text>
      )}
    </Row>
  );
}

function formatDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// A fixed, decorative waveform for voice messages.
const WAVE = [6, 14, 9, 18, 12, 22, 8, 16, 20, 10, 24, 14, 8, 18, 12, 20, 9, 15, 22, 11, 7, 16, 13, 19, 9, 14];

export function VoicePlayer({ url, durationMs }: { url: string; durationMs?: number | null }) {
  const player = useAudioPlayer(url);
  const status = useAudioPlayerStatus(player);
  const total = (status.duration || (durationMs ?? 0) / 1000) * 1000;
  const progress = total > 0 ? (status.currentTime * 1000) / total : 0;

  function toggle() {
    if (status.playing) {
      player.pause();
    } else {
      if (status.didJustFinish || (total > 0 && status.currentTime * 1000 >= total - 200)) player.seekTo(0);
      player.play();
    }
  }

  return (
    <Row style={{ backgroundColor: colors.primarySoft, borderRadius: radius.md, padding: space.sm, gap: space.sm }}>
      <Pressable
        onPress={toggle}
        accessibilityRole="button"
        accessibilityLabel={status.playing ? 'Pause voice message' : 'Play voice message'}
        style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}
      >
        <Ionicons name={status.playing ? 'pause' : 'play'} size={22} color={colors.white} />
      </Pressable>
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 2, height: 28 }} accessible={false}>
        {WAVE.map((h, i) => (
          <View
            key={i}
            style={{
              flex: 1,
              height: h,
              borderRadius: 2,
              backgroundColor: i / WAVE.length <= progress ? colors.primary : '#9CC59E',
            }}
          />
        ))}
      </View>
      <Text style={{ fontSize: font.small, color: colors.primaryDark, fontWeight: '600', minWidth: 40 }}>
        {formatDuration(status.playing ? status.currentTime * 1000 : total)}
      </Text>
    </Row>
  );
}

function MomentPhoto({ post, onError }: { post: Post; onError: () => void }) {
  const { circle } = useCircle();
  const { uri, failed } = useMomentMedia(circle.id, post.id, true);
  const style = { width: '100%' as const, aspectRatio: post.aspectRatio || 4 / 3, borderRadius: radius.md, backgroundColor: colors.primarySoft };
  if (failed) return null;
  if (!uri) return <View style={style} accessibilityLabel="Loading photo" />;
  return (
    <Image
      source={{ uri }}
      style={style}
      contentFit="cover"
      transition={200}
      onError={onError}
      accessibilityLabel={`Photo from ${post.authorName}`}
    />
  );
}

function MomentVoice({ post }: { post: Post }) {
  const { circle } = useCircle();
  const { uri, failed } = useMomentMedia(circle.id, post.id, true);
  if (failed) return <Text style={styles.hint}>This voice message couldn't be loaded.</Text>;
  if (!uri) return <Text style={styles.hint}>Loading voice message…</Text>;
  return <VoicePlayer url={uri} durationMs={post.durationMs} />;
}

export function PostCard({
  post,
  myUid,
  canReact,
  onHeart,
  onDelete,
  onOpen,
}: {
  post: Post;
  myUid: string;
  /** Comments and reactions are Family Basic. */
  canReact: boolean;
  onHeart: (hearted: boolean) => void;
  onDelete: () => void;
  /** Opens the post with its comments. Omit on the post screen itself. */
  onOpen?: () => void;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const mine = post.authorId === myUid;
  const when = post.createdAt
    ? post.createdAt.toDate().toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })
    : 'Sending…';
  const hearts = Object.keys(post.reactions ?? {}).length;
  const hearted = !!post.reactions?.[myUid];
  const comments = post.commentCount ?? 0;

  function confirmDelete() {
    Alert.alert('Delete this post?', 'Your family will no longer see it.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: onDelete },
    ]);
  }

  return (
    <View style={[styles.card, { gap: space.sm }]}>
      <Row>
        <MemberAvatar member={{ uid: post.authorId, displayName: post.authorName }} size={40} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.body, { fontWeight: '700' }]}>{post.authorName}</Text>
          <Text style={styles.hint}>{relativeTime(post.createdAt?.toDate()) || when}</Text>
        </View>
        {mine && (
          <Pressable onPress={confirmDelete} accessibilityRole="button" accessibilityLabel="Delete post" hitSlop={12}>
            <Ionicons name="trash-outline" size={22} color={colors.textMuted} />
          </Pressable>
        )}
      </Row>

      {post.text ? <Text style={styles.body}>{post.text}</Text> : null}

      {post.type === 'photo' && post.hasMedia && !imageFailed && (
        <MomentPhoto post={post} onError={() => setImageFailed(true)} />
      )}
      {post.type === 'voice' && post.hasMedia && <MomentVoice post={post} />}

      {post.type === 'location' && post.location && (
        <LocationLink point={post.location} title="Shared location" who={post.authorName} />
      )}

      {canReact && (
        <Row style={{ gap: space.lg, paddingTop: space.xs }}>
          <Pressable
            onPress={() => onHeart(!hearted)}
            accessibilityRole="button"
            accessibilityState={{ selected: hearted }}
            accessibilityLabel={`${hearted ? 'Remove heart' : 'Heart'}. ${hearts} hearts`}
            hitSlop={10}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36 }}
          >
            <Ionicons name={hearted ? 'heart' : 'heart-outline'} size={22} color={hearted ? colors.danger : colors.textMuted} />
            <Text style={styles.hint}>{hearts}</Text>
          </Pressable>
          <Pressable
            onPress={onOpen ?? (() => router.push({ pathname: '/post/[id]', params: { id: post.id } }))}
            accessibilityRole="button"
            accessibilityLabel={`${comments} comments. Tap to view and comment`}
            hitSlop={10}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36 }}
          >
            <Ionicons name="chatbubble-outline" size={20} color={colors.textMuted} />
            <Text style={styles.hint}>
              {comments} {comments === 1 ? 'comment' : 'comments'}
            </Text>
          </Pressable>
        </Row>
      )}
    </View>
  );
}

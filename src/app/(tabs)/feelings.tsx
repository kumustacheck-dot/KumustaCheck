import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { collection, query, where } from '@react-native-firebase/firestore';
import { CallIconButton } from '../../components/family';
import { Card, ErrorText, Heading, MemberAvatar, Row, Screen, styles } from '../../components/ui';
import { useCircle } from '../../context/SessionContext';
import { localDate } from '../../lib/dates';
import { friendlyError } from '../../lib/errors';
import { FEELINGS, feelingById, setMyFeeling, todaysFeeling, type Feeling } from '../../lib/feelings';
import { db } from '../../lib/firebase';
import { nameOf } from '../../lib/names';
import { colors, font, radius, space } from '../../lib/theme';
import type { FeelingId, FeelingLog, Member } from '../../lib/types';
import { useLiveQuery } from '../../lib/useLiveQuery';

const WEEK_DAYS = 7;

function addDays(ymd: string, days: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function weekdayShort(ymd: string): string {
  return new Date(`${ymd}T12:00:00Z`).toLocaleDateString([], { weekday: 'short', timeZone: 'UTC' });
}

/**
 * Emotion Tracker: one tap on a big face tells the family how you feel today.
 * Built for older family members: large buttons, a word in English and
 * Filipino under each face, and nothing to type.
 */
export default function Feelings() {
  const { circle, me, members } = useCircle();
  const [saving, setSaving] = useState<FeelingId | null>(null);
  const [error, setError] = useState('');
  const [justTold, setJustTold] = useState<Feeling | null>(null);

  const mine = feelingById(todaysFeeling(me)?.id);
  const today = localDate();
  const days = Array.from({ length: WEEK_DAYS }, (_, i) => addDays(today, i - (WEEK_DAYS - 1)));
  const week = useLiveQuery<FeelingLog>(
    query(collection(db, 'circles', circle.id, 'feelings'), where('date', '>=', days[0])),
    `feelings:${circle.id}:${days[0]}`,
  );

  async function choose(f: Feeling) {
    if (saving) return;
    setError('');
    setSaving(f.id);
    try {
      await setMyFeeling(circle.id, me, f.id);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setJustTold(f);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setSaving(null);
    }
  }

  // Me first, then the rest of the family.
  const family = [me, ...members.filter((m) => m.uid !== me.uid)];

  return (
    <Screen>
      <View style={{ gap: space.xs }}>
        <Text style={styles.title}>How are you feeling today, {nameOf(me)}?</Text>
        <Text style={styles.body}>
          {mine ? 'Tap another face if your feeling changes.' : 'Tap one face. Your family will see it.'}
        </Text>
      </View>

      {mine && (
        <Row
          style={{ backgroundColor: colors.primarySoft, borderRadius: radius.md, padding: space.md, gap: space.sm }}
          accessible
          accessibilityLabel={`Today you shared: ${mine.label}.`}
        >
          <Text style={{ fontSize: 34 }}>{mine.emoji}</Text>
          <View style={{ flex: 1 }}>
            <Text style={[styles.body, { fontWeight: '700', color: colors.primaryDark }]}>Today you are: {mine.label}</Text>
            <Text style={styles.hint}>
              {justTold?.concern && justTold.id === mine.id
                ? 'We let your family know, so someone can check on you.'
                : 'Your family can see this.'}
            </Text>
          </View>
        </Row>
      )}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
        {FEELINGS.map((f) => (
          <FeelingButton key={f.id} feeling={f} selected={mine?.id === f.id} saving={saving === f.id} onPress={() => choose(f)} />
        ))}
      </View>
      <ErrorText>{error}</ErrorText>

      <Card>
        <Heading>Family today</Heading>
        {family.map((m) => (
          <FamilyFeelingRow key={m.uid} member={m} isMe={m.uid === me.uid} />
        ))}
      </Card>

      <Card>
        <Heading>This week</Heading>
        <Row style={{ gap: 0 }}>
          <View style={{ width: 92 }} />
          {days.map((d) => (
            // Today keeps its short day name (so it fits on one line), in bold green.
            <Text
              key={d}
              numberOfLines={1}
              accessibilityLabel={d === today ? 'Today' : weekdayShort(d)}
              style={[
                styles.hint,
                { flex: 1, textAlign: 'center' },
                d === today && { fontWeight: '800', color: colors.primary },
              ]}
            >
              {weekdayShort(d)}
            </Text>
          ))}
        </Row>
        {family.map((m) => (
          <Row key={m.uid} style={{ gap: 0, minHeight: 40 }}>
            <Text style={[styles.body, { width: 92, fontWeight: '600' }]} numberOfLines={1}>
              {m.uid === me.uid ? 'You' : nameOf(m)}
            </Text>
            {days.map((d) => {
              const f = feelingById(week.data.find((log) => log.uid === m.uid && log.date === d)?.feeling);
              return (
                <Text
                  key={d}
                  style={{ flex: 1, textAlign: 'center', fontSize: f ? 24 : font.body, color: colors.border }}
                  accessibilityLabel={`${weekdayShort(d)}: ${f ? f.label : 'nothing shared'}`}
                >
                  {f ? f.emoji : '·'}
                </Text>
              );
            })}
          </Row>
        ))}
      </Card>
    </Screen>
  );
}

function FeelingButton({
  feeling,
  selected,
  saving,
  onPress,
}: {
  feeling: Feeling;
  selected: boolean;
  saving: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${feeling.label}, ${feeling.tagalog}`}
      style={({ pressed }) => ({
        flexBasis: '46%',
        flexGrow: 1,
        minHeight: 140,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 2,
        padding: space.sm,
        borderRadius: radius.lg,
        backgroundColor: feeling.bg,
        borderWidth: 3,
        borderColor: selected ? colors.primary : 'transparent',
        transform: [{ scale: pressed ? 0.96 : 1 }],
      })}
    >
      {saving ? (
        <ActivityIndicator size="large" color={colors.primary} style={{ height: 64 }} />
      ) : (
        <Text style={{ fontSize: 56, lineHeight: 66 }}>{feeling.emoji}</Text>
      )}
      <Text style={{ fontSize: font.large, fontWeight: '800', color: colors.text }}>{feeling.label}</Text>
      <Text style={{ fontSize: font.small, color: colors.textMuted }}>{feeling.tagalog}</Text>
      {selected && (
        <View style={{ position: 'absolute', top: 8, right: 8 }}>
          <Ionicons name="checkmark-circle" size={28} color={colors.primary} />
        </View>
      )}
    </Pressable>
  );
}

function FamilyFeelingRow({ member, isMe }: { member: Member; isMe: boolean }) {
  const f = feelingById(todaysFeeling(member)?.id);
  const name = nameOf(member);
  return (
    <Row style={{ paddingVertical: space.sm }}>
      <MemberAvatar member={{ uid: member.uid, displayName: name }} />
      <View style={{ flex: 1 }} accessible accessibilityLabel={`${name}${isMe ? ' (you)' : ''}: ${f ? f.label : 'has not shared yet'}`}>
        <Text style={[styles.body, { fontWeight: '700' }]}>
          {name}
          {isMe ? ' (you)' : ''}
        </Text>
        <Text style={[styles.hint, f?.concern && { color: colors.call, fontWeight: '700' }]}>
          {f ? `${f.label} · ${f.tagalog}` : "Hasn't shared yet today"}
        </Text>
      </View>
      {f ? <Text style={{ fontSize: 36 }}>{f.emoji}</Text> : null}
      {f?.concern && !isMe ? <CallIconButton member={member} /> : null}
    </Row>
  );
}

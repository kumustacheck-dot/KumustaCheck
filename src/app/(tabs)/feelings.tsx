import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { collection, query, where } from '@react-native-firebase/firestore';
import { CallIconButton } from '../../components/family';
import { FeelingsJournal } from '../../components/FeelingsJournal';
import { Button, Card, ErrorText, Heading, MemberAvatar, Row, Screen, styles } from '../../components/ui';
import { useCircle } from '../../context/SessionContext';
import { friendlyError } from '../../lib/errors';
import {
  FEELINGS,
  MAX_FEELING_NOTE,
  feelingById,
  saveFeelingNote,
  setMyFeeling,
  todaysFeeling,
  type Feeling,
} from '../../lib/feelings';
import { db } from '../../lib/firebase';
import { nameOf } from '../../lib/names';
import { colors, font, radius, space } from '../../lib/theme';
import type { FeelingId, FeelingLog, Member } from '../../lib/types';
import { useLiveQuery } from '../../lib/useLiveQuery';
import { fs } from '../../lib/textSize';
import { t } from '../../lib/i18n';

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

  const todays = todaysFeeling(me);
  const mine = feelingById(todays?.id);
  // Today's journal entry, for its note.
  const entry = useLiveQuery<FeelingLog>(
    todays
      ? query(collection(db, 'circles', circle.id, 'feelings'), where('uid', '==', me.uid), where('date', '==', todays.date))
      : null,
    `feeling-today:${circle.id}:${me.uid}:${todays?.date}`,
  );
  const savedNote = entry.data[0]?.note ?? '';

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
        <Text style={styles.title}>{t("How are you feeling today,")}{' '}{nameOf(me)}?</Text>
        <Text style={styles.body}>
          {mine ? t("Tap another face if your feeling changes.") : t("Tap one face. Your family will see it.")}
        </Text>
      </View>

      {mine && (
        <Row
          style={{ backgroundColor: colors.primarySoft, borderRadius: radius.md, padding: space.md, gap: space.sm }}
          accessible
          accessibilityLabel={t("Today you shared: {0}.", [mine.label])}
        >
          <Text style={{ fontSize: fs(34) }}>{mine.emoji}</Text>
          <View style={{ flex: 1 }}>
            <Text style={[styles.body, { fontWeight: '700', color: colors.primaryDark }]}>{t("Today you are:")}{' '}{mine.label}</Text>
            <Text style={styles.hint}>
              {justTold?.concern && justTold.id === mine.id
                ? t("We let your family know, so someone can check on you.")
                : t("Your family can see this.")}
            </Text>
          </View>
        </Row>
      )}

      {mine && !entry.loading && (
        // Re-mounts when the saved note changes, so the box starts with it.
        <NoteBox key={`${todays?.date}:${savedNote}`} savedNote={savedNote} onSave={(n) => saveFeelingNote(circle.id, me, n)} />
      )}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
        {FEELINGS.map((f) => (
          <FeelingButton key={f.id} feeling={f} selected={mine?.id === f.id} saving={saving === f.id} onPress={() => choose(f)} />
        ))}
      </View>
      <ErrorText>{error}</ErrorText>

      <Card>
        <Heading>{t("Family today")}</Heading>
        {family.map((m) => (
          <FamilyFeelingRow key={m.uid} member={m} isMe={m.uid === me.uid} />
        ))}
      </Card>

      <FeelingsJournal />
    </Screen>
  );
}

/** Optional journal note for today's feeling, like a diary line. */
function NoteBox({ savedNote, onSave }: { savedNote: string; onSave: (note: string) => Promise<void> }) {
  const [note, setNote] = useState(savedNote);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const changed = note.trim() !== savedNote.trim();

  async function save() {
    setBusy(true);
    setError('');
    try {
      await onSave(note);
      setSaved(true);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: space.sm }}>
      <Text style={styles.label}>{t("Add a note (optional)")}</Text>
      <TextInput
        value={note}
        onChangeText={(t) => {
          setNote(t);
          setSaved(false);
        }}
        placeholder={t("e.g. Masakit ang ulo ko. / Nag-lunch kami ni Mama.")}
        placeholderTextColor={colors.textMuted}
        multiline
        maxLength={MAX_FEELING_NOTE}
        accessibilityLabel={t("Note for today's feeling")}
        style={[styles.input, { minHeight: 72, textAlignVertical: 'top' }]}
      />
      <ErrorText>{error}</ErrorText>
      {changed ? (
        <Button title={t("Save note")} icon="create-outline" variant="secondary" onPress={save} loading={busy} />
      ) : saved || savedNote ? (
        <Text style={styles.hint}>{t("Note saved in your feelings journal. Your family can read it.")}</Text>
      ) : null}
    </View>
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
        <Text style={{ fontSize: fs(56), lineHeight: fs(66) }}>{feeling.emoji}</Text>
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
      <View style={{ flex: 1 }} accessible accessibilityLabel={`${name}${isMe ? t(" (you)") : ''}: ${f ? f.label : t("has not shared yet")}`}>
        <Text style={[styles.body, { fontWeight: '700' }]}>
          {name}
          {isMe ? t(" (you)") : ''}
        </Text>
        <Text style={[styles.hint, f?.concern && { color: colors.call, fontWeight: '700' }]}>
          {f ? `${f.label} · ${f.tagalog}` : t("Hasn't shared yet today")}
        </Text>
      </View>
      {f ? <Text style={{ fontSize: fs(36) }}>{f.emoji}</Text> : null}
      {f?.concern && !isMe ? <CallIconButton member={member} /> : null}
    </Row>
  );
}

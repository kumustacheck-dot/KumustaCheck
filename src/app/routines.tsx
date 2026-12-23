import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { collection, orderBy, query } from '@react-native-firebase/firestore';
import { Body, Button, Card, EmptyState, ErrorText, Field, Heading, Loading, Row, Screen, styles, type IconName } from '../components/ui';
import { TimeField } from '../components/TimeField';
import { useCircle } from '../context/SessionContext';
import { addRoutine, deleteRoutine, setRoutineDone } from '../lib/api';
import { formatTime, localDate, relativeTime } from '../lib/dates';
import { friendlyError } from '../lib/errors';
import { db } from '../lib/firebase';
import { colors, font, radius, space } from '../lib/theme';
import type { Member, Routine } from '../lib/types';
import { useLiveQuery } from '../lib/useLiveQuery';
import { fs } from '../lib/textSize';
import { t } from '../lib/i18n';

export default function Routines() {
  const { circle, me, members } = useCircle();
  const routines = useLiveQuery<Routine>(
    query(collection(db, 'circles', circle.id, 'routines'), orderBy('createdAt', 'asc')),
    `routines:${circle.id}`,
  );
  const [adding, setAdding] = useState(false);

  if (routines.loading) return <Loading />;
  const today = localDate(new Date(), me.timezone);

  return (
    <Screen>
      <Body muted>
        {t("Shared daily routines, like meals or medicine. Add a time to remind the person every day. Your family is notified when an item is done.")}
      </Body>

      {routines.data.length === 0 && !adding && (
        <EmptyState icon="list-outline" title={t("No routines yet")} body={t("Add one, e.g. \"Take blood pressure medicine\".")} />
      )}

      {routines.data.map((r) => (
        <RoutineRow
          key={r.id}
          routine={r}
          done={r.doneDate === today}
          onToggle={(done) =>
            setRoutineDone(circle.id, r.id, me, done).catch((e) => Alert.alert(t("Could not update"), friendlyError(e)))
          }
          onDelete={() =>
            Alert.alert(t("Delete routine?"), r.title, [
              { text: t("Cancel"), style: 'cancel' },
              { text: t("Delete"), style: 'destructive', onPress: () => deleteRoutine(circle.id, r.id) },
            ])
          }
        />
      ))}

      {adding ? (
        <AddRoutine members={members} onDone={() => setAdding(false)} />
      ) : (
        <Button title={t("Add a routine")} icon="add" variant="secondary" onPress={() => setAdding(true)} />
      )}
    </Screen>
  );

  function RoutineRow({
    routine,
    done,
    onToggle,
    onDelete,
  }: {
    routine: Routine;
    done: boolean;
    onToggle: (done: boolean) => void;
    onDelete: () => void;
  }) {
    const forWho = routine.assigneeName ? t("For {0}", [routine.assigneeId === me.uid ? 'you' : routine.assigneeName]) : t("Anyone");
    const who = routine.time ? t("Every day at {0} · {1}", [formatTime(routine.time), forWho]) : forWho;
    const doneBy = done
      ? routine.doneBy === me.uid
        ? t("Done by you {0}", [relativeTime(routine.doneAt?.toDate())])
        : t("Done by {0} {1}", [routine.doneByName ?? '', relativeTime(routine.doneAt?.toDate())])
      : who;
    return (
      <Card style={done ? { backgroundColor: colors.primarySoft, borderColor: colors.primary } : undefined}>
        <Row>
          <Pressable
            onPress={() => onToggle(!done)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: done }}
            accessibilityLabel={`${routine.title}. ${doneBy}`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, flex: 1 }}
          >
            <Ionicons name={done ? 'checkbox' : 'square-outline'} size={36} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.body, { fontWeight: '700' }, done && { textDecorationLine: 'line-through' }]}>
                {routine.title}
              </Text>
              <Text style={styles.hint}>{doneBy}</Text>
            </View>
          </Pressable>
          <Pressable onPress={onDelete} accessibilityRole="button" accessibilityLabel={t("Delete {0}", [routine.title])} hitSlop={12}>
            <Ionicons name="trash-outline" size={22} color={colors.textMuted} />
          </Pressable>
        </Row>
      </Card>
    );
  }
}

function AddRoutine({ members, onDone }: { members: Member[]; onDone: () => void }) {
  const { circle, me } = useCircle();
  const [title, setTitle] = useState('');
  const [assignee, setAssignee] = useState<Member | null>(null);
  const [timed, setTimed] = useState(false);
  const [time, setTime] = useState('09:00');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    if (!title.trim()) return setError(t("Please describe the routine."));
    setBusy(true);
    try {
      await addRoutine(circle.id, me.uid, title, assignee, timed ? time : null, me.displayName);
      onDone();
    } catch (e) {
      setError(friendlyError(e));
      setBusy(false);
    }
  }

  const options: (Member | null)[] = [null, ...members];

  return (
    <Card style={{ gap: space.md }}>
      <Heading>{t("New routine")}</Heading>
      <Field label={t("What needs doing?")} value={title} onChangeText={setTitle} placeholder={t("e.g. Drink medicine")} maxLength={120} />
      <Text style={styles.label}>{t("What kind?")}</Text>
      <Row style={{ gap: space.sm, alignItems: 'stretch' }}>
        <KindOption
          title={t("Checklist only")}
          detail={t("Tick it when done, e.g. eat lunch")}
          icon="checkbox-outline"
          selected={!timed}
          onPress={() => setTimed(false)}
        />
        <KindOption
          title={t("Remind at a time")}
          detail={t("A daily alarm, e.g. medicine at 9 AM")}
          icon="alarm-outline"
          selected={timed}
          onPress={() => setTimed(true)}
        />
      </Row>
      {timed && (
        <TimeField
          label={t("Remind every day at")}
          value={time}
          onChange={setTime}
          hint={t("A reminder pops up at this time every day until it's ticked.")}
        />
      )}
      <Text style={styles.label}>{t("Who is it for?")}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {options.map((m) => {
          const selected = (assignee?.uid ?? null) === (m?.uid ?? null);
          const label = m ? (m.uid === me.uid ? t("Me") : m.displayName) : t("Anyone");
          return (
            <Pressable
              key={m?.uid ?? 'anyone'}
              onPress={() => setAssignee(m)}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              style={{
                paddingHorizontal: space.md,
                paddingVertical: space.sm,
                minHeight: 44,
                justifyContent: 'center',
                borderRadius: radius.round,
                borderWidth: 2,
                borderColor: colors.primary,
                backgroundColor: selected ? colors.primary : colors.surface,
              }}
            >
              <Text style={{ fontSize: font.body, color: selected ? colors.white : colors.primaryDark, fontWeight: '600' }}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {timed && (
        <Body muted>
          {assignee && assignee.uid !== me.uid
            ? t("{0}'s phone will remind them at {1} every day. They need to open KumustaCheck once to turn it on.", [assignee.displayName, formatTime(time)])
            : assignee
              ? t("Your phone will remind you at {0} every day.", [formatTime(time)])
              : t("Everyone's phone will remind them at {0} every day.", [formatTime(time)])}
        </Body>
      )}
      <ErrorText>{error}</ErrorText>
      <Row>
        <Button title={t("Cancel")} variant="ghost" onPress={onDone} style={{ flex: 1 }} />
        <Button title={t("Add")} onPress={save} loading={busy} style={{ flex: 1 }} />
      </Row>
    </Card>
  );
}

function KindOption({
  title,
  detail,
  icon,
  selected,
  onPress,
}: {
  title: string;
  detail: string;
  icon: IconName;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${title}. ${detail}`}
      style={{
        flex: 1,
        gap: 2,
        padding: space.sm,
        minHeight: 52,
        borderRadius: radius.md,
        borderWidth: 2,
        borderColor: colors.primary,
        backgroundColor: selected ? colors.primary : colors.surface,
      }}
    >
      <Row style={{ gap: space.xs }}>
        <Ionicons name={icon} size={20} color={selected ? colors.white : colors.primaryDark} />
        <Text style={{ fontSize: font.body, fontWeight: '700', color: selected ? colors.white : colors.primaryDark, flexShrink: 1 }}>
          {title}
        </Text>
      </Row>
      <Text style={{ fontSize: fs(13), color: selected ? colors.white : colors.textMuted }}>{detail}</Text>
    </Pressable>
  );
}

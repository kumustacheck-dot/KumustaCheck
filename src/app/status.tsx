import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { collection, orderBy, query } from '@react-native-firebase/firestore';
import { Body, Button, Chip, ErrorText, Field, Row, Screen, styles, type IconName } from '../components/ui';
import { useFeatureGate } from '../components/plan';
import { useCircle } from '../context/SessionContext';
import { friendlyError } from '../lib/errors';
import { db } from '../lib/firebase';
import { AT_PRESETS, HEADING_PRESETS, activeStatus, setMyStatus, statusLabel } from '../lib/memberStatus';
import { colors, font, radius, space } from '../lib/theme';
import type { MemberStatus, Place } from '../lib/types';
import { useLiveQuery } from '../lib/useLiveQuery';
import { t } from '../lib/i18n';

/** "I'm at …" / "Heading to …": tell the family where you are or where you're going, in words. */
export default function StatusScreen() {
  const { circle, me } = useCircle();
  const { can } = useFeatureGate();
  const current = activeStatus(me);
  const [kind, setKind] = useState<MemberStatus['kind']>(current?.kind ?? 'at');
  const [text, setText] = useState(current?.text ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const placesOn = can('safeArrival');
  const places = useLiveQuery<Place>(
    placesOn ? query(collection(db, 'circles', circle.id, 'places'), orderBy('createdAt', 'asc')) : null,
    `places:${circle.id}:${placesOn}`,
  );
  const presets = kind === 'at' ? AT_PRESETS : HEADING_PRESETS;
  const myPlaces = places.data.filter((p) => p.ownerUid === me.uid).map((p) => p.name);
  const choices = [...myPlaces, ...presets.filter((p) => !myPlaces.some((m) => m.toLowerCase() === p.toLowerCase()))];

  async function save() {
    if (!text.trim()) return setError(kind === 'at' ? t("Where are you?") : t("Where are you going?"));
    setBusy(true);
    setError('');
    try {
      await setMyStatus(circle.id, me, { kind, text });
      router.back();
    } catch (e) {
      setError(friendlyError(e));
      setBusy(false);
    }
  }

  function clear() {
    Alert.alert(t("Clear your status?"), t("Your family will no longer see where you said you are."), [
      { text: t("Cancel"), style: 'cancel' },
      {
        text: t("Clear"),
        style: 'destructive',
        onPress: async () => {
          try {
            await setMyStatus(circle.id, me, null);
            router.back();
          } catch (e) {
            Alert.alert(t("Could not clear status"), friendlyError(e));
          }
        },
      },
    ]);
  }

  return (
    <Screen>
      <Body muted>
        {t("Let your family know where you are or where you're going. This is just words, not your GPS location, and it disappears after 12 hours.")}
      </Body>

      <Row style={{ gap: space.sm }}>
        <KindButton label={t("I'm at")} icon="flag-outline" selected={kind === 'at'} onPress={() => setKind('at')} />
        <KindButton label={t("Heading to")} icon="navigate-outline" selected={kind === 'heading'} onPress={() => setKind('heading')} />
      </Row>

      <Field
        label={kind === 'at' ? t("Where you are") : t("Where you're going")}
        value={text}
        onChangeText={setText}
        placeholder={kind === 'at' ? t("e.g. School") : t("e.g. Lola's house")}
        maxLength={60}
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {choices.map((c) => (
          <Chip key={c} label={c} selected={text === c} onPress={() => setText(c)} />
        ))}
      </View>

      {text.trim() !== '' && (
        <Body muted>
          {t("Your family will see:")}{' '}<Text style={{ fontWeight: '700', color: colors.text }}>{statusLabel({ kind, text })}</Text>
        </Body>
      )}

      <ErrorText>{error}</ErrorText>
      <Button title={t("Share status")} icon="send" onPress={save} loading={busy} />
      {current && <Button title={t("Clear my status")} variant="dangerOutline" onPress={clear} />}
    </Screen>
  );
}

function KindButton({ label, icon, selected, onPress }: { label: string; icon: IconName; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      style={{
        flex: 1,
        minHeight: 52,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: space.xs,
        borderRadius: radius.md,
        borderWidth: 2,
        borderColor: selected ? colors.primary : colors.border,
        backgroundColor: selected ? colors.primarySoft : colors.surface,
      }}
    >
      <Ionicons name={icon} size={20} color={selected ? colors.primaryDark : colors.textMuted} />
      <Text style={[styles.body, { fontSize: font.body, fontWeight: '700', color: selected ? colors.primaryDark : colors.text }]}>
        {label}
      </Text>
    </Pressable>
  );
}

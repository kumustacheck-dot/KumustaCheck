import { useState } from 'react';
import { Alert, Share, Text, View } from 'react-native';
import { Body, Button, Card, ErrorText, Heading, Row, Screen, styles } from '../../components/ui';
import { useCircle } from '../../context/SessionContext';
import { leaveCircle } from '../../lib/api';
import { formatTime } from '../../lib/dates';
import { nameOf } from '../../lib/names';
import { formatPhone } from '../../lib/phone';
import { CallIconButton, MemberAvatar } from '../../components/family';
import { friendlyError } from '../../lib/errors';
import { PLANS } from '../../lib/plans';
import { colors, font, radius, space } from '../../lib/theme';
import { fs } from '../../lib/textSize';
import { t } from '../../lib/i18n';

export default function Members() {
  const { circle, me, members } = useCircle();
  const plan = PLANS[circle.plan];
  const full = members.length >= plan.maxMembers;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function shareInvite() {
    Share.share({
      message:
        t("Join our family circle \"{0}\" on KumustaCheck so we can look out for each other. ", [circle.name]) +
        t("Download the app and enter this invite code: {0}", [circle.inviteCode]),
    });
  }

  function confirmLeave() {
    const others = members.length - 1;
    const warning =
      circle.ownerId === me.uid && others > 0
        ? t("Another member will become the circle owner.")
        : others === 0
          ? t("You are the only member, so the circle will be deleted.")
          : t("Your family will stop seeing your check-ins.");
    Alert.alert(t("Leave family circle?"), warning, [
      { text: t("Cancel"), style: 'cancel' },
      {
        text: t("Leave"),
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          try {
            await leaveCircle(circle, me);
          } catch (e) {
            setError(friendlyError(e));
            setBusy(false);
          }
        },
      },
    ]);
  }

  return (
    <Screen>
      <Card style={{ alignItems: 'center', gap: space.sm }}>
        <Body muted>{t("Invite code for")}{' '}{circle.name}</Body>
        <Text
          selectable
          accessibilityLabel={t("Invite code: {0}", [circle.inviteCode.split('').join(' ')])}
          style={{
            fontSize: fs(40),
            fontWeight: '800',
            letterSpacing: 8,
            color: colors.primaryDark,
            backgroundColor: colors.primarySoft,
            paddingHorizontal: space.lg,
            paddingVertical: space.sm,
            borderRadius: radius.md,
          }}
        >
          {circle.inviteCode}
        </Text>
        {full ? (
          <Body style={{ textAlign: 'center', color: colors.warning }}>
            {t("Your circle is full (")}{plan.maxMembers} {t("members on")}{' '}{plan.name}{t("). Switch plans to add more family.")}
          </Body>
        ) : (
          <Button title={t("Share invite")} icon="share-social" onPress={shareInvite} style={{ alignSelf: 'stretch' }} />
        )}
      </Card>

      <Card>
        <Heading>
          {t("Members (")}{members.length} of {plan.maxMembers})
        </Heading>
        {members.map((m) => (
          <Row key={m.uid} style={{ paddingVertical: space.sm }}>
            <MemberAvatar member={m} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.body, { fontWeight: '700' }]}>
                {nameOf(m)}
                {m.uid === me.uid ? t(" (you)") : ''}
              </Text>
              {m.nickname ? <Text style={styles.hint}>{m.displayName}</Text> : null}
              <Text style={styles.hint}>
                {m.uid === circle.ownerId ? t("Circle owner · ") : ''}{t("Checks in at")}{' '}{formatTime(m.checkInTime)}
                {m.phoneNumber ? `\n${formatPhone(m.phoneNumber)}` : t("\nNo mobile number yet")}
              </Text>
            </View>
            {m.uid !== me.uid && <CallIconButton member={m} />}
          </Row>
        ))}
      </Card>

      <ErrorText>{error}</ErrorText>
      <Button title={t("Leave family circle")} variant="ghost" onPress={confirmLeave} loading={busy} />
      <Text style={{ fontSize: font.small, color: colors.textMuted, textAlign: 'center' }}>
        {t("Everyone in the circle can see each other's check-ins, updates and shared locations.")}
      </Text>
    </Screen>
  );
}

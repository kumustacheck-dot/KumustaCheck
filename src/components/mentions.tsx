import { Pressable, Text, View, type StyleProp, type TextStyle } from 'react-native';
import { MemberAvatar, styles } from './ui';
import { hasMention, insertMention, removeMention, splitMentions } from '../lib/mentions';
import { nameOf } from '../lib/names';
import { colors, font, radius, space } from '../lib/theme';
import type { Member, Mention } from '../lib/types';
import { t } from '../lib/i18n';

/**
 * "Mention someone": a big chip per family member. Tapping one adds "@Name"
 * to the text (tapping it again takes it out), so nobody has to type the "@"
 * or spell the name.
 */
export function MentionPicker({
  members,
  myUid,
  text,
  onChangeText,
  maxLength,
}: {
  members: Member[];
  myUid: string;
  text: string;
  onChangeText: (text: string) => void;
  maxLength: number;
}) {
  const others = members.filter((m) => m.uid !== myUid);
  if (others.length === 0) return null;
  return (
    <View style={{ gap: space.xs }}>
      <Text style={styles.hint}>{t("Mention someone (tap a name):")}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {others.map((m) => {
          const name = nameOf(m);
          const added = hasMention(text, name);
          const toggle = () =>
            onChangeText(added ? removeMention(text, name) : insertMention(text, name).slice(0, maxLength));
          return (
            <Pressable
              key={m.uid}
              onPress={toggle}
              accessibilityRole="button"
              accessibilityState={{ selected: added }}
              accessibilityLabel={added ? t("Remove mention of {0}", [name]) : t("Mention {0}", [name])}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.xs,
                minHeight: 48,
                paddingLeft: 4,
                paddingRight: space.md,
                borderRadius: radius.round,
                borderWidth: 1.5,
                borderColor: added ? colors.primary : colors.border,
                backgroundColor: added ? colors.primarySoft : colors.surface,
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <MemberAvatar member={{ uid: m.uid, displayName: name }} size={36} />
              <Text style={{ fontSize: font.body, fontWeight: '700', color: added ? colors.primaryDark : colors.text }}>
                @{name}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Post or comment text with "@Name" mentions in bold green. */
export function MentionText({
  text,
  mentions,
  style,
}: {
  text: string;
  mentions?: Mention[];
  style?: StyleProp<TextStyle>;
}) {
  return (
    <Text style={[styles.body, style]}>
      {splitMentions(text, mentions).map((part, i) =>
        part.mention ? (
          <Text key={i} style={{ fontWeight: '700', color: colors.primary }}>
            {part.text}
          </Text>
        ) : (
          part.text
        ),
      )}
    </Text>
  );
}

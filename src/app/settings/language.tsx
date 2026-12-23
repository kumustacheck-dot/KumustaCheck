import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Updates from 'expo-updates';
import { Button, Screen } from '../../components/ui';
import { currentLanguage, saveLanguage, type LanguageId } from '../../lib/i18n';
import { colors, font, radius, space } from '../../lib/theme';

/**
 * Language: English or Tagalog for the whole app. This screen shows both
 * languages side by side, so it can be read whichever one is on now.
 */
const OPTIONS: { id: LanguageId; title: string; sample: string }[] = [
  { id: 'en', title: 'English', sample: "I'm Okay · How are you feeling today?" },
  { id: 'tl', title: 'Tagalog', sample: 'Okay Ako · Kumusta ang pakiramdam mo ngayon?' },
];

export default function Language() {
  const [choice, setChoice] = useState<LanguageId>(currentLanguage);
  const [busy, setBusy] = useState(false);

  async function apply() {
    setBusy(true);
    try {
      saveLanguage(choice);
      await Updates.reloadAsync();
    } catch {
      setBusy(false);
      Alert.alert('Saved · Na-save', 'It will change the next time you open the app. · Magbabago ito sa susunod na buksan mo ang app.');
    }
  }

  const same = choice === currentLanguage;
  return (
    <Screen>
      <Text style={{ fontSize: font.body, color: colors.text }}>
        Choose the language of the app.{'\n'}Piliin ang wika ng app.
      </Text>

      <View style={{ gap: space.md }} accessibilityRole="radiogroup">
        {OPTIONS.map((o) => {
          const selected = choice === o.id;
          return (
            <Pressable
              key={o.id}
              onPress={() => setChoice(o.id)}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={o.title}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.md,
                padding: space.md,
                borderRadius: radius.lg,
                borderWidth: 2,
                borderColor: selected ? colors.primary : colors.border,
                backgroundColor: selected ? colors.primarySoft : colors.surface,
              }}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ fontSize: font.large, fontWeight: '800', color: colors.text }}>{o.title}</Text>
                <Text style={{ fontSize: font.small, color: colors.textMuted }}>{o.sample}</Text>
              </View>
              <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={30} color={selected ? colors.primary : colors.textMuted} />
            </Pressable>
          );
        })}
      </View>

      <Button
        title={same ? (currentLanguage === 'tl' ? 'Ito ang wika mo ngayon' : 'This is your language') : choice === 'tl' ? 'Gamitin ang Tagalog' : 'Use English'}
        icon="language-outline"
        onPress={apply}
        loading={busy}
        disabled={same}
      />
      <Text style={{ fontSize: font.small, color: colors.textMuted }}>
        The app restarts for a moment. Notifications already sent stay in their language.{'\n'}
        Magre-restart sandali ang app. Ang mga naipadalang abiso ay mananatili sa dati nilang wika.
      </Text>
    </Screen>
  );
}

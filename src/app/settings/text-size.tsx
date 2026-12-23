import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Updates from 'expo-updates';
import { Body, Button, Screen } from '../../components/ui';
import { friendlyError } from '../../lib/errors';
import { currentTextSize, saveTextSize, TEXT_SIZES, type TextSizeId } from '../../lib/textSize';
import { colors, radius, space } from '../../lib/theme';
import { isTagalog, t } from '../../lib/i18n';

/** Base sizes for the previews: each option shows its own size, whatever the app runs with now. */
const PREVIEW_TITLE = 22;
const PREVIEW_BODY = 18;

/**
 * Text size: Normal, Large or Extra large for the whole app. Each choice shows
 * a preview at its real size; Apply restarts the app so every screen uses it.
 */
export default function TextSize() {
  const [choice, setChoice] = useState<TextSizeId>(currentTextSize);
  const [busy, setBusy] = useState(false);

  async function apply() {
    setBusy(true);
    try {
      saveTextSize(choice);
      // Restart so every screen is built at the new size.
      await Updates.reloadAsync();
    } catch (e) {
      // Development builds can't reload this way; the size applies on the next start.
      setBusy(false);
      Alert.alert(t("Saved"), t("The new text size will apply the next time you open the app. {0}", [friendlyError(e)]));
    }
  }

  return (
    <Screen>
      <Body>{t("Choose how big the words in KumustaCheck are. Pick the one that is easiest to read.")}</Body>

      <View style={{ gap: space.md }} accessibilityRole="radiogroup">
        {TEXT_SIZES.map((s) => {
          const selected = choice === s.id;
          return (
            <Pressable
              key={s.id}
              onPress={() => setChoice(s.id)}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={t("{0} text", [t(s.label)])}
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
                <Text style={{ fontSize: Math.round(PREVIEW_TITLE * s.scale), fontWeight: '800', color: colors.text }}>
                  {isTagalog ? `${s.tagalog} · ${s.label}` : `${s.label} · ${s.tagalog}`}
                </Text>
                <Text style={{ fontSize: Math.round(PREVIEW_BODY * s.scale), color: colors.text }}>{t("Kumusta ka today?")}</Text>
              </View>
              <Ionicons
                name={selected ? 'radio-button-on' : 'radio-button-off'}
                size={30}
                color={selected ? colors.primary : colors.textMuted}
              />
            </Pressable>
          );
        })}
      </View>

      <Button
        title={choice === currentTextSize ? t("This is your text size") : t("Apply")}
        icon="text-outline"
        onPress={apply}
        loading={busy}
        disabled={choice === currentTextSize}
      />
      <Body muted>{t("The app restarts for a moment to use the new size. This setting is just for this phone.")}</Body>
    </Screen>
  );
}

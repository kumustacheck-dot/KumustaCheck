import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import * as Speech from 'expo-speech';
import { Ionicons } from '@expo/vector-icons';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { Body, Button, ErrorText, Row, Screen, styles } from '../components/ui';
import { LockedFeature, useFeatureGate } from '../components/plan';
import { useCircle } from '../context/SessionContext';
import { checkIn } from '../lib/api';
import { friendlyError } from '../lib/errors';
import { colors, font, radius, space } from '../lib/theme';
import { isOkayPhrase } from '../lib/voice';
import { t } from '../lib/i18n';

type Lang = 'en-PH' | 'fil-PH';
type Phase = 'idle' | 'listening' | 'saving' | 'done';

export default function VoiceCheckIn() {
  const { circle, me } = useCircle();
  const { can } = useFeatureGate();
  const [lang, setLang] = useState<Lang>('en-PH');
  const [phase, setPhase] = useState<Phase>('idle');
  const [heard, setHeard] = useState('');
  const [error, setError] = useState('');

  async function confirm(method: 'voice' | 'button') {
    setPhase('saving');
    try {
      await checkIn(circle.id, me, method);
      setPhase('done');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Speech.speak(
        lang === 'fil-PH'
          ? t("Salamat, {0}. Nasabihan na ang pamilya mo na ayos ka.", [me.displayName.split(' ')[0]])
          : t("Thank you, {0}. Your family knows you're okay.", [me.displayName.split(' ')[0]]),
        { language: lang },
      );
    } catch (e) {
      setError(friendlyError(e));
      setPhase('idle');
    }
  }

  useSpeechRecognitionEvent('result', (event) => {
    const text = event.results[0]?.transcript ?? '';
    setHeard(text);
    if (event.isFinal && phase === 'listening') {
      if (isOkayPhrase(text)) {
        ExpoSpeechRecognitionModule.stop();
        confirm('voice');
      } else {
        setError(t("We heard \"{0}\". Try saying \"I'm okay\" or \"Ayos lang ako\".", [text]));
      }
    }
  });
  useSpeechRecognitionEvent('end', () => {
    setPhase((p) => (p === 'listening' ? 'idle' : p));
  });
  useSpeechRecognitionEvent('error', (event) => {
    if (event.error === 'aborted') return;
    setPhase((p) => (p === 'listening' ? 'idle' : p));
    setError(
      event.error === 'no-speech'
        ? t("We didn't hear anything. Tap the microphone and try again.")
        : t("Voice recognition is not working right now. You can use the button below instead."),
    );
  });

  if (!can('voiceCheckIn')) {
    return (
      <Screen>
        <LockedFeature
          feature="voiceCheckIn"
          title={t("Voice-Assisted Check-In")}
          description={t("Just say \"I'm okay\" to check in — easy for lolo and lola, no typing needed.")}
        />
      </Screen>
    );
  }

  async function listen() {
    setError('');
    setHeard('');
    if (!ExpoSpeechRecognitionModule.isRecognitionAvailable()) {
      setError(t("Voice recognition is not available on this phone. Use the button below instead."));
      return;
    }
    const perm = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!perm.granted) {
      setError(t("Please allow microphone access to check in by voice."));
      return;
    }
    setPhase('listening');
    ExpoSpeechRecognitionModule.start({ lang, interimResults: true, maxAlternatives: 1, continuous: false });
  }

  function stopListening() {
    ExpoSpeechRecognitionModule.abort();
    setPhase('idle');
  }

  if (phase === 'done') {
    return (
      <Screen>
        <View style={{ alignItems: 'center', gap: space.md, paddingVertical: space.xl }}>
          <View style={{ width: 140, height: 140, borderRadius: 70, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="checkmark" size={80} color="#fff" />
          </View>
          <Text style={[styles.title, { textAlign: 'center' }]}>{t("You're checked in")}</Text>
          <Body muted style={{ textAlign: 'center' }}>{t("Your family has been told you're okay.")}</Body>
        </View>
        <Button title={t("Done")} onPress={() => router.back()} />
      </Screen>
    );
  }

  const listening = phase === 'listening';
  return (
    <Screen>
      <Row style={{ gap: space.sm, justifyContent: 'center' }}>
        {(['en-PH', 'fil-PH'] as Lang[]).map((l) => {
          const sel = lang === l;
          return (
            <Pressable
              key={l}
              onPress={() => setLang(l)}
              disabled={listening}
              accessibilityRole="radio"
              accessibilityState={{ selected: sel }}
              style={{
                paddingHorizontal: space.md,
                minHeight: 44,
                justifyContent: 'center',
                borderRadius: radius.round,
                backgroundColor: sel ? colors.primarySoft : colors.surface,
                borderWidth: 1,
                borderColor: sel ? colors.primary : colors.border,
              }}
            >
              <Text style={{ fontSize: font.small, fontWeight: '700', color: sel ? colors.primaryDark : colors.text }}>
                {l === 'en-PH' ? t("English") : t("Filipino")}
              </Text>
            </Pressable>
          );
        })}
      </Row>

      <View style={{ alignItems: 'center', gap: space.md, paddingVertical: space.lg }}>
        <Text style={[styles.title, { textAlign: 'center' }]}>
          {listening ? t("Listening…") : lang === 'fil-PH' ? t("Sabihin: \"Ayos lang ako\"") : t("Say: \"I'm okay\"")}
        </Text>
        <Pressable
          onPress={listening ? stopListening : listen}
          disabled={phase === 'saving'}
          accessibilityRole="button"
          accessibilityLabel={listening ? t("Stop listening") : t("Start voice check-in")}
          style={({ pressed }) => ({
            width: 180,
            height: 180,
            borderRadius: 90,
            backgroundColor: listening ? colors.danger : colors.primary,
            borderWidth: 14,
            borderColor: listening ? '#F6D5D5' : colors.primaryHalo,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: pressed ? 0.85 : 1,
          })}
        >
          <Ionicons name={listening ? 'stop' : 'mic'} size={72} color="#fff" />
        </Pressable>
        <Body muted style={{ textAlign: 'center' }}>
          {listening ? t("Tap to stop") : t("Tap the microphone, then speak")}
        </Body>
        {heard !== '' && <Text style={[styles.body, { fontStyle: 'italic', textAlign: 'center' }]}>"{heard}"</Text>}
      </View>

      <ErrorText>{error}</ErrorText>
      <Button
        title={t("Just check me in")}
        variant="secondary"
        icon="heart"
        loading={phase === 'saving'}
        onPress={() => confirm('button')}
      />
    </Screen>
  );
}

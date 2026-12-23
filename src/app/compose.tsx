import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from 'expo-audio';
import { Ionicons } from '@expo/vector-icons';
import { Body, Button, ErrorText, Field, Row, Screen, styles } from '../components/ui';
import { VoicePlayer } from '../components/family';
import { MentionPicker } from '../components/mentions';
import { useCircle } from '../context/SessionContext';
import { postMoment, postUpdate, type MomentMedia } from '../lib/api';
import { friendlyError } from '../lib/errors';
import { findMentions } from '../lib/mentions';
import { MOMENTS_PER_MONTH, hasFeature } from '../lib/plans';
import { colors, font, radius, space } from '../lib/theme';
import { t } from '../lib/i18n';

const MAX_LENGTH = 500;
// Moments are stored in the database (Spark plan, no Storage), so voice
// messages are recorded small: mono, 32 kbps, up to 90 seconds (~360 KB).
const MAX_VOICE_MS = 90 * 1000;
const VOICE_PRESET = {
  ...RecordingPresets.HIGH_QUALITY,
  sampleRate: 22050,
  numberOfChannels: 1,
  bitRate: 32000,
};

type Mode = 'text' | 'photo' | 'voice';

function monthKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export default function Compose() {
  const params = useLocalSearchParams<{ mode?: Mode }>();
  const mode: Mode = params.mode === 'photo' || params.mode === 'voice' ? params.mode : 'text';
  const { circle, me, members } = useCircle();
  const [text, setText] = useState('');
  const [media, setMedia] = useState<MomentMedia | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const isMoment = mode !== 'text';
  const used = circle.momentCounts?.[monthKey()] ?? 0;
  const unlimited = hasFeature(circle.plan, 'unlimitedMoments');
  const limitReached = isMoment && !unlimited && used >= MOMENTS_PER_MONTH;

  async function onPost() {
    setError('');
    setBusy(true);
    try {
      const mentions = findMentions(text, members, me.uid);
      if (isMoment) {
        if (!media) throw new Error(mode === 'photo' ? t("Please choose a photo first.") : t("Please record a voice message first."));
        await postMoment(circle.id, me, media, text, mentions);
      } else {
        await postUpdate(circle.id, me, text, mentions);
      }
      router.back();
    } catch (e) {
      setError(friendlyError(e));
      setBusy(false);
    }
  }

  return (
    <Screen>
      {isMoment && !unlimited && (
        <Body muted>
          {t("Kumusta Moments this month:")}{' '}{used} of {MOMENTS_PER_MONTH}. Family Premium has unlimited Moments.
        </Body>
      )}
      {limitReached ? (
        <ErrorText>
          {t("Your family has used all")}{' '}{MOMENTS_PER_MONTH} {t("Kumusta Moments for this month. Switch to Family Premium for unlimited Moments, or post a text update.")}
        </ErrorText>
      ) : (
        <>
          {mode === 'photo' && <PhotoPicker media={media} onChange={setMedia} />}
          {mode === 'voice' && <VoiceRecorder media={media} onChange={setMedia} />}
          <Field
            label={isMoment ? t("Caption (optional)") : t("Your update")}
            value={text}
            onChangeText={setText}
            multiline
            maxLength={MAX_LENGTH}
            placeholder={isMoment ? t("Say something about it…") : t("e.g. Nakauwi na ako. Ingat kayo!")}
            autoFocus={!isMoment}
            hint={`${text.length}/${MAX_LENGTH}`}
          />
          <MentionPicker members={members} myUid={me.uid} text={text} onChangeText={setText} maxLength={MAX_LENGTH} />
          <ErrorText>{error}</ErrorText>
          <Button
            title={busy && isMoment ? t("Uploading…") : t("Post")}
            icon="send"
            onPress={onPost}
            loading={busy}
            disabled={isMoment ? !media : !text.trim()}
          />
        </>
      )}
    </Screen>
  );
}

function PhotoPicker({ media, onChange }: { media: MomentMedia | null; onChange: (m: MomentMedia | null) => void }) {
  const [error, setError] = useState('');

  async function pick(source: 'camera' | 'library') {
    setError('');
    if (source === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return setError(t("Please allow camera access in your phone settings."));
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.6, exif: false };
    const result =
      source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (result.canceled || !result.assets[0]) return;
    const a = result.assets[0];
    onChange({
      type: 'photo',
      uri: a.uri,
      contentType: a.mimeType ?? 'image/jpeg',
      aspectRatio: a.width && a.height ? a.width / a.height : undefined,
    });
  }

  return (
    <View style={{ gap: space.sm }}>
      {media ? (
        <Image
          source={{ uri: media.uri }}
          style={{ width: '100%', aspectRatio: media.aspectRatio || 4 / 3, borderRadius: radius.md }}
          contentFit="cover"
          accessibilityLabel={t("Selected photo")}
        />
      ) : (
        <View
          style={{
            height: 160,
            borderRadius: radius.md,
            borderWidth: 1.5,
            borderStyle: 'dashed',
            borderColor: colors.border,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.surface,
          }}
        >
          <Ionicons name="image-outline" size={48} color={colors.border} />
        </View>
      )}
      <Row>
        <Button title={t("Take photo")} icon="camera-outline" variant="secondary" onPress={() => pick('camera')} style={{ flex: 1 }} />
        <Button title={t("Gallery")} icon="images-outline" variant="secondary" onPress={() => pick('library')} style={{ flex: 1 }} />
      </Row>
      <ErrorText>{error}</ErrorText>
    </View>
  );
}

function VoiceRecorder({ media, onChange }: { media: MomentMedia | null; onChange: (m: MomentMedia | null) => void }) {
  const recorder = useAudioRecorder(VOICE_PRESET);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState('');
  const startedAt = useRef(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearInterval(timer.current);
    },
    [],
  );

  async function start() {
    setError('');
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) return setError(t("Please allow microphone access in your phone settings."));
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
    onChange(null);
    startedAt.current = Date.now();
    setElapsed(0);
    setRecording(true);
    timer.current = setInterval(() => {
      const ms = Date.now() - startedAt.current;
      setElapsed(ms);
      if (ms >= MAX_VOICE_MS) stop();
    }, 250);
  }

  async function stop() {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    const durationMs = Date.now() - startedAt.current;
    await recorder.stop();
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    setRecording(false);
    if (recorder.uri) onChange({ type: 'voice', uri: recorder.uri, contentType: 'audio/mp4', durationMs });
    else setError(t("The recording could not be saved. Please try again."));
  }

  const secs = Math.floor(elapsed / 1000);

  return (
    <View style={{ gap: space.md, alignItems: 'center' }}>
      <Pressable
        onPress={recording ? stop : start}
        accessibilityRole="button"
        accessibilityLabel={recording ? t("Stop recording") : media ? t("Record again") : t("Start recording")}
        style={({ pressed }) => ({
          width: 120,
          height: 120,
          borderRadius: 60,
          backgroundColor: recording ? colors.danger : colors.primary,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: pressed ? 0.85 : 1,
        })}
      >
        <Ionicons name={recording ? 'stop' : 'mic'} size={52} color={colors.white} />
      </Pressable>
      <Text style={[styles.body, { fontWeight: '700' }]}>
        {recording
          ? t("Recording… {0}:{1} (tap to stop)", [Math.floor(secs / 60), String(secs % 60).padStart(2, '0')])
          : media
            ? t("Listen back, or tap to record again")
            : t("Tap to record (up to 90 seconds)")}
      </Text>
      {media && !recording && (
        <View style={{ alignSelf: 'stretch' }}>
          <VoicePlayer url={media.uri} durationMs={media.durationMs} />
        </View>
      )}
      <ErrorText>{error}</ErrorText>
      {!recording && !media && <Text style={{ fontSize: font.small, color: colors.textMuted }}>{t("Speak close to your phone.")}</Text>}
    </View>
  );
}

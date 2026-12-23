import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { collection, doc, onSnapshot, orderBy, query } from '@react-native-firebase/firestore';
import { EmptyState, Loading, Row, Screen, styles } from '../../components/ui';
import { MemberAvatar, PostCard } from '../../components/family';
import { MentionPicker, MentionText } from '../../components/mentions';
import { LockedFeature, useFeatureGate } from '../../components/plan';
import { useCircle } from '../../context/SessionContext';
import { addComment, deleteComment, deletePostWithMedia, setHeart } from '../../lib/api';
import { relativeTime } from '../../lib/dates';
import { friendlyError } from '../../lib/errors';
import { db } from '../../lib/firebase';
import { findMentions } from '../../lib/mentions';
import { colors, font, radius, space } from '../../lib/theme';
import type { Comment, Post } from '../../lib/types';
import { useLiveQuery } from '../../lib/useLiveQuery';
import { t } from '../../lib/i18n';

function usePost(circleId: string, postId: string) {
  const [state, setState] = useState<{ key: string; post: Post | null } | null>(null);
  const key = `${circleId}/${postId}`;
  useEffect(
    () =>
      onSnapshot(
        doc(db, 'circles', circleId, 'posts', postId),
        (snap) => setState({ key, post: snap.exists() ? ({ ...snap.data(), id: snap.id } as Post) : null }),
        () => setState({ key, post: null }),
      ),
    [circleId, postId, key],
  );
  return state?.key === key ? { loading: false, post: state.post } : { loading: true, post: null };
}

export default function PostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { circle, me, members } = useCircle();
  const { can } = useFeatureGate();
  const { loading, post } = usePost(circle.id, id);
  const comments = useLiveQuery<Comment>(
    query(collection(db, 'circles', circle.id, 'posts', id, 'comments'), orderBy('createdAt', 'asc')),
    `comments:${circle.id}:${id}`,
  );
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const canComment = can('commentsReactions');

  if (loading) return <Loading />;
  if (!post) return <EmptyState icon="trash-outline" title={t("This post was deleted")} />;

  async function send() {
    if (!text.trim()) return;
    setSending(true);
    try {
      await addComment(circle.id, id, me, text, findMentions(text, members, me.uid));
      setText('');
    } catch (e) {
      Alert.alert(t("Could not comment"), friendlyError(e));
    } finally {
      setSending(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      <Screen>
        <PostCard
          post={post}
          myUid={me.uid}
          canReact={canComment}
          onHeart={(h) => setHeart(circle.id, post.id, me.uid, h).catch(() => {})}
          onDelete={() => deletePostWithMedia(circle.id, post).then(() => router.back())}
          onOpen={() => {}}
        />
        {!canComment ? (
          <LockedFeature feature="commentsReactions" title={t("Comments and reactions")} description={t("Reply to updates and send hearts to your family.")} />
        ) : (
          <>
            <Text style={styles.heading}>{t("Comments")}</Text>
            {comments.data.length === 0 && !comments.loading && <Text style={styles.hint}>{t("No comments yet. Be the first!")}</Text>}
            {comments.data.map((c) => (
              <Row key={c.id} style={{ alignItems: 'flex-start' }}>
                <MemberAvatar member={{ uid: c.authorId, displayName: c.authorName }} size={34} />
                <View style={{ flex: 1, backgroundColor: colors.surface, borderRadius: radius.md, padding: space.sm, borderWidth: 1, borderColor: colors.border }}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <Text style={{ fontWeight: '700', fontSize: font.small, color: colors.text }}>{c.authorName}</Text>
                    <Text style={styles.hint}>{relativeTime(c.createdAt?.toDate())}</Text>
                  </Row>
                  <MentionText text={c.text} mentions={c.mentions} />
                </View>
                {c.authorId === me.uid && (
                  <Pressable
                    onPress={() => deleteComment(circle.id, id, c.id)}
                    accessibilityRole="button"
                    accessibilityLabel={t("Delete comment")}
                    hitSlop={10}
                  >
                    <Ionicons name="close" size={18} color={colors.textMuted} />
                  </Pressable>
                )}
              </Row>
            ))}
            <Row style={{ marginTop: space.sm }}>
              <TextInput
                value={text}
                onChangeText={setText}
                placeholder={t("Write a comment…")}
                placeholderTextColor={colors.textMuted}
                maxLength={500}
                accessibilityLabel={t("Write a comment")}
                style={[styles.input, { flex: 1 }]}
                onSubmitEditing={send}
                returnKeyType="send"
              />
              <Pressable
                onPress={send}
                disabled={sending || !text.trim()}
                accessibilityRole="button"
                accessibilityLabel={t("Send comment")}
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: 26,
                  backgroundColor: colors.primary,
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: sending || !text.trim() ? 0.5 : 1,
                }}
              >
                <Ionicons name="send" size={22} color={colors.white} />
              </Pressable>
            </Row>
            <MentionPicker members={members} myUid={me.uid} text={text} onChangeText={setText} maxLength={500} />
          </>
        )}
      </Screen>
    </KeyboardAvoidingView>
  );
}

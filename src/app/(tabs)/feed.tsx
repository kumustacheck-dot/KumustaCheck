import { useState } from 'react';
import { Alert, FlatList, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { collection, limit, orderBy, query } from '@react-native-firebase/firestore';
import { EmptyState, Loading, Row } from '../../components/ui';
import { PostCard } from '../../components/family';
import { PlanBadge, useFeatureGate } from '../../components/plan';
import { useCircle } from '../../context/SessionContext';
import { deletePostWithMedia, setHeart } from '../../lib/api';
import { friendlyError } from '../../lib/errors';
import { db } from '../../lib/firebase';
import { colors, font, radius, space } from '../../lib/theme';
import { MOMENT_TYPES, type Post } from '../../lib/types';
import { useLiveQuery } from '../../lib/useLiveQuery';
import { t } from '../../lib/i18n';

type Filter = 'all' | 'moments';

export default function Feed() {
  const { circle, me } = useCircle();
  const { can, guard } = useFeatureGate();
  const [filter, setFilter] = useState<Filter>('all');
  const posts = useLiveQuery<Post>(
    query(collection(db, 'circles', circle.id, 'posts'), orderBy('createdAt', 'desc'), limit(100)),
    `posts:${circle.id}`,
  );
  const shown = filter === 'all' ? posts.data : posts.data.filter((p) => MOMENT_TYPES.includes(p.type));
  const canReact = can('commentsReactions');

  const compose = (mode: 'text' | 'photo' | 'voice') => router.push({ pathname: '/compose', params: { mode } });

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <FlatList
        data={shown}
        keyExtractor={(p) => p.id}
        contentContainerStyle={{ padding: space.md, gap: space.md, flexGrow: 1 }}
        ListHeaderComponent={
          <View style={{ gap: space.md }}>
            <Row style={{ gap: space.sm }}>
              <FilterChip label={t("All updates")} selected={filter === 'all'} onPress={() => setFilter('all')} />
              <FilterChip
                label={t("Kumusta Moments")}
                badge
                selected={filter === 'moments'}
                onPress={() => guard('kumustaMoments', () => setFilter('moments'))}
              />
            </Row>

            <Row
              style={{
                backgroundColor: colors.surface,
                borderRadius: radius.md,
                borderWidth: 1,
                borderColor: colors.border,
                paddingLeft: space.md,
                paddingRight: space.sm,
                minHeight: 56,
                gap: space.sm,
              }}
            >
              <Pressable
                onPress={() => compose('text')}
                accessibilityRole="button"
                accessibilityLabel={t("Share a quick update")}
                style={{ flex: 1, justifyContent: 'center', minHeight: 56 }}
              >
                <Text style={{ fontSize: font.body, color: colors.textMuted }}>{t("Share a quick update...")}</Text>
              </Pressable>
              <ComposerIcon icon="image-outline" label={t("Share a photo")} onPress={() => guard('kumustaMoments', () => compose('photo'))} />
              <ComposerIcon icon="mic-outline" label={t("Record a voice message")} onPress={() => guard('kumustaMoments', () => compose('voice'))} />
            </Row>
          </View>
        }
        renderItem={({ item }) => (
          <PostCard
            post={item}
            myUid={me.uid}
            canReact={canReact}
            onHeart={(h) => setHeart(circle.id, item.id, me.uid, h).catch((e) => Alert.alert(t("Could not react"), friendlyError(e)))}
            onDelete={() => deletePostWithMedia(circle.id, item).catch((e) => Alert.alert(t("Could not delete"), friendlyError(e)))}
          />
        )}
        ListEmptyComponent={
          posts.loading ? (
            <Loading />
          ) : (
            <EmptyState
              icon={filter === 'all' ? 'chatbubbles-outline' : 'images-outline'}
              title={filter === 'all' ? t("No updates yet") : t("No Kumusta Moments yet")}
              body={
                filter === 'all'
                  ? t("Share a short update with your family, like \"Nakauwi na ako\" or \"Nag-lunch na kami\".")
                  : t("Share a photo or a voice message with your family.")
              }
            />
          )
        }
      />
    </View>
  );
}

function FilterChip({ label, selected, badge, onPress }: { label: string; selected: boolean; badge?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: space.md,
        minHeight: 44,
        borderRadius: radius.round,
        backgroundColor: selected ? colors.primary : colors.surface,
        borderWidth: 1,
        borderColor: selected ? colors.primary : colors.border,
      }}
    >
      <Text style={{ fontSize: font.small, fontWeight: '700', color: selected ? colors.white : colors.text }}>{label}</Text>
      {badge && <PlanBadge plan="basic" />}
    </Pressable>
  );
}

function ComposerIcon({ icon, label, onPress }: { icon: 'image-outline' | 'mic-outline'; label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: radius.md,
        backgroundColor: colors.primarySoft,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Ionicons name={icon} size={22} color={colors.primary} />
    </Pressable>
  );
}


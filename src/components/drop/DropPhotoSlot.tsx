/**
 * 한마디 남기기 — 디스크 뒤에 비스듬히 꽂힌 인화지 (시안 PhotoB ①, PhotoBRest ①·③).
 * 비어 있으면 점선 자리에 카메라 + '사진', 붙이면 흰 테두리 인화지에 사진과 빼기(×), 올리는 중엔 흐리게 + 동그라미,
 * 못 올렸으면 빨간 느낌표(누르면 다시 올리기). 디스크는 인화지 앞에 겹친다.
 */
import React from 'react';
import { ActivityIndicator, Image, View, type ViewStyle } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { Press, T } from '@/components/ui';
import { openDraftPhotoMenu, removeDraftPhoto, retryDraftPhoto } from '@/services/dropPhoto';
import type { DraftPhoto } from '@/store/draft';
import { colors } from '@/theme/tokens';

const PRINT_W = 92;
const PRINT_H = 118;
const BORDER = 6; // 인화지 흰 테두리 (아래는 넓게)
const BOTTOM = 18;

/** disc: 앞에 겹칠 디스크 (크기 size) */
export function DropPhotoSlot({ photo, disc, size, style }: { photo: DraftPhoto | null; disc: React.ReactNode; size: number; style?: ViewStyle }) {
  const left = Math.round(size * 0.72);
  const width = left + PRINT_W + 12;
  const height = Math.max(size, PRINT_H) + 8;
  return (
    <View style={[{ width, height }, style]}>
      <View style={{ position: 'absolute', left, top: 0, width: PRINT_W, height: PRINT_H, transform: [{ rotate: '6deg' }] }}>
        {photo ? <Print photo={photo} /> : <Empty />}
      </View>
      <View style={{ position: 'absolute', left: 0, top: Math.round((height - size) / 2) }}>{disc}</View>
    </View>
  );
}

function Empty() {
  return (
    <Press
      onPress={openDraftPhotoMenu}
      accessibilityLabel="사진 붙이기"
      style={{ flex: 1, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.lineStrong, borderRadius: 2, alignItems: 'center', justifyContent: 'center', gap: 4, paddingLeft: 18 }}
    >
      <Icon name="camera" size={18} color={colors.ink3} strokeWidth={1.6} />
      <T v="tiny" style={{ color: colors.ink3 }}>사진</T>
    </Press>
  );
}

function Print({ photo }: { photo: DraftPhoto }) {
  const failed = photo.status === 'failed';
  const uploading = photo.status === 'uploading';
  return (
    <>
      <Press
        onPress={failed ? retryDraftPhoto : openDraftPhotoMenu}
        accessibilityLabel={failed ? '사진 다시 올리기' : uploading ? '사진 올리는 중' : '붙인 사진 바꾸기'}
        style={{ flex: 1, padding: BORDER, paddingBottom: BOTTOM, borderRadius: 2, backgroundColor: '#FFFFFF', shadowColor: '#12214A', shadowOpacity: 0.16, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 4 }}
      >
        <Image source={{ uri: photo.uri }} style={{ flex: 1, backgroundColor: colors.card2, opacity: uploading ? 0.55 : 1 }} resizeMode="cover" />
        {uploading ? <ActivityIndicator color={colors.ink2} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: BOTTOM - BORDER }} /> : null}
        {failed ? (
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: BOTTOM - BORDER, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: colors.caution, alignItems: 'center', justifyContent: 'center' }}>
              <T v="captionStrong" style={{ color: '#FFFFFF' }}>!</T>
            </View>
          </View>
        ) : null}
      </Press>
      <Press
        onPress={removeDraftPhoto}
        hitSlop={10}
        accessibilityLabel="사진 빼기"
        style={{ position: 'absolute', right: -9, top: -9, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}
      >
        <Icon name="close" size={12} color="#FFFFFF" strokeWidth={2.4} />
      </Press>
    </>
  );
}

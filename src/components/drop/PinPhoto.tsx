/**
 * 핀 미리보기 — 알약 뒤에 비스듬히 꽂힌 사진 한 장 (시안 PhotoB ②·③, PhotoBRest ⑤).
 * 뒤에 있을 땐 알약 오른쪽으로 조금 보이고, 누르면 앞으로 크게 나와 알약을 덮는다. 앞에서 사진·돌리기 버튼을 누르면 다시 뒤로.
 * 운영에서 가린 사진은 회색 인화지 + 가림 아이콘만 (누를 수 없음).
 * 알약 헤더(폭 ringW) 안에 두 번 그린다 — back은 알약보다 먼저(뒤), front는 알약 다음(앞).
 */
import React from 'react';
import { Animated, Easing, Image, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { Press, T } from '@/components/ui';
import { colors } from '@/theme/tokens';

const BORDER = 7;
const CAPTION = 40; // 앞 인화지 아래 넓은 여백 — 곡 · 가수 + 돌리기

interface Geometry { ringW: number; capW: number; capH: number }

export function usePinPhoto() {
  const [front, setFront] = React.useState(false);
  const t = React.useRef(new Animated.Value(0)).current;
  const flip = React.useCallback((to: boolean) => {
    setFront(to);
    Animated.timing(t, { toValue: to ? 1 : 0, duration: 200, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [t]);
  return { front, t, flip };
}

type Flip = ReturnType<typeof usePinPhoto>;

/** 알약 뒤 — 오른쪽으로 조금 비어져 나온 작은 인화지 */
export function PinPhotoBack({ url, hidden, g, flip }: { url: string | null | undefined; hidden: boolean; g: Geometry; flip: Flip }) {
  const w = Math.round(g.capW * 0.42);
  const h = Math.round(w * 1.25);
  const left = Math.round(g.ringW / 2 + g.capW / 2 - w * 0.66);
  const top = Math.round(g.capH * 0.44);
  const style = {
    position: 'absolute' as const, left, top, width: w, height: h, padding: 5, paddingBottom: 14, backgroundColor: '#FFFFFF', borderRadius: 2,
    shadowColor: '#12214A', shadowOpacity: 0.14, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 3,
    transform: [{ rotate: '7deg' }],
    opacity: flip.t.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
  };
  if (hidden) {
    return (
      <Animated.View style={style} accessible accessibilityLabel="가려진 사진">
        <View style={{ flex: 1, backgroundColor: '#EEF1F6', alignItems: 'center', justifyContent: 'center', paddingLeft: Math.round(w * 0.62) }}>
          <Icon name="eyeOff" size={20} color={colors.ink3} strokeWidth={1.6} />
        </View>
      </Animated.View>
    );
  }
  if (!url) return null;
  return (
    <Animated.View style={style} pointerEvents={flip.front ? 'none' : 'auto'}>
      <Press onPress={() => flip.flip(true)} accessibilityLabel="붙은 사진 크게 보기" style={{ flex: 1 }}>
        <Image source={{ uri: url }} style={{ flex: 1, backgroundColor: colors.card2 }} resizeMode="cover" />
      </Press>
    </Animated.View>
  );
}

/** 알약 앞 — 크게 나온 인화지. 아래 여백에 곡 · 가수와 돌리기 */
export function PinPhotoFront({ url, caption, g, flip }: { url: string | null | undefined; caption: string; g: Geometry; flip: Flip }) {
  if (!url) return null;
  // 알약 높이 안에 들어오게 — 시트 위로 넘거나 ⋯ 버튼을 가리지 않게
  const h = g.capH;
  const imageH = h - BORDER - CAPTION;
  const w = Math.round(Math.min(g.capW * 1.08, imageH * 0.92 + BORDER * 2));
  const back = () => flip.flip(false);
  return (
    <Animated.View
      pointerEvents={flip.front ? 'auto' : 'none'}
      style={{
        position: 'absolute', left: Math.round((g.ringW - w) / 2), top: Math.round((g.capH - h) / 2), width: w, height: h,
        padding: BORDER, paddingBottom: 0, backgroundColor: '#FFFFFF', borderRadius: 3,
        shadowColor: '#12214A', shadowOpacity: 0.2, shadowRadius: 18, shadowOffset: { width: 0, height: 6 }, elevation: 10,
        opacity: flip.t,
        transform: [
          { rotate: '-2deg' },
          { scale: flip.t.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) },
          { translateX: flip.t.interpolate({ inputRange: [0, 1], outputRange: [g.capW * 0.25, 0] }) },
        ],
      }}
    >
      <Press onPress={back} accessibilityLabel="사진을 뒤로 넘기기" style={{ height: imageH }}>
        <Image source={{ uri: url }} style={{ flex: 1, backgroundColor: colors.card2 }} resizeMode="cover" />
      </Press>
      <View style={{ height: CAPTION, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 4 }}>
        <T v="caption" numberOfLines={1} style={{ flex: 1, color: colors.ink }}>{caption}</T>
        <Press onPress={back} hitSlop={10} accessibilityLabel="앨범으로 돌리기" style={{ padding: 4 }}>
          <Icon name="rotate" size={18} color={colors.ink3} strokeWidth={1.7} />
        </Press>
      </View>
    </Animated.View>
  );
}

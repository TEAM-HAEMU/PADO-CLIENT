/**
 * 지도 고름이 재생 곡을 따라간다 — 재생 곡이 다른 곡으로 바뀌면 그 곡의 드랍을 고른 것처럼 옮기고(onFollow), 옮길 드랍이 없으면 고름을 푼다(onRelease).
 * 규칙: utils/mapSelect.ts followSong·watchPick. 주변 곡 자동 재생·미니 디스크 길게 누르기(다음 곡) 등 계기는 가리지 않는다. 일시정지·같은 곡 다시 재생은 그대로.
 * 옮기기는 재생 곡이 실제로 바뀐 순간에만 — 고르기가 바뀌어 다시 볼 때(투표 드랍을 누름 등)는 지금 나오는 곡으로 고름을 빼앗지 않는다.
 * 재생 곡은 구독(subscribe)으로만 본다 — 곡이 바뀔 때마다 지도 화면 전체가 다시 그려지지 않게.
 * dropId: 지금 고른 드랍. songId: 그 드랍이 틀어 둔 곡 — 투표·플리·잠긴 드랍처럼 곡을 틀지 않는 고르기는 null
 */
import { useEffect, useRef } from 'react';
import { usePreviewStore } from '@/services/preview';
import { followSong, type PickWatch } from '@/utils/mapSelect';

export interface FollowPlayingSong {
  /** 재생 곡의 드랍 중 지도 목록에 있는 열린 드랍 id (없으면 null) */
  targetOf: (key: string, dropId: string | undefined) => string | null;
  /** 지금 지도를 움직여도 되는가 (지도가 보이고 앱이 앞에 있을 때) */
  canFollow: () => boolean;
  onFollow: (dropId: string) => void;
  onRelease: () => void;
}

export function useFollowPlayingSong(dropId: string | null, songId: string | null, opts: FollowPlayingSong) {
  const watch = useRef<PickWatch>(null);
  const latest = useRef(opts);
  latest.current = opts;
  useEffect(() => {
    const pick = dropId && songId ? { dropId, songId } : null;
    const apply = (r: { watch: PickWatch; release: boolean; follow?: string | null }) => {
      watch.current = r.watch;
      if (r.follow) latest.current.onFollow(r.follow);
      else if (r.release) latest.current.onRelease();
    };
    // 고르기가 바뀐 지금 — 고른 곡이 이미 나오는지만 본다 (옮기지 않음)
    apply(followSong(watch.current, pick, usePreviewStore.getState().key, null, false));
    return usePreviewStore.subscribe((st, prev) => {
      if (st.key === prev.key) return;
      const o = latest.current;
      const t = st.key ? o.targetOf(st.key, st.meta?.dropId) : null;
      apply(followSong(watch.current, pick, st.key, t && t !== dropId ? t : null, o.canFollow()));
    });
  }, [dropId, songId]);
}

/**
 * 지도에서 드랍을 고를 때의 순서 (네이티브 의존 없음) — 카메라 이동 · 그릴 핀 고르기 · 핀 크기 · 말풍선.
 * 고르는 순간에 카메라 이동, 마커 만들기·지우기, 핀 크기 바꾸기(Android는 비트맵을 40ms마다 다시 찍음), 말풍선 마운트가 한꺼번에 몰리면
 * 카메라 이동이 끊긴다 → 그릴 핀은 이동을 시작할 때 도착 영역 기준으로 한 번만 고르고, 핀 크기·말풍선은 카메라가 도착한 뒤에 바꾼다.
 */
import type { DropSummary } from '@/api/types';
import { focusCamera } from '@/utils/dropBubble';
import type { Coords } from '@/utils/geo';
import { needsRepick, type MapRegion } from '@/utils/mapPins';

/** 앱이 옮기는 카메라 — 지도 명령(가운데만 또는 영역)과 도착했을 때 보일 영역 */
export interface CameraMove {
  camera: { center: Coords } | { region: MapRegion };
  /** 도착 영역 — 그릴 핀을 이 영역으로 미리 고른다 */
  dest: MapRegion;
}

/** 고른 드랍으로 옮길 카메라 (focusCamera와 같은 규칙) + 도착 영역. 가운데만 옮기면 지금 확대 수준 그대로 */
export function focusMove(target: Coords, view: MapRegion | null): CameraMove {
  const camera = focusCamera(target, view);
  if ('region' in camera) return { camera, dest: camera.region };
  // focusCamera는 영역(view)을 알 때만 가운데만 옮긴다
  return { camera, dest: { ...(view as MapRegion), latitude: target.latitude, longitude: target.longitude } };
}

/** 카메라 가운데가 이미 그 자리인가 (화면 폭의 0.2% 안) — 지도가 움직이지 않으면 이동이 끝났다는 신호도 오지 않을 수 있다 */
export function alreadyThere(view: MapRegion | null, target: Coords) {
  if (!view) return false;
  return Math.abs(view.latitude - target.latitude) <= view.latitudeDelta * 0.002 && Math.abs(view.longitude - target.longitude) <= view.longitudeDelta * 0.002;
}

/**
 * 지도가 알려 준 보이는 범위(getMapBoundaries) → 영역. 값이 비정상이면(숫자가 아님·폭 0) null.
 * 날짜변경선을 넘는 범위면 경도 폭에 360을 더한다 (네이티브 영역 계산과 같은 규칙)
 */
export function regionOfBounds(b: { northEast: Coords; southWest: Coords } | null | undefined): MapRegion | null {
  if (!b) return null;
  const { northEast: ne, southWest: sw } = b;
  const nums = [ne.latitude, ne.longitude, sw.latitude, sw.longitude];
  if (!nums.every(Number.isFinite)) return null;
  const latitudeDelta = ne.latitude - sw.latitude;
  const wraps = ne.longitude < sw.longitude;
  const longitudeDelta = ne.longitude - sw.longitude + (wraps ? 360 : 0);
  if (!(latitudeDelta > 0) || !(longitudeDelta > 0)) return null;
  let longitude = (ne.longitude + sw.longitude + (wraps ? 360 : 0)) / 2;
  if (longitude > 180) longitude -= 360;
  return { latitude: (ne.latitude + sw.latitude) / 2, longitude, latitudeDelta, longitudeDelta };
}

/** 앱이 카메라를 옮길 때 이동 시간 뒤로 더 기다리는 여유 — 이 안에 이동이 끝났다는 신호가 오지 않아도 도착한 것으로 본다 */
export const AUTO_MOVE_SLACK_MS = 300;

/**
 * 지도가 움직이는 중에 그릴 핀·묶음을 다시 고를까 (onRegionChange).
 * 앱이 옮기는 중(autoUntil 전, 사용자 제스처 아님)이면 고르지 않는다 — 시작할 때 도착 영역으로 이미 골라 두었다.
 * 그 밖(손으로 끌기·핀치)은 needsRepick 그대로 (#24: 크게 축소하는 동안에도 핀·묶음이 따라 나오게). clustered: 지금 묶음을 그리고 있는가
 */
export function repickWhileMoving(drawn: MapRegion | null, next: MapRegion, opts: { autoUntil: number | null; now: number; isGesture?: boolean; clustered?: boolean }) {
  if (opts.autoUntil != null && opts.now < opts.autoUntil && !opts.isGesture) return false;
  return needsRepick(drawn, next, opts.clustered);
}

/**
 * 지도에서 보이는 고르기 상태 — 핀 크기(activeId)와 말풍선(bubbleId).
 * selectedId는 누르는 즉시 바뀌고(하단 목록 표시·한 번 더 누르면 자세히), arrivedId는 카메라가 그 드랍에 도착하면 바뀐다.
 *  · 크게 그리는 핀은 도착한 드랍(없으면 가장 가까운 열린 드랍) — 이동하는 동안엔 전에 크던 핀이 그대로 크다
 *  · 말풍선은 고른 드랍에 도착한 뒤에만 (다른 드랍으로 옮겨 가는 동안엔 전 말풍선도 없다)
 */
export function selectionLook(selectedId: string | null, arrivedId: string | null, nearestId: string | undefined) {
  return {
    activeId: arrivedId ?? nearestId,
    bubbleId: selectedId && selectedId === arrivedId ? selectedId : null,
  };
}

/** 고른 음악 드랍의 재생 추적 — 그 곡이 한 번이라도 재생됐는지 (고른 드랍이 바뀌면 처음부터) */
export type PickWatch = { dropId: string; songId: string; aired: boolean } | null;

/**
 * 고른 음악 드랍이 재생 곡과 어긋나면 고름을 푼다 (2026-11-20 TestFlight 제보: 직접 고른 곡이 끝나고 자동 재생이 다음 곡으로 넘어가도
 * 고름 테두리·말풍선이 앞 곡에 남아 강조가 둘이 되고, 말풍선이 재생 중이 아닌 곡을 가리켰다).
 *  · 고른 곡이 재생된 적이 있고, 재생 곡이 다른 곡으로 바뀌면 release — 자동 재생·미니 디스크 길게 누르기(다음 곡) 등 계기는 가리지 않는다
 *  · 곡이 끝나 아무것도 안 나오는 동안(key 없음)·일시정지·같은 곡 다시 재생은 그대로 둔다
 *  · 고른 곡이 아직 재생되기 전(불러오는 중·미리듣기 없음)에 다른 곡이 바뀌는 건 고름과 상관없다 — 그대로 둔다
 *  · 음악이 아닌 드랍(투표·플리)과 잠긴 드랍은 처음부터 곡을 틀지 않으므로 pick을 null로 넘긴다 (추적하지 않음)
 * 재생 곡을 따라 고름을 옮기는 건 followSong이 정한다 — 여기서는 풀지 말지만.
 */
export function watchPick(watch: PickWatch, pick: { dropId: string; songId: string } | null, key: string | null): { watch: PickWatch; release: boolean } {
  if (!pick) return { watch: null, release: false };
  const w = watch && watch.dropId === pick.dropId && watch.songId === pick.songId ? watch : { ...pick, aired: false };
  if (key === pick.songId) return { watch: w.aired ? w : { ...w, aired: true }, release: false };
  if (key && w.aired) return { watch: null, release: true };
  return { watch: w, release: false };
}

/**
 * 재생 곡이 바뀐 순간(key가 달라질 때만 부른다) 지도 고름을 어떻게 할지 (2026-12-07 사용자 제보: 자동 재생으로 다음 곡이 나와도 지도가 가만히 있다).
 *  · 새 곡의 드랍(target — 지도 목록에 있는 열린 드랍, 지금 고른 드랍이 아님)이 있으면 그 드랍을 고른 것처럼 옮긴다(follow) — 핀을 누를 때처럼 지도 이동·말풍선
 *  · 단 고른 음악 드랍의 곡이 아직 나오기 전(불러오는 중)이거나 지금 나오는 중이면 사용자가 고른 것이 먼저 — 옮기지 않는다
 *  · 옮길 드랍이 없거나 지금 따라갈 수 없으면(canFollow — 지도가 안 보임 등) 예전 규칙(watchPick)대로 푼다
 * 계기(주변 곡 자동 재생·미니 디스크 길게 누르기)는 가리지 않는다. 옮기면 watch는 비운다 — 새로 고른 드랍을 처음부터 센다
 */
export function followSong(watch: PickWatch, pick: { dropId: string; songId: string } | null, key: string | null, target: string | null, canFollow: boolean): { watch: PickWatch; release: boolean; follow: string | null } {
  const r = watchPick(watch, pick, key);
  if (!key || !target || !canFollow || (pick && !r.release)) return { ...r, follow: null };
  return { watch: null, release: false, follow: target };
}

/**
 * 핀 접근성 문구 둘째 줄 — 거리는 넣지 않는다.
 * 거리를 넣으면 GPS가 갱신될 때(2~4초)마다 바뀌어 지도 핀 100개의 memo가 다 깨지고 마커를 모두 다시 커밋한다 (거리는 하단 목록·말풍선에 있다)
 */
export function pinSubtitle(d: DropSummary, locked: boolean) {
  if (locked) return '더 가까이 가면 들을 수 있어요';
  return d.type === 'MUSIC' ? d.artist : dropSub(d);
}

/** 투표·플리 둘째 줄 (음악이면 가수) — 하단 목록·프로필 목록과 같은 문구 */
export const dropSub = (d: DropSummary) => (d.type === 'MUSIC' ? d.artist : d.type === 'VOTE' ? `투표 · ${d.options.length}곡` : `플레이리스트 · ${d.songIds.length}곡`);

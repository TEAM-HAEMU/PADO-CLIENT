/**
 * API 명세 1:1 함수. 경로·메서드·인증 요구사항은 명세 그대로 (운영자용 /admin 제외).
 */
import { api, request } from './client';
import type {
  AppNotification, BlockedUser, Comment, CreateDropBody, DropDetail, DropPhotoUpload, DropSummary, LikedDrop, MyProfile,
  PlaylistDetail, PlaylistSummary, PushPlatform, PushSettings, PushSettingsResponse, RegisterBody, ReportReason, ReportTarget, SocialLoginBody, SocialLoginResponse, SocialProvider,
  SocialSignupBody, Song, Term, TokenPair, UpdateProfileBody, UserAgreement, UUID,
} from './types';
import { env } from '@/config';

/** 목 모드에서 목 서버(mock/server)에 아직 없는 경로 — 앱 버전·최근 앨범 이미지 (mock/appInfo) */
const appMock = () => require('./mock/appInfo') as typeof import('./mock/appInfo');

/** 경로 조각 인코딩 — 딥링크 등 외부에서 온 ID로 다른 경로를 호출하지 못하게 */
const e = encodeURIComponent;

// ── 인증
export const authApi = {
  register: (body: RegisterBody) => api.post('/auth/register', body, { auth: 'none' }),
  login: (email: string, password: string) => api.post<TokenPair>('/auth/login', { email, password }, { auth: 'none' }),
  logout: (refreshToken: string) => api.post('/auth/logout', { refreshToken }, { auth: 'none' }),
  social: (provider: SocialProvider, body: SocialLoginBody) =>
    api.post<SocialLoginResponse>(`/oauth2/${provider}`, body, { auth: 'none' }),
  socialSignup: (body: SocialSignupBody) => api.post<TokenPair>('/oauth2/signup', body, { auth: 'none' }),
  terms: () => api.get<Term[]>('/terms', { auth: 'none' }),
  /** 비밀번호 재설정: 인증번호 메일 → 인증번호 확인(재설정 토큰) → 새 비밀번호. 성공해도 자동 로그인하지 않는다 */
  passwordReset: {
    requestCode: (email: string) => api.post('/auth/password-reset/code', { email }, { auth: 'none' }),
    verify: (email: string, code: string) => api.post<{ resetToken: string }>('/auth/password-reset/verify', { email, code }, { auth: 'none' }),
    reset: (resetToken: string, newPassword: string) => api.post('/auth/password-reset', { resetToken, newPassword }, { auth: 'none' }),
  },
};

// ── 회원
export const userApi = {
  me: () => api.get<MyProfile>('/users'),
  update: (body: UpdateProfileBody) => api.patch('/users', body),
  uploadProfileImage: (uri: string, mime = 'image/jpeg', name = 'profile.jpg') => {
    const form = new FormData();
    form.append('image', { uri, type: mime, name } as unknown as Blob);
    return api.put<{ profileImageUrl: string }>('/users/profile-image', undefined, { form } as never);
  },
  withdraw: () => api.post('/users/withdrawal'),
  myDrops: () => api.get<{ droppings: DropSummary[] }>('/users/my-drop').then(r => r.droppings),
  myLikes: () => api.get<{ droppings: LikedDrop[] }>('/users/my-like').then(r => r.droppings),
  agreements: () => api.get<UserAgreement[]>('/users/agreements'),
  setMarketing: (agreed: boolean) => api.put('/users/agreements/marketing', { agreed }),
};

// ── 음악
export const songApi = {
  search: (query: string, limit = 20) => api.get<{ songs: Song[] }>('/songs/search', { query: { query, limit }, auth: 'none' }).then(r => r.songs),
  get: (id: UUID) => api.get<Song>(`/songs/${e(id)}`, { auth: 'none' }),
};

// ── 드랍
export const dropApi = {
  nearby: (latitude: number, longitude: number, distanceKm: number) =>
    api.get<{ droppings: DropSummary[] }>('/droppings', { query: { latitude, longitude, distance: distanceKm }, auth: 'optional' }).then(r => r.droppings),
  get: (id: UUID) => api.get<DropDetail>(`/droppings/${e(id)}`, { auth: 'optional' }),
  create: (body: CreateDropBody) => api.post('/droppings', body),
  /** 드랍 사진 올리기 — JPEG 5MB까지. 서버가 위치 등 메타데이터를 지우고 photoId를 준다 */
  uploadPhoto: (uri: string, name = 'drop-photo.jpg'): Promise<DropPhotoUpload> => {
    if (env.useMock) return appMock().uploadDropPhoto(uri);
    const form = new FormData();
    form.append('image', { uri, type: 'image/jpeg', name } as unknown as Blob);
    return api.post<DropPhotoUpload>('/droppings/photos', undefined, { form } as never);
  },
  remove: (id: UUID) => api.delete(`/droppings/${e(id)}`),
  vote: (id: UUID, songId: UUID) => api.post(`/droppings/${e(id)}/vote`, { songId }),
  unvote: (id: UUID) => api.delete(`/droppings/${e(id)}/vote`),
  /** 최근 드랍 앨범 이미지 (최신순 최대 9개, 서버 1시간 캐시) — 드랍 종류 화면 예시 그림. 응답 검사는 utils/albumSlots */
  recentAlbumImages: () =>
    env.useMock ? appMock().recentAlbumImages() : api.get<{ albumImageUrls?: unknown }>('/droppings/recent-album-images', { auth: 'none' }).then(r => r?.albumImageUrls),
};

// ── 운영 설정 (로그인 불필요)
export const settingsApi = {
  /** 좌표를 주면 같은 지역 모드일 때 그 좌표의 지역(region)도 온다. 응답 모양 검사는 hooks/useDropRadius */
  dropRadius: (at?: { latitude: number; longitude: number } | null) =>
    api.get<unknown>('/settings/drop-radius', { auth: 'none', query: at ? { latitude: at.latitude.toFixed(4), longitude: at.longitude.toFixed(4) } : undefined }),
  /** 플랫폼별 최소·최신 앱 버전 (기준이 없으면 "0"). 비교는 앱이 한다 — utils/appVersion */
  appVersion: () => (env.useMock ? appMock().appVersion() : api.get<unknown>('/settings/app-version', { auth: 'none' })),
};

// ── 행정구역 (지도 위 제목 — 화면 가운데 지점의 시·도/시·군·구/동 이름, place면 그 자리의 아는 장소도). 응답 검사는 utils/mapPlace
export const regionApi = {
  at: (latitude: number, longitude: number, place = false) =>
    api.get<unknown>('/regions/at', { query: { latitude: latitude.toFixed(4), longitude: longitude.toFixed(4), place: place ? 'true' : undefined } }),
};

// ── 좋아요
export const likeApi = {
  toggle: (droppingId: UUID) => api.post<{ liked: boolean }>('/likes', { droppingId }),
  countForDrop: (droppingId: UUID) => api.get<{ likeCount: number }>(`/likes/count/dropping/${e(droppingId)}`).then(r => r.likeCount),
  countMine: () => api.get<{ likeCount: number }>('/likes/count/user').then(r => r.likeCount),
};

// ── 댓글
export const commentApi = {
  list: (droppingId: UUID) => api.get<Comment[]>(`/comments/droppings/${e(droppingId)}`),
  count: (droppingId: UUID) => api.get<number>(`/comments/count/${e(droppingId)}`),
  create: (droppingId: UUID, content: string) => api.post('/comments', { content, droppingId }),
  update: (commentId: UUID, content: string) => api.put(`/comments/${e(commentId)}`, { content }),
  remove: (commentId: UUID) => api.delete(`/comments/${e(commentId)}`),
};

// ── 알림
export const notificationApi = {
  list: (limit = 50) => api.get<{ notifications: AppNotification[] }>('/notifications', { query: { limit } }).then(r => r.notifications),
  unreadCount: () => api.get<{ count: number }>('/notifications/unread-count').then(r => r.count),
  read: (id: UUID) => api.patch(`/notifications/${e(id)}/read`),
  readAll: () => api.patch('/notifications/read-all'),
};

// ── 푸시 알림 (FCM) — 토큰·설정·마지막 행정동
export const pushApi = {
  /** 같은 토큰이 다른 사용자에게 있으면 서버가 지금 사용자로 옮긴다 */
  registerToken: (token: string, platform: PushPlatform, appVersion: string) => api.put('/push/tokens', { token, platform, appVersion }),
  /** 로그아웃 직전 — 없어도 204. accessToken: 로그아웃 순간에 잡아 둔 로그인 토큰 (그 사이 비워져도 이 토큰으로) */
  deleteToken: (token: string, accessToken?: string) => request('DELETE', '/push/tokens', { body: { token }, accessToken }),
  settings: () => api.get<PushSettingsResponse>('/push/settings'),
  /** 일부만 보내도 된다. 바뀐 전체 값이 돌아온다 */
  updateSettings: (patch: Partial<PushSettings>) => api.put<PushSettingsResponse>('/push/settings', patch),
  /** 주변 새 드랍 — 서버가 행정동 코드만 남기고 좌표는 버린다 (nearby가 꺼져 있으면 저장 안 함) */
  region: (latitude: number, longitude: number) => api.put('/push/region', { latitude: Number(latitude.toFixed(4)), longitude: Number(longitude.toFixed(4)) }),
};

// ── 플레이리스트
export const playlistApi = {
  mine: () => api.get<{ playlists: PlaylistSummary[] }>('/playlists/my').then(r => r.playlists),
  get: (id: UUID) => api.get<PlaylistDetail>(`/playlists/${e(id)}`),
  create: (name: string) => api.post('/playlists', { name }),
  rename: (id: UUID, name: string) => api.put(`/playlists/${e(id)}`, { name }),
  remove: (id: UUID) => api.delete(`/playlists/${e(id)}`),
  addSongs: (id: UUID, songIds: UUID[]) => api.post(`/playlists/${e(id)}/songs`, { songIds }),
  removeSong: (id: UUID, songId: UUID) => api.delete(`/playlists/${e(id)}/songs/${e(songId)}`),
};

// ── 신고·차단
export const safetyApi = {
  report: (targetType: ReportTarget, targetId: UUID, reason: ReportReason, detail?: string) =>
    api.post('/reports', { targetType, targetId, reason, ...(detail ? { detail } : {}) }),
  block: (userId: UUID) => api.post('/blocks', { userId }),
  blocks: () => api.get<BlockedUser[]>('/blocks'),
  unblock: (userId: UUID) => api.delete(`/blocks/${e(userId)}`),
};

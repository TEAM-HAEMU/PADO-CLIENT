/** 3.3 한마디 남기기 — Figma 'B 3.3 한마디 남기기' (고른 곡 · 한마디 입력 · 추천 문구) → POST /droppings. 음악 드랍은 디스크 뒤에 사진 한 장 (시안 PhotoB) */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, ScrollView, TextInput, useWindowDimensions, View } from 'react-native';
import { useIsMutating, useQueryClient } from '@tanstack/react-query';
import { useShallow } from 'zustand/react/shallow';
import LinearGradient from 'react-native-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorMessage } from '@/api/errors';
import type { CreateDropBody } from '@/api/types';
import { DropPhotoSlot } from '@/components/drop/DropPhotoSlot';
import { PinGlyph } from '@/components/drop/glyphs';
import { DiscArt } from '@/components/drop/parts';
import { Chip, PrimaryButton, T, TopBar } from '@/components/ui';
import { useContentColumn } from '@/components/ui/ContentColumn';
import { dialog } from '@/components/ui/Dialog';
import { Wave } from '@/components/ui/Wave';
import { CREATE_DROP_KEY, useCreateDrop, useMyDrops } from '@/hooks/api';
import { regionOf } from '@/utils/address';
import { useFocusedInputScroll } from '@/hooks/useFocusedInputScroll';
import { useKeyboardVisible } from '@/hooks/useKeyboardVisible';
import { navigationRef } from '@/navigation/ref';
import type { RootScreen } from '@/navigation/types';
import { removeDraftPhoto, retryDraftPhoto } from '@/services/dropPhoto';
import { currentCoords, preciseDropHint, PRECISE_DROP_TITLE, tooImpreciseToDrop, useLocation } from '@/services/location';
import { usePreviewStore } from '@/services/preview';
import { draftArt, useDraft } from '@/store/draft';
import { useAuth } from '@/store/auth';
import { toast } from '@/store/toast';
import { colors, fonts } from '@/theme/tokens';
import { josa } from '@/utils/josa';
import { clampText, textLength } from '@/utils/text';
import { detailedOnly, track } from '@/services/analytics';

const MAX = 255; // 명세: content 최대 255자 (서버는 UTF-16 길이로 센다 — utils/text)
const SUGGEST = ['퇴근길에 딱', '여기 풍경이랑 잘 어울려요', '친구와 함께 듣고싶어요', '여기서 처음 들었어요'];

export default function NoteScreen({ navigation }: RootScreen<'Note'>) {
  const insets = useSafeAreaInsets();
  const { gutter } = useContentColumn(); // 넓은 화면에선 내용만 가운데 600까지 (Z-07)
  const draft = useDraft();
  const { address, label } = useLocation(useShallow(s => ({ address: s.address, label: s.label })));
  const [text, setText] = useState(draft.content);
  const [focus, setFocus] = useState(false);
  // 뒤로 갔다 와도 쓰던 메모가 남도록 초안에도 저장 (렌더 중이 아니라 반영 뒤에)
  useEffect(() => { useDraft.getState().set({ content: text }); }, [text]);
  const create = useCreateDrop();
  const qc = useQueryClient();
  // 드랍을 만드는 중 — 이 화면이 아니라 앱 전체 기준 (제출 중 뒤로 갔다 다시 들어온 새 화면에서도 두 번째 제출이 나가지 않게)
  const creating = useIsMutating({ mutationKey: CREATE_DROP_KEY }) > 0;
  const myDrops = useMyDrops().data;
  // 하단 고정 버튼 영역 높이 — 키보드가 뜨면 입력칸을 이 영역 위에 맞춘다
  const footerH = useRef(0);
  const scroll = useFocusedInputScroll(footerH);
  const keyboard = useKeyboardVisible();
  // iPhone SE·mini(높이 700pt 미만)는 묶음 사이 여백을 줄여 추천 문구 제목까지 첫 화면에 보이게
  const compact = useWindowDimensions().height < 700;
  const art = draftArt(draft);
  // 'GANADARA를 고르셨군요! / 음악을 바다에 빠뜨려보세요.' — 조사는 곡·플리 이름 받침에 맞춘다
  const head = useMemo(() => {
    if (draft.type === 'MUSIC') { const name = draft.song?.title ?? ''; return { name, tail: `${josa(name, '을', '를')} 고르셨군요!`, what: '음악을' }; }
    if (draft.type === 'VOTE') return { name: draft.topic, tail: ` · 후보 ${draft.options.length}곡`, what: '투표를' };
    const p = draft.playlist;
    const name = p?.name ?? '';
    return { name, tail: p?.kind === 'new' ? ` · ${p.songs.length}곡` : `${josa(name, '을', '를')} 고르셨군요!`, what: '플리를' };
  }, [draft]);

  // 곡 고르기에서 틀어 둔 미리듣기 — 여기서도 계속 재생
  const songId = draft.type === 'MUSIC' ? draft.song?.id : undefined;
  const songLoaded = usePreviewStore(st => !!songId && st.key === songId);
  const songPlaying = usePreviewStore(st => !!songId && st.key === songId && !st.paused);

  const submit = () => {
    // 렌더를 기다리지 않고 캐시의 진행 상태를 바로 본다 (빠른 연타·다시 들어온 화면 모두)
    if (qc.isMutating({ mutationKey: CREATE_DROP_KEY }) > 0) return;
    // 실제 위치를 못 받았거나(권한·위치 서비스 꺼짐) 낡은 좌표면 엉뚱한 곳에 드랍되지 않게 막는다 — 누르는 순간의 위치로
    const loc = useLocation.getState();
    const coords = currentCoords(loc);
    if (!coords) return toast('지금 위치를 확인할 수 없어요. 위치 권한과 GPS를 확인해주세요.', 'error');
    // 오차가 100m를 넘으면(대략적인 위치 등) 엉뚱한 자리에 남지 않게 막는다 — 오차를 모르면 그대로
    if (tooImpreciseToDrop(loc)) return dialog.alert(PRECISE_DROP_TITLE, preciseDropHint(), [{ text: '닫기', style: 'cancel' }, { text: '설정 열기', onPress: () => { Linking.openSettings(); } }]);
    const pos = coords;
    const base = { content: text.trim(), latitude: pos.latitude, longitude: pos.longitude, address: clampText(address || label || '현재 위치', 200) };
    let body: CreateDropBody;
    // 사진은 올리기가 끝난 것만 붙인다 — 올리는 중이면 기다리고, 못 올렸으면 빼고 남길지 묻는다
    const photo = draft.type === 'MUSIC' ? useDraft.getState().photo : null; // 렌더 뒤 바뀐 상태(빼고 다시 남기기)까지
    if (photo?.status === 'uploading') return toast('사진을 올리는 중이에요. 잠시만 기다려 주세요.');
    if (photo?.status === 'failed') {
      return dialog.alert('사진을 올리지 못했어요', '사진 없이 남기거나 다시 올릴 수 있어요.', [
        { text: '다시 올리기', onPress: retryDraftPhoto },
        { text: '사진 빼고 남기기', onPress: () => { removeDraftPhoto(); setTimeout(submit, 0); } },
        { text: '취소', style: 'cancel' },
      ]);
    }
    if (draft.type === 'MUSIC' && draft.song) body = { ...base, type: 'MUSIC', songId: draft.song.id, ...(photo?.photoId ? { photoId: photo.photoId } : {}) };
    else if (draft.type === 'VOTE') body = { ...base, type: 'VOTE', topic: draft.topic.trim(), options: draft.options.map(s => s.id) };
    else if (draft.playlist?.kind === 'existing') body = { ...base, type: 'PLAYLIST', playlistId: draft.playlist.playlistId };
    else if (draft.playlist?.kind === 'new') body = { ...base, type: 'PLAYLIST', playlistName: draft.playlist.name, songIds: draft.playlist.songs.map(s => s.id) };
    else return toast('드랍할 곡을 먼저 골라주세요.', 'error');
    // mutate(body, { onSuccess })의 호출별 콜백은 화면이 닫히면(제출 중 뒤로 가기) 불리지 않는다 → 드랍은 생겼는데 초안이 남아
    // 다시 제출하면 중복이 된다. 약속(mutateAsync)으로 받아 화면이 닫혀도 초안 초기화·성공 화면 이동을 한다
    // 이 초안을 냈다 — 끝나기 전에 새 초안을 시작했으면(뒤로 가서 다시 만들기) 그 초안은 지우지 않는다
    const draftId = useDraft.getState().id;
    create.mutateAsync(body).then(
      () => {
        // 첫 드랍 여부 — 내 드랍 목록을 받아 둔 경우에만 (모르면 null)
        const first = myDrops ? myDrops.length === 0 : null;
        track('drop_created', { type: body.type, note_length: body.content.length, has_photo: 'photoId' in body && !!body.photoId, song_id: 'songId' in body ? body.songId : undefined, option_count: 'options' in body ? body.options.length : undefined, playlist_new: 'playlistName' in body, first_drop: first, region: regionOf(body.address), ...detailedOnly({ address: body.address, lat: body.latitude, lng: body.longitude }) });
        if (first) track('first_drop_created', { type: body.type });
        // 공유 카드용 — 제목 줄은 곡명 · 아티스트 (투표는 주제 · 후보 수, 플리는 이름 · 곡 수)
        const sub = draft.type === 'MUSIC' ? draft.song?.artist ?? '' : draft.type === 'VOTE' ? `후보 ${draft.options.length}곡` : draft.playlist?.kind === 'new' ? `${draft.playlist.songs.length}곡` : '플레이리스트';
        const card = { art, title: head.name, sub, place: body.address, note: body.content, latitude: body.latitude, longitude: body.longitude };
        if (useDraft.getState().id !== draftId) {
          // 그사이 새 드랍을 만들고 있다 — 초안·화면은 그대로 두고 알리기만
          toast('드랍을 남겼어요', 'success');
          return;
        }
        draft.reset();
        const success = { index: 1, routes: [{ name: 'Tabs' as const }, { name: 'DropSuccess' as const, params: { art, content: body.content, kind: body.type, card } }] };
        // 화면이 이미 닫혔을 수 있어 루트 내비게이션으로 (로그아웃했으면 이동하지 않음)
        if (navigationRef.isReady()) { if (useAuth.getState().status === 'authed') navigationRef.reset(success); }
        else navigation.reset(success);
      },
      e => toast(errorMessage(e), 'error'),
    );
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.page, paddingTop: insets.top }}>
      {/* Figma 'wave' 인스턴스 — 화면 아래쪽에 깔림 */}
      <Wave scale={1.2} style={{ position: 'absolute', left: -79, right: -79, bottom: -34 }} />
      <TopBar title="한마디 남기기" onBack={navigation.goBack} />
      {/*
        주요 버튼은 스크롤 밖 하단에 고정한다 — iPhone SE(667pt)에선 내용 흐름 끝에 두면 첫 화면에서 보이지 않았다 (QA 2026-11-20 U-01).
        키보드가 뜨면 버튼이 키보드 바로 위로 올라오고 스크롤 영역이 그만큼 줄어든다(겹치지 않음) → 입력칸은 버튼 위에 맞춰 스크롤.
        Android는 adjustResize로 창 자체가 줄어든다
      */}
      <ScrollView ref={scroll.ref} keyboardDismissMode="interactive" contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 24 + gutter, paddingTop: compact ? 12 : 20, paddingBottom: 24, gap: compact ? 24 : 36 }} keyboardShouldPersistTaps="handled">
        <View style={{ gap: 20 }}>
          {/* 곡 고르기에서 틀어 둔 미리듣기가 있으면 아트를 눌러 일시정지/재개 */}
          {draft.type === 'MUSIC' ? (
            <DropPhotoSlot
              photo={draft.photo}
              size={100}
              disc={<DiscArt uri={art} size={100} mark={songLoaded} playing={songPlaying} onToggle={songLoaded ? () => usePreviewStore.getState().toggle() : undefined} />}
              style={{ alignSelf: 'flex-start' }}
            />
          ) : (
            <DiscArt uri={art} size={100} mark={songLoaded} playing={songPlaying} onToggle={songLoaded ? () => usePreviewStore.getState().toggle() : undefined} style={{ alignSelf: 'flex-start' }} />
          )}
          <View style={{ gap: 6 }}>
            <T numberOfLines={2} style={TXT14}>
              <T style={[TXT14, { color: colors.primary }]}>{head.name}</T>{head.tail}
            </T>
            <T style={{ fontFamily: fonts.medium, fontSize: 18, lineHeight: 25, letterSpacing: -0.36, color: '#090909' }}>{head.what} 바다에 빠뜨려보세요.</T>
          </View>
        </View>
        <View style={{ height: 206, borderRadius: 4, backgroundColor: '#FAFBFC', borderWidth: 1, borderColor: focus ? colors.primaryDeep : '#FAFBFC', paddingHorizontal: 12, paddingTop: 10, paddingBottom: 26 }}>
          <TextInput
            value={text}
            onChangeText={t => setText(clampText(t, MAX))}
            onFocus={() => { setFocus(true); scroll.onFocus(); }}
            onBlur={() => setFocus(false)}
            multiline
            placeholder={`최대 ${MAX}자 입력 · 비워둬도 괜찮아요`}
            placeholderTextColor="#B4B9BE"
            selectionColor={colors.primary}
            maxFontSizeMultiplier={1.2}
            style={{ flex: 1, color: colors.ink, fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, letterSpacing: -0.24, textAlignVertical: 'top', padding: 0 }}
          />
          <T style={{ position: 'absolute', right: 12, bottom: 8, fontFamily: fonts.regular, fontSize: 10, lineHeight: 14, color: '#B4B9BE' }}>{textLength(text)}/{MAX}</T>
        </View>
        <View style={{ gap: 20 }}>
          <T style={{ fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, letterSpacing: -0.26, color: '#090909' }}>이런 말은 어때요?</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 12 }}>
            {SUGGEST.map(s => <Chip key={s} label={s} onPress={() => setText(t => clampText(t ? `${t} ${s}` : s, MAX))} />)}
          </View>
        </View>
      </ScrollView>
      {/* 키보드가 떠 있으면 위치 문구는 접어 입력칸 자리를 남긴다 (버튼만) */}
      <View onLayout={e => { footerH.current = e.nativeEvent.layout.height; }} style={{ gap: keyboard ? 0 : 12, paddingHorizontal: 24 + gutter, paddingTop: 12, paddingBottom: keyboard ? 12 : insets.bottom + 26 }}>
        {/* 스크롤 끝이 버튼 영역에 잘려 보이지 않게 — 아래로 더 있다는 표시 겸 흐리게 이어 준다 (키보드가 뜨면 입력칸 글자 수를 가리지 않게 숨김) */}
        <LinearGradient pointerEvents="none" colors={['rgba(255,255,255,0)', colors.page]} style={{ position: 'absolute', left: 0, right: 0, top: -28, height: 28, opacity: keyboard ? 0 : 1 }} />
        {/*
          뷰를 빼거나(조건부 렌더) display:none으로 숨기지 않고 높이 0·투명으로 접는다 — 키보드가 뜰 때 뷰 트리가 바뀌면(삽입·제거)
          Reanimated 레이아웃 애니메이션 프록시가 'Indices are wrong in Remove mutation' 단언으로 앱을 멈췄다(디버그 빌드)
        */}
        <View collapsable={false} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, height: keyboard ? 0 : undefined, opacity: keyboard ? 0 : 1, overflow: 'hidden' }}>
          <PinGlyph height={13} />
          <T v="captionStrong" c="ink2" numberOfLines={1} style={{ fontFamily: fonts.regular }}>지금 서 있는 {address || label || '이곳'}에 남겨져요</T>
        </View>
        <PrimaryButton label="여기 빠뜨리기" onPress={submit} loading={creating} />
      </View>
    </KeyboardAvoidingView>
  );
}

const TXT14 = { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, letterSpacing: -0.28, color: '#090909' } as const;

/**
 * 음악 드랍에 붙일 사진 — 찍거나 골라서 바로 올리고(POST /droppings/photos) 초안에 photoId를 둔다.
 * 드랍을 만들 때 photoId를 넘기면 서버가 붙인다. 붙이지 않고 버린 사진은 서버가 하루 뒤 지운다.
 * 서버는 JPEG 5MB까지만 받는다 — 긴 변 2048로 줄이고 JPEG로 받는다(iOS HEIC도 호환 모드로 JPEG).
 */
import { Linking } from 'react-native';
import { launchCamera, launchImageLibrary, type CameraOptions, type ImagePickerResponse } from 'react-native-image-picker';
import { dropApi } from '@/api/endpoints';
import { dialog } from '@/components/ui/Dialog';
import { useDraft } from '@/store/draft';
import { toast } from '@/store/toast';
import { DROP_PHOTO_MAX_BYTES, isJpegPhoto } from '@/utils/dropPhoto';


const OPTIONS: CameraOptions = {
  mediaType: 'photo',
  maxWidth: 2048,
  maxHeight: 2048,
  quality: 0.8,
  includeExtra: false,
  saveToPhotos: false,
  assetRepresentationMode: 'compatible',
};

let seq = 0;

/** 고른 사진을 올린다. 다시 고르거나 뺀 뒤에 끝난 업로드는 버린다 */
export function uploadDraftPhoto(uri: string) {
  const token = ++seq;
  const draft = useDraft.getState();
  draft.set({ photo: { uri, status: 'uploading', token } });
  const same = () => useDraft.getState().photo?.token === token;
  dropApi.uploadPhoto(uri).then(
    res => { if (same()) useDraft.getState().set({ photo: { uri, status: 'done', photoId: res.photoId, token } }); },
    () => {
      if (!same()) return;
      useDraft.getState().set({ photo: { uri, status: 'failed', token } });
      toast('사진을 올리지 못했어요', 'error', { label: '다시 올리기', onPress: () => retryDraftPhoto() });
    },
  );
}

export function retryDraftPhoto() {
  const p = useDraft.getState().photo;
  if (p) uploadDraftPhoto(p.uri);
}

export function removeDraftPhoto() {
  seq += 1;
  useDraft.getState().set({ photo: null });
}

function handle(r: ImagePickerResponse, source: 'camera' | 'library') {
  if (r.didCancel) return;
  if (r.errorCode === 'camera_unavailable') return toast('이 기기에선 카메라를 쓸 수 없어요.', 'error');
  if (r.errorCode === 'permission') {
    const what = source === 'camera' ? '카메라' : '사진';
    return dialog.alert(`${what} 접근을 허용해 주세요`, `설정에서 파도의 ${what} 접근을 켜면 붙일 수 있어요.`, [
      { text: '닫기', style: 'cancel' },
      { text: '설정 열기', onPress: () => { Linking.openSettings(); } },
    ]);
  }
  if (r.errorCode) return toast('사진을 불러오지 못했어요.', 'error');
  const a = r.assets?.[0];
  if (!a?.uri) return;
  if (!isJpegPhoto(a.type, a.fileName)) return toast('이 사진은 붙일 수 없어요. 카메라로 찍은 사진을 골라 주세요.', 'error');
  if (a.fileSize && a.fileSize > DROP_PHOTO_MAX_BYTES) return toast('사진이 너무 커요. 다른 사진을 골라 주세요.', 'error');
  uploadDraftPhoto(a.uri);
}

export async function pickDraftPhoto(source: 'camera' | 'library') {
  const r = source === 'camera'
    ? await launchCamera({ ...OPTIONS, cameraType: 'back' })
    : await launchImageLibrary({ ...OPTIONS, selectionLimit: 1 });
  handle(r, source);
}

/** '사진' 자리를 누르면 — 찍기·고르기 (이미 붙였으면 빼기도) */
export function openDraftPhotoMenu() {
  const has = !!useDraft.getState().photo;
  dialog.menu('이 자리의 사진을 붙여요', [
    { text: '사진 찍기', icon: 'camera', onPress: () => { pickDraftPhoto('camera').catch(() => toast('사진을 불러오지 못했어요.', 'error')); } },
    { text: '앨범에서 고르기', icon: 'image', onPress: () => { pickDraftPhoto('library').catch(() => toast('사진을 불러오지 못했어요.', 'error')); } },
    ...(has ? [{ text: '사진 빼기', style: 'destructive' as const, icon: 'trash' as const, onPress: removeDraftPhoto }] : []),
  ]);
}

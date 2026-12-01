/** 드랍 사진 — 서버(POST /droppings/photos)가 받는 형식·크기 */
export const DROP_PHOTO_MAX_BYTES = 5 * 1024 * 1024;

/** 서버가 받는 JPEG인지 — 타입이 없으면 파일 이름으로 본다 */
export function isJpegPhoto(type?: string | null, fileName?: string | null): boolean {
  if (type) return /^image\/jpe?g$/i.test(type);
  return !!fileName && /\.jpe?g$/i.test(fileName);
}

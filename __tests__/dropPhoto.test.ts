import { isJpegPhoto } from '../src/utils/dropPhoto';

describe('드랍 사진 형식', () => {
  test('JPEG 타입은 받는다', () => {
    expect(isJpegPhoto('image/jpeg')).toBe(true);
    expect(isJpegPhoto('image/jpg')).toBe(true);
    expect(isJpegPhoto('IMAGE/JPEG')).toBe(true);
  });
  test('PNG·HEIC·GIF는 받지 않는다 (서버가 JPEG만 받음)', () => {
    expect(isJpegPhoto('image/png', 'a.jpg')).toBe(false);
    expect(isJpegPhoto('image/heic')).toBe(false);
    expect(isJpegPhoto('image/gif')).toBe(false);
  });
  test('타입이 없으면 파일 이름으로 본다', () => {
    expect(isJpegPhoto(undefined, 'IMG_0001.JPG')).toBe(true);
    expect(isJpegPhoto(null, 'photo.jpeg')).toBe(true);
    expect(isJpegPhoto(null, 'shot.png')).toBe(false);
    expect(isJpegPhoto(null, null)).toBe(false);
  });
});

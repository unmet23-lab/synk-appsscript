// 파일의 주소. 고치는 서버에서는 적힌 그대로이고, 공개할 묶음에서는 내용 지문이 붙은 주소로 바뀐다(build.mjs가 __FILES__에 심는다).
const made = typeof __FILES__ === 'undefined' ? null : __FILES__; // eslint-disable-line no-undef

/** 적힌 주소('/art/jelly.webp')를 이 쪽에서 부를 주소로 바꾼다. 싣지 않은 파일이면 그 자리에서 알린다 */
export function fileAt(path) {
  if (!made) return path;
  if (!made[path]) throw new Error(`싣지 않은 파일이다: ${path}`);
  return made[path];
}

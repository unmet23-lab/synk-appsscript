// 화면의 작은 그림(닫기, 소리, 차림)과 잉크로 찍는 표시. 굵기와 끝을 한 벌로 맞춘다.
const SHAPES = {
  close: '<path d="M5 5l14 14M19 5L5 19"/>',
  sound: '<path d="M4.5 9.5h3.2L12 5.8v12.4l-4.3-3.7H4.5z"/><path d="M15.4 9.2a4 4 0 0 1 0 5.6M18 6.8a7.4 7.4 0 0 1 0 10.4"/>',
  mute: '<path d="M4.5 9.5h3.2L12 5.8v12.4l-4.3-3.7H4.5z"/><path d="M16 9.7l4.6 4.6M20.6 9.7L16 14.3"/>',
  phone: '<rect x="7" y="3" width="10" height="18" rx="2.2"/><path d="M10.8 18.2h2.4"/>',
  menu: '<path d="M4 8h16M4 16h16"/>',
  wall: '<path d="M5 5.5h8.5v13H5z"/><path d="M16.8 8v8M20 9.8v4.4"/>',
  replay: '<path d="M5.2 12a6.8 6.8 0 1 0 2.2-5"/><path d="M7.6 3.6v3.6h3.6"/>',
};
export function mark(name) { const el = document.createElement('span'); el.className = 'mk'; el.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${SHAPES[name]}</svg>`; return el; }

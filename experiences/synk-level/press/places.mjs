// 이 앱에서 이어 가는 synk.im의 다른 쪽. 거기서는 이미 정해진 것을 다시 묻지 않게 함께 보낸다.
export const placesOf = (lang) => ({
  hangul: `/reserve/?from=level-hangul&app=mongle&lang=${lang}`,          // 1급과 2급을 배우는 앱이 열릴 때 메일 받기
  news: `/reserve/?from=level-plan&app=world&lang=${lang}`,               // SYNK LEVEL 정식 출시 때 메일 받기
  mock: `/korean/topik-mock/#${lang}`,
  name: '/korean/name/',                                                  // 이름을 한글로 만드는 쪽은 몽골어로만 되어 있다
  expiry: `/study-abroad/topik-expiry/#${lang}`,
  privacy: '/privacy/',
});
/** 기록은 이 기기에 다 남아 있으니 같은 창에서 옮겨 간다. 앱 안의 브라우저는 새 창을 열지 못하는 일이 있다 */
export const visit = (href) => { location.assign(href); };

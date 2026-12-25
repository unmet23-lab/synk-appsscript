'use strict';
// Old posts still link here from their first comment (2026-12-25). A visit that clearly came from one of those apps goes
// on to the new start page, which also opens in Mongolian. When we cannot tell where a visit came from, only the link at
// the top appears. Our own pages, the account frame and the PC app keep this page exactly as it was.
// This is its own small file, loaded first: app.js waits for the 498 KB learning bundle, and on a slow phone the old page
// stayed up for 4 to 14 seconds before the move. It is not inline because the PC app blocks inline scripts.
(() => {
  if (location.hostname !== 'synk.im' || window.top !== window || window.synkProduct || window.synkDesktop || navigator.userAgent.includes('Electron/')) return;
  const from = (/^[a-z-]+:\/\/([^/:?#]+)/i.exec(document.referrer) || [])[1] || '', tags = new URLSearchParams(location.search);
  if (/(^|\.)synk\.im$/.test(from)) return;
  const fromPost = tags.has('fbclid') || /^lab-(facebook|instagram|tiktok|youtube)$/.test(tags.get('from'))
    || /(^|\.)(facebook|instagram|tiktok|youtube)\.com$/.test(from)
    // Android gives the app's package name instead of a site.
    || /^com\.(facebook|instagram|zhiliaoapp|ss\.android|google\.android\.youtube)(\.|$)/.test(from);
  if (fromPost) {
    // This page is not counted, and the new page leaves visitors sent by another synk.im page out of its number of people.
    // So neither this move nor the link at the top passes a referrer.
    document.head.append(Object.assign(document.createElement('meta'), { name: 'referrer', content: 'no-referrer' }));
    location.replace('https://synk.im/level/?from=learning-hub');
  } else if (document.referrer || history.length === 1) {
    // Our account page hides where a visit came from and opens this page in the same tab. So a visit with no referrer
    // that already has a page behind it also keeps this page as it was.
    const line = document.getElementById('new-start');
    if (line) line.hidden = false;
  }
})();

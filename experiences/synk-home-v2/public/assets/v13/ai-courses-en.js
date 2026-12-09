// synk.im /en/ai/ lecture formats and curriculum. Mirrors /assets/v13/ai-courses.js with English copy.
(() => {
const C = [
{"id":"talk","no":"01","cat":"AI Lecture","aud":["company","public"],"title":"Practical AI at Work for Non-Developers","worry":"When you have tried AI, but your actual work time has not dropped","who":"All staff at companies and institutions","time":"2 hours","cap":"Up to 30 people","out":["One finished task of your own: email, meeting minutes, or document summary","Prompt templates ready for immediate use at work"],"steps":[[15,"Live demo of handling real office tasks with AI"],[20,"Testing the same task across AI tools to compare their strengths"],[45,"Reviewing security rules, then running and refining one task of your own"],[20,"Fact-checking practice to catch wrong numbers and false information"],[20,"Organizing tasks to apply immediately at work, followed by Q&A"]],"prep":"One free AI account and a laptop or smartphone. Groups of 31 or more focus primarily on instructor demonstrations."},
{"id":"report","no":"02","cat":"Document Lab","aud":["company","public"],"title":"AI Documents and Reports","worry":"When drafting reports and official correspondence takes too long every time","who":"Office staff and public officials who write reports, official correspondence, and work emails every week","time":"2-4 hours","cap":"Up to 20 people","out":["A 1-page report draft formatted to your organization's template","Ready-to-use prompt templates for each document type","A document review checklist to catch numerical and factual errors"],"steps":[[15,"Comparing report phrasing and structure before and after editing"],[25,"Building a report outline and structure from notes and meeting minutes"],[35,"Completing a draft matched to your organization's template and tone"],[25,"Cross-checking numbers, dates, and proper nouns against source materials"],[20,"Converting the finished report into a short summary and an email to share it"]],"prep":"One free AI account and a blank report template. Practice runs safely on instructor-prepared sample materials instead of internal data."},
{"id":"automation","no":"03","cat":"Automation Workshop","aud":["company","shop"],"title":"Intro to AI Work Automation","worry":"When you want to cut routine tasks that repeat the same way every week","who":"Staff and team leads with heavy repetitive work, solo founders, and small business owners","time":"4 hours","cap":"Up to 12 people","out":["A dedicated prompt for a task you repeat every week","A work automation blueprint designed to run on a schedule","Error stop criteria and a review manual for the task owner"],"steps":[[35,"Reviewing real automation cases and choosing one recurring task of your own"],[45,"Running the task manually with AI first, then locking in the output format"],[45,"Defining automation rules, stop conditions, and prohibited actions"],[35,"Connecting a recurring run schedule or repeat reminders"],[45,"Testing stop behavior with faulty data and writing the operating manual"],[15,"Sharing finished automation flows and planning how to apply them at work"]],"prep":"One free AI account and a list of tasks you repeat every week. Recommended for participants with basic AI experience."},
{"id":"maker","no":"04","cat":"Vibe Coding","aud":["company","shop"],"title":"Build Your Own Tools Without Coding","worry":"When you need a custom work tool right away, without a developer","who":"Office staff, planners, solo founders, and small business owners with no coding experience","time":"4 hours","cap":"Up to 12 people","out":["One practical web tool ready to open via a shareable link or HTML file","A prompt guide for fixing errors and adding features","A design prompt for building new tools on your own"],"steps":[[20,"Comparing outputs from brief requests versus detailed feature descriptions"],[35,"Defining your tool's core features and a checklist to verify it works"],[25,"Building a first working version in the browser with nothing to install"],[60,"Three rounds of fixing runtime errors and making the tool easier to use"],[10,"Creating a shareable link and saving the HTML file"],[50,"Testing each other's tools and fixing sticking points on the spot"],[20,"Organizing your design prompt and ways to apply it to other tasks"]],"prep":"A laptop and one free AI account. You build a single-screen tool for immediate use, without login or payment integration."},
{"id":"video","no":"05","cat":"Video Workshop","aud":["shop"],"title":"AI Brand Video Ad Production","worry":"When AI videos look too awkward to use in real promotions","who":"Ages 18+: small business owners, solo marketers, aspiring founders, and beginners","time":"4 hours","cap":"6-8 participants","out":["One 15-second vertical brand video ad (4 shots)","Pre-publish video quality checklist"],"steps":[[null,"Plan 4 shots for a 15-second vertical ad highlighting your brand's appeal"],[null,"Create 4 shots matched in color and mood using web image tools"],[null,"Add natural motion to each scene using web video tools"],[null,"Join the shots and place captions to complete your 15-second vertical ad"],[null,"Review together, then remake the single most awkward shot to fix it"]],"prep":"Prepare free web image and video tool accounts plus materials for the product you want to promote. We follow copyright rules and disclosure standards for virtual AI presenters."},
{"id":"promo","no":"06","cat":"Small Business Hands-On","aud":["shop","public"],"title":"Small Business AI Marketing Content","worry":"When writing store promos and replying to customer reviews alone gets overwhelming","who":"Small business owners, solo operators, local governments, and small business support agencies","time":"2 hours","cap":"Up to 20 participants","out":["Store and brand profile copy for search portals","3 ready-to-post social media promo posts","1 promotional image built from your product photo","Situation-based review reply templates and prompt set"],"steps":[[20,"Summarize your store's core strength in one sentence and review existing copy"],[10,"Review AI disclosure standards and customer privacy protection rules"],[25,"Draft your search portal store profile and polish it into a natural tone"],[15,"Write 3 social media promo posts based on your completed profile"],[20,"Edit product photos and check that results do not exaggerate the actual item"],[12,"Create tailored reply templates for positive and critical reviews"],[8,"Save your custom prompts and set next week's promo posting schedule"]],"prep":"Bring a smartphone, 5 product photos, and your signature menu and price list. Also offered as a training program for local governments and small business support agencies."},
{"id":"literacy","no":"07","cat":"Schools & Institutions","aud":["school","public"],"title":"AI Literacy and Career Paths","worry":"When you need student career guidance or safe AI use standards for your institution","who":"Middle and high school students, parents, school faculty and staff, and all staff at public institutions","time":"2 sessions / 2 hours","cap":"One class or full auditorium","out":["School track: Individual career planning worksheet for the AI era","Institution track: Workplace AI security rules and fact-checking standards"],"steps":[[null,"Analyze real cases where AI gives plausible but incorrect answers"],[null,"Apply 3-step fact-checking: identify sources, check originals, and cross-verify"],[null,"Clarify rules for personal data protection, copyright, and AI output disclosure"],[null,"Complete the student career planning worksheet or institutional security standards"]],"prep":"Runs via instructor demonstrations and worksheets, with no individual accounts required. Auditorium lectures for the entire student body or all staff are also available."},
{"id":"pilot","no":"Pilot","cat":"School Pilot Class","aud":["school"],"title":"Middle & High School AI Creative Workshop","worry":"When you need a hands-on class where students plan and finish their own creative work","who":"Middle and high school students (school-level pilot program)","time":"4 class periods","cap":"Classroom group","out":["3 progressive creative pieces built by making questions more specific"],"steps":[[null,"Choose a topic and create a first piece with an initial question"],[null,"Address weak points in the first result to create a second piece"],[null,"Refine mood and composition for the final piece, then compare and present"]],"prep":"Run as a small-scale pilot class using school-managed accounts or free accounts that meet age requirements."}
];
const F = [
  'Single Special Lecture',
  'Hands-On Intensive Workshop',
  'One-Day Master Course',
  'Custom Institutional & 4-Week Course'
];
const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
const MAIL = 'hello@synk.im';
function mailHref(sel) {
  const base = 'Audience:\r\nPreferred duration:\r\nEstimated group size:\r\nPreferred date:\r\n';
  const subject = sel ? 'AI Lecture Inquiry: ' + sel.label : 'AI Lecture Inquiry';
  const prefix = sel ? (sel.kind === 'format' ? 'Selected format: ' : 'Selected course: ') : '';
  const body = sel ? prefix + sel.label + '\r\n\r\n' + base : base;
  return 'mailto:' + MAIL + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
}
const askHref = (kind, label) => '?askKind=' + encodeURIComponent(kind) + '&askLabel=' + encodeURIComponent(label) + '#ask';
function stageHTML(c) {
  const hasMin = c.steps.some((s) => s[0] != null);
  return '<p class="cur-meta"><span class="cur-no">' + esc(c.no) + '</span><span>' + esc(c.cat) + '</span></p>'
    + '<h3 id="curStageTitle">' + esc(c.title) + '</h3>'
    + '<p class="cur-worry">' + esc(c.worry) + '</p>'
    + '<dl class="cur-spec">'
    + '<div><dt>Audience</dt><dd>' + esc(c.who) + '</dd></div>'
    + '<div><dt>Duration</dt><dd>' + esc(c.time) + '</dd></div>'
    + '<div><dt>Recommended size</dt><dd>' + esc(c.cap) + '</dd></div>'
    + '</dl>'
    + '<div class="cur-out"><h4>Hands-on deliverables</h4><ul>' + c.out.map((o) => '<li>' + esc(o) + '</li>').join('') + '</ul></div>'
    + '<details class="cur-more"><summary>Detailed agenda and preparation</summary>'
    + '<ol class="cur-steps' + (hasMin ? '' : ' no-min') + '">'
    + c.steps.map((s) => '<li><span>' + esc(s[1]) + '</span>' + (s[0] != null ? '<span class="cur-min">' + s[0] + ' min</span>' : '') + '</li>').join('')
    + '</ol>'
    + '<p class="cur-prep"><b>Preparation</b><span>' + esc(c.prep) + '</span></p>'
    + '</details>'
    + '<a class="cur-go" href="' + esc(askHref('course', c.title)) + '" data-ask-kind="course" data-ask-label="' + esc(c.title) + '">Inquire about this course <span aria-hidden="true">→</span></a>';
}
if (typeof document === 'undefined') { if (typeof module !== 'undefined') module.exports = { C, F, stageHTML, mailHref, askHref }; return; }

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

const ctx = $('#mailCtx'), ctxTxt = $('#mailCtxText'), mbtn = $('#mailBtn'), askEl = $('#ask');
const validAsk = (k, l) => (k === 'format' && F.includes(l)) || (k === 'course' && C.some((c) => c.title === l));
const setCtx = (sel) => {
  if (mbtn) mbtn.href = mailHref(sel);
  if (!ctx || !ctxTxt) return;
  if (sel) {
    ctxTxt.textContent = (sel.kind === 'format' ? 'Selected format: ' : 'Selected course: ') + sel.label;
    ctx.hidden = false;
  } else {
    ctxTxt.textContent = '';
    ctx.hidden = true;
  }
};
const syncFromUrl = () => {
  const p = new URLSearchParams(location.search);
  setCtx(validAsk(p.get('askKind'), p.get('askLabel')) ? { kind: p.get('askKind'), label: p.get('askLabel') } : null);
};
syncFromUrl();
addEventListener('popstate', syncFromUrl);
document.addEventListener('click', (e) => {
  const a = e.target.closest && e.target.closest('[data-ask-label]');
  if (!a || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  if (!validAsk(a.dataset.askKind, a.dataset.askLabel)) return;
  e.preventDefault();
  setCtx({ kind: a.dataset.askKind, label: a.dataset.askLabel });
  const next = a.getAttribute('href');
  if (next && location.search + location.hash !== next) { try { history.pushState(null, '', next); } catch { /* ignore */ } }
  if (askEl) { askEl.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' }); askEl.focus({ preventScroll: true }); }
});
const clr = $('#mailCtxClear');
if (clr) clr.addEventListener('click', () => {
  setCtx(null);
  if (location.search) { try { history.pushState(null, '', location.pathname + '#ask'); } catch { /* ignore */ } }
  if (mbtn) mbtn.focus({ preventScroll: true }); else if (askEl) askEl.focus({ preventScroll: true });
});

const copy = $('#copyBtn');
if (copy) {
  const idle = copy.textContent;
  let t = 0;
  copy.addEventListener('click', async () => {
    let ok = false;
    try { await Promise.race([navigator.clipboard.writeText(MAIL), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 1200))]); ok = true; } catch {
      const ta = document.createElement('textarea');
      ta.value = MAIL; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.append(ta); ta.select();
      try { ok = document.execCommand('copy'); } catch { /* fallback */ }
      ta.remove();
    }
    copy.textContent = ok ? 'Copied' : 'Copy manually: ' + MAIL;
    clearTimeout(t);
    t = setTimeout(() => { copy.textContent = idle; }, ok ? 2200 : 3200);
  });
}

const sec = $('#curriculum');
if (!sec) return;
const tabs = $$('[role=tab]', sec), rows = $$('.cur-row', sec), stage = $('#curStage', sec), panel = $('#curPanel', sec);
if (!tabs.length || !rows.length || !stage) return;
let sel = (rows.find((r) => r.getAttribute('aria-current') === 'true') || rows[0]).dataset.id;
const show = (id) => {
  const c = C.find((x) => x.id === id);
  if (!c) return;
  sel = id;
  rows.forEach((r) => {
    if (r.dataset.id === id) r.setAttribute('aria-current', 'true');
    else r.removeAttribute('aria-current');
  });
  stage.innerHTML = stageHTML(c);
};
const pick = (b, focus) => {
  const aud = b.dataset.aud;
  tabs.forEach((t) => { const on = t === b; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; });
  if (panel) panel.setAttribute('aria-labelledby', b.id);
  rows.forEach((r) => { const c = C.find((x) => x.id === r.dataset.id); r.parentNode.hidden = !!aud && !c.aud.includes(aud); });
  const vis = rows.filter((r) => !r.parentNode.hidden);
  if (vis.length && !vis.some((r) => r.dataset.id === sel)) show(vis[0].dataset.id);
  if (focus) b.focus();
};
tabs.forEach((b, i) => {
  b.addEventListener('click', () => pick(b));
  b.addEventListener('keydown', (e) => {
    const k = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); pick(tabs[e.key === 'Home' ? 0 : tabs.length - 1], true); return; }
    if (k) { e.preventDefault(); pick(tabs[(i + k + tabs.length) % tabs.length], true); }
  });
});
rows.forEach((r) => r.addEventListener('click', () => {
  show(r.dataset.id);
  if (innerWidth <= 860) stage.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' });
}));
})();

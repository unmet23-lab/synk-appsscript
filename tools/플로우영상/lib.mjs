// Flow 영상 칸 굽기 공용 실행기(2026-11-25 Claude) — 광명역 공모 편 flow/lib.mjs(11-23)를 편 폴더 설정으로 돌게 옮겼다. 부르는 쪽은 tools/플로우영상.js다.
// LAB 편 전체를 샷마다 Omni 1.2 Flash로 굽는다(결정 11-25 「LAB 영상 칸 엔진 · Omni 1.2 Flash · Veo 안 씀」 · 「LAB 편 전체를 영상으로」).
// 생성 직후 받기(downloadRow)는 검수용 720p만 받고, 고른 판의 4K 업스케일(50크레딧 · 2160×3840)은 tools/플로우영상/up4k.mjs가 따로 맡는다(12-09).
// 지키는 것: 「AI 크레딧 추가」 · 업그레이드 · 구독 · 요금제 · 로그아웃 · 계정 전환 · 워터마크 · 보기 설정(톱니) · 공유 단추는 누르지 않는다.
//  누르는 것은 aria-label · 역할 · 표식(data-synk-*)으로 하나까지 좁힌 단추만. 계정 창 안은 「계정 패널 닫기」 말고 누르지 않는다.
// 편 폴더는 라운드 파일이 globalThis.V4.편(절대 경로)으로 준다. 편 아래 「영상칸/」이 이 실행기의 자리다:
//   영상칸/계획.json  칸(샷)마다 { model, n, cost, dur, proj, start, end?, key } + 「_누적상한」(이 편에서 다시 굽기까지 낼 크레딧 상한 — 적은 편만, 없으면 계정 바닥만 본다)
//   영상칸/지시문.json { 공통, 클립: [{ id, prompt }] }   영상칸/시작/<start>.jpg   영상칸/받음/<id>_a.mp4(git 밖)   영상칸/flow/(기록 · 캡처, git 밖)
import { classifyFlowConsentDialog, pickConsentAgreeButton, decideFlowConsentAction, AGREE_RE, NEGATIVE_RE } from "./consent.mjs";
export { classifyFlowConsentDialog, pickConsentAgreeButton, decideFlowConsentAction };
const fs = await import("node:fs");
const os = await import("node:os");
const path = await import("node:path");
const { createHash } = await import("node:crypto");

const 편 = String((globalThis.V4 && globalThis.V4.편) || "").split("\\").join("/").replace(/\/+$/, "");
if (!편) throw new Error("V4.편(편 폴더 절대 경로)이 없다 — tools/플로우영상.js로 부른다");
export const 편폴더 = 편;
export const V = 편 + "/영상칸/";
export const FLOW = V + "flow/";
export const OUT = V + "받음/";
export const START = V + "시작/";
try { fs.mkdirSync(FLOW + "zip", { recursive: true }); fs.mkdirSync(OUT, { recursive: true }); } catch {}
export const STEPS = FLOW + "steps.jsonl";
export const RESF = FLOW + "results.json";
export const SPACE = "flowvid-" + createHash("sha1").update(편).digest("hex").slice(0, 10);
export const PROFILE = (process.env.SYNK_FLOW_PROFILE || "").trim() || "Profile 7";   // 구글 계정이 로그인된 ego 유호 프로필(Profile 7) 고정 — 기본 프로필이 Profile 5 등으로 바뀌어도 flow.google.com/about 로그아웃 화면으로 떨어지지 않게(2026-12-10)
// 공간이 없으면 PROFILE에 새로 만들고, 있으면 그대로 잡는다(profileId는 새로 만들 때만 받는다 — 있는 공간에 주면 오류)
export async function openSpace() {
  try { return PROFILE ? await taskSpace(SPACE, { profileId: PROFILE }) : await taskSpace(SPACE); }
  catch (e) { if (/already exists/.test(String(e))) return await taskSpace(SPACE); throw e; }
}
export const JSONP = V + "지시문.json";
export const JSON_COPY = FLOW + "지시문_사본.json";
// 12-05에 Omni 1.1 Flash · Veo 3.1 Fast · Veo 3.1 Quality가 지원 중단되고 Omni 1.2 Flash와 Veo 3.1 Lite만 남는다(매일 편은 OMNI 전용).
export const VEO = "Veo 3.1 - Lite";
export const OMNI = "Omni 1.2 Flash";
// Flow 계정 여섯(11-26 77yuhbs·unmet23 + 12-04 yuhobuilds + 12-06 unmet25 + 12-09 77unmet + 12-10 unmet29 Ultra 추가). 부르는 쪽이 V4.account로 고른다(없으면 77yuhbs).
// 주소는 /u/<번호> 대신 메일로 연다 — 번호는 로그인 차례로 바뀐다.
// 공개 저장소에 새로 적지 않는 계정(yuhobuilds · unmet25 · 77unmet · unmet29 등)의 메일은 읽기 전용 로컬 파일(flow_메일.json)에서만 읽는다(flow_계정.json과 분리 — GPT GA4).
export const ACCOUNTS = Object.freeze({ "77yuhbs": "77yuhbs@gmail.com", unmet23: "unmet23@gmail.com" });
export const ACCOUNT_NAMES = Object.freeze(["77yuhbs", "unmet23", "yuhobuilds", "unmet25", "77unmet", "unmet29"]);
const MAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const readJsonStrict = (filePath, label) => {
  let text;
  try { text = fs.readFileSync(filePath, "utf8"); }
  catch (e) { if (e && e.code === "ENOENT") return null; throw new Error(label + " 읽기 실패: " + String(e.message || e)); }
  let parsed;
  try { parsed = JSON.parse(text.replace(/^\uFEFF/, "")); }
  catch { throw new Error(label + " JSON 파싱 실패(문법 확인)"); }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error(label + " 형식이 객체가 아님");
  return parsed;
};
const normMail = (v) => {
  if (typeof v !== "string") return null;
  const s = v.trim().toLowerCase();
  return MAIL_RE.test(s) ? s : null;
};
export function resolveAccountEmail(
  account,
  accountsFile = process.env.SYNK_FLOW_ACCOUNTS || path.join(os.homedir(), "Documents", "synk-vendor", "_공용차례", "flow_계정.json"),
) {
  if (!ACCOUNT_NAMES.includes(account)) throw new Error("모르는 Flow 계정: " + account);
  if (Object.hasOwn(ACCOUNTS, account)) return ACCOUNTS[account];
  const mailFile = path.join(path.dirname(accountsFile), "flow_메일.json");
  const mailMap = readJsonStrict(mailFile, "flow_메일.json");
  if (mailMap === null || !Object.hasOwn(mailMap, account)) {
    throw new Error(
      "Flow 계정 메일이 없다(" + account + "): " + (mailMap === null ? "로컬 flow_메일.json 없음" : "로컬 flow_메일.json에 메일을 적는다"),
    );
  }
  const email = normMail(mailMap[account]);
  if (!email) throw new Error("Flow 계정 메일이 잘못됨(" + account + "): 로컬 flow_메일.json 확인");
  // 다른 계정과 같은 메일이면 경고·바닥 우회를 막기 위해 거절한다(GPT GA1)
  if (Object.values(ACCOUNTS).includes(email)) throw new Error("Flow 계정 메일이 기본 계정과 겹침(" + account + ")");
  for (const other of ACCOUNT_NAMES) {
    if (other === account || Object.hasOwn(ACCOUNTS, other)) continue;
    if (Object.hasOwn(mailMap, other) && normMail(mailMap[other]) === email) {
      throw new Error("Flow 계정 메일이 다른 계정과 겹침(" + account + " ↔ " + other + ")");
    }
  }
  return email;
}
export const ACCOUNT = (globalThis.V4 && globalThis.V4.account) || "77yuhbs";
export const EMAIL = resolveAccountEmail(ACCOUNT);
export const FLOW_HOME = "https://labs.google/fx/ko/tools/flow?authuser=" + encodeURIComponent(EMAIL);
// 프로젝트와 올린 그림은 계정마다 따로다. 77yuhbs는 옛 기록과 같은 열쇠(「omni」), 다른 계정은 「omni@<계정>」(예: 「omni@unmet23」 · 「omni@yuhobuilds」 · 「omni@unmet25」 · 「omni@77unmet」 · 「omni@unmet29」).
export const projKey = (p) => (ACCOUNT === "77yuhbs" ? p : `${p}@${ACCOUNT}`);
// 12-15 Flow 새 화면: 「새 프로젝트」와 「생성 시작」 뒤 주소가 …/project/<uuid>/chat/new · /chat/<id> 대화 화면으로 넘어가는데,
//   그 화면에는 줄(div.batch-container) · 다운로드 단추가 없다. 프로젝트 뿌리(「전체 미디어」)로 열어야 rowState · downloadRow가 돈다.
//   경로 끝의 /chat 꼬리만 떼고 쿼리 · 해시는 그대로 둔다(다른 주소는 그대로 — 쿼리 안의 /chat도 건드리지 않는다).
export const projectRootUrl = (u) => {
  const s = String(u || "");
  const TAIL = /\/chat(?:\/.*)?$/;
  try {
    const url = new URL(s);
    if (!TAIL.test(url.pathname)) return s;
    url.pathname = url.pathname.replace(TAIL, "");
    return url.href;
  } catch {
    const cut = s.search(/[?#]/);   // 상대 주소 · 못 읽는 주소 — 쿼리 · 해시 앞까지만 본다
    return cut < 0 ? s.replace(TAIL, "") : s.slice(0, cut).replace(TAIL, "") + s.slice(cut);
  }
};
// 두 주소가 같은 프로젝트인가 — ?authuser=0 같은 쿼리, 끝 슬래시, 계정 접두어 /u/<번호> 차이는 보지 않는다(r4 GA10)
export const sameProjectRoot = (a, b) => {
  if (!a || !b) return false;
  const norm = (x) => projectRootUrl(x).split(/[?#]/)[0].replace(/\/+$/, "").replace(/\/u\/\d+(?=\/project\/)/, "");
  const left = norm(a), right = norm(b);
  if (left === right) return true;
  // Flow의 기존 주소와 새 주소에서 언어와 계정 경로가 달라도 같은 프로젝트인지 본다.
  // 실제로 여는 주소와 별도의 계정 검사는 그대로 둔다.
  const project = (url) => /^https:\/\/(?:flow\.google\.com|labs\.google)(?:\/u\/\d+)?(?:\/fx(?:\/[\w-]+)?\/tools\/flow)?\/project\/([a-z0-9_-]+)$/i.exec(url)?.[1];
  const id = project(left);
  return !!id && id === project(right);
};

// 모델 · 판 · 「생성 시」 크레딧 · 줄 찾기 KEY · 프로젝트 · 시작 그림
export const PLAN = {};
// 칸의 화면 비율 — 매일 편 기본은 세로 9:16, 롱폼(가면 토론 장면판 12-15)은 칸에 "ratio": "16:9"를 적는다
export const RATIO = (plan) => (plan && plan.ratio === "16:9" ? "16:9" : "9:16");
let 예산 = Infinity;
try {
  const J = JSON.parse(fs.readFileSync(V + "계획.json", "utf8"));
  for (const [k, v] of Object.entries(J)) { if (k === "_누적상한") 예산 = Number(v); else if (!k.startsWith("_")) PLAN[k] = v; }
} catch {}
// 누적 상한은 이 편에서 이 실행기가 접수한 줄의 값만 센다(계정은 다른 세션과 같이 쓴다). 기본은 없음 — 11-25 유호님 「크레딧 모자라는거 아니면 끝까지 진행해」라서 계정 바닥(FLOOR)에서만 멈춘다
export const BUDGET = 예산;
// 계정 크레딧 바닥 — 접수 뒤 남을 크레딧이 이 밑이면 그 계정으로는 내지 않는다. 부르는 쪽(tools/플로우영상.js)이 다른 계정으로 넘긴다.
// 11-26 유호님 「옴니 크레딧은 공모전용으로는 쓰지말고 우리 매일 만드는 컨텐츠 (lab , shift , yuhobuils) 에 전부 쓰자」 — 공모전 · PULSE 몫을 남기지 않는다.
export const FLOOR = 300;

const kst = () => new Date().toLocaleString("sv-SE", { timeZone: "Asia/Seoul" });
export const kstNow = kst;
export function step(round, name, data = {}) {
  const line = JSON.stringify({ local: kst(), round, step: name, ...data });
  try { fs.appendFileSync(STEPS, line + "\n"); } catch {}
  console.log(line);
}
export const num = (s) => (s == null ? NaN : Number(String(s).replace(/[^\d]/g, "")));
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;
export const uuidOf = (s) => ((s || "").match(UUID) || [null])[0];
export const sec = (a, b = Date.now()) => Math.round((b - a) / 1000);
export const norm = (x) => (x || "").replace(/\s+/g, "");

// 같은 라운드 · 같은 접수가 두 번 돌지 않게(멈춘 실행기가 뒤늦게 돌 수 있다 — 10-22 현장노트)
export function takeLock(name) {
  try { fs.closeSync(fs.openSync(FLOW + name + ".lock", "wx")); return true; } catch { return false; }
}
export const hasLock = (name) => fs.existsSync(FLOW + name + ".lock");

// 결과 장부(라운드 사이에 이어 쓴다). 읽은 그대로의 사본을 따로 쥐어 두고, saveRes가 「부르는 쪽이 실제로 바꾼 키」만 가려 쓴다(GA8)
const 읽은사본 = new WeakMap();
const 깊은사본 = (v) => JSON.parse(JSON.stringify(v));
export function loadRes() {
  let res;
  try { res = JSON.parse(fs.readFileSync(RESF, "utf8")); } catch { res = {}; }
  if (!res || typeof res !== "object" || Array.isArray(res)) res = {};
  읽은사본.set(res, 깊은사본(res));
  return res;
}
const 쉼칸 = new Int32Array(new SharedArrayBuffer(4));
const 잠깐 = (ms) => Atomics.wait(쉼칸, 0, 0, ms);

// 이름을 유일한 무덤 이름으로 바꿔 떼어 낸 뒤 그 파일이 정말 maxAgeMs보다 오래됐을 때만 지운다.
// 떼어 낸 것이 그사이 새로 잡힌 잠금이면(나이 maxAgeMs 이하) 같은 이름으로 되돌려 놓는다(이미 다른 것이 잡았으면 못 되돌린다)
function 오래된것떼기(p, maxAgeMs) {
  const grave = `${p}.stale.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}`;
  try { fs.renameSync(p, grave); } catch { return false; }
  let age = Infinity;
  try { age = Date.now() - fs.statSync(grave).mtimeMs; } catch {}
  if (age <= maxAgeMs) {
    try { fs.linkSync(grave, p); } catch {}
    try { fs.unlinkSync(grave); } catch {}
    return false;
  }
  try { fs.unlinkSync(grave); } catch {}
  return true;
}
/** 주인 없는(수정 시각이 maxAgeMs보다 오래된) 잠금을 안전하게 치운다(GPT 6.2 Sol r2 GA1).
 *  stat → unlink를 바로 하면, 두 실행이 같은 옛 잠금을 보고 한쪽이 지운 뒤 새로 잡은 잠금을 다른 쪽이 지웠다.
 *  그래서 보조 잠금 <lockPath>.evict를 wx로 잡은 실행 하나만 치우고, 그 안에서 나이를 다시 읽어 여전히 오래됐을 때만 떼어 낸다.
 *  30초 넘은 .evict(치우다 죽은 실행)는 같은 방식으로 떼어 낸다. 치웠거나 잠금이 이미 없으면 true, 아니면 false */
export function tryEvictStaleLock(lockPath, maxAgeMs) {
  const evictPath = lockPath + ".evict";
  let fd = null;
  try { fd = fs.openSync(evictPath, "wx"); }
  catch {
    try { if (Date.now() - fs.statSync(evictPath).mtimeMs > 30000) 오래된것떼기(evictPath, 30000); } catch {}
    return false;
  }
  try {
    try { fs.closeSync(fd); } catch {}
    fd = null;
    let st;
    try { st = fs.statSync(lockPath); } catch (e) { return !!(e && e.code === "ENOENT"); }
    if (Date.now() - st.mtimeMs <= maxAgeMs) return false;
    return 오래된것떼기(lockPath, maxAgeMs);
  } finally {
    if (fd != null) { try { fs.closeSync(fd); } catch {} }
    try { fs.unlinkSync(evictPath); } catch {}
  }
}
// 임시 파일에 다 쓴 뒤 바꿔 놓는다 — 다른 실행기가 반쯤 쓴 장부를 읽지 않게(바이러스 검사 · 색인이 잠깐 잡으면 몇 번 다시)
function 원자쓰기(file, text) {
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, text);
  try {
    for (let i = 0; ; i++) {
      try { fs.renameSync(tmp, file); return; }
      catch (e) { if (!e || !["EPERM", "EBUSY", "EACCES"].includes(e.code) || i >= 5) throw e; 잠깐(50 * (i + 1)); }
    }
  } finally { try { fs.unlinkSync(tmp); } catch {} }
}
// 잠금 안에서 디스크 장부를 엄격히 읽는다 — 깨진 장부를 {}로 읽고 덮어 다른 기록을 지우지 않게, 못 읽으면 던진다
function 장부엄격읽기() {
  let text;
  try { text = fs.readFileSync(RESF, "utf8"); } catch (e) { if (e && e.code === "ENOENT") return {}; throw e; }
  if (!text.trim()) return {};
  const v = JSON.parse(text.replace(/^\uFEFF/, ""));
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("results.json 형식이 객체가 아님");
  return v;
}
/** RESF.lock을 wx로 잡고(최대 5초 · 50ms 간격, 15초 넘은 잠금은 tryEvictStaleLock으로만 치움) 디스크의 최신 장부를 엄격히 읽어
 *  merge(fresh)가 돌려준 장부를 임시 파일 → 바꿔 놓기로 쓴다. 잠금 글은 이 호출만의 토큰이라, 늦게 끝난 호출이 남의 잠금을 지우지 않는다 */
function 장부잠금쓰기(merge) {
  const lockPath = RESF + ".lock";
  const token = `${process.pid} ${Date.now()} ${Math.random().toString(36).slice(2, 10)}`;
  const t0 = Date.now();
  let fd = null;
  for (;;) {
    try { fd = fs.openSync(lockPath, "wx"); break; }
    catch (e) {
      if (!e || !["EEXIST", "EPERM", "EBUSY", "EACCES"].includes(e.code)) throw e;
      if (tryEvictStaleLock(lockPath, 15000)) continue;
      if (Date.now() - t0 > 5000) throw new Error("멈춤 — results.json 잠금을 5초 안에 못 잡음(" + lockPath + ")");
      잠깐(50);
    }
  }
  try {
    try { fs.writeSync(fd, token); } catch {}
    fs.closeSync(fd);
    fd = null;
    let fresh = null, err = null;
    // 잠금을 안 쓰는 옛 실행기가 막 쓰는 중이면 반쯤 쓴 글일 수 있어 몇 번만 다시 읽는다
    for (let i = 0; i < 5 && !fresh; i++) {
      try { fresh = 장부엄격읽기(); } catch (e) { err = e; 잠깐(60); }
    }
    if (!fresh) throw new Error("멈춤 — results.json을 못 읽어 덮지 않음: " + String((err && err.message) || err).slice(0, 120));
    const out = merge(fresh);
    원자쓰기(RESF, JSON.stringify(out, null, 1));
    return out;
  } finally {
    if (fd != null) { try { fs.closeSync(fd); } catch {} }
    try { if (fs.readFileSync(lockPath, "utf8") === token) fs.unlinkSync(lockPath); } catch {}
  }
}
/** results.json의 한 키만 원자적으로 합친다(GPT 6.2 Sol GA6): 잠금 안에서 fresh[key] = updater(fresh[key], fresh).
 *  동시에 도는 clip · up4k가 서로의 키를 지우지 않는다 */
export function saveResKey(key, updater) {
  return 장부잠금쓰기((fresh) => {
    const next = updater(fresh[key], fresh);
    if (next !== undefined) fresh[key] = next;
    return fresh;
  });
}
const 객체임 = (v) => !!v && typeof v === "object" && !Array.isArray(v);
/** 통째로 쓰기(r01 실행기 · 옛 코드가 쓴다)도 잠금 + 최신 디스크본 병합으로 한다(GPT 6.2 Sol r2 GA8).
 *  - 디스크에만 있는 키는 모두 남긴다(다른 실행이 그사이 쓴 샷 기록).
 *  - loadRes로 읽은 뒤(또는 지난 saveRes 뒤) 부르는 쪽이 바꾸지 않은 키는 디스크 것을 쓴다 — 처음 읽은 옛 사본으로 남의 새 기록을 되돌리지 않게.
 *  - _projects · _assets 같은 밑줄 객체는 키 단위로 합치고(디스크 위에 부르는 쪽), _올림 · _올림@<계정> 배열은 합집합.
 *  - 샷 키는 부르는 쪽 값을 쓰되 디스크에 upscale4k가 있고 부르는 쪽에 없으면 upscale4k를 남긴다 */
export function saveRes(res) {
  const base = 읽은사본.get(res) || null;
  const 같음 = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const out = 장부잠금쓰기((fresh) => {
    const merged = { ...fresh };
    for (const [k, mine] of Object.entries(res || {})) {
      const disk = fresh[k];
      if (base && Object.hasOwn(base, k) && Object.hasOwn(fresh, k) && 같음(base[k], mine)) continue; // 내가 안 바꾼 키
      if (k.startsWith("_")) {
        if (/^_올림(?:@|$)/.test(k) && Array.isArray(mine) && Array.isArray(disk)) merged[k] = [...new Set([...disk, ...mine])];
        else if (객체임(mine) && 객체임(disk)) merged[k] = { ...disk, ...mine };
        else merged[k] = mine;
        continue;
      }
      if (객체임(mine) && 객체임(disk) && disk.upscale4k && !mine.upscale4k) merged[k] = { ...mine, upscale4k: disk.upscale4k };
      else merged[k] = mine;
    }
    return merged;
  });
  읽은사본.set(res, 깊은사본(res));
  return out;
}

// 지시문: 원본(저장소 작업본)을 읽고, 없으면 round-01이 떠 둔 사본(읽기만 — 원본은 고치지 않는다)
export function loadPrompts(round) {
  let src = JSONP, J;
  try { J = JSON.parse(fs.readFileSync(JSONP, "utf8")); }
  catch (e) {
    src = JSON_COPY;
    J = JSON.parse(fs.readFileSync(JSON_COPY, "utf8"));
    step(round, "지시문 원본 못 읽음 — 사본 씀", { e: String(e).slice(0, 120) });
  }
  const full = {};
  for (const c of J["클립"]) full[c.id] = c.prompt + " " + (c["공통"] || J["공통"]);
  return { J, full, src, common: J["공통"] };
}
// KEY가 자기 넣은 글에 한 번, 다른 클립 넣은 글(extra 포함)에는 없음
export function checkKey(id, key, prompt, others) {
  if (!key || prompt.split(key).length - 1 !== 1) throw new Error("KEY가 자기 지시문에 한 번이 아님 " + id);
  for (const [oid, t] of Object.entries(others)) if (oid !== id && t.includes(key)) throw new Error(`KEY 겹침 ${id} ↔ ${oid}`);
}

export async function unmin(page, round) {
  try {
    const { windowId, bounds } = await page.cdp("Browser.getWindowForTarget", {});
    if (bounds.windowState === "minimized") {
      await page.cdp("Browser.setWindowBounds", { windowId, bounds: { windowState: "normal" } });
      step(round, "창 펴기", { from: bounds.windowState });
    }
    return bounds.windowState;
  } catch (e) {
    step(round, "창 상태 못 읽음", { e: String(e).slice(0, 120) });
    return null;
  }
}
// ── 숨은 창 누름(11-29 M79): ego 창이 모두 숨김(vis=False)이면 ego의 page.click · mouse.click이 페이지에 닿지 않는다(오류도 없음 — 현장 노트 브라우저_게시 「ego 작업 창이 모두 숨김」).
// CDP Input.dispatchMouseEvent는 숨은 창에서도 닿고 신뢰된 누름(isTrusted)으로 들어간다. 페이지 안 el.click()(신뢰 안 됨)은 쓰지 않는다 — Flow에 reCAPTCHA가 있다.
// 라운드 머리에서 한 번 재서(누름을 window 캡처에서 막고 잰다) 숨김일 때만 이 페이지의 click · mouse.click · mouse.move를 바꾼다.
const cdpMouse = async (page, type, x, y) => page.cdp("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" ? "none" : "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: type === "mouseMoved" ? 0 : 1 });
async function cdpClickAt(page, x, y) {
  await cdpMouse(page, "mouseMoved", x, y);
  await page.waitForTimeout(60);
  await cdpMouse(page, "mousePressed", x, y);
  await page.waitForTimeout(40);
  await cdpMouse(page, "mouseReleased", x, y);
}
// ego 고르개(loc=css: · css=…:has-text("…") · xpath= · 그냥 css)를 페이지 안에서 하나로 좁혀 가운데 좌표를 돌려준다
const locate = (page, sel) => page.evaluate((sel) => {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  let els = [];
  if (sel.startsWith("xpath=")) {
    const q = document.evaluate(sel.slice(6), document, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
    for (let i = 0; i < q.snapshotLength; i++) els.push(q.snapshotItem(i));
  } else {
    let css = sel.startsWith("loc=css:") ? sel.slice(8) : sel.startsWith("css=") ? sel.slice(4) : sel;
    let text = null;
    const m = css.match(/^(.*):has-text\((["'])(.*)\2\)$/);
    if (m) { css = m[1]; text = m[3]; }
    els = [...document.querySelectorAll(css)];
    if (text != null) els = els.filter((e) => (e.innerText || e.textContent || "").includes(text));
  }
  els = els.filter((e) => e instanceof Element && vis(e));
  if (els.length !== 1) return { n: els.length };
  const el = els[0];
  let r = el.getBoundingClientRect();
  if (r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth) { el.scrollIntoView({ block: "center", inline: "center" }); r = el.getBoundingClientRect(); }
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  const hit = document.elementFromPoint(x, y);
  const ok = !!hit && (hit === el || el.contains(hit) || hit.contains(el));
  return { n: 1, x, y, ok, hit: hit ? (hit.getAttribute("aria-label") || hit.tagName) : null };
}, sel);
export async function probeHidden(page) {
  await page.evaluate(() => {
    window.__synkHits = [];
    window.__synkBlock = (e) => { window.__synkHits.push(e.type); e.preventDefault(); e.stopImmediatePropagation(); };
    for (const t of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) window.addEventListener(t, window.__synkBlock, true);
  });
  try { await page.mouse.click(8, Math.max(8, (await page.evaluate(() => innerHeight)) - 8), { label: "check click reaches page" }); } catch {}
  await page.waitForTimeout(600);
  return page.evaluate(() => {
    const n = window.__synkHits.length;
    for (const t of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) window.removeEventListener(t, window.__synkBlock, true);
    return n === 0;
  });
}
export async function fixInput(page, round) {
  const hidden = await probeHidden(page);
  step(round, "누름 길", { hidden, way: hidden ? "CDP Input" : "ego" });
  if (!hidden) return false;
  page.mouse.click = async (x, y) => cdpClickAt(page, x, y);
  page.mouse.move = async (x, y) => cdpMouse(page, "mouseMoved", x, y);
  page.click = async (sel) => {
    let r = { n: 0 };
    for (let i = 0; i < 20; i++) { r = await locate(page, sel); if (r.n === 1) break; await page.waitForTimeout(500); }
    if (r.n !== 1) throw new Error("page.click(CDP) — " + sel + " 이 " + r.n + "개");
    if (!r.ok) throw new Error("page.click(CDP) — " + sel + " 자리를 다른 것이 덮음: " + r.hit);
    await cdpClickAt(page, r.x, r.y);
  };
  return true;
}
export async function front(page) { try { await page.cdp("Page.bringToFront", {}); } catch {} }
// 깨우기(11-29): 여러 세션이 같은 ego를 쓰면 Flow 창이 가려져 그리기를 멈춘다 — 그때 「계정 세부정보」 · 「설정 트리거」를 눌러도
// 창이 안 열렸다(e9r4~r9 · 다른 세션 z6 「계정이 아님: null」 · 「설정 창 없음」). 앞으로 가져온 뒤 8×8 캡처 한 장으로 한 번 그리게 하면 열렸다(진단 71ms).
export async function wake(page) {
  await front(page);
  try { await page.cdp("Page.captureScreenshot", { format: "jpeg", quality: 10, clip: { x: 0, y: 0, width: 8, height: 8, scale: 1 } }); } catch {}
}

export async function shot(page, round, name) {
  await front(page);
  try { await page.screenshot({ path: FLOW + name + ".png" }); return FLOW + name + ".png"; }
  catch (e) { step(round, "캡처 못 함", { name, e: String(e).slice(0, 80) }); return null; }
}
// 확대 캡처: rectFn(페이지 안에서 도는 함수)이 돌려준 자리를 ×2로 찍는다
export async function zoomShot(page, round, name, rectFn) {
  try {
    await front(page);
    const r = await page.evaluate(rectFn);
    if (!r || !(r.w > 0 && r.h > 0)) { step(round, "확대 캡처 자리 없음", { name }); return null; }
    const pad = 8;
    const clip = { x: Math.max(0, r.x - pad), y: Math.max(0, r.y - pad), width: Math.round(r.w + pad * 2), height: Math.round(r.h + pad * 2), scale: 2 };
    const res = await page.cdp("Page.captureScreenshot", { format: "png", clip });
    fs.writeFileSync(FLOW + name + ".png", Buffer.from(res.data, "base64"));
    return FLOW + name + ".png";
  } catch (e) { step(round, "확대 캡처 못 함", { name, e: String(e).slice(0, 120) }); return null; }
}
// 페이지 안에서 도는 자리 함수(닫힌 변수 없이)
// 설정 창 자리: 겉 오버레이(화면 전체)도 같은 글을 가지므로, 맞는 것 가운데 안쪽 것(맞는 자식이 없는 것) 중 가장 작은 것
export const panelRect = () => {
  const all = [...document.querySelectorAll("body *")].filter((e) => { const t = e.innerText || ""; return /생성 시\s*[\d,]+\s*크레딧/.test(t) && ((/16:9/.test(t) && /9:16/.test(t)) || (/이미지/.test(t) && /동영상/.test(t) && /\bx1\b/.test(t))); });
  if (!all.length) return null;
  const set = new Set(all);
  const inner = all.filter((e) => ![...e.querySelectorAll("*")].some((d) => set.has(d)));
  const area = (e) => { const b = e.getBoundingClientRect(); return b.width * b.height; };
  const pick = (inner.length ? inner : all).filter((e) => area(e) > 0).sort((a, b) => area(a) - area(b))[0];
  if (!pick) return null;
  const b = pick.getBoundingClientRect();
  return { x: b.x, y: b.y, w: b.width, h: b.height };
};
export const composerRect = () => {
  const box = document.querySelector("[role=textbox], [contenteditable=true]");
  if (!box) return null;
  let a = box, hit = null;
  for (let i = 0; i < 12 && a; i++, a = a.parentElement) {
    if (a.querySelector('button[aria-label="설정 트리거"]') && a.querySelector('button[aria-label="생성 시작"]')) { hit = a; break; }
  }
  const b = (hit || box).getBoundingClientRect();
  return { x: b.x, y: b.y, w: b.width, h: b.height };
};

export const flags = (page) => page.evaluate(() => {
  const t = document.body.innerText || "";
  return { creditBand: /크레딧 추가/.test(t), dialogs: document.querySelectorAll("[role=dialog]").length, url: location.href };
});

// ── 계정 창: 열기 · 읽기 · 닫기(읽기만)
export async function openAccount(page, round) {
  const find = () => page.evaluate(() => {
    if (!document.body) return { n: 0, list: [], notReady: true };
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const W = innerWidth;
    const els = [...document.querySelectorAll("button, a, [role=button]")].filter(vis)
      .filter((e) => { const r = e.getBoundingClientRect(); return (r.x > W * 0.6 && r.y < 100) || (r.x < W * 0.2 && r.y > innerHeight - 160); }); // 12-15 새 화면은 계정 단추가 왼쪽 아래다
    // 「Google 계정: 이름 (메일)」 라벨에는 계정 주인 실명이 들어 있다 — 기록(공개 저장소)에 남기지 않게 가린다.
    const desc = (e) => {
      const raw = (e.getAttribute("aria-label") || "").trim();
      const label = /^Google (?:계정|Account\b)/i.test(raw) ? "Google 계정: (가림)" : raw.slice(0, 40);
      return { tag: e.tagName, label, href: (e.getAttribute("href") || "").slice(0, 40) };
    };
    document.querySelectorAll("[data-synk-acct]").forEach((e) => e.removeAttribute("data-synk-acct"));
    // 「계정 세부정보」(DIV)만. 옆 「Google 계정: …」 링크(accounts.google.com/SignOutOptions)는 로그아웃 쪽 — 링크(A)는 후보에서 뺀다.
    const av = els.filter((e) => e.tagName !== "A" && !e.getAttribute("href") && (e.getAttribute("aria-label") || "").trim() === "계정 세부정보");
    if (av.length === 1) av[0].setAttribute("data-synk-acct", "1");
    return { n: av.length, list: els.map(desc) };
  });
  // 12-09: 프로젝트 화면 직후엔 「Google 계정」 링크(A)만 먼저 그려지고 「계정 세부정보」 DIV가 늦게 하이드레이션된다(up4k 첫 크레딧 읽기에서 n=0 멈춤).
  //   프로젝트 화면이면 1초씩 최대 15번, 그 밖(Flow 첫 화면 — r01이 이 멈춤을 잡아 계정 링크로 넘긴다)은 최대 3번만 본다.
  //   1개가 되면 바로 누른다. 프로젝트 화면에서 0개가 이어지면 4·9회차에 백그라운드 탭을 깨운다.
  let url = "";
  try { url = String((typeof page.url === "function" ? await page.url() : page.url) || ""); } catch {}
  const onProject = /\/project\//.test(url);
  const tries = onProject ? 15 : 3;
  let info = { n: 0, list: [] };
  for (let i = 1; i <= tries; i++) {
    try {
      const got = await find();
      if (got && typeof got.n === "number") info = got;
    } catch (e) {
      info = { n: 0, list: [], e: String(e).slice(0, 120) }; // 리다이렉트 · DOM 미준비 — 다음 회차에 다시
    }
    if (info.n === 1) break;
    if (info.n > 1 || i === tries) break; // 2개 이상은 모호 — 기다리지 않고 멈춘다
    if (onProject && info.n === 0 && (i === 4 || i === 9)) await wake(page);
    await page.waitForTimeout(1000);
  }
  if (info.n !== 1) { step(round, "아바타 후보", info); throw new Error("멈춤 — 계정 창 단추를 하나로 못 좁힘"); }
  await page.click('[data-synk-acct="1"]', { label: "open account panel" });
  await page.waitForTimeout(2500);
}

export const readAccount = (page) => page.evaluate(() => {
  const t = document.body.innerText || "";
  const closeBtn = document.querySelector('button[aria-label="계정 패널 닫기"]');
  const dlg = (closeBtn && closeBtn.closest('[role="dialog"], [role="menu"], [aria-modal="true"]'))
    || [...document.querySelectorAll('[role="dialog"]')].find((d) => d.querySelector('button[aria-label="계정 패널 닫기"]'))
    || null;
  const exactRe = /^[\w.+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
  let email = null;
  if (dlg) {
    const exact = [...dlg.querySelectorAll("*")]
      .filter((e) => e.children.length === 0)
      .map((e) => (e.textContent || "").trim())
      .filter((s) => exactRe.test(s));
    if (exact.length) email = exact[0];
    else {
      const gm = (dlg.innerText || "").match(/[\w.+-]+@gmail\.com(?![A-Za-z0-9._-])/i);
      if (gm) email = gm[0];
    }
  }
  const cm = t.match(/Google Flow 크레딧\s*([\d,]+)\s*개/);
  const leaf = [...document.querySelectorAll("body *")].find((e) => e.children.length === 0 && /워터마크 표시/.test(e.textContent || ""));
  let wm = null;
  if (leaf) {
    let box = leaf;
    for (let i = 0; i < 7 && box && !wm; i++) {
      const sw = box.querySelector("[role=switch], input[type=checkbox], button[aria-checked], button[aria-pressed], [aria-checked]");
      if (sw) wm = { tag: sw.tagName, role: sw.getAttribute("role"), ariaChecked: sw.getAttribute("aria-checked"), ariaPressed: sw.getAttribute("aria-pressed"), checked: typeof sw.checked === "boolean" ? sw.checked : null };
      box = box.parentElement;
    }
  }
  return {
    email, credits: cm ? cm[1] : null, watermark: wm, watermarkText: !!leaf,
    closeBtn: document.querySelectorAll('button[aria-label="계정 패널 닫기"]').length,
    dialogs: document.querySelectorAll("[role=dialog]").length, creditBand: /크레딧 추가/.test(t),
  };
});

export async function closeAccount(page, round) {
  const n = await page.evaluate(() => document.querySelectorAll('button[aria-label="계정 패널 닫기"]').length);
  if (n === 1) {
    await page.click('loc=css:button[aria-label="계정 패널 닫기"]', { label: "close account panel" });
    await page.waitForTimeout(1500);
  }
  let d = await page.evaluate(() => document.querySelectorAll("[role=dialog]").length);
  if (d > 0) { // Escape로는 안 닫힌다(10-21) — 다시 불러 닫는다(안의 단추는 누르지 않는다)
    await page.reload();
    await page.waitForLoadState();
    await page.waitForTimeout(5000);
    d = await page.evaluate(() => document.querySelectorAll("[role=dialog]").length);
  }
  if (d > 0) step(round, "계정 창 안 닫힘", { closeBtn: n, dialogsAfter: d });
  return d === 0;
}

// 계정 창에서 크레딧 · 메일 · 워터마크를 읽고 닫는다(읽기만). 고른 계정(V4.account)이 아니거나 띠가 보이거나 창이 안 닫히면 멈춘다.
export async function readCredits(page, round, tag, shotName = null) {
  await unmin(page, round);
  await wake(page); // 11-29 — 가려진 창은 계정 창을 그리지 않는다(위 wake)
  await openAccount(page, round);
  let a = await readAccount(page);
  // 메일이 안 보이면 깨워 가며 2초씩(최대 약 30초) 다시 읽고, 창이 아예 안 열렸으면(닫기 단추 0) 다시 연다(두 번까지). 읽기만 늘린 것이다.
  for (let i = 0; i < 15 && !a.email; i++) {
    if ((i === 3 || i === 9) && !a.closeBtn) { step(round, "계정 창 다시 엶", { i, closeBtn: a.closeBtn, dialogs: a.dialogs }); await wake(page); await openAccount(page, round); }
    else await wake(page);
    await page.waitForTimeout(2000);
    a = await readAccount(page);
  }
  if (shotName) await shot(page, round, shotName);
  const closed = await closeAccount(page, round);
  const normRead = String(a.email || "").trim().toLowerCase();
  const emailOk = normRead === EMAIL;
  const emailHash = normRead ? createHash("sha256").update(normRead).digest("hex").slice(0, 16) : null; // 원문 대신 해시로 대조(GPT r2 GA2 · GA6)
  const safeEmail = Object.values(ACCOUNTS).includes(normRead) ? a.email : null;
  const out = {
    credits: num(a.credits), at: kst(), account: ACCOUNT, emailOk, emailHash,
    email: safeEmail,
    watermark: a.watermark ? a.watermark.ariaChecked : null, watermarkRaw: a.watermark, band: a.creditBand,
  };
  step(round, "크레딧 " + tag, out);
  if (!closed) throw new Error("멈춤 — 계정 창이 안 닫힘");
  if (!emailOk) throw new Error("멈춤 — 계정이 " + ACCOUNT + "가 아님" + (safeEmail ? ": " + safeEmail : ""));
  if (a.creditBand) throw new Error("멈춤 — 「크레딧 추가」 띠");
  if (!Number.isFinite(out.credits)) throw new Error("멈춤 — 크레딧 숫자를 못 읽음");
  return out;
}

// ── 생성 설정
// 12-04: Flow 설정 창이 「이미지 · 동영상」 탭 꼴로 바뀌었다 — 이미지 탭으로 열리면 비율이 「9:16 ▾」 고르기 칸 하나라 「16:9」 글이 없어 창을 못 알아보고
//   「설정 단추 동영상 — 설정 창 없음」으로 접수 전에 멈췄다(LAB M100 c5 · c6 · c7, 크레딧 안 빠짐). 그래서 창을 찾는 세 곳(panelRect · panelInfo · clickInPanel)이
//   두 탭 글(이미지 · 동영상)과 x1이 함께 있는 창도 설정 창으로 본다. 「동영상」을 고르면 예전 꼴(프레임 · 소재 · 16:9 · 9:16 · 모델 · 720p · 길이 · x1~x4) 그대로다.
//   현장 노트 브라우저_게시 「Flow 설정 창이 이미지 탭으로 열리면」.
export const readSettings = (page) => page.evaluate(() => {
  const t = document.body.innerText || "";
  const m = t.match(/생성 시\s*([\d,]+)\s*크레딧/);
  const model = document.querySelector('button[aria-label="모델 제품군 선택"]');
  const chip = document.querySelector('button[aria-label="설정 트리거"]');
  const bar = document.querySelector("flow-ingredient-bar");
  const imgs = bar ? [...bar.querySelectorAll("img")].map((i) => i.naturalWidth + "x" + i.naturalHeight) : [];
  const box = document.querySelector("[role=textbox], [contenteditable=true]");
  const slots = [...document.querySelectorAll("button")].map((b) => (b.innerText || "").trim()).filter((s) => s === "시작" || s === "종료");
  return {
    cost: m ? m[1] : null,
    model: model ? model.innerText.trim().split("\n")[0].replace(/\s*\b(arrow_drop_down|expand_more|keyboard_arrow_down)\b\s*$/, "").trim() : null,
    chip: chip ? chip.innerText.replace(/\s+/g, " ").trim() : null,
    frames: imgs, prompt: box ? box.innerText : "", slots,
    creditBand: /크레딧 추가/.test(t), dialogs: document.querySelectorAll("[role=dialog]").length,
  };
});

export const panelOpen = (page) => page.evaluate(() => /생성 시\s*[\d,]+\s*크레딧/.test(document.body.innerText || ""));
// 12-09: Flow 기본 화면이 「Flow 에이전트」 채팅 모드 · 쿠키 동의 띠 · 오른쪽 패널로 열려 「설정 트리거」가 display:none/inert 되는 것을 해제한다
export async function ensureClassicComposer(page) {
  const cookie = await page.evaluate(() => {
    const bar = document.querySelector("#glue-cookie-notification-bar-1, .glue-cookie-notification-bar");
    if (!bar) return false;
    const r = bar.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    const ok = [...bar.querySelectorAll("button")].find((b) => /동의|Accept|Agree|OK/i.test(b.innerText || ""));
    if (!ok) return false;
    ok.setAttribute("data-synk-cookie-ok", "1");
    return true;
  }).catch(() => false);
  if (cookie) { try { await page.click('[data-synk-cookie-ok="1"]', { label: "dismiss cookie bar" }); await page.waitForTimeout(800); } catch {} }
  const closeRight = await page.evaluate(() => {
    const b = [...document.querySelectorAll("button")].find((x) => {
      const r = x.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && (x.innerText || "").includes("right_panel_close");
    });
    if (!b) return false;
    b.setAttribute("data-synk-rc", "1");
    return true;
  }).catch(() => false);
  if (closeRight) { try { await page.click('[data-synk-rc="1"]', { label: "close flow agent side panel" }); await page.waitForTimeout(1000); } catch {} }
  const agentOn = await page.evaluate(() => {
    const b = document.querySelector('button[aria-label="Flow 에이전트"][aria-pressed="true"]');
    if (!b) return false;
    const r = b.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    b.setAttribute("data-synk-agent-off", "1");
    return true;
  }).catch(() => false);
  if (agentOn) { try { await page.click('[data-synk-agent-off="1"]', { label: "turn off flow agent mode" }); await page.waitForTimeout(1500); } catch {} }
  await enterDirectMode(page);
}
// 12-15: 계정마다 차례로 퍼지는 새 화면(「새 채팅」 + 「Agent settings, Standard」, 12-15 unmet25)에는 「설정 트리거」가 없고 대화형 입력칸만 있다.
//   입력칸에 「/」를 치면 에이전트를 거치지 않는 직접 만들기 셋(/image · /video · /animate)이 나오고, /animate가 예전 「동영상 · 프레임」 칸(시작 · 종료 · 설정 트리거) 그대로다.
//   예전 화면(설정 트리거가 보임)이나 다른 화면에서는 아무것도 하지 않는다. 생성은 누르지 않는다.
// 판정은 정해진 글자(direct · agent)일 때만 참이다 — 화면을 못 읽었거나 다른 값이 오면 예전 화면으로 본다
export const directMode = async (page) => (await page.evaluate(() => {
  const c = document.querySelector("flow-direct-command-chip");
  return c && c.getBoundingClientRect().width > 0 && /애니메이션|animate/i.test(c.innerText || "") ? "direct" : "";
}).catch(() => "")) === "direct";
export const agentComposer = async (page) => (await page.evaluate(() => {
  const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  return ![...document.querySelectorAll('button[aria-label="설정 트리거"]')].some(shown)
    && [...document.querySelectorAll("button")].some((b) => shown(b) && /^Agent settings\b/.test(b.getAttribute("aria-label") || "")) ? "agent" : "";
}).catch(() => "")) === "agent";
// 첫 진입 투어의 「건너뛰기」와, 가끔 뜨는 변경 로그 안내 창의 「시작하기」를 닫는다. 둘이 겹쳐 뜰 수 있어 두 번까지 본다.
export async function skipTour(page) {
  for (let i = 0; i < 2; i++) {
    const n = await page.evaluate(() => {
      document.querySelectorAll("[data-synk-tour]").forEach((e) => e.removeAttribute("data-synk-tour"));
      const shown = (x) => x.getBoundingClientRect().width > 0;
      let b = [...document.querySelectorAll("button")].filter((x) => shown(x) && (x.innerText || "").trim() === "건너뛰기");
      if (!b.length) {
        b = [...document.querySelectorAll("[role=dialog]")].filter((d) => shown(d) && /변경 로그/.test(d.innerText || ""))
          .flatMap((d) => [...d.querySelectorAll("button")]).filter((x) => shown(x) && (x.innerText || "").trim() === "시작하기");
        b = [...new Set(b)];
      }
      if (b.length === 1) b[0].setAttribute("data-synk-tour", "1");
      return b.length;
    }).catch(() => 0);
    if (n !== 1) return;
    try { await page.click('[data-synk-tour="1"]', { label: "skip new flow tour" }); await page.waitForTimeout(1200); } catch { return; }
  }
}
export async function enterDirectMode(page) {
  if (!(await agentComposer(page))) return false;
  await skipTour(page);
  for (let attempt = 1; attempt <= 2; attempt++) {
    if (await directMode(page)) return true;   // 앞 시도가 늦게 바뀌었으면 아래 Backspace가 /animate 칩을 지우지 않게 여기서 끝낸다
    await page.click("css=[role=textbox], [contenteditable=true]", { label: "focus prompt box" });
    await page.waitForTimeout(400);
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("Backspace");
    await page.waitForTimeout(300);
    await page.keyboard.type("/");
    await page.waitForTimeout(2000);
    const n = await page.evaluate(() => {
      document.querySelectorAll("[data-synk-cmd]").forEach((e) => e.removeAttribute("data-synk-cmd"));
      const o = [...document.querySelectorAll("[role=option]")].filter((e) => e.getBoundingClientRect().width > 0 && /(^|\s)\/animate\b/.test(e.innerText || ""));
      if (o.length === 1) o[0].setAttribute("data-synk-cmd", "1");
      return o.length;
    });
    if (n === 1) {
      await page.click('[data-synk-cmd="1"]', { label: "choose direct animate mode" });
      await page.waitForTimeout(2500);
      if (await directMode(page)) return true;
    }
    await page.keyboard.press("Escape");
    await page.waitForTimeout(1000);
  }
  throw new Error("멈춤 — Flow 새 화면에서 직접 만들기(/animate)로 못 바꿈");
}
// 12-10: 새 Flow 계정(unmet29 등)은 첫 이미지 올리기 때 「이 이미지를 사용할 권리」 1회 동의 창을 띄운다 — 유호님 상시 확정(「동의 앞으로 니가 눌러」)으로 이 창만 누른다.
//   판정은 consent.mjs(순수 함수). 모르는 창 · 결제 · 크레딧 · 삭제 · 로그아웃 · 비정상 활동 글귀가 보이거나 동의 단추가 하나가 아니면 누르지 않고 돌려준다.
//   보이는 최외곽 대화상자만 읽는다(보이는 다른 대화상자 안에 든 것은 뺀다). 단추 번호는 그 대화상자에 바로 딸린 보이는 단추 차례다.
//   12-10 GPT 6.2 Sol r1 P1-1: 안쪽에 보이는 대화상자가 따로 떠 있으면 그 수를 nested로 올려 판정이 멈추게 하고, 안쪽 창의 단추는 바깥 창 단추에서 뺀다.
const readConsentDialogs = (page) => page.evaluate(() => {
  const SEL = '[role="dialog"], [aria-modal="true"], [role="alertdialog"]';
  const vis = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none"; };
  const all = [...document.querySelectorAll(SEL)].filter(vis);
  const outer = all.filter((d) => !all.some((o) => o !== d && o.contains(d)));
  // 12-10 GPT 6.2 Sol r3: 판정 글은 본문 innerText에 aria-label · aria-labelledby가 가리키는 글까지 합친 fullText다(접근성 제목에만 「Delete this project?」가 있어도 막는다)
  const fullText = (d) => {
    const parts = [d.innerText || "", d.getAttribute("aria-label") || ""];
    for (const id of (d.getAttribute("aria-labelledby") || "").split(/\s+/).filter(Boolean)) {
      const t = document.getElementById(id);
      if (t) parts.push(t.innerText || t.textContent || "");
    }
    return parts.join(" ").replace(/\s+/g, " ").trim();
  };
  return outer.map((d, index) => ({
    index,
    text: fullText(d),
    nested: all.filter((o) => o !== d && d.contains(o)).length,
    buttons: [...d.querySelectorAll("button, [role=button]")].filter(vis).filter((b) => b.closest(SEL) === d).map((b, bi) => ({
      index: bi,
      text: (b.innerText || "").replace(/\s+/g, " ").trim(),
      ariaLabel: b.getAttribute("aria-label") || "",
      disabled: !!b.disabled || b.getAttribute("aria-disabled") === "true",
    })),
  }));
});
export async function acceptImageRightsConsent(page, round) {
  let dialogs = [];
  try { dialogs = (await readConsentDialogs(page)) || []; } catch (e) { return { acted: false, action: "stop", reason: "read-failed", e: String(e).slice(0, 160), dialogs: [] }; }
  const decision = decideFlowConsentAction(dialogs);
  if (decision.action !== "click") return { acted: false, ...decision, dialogs: dialogs.map((d) => String(d.text || "").slice(0, 200)) };
  // 12-10 GPT 6.2 Sol r1 P0-3: 판정에 쓴 전체 글(정규화)이 누르기 직전과 한 글자도 다르지 않을 때만 누른다(앞 200자만 비교하면 뒤에 붙은 결제 · 삭제 글을 놓친다)
  const picked = dialogs.find((d) => d && d.index === decision.dialogIndex);
  const expectedFullText = String((picked && picked.text) || "").replace(/\s+/g, " ").trim();
  if (!expectedFullText) return { acted: false, action: "stop", reason: "consent-recheck-failed", why: "no full text", button: decision.buttonText };
  // 12-10 GPT 6.2 Sol r2 P0-2 · P1-2: 재검사와 누르기 사이의 비동기 틈(page.click 왕복)을 없앴다 — 한 번의 page.evaluate 안에서 동기로
  //   (a) 보이는 최외곽 대화상자 정확히 하나 · 보이는 중첩 대화상자 0, (b) 전체 정규화 글이 판정 때와 같음,
  //   (c) 직속 보이는 단추 전체를 다시 읽어 활성 동의 단추가 여전히 정확히 하나이고 그 차례 · 라벨이 판정 때와 같음을 확인한 뒤 바로 그 단추를 누른다.
  const clicked = await page.evaluate(({ buttonIndex, buttonText, expectedFullText, agreeSrc, agreeFlags, negSrc, negFlags }) => {
    const SEL = '[role="dialog"], [aria-modal="true"], [role="alertdialog"]';
    const AGREE_RE = new RegExp(agreeSrc, agreeFlags);
    const NEGATIVE_RE = new RegExp(negSrc, negFlags);
    const norm = (s) => String(s || "").replace(/\s+/g, " ").trim();
    const vis = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none"; };
    const all = [...document.querySelectorAll(SEL)].filter(vis);
    const outer = all.filter((d) => !all.some((o) => o !== d && o.contains(d)));
    if (outer.length !== 1) return { ok: false, why: "dialogs " + outer.length };
    const d = outer[0];
    if (all.some((o) => o !== d && d.contains(o))) return { ok: false, why: "nested dialog" };
    // 판정 때와 같은 fullText(본문 + aria-label + aria-labelledby 글)로 다시 본다
    const parts = [d.innerText || "", d.getAttribute("aria-label") || ""];
    for (const id of (d.getAttribute("aria-labelledby") || "").split(/\s+/).filter(Boolean)) {
      const t = document.getElementById(id);
      if (t) parts.push(t.innerText || t.textContent || "");
    }
    if (norm(parts.join(" ")) !== expectedFullText) return { ok: false, why: "dialog text changed" };
    const btns = [...d.querySelectorAll("button, [role=button]")].filter(vis).filter((x) => x.closest(SEL) === d);
    const agrees = [];
    btns.forEach((b, bi) => {
      const label = norm(b.innerText) || norm(b.getAttribute("aria-label"));
      if (!label) return;
      if (b.disabled || b.getAttribute("aria-disabled") === "true") return;
      if (NEGATIVE_RE.test(label) || !AGREE_RE.test(label)) return;
      agrees.push({ b, bi, label });
    });
    if (agrees.length !== 1) return { ok: false, why: "agree buttons " + agrees.length };
    const hit = agrees[0];
    if (hit.bi !== buttonIndex) return { ok: false, why: "button moved" };
    if (hit.label !== buttonText) return { ok: false, why: "button text changed" };
    const targetBtn = hit.b;
    targetBtn.scrollIntoView({ block: "center" }); targetBtn.click();
    return { ok: true };
  }, { buttonIndex: decision.buttonIndex, buttonText: decision.buttonText, expectedFullText, agreeSrc: AGREE_RE.source, agreeFlags: AGREE_RE.flags, negSrc: NEGATIVE_RE.source, negFlags: NEGATIVE_RE.flags });
  if (!clicked || !clicked.ok) return { acted: false, action: "stop", reason: "consent-recheck-failed", why: clicked && clicked.why, button: decision.buttonText };
  step(round, "이미지 권리 동의 누름", { button: decision.buttonText, dialog: decision.dialogText.slice(0, 160) });
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(500);
    const left = await page.evaluate(() => {
      const vis = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none"; };
      return [...document.querySelectorAll('[role="dialog"], [aria-modal="true"], [role="alertdialog"]')].filter(vis).length;
    }).catch(() => -1);
    if (left === 0) return { acted: true, button: decision.buttonText, dialog: decision.dialogText.slice(0, 160) };
  }
  return { acted: false, reason: "dialog-remained-open", button: decision.buttonText };
}
export async function openSettings(page) {
  if (await panelOpen(page)) return;
  await wake(page);
  await ensureClassicComposer(page);
  await page.click('loc=css:button[aria-label="설정 트리거"]', { label: "open generation settings" });
  await page.waitForTimeout(2500);
  if (!(await panelOpen(page))) await wake(page);
}
export async function closeSettings(page) {
  if (!(await panelOpen(page))) return;
  await page.keyboard.press("Escape");
  await page.waitForTimeout(1200);
}

// 설정 창 안의 단추 글 · 상태(보기만)
export const panelInfo = (page) => page.evaluate(() => {
  const vis = (e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(e).visibility !== "hidden"; };
  const all = [...document.querySelectorAll("body *")].filter((e) => { const t = e.innerText || ""; return /생성 시\s*[\d,]+\s*크레딧/.test(t) && ((/16:9/.test(t) && /9:16/.test(t)) || (/이미지/.test(t) && /동영상/.test(t) && /\bx1\b/.test(t))); });
  if (!all.length) return { err: "설정 창 없음" };
  all.sort((a, b) => a.innerText.length - b.innerText.length);
  const panel = all[0];
  const items = [...panel.querySelectorAll("button, [role=radio], [role=tab], [role=option], [role=button], [role=menuitemradio], [role=switch], [role=checkbox], input")].filter(vis).map((e) => ({
    tag: e.tagName, role: e.getAttribute("role") || "", label: (e.getAttribute("aria-label") || "").slice(0, 40),
    text: (e.innerText || e.value || "").replace(/\s+/g, " ").trim().slice(0, 40),
    state: e.getAttribute("aria-checked") || e.getAttribute("aria-selected") || e.getAttribute("aria-pressed") || "",
  }));
  return { text: panel.innerText.replace(/\s+/g, " ").trim().slice(0, 600), items };
});

// 설정 창 안에서 글이 label과 같은 단추 하나를 표식으로 잡아 진짜 클릭. 없으면 {missing:true}(throwIfMissing이면 멈춤)
export async function clickInPanel(page, round, label, throwIfMissing = true) {
  await openSettings(page);
  const r = await page.evaluate((label) => {
    const vis = (e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(e).visibility !== "hidden"; };
    const all = [...document.querySelectorAll("body *")].filter((e) => { const t = e.innerText || ""; return /생성 시\s*[\d,]+\s*크레딧/.test(t) && ((/16:9/.test(t) && /9:16/.test(t)) || (/이미지/.test(t) && /동영상/.test(t) && /\bx1\b/.test(t))); });
    if (!all.length) return { err: "설정 창 없음" };
    all.sort((a, b) => a.innerText.length - b.innerText.length);
    const panel = all[0];
    // 아이콘 글자(videocam · crop_16_9 같은 소문자 낱말)가 같은 줄에 붙어 나올 수 있어 셋 중 하나가 맞으면 된다
    const same = (e) => {
      const raw = e.innerText || "";
      const lines = raw.split("\n").map((s) => s.trim()).filter(Boolean);
      const flat = raw.replace(/\s+/g, " ").trim();
      const stripped = flat.replace(/\b[a-z][a-z0-9_]*\b/g, "").replace(/\s+/g, " ").trim();
      return flat === label || (lines.length > 0 && lines[lines.length - 1] === label) || stripped === label;
    };
    const cands = [...panel.querySelectorAll("button, [role=radio], [role=tab], [role=option], [role=button], [role=menuitemradio]")].filter(vis).filter(same);
    const inner = cands.filter((e) => !cands.some((o) => o !== e && e.contains(o)));
    document.querySelectorAll("[data-synk-set]").forEach((e) => e.removeAttribute("data-synk-set"));
    if (inner.length === 0) return { missing: true };
    if (inner.length !== 1) return { err: "후보 " + inner.length, texts: inner.map((e) => e.innerText.replace(/\s+/g, " ").slice(0, 30)) };
    const el = inner[0];
    el.setAttribute("data-synk-set", "1");
    return { ok: true, tag: el.tagName, role: el.getAttribute("role"), state: el.getAttribute("aria-selected") || el.getAttribute("aria-checked") || el.getAttribute("aria-pressed") || "" };
  }, label);
  step(round, "설정 " + label, r);
  if (r.missing) { if (throwIfMissing) throw new Error("설정 단추 없음 " + label); return r; }
  if (!r.ok) throw new Error("설정 단추 " + label + " — " + r.err);
  await page.click('[data-synk-set="1"]', { label: "set " + label });
  await page.waitForTimeout(1300);
  return r;
}

// 모델 고르기: 목록을 연 뒤 2.5초 기다려(펼쳐지는 동안 자리가 움직인다 — 10-21) 이름이 딱 맞는 항목 하나에 표식 → 진짜 클릭 → 2.5초 뒤 창의 모델 이름을 다시 읽는다. 틀리면 한 번 더.
export async function chooseModel(page, round, model) {
  await openSettings(page);
  let s = await readSettings(page);
  if (s.model === model) { step(round, "모델 그대로", { model: s.model, cost: s.cost }); return s; }
  for (let attempt = 1; attempt <= 2; attempt++) {
    await page.click('loc=css:button[aria-label="모델 제품군 선택"]', { label: "open model list" });
    await page.waitForTimeout(2500);
    const r = await page.evaluate((model) => {
      const vis = (e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0; };
      const items = [...document.querySelectorAll("[role=menuitem], [role=option], [role=menuitemradio]")].filter(vis);
      const linesOf = (e) => (e.innerText || "").split("\n").map((x) => x.trim()).filter(Boolean);
      const names = items.map((e) => linesOf(e).join(" / ").slice(0, 80));
      document.querySelectorAll("[data-synk-model]").forEach((e) => e.removeAttribute("data-synk-model"));
      const hit = items.filter((e) => linesOf(e).some((l) => l === model || l.replace(/\b[a-z][a-z0-9_]*\b/g, "").replace(/\s+/g, " ").trim() === model));
      let rect = null;
      if (hit.length === 1) { hit[0].setAttribute("data-synk-model", "1"); const b = hit[0].getBoundingClientRect(); rect = [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)]; }
      return { names, n: hit.length, rect };
    }, model);
    step(round, "모델 목록", { attempt, ...r });
    if (r.n !== 1) { await page.keyboard.press("Escape"); await page.waitForTimeout(800); throw new Error("멈춤 — 모델 항목 " + model + "을 하나로 못 좁힘"); }
    await page.click('[data-synk-model="1"]', { label: "choose " + model });
    await page.waitForTimeout(2500);
    await openSettings(page);
    s = await readSettings(page);
    step(round, "모델 고른 뒤", { attempt, want: model, model: s.model, cost: s.cost });
    if (s.model === model) return s;
  }
  throw new Error("멈춤 — 모델이 " + model + "로 안 바뀜(지금 " + s.model + ")");
}

// 클립 계획대로 설정: 동영상 · 프레임 · 비율(칸의 ratio, 기본 9:16) → 모델 → (Omni 720p · 그 밖은 720p 칸이 있으면 720p) → 길이(Omni 슬라이더 · 그 밖은 4초/8초) → x1/x2.
// 그림을 걸기 전에 부른다(비율 · 모델을 바꾸면 칸이 다시 짜일 수 있다). 끝에 창을 닫고 칩을 읽는다.
export async function ensureSettings(page, round, plan) {
  await openSettings(page);
  // 12-15: 새 화면의 /animate는 그 자체가 「동영상 · 프레임」이라 설정 창에 두 탭이 없다 — 비율만 고른다
  for (const lab of (await directMode(page)) ? [RATIO(plan)] : ["동영상", "프레임", RATIO(plan)]) await clickInPanel(page, round, lab);
  await page.waitForTimeout(1500);
  await chooseModel(page, round, plan.model);
  let info = await panelInfo(page);
  const has = (t) => (info.items || []).some((i) => i.text === t || i.text.replace(/\b[a-z][a-z0-9_]*\b/g, "").replace(/\s+/g, " ").trim() === t);
  if (plan.model === OMNI || has("720p")) await clickInPanel(page, round, "720p");
  let dur = null;
  if (plan.model === OMNI) {
    // 11-11: Omni 1.2는 길이가 슬라이더(값 0~11 = 3~14초)다 — 초점을 두고 Home 뒤 오른쪽 화살표로 옮기고 「길이 N초」 글로 확인한다
    const want = Number(String(plan.dur).replace(/[^0-9]/g, ""));
    const n0 = await page.evaluate(() => { const i = document.querySelector('input[aria-label="길이"]'); if (i) i.focus(); return i ? 1 : 0; });
    if (!n0) throw new Error("멈춤 — 길이 슬라이더가 없음");
    await page.keyboard.press("Home");
    await page.waitForTimeout(500);
    for (let k = 0; k < want - 3; k++) { await page.keyboard.press("ArrowRight"); await page.waitForTimeout(350); }
    const got = await page.evaluate(() => { const m = (document.body.innerText || "").match(/길이\s*([0-9.]+)\s*초/); return m ? m[1] : null; });
    step(round, "길이 맞춤", { want, got });
    if (Number(got) !== want) throw new Error("멈춤 — 길이가 " + want + "초로 안 맞음(" + got + ")");
    dur = want + "초";
  } else {
    if (plan.dur) { if (has(plan.dur)) dur = plan.dur; else throw new Error("멈춤 — " + plan.dur + " 칸이 없음"); }
    else if (has("4초")) dur = "4초"; else if (has("8초")) dur = "8초";
    if (!dur) throw new Error("멈춤 — 4초 · 8초 칸이 없음");
    await clickInPanel(page, round, dur);
  }
  await clickInPanel(page, round, plan.n === 1 ? "x1" : "x2");
  const s = await readSettings(page);
  info = await panelInfo(page);
  step(round, "설정 맞춘 뒤", { want: plan, model: s.model, cost: s.cost, dur, panel: info.text });
  await closeSettings(page);
  const a = await readSettings(page);
  step(round, "설정 창 닫은 뒤", { chip: a.chip, slots: a.slots, frames: a.frames });
  return { cost: s.cost, model: s.model, dur, chip: a.chip, slots: a.slots };
}

export const slotImgs = (page) => page.evaluate(() => {
  const bar = document.querySelector("flow-ingredient-bar");
  return bar ? [...bar.querySelectorAll("img")].map((i) => ({ size: i.naturalWidth + "x" + i.naturalHeight, src: i.currentSrc || i.src })) : [];
});

// ── 그림 고르기 창
// 10-28 R14: 고르기 창이 열렸는데 제목 「프레임 이미지 선택」이 없는 때가 있었다 — 「애셋 검색」 입력칸으로도 알아본다
export const pickerOpen = (page) => page.evaluate(() => /프레임 이미지 선택/.test(document.body.innerText || "")
  || [...document.querySelectorAll('input[placeholder="애셋 검색"]')].some((i) => i.getBoundingClientRect().width > 0));
export async function closePicker(page) {
  const open = await pickerOpen(page);
  if (!open) return;
  try { await page.click('loc=css:button[aria-label="닫기"]', { label: "close frame picker" }); }
  catch { await page.keyboard.press("Escape"); }
  await page.waitForTimeout(800);
}
// 이름 검색 → 정확히 그 이름인 줄을 표식으로 눌러 칸에 건다(창이 남으면 「프롬프트에 추가」). 그 줄 썸네일의 애셋 id를 돌려준다.
export async function pickVerified(page, round, slot, file) {
  await closePicker(page);
  await page.click(`xpath=//button[normalize-space(.)='${slot}']`, { label: `open ${slot} frame picker` });
  // 10-28 R15: 제목 없는 새 고르기 창은 「애셋 검색」 칸이 숨어 있고 돋보기(search) 단추를 눌러야 나온다 — 칸이 없으면 그 단추를 누른다
  let seen = null;
  for (let i = 0; i < 20; i++) {
    seen = await page.evaluate(() => {
      const vis = (e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0; };
      const input = [...document.querySelectorAll('input[placeholder="애셋 검색"]')].some(vis);
      document.querySelectorAll("[data-synk-search]").forEach((e) => e.removeAttribute("data-synk-search"));
      const btns = [...document.querySelectorAll("[role=dialog] button, [role=dialog] [role=button]")].filter((b) => vis(b) && (b.innerText || "").trim() === "search");
      if (btns.length === 1) btns[0].setAttribute("data-synk-search", "1");
      return { input, search: btns.length, dialogs: document.querySelectorAll("[role=dialog]").length };
    });
    if (seen.input) break;
    if (seen.search === 1 && i >= 2) {
      await page.click('[data-synk-search="1"]', { label: "open asset search box" });
      await page.waitForTimeout(800);
    } else await page.waitForTimeout(1000);
  }
  step(round, "고르기 창 " + slot, seen);
  if (!seen || !seen.input) throw new Error("멈춤 — 고르기 창의 「애셋 검색」 칸이 안 보임 " + JSON.stringify(seen));
  await page.fill('loc=css:input[placeholder="애셋 검색"]', file.replace(/\.(jpg|png)$/, ""));
  await page.waitForTimeout(2500);
  const r = await page.evaluate((file) => {
    // 크기만 보면 visibility:hidden인 줄(같은 이름 둘째 칸)을 골라 클릭이 막혔다(10-24 S23) — 보이는지까지 본다
    const vis = (e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && (e.checkVisibility ? e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) : getComputedStyle(e).visibility !== "hidden"); };
    const leaves = [...document.querySelectorAll("body *")].filter((e) => e.children.length === 0 && (e.textContent || "").trim() === file && vis(e));
    document.querySelectorAll("[data-synk-pick]").forEach((e) => e.removeAttribute("data-synk-pick"));
    const items = leaves.map((e) => {
      let a = e, img = null;
      for (let i = 0; i < 6 && a; i++, a = a.parentElement) { img = a.querySelector("img"); if (img) break; }
      const r = e.getBoundingClientRect();
      return { e, src: img ? (img.currentSrc || img.src) : null, x: r.x, y: r.y };
    });
    if (!items.length) return { n: 0 };
    items.sort((p, q) => p.x - q.x || p.y - q.y);
    const withImg = items.filter((o) => o.src);
    const pick = (withImg.length ? withImg : items)[0];
    pick.e.setAttribute("data-synk-pick", "1");
    return { n: leaves.length, src: pick.src, srcs: items.map((o) => o.src) };
  }, file);
  const uuid = uuidOf(r.src);
  step(round, "그림 검색 " + slot, { file, n: r.n, uuid, srcs: (r.srcs || []).map(uuidOf) });
  if (!r.n) { await closePicker(page); throw new Error("멈춤 — 검색 결과에 " + file + " 없음"); }
  await page.click('[data-synk-pick="1"]', { label: `choose ${file}` });
  await page.waitForTimeout(2500);
  const still = await pickerOpen(page);
  if (still) {
    const n = await page.evaluate(() => [...document.querySelectorAll("button")].filter((b) => (b.innerText || "").trim() === "프롬프트에 추가" && b.getBoundingClientRect().width > 0).length);
    step(round, "프롬프트에 추가 단추 " + slot, { n });
    if (n === 1) {
      await page.click('xpath=//button[normalize-space(.)="프롬프트에 추가"]', { label: "add as " + slot + " frame" });
      await page.waitForTimeout(2500);
    }
  }
  await closePicker(page);
  // 11-23: 칸 썸네일 주소에 애셋 id가 없다(현장노트 10-31 「새 축소판」) — 이름 검색이 딱 하나면 「n1」로 돌려 내기 전 확인이 받게 한다
  return uuid || (r.n === 1 ? "n1" : null);
}

export async function typePrompt(page, prompt) {
  const rect = await page.evaluate(() => {
    const b = document.querySelector("[role=textbox], [contenteditable=true]");
    const r = b.getBoundingClientRect();
    return { x: r.x + Math.min(40, r.width / 2), y: r.y + r.height / 2 };
  });
  await page.mouse.click(rect.x, rect.y, { label: "focus prompt box" });
  // 12-15: 새 화면에서는 빈 칸의 Backspace가 「애니메이션」 명령 칩을 지울 수 있다 — 칸이 비었으면 지우기를 건너뛴다
  const empty = (await directMode(page)) && !String((await readSettings(page)).prompt || "").trim();
  if (!empty) {
    await page.keyboard.press("ControlOrMeta+a");
    await page.waitForTimeout(300);
    await page.keyboard.press("Backspace");
    await page.waitForTimeout(300);
  }
  await page.keyboard.insertText(prompt);
  await page.waitForTimeout(1000);
}

// ── 결과 줄: 끝난 판 제목(.footer-title) · 실패 판(.error-title · .error-message-text) · 남은 % · 받기 단추 · video 수
export const rowState = (page, key) => page.evaluate((key) => {
  const notBox = (n) => !n.closest("[role=textbox], [contenteditable=true]");
  const leaves = [...document.querySelectorAll("div.prompt-text")].filter((n) => (n.textContent || "").includes(key) && notBox(n));
  const rows = [...new Set(leaves.map((n) => n.closest("div.batch-container")).filter(Boolean))];
  if (rows.length !== 1) return { found: rows.length, leaves: leaves.length };
  const row = rows[0];
  // 진행률은 「숫자%」만 든 칸에서만 읽는다 — 지시문의 「about 3% of the frame width」가 줄 안 여러 칸에 있어 끝을 못 봤다(10-27)
  const t = row.innerText || "";
  const pctLeaves = [...row.querySelectorAll("*")].filter((e) => e.children.length === 0 && /^\s*\d{1,3}\s*%\s*$/.test(e.textContent || "")).map((e) => (e.textContent || "").trim());
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden"; };
  return {
    found: 1,
    pct: pctLeaves,
    titles: [...row.querySelectorAll(".footer-title")].map((e) => (e.textContent || "").trim()),
    failTitles: row.querySelectorAll(".error-title").length,
    fails: [...row.querySelectorAll(".error-message-text")].map((e) => (e.textContent || "").trim()),
    videos: row.querySelectorAll("video").length,
    dl: [...row.querySelectorAll("button")].filter((b) => /다운로드/.test(b.getAttribute("aria-label") || "") && vis(b)).map((b) => b.getAttribute("aria-label")),
    meta: ((t.match(/(Veo[^\n•]*|Omni[^\n•]*)•[^\n]*/) || [""])[0]).replace(/\s+/g, " ").slice(0, 80),
    y: Math.round(row.getBoundingClientRect().y),
  };
}, key);

// 줄 안에서 aria-label이 src에 맞는 보이는 단추 하나에 표식(data-synk-dl)을 달고 화면 가운데로(맨 위 줄은 머리 띠에 가려진다, 10-21)
// 「삭제」가 바로 옆이라 좌표로 누르지 않는다. 여럿이면 「일괄 다운로드」 하나만.
export const markRowButton = (page, key, src) => page.evaluate(({ key, src }) => {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden"; };
  const notBox = (n) => !n.closest("[role=textbox], [contenteditable=true]");
  const leaves = [...document.querySelectorAll("div.prompt-text")].filter((n) => (n.textContent || "").includes(key) && notBox(n));
  const rows = [...new Set(leaves.map((n) => n.closest("div.batch-container")).filter(Boolean))];
  document.querySelectorAll("[data-synk-dl]").forEach((e) => e.removeAttribute("data-synk-dl"));
  if (rows.length !== 1) return { err: "줄 " + rows.length };
  const re = new RegExp(src);
  let bs = [...rows[0].querySelectorAll("button")].filter(vis).filter((b) => re.test(b.getAttribute("aria-label") || ""));
  const labels = bs.map((b) => b.getAttribute("aria-label"));
  if (bs.length > 1) bs = bs.filter((b) => (b.getAttribute("aria-label") || "") === "일괄 다운로드");
  if (bs.length !== 1) return { err: "단추 " + bs.length, labels };
  bs[0].setAttribute("data-synk-dl", "1");
  bs[0].scrollIntoView({ block: "center" });
  return { ok: true, label: bs[0].getAttribute("aria-label"), labels };
}, { key, src });

// 줄의 「다운로드」(두 판이 끝났으면 zip, 한 판이면 mp4)를 waitForEvent → saveAs로 받는다(다운로드 폴더를 거치지 않음).
// 메뉴가 뜨면 「720p」 하나만 고른다 — 생성 직후 검수용 받기라서다. 고른 판의 4K 업스케일(50크레딧)은 up4k.mjs가 상세 화면에서 따로 한다(12-09).
// 10-27: 같은 ego 브라우저의 다른 세션(서울로 네이처) 받기 이벤트가 내 waitForEvent("download")로 들어왔다(벚꽃 JPEG가 C04o_줄.zip으로 저장).
// 받기 앞뒤로 공유 노트 폴더의 잠금을 잡고, 받은 파일 머리(zip=PK · mp4=ftyp)가 기대와 다르면 「_섞임_」 이름으로 남기고 실패로 돌려준다.
// SYNK_FLOW_DL_LOCK은 시험이 실제 공유 잠금을 건드리지 않게 다른 자리를 줄 때만 쓴다
export const DL_LOCK = String(process.env.SYNK_FLOW_DL_LOCK || "C:/Users/q1212/AppData/Local/Claude-Data/claude_pzs8sxrjxfjjc/side-session-notes/local_129d6aba-b501-42b0-a446-c2f175d042cb/ego_받기.lock").split("\\").join("/");
// 잠금 글은 「세션이름 도구 컷 시각」(첫 낱말 = 주인) — 네이처 세션과 맞춘 꼴(10-27). 수정 시각이 3분 넘은 잠금은 주인 없는 것으로 치운다(두 세션 같은 규칙).
// 잠금 글 둘째 낱말은 늘 이 실행만의 토큰이다(첫 낱말 「labvt」는 다른 세션과 맞춘 그대로). 부르는 쪽이 ownerToken을 주면 그것을, 안 주면 새로 만든다 —
// 같은 「flow」 토큰을 나눠 쓰면 시간이 지난 720p 받기의 finally가 그 뒤 잡힌 4K 잠금을 지웠다(GPT 6.2 Sol GA4).
// 잡으면 잠금에 쓴 토큰(참 값), maxWaitSec(기본 180초) 안에 못 잡으면 false.
export async function takeDlLock(page, round, id, ownerToken = null, maxWaitSec = 180) {
  try { fs.mkdirSync(DL_LOCK.replace(/\/[^/]+$/, ""), { recursive: true }); } catch {}
  const token = ownerToken || `flow-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const tries = Math.max(1, Math.ceil((Number(maxWaitSec) || 180) / 2));
  for (let i = 0; i < tries; i++) {
    try { fs.writeFileSync(DL_LOCK, `labvt ${token} ${id} ${kst()}`, { flag: "wx" }); return token; } catch {}
    let age = 0;
    try { age = (Date.now() - fs.statSync(DL_LOCK).mtimeMs) / 1000; } catch { continue; }
    // 주인 없는 잠금은 .evict 보조 잠금 안에서 나이를 다시 본 뒤에만 치운다(GA1 — 막 새로 잡힌 잠금을 지우지 않게)
    if (age > 180 && tryEvictStaleLock(DL_LOCK, 180000)) { step(round, "주인 없는 받기 잠금 치움", { age: Math.round(age) }); continue; }
    if (i % 10 === 0) step(round, "받기 잠금 기다림", { age: Math.round(age), who: (() => { try { return fs.readFileSync(DL_LOCK, "utf8").split(" ")[0]; } catch { return null; } })() });
    await page.waitForTimeout(2000);
  }
  return false;
}
// 토큰 속 시작 시각이 20분(플로우영상.js 돌리기가 실행을 끊는 때)을 넘기면 갱신하지 않는다. 바깥 node가 끊겨도 ego 서비스 안의 실행은 남아
// 30초마다 잠금을 새로 해 다른 세션의 받기 · 4K를 47분 막았다(2026-12-14 E66 s3). 갱신이 멎으면 3분 뒤 주인 없는 잠금으로 치워진다
export const 늙은토큰 = (token) => { const m = /-(\d{13})-/.exec(String(token || "")); return !!m && Date.now() - Number(m[1]) > 21 * 60 * 1000; };
// 4K 업스케일 직렬 구간(크레딧 읽기부터 끝 크레딧까지 · 받기 대기 최대 360초)이 180초 주인 없는 잠금 청소에 뺏기지 않게, 아직 내 토큰 잠금일 때만 수정 시각을 새로 한다
export function touchDlLock(ownerToken) {
  if (!ownerToken || 늙은토큰(ownerToken)) return false;
  try {
    if (!fs.readFileSync(DL_LOCK, "utf8").startsWith(`labvt ${ownerToken} `)) return false;
    const now = new Date();
    fs.utimesSync(DL_LOCK, now, now);
    return true;
  } catch { return false; }
}
// 내 토큰 잠금일 때만 지운다. 토큰 없이 부르면 아무것도 지우지 않는다(남의 잠금을 지우지 않게 — GA4)
export function dropDlLock(ownerToken = null) {
  if (!ownerToken) return false;
  try {
    if (!fs.readFileSync(DL_LOCK, "utf8").startsWith(`labvt ${ownerToken} `)) return false;
    fs.unlinkSync(DL_LOCK);
    return true;
  } catch { return false; }
}
// ── 계정별 크레딧 잠금(GPT 6.2 Sol r2 GA4): 같은 계정의 「잔액 읽기 → 값 내기 → 잔액 다시 읽기」를 굽기 접수(clip.mjs)와 4K 업스케일(up4k.mjs)이
// 한 줄로 서서 하게 한다. 잔액 350에서 굽기 24와 4K 50이 같은 350을 읽고 함께 내 바닥 300 밑(276)으로 내려가지 않게.
// 자리는 받기 잠금과 같은 폴더(시험에서 SYNK_FLOW_DL_LOCK을 임시 폴더로 주면 이 잠금도 함께 격리된다). 잠금 글은 「credit <토큰> <계정> <시각>」.
// 순서는 늘 크레딧 잠금 → 받기 잠금이다(up4k). clip은 크레딧 잠금을 푼 뒤에만 downloadRow에서 받기 잠금을 잡으므로 서로 물고 기다리지 않는다.
export const creditLockPath = (account) => path.join(path.dirname(DL_LOCK), `flow_credit_${String(account || "").replace(/[^A-Za-z0-9_-]/g, "_")}.lock`);
const 크레딧잠금글 = (account, token) => `credit ${token} ${account} `;
/** 잡으면 토큰, maxWaitSec(기본 400초) 안에 못 잡으면 false. 180초 넘게 갱신되지 않은 잠금은 tryEvictStaleLock으로만 치운다 */
export async function takeCreditLock(page, round, account, ownerToken = null, maxWaitSec = 400) {
  const lp = creditLockPath(account);
  try { fs.mkdirSync(path.dirname(lp), { recursive: true }); } catch {}
  const token = ownerToken || `credit-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const tries = Math.max(1, Math.ceil((Number(maxWaitSec) || 400) / 2));
  for (let i = 0; i < tries; i++) {
    try { fs.writeFileSync(lp, 크레딧잠금글(account, token) + kst(), { flag: "wx" }); return token; } catch {}
    let age = 0;
    try { age = (Date.now() - fs.statSync(lp).mtimeMs) / 1000; } catch { continue; }
    if (age > 180 && tryEvictStaleLock(lp, 180000)) { step(round, "주인 없는 크레딧 잠금 치움", { account, age: Math.round(age) }); continue; }
    if (i % 10 === 0) step(round, "크레딧 잠금 기다림", { account, age: Math.round(age) });
    await page.waitForTimeout(2000);
  }
  return false;
}
/** 아직 내 토큰 잠금일 때만 수정 시각을 새로 한다 */
export function touchCreditLock(account, ownerToken) {
  if (!ownerToken || 늙은토큰(ownerToken)) return false;
  const lp = creditLockPath(account);
  try {
    if (!fs.readFileSync(lp, "utf8").startsWith(크레딧잠금글(account, ownerToken))) return false;
    const now = new Date();
    fs.utimesSync(lp, now, now);
    return true;
  } catch { return false; }
}
/** 내 토큰 잠금일 때만 지운다(토큰 없이 부르면 아무것도 지우지 않는다) */
export function dropCreditLock(account, ownerToken) {
  if (!ownerToken) return false;
  const lp = creditLockPath(account);
  try {
    if (!fs.readFileSync(lp, "utf8").startsWith(크레딧잠금글(account, ownerToken))) return false;
    fs.unlinkSync(lp);
    return true;
  } catch { return false; }
}
// 사용자 다운로드 폴더의 mp4(이름 · 경로 · 크기 · 수정 시각) — 받기 사건이 안 올 때 찾는다
export const DOWNLOADS = (process.env.USERPROFILE || "C:/Users/q1212").split("\\").join("/") + "/Downloads/";
// 받은 판 파일 이름의 둘째 글자부터(_a 다음). 11-30: 「bcdefgh」까지만 두어 아홉째 판(E53 e9r16)이 「이미 있는 파일 e9_h」로 버려졌다 — z까지 둔다
const 판글자 = "bcdefghijklmnopqrstuvwxyz";
export function downloadsMp4() {
  try {
    return fs.readdirSync(DOWNLOADS).filter((n) => /\.mp4$/i.test(n)).map((n) => {
      const st = fs.statSync(DOWNLOADS + n);
      return { name: n, path: DOWNLOADS + n, size: st.size, mtime: st.mtimeMs };
    });
  } catch { return []; }
}
export function magicOk(path, zip) {
  const b = Buffer.alloc(12);
  const fd = fs.openSync(path, "r");
  try { fs.readSync(fd, b, 0, 12, 0); } finally { fs.closeSync(fd); }
  return zip ? b[0] === 0x50 && b[1] === 0x4b : b.toString("latin1", 4, 8) === "ftyp";
}

export async function downloadRow(page, round, id, key) {
  const dlToken = await takeDlLock(page, round, id);
  if (!dlToken) return { err: "받기 잠금을 3분 안에 못 잡음" };
  // 받기 대기(150초) · 저장이 길어져도 180초 주인 없는 잠금 청소에 뺏기지 않게 30초마다 잠금 시각을 새로 한다(GPT 6.2 Sol r2 GA6)
  const hb = setInterval(() => touchDlLock(dlToken), 30000);
  if (hb && typeof hb.unref === "function") hb.unref();
  try { return await downloadRowInner(page, round, id, key); } finally { clearInterval(hb); dropDlLock(dlToken); }
}

async function downloadRowInner(page, round, id, key) {
  const mk = await markRowButton(page, key, "다운로드");
  step(round, "받기 단추 " + id, mk);
  if (!mk.ok) return { err: "받기 단추 " + (mk.err || "") };
  await page.waitForTimeout(1000);
  const dlp = page.waitForEvent("download", { timeout: 150000 });
  dlp.catch(() => {});
  const 누른때 = Date.now();
  const 받은전 = new Set(downloadsMp4().map((f) => f.name));
  await page.click('[data-synk-dl="1"]', { label: "download " + id + " row" });
  await page.waitForTimeout(2500);
  const menu = await page.evaluate(() => [...document.querySelectorAll("[role=menuitem]")].filter((e) => e.getBoundingClientRect().width > 0).map((e) => (e.innerText || "").replace(/\s+/g, " ").trim()));
  if (menu.length) {
    step(round, "받기 메뉴 " + id, { menu });
    if (menu.filter((m) => /720p/.test(m)).length === 1) await page.click('css=[role=menuitem]:has-text("720p")', { label: "choose 720p original" });
    else { await page.keyboard.press("Escape"); return { err: "메뉴에서 720p를 하나로 못 고름", menu }; }
  }
  // 11-25: 받기 사건이 안 오고 파일이 사용자 다운로드 폴더로 바로 떨어진 때가 있다(waitForEvent는 150초를 넘겨도 끝나지 않았다).
  // 사건과 다운로드 폴더를 함께 본다 — 누른 뒤 새로 생겨 크기가 멈춘 mp4가 하나면 그것을 옮긴다(받기 잠금이 다른 Flow 받기와 겹치지 않게 지킨다).
  const 폴더판 = async () => {
    for (let i = 0; i < 75; i += 1) {
      await page.waitForTimeout(2000);
      const 새 = downloadsMp4().filter((f) => !받은전.has(f.name) && f.mtime >= 누른때 - 2000);
      if (새.length === 1) {
        const a = 새[0].size;
        await page.waitForTimeout(1500);
        const b = (downloadsMp4().find((f) => f.name === 새[0].name) || {}).size;
        if (a > 100000 && a === b) return { 폴더: 새[0] };
      } else if (새.length > 1) return { 여럿: 새.map((f) => f.name) };
    }
    return null;
  };
  const 먼저 = await Promise.race([dlp.then((d) => ({ d })).catch(() => null), 폴더판()]);
  if (먼저 && 먼저.여럿) return { err: "다운로드 폴더에 새 mp4가 여럿 — 어느 것이 이 판인지 모름", files: 먼저.여럿 };
  if (먼저 && 먼저.폴더) {
    const f = 먼저.폴더;
    let dest = OUT + id + "_a.mp4";
    for (const L of 판글자) { if (!fs.existsSync(dest)) break; dest = OUT + id + "_" + L + ".mp4"; }
    if (fs.existsSync(dest)) return { err: "이미 있는 파일 " + dest, name: f.name };
    fs.copyFileSync(f.path, dest);
    if (!magicOk(dest, false)) { fs.unlinkSync(dest); return { err: "다운로드 폴더 파일 머리가 mp4가 아님", name: f.name }; }
    try { fs.unlinkSync(f.path); } catch {}
    step(round, "다운로드 폴더에서 옮김 " + id, { name: f.name });
    return { name: f.name, dest, size: fs.statSync(dest).size, zip: false };
  }
  if (!먼저 || !먼저.d) return { err: "받기 사건도 다운로드 폴더 파일도 없음(150초)" };
  const d = 먼저.d;
  const name = d.suggestedFilename();
  const zip = /\.zip$/i.test(name);
  let dest = zip ? FLOW + "zip/" + id + "_줄.zip" : OUT + id + "_a.mp4";
  for (const L of 판글자) { if (zip || !fs.existsSync(dest)) break; dest = OUT + id + "_" + L + ".mp4"; }   // 11-23: 세 번째 판부터 _c · _d
  if (fs.existsSync(dest)) return { err: "이미 있는 파일 " + dest, name };
  await d.saveAs(dest);
  if (!magicOk(dest, zip)) {
    const bad = FLOW + "zip/_섞임_" + id + "_" + Date.now() + "_" + name;
    fs.renameSync(dest, bad);
    return { err: "받은 파일 머리가 " + (zip ? "zip" : "mp4") + "가 아님 — 다른 받기와 섞였을 수 있음", name, bad };
  }
  return { name, dest, size: fs.statSync(dest).size, zip };
}

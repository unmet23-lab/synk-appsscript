/*
 * shortform-maclock: 가게 숏폼 내보내기 전용 macOS 커널 불변 잠금 도우미(순수 C99, libSystem만 링크).
 *
 * Windows의 solio-shortform-winlock.cjs(FILE_SHARE_READ 배타 핸들)와 같은 바깥 약속을 macOS에서 지킨다.
 *  - 부모 폴더를 O_DIRECTORY | O_NOFOLLOW로 열어 두고, 그 핸들 기준 openat(O_CREAT | O_EXCL | O_NOFOLLOW)으로만 만든다
 *    (덮어쓰기 · 심볼릭 링크 따라가기 없음).
 *  - 내용을 다 쓰고 F_FULLFSYNC로 내린 뒤 fchflags(UF_IMMUTABLE)로 커널 불변 플래그를 건다. 그때부터 닫을 때까지
 *    다른 프로세스(같은 사용자 포함)는 그 파일을 쓰기로 열거나 지우거나 이름을 바꾸지 못한다(EPERM).
 *    열린 같은 핸들에서 다시 읽어 SHA-256을 대조한 다음, 닫을 때 원래 플래그로 되돌린다.
 *  - 잠근 직후의 (dev, ino, size, mtime, ctime)을 기억해 두고, 다시 읽기 앞뒤 · verifyLocked · 닫기 직전에 대조한다.
 *    누가 chflags(0)로 잠금을 풀었다가 되걸면 ctime이 되돌릴 수 없게 바뀌므로 LOCK_BROKEN으로 알린다.
 *  - 부모 폴더는 / 부터 한 성분씩 openat(O_DIRECTORY | O_NOFOLLOW)으로 내려가 연다(중간 링크 거절 · 경로 바꿔치기 차단).
 *  - 불변 플래그를 볼륨이 지원하지 않거나 실제로 걸리지 않으면 EXPORT_VOLUME_UNSUPPORTED로 멈춘다(fail-closed).
 *    도우미 자체를 쓸 수 없는 환경(비 macOS · 도우미 누락 · 변조)은 부르는 쪽이 EXPORT_LOCK_UNSUPPORTED로 따로 알린다.
 *  - isImmutable은 읽기 전용 재조회다. 부모 폴더 핸들 기준 fstatat(AT_SYMLINK_NOFOLLOW)으로만 보고 파일을 열거나 바꾸지 않는다.
 *  - 파일을 지우는 호출은 이 도우미에 하나도 없다. 크래시로 남은 불변 플래그는 clearImmutable이
 *    (dev, ino, ctimeSec, ctimeNsec) 네 항목이 모두 있고 정확히 같은 일반 파일에서만 푼다(하나라도 없으면 EINVAL).
 *
 * 줄 약속(탭 구분): 시작하면 {"ready":true}. 요청 「번호\t명령[\t인자...]」 → 답 「번호\t{json}」.
 * 경로 · 파일명 · 바이트는 base64로만 받는다. 입력이 닫히거나 SIGTERM · SIGINT · SIGHUP를 받으면
 * 걸어 둔 불변 플래그 가운데 잠근 그대로인 것만 풀고(누가 풀었다 다시 건 잠금은 건드리지 않는다) 핸들을 닫은 뒤 끝난다.
 * create는 커널이 확정한 새 파일의 실제 경로(F_GETPATH)를 finalPath로 함께 돌려준다.
 *
 * 빌드: clang -O2 -Wall -Wextra -Werror -mmacosx-version-min=12.0 -arch <arm64|x86_64> -o shortform-maclock shortform-maclock.c
 */
#include <stdio.h>
#include <stdlib.h>
#include <stdint.h>
#include <stdbool.h>
#include <string.h>
#include <errno.h>
#include <fcntl.h>
#include <unistd.h>
#include <signal.h>
#include <sys/stat.h>
#include <sys/file.h>
#include <sys/param.h>
#include <sys/attr.h>
#include <sys/mount.h>
#include <CommonCrypto/CommonDigest.h>

#define MAX_HANDLES 256
#define MAX_DATA_BYTES ((size_t)32 << 20)
/* base64(32MiB) = 44,739,244자 + 번호 · 명령 · 핸들 칸 여유 */
#define MAX_LINE_BYTES ((size_t)45 << 20)
#define READ_CHUNK ((size_t)1 << 20)
#define IO_CHUNK 65536
/* lock_immutable의 「볼륨이 불변 플래그를 지원하지 않음」. 성공은 0, 그 밖의 실패는 양수 errno라 EPERM(1)과 겹치지 않는다 */
#define LOCK_UNSUPPORTED (-1)
/* release_slot: 잠근 뒤 누가 풀었거나 다시 걸어 둔 잠금(사용자의 새 잠금일 수 있어 건드리지 않았다) */
#define RELEASE_LOCK_BROKEN (-2)

/* 잠근 직후 스냅샷의 시각 칸(macOS: st_mtimespec · st_ctimespec, 그 밖의 컴파일 확인용: st_mtim · st_ctim) */
#ifdef __APPLE__
#define SF_MTIME(s) ((s).st_mtimespec)
#define SF_CTIME(s) ((s).st_ctimespec)
#else
#define SF_MTIME(s) ((s).st_mtim)
#define SF_CTIME(s) ((s).st_ctim)
#endif

typedef struct {
  volatile int used;
  volatile int fd;
  int id;
  int is_dir;
  volatile int immutable_locked;
  volatile uint32_t orig_flags;
  /* UF_IMMUTABLE을 건 직후의 불변 스냅샷(외부 해제 · 변조 탐지용) */
  dev_t locked_dev;
  ino_t locked_ino;
  off_t locked_size;
  nlink_t locked_nlink;
  struct timespec locked_mtime;
  struct timespec locked_ctime;
} handle_t;

static handle_t handles[MAX_HANDLES];
static int next_id = 1;

static bool same_timespec(struct timespec a, struct timespec b) {
  return a.tv_sec == b.tv_sec && a.tv_nsec == b.tv_nsec;
}
/* 잠근 뒤 아무도 불변 플래그를 풀거나(chflags(0)은 ctime을 되돌릴 수 없게 바꾼다) 파일을 바꾸지 않았는지 */
static bool verify_immutable_intact(const handle_t *h) {
  struct stat st;
  if (!h->immutable_locked) return false;
  if (fstat(h->fd, &st) != 0) return false;
  if ((st.st_flags & UF_IMMUTABLE) == 0) return false;
  /* 잠근 직후의 링크 수와 정확히 같아야 한다(지워졌거나 하드 링크가 더해지고 빠졌으면 다른 상태다) */
  if (st.st_nlink != h->locked_nlink) return false;
  if (st.st_dev != h->locked_dev || st.st_ino != h->locked_ino || st.st_size != h->locked_size) return false;
  if (!same_timespec(SF_MTIME(st), h->locked_mtime)) return false;
  if (!same_timespec(SF_CTIME(st), h->locked_ctime)) return false;
  return true;
}
/* 핸들을 닫고 자리를 비운다. close 실패 errno(성공이면 0)를 돌려준다 */
static int close_slot(handle_t *h) {
  int cerr = (close(h->fd) != 0) ? (errno ? errno : EIO) : 0;
  h->immutable_locked = 0;
  h->used = 0;
  return cerr;
}
/* ── 불변 플래그 풀기 · 닫기(신호 처리기에서도 부르므로 시스템 호출만 쓴다) ──
   0: 정상 해제(또는 잠그지 않은 핸들)와 정상 닫기. RELEASE_LOCK_BROKEN: 잠근 뒤 누가 풀었거나 다시 걸어
   (사용자가 Finder에서 다시 건 잠금일 수 있어) fchflags를 부르지 않고 닫기만 했다. 양수: fchflags 해제 또는 close 실패 errno.
   실패해도 핸들은 닫고 자리를 비운다 */
static int release_slot(handle_t *h) {
  if (!h->used) return 0;
  int e = 0;
  if (h->immutable_locked) {
    if (!verify_immutable_intact(h)) e = RELEASE_LOCK_BROKEN;
    else if (fchflags(h->fd, h->orig_flags & ~(uint32_t)UF_IMMUTABLE) != 0) e = errno ? errno : EIO;
  }
  int cerr = close_slot(h);
  if (e == 0 && cerr != 0) e = cerr;
  return e;
}
/* 신호 처리기 · 입력 끝 · closeAll: 최선을 다해 모두 풀고 닫는다. 풀지 못한 핸들 수를 돌려준다(closeAll만 답에 싣는다) */
static int release_all(void) {
  int failed = 0;
  for (int i = 0; i < MAX_HANDLES; i++) if (release_slot(&handles[i]) != 0) failed++;
  return failed;
}
static void on_signal(int sig) {
  (void)sig;
  (void)release_all();
  _exit(0);
}

/* ── base64 ── */
static const char B64[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
static int b64val(unsigned char c) {
  if (c >= 'A' && c <= 'Z') return c - 'A';
  if (c >= 'a' && c <= 'z') return c - 'a' + 26;
  if (c >= '0' && c <= '9') return c - '0' + 52;
  if (c == '+') return 62;
  if (c == '/') return 63;
  return -1;
}
/* 성공하면 새로 잡은 버퍼(끝에 NUL 하나 더)와 길이를 돌려준다. 모양이 틀리거나 max를 넘으면 NULL */
static unsigned char *b64decode(const char *in, size_t n, size_t max, size_t *out_len) {
  if (n % 4 != 0) return NULL;
  size_t pad = 0;
  if (n >= 1 && in[n - 1] == '=') pad++;
  if (n >= 2 && in[n - 2] == '=') pad++;
  size_t len = n / 4 * 3 - pad;
  if (len > max) return NULL;
  unsigned char *out = malloc(len + 1);
  if (!out) return NULL;
  size_t o = 0;
  for (size_t i = 0; i < n; i += 4) {
    int v[4];
    for (int k = 0; k < 4; k++) {
      unsigned char c = (unsigned char)in[i + (size_t)k];
      if (c == '=' && i + 4 == n && (size_t)k >= 4 - pad) { v[k] = 0; continue; }
      v[k] = b64val(c);
      if (v[k] < 0) { free(out); return NULL; }
    }
    uint32_t t = ((uint32_t)v[0] << 18) | ((uint32_t)v[1] << 12) | ((uint32_t)v[2] << 6) | (uint32_t)v[3];
    if (o < len) out[o++] = (unsigned char)(t >> 16);
    if (o < len) out[o++] = (unsigned char)(t >> 8);
    if (o < len) out[o++] = (unsigned char)t;
  }
  out[len] = 0;
  *out_len = len;
  return out;
}
static char *b64encode(const unsigned char *in, size_t n) {
  size_t len = (n + 2) / 3 * 4;
  char *out = malloc(len + 1);
  if (!out) return NULL;
  size_t o = 0;
  for (size_t i = 0; i < n; i += 3) {
    uint32_t t = (uint32_t)in[i] << 16;
    if (i + 1 < n) t |= (uint32_t)in[i + 1] << 8;
    if (i + 2 < n) t |= (uint32_t)in[i + 2];
    out[o++] = B64[(t >> 18) & 63];
    out[o++] = B64[(t >> 12) & 63];
    out[o++] = i + 1 < n ? B64[(t >> 6) & 63] : '=';
    out[o++] = i + 2 < n ? B64[t & 63] : '=';
  }
  out[o] = 0;
  return out;
}

/* ── 답 쓰기 ── */
static char seqbuf[32];
static void reply(const char *json) {
  if (fprintf(stdout, "%s\t%s\n", seqbuf, json) < 0 || fflush(stdout) != 0) {
    (void)release_all();
    _exit(0);
  }
}
static void reply_err(const char *code) {
  char buf[96];
  snprintf(buf, sizeof buf, "{\"ok\":false,\"code\":\"%s\"}", code);
  reply(buf);
}
static const char *errno_code(int e) {
  switch (e) {
    case ENOENT: return "ENOENT";
    case EACCES: return "EACCES";
    case EPERM: return "EPERM";
    case EEXIST: return "EEXIST";
    case ELOOP: return "ELOOP";
    case ENOTDIR: return "ENOTDIR";
    case EISDIR: return "EISDIR";
    case EROFS: return "EROFS";
    case ENOSPC: return "ENOSPC";
#ifdef EDQUOT
    case EDQUOT: return "ENOSPC";
#endif
    case EBUSY: return "EBUSY";
    case ENAMETOOLONG: return "ENAMETOOLONG";
    case EINVAL: return "EINVAL";
    case EBADF: return "EBADF";
    case EMFILE: return "EMFILE";
    default: return "EIO";
  }
}

/* ── 핸들 표 ── */
static handle_t *find_handle(const char *s) {
  if (!s || !*s) return NULL;
  long v = 0;
  for (const char *p = s; *p; p++) {
    if (*p < '0' || *p > '9') return NULL;
    v = v * 10 + (*p - '0');
    if (v > 1000000000L) return NULL;
  }
  for (int i = 0; i < MAX_HANDLES; i++) if (handles[i].used && handles[i].id == (int)v) return &handles[i];
  return NULL;
}
/* 번호는 한 워커 안에서 다시 쓰지 않는다(닫힌 번호가 다른 파일을 가리키지 않게) */
static handle_t *keep_handle(int fd, int is_dir) {
  for (int i = 0; i < MAX_HANDLES; i++) {
    if (!handles[i].used) {
      handles[i].fd = fd;
      handles[i].id = next_id++;
      handles[i].is_dir = is_dir;
      handles[i].immutable_locked = 0;
      handles[i].orig_flags = 0;
      handles[i].locked_dev = 0;
      handles[i].locked_ino = 0;
      handles[i].locked_size = 0;
      handles[i].locked_nlink = 0;
      memset(&handles[i].locked_mtime, 0, sizeof handles[i].locked_mtime);
      memset(&handles[i].locked_ctime, 0, sizeof handles[i].locked_ctime);
      handles[i].used = 1;
      return &handles[i];
    }
  }
  return NULL;
}

/* 핸들 표에 빈자리가 있는지(파일을 만들기 전에 본다: 만든 뒤에 자리가 없으면 0바이트 고아 파일이 남는다) */
static bool has_free_handle(void) {
  for (int i = 0; i < MAX_HANDLES; i++) if (!handles[i].used) return true;
  return false;
}

/* ── 경로 ── */
static bool parse_u64(const char *s, uint64_t *out) {
  if (!s || !*s || strlen(s) > 20) return false;
  uint64_t v = 0;
  for (const char *p = s; *p; p++) {
    if (*p < '0' || *p > '9') return false;
    uint64_t d = (uint64_t)(*p - '0');
    if (v > (UINT64_MAX - d) / 10) return false;
    v = v * 10 + d;
  }
  *out = v;
  return true;
}
/* 부호 있는 십진수(-? 숫자 1..19자). ctime 대조에 쓴다 */
static bool parse_i64(const char *s, long long *out) {
  if (!s || !*s) return false;
  bool neg = *s == '-';
  const char *p = neg ? s + 1 : s;
  if (!*p || strlen(p) > 19) return false;
  uint64_t v = 0;
  for (; *p; p++) {
    if (*p < '0' || *p > '9') return false;
    v = v * 10 + (uint64_t)(*p - '0');
  }
  if (v > (uint64_t)INT64_MAX) return false;
  *out = neg ? -(long long)v : (long long)v;
  return true;
}
/* 절대 경로 · NUL 없음 · MAXPATHLEN 안쪽인지 */
static char *decode_abs_path(const char *b64, size_t *len_out) {
  size_t len = 0;
  unsigned char *p = b64decode(b64, strlen(b64), MAXPATHLEN - 1, &len);
  if (!p) return NULL;
  if (len == 0 || p[0] != '/' || memchr(p, 0, len) != NULL) { free(p); return NULL; }
  if (len_out) *len_out = len;
  return (char *)p;
}
/* macOS 시스템 뿌리 링크(/tmp · /var · /etc → /private/...)만 실경로로 바꾼다 */
static void normalize_root_link(const char *in, char *out, size_t cap) {
  static const char *roots[] = {"/tmp", "/var", "/etc"};
  for (size_t i = 0; i < sizeof roots / sizeof roots[0]; i++) {
    size_t n = strlen(roots[i]);
    if (strncmp(in, roots[i], n) == 0 && (in[n] == 0 || in[n] == '/')) {
      snprintf(out, cap, "/private%s", in);
      return;
    }
  }
  snprintf(out, cap, "%s", in);
}
/* 경로 자신과 모든 조상(/ 제외) 가운데 심볼릭 링크가 있거나 lstat을 못 하면 true */
static bool any_link(const char *start) {
  char cur[MAXPATHLEN * 2];
  normalize_root_link(start, cur, sizeof cur);
  size_t n = strlen(cur);
  while (n > 1 && cur[n - 1] == '/') cur[--n] = 0;
  while (n > 1) {
    struct stat st;
    if (lstat(cur, &st) != 0) return true;
    if (S_ISLNK(st.st_mode)) return true;
    char *slash = strrchr(cur, '/');
    if (!slash) return true;
    if (slash == cur) break;
    *slash = 0;
    n = strlen(cur);
  }
  return false;
}
/* 단일 파일명: 1..255바이트, . · .. 금지, / \ : 제어문자 금지, 끝 점 · 공백 금지 */
static bool valid_leaf(const unsigned char *s, size_t n) {
  if (n == 0 || n > 255) return false;
  if ((n == 1 && s[0] == '.') || (n == 2 && s[0] == '.' && s[1] == '.')) return false;
  for (size_t i = 0; i < n; i++) {
    unsigned char c = s[i];
    if (c < 0x20 || c == '/' || c == '\\' || c == ':') return false;
  }
  if (s[n - 1] == '.' || s[n - 1] == ' ') return false;
  return true;
}

/* ── 볼륨이 불변 플래그를 지원하지 않는다고 밝히면 true(모르면 false: 실제 fchflags 재확인이 최종 판정) ── */
typedef struct {
  uint32_t length;
  vol_capabilities_attr_t caps;
} __attribute__((aligned(4), packed)) volbuf_t;
static bool volume_refuses_immutable(int fd) {
#ifdef VOL_CAP_FMT_NO_IMMUTABLE_FILES
  struct attrlist al;
  volbuf_t vb;
  memset(&al, 0, sizeof al);
  memset(&vb, 0, sizeof vb);
  al.bitmapcount = ATTR_BIT_MAP_COUNT;
  al.volattr = ATTR_VOL_INFO | ATTR_VOL_CAPABILITIES;
  int r = fgetattrlist(fd, &al, &vb, sizeof vb, 0);
  if (r != 0) {
    /* 볼륨 속성을 뿌리에서만 주는 파일 시스템: 그 볼륨의 마운트 지점에서 다시 묻는다 */
    struct statfs sfs;
    if (fstatfs(fd, &sfs) != 0) return false;
    memset(&vb, 0, sizeof vb);
    if (getattrlist(sfs.f_mntonname, &al, &vb, sizeof vb, 0) != 0) return false;
  }
  if ((vb.caps.valid[VOL_CAPABILITIES_FORMAT] & VOL_CAP_FMT_NO_IMMUTABLE_FILES) &&
      (vb.caps.capabilities[VOL_CAPABILITIES_FORMAT] & VOL_CAP_FMT_NO_IMMUTABLE_FILES)) return true;
  return false;
#else
  (void)fd;
  return false;
#endif
}

/* ── 쓰기 · 내리기 · 잠그기 ── */
static int write_all(int fd, const unsigned char *p, size_t n) {
  size_t off = 0;
  while (off < n) {
    size_t want = n - off;
    if (want > IO_CHUNK) want = IO_CHUNK;
    ssize_t w = write(fd, p + off, want);
    if (w < 0) { if (errno == EINTR) continue; return errno; }
    if (w == 0) return EIO;
    off += (size_t)w;
  }
  return 0;
}
static int full_sync(int fd) {
  if (fcntl(fd, F_FULLFSYNC) == 0) return 0;
  int e = errno;
  if (e == ENOTSUP || e == EINVAL || e == ENOTTY) return fsync(fd) == 0 ? 0 : errno;
  return e;
}
/* 신호를 막은 채 부른다: 0: 잠금, LOCK_UNSUPPORTED: 지원 안 함, 양수: errno */
static int lock_immutable_masked(handle_t *h) {
  struct stat st, st2;
  memset(&st2, 0, sizeof st2);
  if (fstat(h->fd, &st) != 0) return errno ? errno : EIO;
  uint32_t orig = (uint32_t)st.st_flags;
  /* 우리가 잠그기 전에 이미 걸려 있는 불변 플래그는 사용자가 건 잠금(Finder)이다. 도우미 소유로 적지 않고 멈춘다(닫을 때 풀지 않는다) */
  if ((orig & (uint32_t)UF_IMMUTABLE) != 0) return EPERM;
  if (fchflags(h->fd, orig | (uint32_t)UF_IMMUTABLE) != 0) {
    int e = errno;
    if (e == ENOTSUP || e == EOPNOTSUPP || e == EINVAL) return LOCK_UNSUPPORTED;
    return e ? e : EIO;
  }
  /* 걸렸다고 보고 바로 기억해 둔다. 신호는 막혀 있으므로 fchflags와 이 기록 사이에 처리기가 끼어들어 플래그를 남긴 채 끝나지 않는다.
     스냅샷을 얻지 못하면 방금 건 잠금을 그 자리에서 되돌린다(스냅샷 없는 잠금은 닫기 · 신호 처리기가 「깨진 잠금」으로 보고 풀지 않는다) */
  h->orig_flags = orig;
  h->immutable_locked = 1;
  if (fstat(h->fd, &st2) != 0) {
    int e = errno ? errno : EIO;
    if (fchflags(h->fd, orig) == 0) h->immutable_locked = 0;
    return e;
  }
  if ((st2.st_flags & UF_IMMUTABLE) == 0) { h->immutable_locked = 0; return LOCK_UNSUPPORTED; }
  /* 잠근 직후의 불변 스냅샷 */
  h->locked_dev = st2.st_dev;
  h->locked_ino = st2.st_ino;
  h->locked_size = st2.st_size;
  h->locked_nlink = st2.st_nlink;
  h->locked_mtime = SF_MTIME(st2);
  h->locked_ctime = SF_CTIME(st2);
  /* 보조 권고 잠금. 주 잠금은 이미 걸린 커널 UF_IMMUTABLE이다: 지원하지 않는 볼륨과, Spotlight · QuickLook이 잠깐 쥔
     LOCK_SH(EWOULDBLOCK · EAGAIN)는 넘어간다. 그 밖의 실패는 방금 건 불변 플래그를 되돌린 뒤에 알린다(고아 잠금을 남기지 않는다.
     되돌리지 못하면 immutable_locked를 그대로 두어 닫기 · 신호 처리기가 다시 푼다) */
  if (flock(h->fd, LOCK_EX | LOCK_NB) != 0) {
    int e = errno ? errno : EIO;
    if (e != ENOTSUP && e != EOPNOTSUPP && e != EWOULDBLOCK && e != EAGAIN) {
      if (verify_immutable_intact(h) && fchflags(h->fd, orig) == 0) h->immutable_locked = 0;
      return e;
    }
  }
  return 0;
}
static int lock_immutable(handle_t *h) {
  sigset_t mask, old;
  sigemptyset(&mask);
  sigaddset(&mask, SIGTERM);
  sigaddset(&mask, SIGINT);
  sigaddset(&mask, SIGHUP);
  if (sigprocmask(SIG_BLOCK, &mask, &old) != 0) return errno;
  int r = lock_immutable_masked(h);
  int saved = errno;
  (void)sigprocmask(SIG_SETMASK, &old, NULL);
  errno = saved;
  return r;
}
static void finish_write(handle_t *h) {
  int e = full_sync(h->fd);
  if (e) { reply_err(errno_code(e)); return; }
  e = lock_immutable(h);
  /* 볼륨 미지원(LOCK_UNSUPPORTED = -1 → EXPORT_VOLUME_UNSUPPORTED)과 실제 errno(EPERM = 1 포함)를 섞지 않는다 */
  if (e == LOCK_UNSUPPORTED) { reply_err("EXPORT_VOLUME_UNSUPPORTED"); return; }
  else if (e > 0) { reply_err(errno_code(e)); return; }
  else if (e != 0) { reply_err("EIO"); return; }
  /* 잠근 직후의 ctime을 함께 돌려준다(저널에 적어 두면 크래시 복구가 사용자가 다시 건 잠금을 풀지 않는다) */
  char out[128];
  snprintf(out, sizeof out, "{\"ok\":true,\"ctimeSec\":\"%lld\",\"ctimeNsec\":\"%lld\"}",
           (long long)h->locked_ctime.tv_sec, (long long)h->locked_ctime.tv_nsec);
  reply(out);
}
static handle_t *writable_handle(const char *id) {
  handle_t *h = find_handle(id);
  if (!h) { reply_err("EBADF"); return NULL; }
  if (h->is_dir || h->immutable_locked) { reply_err("EBADF"); return NULL; }
  return h;
}

/* ── 명령 ── */
/* 정규화한 절대 경로를 / 부터 한 성분씩 openat(O_DIRECTORY | O_NOFOLLOW)으로 내려간다.
   중간 · 마지막 성분이 심볼릭 링크면 ELOOP(검사한 뒤 바뀌는 TOCTOU 없음), . · ..는 EINVAL. 실패하면 -1과 *err */
static int open_dir_nofollow(const char *norm, int *err) {
  int cur = open("/", O_RDONLY | O_DIRECTORY | O_CLOEXEC);
  if (cur < 0) { *err = errno; return -1; }
  const char *p = norm;
  char seg[MAXPATHLEN];
  while (*p) {
    while (*p == '/') p++;
    if (!*p) break;
    const char *q = p;
    while (*q && *q != '/') q++;
    size_t len = (size_t)(q - p);
    if (len >= sizeof seg) { close(cur); *err = ENAMETOOLONG; return -1; }
    memcpy(seg, p, len);
    seg[len] = 0;
    p = q;
    if ((len == 1 && seg[0] == '.') || (len == 2 && seg[0] == '.' && seg[1] == '.')) { close(cur); *err = EINVAL; return -1; }
    int next = openat(cur, seg, O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
    if (next < 0) {
      int e = errno;
      /* O_DIRECTORY | O_NOFOLLOW가 심볼릭 링크에서 ENOTDIR로 답하는 경우도 링크(ELOOP)로 알린다 */
      struct stat lst;
      if (e == ENOTDIR && fstatat(cur, seg, &lst, AT_SYMLINK_NOFOLLOW) == 0 && S_ISLNK(lst.st_mode)) e = ELOOP;
      close(cur);
      *err = e;
      return -1;
    }
    close(cur);
    cur = next;
  }
  return cur;
}
static void op_open_parent(char **a, int n) {
  if (n < 2) { reply_err("EINVAL"); return; }
  char *dir = decode_abs_path(a[1], NULL);
  if (!dir) { reply_err("EINVAL"); return; }
  /* 시스템 뿌리 링크(/tmp · /var · /etc)는 열기 전에 /private/...로 바꾼다(그 자체도 ELOOP 없이 열린다) */
  char norm[MAXPATHLEN * 2];
  normalize_root_link(dir, norm, sizeof norm);
  free(dir);
  if (strlen(norm) >= MAXPATHLEN) { reply_err("ENAMETOOLONG"); return; }
  int err = 0;
  int fd = open_dir_nofollow(norm, &err);
  if (fd < 0) { reply_err(errno_code(err)); return; }
  char fin[MAXPATHLEN];
  memset(fin, 0, sizeof fin);
  if (fcntl(fd, F_GETPATH, fin) != 0 || fin[0] != '/') { close(fd); reply_err("EIO"); return; }
  fin[MAXPATHLEN - 1] = 0;
  /* 이중 방어: 입력한 경로와 커널이 확정한 경로 둘 다의 모든 조상을 다시 본다(시스템 뿌리 링크만 허용) */
  bool reparse = any_link(norm) || any_link(fin);
  /* 고른 폴더의 볼륨이 불변 플래그를 지원하지 않는다고 밝히면 파일을 만들기 전에 멈춘다(EXPORT_VOLUME_UNSUPPORTED) */
  if (volume_refuses_immutable(fd)) { close(fd); reply_err("EXPORT_VOLUME_UNSUPPORTED"); return; }
  struct stat st;
  if (fstat(fd, &st) != 0) { int e = errno; close(fd); reply_err(errno_code(e)); return; }
  if (!S_ISDIR(st.st_mode)) { close(fd); reply_err("ENOTDIR"); return; }
  char *fb = b64encode((const unsigned char *)fin, strlen(fin));
  if (!fb) { close(fd); reply_err("EIO"); return; }
  handle_t *h = keep_handle(fd, 1);
  if (!h) { free(fb); close(fd); reply_err("EMFILE"); return; }
  size_t cap = strlen(fb) + 256;
  char *out = malloc(cap);
  if (!out) { free(fb); (void)release_slot(h); reply_err("EIO"); return; }
  snprintf(out, cap, "{\"ok\":true,\"handle\":%d,\"finalPath\":\"%s\",\"reparse\":%s,\"dev\":\"%llu\",\"ino\":\"%llu\"}",
           h->id, fb, reparse ? "true" : "false", (unsigned long long)(uint64_t)st.st_dev, (unsigned long long)(uint64_t)st.st_ino);
  free(fb);
  reply(out);
  free(out);
}
static void op_create(char **a, int n) {
  if (n < 3) { reply_err("EINVAL"); return; }
  handle_t *parent = find_handle(a[1]);
  if (!parent || !parent->is_dir) { reply_err("EBADF"); return; }
  size_t len = 0;
  unsigned char *leaf = b64decode(a[2], strlen(a[2]), 255, &len);
  if (!leaf) { reply_err("EINVAL"); return; }
  if (!valid_leaf(leaf, len)) { free(leaf); reply_err("EINVAL"); return; }
  /* 핸들 표가 찼으면 만들기 전에 멈춘다(만든 뒤에 자리가 없으면 0바이트 고아 파일만 남는다) */
  if (!has_free_handle()) { free(leaf); reply_err("EMFILE"); return; }
  int fd = openat(parent->fd, (const char *)leaf, O_RDWR | O_CREAT | O_EXCL | O_NOFOLLOW | O_CLOEXEC, 0644);
  int e = errno;
  free(leaf);
  if (fd < 0) { reply_err(errno_code(e)); return; }
  handle_t *h = keep_handle(fd, 0);
  /* 위에서 빈자리를 확인했으므로 오지 않는다. 그래도 만든 파일은 지우지 않는다(내보내기 쪽이 미완성 파일로 안내한다) */
  if (!h) { close(fd); reply_err("EMFILE"); return; }
  /* 커널이 확정한 새 파일의 실제 경로(부모 폴더가 Finder에서 이름이 바뀌었어도 지금 자리). 못 얻으면 칸을 빼고 답한다 */
  char created_path[MAXPATHLEN];
  memset(created_path, 0, sizeof created_path);
  char *fb = NULL;
  if (fcntl(fd, F_GETPATH, created_path) == 0 && created_path[0] == '/') {
    created_path[MAXPATHLEN - 1] = 0;
    fb = b64encode((const unsigned char *)created_path, strlen(created_path));
  }
  size_t cap = (fb ? strlen(fb) : 0) + 96;
  char *out = malloc(cap);
  if (!out) { free(fb); (void)release_slot(h); reply_err("EIO"); return; }
  if (fb) snprintf(out, cap, "{\"ok\":true,\"handle\":%d,\"finalPath\":\"%s\"}", h->id, fb);
  else snprintf(out, cap, "{\"ok\":true,\"handle\":%d}", h->id);
  free(fb);
  reply(out);
  free(out);
}
static void op_fstat(char **a, int n) {
  if (n < 2) { reply_err("EINVAL"); return; }
  handle_t *h = find_handle(a[1]);
  if (!h) { reply_err("EBADF"); return; }
  struct stat st;
  if (fstat(h->fd, &st) != 0) { reply_err(errno_code(errno)); return; }
  char out[160];
  snprintf(out, sizeof out, "{\"ok\":true,\"dev\":\"%llu\",\"ino\":\"%llu\",\"size\":\"%llu\"}",
           (unsigned long long)(uint64_t)st.st_dev, (unsigned long long)(uint64_t)st.st_ino, (unsigned long long)(uint64_t)st.st_size);
  reply(out);
}
static void op_write_file(char **a, int n) {
  if (n < 3) { reply_err("EINVAL"); return; }
  handle_t *h = writable_handle(a[1]);
  if (!h) return;
  char *src = decode_abs_path(a[2], NULL);
  if (!src) { reply_err("EINVAL"); return; }
  char norm[MAXPATHLEN * 2];
  normalize_root_link(src, norm, sizeof norm);
  free(src);
  char *slash = strrchr(norm, '/');
  if (strlen(norm) >= MAXPATHLEN) { reply_err("ENAMETOOLONG"); return; }
  if (!slash || !slash[1]) { reply_err("EINVAL"); return; }
  *slash = 0;
  int e = 0;
  int pfd = open_dir_nofollow(norm, &e);
  if (pfd < 0) { reply_err(errno_code(e)); return; }
  int sfd = openat(pfd, slash + 1, O_RDONLY | O_NOFOLLOW | O_CLOEXEC | O_NONBLOCK);
  e = errno;
  close(pfd);
  if (sfd < 0) { reply_err(errno_code(e)); return; }
  struct stat st;
  if (fstat(sfd, &st) != 0 || !S_ISREG(st.st_mode)) { close(sfd); reply_err("EINVAL"); return; }
  unsigned char *buf = malloc(IO_CHUNK);
  if (!buf) { close(sfd); reply_err("EIO"); return; }
  for (;;) {
    ssize_t r = read(sfd, buf, IO_CHUNK);
    if (r < 0) { if (errno == EINTR) continue; e = errno; free(buf); close(sfd); reply_err(errno_code(e)); return; }
    if (r == 0) break;
    e = write_all(h->fd, buf, (size_t)r);
    if (e) { free(buf); close(sfd); reply_err(errno_code(e)); return; }
  }
  free(buf);
  close(sfd);
  finish_write(h);
}
static void op_write_bytes(char **a, int n) {
  if (n < 3) { reply_err("EINVAL"); return; }
  handle_t *h = writable_handle(a[1]);
  if (!h) return;
  size_t len = 0;
  unsigned char *data = b64decode(a[2], strlen(a[2]), MAX_DATA_BYTES, &len);
  if (!data) { reply_err("EINVAL"); return; }
  int e = write_all(h->fd, data, len);
  free(data);
  if (e) { reply_err(errno_code(e)); return; }
  finish_write(h);
}
#ifdef __clang__
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
#endif
static void op_read_sha(char **a, int n) {
  if (n < 2) { reply_err("EINVAL"); return; }
  handle_t *h = find_handle(a[1]);
  if (!h || h->is_dir) { reply_err("EBADF"); return; }
  /* 잠긴 핸들은 읽기 앞뒤로 잠금이 그대로인지 본다(풀렸다 다시 걸렸거나 바뀌었으면 LOCK_BROKEN) */
  if (h->immutable_locked && !verify_immutable_intact(h)) { reply_err("LOCK_BROKEN"); return; }
  if (lseek(h->fd, 0, SEEK_SET) != 0) { reply_err(errno_code(errno)); return; }
  unsigned char *buf = malloc(IO_CHUNK);
  if (!buf) { reply_err("EIO"); return; }
  CC_SHA256_CTX ctx;
  CC_SHA256_Init(&ctx);
  uint64_t total = 0;
  for (;;) {
    ssize_t r = read(h->fd, buf, IO_CHUNK);
    if (r < 0) { if (errno == EINTR) continue; int e = errno; free(buf); reply_err(errno_code(e)); return; }
    if (r == 0) break;
    CC_SHA256_Update(&ctx, buf, (CC_LONG)r);
    total += (uint64_t)r;
  }
  free(buf);
  unsigned char md[CC_SHA256_DIGEST_LENGTH];
  CC_SHA256_Final(md, &ctx);
  if (h->immutable_locked && !verify_immutable_intact(h)) { reply_err("LOCK_BROKEN"); return; }
  char hex[CC_SHA256_DIGEST_LENGTH * 2 + 1];
  for (int i = 0; i < CC_SHA256_DIGEST_LENGTH; i++) snprintf(hex + i * 2, 3, "%02x", md[i]);
  char out[192];
  snprintf(out, sizeof out, "{\"ok\":true,\"sha256\":\"%s\",\"size\":\"%llu\"}", hex, (unsigned long long)total);
  reply(out);
}
#ifdef __clang__
#pragma clang diagnostic pop
#endif
/* 잠금이 건 그대로인지 확인만 한다 */
static void op_verify_locked(char **a, int n) {
  if (n < 2) { reply_err("EINVAL"); return; }
  handle_t *h = find_handle(a[1]);
  if (!h || h->is_dir) { reply_err("EBADF"); return; }
  if (!h->immutable_locked || !verify_immutable_intact(h)) { reply_err("LOCK_BROKEN"); return; }
  reply("{\"ok\":true}");
}
/* 크래시 복구: (dev, ino)와 잠근 직후의 ctime(초 · 나노초)이 모두 정확히 같은 일반 파일의 불변 플래그만 푼다.
   파일은 절대 지우지 않는다. 인자 6개(seq 뒤 op, file, dev, ino, ctimeSec, ctimeNsec)가 모두 있어야 한다.
   사용자가 Finder에서 다시 잠그면 ctime이 바뀌므로 그 잠금은 건드리지 않는다(IDENTITY_MISMATCH).
   ctime 없이 (dev, ino)만으로 푸는 옛 경로는 없다(EINVAL).
   부모 폴더를 먼저 열어(중간 링크 거절) 그 핸들 기준으로 파일을 연다. ENOENT · IDENTITY_MISMATCH면 파일을 찾은 바로 그 부모 폴더의
   (dev, ino)를 parentDev · parentIno로 함께 답한다(부른 쪽이 나중에 경로로 다시 조회하지 않는다). 부모 폴더 자체가 없으면 두 칸이 없다 */
static void reply_not_cleared(int parent_fd, const char *reason) {
  struct stat pst;
  char out[192];
  if (parent_fd >= 0 && fstat(parent_fd, &pst) == 0) {
    snprintf(out, sizeof out, "{\"ok\":true,\"cleared\":false,\"reason\":\"%s\",\"parentDev\":\"%llu\",\"parentIno\":\"%llu\"}", reason,
             (unsigned long long)(uint64_t)pst.st_dev, (unsigned long long)(uint64_t)pst.st_ino);
  } else {
    snprintf(out, sizeof out, "{\"ok\":true,\"cleared\":false,\"reason\":\"%s\"}", reason);
  }
  reply(out);
}
static void op_clear_immutable(char **a, int n) {
  if (n < 6) { reply_err("EINVAL"); return; }
  uint64_t want_dev = 0, want_ino = 0;
  if (!parse_u64(a[2], &want_dev) || !parse_u64(a[3], &want_ino)) { reply_err("EINVAL"); return; }
  long long want_ctime_sec = 0, want_ctime_nsec = 0;
  if (!parse_i64(a[4], &want_ctime_sec) || !parse_i64(a[5], &want_ctime_nsec)) { reply_err("EINVAL"); return; }
  if (want_ctime_nsec < 0 || want_ctime_nsec > 999999999LL) { reply_err("EINVAL"); return; }
  char *file = decode_abs_path(a[1], NULL);
  if (!file) { reply_err("EINVAL"); return; }
  char norm[MAXPATHLEN * 2];
  normalize_root_link(file, norm, sizeof norm);
  free(file);
  if (strlen(norm) >= MAXPATHLEN) { reply_err("ENAMETOOLONG"); return; }
  /* 마지막 성분(파일 이름)과 부모 폴더로 나눈다. norm은 늘 '/'로 시작한다 */
  char *slash = strrchr(norm, '/');
  if (!slash) { reply_err("EINVAL"); return; }
  const char *leaf = slash + 1;
  if (*leaf == 0 || strcmp(leaf, ".") == 0 || strcmp(leaf, "..") == 0) { reply_err("EINVAL"); return; }
  *slash = 0;
  int e = 0;
  int parent_fd = open_dir_nofollow(norm, &e);
  if (parent_fd < 0) {
    if (e == ENOENT) { reply_not_cleared(-1, "ENOENT"); return; }
    reply_err(errno_code(e));
    return;
  }
  int fd = openat(parent_fd, leaf, O_RDONLY | O_NOFOLLOW | O_CLOEXEC | O_NONBLOCK);
  if (fd < 0) {
    e = errno;
    if (e == ENOENT) reply_not_cleared(parent_fd, "ENOENT");
    else reply_err(errno_code(e));
    close(parent_fd);
    return;
  }
  struct stat st;
  if (fstat(fd, &st) != 0) { e = errno; close(fd); close(parent_fd); reply_err(errno_code(e)); return; }
  if (!S_ISREG(st.st_mode) || (uint64_t)st.st_dev != want_dev || (uint64_t)st.st_ino != want_ino ||
      (long long)SF_CTIME(st).tv_sec != want_ctime_sec || (long long)SF_CTIME(st).tv_nsec != want_ctime_nsec) {
    reply_not_cleared(parent_fd, "IDENTITY_MISMATCH");
    close(fd);
    close(parent_fd);
    return;
  }
  close(parent_fd);
  if ((st.st_flags & UF_IMMUTABLE) == 0) { close(fd); reply("{\"ok\":true,\"cleared\":false}"); return; }
  if (fchflags(fd, (uint32_t)st.st_flags & ~(uint32_t)UF_IMMUTABLE) != 0) { e = errno; close(fd); reply_err(errno_code(e)); return; }
  close(fd);
  reply("{\"ok\":true,\"cleared\":true}");
}
/* 읽기 전용 재조회: (dev, ino)가 정확히 같은 일반 파일에 UF_IMMUTABLE이 아직 걸려 있는지 본다. 인자 4개(op, file, dev, ino).
   부모 폴더를 먼저 열어(중간 링크 거절) 그 핸들 기준 fstatat(AT_SYMLINK_NOFOLLOW)으로만 본다. 파일을 열지 않으므로
   FIFO에서 멈추거나 읽기 권한에 걸리지 않고, 플래그를 바꾸지 않는다. 마지막 성분이 심볼릭 링크면 ELOOP(링크 바꿔치기로 안내를 지우지 않는다).
   답 state: locked · unlocked · missing(파일 또는 부모 폴더 없음) · mismatch(다른 파일).
   파일이 없거나 다른 파일이면 그 부모 폴더의 (dev, ino)를 parentDev · parentIno로 함께 싣는다(부모 폴더 자체가 없으면 두 칸이 없다) */
static void reply_probe(int parent_fd, const char *state) {
  struct stat pst;
  char out[192];
  if (parent_fd >= 0 && fstat(parent_fd, &pst) == 0) {
    snprintf(out, sizeof out, "{\"ok\":true,\"state\":\"%s\",\"parentDev\":\"%llu\",\"parentIno\":\"%llu\"}", state,
             (unsigned long long)(uint64_t)pst.st_dev, (unsigned long long)(uint64_t)pst.st_ino);
  } else {
    snprintf(out, sizeof out, "{\"ok\":true,\"state\":\"%s\"}", state);
  }
  reply(out);
}
static void op_is_immutable(char **a, int n) {
  if (n != 4) { reply_err("EINVAL"); return; }
  uint64_t want_dev = 0, want_ino = 0;
  if (!parse_u64(a[2], &want_dev) || !parse_u64(a[3], &want_ino)) { reply_err("EINVAL"); return; }
  char *file = decode_abs_path(a[1], NULL);
  if (!file) { reply_err("EINVAL"); return; }
  char norm[MAXPATHLEN * 2];
  normalize_root_link(file, norm, sizeof norm);
  free(file);
  if (strlen(norm) >= MAXPATHLEN) { reply_err("ENAMETOOLONG"); return; }
  char *slash = strrchr(norm, '/');
  if (!slash) { reply_err("EINVAL"); return; }
  const char *leaf = slash + 1;
  if (!valid_leaf((const unsigned char *)leaf, strlen(leaf))) { reply_err("EINVAL"); return; }
  *slash = 0;
  int e = 0;
  int parent_fd = open_dir_nofollow(norm, &e);
  if (parent_fd < 0) {
    if (e == ENOENT) { reply("{\"ok\":true,\"state\":\"missing\"}"); return; }
    reply_err(errno_code(e));
    return;
  }
  struct stat st;
  if (fstatat(parent_fd, leaf, &st, AT_SYMLINK_NOFOLLOW) != 0) {
    e = errno;
    if (e == ENOENT) reply_probe(parent_fd, "missing");
    else reply_err(errno_code(e));
    close(parent_fd);
    return;
  }
  if (S_ISLNK(st.st_mode)) { close(parent_fd); reply_err("ELOOP"); return; }
  if (!S_ISREG(st.st_mode) || (uint64_t)st.st_dev != want_dev || (uint64_t)st.st_ino != want_ino) {
    reply_probe(parent_fd, "mismatch");
    close(parent_fd);
    return;
  }
  close(parent_fd);
  bool locked = (st.st_flags & UF_IMMUTABLE) != 0;
  reply(locked ? "{\"ok\":true,\"state\":\"locked\"}" : "{\"ok\":true,\"state\":\"unlocked\"}");
}
/* 닫기: 잠근 핸들은 풀기 전에 잠금이 그대로였는지 본다.
   깨진 잠금(누가 풀었거나 풀었다 다시 걸었다)은 fchflags를 부르지 않고(사용자가 Finder에서 다시 건 잠금을 벗기지 않는다) 닫기만 하고
   무엇보다 먼저 LOCK_BROKEN을 알린다. 풀기 실패 · 닫기 실패도 ok로 숨기지 않는다 */
static void op_close(char **a, int n) {
  if (n < 2) { reply_err("EINVAL"); return; }
  handle_t *h = find_handle(a[1]);
  if (!h) { reply("{\"ok\":true}"); return; }
  if (!h->immutable_locked) {
    int cerr = close_slot(h);
    if (cerr != 0) { reply_err(errno_code(cerr)); return; }
    reply("{\"ok\":true}");
    return;
  }
  bool intact = verify_immutable_intact(h);
  if (!intact) {
    (void)close_slot(h);
    reply_err("LOCK_BROKEN");
    return;
  }
  int e = (fchflags(h->fd, h->orig_flags & ~(uint32_t)UF_IMMUTABLE) != 0) ? (errno ? errno : EIO) : 0;
  int cerr = close_slot(h);
  if (e != 0) { reply_err(errno_code(e)); return; }
  if (cerr != 0) { reply_err(errno_code(cerr)); return; }
  reply("{\"ok\":true}");
}

static void dispatch(char *line) {
  char *a[6];
  int n = 0;
  char *p = line;
  a[n++] = p;
  while (n < 6 && (p = strchr(p, '\t')) != NULL) { *p++ = 0; a[n++] = p; }
  if (p && strchr(p, '\t')) { reply_err("EINVAL"); return; }
  const char *op = a[0];
  if (strcmp(op, "ping") == 0) reply("{\"ok\":true}");
  else if (strcmp(op, "openParent") == 0) op_open_parent(a, n);
  else if (strcmp(op, "create") == 0) op_create(a, n);
  else if (strcmp(op, "fstat") == 0) op_fstat(a, n);
  else if (strcmp(op, "writeFile") == 0) op_write_file(a, n);
  else if (strcmp(op, "writeBytes") == 0) op_write_bytes(a, n);
  else if (strcmp(op, "readSha") == 0) op_read_sha(a, n);
  else if (strcmp(op, "verifyLocked") == 0) op_verify_locked(a, n);
  else if (strcmp(op, "clearImmutable") == 0) op_clear_immutable(a, n);
  else if (strcmp(op, "isImmutable") == 0) op_is_immutable(a, n);
  else if (strcmp(op, "close") == 0) op_close(a, n);
  else if (strcmp(op, "closeAll") == 0) {
    int failed = release_all();
    if (failed == 0) reply("{\"ok\":true,\"failed\":0}");
    else {
      char out[96];
      snprintf(out, sizeof out, "{\"ok\":false,\"code\":\"EIO\",\"failed\":%d}", failed);
      reply(out);
    }
  }
  else reply_err("EINVAL");
}

/* 번호 칸: 숫자 1..20자만 받는다(답에 그대로 싣기 때문) */
static bool take_seq(const char *line, size_t len, size_t *cut) {
  const char *tab = memchr(line, '\t', len);
  if (!tab) return false;
  size_t n = (size_t)(tab - line);
  if (n == 0 || n > 20) return false;
  for (size_t i = 0; i < n; i++) if (line[i] < '0' || line[i] > '9') return false;
  memcpy(seqbuf, line, n);
  seqbuf[n] = 0;
  *cut = n;
  return true;
}

int main(void) {
  struct sigaction sa;
  memset(&sa, 0, sizeof sa);
  sa.sa_handler = on_signal;
  sigemptyset(&sa.sa_mask);
  sigaction(SIGTERM, &sa, NULL);
  sigaction(SIGINT, &sa, NULL);
  sigaction(SIGHUP, &sa, NULL);
  signal(SIGPIPE, SIG_IGN);

  if (fputs("{\"ready\":true}\n", stdout) < 0 || fflush(stdout) != 0) return 0;

  size_t cap = READ_CHUNK * 2, len = 0;
  char *in = malloc(cap);
  if (!in) { (void)release_all(); return 1; }
  bool discarding = false;
  size_t scan = 0;
  for (;;) {
    /* 버퍼 안의 완성된 줄을 모두 처리한다 */
    char *nl;
    while ((nl = memchr(in + scan, '\n', len - scan)) != NULL) {
      size_t llen = (size_t)(nl - in);
      if (discarding) {
        /* 너무 긴 줄의 나머지를 버리고, 앞에서 기억한 번호로 EINVAL을 답한다 */
        discarding = false;
        if (seqbuf[0]) reply_err("EINVAL");
      } else {
        *nl = 0;
        if (llen && in[llen - 1] == '\r') in[llen - 1] = 0;
        size_t cut = 0;
        if (take_seq(in, llen, &cut)) dispatch(in + cut + 1);
      }
      size_t rest = len - (llen + 1);
      memmove(in, nl + 1, rest);
      len = rest;
      scan = 0;
    }
    scan = len;
    if (!discarding && len > MAX_LINE_BYTES) {
      size_t cut = 0;
      if (!take_seq(in, len, &cut)) seqbuf[0] = 0;
      discarding = true;
    }
    if (discarding) { len = 0; scan = 0; }
    if (cap - len < READ_CHUNK) {
      size_t ncap = cap * 2;
      char *grown = realloc(in, ncap);
      if (!grown) { (void)release_all(); return 1; }
      in = grown;
      cap = ncap;
    }
    ssize_t r = read(STDIN_FILENO, in + len, cap - len);
    if (r < 0) { if (errno == EINTR) continue; break; }
    if (r == 0) break;
    len += (size_t)r;
  }
  /* 입력이 닫혔다: 걸어 둔 불변 플래그를 모두 풀고 닫는다 */
  (void)release_all();
  free(in);
  return 0;
}

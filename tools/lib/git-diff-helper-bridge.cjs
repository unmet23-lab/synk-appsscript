'use strict';

const { nativeResult, runNativeCommandSync } = require('./cortex-native-bridge.cjs');

// Input is one unified patch per path. Pass the actual blob size when
// available (binary patches often contain only a marker).
function classifyGitDiff({ files, largeBytes = 10 << 20 }, { env = process.env } = {}) {
  const size = n => {
    if (!Number.isSafeInteger(n) || n < 0) throw new RangeError('GIT_DIFF_INVALID');
    return n;
  };
  const payload = {
    largeBytes: size(largeBytes),
    files: files.map(({ path, patch = '', bytes = Buffer.byteLength(patch) }) => {
      if (typeof path !== 'string' || typeof patch !== 'string') throw new TypeError('GIT_DIFF_INVALID');
      return { path, patch, bytes: size(bytes) };
    }),
  };
  return nativeResult(runNativeCommandSync({
    cmd: 'git-diff-classify', checkCommand: true, payload, env,
    jsFallback: () => ({ files: payload.files.map(file => classifyPatch(file, largeBytes)) }),
  }));
}

function classifyPatch({ path, patch, bytes }, limit) {
  const hunks = [];
  let binary = false, added = 0, removed = 0, lf = 0, crlf = 0, noNewline = false;
  const lines = patch.split('\n');
  for (const [index, line] of lines.entries()) {
    const m = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (m) {
      const [, oldStart, oldLines = '1', newStart, newLines = '1'] = m;
      const values = [oldStart, oldLines, newStart, newLines].map(Number);
      if (!values.every(Number.isSafeInteger)) throw new RangeError('GIT_DIFF_INVALID');
      hunks.push({ oldStart: values[0], oldLines: values[1], newStart: values[2], newLines: values[3] });
    } else if (line.startsWith('Binary files ') || line === 'GIT binary patch') {
      binary = true;
    } else if (hunks.length) {
      if (line.startsWith('\\ No newline at end of file')) noNewline = true;
      if (line.startsWith('+')) added++;
      else if (line.startsWith('-')) removed++;
      else continue;
      if (lines[index + 1]?.startsWith('\\ No newline at end of file')) continue;
      if (line.endsWith('\r')) crlf++;
      else lf++;
    }
  }
  const eol = crlf ? (lf ? 'mixed' : 'crlf') : (lf ? 'lf' : 'none');
  return { path, bytes, large: bytes >= limit, binary, hunks, added, removed, eol, noNewline };
}

module.exports = { classifyGitDiff };

'use strict';

const path = require('node:path');

// Pin the file and every directory entry used by its absolute local path.
// Directory handles allow other readers and writers, but not a rename/removal.
// The executable allows only readers until the verified process has finished.
function withLockedExecutable(file, run) {
  const absolute = path.win32.resolve(file);
  const root = path.win32.parse(absolute).root;
  if (!/^[a-z]:\\$/i.test(root)) throw new Error('로컬 Windows 설치 경로가 필요합니다.');

  const { dlopen } = require('node:ffi');
  const kernel = dlopen(path.join(process.env.SystemRoot, 'System32', 'kernel32.dll'), {
    CreateFileW: { arguments: ['buffer', 'uint32', 'uint32', 'uint64', 'uint32', 'uint32', 'uint64'], return: 'int64' },
    GetFileInformationByHandle: { arguments: ['int64', 'buffer'], return: 'uint32' },
    CloseHandle: { arguments: ['int64'], return: 'uint32' },
  });
  const { CreateFileW, GetFileInformationByHandle, CloseHandle } = kernel.functions;
  const handles = [];
  try {
    let current = root;
    for (const part of absolute.slice(root.length).split('\\')) {
      current = path.join(current, part);
      const widePath = Buffer.from(path.toNamespacedPath(current) + '\0', 'utf16le');
      const shareRead = 1, shareWrite = 2;
      const share = current === absolute ? shareRead : shareRead | shareWrite;
      // FILE_READ_DATA | FILE_READ_ATTRIBUTES, OPEN_EXISTING, BACKUP_SEMANTICS | OPEN_REPARSE_POINT.
      const handle = CreateFileW(widePath, 0x81, share, 0n, 3, 0x02200000, 0n);
      if (handle === -1n) throw new Error('설치 경로에 공유 잠금을 얻지 못했습니다.');
      handles.push(handle);
    }

    // Check after acquiring the entire chain. A pinned child keeps each checked
    // directory nonempty, so NTFS cannot convert it into a reparse point.
    const info = Buffer.alloc(52); // BY_HANDLE_FILE_INFORMATION starts with dwFileAttributes.
    for (let i = 0; i < handles.length; i++) {
      if (!GetFileInformationByHandle(handles[i], info)) throw new Error('설치 경로를 확인할 수 없습니다.');
      const attributes = info.readUInt32LE(0);
      if ((attributes & 0x400) || Boolean(attributes & 0x10) !== (i < handles.length - 1)) {
        throw new Error('설치 경로에 링크 또는 잘못된 파일 유형이 있습니다.');
      }
    }
    return run();
  } finally {
    for (const handle of handles.reverse()) CloseHandle(handle);
    kernel.lib.close();
  }
}

module.exports = { withLockedExecutable };

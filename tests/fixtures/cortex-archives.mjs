import { crc32 } from 'node:zlib';

// 작은 ZIP을 메모리에서 만든다. 압축 데이터와 선언 크기를 분리해 거짓 크기도 시험한다.
export function zip(entries, comment = Buffer.alloc(0)) {
  const records = [], central = [];
  let offset = 0;
  for (const { name, raw = Buffer.alloc(0), packed = raw, crc = crc32(raw), size = raw.length,
    localName = name, localExtra = Buffer.alloc(0), extra = Buffer.alloc(0),
    flags = 0, localFlags = flags, method = 0, localMethod = method } of entries) {
    const n = Buffer.from(name), localBytes = Buffer.from(localName);
    const local = Buffer.alloc(30), cd = Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(localFlags, 6);
    local.writeUInt16LE(localMethod, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(size, 22);
    local.writeUInt16LE(n.length, 26);
    cd.writeUInt32LE(0x02014b50);
    local.copy(cd, 6, 4, 30);
    local.writeUInt16LE(localBytes.length, 26);
    local.writeUInt16LE(localExtra.length, 28);
    cd.writeUInt16LE(extra.length, 30);
    cd.writeUInt16LE(flags, 8);
    cd.writeUInt16LE(method, 10);
    cd.writeUInt32LE(offset, 42);
    records.push(local, localBytes, localExtra, packed);
    central.push(cd, n, extra);
    offset += local.length + localBytes.length + localExtra.length + packed.length;
  }
  const end = Buffer.alloc(22), directory = Buffer.concat(central);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(comment.length, 20);
  return Buffer.concat([...records, directory, end, comment]);
}

export function asar(files) {
  const json = Buffer.from(JSON.stringify({ files }));
  const header = Buffer.alloc(16 + Math.ceil(json.length / 4) * 4);
  header.writeUInt32LE(4);
  header.writeUInt32LE(header.length - 8, 4);
  header.writeUInt32LE(header.length - 12, 8);
  header.writeUInt32LE(json.length, 12);
  json.copy(header, 16);
  return header;
}

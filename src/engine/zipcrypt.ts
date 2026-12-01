// Password-protected ZIP: WinZip AES-256 (AE-2) and classic ZipCrypto — writer and reader.
// AES opens in 7-Zip, WinRAR, macOS Archive Utility, most Android file managers; ZipCrypto also opens in Windows Explorer.
import { ecb } from '@noble/ciphers/aes.js';
import { hmac } from '@noble/hashes/hmac.js';
import { sha1 } from '@noble/hashes/legacy.js';
import { pbkdf2 } from '@noble/hashes/pbkdf2.js';
import { deflateSync, inflateSync } from 'fflate';
import { latin1, ToolError, utf8, fromUtf8, type OutFile } from './bytes';
import { crc32, crcTable } from './png';

export type ZipEncryption = 'aes' | 'zipcrypto';

const rand = (n: number) => {
  const b = new Uint8Array(n);
  globalThis.crypto.getRandomValues(b);
  return b;
};

// ---------- ZipCrypto (PKWARE traditional) ----------
class ZipCrypto {
  private k0 = 0x12345678;
  private k1 = 0x23456789;
  private k2 = 0x34567890;
  private t = crcTable();
  constructor(password: Uint8Array) {
    for (const b of password) this.update(b);
  }
  private crc(c: number, b: number) {
    return (this.t[(c ^ b) & 0xff] ^ (c >>> 8)) >>> 0;
  }
  private update(b: number) {
    this.k0 = this.crc(this.k0, b);
    this.k1 = (this.k1 + (this.k0 & 0xff)) >>> 0;
    this.k1 = (Math.imul(this.k1, 134775813) + 1) >>> 0;
    this.k2 = this.crc(this.k2, this.k1 >>> 24);
  }
  private stream() {
    const t = (this.k2 | 2) & 0xffff;
    return (Math.imul(t, t ^ 1) >>> 8) & 0xff;
  }
  encrypt(data: Uint8Array) {
    const out = new Uint8Array(data.length);
    for (let i = 0; i < data.length; i++) {
      out[i] = data[i] ^ this.stream();
      this.update(data[i]);
    }
    return out;
  }
  decrypt(data: Uint8Array) {
    const out = new Uint8Array(data.length);
    for (let i = 0; i < data.length; i++) {
      out[i] = data[i] ^ this.stream();
      this.update(out[i]);
    }
    return out;
  }
}

// ---------- WinZip AES (AE-2): PBKDF2-SHA1 ×1000, AES-CTR with little-endian counter, HMAC-SHA1/80 ----------
function aesKeys(password: Uint8Array, salt: Uint8Array) {
  const d = pbkdf2(sha1, password, salt, { c: 1000, dkLen: 66 });
  return { enc: d.subarray(0, 32), mac: d.subarray(32, 64), verify: d.subarray(64, 66) };
}
function aesCtr(key: Uint8Array, data: Uint8Array) {
  const blocks = Math.ceil(data.length / 16);
  const counters = new Uint8Array(blocks * 16);
  for (let i = 0; i < blocks; i++) {
    let n = i + 1;
    for (let k = 0; n > 0 && k < 8; k++) {
      counters[i * 16 + k] = n & 0xff;
      n = Math.floor(n / 256);
    }
  }
  const stream = ecb(key, { disablePadding: true }).encrypt(counters);
  const out = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) out[i] = data[i] ^ stream[i];
  return out;
}
const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);

// ---------- writer ----------
const STORED = /\.(jpe?g|png|webp|gif|heic|mp4|mp3|zip|docx|xlsx|pptx|apk|pdf|7z|rar)$/i;

function dosTime(d = new Date()) {
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

export function zipEncrypted(files: OutFile[], password: string, encryption: ZipEncryption = 'aes'): Uint8Array {
  if (!password) throw new ToolError('needPassword');
  const pw = utf8(password);
  const { time, date } = dosTime();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;

  for (const f of files) {
    const name = utf8(f.name);
    const crc = crc32(f.bytes);
    let method = 0;
    let body = f.bytes;
    if (!STORED.test(f.name)) {
      const deflated = deflateSync(f.bytes, { level: 6 });
      if (deflated.length < f.bytes.length) {
        method = 8;
        body = deflated;
      }
    }
    let data: Uint8Array;
    let extra = new Uint8Array(0);
    let storedMethod = method;
    let storedCrc = crc;
    let needed = 20;
    if (encryption === 'aes') {
      const salt = rand(16);
      const k = aesKeys(pw, salt);
      const ct = aesCtr(k.enc, body);
      const mac = hmac(sha1, k.mac, ct).subarray(0, 10);
      data = concat([salt, k.verify, ct, mac]);
      extra = new Uint8Array([0x01, 0x99, 7, 0, 2, 0, 0x41, 0x45, 3, method & 0xff, method >> 8]);
      storedMethod = 99;
      storedCrc = 0; // AE-2: the HMAC protects the data instead
      needed = 51;
    } else {
      const zc = new ZipCrypto(pw);
      const header = rand(12);
      header[11] = (crc >>> 24) & 0xff;
      data = concat([zc.encrypt(header), zc.encrypt(body)]);
    }
    const flags = 0x0001 | 0x0800; // encrypted, UTF-8 names

    const lh = new Uint8Array(30 + name.length + extra.length);
    const l = new DataView(lh.buffer);
    l.setUint32(0, 0x04034b50, true);
    l.setUint16(4, needed, true);
    l.setUint16(6, flags, true);
    l.setUint16(8, storedMethod, true);
    l.setUint16(10, time, true);
    l.setUint16(12, date, true);
    l.setUint32(14, storedCrc, true);
    l.setUint32(18, data.length, true);
    l.setUint32(22, f.bytes.length, true);
    l.setUint16(26, name.length, true);
    l.setUint16(28, extra.length, true);
    lh.set(name, 30);
    lh.set(extra, 30 + name.length);

    const ch = new Uint8Array(46 + name.length + extra.length);
    const c = new DataView(ch.buffer);
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 0x0314, true); // made by: Unix, 2.0
    c.setUint16(6, needed, true);
    c.setUint16(8, flags, true);
    c.setUint16(10, storedMethod, true);
    c.setUint16(12, time, true);
    c.setUint16(14, date, true);
    c.setUint32(16, storedCrc, true);
    c.setUint32(20, data.length, true);
    c.setUint32(24, f.bytes.length, true);
    c.setUint16(28, name.length, true);
    c.setUint16(30, extra.length, true);
    c.setUint32(38, 0o100644 << 16, true); // regular file, rw-r--r--
    c.setUint32(42, offset, true);
    ch.set(name, 46);
    ch.set(extra, 46 + name.length);

    locals.push(lh, data);
    centrals.push(ch);
    offset += lh.length + data.length;
  }
  const cd = concat(centrals);
  const end = new Uint8Array(22);
  const e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, files.length, true);
  e.setUint16(10, files.length, true);
  e.setUint32(12, cd.length, true);
  e.setUint32(16, offset, true);
  return concat([...locals, cd, end]);
}

function concat(parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

// ---------- reader ----------
interface Entry {
  name: string;
  flags: number;
  method: number;
  crc: number;
  compSize: number;
  size: number;
  offset: number;
  time: number;
  extra: Uint8Array;
}

function entries(b: Uint8Array): Entry[] {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--)
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  if (eocd < 0) throw new ToolError('badZip');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const out: Entry[] = [];
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new ToolError('badZip');
    const flags = dv.getUint16(p + 8, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extraLen = dv.getUint16(p + 30, true);
    const commentLen = dv.getUint16(p + 32, true);
    const rawName = b.subarray(p + 46, p + 46 + nameLen);
    out.push({
      name: flags & 0x0800 ? fromUtf8(rawName) : latin1(rawName),
      flags,
      method: dv.getUint16(p + 10, true),
      time: dv.getUint16(p + 12, true),
      crc: dv.getUint32(p + 16, true),
      compSize: dv.getUint32(p + 20, true),
      size: dv.getUint32(p + 24, true),
      offset: dv.getUint32(p + 42, true),
      extra: b.subarray(p + 46 + nameLen, p + 46 + nameLen + extraLen),
    });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

export function isEncryptedZip(b: Uint8Array): boolean {
  try {
    return entries(b).some((e) => e.flags & 1);
  } catch {
    return false;
  }
}

export function unzipEncrypted(b: Uint8Array, password: string | undefined): OutFile[] {
  const list = entries(b);
  if (list.some((e) => e.flags & 1) && !password) throw new ToolError('needsPassword');
  const pw = utf8(password ?? '');
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const out: OutFile[] = [];
  for (const e of list) {
    if (e.name.endsWith('/')) continue;
    const start = e.offset + 30 + dv.getUint16(e.offset + 26, true) + dv.getUint16(e.offset + 28, true);
    let data = b.subarray(start, start + e.compSize);
    let method = e.method;
    if (e.flags & 1) {
      if (method === 99) {
        // AES: extra field 0x9901 → strength + real method
        let strength = 3;
        for (let i = 0; i + 4 <= e.extra.length; ) {
          const id = e.extra[i] | (e.extra[i + 1] << 8);
          const len = e.extra[i + 2] | (e.extra[i + 3] << 8);
          if (id === 0x9901) {
            strength = e.extra[i + 8];
            method = e.extra[i + 9] | (e.extra[i + 10] << 8);
          }
          i += 4 + len;
        }
        if (strength !== 3) throw new ToolError('badZip', 'only AES-256 archives are supported');
        const salt = data.subarray(0, 16);
        const k = aesKeys(pw, salt);
        if (!sameBytes(k.verify, data.subarray(16, 18))) throw new ToolError('wrongPassword');
        const ct = data.subarray(18, data.length - 10);
        if (!sameBytes(hmac(sha1, k.mac, ct).subarray(0, 10), data.subarray(data.length - 10))) throw new ToolError('badZip', 'authentication failed');
        data = aesCtr(k.enc, ct);
      } else {
        const zc = new ZipCrypto(pw);
        const header = zc.decrypt(data.subarray(0, 12));
        const check = e.flags & 0x0008 ? (e.time >> 8) & 0xff : (e.crc >>> 24) & 0xff;
        if (header[11] !== check) throw new ToolError('wrongPassword');
        data = zc.decrypt(data.subarray(12));
      }
    }
    let bytes: Uint8Array;
    if (method === 0) bytes = data.slice();
    else if (method === 8) bytes = inflateSync(data);
    else throw new ToolError('badZip', `compression method ${method}`);
    if (e.method !== 99 && crc32(bytes) !== e.crc) throw new ToolError(e.flags & 1 ? 'wrongPassword' : 'badZip');
    out.push({ name: e.name, bytes });
  }
  return out;
}

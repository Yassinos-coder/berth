import type { BackupEngine, BackupFormat } from './index.js';

/** Reads `length` bytes at `offset` of a backup file, fewer at its end. */
export type ByteReader = (offset: number, length: number) => Promise<Uint8Array>;

export interface BackupFileEntry {
  offset: number;
  size: number;
}

export interface BackupManifest {
  berth: number;
  serviceName: string;
  engine: BackupEngine;
  format: BackupFormat;
  createdAt: string;
}

export interface BackupFileParts {
  manifest: BackupFileEntry;
  /** The private key, locked with the backup password. */
  key: BackupFileEntry;
  /** The gzipped dump, encrypted to that key. */
  data: BackupFileEntry;
}

const BLOCK = 512;

const ascii = (bytes: Uint8Array) => {
  let text = '';
  for (const byte of bytes) {
    if (byte === 0) break;
    text += String.fromCharCode(byte);
  }
  return text;
};

const size = (field: Uint8Array) => {
  // GNU tar writes sizes past 8 GB as a binary number, flagged by the first bit.
  if (field[0] & 0x80) return field.slice(1).reduce((total, byte) => total * 256 + byte, field[0] & 0x7f);
  return parseInt(ascii(field).trim() || '0', 8);
};

/** A `.berth.tar` is a plain tar of `manifest.json`, `key.age` and `data.age`. */
export class BackupFile {
  static async parts(read: ByteReader): Promise<BackupFileParts> {
    const found = new Map<string, BackupFileEntry>();
    for (let offset = 0; found.size < 3; ) {
      const header = await read(offset, BLOCK);
      if (header.length < BLOCK || header[0] === 0) break;
      const entry = { offset: offset + BLOCK, size: size(header.subarray(124, 136)) };
      if (!Number.isSafeInteger(entry.size) || entry.size < 0) break;
      found.set(ascii(header.subarray(0, 100)), entry);
      offset = entry.offset + Math.ceil(entry.size / BLOCK) * BLOCK;
    }
    const manifest = found.get('manifest.json');
    const key = found.get('key.age');
    const data = found.get('data.age');
    if (!manifest || !key || !data) throw new Error('This is not a Berth backup file');
    return { manifest, key, data };
  }

  /** What the file is called once it is decrypted. */
  static plainName(fileName: string, manifest: Pick<BackupManifest, 'engine' | 'format'>): string {
    const base = fileName.replace(/\.berth\.tar$/i, '');
    if (manifest.format === 'custom') return `${base}.dump.gz`;
    if (manifest.format === 'basebackup') return `${base}.basebackup.tar.gz`;
    const extensions: Record<BackupEngine, string> = {
      postgres: 'sql.gz',
      mysql: 'sql.gz',
      mariadb: 'sql.gz',
      mongo: 'archive.gz',
      redis: 'rdb.gz',
      volume: 'tar.gz',
      panel: 'tar.gz',
    };
    return `${base}.${extensions[manifest.engine] ?? 'gz'}`;
  }
}

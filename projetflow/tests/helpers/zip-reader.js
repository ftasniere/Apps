import { inflateRawSync } from 'node:zlib';

/** Lecteur de ZIP pour les tests (méthodes « stockée » et « deflate »), via le répertoire central : { nom → octets }. */
export function readZip(bytes) {
  const buf = Buffer.from(bytes);
  let end = buf.length - 22;
  while (end >= 0 && buf.readUInt32LE(end) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error('Archive ZIP invalide (répertoire central introuvable).');
  const count = buf.readUInt16LE(end + 10);
  let at = buf.readUInt32LE(end + 16);
  const files = {};
  for (let i = 0; i < count; i += 1) {
    const method = buf.readUInt16LE(at + 10);
    const compressed = buf.readUInt32LE(at + 20);
    const nameLength = buf.readUInt16LE(at + 28);
    const extraLength = buf.readUInt16LE(at + 30);
    const commentLength = buf.readUInt16LE(at + 32);
    const local = buf.readUInt32LE(at + 42);
    const name = buf.toString('utf8', at + 46, at + 46 + nameLength);
    const dataAt = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(dataAt, dataAt + compressed);
    files[name] = method === 0 ? raw : inflateRawSync(raw);
    at += 46 + nameLength + extraLength + commentLength;
  }
  return files;
}
export const textOf = (files, name) => files[name]?.toString('utf8') ?? '';
/** Numéros des diapositives présentes (ppt/slides/slideN.xml), triés. */
export const slideNumbers = (files) =>
  Object.keys(files)
    .map((n) => /^ppt\/slides\/slide(\d+)\.xml$/.exec(n)?.[1])
    .filter(Boolean)
    .map(Number)
    .sort((a, b) => a - b);

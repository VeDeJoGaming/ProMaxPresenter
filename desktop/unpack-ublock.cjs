const fs = require('node:fs/promises');
const { createWriteStream } = require('node:fs');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const { fromBufferPromise } = require('yauzl');

async function unpackUBlock(bytes, destination) {
  const zip = await fromBufferPromise(bytes, { strictFileNames: true, validateEntrySizes: true });
  if (zip.entryCount > 4096) throw new Error('The uBlock archive has too many entries.');
  let total = 0;
  for await (const entry of zip.eachEntry()) {
    const directory = entry.fileName.endsWith('/');
    const [root, ...segments] = entry.fileName.replace(/\/$/, '').split('/');
    if (root !== 'uBlock0.chromium' || (!segments.length && !directory) || segments.some(name =>
      !name || name === '.' || name === '..' || /[<>:"|?*\x00-\x1f]/.test(name) ||
      /[. ]$/.test(name) || /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(name)
    )) throw new Error('The uBlock archive contains an unexpected file name.');

    const type = (entry.externalFileAttributes >>> 16) & 0xf000;
    if (type && type !== (directory ? 0x4000 : 0x8000)) {
      throw new Error('The uBlock archive contains a non-regular entry.');
    }
    total += entry.uncompressedSize;
    if (total > 128 * 1024 * 1024) throw new Error('The unpacked uBlock archive is too large.');

    const output = path.join(destination, ...segments);
    if (directory) {
      await fs.mkdir(output, { recursive: true });
    } else {
      await fs.mkdir(path.dirname(output), { recursive: true });
      await pipeline(await zip.openReadStreamPromise(entry), createWriteStream(output, { flags: 'wx' }));
    }
  }
}

module.exports = { unpackUBlock };

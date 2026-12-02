import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { readFile, rename, rm } from 'node:fs/promises';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { setTimeout as delay } from 'node:timers/promises';

const music = new URL('../assets/music/', import.meta.url);
const manifest = await readFile(new URL('SHA256SUMS', music), 'utf8');
const digests = new Map(manifest.trim().split('\n').map(line => {
  const [digest, name] = line.trim().split(/\s+/);
  return [name, digest];
}));

async function prepare(id, expectedBytes) {
  const filename = id + '.flac';
  const target = new URL(filename, music);
  const expectedHash = digests.get(filename);
  if (!/^[a-f0-9]{64}$/.test(expectedHash)) throw new Error('Missing checksum for ' + filename);
  try {
    const localHash = createHash('sha256');
    for await (const chunk of createReadStream(target)) localHash.update(chunk);
    if (localHash.digest('hex') === expectedHash) return;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  const source = 'https://opengameart.org/sites/default/files/' + id + '_loop.flac';
  for (let attempt = 1; attempt <= 3; attempt++) {
    // Stay on the same filesystem for atomic replacement, outside the published directory.
    const temporary = new URL('../' + filename + '.' + randomUUID() + '.tmp', music);
    try {
      const signal = AbortSignal.timeout(150_000);
      const response = await fetch(source, { signal });
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error('HTTP ' + response.status);
      }

      let size = 0;
      const hash = createHash('sha256');
      const verify = new Transform({
        transform(chunk, encoding, callback) {
          size += chunk.length;
          if (size > expectedBytes) return callback(new Error('Download exceeds expected size'));
          hash.update(chunk);
          callback(null, chunk);
        },
      });
      await pipeline(Readable.fromWeb(response.body), verify, createWriteStream(temporary, { flags: 'wx' }), { signal });
      if (size !== expectedBytes || hash.digest('hex') !== expectedHash) throw new Error('File checksum or size mismatch');
      await rename(temporary, target);
      console.log('Verified ' + filename);
      return;
    } catch (error) {
      if (attempt === 3) throw new Error('Could not prepare ' + filename + ' from ' + source, { cause: error });
      console.warn(filename + ' (attempt ' + attempt + '): ' + error.message);
    } finally {
      await rm(temporary, { force: true });
    }
    await delay(attempt * 1000);
  }
}

await Promise.all([prepare('lights', 13_985_555), prepare('moongate', 22_095_278)]);

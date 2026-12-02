'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');

test('every selectable recording matches its credited FLAC and checksum', async () => {
  const source = await readFile(path.join(root, 'music-library.js'), 'utf8');
  const tracks = Object.values(vm.runInNewContext(source + '\nUT_TRACKS'));
  const music = path.join(root, 'assets/music');
  const manifest = await readFile(path.join(music, 'SHA256SUMS'), 'utf8');
  const credits = await readFile(path.join(music, 'ATTRIBUTION.md'), 'utf8');
  const digests = new Map(manifest.trim().split('\n').map(line => {
    const [digest, name] = line.split(/\s+/);
    return [name, digest];
  }));
  assert.deepEqual([...digests.keys()].sort(), tracks.map(track => path.basename(track.url)).sort());
  for (const track of tracks) {
    const file = await readFile(path.resolve(root, track.url));
    assert.equal(file.toString('ascii', 0, 4), 'fLaC', track.title);
    assert.equal(createHash('sha256').update(file).digest('hex'), digests.get(path.basename(track.url)), track.title);
    const section = credits.split('\n## ' + track.title + '\n')[1]?.split('\n## ')[0];
    assert.ok(section, track.title + ' credit section');
    for (const credit of [track.title, track.artist, track.sourceUrl, track.licenseUrl]) {
      assert.ok(section.includes(credit), credit);
    }
  }
});

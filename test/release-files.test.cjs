const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { verifyReleaseFiles } = require('../scripts/build-release.cjs');

test('a Windows release requires a nonempty blockmap and installer bytes matching the update manifest', async t => {
  const temporary = await fs.realpath(os.tmpdir());
  const directory = await fs.mkdtemp(path.join(temporary, 'promax-release-files-'));
  t.after(async () => {
    assert.equal(path.dirname(await fs.realpath(directory)), temporary);
    await fs.rm(directory, { recursive: true, force: true });
  });
  const installer = 'ProMax-Presenter-Setup-1.2.3.exe';
  const bytes = 'test installer';
  const sha512 = createHash('sha512').update(bytes).digest('base64');
  await fs.writeFile(path.join(directory, installer), bytes);
  await fs.writeFile(path.join(directory, installer + '.blockmap'), 'test block map');
  const manifestPath = path.join(directory, 'latest.yml');
  const manifest = `version: 1.2.3
files:
  - url: ${installer}
    sha512: ${sha512}
    size: ${bytes.length}
path: ${installer}
sha512: ${sha512}
`;
  await fs.writeFile(manifestPath, manifest);
  await verifyReleaseFiles(directory, '1.2.3');

  const extraFile = '  - url: ProMax-Presenter-Setup-1.2.2.exe\n';
  await fs.writeFile(manifestPath, manifest.replace('\npath:', '\n' + extraFile + 'path:'));
  await assert.rejects(verifyReleaseFiles(directory, '1.2.3'), /does not name the Windows installer/);
  await fs.writeFile(manifestPath, manifest);

  await fs.writeFile(path.join(directory, installer), 'test INSTaller');
  await assert.rejects(verifyReleaseFiles(directory, '1.2.3'), /SHA-512/);
  await fs.writeFile(path.join(directory, installer + '.blockmap'), '');
  await assert.rejects(verifyReleaseFiles(directory, '1.2.3'), /empty or invalid.*blockmap/);
});

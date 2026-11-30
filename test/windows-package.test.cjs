const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { createPackage } = require('@electron/asar');
const { dependencies } = require('../package.json');
const verifyWindowsPackage = require('../scripts/verify-windows-package.cjs');

test('the Windows build rejects an archive with a missing production dependency', async t => {
  const temp = path.resolve(os.tmpdir());
  const root = await fs.mkdtemp(path.join(temp, 'promax-package-test-'));
  t.after(async () => {
    assert.equal(path.dirname(await fs.realpath(root)), await fs.realpath(temp));
    assert.ok(path.basename(root).startsWith('promax-package-test-'));
    await fs.rm(root, { recursive: true, force: true });
  });
  const source = path.join(root, 'source');
  const appOutDir = path.join(root, 'app');
  const resources = path.join(appOutDir, 'resources');
  await fs.mkdir(resources, { recursive: true });
  const archive = path.join(resources, 'app.asar');
  const missingDependency = 'electron-chrome-extensions';
  const add = async name => {
    const folder = path.join(source, 'node_modules', name);
    await fs.mkdir(folder, { recursive: true });
    await fs.writeFile(path.join(folder, 'package.json'), JSON.stringify({ name }));
  };

  for (const name of Object.keys(dependencies)) {
    if (name !== missingDependency) await add(name);
  }
  await createPackage(source, archive);
  const context = { appOutDir, electronPlatformName: 'win32' };
  await assert.rejects(verifyWindowsPackage(context), /missing runtime dependencies: electron-chrome-extensions/);
  await add(missingDependency);
  const repaired = path.join(root, 'repaired');
  await fs.mkdir(path.join(repaired, 'resources'), { recursive: true });
  await createPackage(source, path.join(repaired, 'resources', 'app.asar'));
  await verifyWindowsPackage({ ...context, appOutDir: repaired });
});

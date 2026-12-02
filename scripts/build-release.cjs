const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');
const { gunzipSync } = require('node:zlib');
const packageInfo = require('../package.json');

function releaseSettings(env = process.env, local = {}) {
  const slug = env.GITHUB_REPOSITORY || local.repository || '';
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(slug)) {
    throw new Error('Choose your GitHub repository first. See PUBLISERING.md. Local test installers can be built with npm run dist.');
  }
  const version = env.RELEASE_VERSION || packageInfo.version;
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) throw new Error('Use a stable version such as 1.0.1 (without v).');
  const [owner, repo] = slug.split('/');
  return { owner, repo, version };
}

async function buildInstaller() {
  const { build, Platform, Arch } = require('electron-builder');
  require('./build-bundled-visuals.cjs');
  const configFile = path.join(__dirname, '..', 'release-config.local.json');
  const defaultConfig = path.join(__dirname, '..', 'release-config.json');
  const local = JSON.parse(fs.readFileSync(fs.existsSync(configFile) ? configFile : defaultConfig, 'utf8'));
  const { owner, repo, version } = releaseSettings(process.env, local);
  console.log(`Building ProMax ${version}. Updates: https://github.com/${owner}/${repo}/releases`);
  await build({
    targets: Platform.WINDOWS.createTarget(['nsis'], Arch.x64), publish: 'never',
    config: {
      extraMetadata: { version },
      forceCodeSigning: process.env.PROMAX_REQUIRE_SIGNING === 'true',
      publish: [{ provider: 'github', owner, repo, releaseType: 'draft' }]
    }
  });
  await verifyReleaseFiles(path.join(__dirname, '..', 'dist'), version);
}

async function verifyReleaseFiles(directory, version) {
  const installer = `ProMax-Presenter-Setup-${version}.exe`;
  for (const name of [installer, installer + '.blockmap', 'latest.yml']) {
    const info = await fs.promises.stat(path.join(directory, name)).catch(error => {
      if (error.code === 'ENOENT') throw Error('Release build did not produce ' + name);
      throw error;
    });
    if (!info.isFile() || !info.size) throw Error('Release file is empty or invalid: ' + name);
  }

  const { load } = require('js-yaml');
  const manifest = load(await fs.promises.readFile(path.join(directory, 'latest.yml'), 'utf8'));
  const files = manifest?.files;
  if (manifest?.version !== version || manifest.path !== installer ||
      !Array.isArray(files) || files.length !== 1 || files[0]?.url !== installer) {
    throw Error('The update manifest does not name the Windows installer for ' + version);
  }
  const installerPath = path.join(directory, installer);
  const blockmapPath = installerPath + '.blockmap';
  const scratch = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'promax-verify-blockmap-'));
  const computedMap = path.join(scratch, 'computed.blockmap');
  try {
    // Use the same pinned generator that electron-builder uses for the NSIS installer.
    const { buildBlockMap } = require('app-builder-lib/out/targets/blockmap/blockmap');
    const { size, sha512 } = await buildBlockMap(installerPath, 'gzip', computedMap);
    if (files[0].size !== size || files[0].sha512 !== sha512 || manifest.sha512 !== sha512) {
      throw Error('The update manifest size or SHA-512 does not match the Windows installer.');
    }
    const [declared, computed] = await Promise.all([blockmapPath, computedMap].map(async file => {
      const compressed = await fs.promises.readFile(file);
      try {
        return JSON.parse(gunzipSync(compressed, { maxOutputLength: 32 * 1024 * 1024 }).toString('utf8'));
      } catch (error) {
        throw Error('The Windows installer blockmap is unreadable: ' + path.basename(file), { cause: error });
      }
    }));
    if (!isDeepStrictEqual(declared, computed)) {
      throw Error('The blockmap does not match the Windows installer.');
    }
  } finally {
    await fs.promises.rm(computedMap, { force: true });
    await fs.promises.rmdir(scratch);
  }
}
async function run(){
  const cleanup=require('./local-package-manager.cjs').preparePackageManager(path.join(__dirname,'..'));
  try{await buildInstaller();}finally{cleanup();}
}
if (require.main === module) run().catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { releaseSettings, verifyReleaseFiles };

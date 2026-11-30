const path = require('node:path');
const { listPackage } = require('@electron/asar');
const { dependencies } = require('../package.json');

module.exports = async function verifyWindowsPackage({ appOutDir, electronPlatformName }) {
  if (electronPlatformName !== 'win32') return;

  const archive = path.join(appOutDir, 'resources', 'app.asar');
  const files = new Set(listPackage(archive).map(file => file.replace(/\\/g, '/')));
  const missing = Object.keys(dependencies).filter(name => !files.has(`/node_modules/${name}/package.json`));
  if (missing.length) {
    throw new Error(`Windows package is missing runtime dependencies: ${missing.join(', ')}. Run npm ci in a clean checkout and build again.`);
  }
};

const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.PROMAX_BROWSER_PATH });
  try {
    const page = await browser.newPage();
    await page.addScriptTag({ path: path.join(__dirname, '../pptx-editor.js') });
    await page.evaluate(async () => {
      const slide = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>';
      const shape = { id: 2, name: 'Picture', picture: true, text: null, left: 10.04, top: 15.02, width: 120, height: 90 };
      const model = { width: 480, height: 270, slides: [{ objects: [shape] }] };
      window.updates = [];
      let inspections = 0;
      window.promaxDesktop = {
        async editPowerPoint(request) {
          if (request.action === 'inspect' && ++inspections === 1) return { error: 'PowerPoint is busy.' };
          if (request.action === 'update') {
            updates.push(request.values);
            Object.assign(shape, request.values);
          }
          return { model, nativeSource: 'edited.pptx', slides: [slide] };
        }
      };
      window.ProMaxFeatures = { async saveDocument() {} };
      await ProMaxPptxEditor.open({ nativeSource: 'source.pptx', slides: [slide], title: 'Example' });
    });

    const retry = page.getByRole('button', { name: 'Retry loading' });
    const addPicture = page.getByRole('button', { name: 'Add picture' });
    assert.equal(await page.getByRole('status').textContent(), 'PowerPoint is busy.');
    assert.equal(await addPicture.isDisabled(), true);
    await retry.click();
    assert.equal(await retry.isVisible(), false);
    assert.equal(await addPicture.isEnabled(), true);
    await page.locator('#pptx-object-list').selectOption('2');
    const apply = page.getByRole('button', { name: 'Apply changes' });
    const position = page.getByLabel('X (pt)', { exact: true });
    await position.fill('');
    await apply.click();
    assert.match(await page.getByRole('status').textContent(), /valid number for X/);
    assert.deepEqual(await page.evaluate(() => updates), []);

    await position.fill('10.1');
    await apply.click();
    assert.deepEqual(await page.evaluate(() => updates), [{ left: 10.1 }]);

    const width = page.getByLabel('Width (pt)', { exact: true });
    await width.fill('-1');
    await apply.click();
    assert.match(await page.getByRole('status').textContent(), /valid number for Width/);
    assert.deepEqual(await page.evaluate(() => updates), [{ left: 10.1 }]);

    await width.fill('120');
    await position.fill('0');
    await apply.click();
    assert.deepEqual(await page.evaluate(() => updates), [{ left: 10.1 }, { left: 0 }]);
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });

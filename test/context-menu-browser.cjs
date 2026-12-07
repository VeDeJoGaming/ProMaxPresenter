/* Run against a synthetic library: PROMAX_BROWSER_PATH=/usr/bin/chromium node test/context-menu-browser.cjs */
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),http=require('node:http'),path=require('node:path');
const {chromium}=require('playwright');
(async()=>{
  const root=path.resolve(__dirname,'..');
  const server=http.createServer(async(req,res)=>{
    try{
      const name=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html';
      if(!/^(?:visuals\/)?[\w.-]+\.(?:js|html|css|svg|png)$/.test(name))throw Error();
      res.setHeader('content-type',({js:'application/javascript',css:'text/css',html:'text/html',svg:'image/svg+xml',png:'image/png'})[name.split('.').pop()]);
      res.end(await fs.readFile(path.join(root,name)));
    }catch{res.writeHead(404);res.end();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try{
    browser=await chromium.launch({headless:true,...(process.env.PROMAX_BROWSER_PATH?{executablePath:process.env.PROMAX_BROWSER_PATH}:{})});
    const page=await browser.newPage({viewport:{width:1024,height:768}}),errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto('http://127.0.0.1:'+server.address().port);
    await page.evaluate(async()=>{
      await ProMaxControls.ready;
      await ProMaxControls.mutate('Fixture',()=>{
        current().title='Fixture song';
        current().slides=['first','second'].map(text=>({id:uid(),section:'Verse',text}));
      });
      ProMaxMeetings.create('Fixture meeting');
      ProMaxMeetings.addSong();
      selectSong(selected);goLive(0);
      window.liveBefore=JSON.stringify(state);
    });
    page.setDefaultTimeout(4000);
    const menu=page.getByRole('menu',{name:'Item actions'});
    const slide=page.locator('.slide-card').nth(1);
    const thumbnail=slide.locator('.thumbnail');
    await thumbnail.scrollIntoViewIfNeeded();
    await thumbnail.click({button:'right'});
    await menu.waitFor({state:'visible'});
    await slide.evaluate(node=>node.closest('.workspace').dispatchEvent(new Event('scroll')));
    assert.deepEqual(await menu.locator('button').allTextContents(),['Edit slide','Duplicate','Delete slide','Show slide']);
    await page.keyboard.press('ArrowDown');
    assert.equal(await page.evaluate(()=>document.activeElement.textContent),'Duplicate');
    await page.keyboard.press('Enter');
    await page.waitForFunction(()=>current().slides.length===3&&!ProMaxControls.busy);
    assert.equal(await page.evaluate(()=>JSON.stringify(state)===liveBefore),true);
    await page.getByRole('button',{name:'Back to meeting folders'}).click();
    await page.locator('.song').first().focus();await page.keyboard.press('Shift+F10');
    await menu.getByText('Open song').waitFor({state:'visible'});
    await page.keyboard.press('Escape');
    assert.equal(await menu.count(),0);
    assert.equal(await page.evaluate(()=>document.activeElement.matches('.song')&&JSON.stringify(state)===liveBefore),true);
    await page.evaluate(()=>{
      document.querySelector('.slide-card').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:innerWidth-1,clientY:innerHeight-1}));
    });
    const rect=await menu.boundingBox();
    assert.ok(rect.x+rect.width<=1024&&rect.y+rect.height<=768);
    await page.mouse.click(1,1);
    assert.equal(await menu.count(),0);
    await page.locator('#title').click({button:'right'});
    assert.equal(await menu.count(),0);
    await page.locator('.song').first().focus();
    await page.keyboard.press('Shift+F10');
    await page.keyboard.press('F6');
    assert.equal(await menu.count(),0);
    assert.equal(await page.evaluate(()=>state.black),true);
    await page.keyboard.press('Shift+F10');
    await page.keyboard.press('Control+b');
    assert.equal(await menu.count(),0);
    assert.equal(await page.evaluate(()=>state.black),false);
    await page.locator('.meeting-folder').first().click({button:'right'});
    await menu.getByText('Open meeting').waitFor({state:'visible'});
    await page.keyboard.press('Escape');
    await page.locator('.meeting-folder').first().click();
    await page.locator('.meeting-item-open').first().click({button:'right'});
    await menu.getByText('Remove from meeting').waitFor({state:'visible'});
    await page.keyboard.press('Escape');
    assert.deepEqual(errors,[]);
    console.log('Context menus: targeting, keyboard, focus restore, live cue protection, viewport, native text menu, folders and items passed');
  }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});

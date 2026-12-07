/* Isolated browser operator, real presentation popup, no network media or user profile. */
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),http=require('node:http'),path=require('node:path');
const {chromium}=require('playwright');
const types={'.js':'application/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.png':'image/png'};
const root=path.join(__dirname,'..');
async function run(){
  const server=http.createServer(async(req,res)=>{
    try{
      const file=new URL(req.url,'http://127.0.0.1').pathname.slice(1)||'index.html';
      if(!/^[\w.-]+\.(?:js|css|html)$/.test(file)&&!/^visuals\/[\w.-]+\.(?:svg|png)$/.test(file))throw Error();
      res.setHeader('Content-Type',types[path.extname(file)]);
      res.end(await fs.readFile(path.join(root,file)));
    }catch{res.writeHead(404);res.end();}
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  let browser;
  try{
    browser=await chromium.launch({headless:true,...(process.env.PROMAX_BROWSER_PATH?{executablePath:process.env.PROMAX_BROWSER_PATH}:{})});
    const page=await browser.newPage({viewport:{width:1024,height:768},reducedMotion:'reduce'}),errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto('http://127.0.0.1:'+server.address().port);
    await page.evaluate(()=>ProMaxControls.ready);
    for(const width of [850,1024,1440]){
      await page.setViewportSize({width,height:768});
      const layout=await page.locator('.transport').evaluate(node=>({
        width:node.clientWidth,scroll:node.scrollWidth,
        rows:new Set([...node.querySelectorAll('button')].map(b=>Math.round(b.getBoundingClientRect().top))).size,
        clipped:[...node.querySelectorAll('button')].map(b=>b.scrollWidth>b.clientWidth+1)
      }));
      assert.equal(layout.scroll,layout.width);
      assert.equal(layout.rows,1,'Transport must fit one row');
      assert.ok(!layout.clipped.includes(true),'No transport label should be cut off');
    }
    assert.equal(await page.locator('#clear').innerText(),'Clear');
    // Give the test browser a synthetic second-display descriptor; the app
    // still builds and paints its actual independent presentation popup.
    await page.evaluate(()=>{
      const primary={isPrimary:true};
      Object.defineProperty(window,'getScreenDetails',{configurable:true,value:async()=>({
        currentScreen:primary,screens:[primary,{isPrimary:false,availLeft:0,availTop:0,availWidth:800,availHeight:450}]
      })});
    });
    const popped=page.waitForEvent('popup',{timeout:7000});
    await page.locator('#open-output').click();
    const screen=await popped;
    await screen.locator('#stage').waitFor();
    await page.evaluate(async()=>{
      await ProMaxControls.mutate('operator fixture',()=>{
        songs=[{id:'night',title:'Evening meeting',lyrics:'Test copy',lines:4,slides:[
          {id:'first',text:'First cue',section:'Verse 1',key:'v'},
          {id:'second',text:'Next cue',section:'Chorus',key:'c'}
        ]}];selected='night';settings.color='#284058';
      });
      selectSong('night');goLive(0);
    });
    await screen.getByText('First cue',{exact:true}).waitFor({timeout:7000});
    await screen.waitForFunction(()=>Number(getComputedStyle(document.querySelector('#stage .screen-text')).opacity)>.98);
    await page.locator('#freeze').click();
    assert.equal(await page.locator('#freeze').getAttribute('aria-pressed'),'true');
    assert.match(await page.locator('.live-dot').innerText(),/FROZEN/i);
    assert.equal(await page.locator('#output-preview-title').innerText(),'NEXT PREVIEW');
    const capture=process.env.PROMAX_OPERATOR_SCREENSHOTS;
    if(capture){await fs.mkdir(capture,{recursive:true});await page.screenshot({path:path.join(capture,'freeze.png')});}
    const held=await screen.locator('#stage').screenshot();
    await page.locator('#next').click();
    await page.waitForFunction(()=>document.getElementById('preview').textContent.includes('Next cue'));
    assert.deepEqual(await screen.locator('#stage').screenshot(),held,'Advancing the operator preview does not alter the projector image');
    await page.locator('#clear').click();
    assert.deepEqual(await screen.locator('#stage').screenshot(),held,'Clear must not cancel Freeze');
    await page.locator('#freeze').click();
    await screen.waitForFunction(()=>!document.getElementById('stage').textContent.includes('First cue'));
    assert.equal(await page.locator('#freeze').getAttribute('aria-pressed'),'false');
    assert.equal(await screen.locator('#stage').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(40, 64, 88)');
    await page.locator('#blackout').click();
    assert.match(await page.locator('.live-dot').innerText(),/BLACKOUT/i);
    if(capture)await page.screenshot({path:path.join(capture,'blackout.png')});
    await screen.waitForFunction(()=>getComputedStyle(document.getElementById('stage')).backgroundColor==='rgb(0, 0, 0)'||!!document.querySelector('#stage [data-freeze-blackout],#stage .freeze-blackout'));
    await page.locator('#clear').click();
    assert.equal(await page.locator('#blackout').getAttribute('aria-pressed'),'true');
    await page.locator('#blackout').click();
    await screen.waitForFunction(()=>getComputedStyle(document.getElementById('stage')).backgroundColor==='rgb(40, 64, 88)');
    await page.locator('#open-output').click();
    assert.deepEqual(errors,[]);
    console.log('PASS: 850/1024/1440 operator layout, labeled controls, visually stable Freeze during Next and Clear, persistent Blackout, and background-only restore.');
  }finally{await browser?.close();await new Promise(r=>server.close(r));}
}
run().catch(error=>{console.error(error);process.exitCode=1;});

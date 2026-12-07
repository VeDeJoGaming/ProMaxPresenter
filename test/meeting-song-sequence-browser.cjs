const assert=require('node:assert/strict'), fs=require('node:fs/promises'), http=require('node:http'), path=require('node:path');
const {chromium}=require('playwright');
async function run(){
  const root=path.join(__dirname,'..');
  const server=http.createServer(async(req,res)=>{
    try {
      const name=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html';
      if(!/^[\w.-]+\.(js|css|html)$/.test(name)&&!/^visuals\/[\w.-]+\.(svg|png)$/.test(name))throw Error();
      res.setHeader('Content-Type',{'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.svg':'image/svg+xml'}[path.extname(name)]);
      res.end(await fs.readFile(path.join(root,name)));
    } catch {res.writeHead(404);res.end();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const browser=await chromium.launch({headless:true,executablePath:process.env.PROMAX_BROWSER_PATH});
  try {
    const page=await browser.newPage({viewport:{width:1366,height:900}}), errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto('http://127.0.0.1:'+server.address().port);await page.evaluate(()=>ProMaxControls.ready);
    await page.evaluate(async()=>{
      await ProMaxControls.mutate('Synthetic song',()=>{
        const s=current();
        s.title='Refrengtest';s.lyrics='Linje én';s.slides=[
          {id:'verse-1',text:'Første vers',section:'Vers 1',key:'v'},
          {id:'chorus',text:'Samme refreng',section:'Refreng',key:'c'},
          {id:'verse-2',text:'Andre vers',section:'Vers 2',key:'v'}
        ];
      });
      const f=ProMaxMeetings.create('Lørdagsmøte');ProMaxMeetings.addSong();ProMaxMeetings.addSong();
      ProMaxMeetings.select(f.id);
      output=window.open('','sequence-output');output.document.body.innerHTML='<div id="stage"></div>';syncOutputButton();
      goLive(0);toggleBlackout();window.beforeSequence=state;
    });
    await page.locator('.meeting-item-open').first().click({button:'right'});
    await page.getByRole('menuitem',{name:'Sangrekkefølge',exact:true}).click();
    await page.getByLabel('Del eller lysbilde').selectOption({label:'Refreng · 1 lysbilde (fra 2)'});
    await page.getByRole('button',{name:'Legg til sist'}).click();
    await page.getByRole('button',{name:'Gjenta posisjon 4',exact:true}).click();
    await page.getByRole('button',{name:'Lagre rekkefølge'}).click();
    await page.locator('#song-sequence-preview button').last().waitFor();
    assert.equal(await page.evaluate(()=>state===beforeSequence&&state.black),true,'Preparation never changes the active output');
    assert.deepEqual(await page.evaluate(()=>ProMaxMeetings.folder().items.map(i=>i.slideOrder||null)),[['verse-1','chorus','verse-2','chorus','chorus'],null]);
    assert.deepEqual(await page.evaluate(()=>songs[0].slides.map(s=>s.id)),['verse-1','chorus','verse-2']);
    await page.getByRole('button',{name:'Vis 1: Vers 1'}).click();
    const check=async (index,text,black=false)=>{
      await page.waitForFunction(([i,t,b])=>{const seq=ProMaxFeatures.liveSongSequence();return seq?.index===i&&state.text===t&&state.black===b;},[index,text,black],{timeout:4000});
      assert.equal(await page.locator('#song-sequence-preview button[aria-pressed=true]').getAttribute('data-sequence-index'),String(index));
    };
    await check(0,'Første vers',true);
    await page.locator('#blackout').click();
    await check(0,'Første vers');
    await page.locator('#next').click();await check(1,'Samme refreng');
    await page.locator('#next').click();await check(2,'Andre vers');
    await page.keyboard.press('ArrowRight');await check(3,'Samme refreng');
    await page.locator('#blackout').click();
    await page.locator('#next').click();await check(4,'Samme refreng',true);
    await page.locator('#next').click();await check(4,'Samme refreng',true);
    await page.locator('#previous').click();await check(3,'Samme refreng',true);
    await page.locator('#blackout').click();await check(3,'Samme refreng');
    await page.keyboard.press('c');await check(4,'Samme refreng');
    await page.locator('.meeting-item-open').nth(1).click();
    assert.equal(await page.evaluate(()=>state.text),'Samme refreng');
    await page.locator('#meeting-open-live').click();
    await check(4,'Samme refreng');
    await page.evaluate(async()=>{
      window.beforeRemoval=state;
      await ProMaxControls.mutate('Synthetic removal',()=>{songs[0].slides=songs[0].slides.filter(s=>s.id!=='chorus');});
    });
    assert.equal(await page.evaluate(()=>state===beforeRemoval),true);
    assert.equal(await page.getByText('Lysbilde mangler',{exact:false}).filter({hasText:/^[0-9]+\. Lysbilde mangler$/}).count(),3);
    await page.locator('#previous').click();
    assert.equal(await page.evaluate(()=>ProMaxFeatures.liveSongSequence().index),3,'Navigation follows the original live snapshot after an edit');
    await page.evaluate(()=>ProMaxControls.undo());
    await page.getByRole('button',{name:'Vis 5: Refreng'}).waitFor();
    await page.reload();await page.evaluate(()=>ProMaxControls.ready);
    await page.getByRole('button',{name:'Vis 5: Refreng'}).waitFor();
    await page.getByRole('button',{name:'Sangrekkefølge',exact:true}).click();
    await page.getByRole('button',{name:'Bruk originalrekkefølgen'}).click();
    await page.locator('#song-sequence-preview').waitFor({state:'hidden'});
    assert.equal(await page.evaluate(()=>ProMaxMeetings.folder().items[0].slideOrder),undefined);
    await page.evaluate(()=>ProMaxControls.undo());
    await page.getByRole('button',{name:'Vis 5: Refreng'}).waitFor();
    assert.deepEqual(errors,[]);
    console.log('PASS: per-item repeated chorus, next/previous and shortcut occurrences, blackout, source edit/undo, restart and reset.');
  } finally {await browser.close();server.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});

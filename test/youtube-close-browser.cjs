/* Exercise the visible controls on a synthetic ProMax profile. */
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),http=require('node:http'),path=require('node:path');
const {chromium}=require('playwright');

async function run(){
  const root=path.resolve(__dirname,'..');
  const server=http.createServer(async(req,res)=>{
    try{
      const name=new URL(req.url,'http://127.0.0.1').pathname.slice(1)||'index.html';
      if(!/^[\w.-]+\.(js|html|css)$/.test(name)&&!/^visuals\/[\w.-]+\.(svg|png)$/.test(name))throw Error();
      const type={js:'application/javascript',css:'text/css',html:'text/html',svg:'image/svg+xml',png:'image/png'};
      res.setHeader('content-type',type[path.extname(name).slice(1)]);
      res.end(await fs.readFile(path.join(root,name)));
    }catch{res.writeHead(404);res.end();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try{
    browser=await chromium.launch({headless:true,...(process.env.PROMAX_BROWSER_PATH?{executablePath:process.env.PROMAX_BROWSER_PATH}:{})});
    const page=await browser.newPage({viewport:{width:850,height:650}});
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:')?route.continue():route.abort());
    await page.goto('http://127.0.0.1:'+server.address().port);
    await page.evaluate(async()=>{
      await ProMaxYouTubeLibrary.ready;
      window.entry=await ProMaxYouTubeLibrary.add('https://youtu.be/abcdefghijk','Synthetic YouTube');
      ProMaxYouTubeLibrary.open(entry);
      await ProMaxYouTubeLibrary.play(entry);
      window.originalState=state;
      window.originalCue=state.youtube;
      window.outputStage=document.createElement('div');
      document.body.append(outputStage);
      ProMaxYouTube.render(document,outputStage,state,true);
      window.outputFrame=outputStage.querySelector('iframe');
    });
    const local=page.locator('#preview .youtube-live-preview-toggle');
    const details=page.locator('[data-youtube-details-close]');
    assert.equal(await details.isVisible(),true);
    assert.equal(await page.locator('[data-youtube-preview-close]').isVisible(),true);
    await details.click();
    assert.equal(await details.count(),0);
    assert.equal(await page.locator('[data-youtube-preview-close]').count(),0);
    assert.deepEqual(await page.evaluate(()=>[
      ProMaxYouTubeLibrary.focused(), ProMaxYouTubeLibrary.list().length, state===originalState,
      state.youtube===originalCue, outputStage.querySelector('iframe')===outputFrame,
    ]),[undefined,1,true,true,true]);

    assert.equal(await local.innerText(),'✕ Close preview');
    await local.click();
    assert.equal(await local.innerText(),'Show preview');
    assert.equal(await page.locator('#preview .screen-text').isVisible(),false);
    await page.evaluate(()=>paint());
    assert.equal(await local.innerText(),'Show preview','Hidden state survives repaint of the same live YouTube');
    assert.equal(await page.evaluate(()=>state===originalState&&state.youtube===originalCue&&outputStage.querySelector('iframe')===outputFrame),true);
    await local.click();
    assert.equal(await page.locator('#preview .screen-text').isVisible(),true);
    assert.equal(await page.evaluate(()=>outputStage.querySelector('.youtube-live-preview-toggle')),null);
    await local.click();
    await page.evaluate(()=>{
      state={text:'',black:false,youtube:{...originalCue,id:'new-cue',title:'Next YouTube'}};
      paint();
    });
    assert.equal(await local.innerText(),'✕ Close preview','A different live video opens its own preview');
    assert.equal(await page.locator('#preview .screen-text').isVisible(),true);
    assert.deepEqual(errors,[]);
    console.log('PASS: Close focused details and local YouTube preview without changing or closing the live cue/player.');
  }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
}
run().catch(error=>{console.error(error);process.exitCode=1;});

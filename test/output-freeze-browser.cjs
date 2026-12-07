/* Tests the real browser presentation popup and the native output renderer's state contract. */
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),http=require('node:http'),path=require('node:path');
const {chromium}=require('playwright');
async function main(){
 const root=path.join(__dirname,'..'),errors=[];
 const server=http.createServer(async(req,res)=>{
   try{
     const relative=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html';
     if(!/^[\w.-]+\.(js|css|html)$/.test(relative)&&!/^visuals\/[\w.-]+\.(svg|png)$/.test(relative)&&
       !['desktop/output.html','desktop/output.js','desktop/smoke-video.webm'].includes(relative))throw Error('Outside fixture');
     const contentType={'.js':'application/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.png':'image/png','.webm':'video/webm'};
     const data=await fs.readFile(path.join(root,relative));
     // Keep this test independently runnable from an isolated transport checkout.
     const html=relative==='index.html'?data.toString():null;
     res.setHeader('Content-Type',contentType[path.extname(relative)]);
     if(html&&!html.includes('id="freeze"'))return res.end(html.replace('<div id="toast"', '<button id="freeze" type="button">Freeze</button><p id="freeze-status" hidden></p><div id="toast"'));
     res.end(data);
   }catch{res.writeHead(404);res.end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
 try{
   const home='http://127.0.0.1:'+server.address().port;
   browser=await chromium.launch({executablePath:process.env.PROMAX_BROWSER_PATH,headless:true});
   const context=await browser.newContext({viewport:{width:1440,height:920}});
   await context.route('**/*',route=>route.request().url().startsWith(home)?route.continue():route.abort());
   const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));await page.goto(home);await page.evaluate(()=>ProMaxControls.ready);
   assert.equal(await page.locator('#freeze').isDisabled(),true);
   await page.evaluate(()=>{
     output=window.open('','promax-freeze-output');
     output.document.body.innerHTML='<div id="stage" style="position:relative;width:960px;height:540px"></div>';
     syncOutputButton();goLive(0);
     const text=output.document.querySelector('.screen-text');
     for(const animation of text.getAnimations())animation.currentTime=150;
   });
   const out=context.pages().find(candidate=>candidate!==page);assert.ok(out);
   const stage=out.locator('#stage');
   const text=stage.locator('.screen-text'),frozen=()=>stage.getAttribute('data-output-frozen');
   assert.equal(await page.locator('#freeze').isEnabled(),true);
   const first=await text.textContent();
   await page.keyboard.press('F7');
   await out.waitForFunction(()=>document.querySelector('#stage').dataset.outputFrozen==='true');
   const animation=await text.evaluate(el=>el.getAnimations()[0].currentTime);
   await page.evaluate(()=>goLive(1));
   assert.notEqual(await page.locator('#preview .screen-text').textContent(),first);
   assert.equal(await text.textContent(),first);
   await page.waitForTimeout(240);
   assert.equal(await text.evaluate(el=>el.getAnimations()[0].currentTime),animation,'A held in-progress fade must not advance');
   await page.keyboard.press('F6');
   assert.equal(await stage.locator('[data-freeze-cover]').count(),1);
   assert.equal(await text.textContent(),first);
   await page.keyboard.press('F6');
   assert.equal(await stage.locator('[data-freeze-cover]').count(),0,'Restore reveals the same frozen frame, not the queue');
   assert.equal(await text.textContent(),first);
   await page.keyboard.press('F6');await page.keyboard.press('F7');
   assert.equal(await frozen(),null);
   assert.equal(await text.count(),0,'Unfreeze must not take a cue while blackout is latched');
   await page.evaluate(()=>{goLive(0);goLive(1);});
   assert.equal(await text.count(),0,'Queued cue changes must not clear the safety blackout');
   await page.keyboard.press('F6');
   assert.equal(await text.textContent(),await page.locator('#preview .screen-text').textContent());
   await page.keyboard.press('F6');await page.evaluate(()=>goLive(0));
   assert.equal(await text.count(),0,'An ordinary Blackout remains armed until Restore too');
   await page.keyboard.press('F6');assert.equal(await text.textContent(),first);
   // Hold a running stopwatch; both the displayed value and the logical clock pause.
   await page.evaluate(()=>{$('timer-mode').value='stopwatch';$('timer-mode').dispatchEvent(new Event('change'));$('countdown').click();});
   await page.keyboard.press('F7');
   const time=await page.evaluate(()=>stopwatchClock.snapshot().elapsedMs);
   await page.waitForTimeout(1200);
   assert.equal(await page.evaluate(()=>stopwatchClock.snapshot().elapsedMs),time);
   await page.keyboard.press('F7');
   await page.waitForFunction(previous=>stopwatchClock.snapshot().elapsedMs>previous,time);
   await page.evaluate(()=>$('stop-countdown').click());
   // Local video: no seek on release of a retained cue, and no time jump in a queued video.
   await page.evaluate(bytes=>{
     const url=URL.createObjectURL(new Blob([Uint8Array.from(atob(bytes),c=>c.charCodeAt(0))],{type:'video/webm'}));
     state={text:'',black:false,pdf:null,video:{url,position:0,at:Date.now(),paused:false,command:'v1',loop:true,muted:true}};
     paint();
   },(await fs.readFile(path.join(root,'desktop/smoke-video.webm'))).toString('base64'));
   const video=stage.locator('video[data-cue]');
   await out.waitForFunction(()=>document.querySelector('#stage video')?.currentTime>.15,{}, {timeout:7000}).catch(async error=>{
     console.error(await out.locator('#stage').evaluate(stage=>[...stage.querySelectorAll('video')].map(v=>({url:v.currentSrc,ready:v.readyState,network:v.networkState,paused:v.paused,error:v.error?.message,currentTime:v.currentTime,duration:v.duration}))));
     throw error;
   });
   await page.keyboard.press('F7');
   const position=await video.evaluate(el=>el.currentTime);
   await page.waitForTimeout(340);
   assert.equal(await video.evaluate(el=>el.paused),true);
   assert.equal(await video.evaluate(el=>el.currentTime),position);
   await page.keyboard.press('F7');
   const resumed=await video.evaluate(el=>[el.currentTime,el.paused]);
   assert.equal(resumed[1],false);assert.ok(Math.abs(resumed[0]-position)<.18);
   await page.keyboard.press('F7');
   await page.evaluate(()=>{state={...state,video:{...state.video,position:.25,at:Date.now(),command:'v2',paused:true}};paint();});
   await page.waitForTimeout(410);
   assert.equal(await video.evaluate(el=>el.dataset.command),'v1');
   await page.keyboard.press('F7');
   await out.waitForFunction(()=>document.querySelector('#stage video')?.dataset.command==='v2');
   assert.ok(Math.abs(await video.evaluate(el=>el.currentTime)-.25)<.03);
   // Clear removes the running foreground timer and the local cue, without touching settings.
   await page.evaluate(()=>{$('countdown').click();});
   assert.equal(await stage.locator('[data-promax-countdown]').count(),1);
   await page.keyboard.press('Control+Shift+C');
   assert.equal(await stage.locator('[data-promax-countdown],video[data-cue]').count(),0);
   assert.equal(await page.evaluate(()=>stopwatchClock.snapshot().phase),'idle');
   assert.equal(await out.evaluate(()=>[...document.querySelectorAll('video')].every(video=>video.paused&&video.muted)),true);
   // Motion graphics keep the exact last GPU/CPU canvas state.
   await page.evaluate(()=>{settings.visual='dynamic-glass';goLive(0);});
   const canvas=stage.locator('canvas[data-glass]');
   await out.waitForFunction(()=>document.querySelector('canvas[data-glass]')?.getRenderStats().frames>1);
   await page.keyboard.press('F7');
   const motion=await canvas.evaluate(el=>[el.getLookState().phase,el.getRenderStats().frames]);
   await page.waitForTimeout(240);
   assert.deepEqual(await canvas.evaluate(el=>[el.getLookState().phase,el.getRenderStats().frames]),motion);
   await page.keyboard.press('F7');await out.waitForFunction(frames=>document.querySelector('canvas[data-glass]').getRenderStats().frames>frames,motion[1]);
   // The other detachable foreground cue types all clear to the configured visual.
   await page.evaluate(()=>{state={text:'',black:false,pdf:null,scoreboard:{title:'Test scores'}};paint();});
   assert.equal(await stage.locator('.score-stage').count(),1);
   await page.keyboard.press('Control+Shift+C');assert.equal(await stage.locator('.score-stage').count(),0);
   await page.evaluate(()=>{state={text:'',black:false,pdf:'about:blank'};paint();});
   assert.equal(await stage.locator('iframe[title="PDF presentation"]').count(),1);
   await page.keyboard.press('Control+Shift+C');assert.equal(await stage.locator('iframe[title="PDF presentation"]').count(),0);
   assert.equal(await stage.locator('canvas[data-glass]').count(),1);
   await page.evaluate(()=>{state={text:'',black:false,pdf:null,youtube:{id:'mock-native',title:'Native YouTube',nativeBrowser:true}};paint();});
   assert.equal(await page.locator('#freeze').isDisabled(),true);
   assert.match(await page.locator('#freeze').getAttribute('title'),/live frame before freezing/);
   // Clear replaces any foreground cue; under a hold it is the queued take.
   await page.evaluate(()=>{goLive(0);$('freeze').click();$('clear').click();});
   assert.notEqual(await text.textContent(),'');
   assert.equal(await page.locator('#preview .screen-text').textContent(),'');
   await page.keyboard.press('F7');
   assert.equal(await text.textContent(),'');
   await page.evaluate(()=>{goLive(0);$('freeze').click();closeOutput();});
   assert.equal(await page.evaluate(()=>ProMaxOutput.isFrozen()),false);
   assert.equal(await page.locator('#freeze').isDisabled(),true);
   // Feed the actual secondary Electron page via its real preload callback shape.
   const native=await context.newPage();native.on('pageerror',error=>errors.push(error.message));
   await native.addInitScript(()=>{window.promaxDesktop={onState(fn){window.applyNativeState=fn;},performance(){},youtubeStatus(){},key(){}};});
   await native.goto(home+'/desktop/output.html');
   const nativeSend=(text,more={})=>native.evaluate(({text,more})=>window.applyNativeState({text,black:false,settings:{color:'#181818',align:'center',fontSize:5},...more}),{text,more});
   const nativeText=native.locator('#stage .screen-text');
   await nativeSend('Held native frame');
   await nativeSend('Queue must not render',{frozen:true});
   assert.equal(await nativeText.textContent(),'Held native frame');
   await nativeSend('Still held',{frozen:true,black:true});
   assert.equal(await native.locator('#stage [data-freeze-cover]').count(),1);
   await nativeSend('Still held',{frozen:true});
   assert.equal(await nativeText.textContent(),'Held native frame');
   await nativeSend('Take now');
   assert.equal(await nativeText.textContent(),'Take now');
   assert.deepEqual(errors,[]);
   console.log('PASS: audience Freeze holds the actual frame, text fade, timer, video, and motion; Blackout wins; newest cue takes on release; native output state contract and YouTube guard.');
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
}
main().catch(error=>{console.error(error);process.exitCode=1;});

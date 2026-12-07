/* Real local decoding and output transport, with a four-second synthetic clip. */
const {_electron:electron}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
async function run(){
  const profile=await fs.mkdtemp(path.join(os.tmpdir(),'promax-transport-')),env={...process.env,PROMAX_TEST_DATA:profile},executablePath=process.argv[2];delete env.ELECTRON_RUN_AS_NODE;let app;const errors=[];
  const watchdog=setTimeout(()=>{console.error('Video transport timed out');app?.process().kill();process.exit(1);},90000);watchdog.unref();
  try{
    app=await electron.launch({executablePath,args:executablePath?[`--user-data-dir=${profile}`]:[path.join(__dirname,'..')],env,timeout:45000});const page=await app.firstWindow();page.on('pageerror',e=>errors.push(e.message));await page.waitForFunction(()=>window.ProMaxControls&&window.ProMaxVideoControls);await page.evaluate(()=>ProMaxControls.ready);
    await page.evaluate(async bytes=>{ProMaxFeatures.showTab('videos');await ProMaxFeatures.addVideos([new File([Uint8Array.from(atob(bytes),c=>c.charCodeAt(0))],'Transport example.webm',{type:'video/webm'})]);document.querySelector('#video-loop').checked=true;await ProMaxFeatures.playVideo(ProMaxFeatures.getVideos()[0]);},(await fs.readFile(path.join(__dirname,'../desktop/smoke-video.webm'))).toString('base64'));
    await page.evaluate(async()=>{
      const pending=ProMaxFeatures.playVideo(ProMaxFeatures.getVideos()[0]);
      goLive(0);
      await pending;
    });
    assert.equal(await page.evaluate(()=>!!state.video),false,'A late video load cannot replace a newer song cue');
    await page.evaluate(async()=>{
      const pending=ProMaxFeatures.playVideo(ProMaxFeatures.getVideos()[0]);
      toggleBlackout();
      await pending;
    });
    assert.deepEqual(await page.evaluate(()=>({blackout:state.black,video:!!state.video})),{blackout:true,video:false});
    await page.evaluate(()=>ProMaxFeatures.playVideo(ProMaxFeatures.getVideos()[0]));
    assert.deepEqual(await page.evaluate(()=>({blackout:state.black,video:!!state.video,visible:!!document.querySelector('#preview video')})),{blackout:true,video:true,visible:false},'A new video queues behind Blackout and cannot reveal itself');
    await page.evaluate(()=>toggleBlackout());
    assert.equal(await page.evaluate(()=>state.black),false,'Restore deliberately releases Blackout before exercising transport');
    const reads=await page.evaluate(async()=>{
      const original=storedAsset,assets=ProMaxFeatures.getVideos(),asset={...assets[0],id:'uncached-synthetic-video'};
      const blob=await original('get',null,'video:'+assets[0].id);
      await original('put',blob,'video:'+asset.id);
      assets.push(asset);
      let reads=0;
      storedAsset=(action,value,key)=>{
        if(action==='get'&&key==='video:'+asset.id)reads++;
        return original(action,value,key);
      };
      try{
        const first=ProMaxFeatures.playVideo(asset),second=ProMaxFeatures.playVideo(asset);
        goLive(0);
        await Promise.all([first,second]);
        return reads;
      }finally{
        assets.pop();
        storedAsset=original;
      }
    });
    assert.equal(reads,1,'Overlapping play requests share one read of an uncached video');
    await page.evaluate(()=>ProMaxFeatures.playVideo(ProMaxFeatures.getVideos()[0]));
    await page.waitForFunction(()=>ProMaxFeatures.videoSnapshot()?.duration>3&&document.querySelector('#preview video').currentTime>.4);await page.locator('#video-pause').click();
    const paused=await page.evaluate(()=>ProMaxFeatures.videoSnapshot().position);await page.waitForTimeout(350);assert.ok(Math.abs(await page.evaluate(()=>ProMaxFeatures.videoSnapshot().position)-paused)<.05);
    const emptyCue=await page.evaluate(()=>{const previous=selected;songs.push({id:'unprepared-draft',title:'Named draft without generated slides',lyrics:'Working lyrics',lines:4,slides:[]});selectSong('unprepared-draft');const before=state;document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}));const result={sameCue:state===before,transport:!!ProMaxFeatures.videoSnapshot()};selectSong(previous);ProMaxFeatures.showTab('videos');return result;});assert.equal(emptyCue.sameCue,true);assert.equal(emptyCue.transport,true,'An unprepared song cannot discard the active video transport');
    await app.evaluate(({screen})=>{const primary=screen.getPrimaryDisplay();screen.getAllDisplays=()=>[primary,{...primary,id:primary.id+1000,label:'Synthetic output'}];screen.getDisplayMatching=()=>primary;});
    const next=app.waitForEvent('window',p=>p.url().endsWith('/desktop/output.html'));await page.evaluate(()=>openOutput());const output=await next;await output.waitForFunction(()=>document.querySelector('#stage video')?.readyState>=2);
    await page.locator('#video-pause').click();await page.waitForTimeout(100);assert.ok(await page.evaluate(()=>ProMaxFeatures.videoSnapshot().position)<paused+.35,'Resume does not add the pause to the playhead');await page.locator('#video-pause').click();
    const range=page.locator('.video-transport input[type=range]');await range.focus();const before=await page.evaluate(()=>ProMaxFeatures.videoSnapshot().position);
    await range.evaluate(el=>{el.value='2';el.dispatchEvent(new Event('input',{bubbles:true}));});assert.ok(Math.abs(await page.evaluate(()=>ProMaxFeatures.videoSnapshot().position)-before)<.05,'Dragging only previews the target until committed');
    await range.evaluate(el=>el.dispatchEvent(new Event('change',{bubbles:true})));await page.waitForFunction(()=>Math.abs(document.querySelector('#preview video').currentTime-2)<.06);await output.waitForFunction(()=>Math.abs(document.querySelector('#stage video').currentTime-2)<.06);assert.equal(await page.evaluate(()=>state.video.paused),true);
    await range.focus();await page.keyboard.press('ArrowRight');await page.waitForFunction(()=>state.video.position>2);assert.equal(await range.evaluate(el=>el===document.activeElement),true,'Keyboard seeking retains focus');
    await page.getByRole('button',{name:'Back 10 seconds',exact:true}).click();assert.equal(await page.evaluate(()=>state.video.position),0);
    await page.getByRole('button',{name:'Forward 10 seconds',exact:true}).click();assert.equal(await page.evaluate(()=>state.video.ended),true);assert.equal(await page.locator('#video-pause').innerText(),'Replay');
    await page.locator('#video-pause').click();await page.waitForFunction(()=>!state.video.paused&&!state.video.ended&&document.querySelector('#preview video').currentTime<.5);
    await page.locator('#video-muted').uncheck();assert.equal(await page.locator('#preview video').evaluate(v=>v.muted),true);await output.waitForFunction(()=>document.querySelector('#stage video').muted===false);
    await page.evaluate(()=>toggleBlackout());assert.equal(await page.evaluate(()=>state.black),true);await page.evaluate(()=>ProMaxFeatures.seekVideo(1));await page.waitForTimeout(250);assert.equal(await output.locator('#stage video').count(),0);assert.equal(await page.evaluate(()=>state.video.position),1);
    await page.evaluate(()=>toggleBlackout());await output.waitForFunction(()=>document.querySelector('#stage video')?.currentTime>=1);assert.ok(await output.locator('#stage video').evaluate(v=>v.currentTime)<1.6,'Restore starts from the selected blackout position');
    assert.equal(await page.evaluate(()=>ProMaxFeatures.seekVideo(NaN)),false);assert.equal(await page.evaluate(()=>ProMaxFeatures.seekVideo(Infinity)),false);
    await page.locator('.video-transport-status').filter({hasText:'Playing'}).waitFor();await fs.mkdir(path.join(__dirname,'../test-results'),{recursive:true});await page.screenshot({path:path.join(__dirname,'../test-results/video-transport.png')});
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().find(w=>w.getTitle()==='ProMax Presenter').setSize(850,650));assert.equal(await page.locator('.video-transport').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);assert.equal(await page.locator('main>.workspace').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true,'Media rows and forms fit the narrow workspace');await page.screenshot({path:path.join(__dirname,'../test-results/video-transport-compact.png')});await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().find(w=>w.getTitle()==='ProMax Presenter').setSize(1440,940));
    await page.evaluate(()=>ProMaxFeatures.showTab('songs'));assert.equal(await page.evaluate(()=>ProMaxVideoControls.active),false);await page.evaluate(()=>ProMaxFeatures.showTab('videos'));assert.equal(await page.locator('.video-transport').count(),1);
    await page.locator('#video-loop').uncheck();await page.evaluate(()=>ProMaxFeatures.seekVideo(3.7));await page.waitForFunction(()=>state.video.ended===true);assert.equal(await page.evaluate(()=>state.video.paused),true);assert.equal(await page.locator('#video-pause').innerText(),'Replay');
    const end=await page.evaluate(()=>document.querySelector('#preview video').currentTime);await page.evaluate(()=>paint());await page.locator('#video-muted').check();await page.waitForTimeout(200);assert.ok(Math.abs(await page.evaluate(()=>document.querySelector('#preview video').currentTime)-end)<.06,'An ended clip does not restart on repaint or mute change');
    await page.locator('#video-pause').click();await page.waitForFunction(()=>document.querySelector('#preview video').currentTime<.4&&!state.video.paused);
    await page.evaluate(()=>document.querySelector('.video-transport').remove());await page.waitForFunction(()=>!ProMaxVideoControls.active);await page.evaluate(()=>ProMaxFeatures.showTab('videos'));assert.equal(await page.locator('.video-transport').count(),1);
    await page.evaluate(()=>goLive(0));assert.equal(await page.evaluate(()=>ProMaxVideoControls.active),false);assert.equal(await page.locator('.video-transport').count(),0);
    assert.deepEqual(errors,[]);console.log('PASS: video playhead/time remaining, drag/keyboard seek, ±10-second boundaries, pause/resume, real output sync, muted preview, blackout seek/restore, ended/replay without accidental restart, and panel/timer cleanup; '+(executablePath||'source'));
  }finally{clearTimeout(watchdog);await app?.close();if(path.dirname(profile)!==os.tmpdir()||!path.basename(profile).startsWith('promax-transport-'))throw Error('Unexpected profile path');await fs.rm(profile,{recursive:true,force:true});}
}
run().then(()=>process.exit(0),error=>{console.error(error);process.exit(1);});

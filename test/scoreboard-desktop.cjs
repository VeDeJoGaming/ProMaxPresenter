/* Real controls, saved state and native presentation with synthetic isolated data only. */
const {_electron:electron}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
async function run(){
  const profile=await fs.mkdtemp(path.join(os.tmpdir(),'promax-scoreboard-')),executablePath=process.argv[2],env={...process.env,PROMAX_TEST_DATA:profile};delete env.ELECTRON_RUN_AS_NODE;
  let app;const errors=[];const results=path.join(__dirname,'../test-results');await fs.mkdir(results,{recursive:true});
  const watchdog=setTimeout(()=>{console.error('Scoreboard check timed out');app?.process().kill();process.exit(1);},150000);watchdog.unref();
  async function launch(){app=await electron.launch({executablePath,args:executablePath?[`--user-data-dir=${profile}`]:[path.join(__dirname,'..')],env,timeout:45000});assert.equal(path.resolve(await app.evaluate(({app})=>app.getPath('userData'))).toLowerCase(),path.resolve(profile).toLowerCase());const page=await app.firstWindow();page.on('pageerror',e=>errors.push(e.message));await page.waitForFunction(()=>window.ProMaxScores&&window.ProMaxControls);await page.evaluate(()=>ProMaxControls.ready);return page;}
  try{
    let page=await launch();await page.evaluate(()=>{goLive(0);window.priorScoreCue=state;ProMaxFeatures.showTab('scores');});
    assert.equal(await page.locator('.score-team-row').count(),3);await page.locator('.score-plus').first().click();assert.equal(await page.evaluate(()=>state===priorScoreCue),true,'Preparing scores cannot replace current cue');
    await page.locator('.score-name').first().fill('Røde rever');await page.locator('.score-name').first().press('Tab');
    await page.locator('#score-step').fill('5');await page.locator('#score-step').press('Tab');await page.locator('.score-plus').first().click();assert.equal(await page.locator('.score-value').first().inputValue(),'6');
    await page.locator('#score-show').click();assert.equal(await page.locator('#preview .score-total').first().innerText(),'6');
    await app.evaluate(({screen})=>{const primary=screen.getPrimaryDisplay();screen.getAllDisplays=()=>[primary,{...primary,id:primary.id+1000,label:'Synthetic score output'}];screen.getDisplayMatching=()=>primary;});
    const opened=app.waitForEvent('window',p=>p.url().endsWith('/desktop/output.html'));await page.evaluate(()=>openOutput());const output=await opened;output.on('pageerror',e=>errors.push(e.message));
    await output.waitForFunction(()=>document.querySelector('.score-total')?.textContent==='6');await output.waitForFunction(()=>document.querySelector('.score-stage')?.clientWidth>0&&getComputedStyle(document.querySelector('.score-grid')).display==='grid');
    await page.locator('#score-hold').click();
    const scoresBeforeClear=await page.evaluate(()=>structuredClone(settings.scoreboard));
    await page.locator('#clear').click();
    await output.waitForFunction(()=>!document.querySelector('.score-stage'));
    assert.equal(await page.locator('#score-finish').isVisible(),false,'Clear ends the displayed score reveal');
    assert.deepEqual(await page.evaluate(()=>settings.scoreboard),scoresBeforeClear,'Clear does not reset saved scores');
    await page.locator('#score-show').click();
    await output.waitForFunction(()=>document.querySelector('.score-total')?.textContent==='6');
    await page.locator('#score-hold').click();
    await page.locator('.score-plus').first().click();
    await page.locator('.score-plus').nth(1).click();
    assert.deepEqual(await output.locator('.score-total').allTextContents(),['6','0','0']);
    await page.locator('#score-undo').click();
    assert.deepEqual(await output.locator('.score-total').allTextContents(),['6','0','0']);
    await page.evaluate(()=>ProMaxControls.redo());
    assert.match(await page.locator('#score-reveal').innerText(),/Lag 2/);
    await page.locator('#score-reveal').click();
    await output.waitForFunction(()=>document.querySelectorAll('.score-total')[1].textContent==='5');
    assert.equal(await output.locator('.score-total').first().innerText(),'6');
    await page.evaluate(()=>toggleBlackout());
    await page.locator('#score-finish').click();
    assert.equal(await page.evaluate(()=>state.black),true);
    await page.evaluate(()=>toggleBlackout());
    await output.waitForFunction(()=>document.querySelector('.score-total').textContent==='11');
    await page.locator('.score-minus').first().click();
    await page.locator('.score-minus').nth(1).click();
    await page.locator('.score-minus').nth(1).click();await output.waitForFunction(()=>document.querySelectorAll('.score-total')[1]?.textContent==='-5');
    await page.locator('#score-undo').click();await output.waitForFunction(()=>document.querySelectorAll('.score-total')[1]?.textContent==='0');await page.evaluate(()=>ProMaxControls.redo());await output.waitForFunction(()=>document.querySelectorAll('.score-total')[1]?.textContent==='-5');
    await page.evaluate(()=>toggleBlackout());await page.locator('.score-plus').first().click();assert.equal(await page.evaluate(()=>state.black),true);await output.waitForFunction(()=>document.querySelector('.score-stage')?.hidden);await page.evaluate(()=>toggleBlackout());await output.waitForFunction(()=>document.querySelector('.score-total')?.textContent==='11');
    await page.locator('.score-value').nth(2).fill('11');await page.locator('.score-value').nth(2).press('Tab');await page.locator('#score-ranked').check();await output.waitForFunction(()=>[...document.querySelectorAll('.score-total')].map(n=>n.textContent).join(',')==='11,11,-5');assert.deepEqual(await output.locator('.score-rank').allTextContents(),['01','01','03']);
    await page.locator('.score-value').first().fill('1.5');await page.locator('.score-value').first().press('Tab');assert.equal(await page.locator('.score-value').first().inputValue(),'11');
    await page.locator('.score-value').first().fill('');await page.locator('.score-value').first().press('Tab');assert.equal(await page.locator('.score-value').first().inputValue(),'11');
    await page.screenshot({path:path.join(results,'scoreboard-controls-3.png')});await output.screenshot({path:path.join(results,'scoreboard-output-3.png')});
    const before=await page.evaluate(()=>JSON.stringify(settings.scoreboard));await page.locator('#score-reset').click();await page.locator('#score-confirm-cancel').click();assert.equal(await page.evaluate(()=>JSON.stringify(settings.scoreboard)),before);
    await page.locator('#score-reset').click();await page.locator('#score-confirm-accept').click();await output.waitForFunction(()=>[...document.querySelectorAll('.score-total')].every(n=>n.textContent==='0'));await page.evaluate(()=>ProMaxControls.undo());await output.waitForFunction(()=>document.querySelector('.score-total')?.textContent==='11');
    await page.locator('.score-remove').last().click();await page.locator('#score-confirm-accept').click();assert.equal(await page.locator('.score-team-row').count(),2);assert.equal(await page.locator('.score-remove:disabled').count(),2);await output.waitForFunction(()=>document.querySelectorAll('.score-tile').length===2);await output.screenshot({path:path.join(results,'scoreboard-output-2.png')});
    for(let i=2;i<12;i++)await page.locator('#score-add').click();await output.waitForFunction(()=>document.querySelectorAll('.score-tile').length===12);await output.screenshot({path:path.join(results,'scoreboard-output-12.png')});
    await page.evaluate(()=>ProMaxControls.mutate('Large synthetic scoreboard',()=>{settings.scoreboard.teams=Array.from({length:64},(_,i)=>({id:'large-'+i,name:'Et langt lagnavn for kveldens quiz '+i,score:i%2?999999:-999999}));}));
    await output.waitForFunction(()=>document.querySelectorAll('.score-tile').length===64);assert.equal(await page.locator('#score-add').isDisabled(),true);
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('/desktop/output.html')).setBounds({x:0,y:0,width:1280,height:720}));
    assert.equal(await output.locator('.score-tile').evaluateAll(tiles=>tiles.every(tile=>{const total=tile.querySelector('.score-total');return total.getBoundingClientRect().width<=tile.clientWidth&&total.scrollWidth<=total.clientWidth+1&&tile.scrollHeight<=tile.clientHeight+1;})),true,'All 64 totals fit their tiles');await output.screenshot({path:path.join(results,'scoreboard-output-64.png')});
    await page.evaluate(()=>ProMaxControls.undo());assert.equal(await page.locator('.score-team-row').count(),12);
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().find(w=>w.getTitle()==='ProMax Presenter').setSize(850,650));await page.locator('#score-show').scrollIntoViewIfNeeded();assert.equal(await page.locator('#score-controls').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);await page.screenshot({path:path.join(results,'scoreboard-controls-compact.png')});
    await page.locator('.score-name').first().fill('W'.repeat(40));
    await page.locator('.score-name').first().press('Tab');
    await page.locator('#score-hold').click();
    await page.locator('.score-plus').first().click();
    assert.equal(await page.locator('#score-reveal').evaluate(button=>button.scrollWidth<=button.clientWidth+1&&button.offsetWidth<=button.parentElement.clientWidth),true,'A long team name fits the compact reveal button');
    await page.locator('#score-reveal').click();
    await page.locator('#score-finish').click();
    // Browsing and navigation cannot accidentally advance an old song while scores are live.
    await page.locator('#next').click();assert.equal(await page.evaluate(()=>!!state.scoreboard),true);await page.evaluate(()=>handleKey({key:'ArrowRight',target:document.body,preventDefault(){}}));assert.equal(await page.evaluate(()=>!!state.scoreboard),true);
    await page.evaluate(()=>{
      const key=current().slides[0].key;
      if(!key)throw Error('Expected a song shortcut in the fixture');
      handleKey({key,target:document.body,preventDefault(){}});
    });
    assert.equal(await page.evaluate(()=>!!state.scoreboard),true,'Song shortcuts leave the live scoreboard intact');
    await page.evaluate(()=>toggleBlackout());
    assert.equal(await page.locator('#score-show').isDisabled(),true,'An already live board cannot reset blackout');
    await page.evaluate(()=>toggleBlackout());
    // An intentional cue stops score updates from taking over its output.
    await page.evaluate(()=>goLive(0));await output.waitForFunction(()=>document.querySelector('.screen-text')?.textContent?.includes('Amazing grace'));await page.evaluate(()=>ProMaxFeatures.showTab('scores'));await page.locator('.score-plus').first().click();assert.equal(await output.locator('.score-stage').count(),0);
    await page.evaluate(async bytes=>{await ProMaxFeatures.addVideos([new File([Uint8Array.from(atob(bytes),c=>c.charCodeAt(0))],'Score test clip.webm',{type:'video/webm'})]);await ProMaxFeatures.playVideo(ProMaxFeatures.getVideos()[0]);ProMaxFeatures.showTab('scores');},(await fs.readFile(path.join(__dirname,'../desktop/smoke-video.webm'))).toString('base64'));
    await output.waitForFunction(()=>document.querySelector('video[data-cue]'));await page.locator('#score-show').click();await output.waitForFunction(()=>document.querySelector('.score-stage'));assert.equal(await output.locator('#stage video[data-cue]').count(),0);assert.equal(await output.locator('video[data-cue]').evaluateAll(videos=>videos.every(video=>video.paused&&video.muted)),true);assert.equal(await page.evaluate(()=>ProMaxFeatures.videoSnapshot()),null);
    await page.locator('.score-plus').first().focus();await page.keyboard.press('Space');const saved=await page.evaluate(()=>settings.scoreboard);await app.close();app=null;
    page=await launch();await page.evaluate(()=>ProMaxFeatures.showTab('scores'));assert.deepEqual(await page.evaluate(()=>settings.scoreboard),saved);assert.equal(await page.evaluate(()=>!!state.scoreboard),false,'Restart restores scores without going live automatically');assert.deepEqual(errors,[]);
    console.log('PASS: 2/3/12/64 teams, score steps/negative/direct/invalid input, ties/ranks, native output, blackout, undo/redo, safe reset/removal, keyboard, compact layout, cue isolation and restart; '+(executablePath||'source'));
  }finally{clearTimeout(watchdog);await app?.close();if(path.dirname(profile)!==os.tmpdir()||!path.basename(profile).startsWith('promax-scoreboard-'))throw Error('Unexpected score profile');await fs.rm(profile,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
}
run().then(()=>process.exit(0),e=>{console.error(e);process.exit(1);});

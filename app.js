const $=id=>document.getElementById(id);
const uid=()=>crypto.randomUUID();
const sample={id:uid(),title:'Amazing Grace',lyrics:'[Verse 1]\nAmazing grace! How sweet the sound\nThat saved a wretch like me!\nI once was lost, but now am found;\nWas blind, but now I see.\n\n[Verse 2]\n’Twas grace that taught my heart to fear,\nAnd grace my fears relieved;\nHow precious did that grace appear\nThe hour I first believed.',lines:4,slides:[]};
let meetingFolders=[],meetingSelected=null;
let songs=[],selected,liveIndex=-1,output=null,media=null,pdfUrl=null;
let settings={color:'#181818',fontSize:5,align:'center',glassPalette:'gold',glassAuto:true,glassVariant:'a'};
let state={text:'',black:false,pdf:null};
function parseLyrics(text,maxLines){return ProMaxLyrics.parse(text,maxLines);}
function notify(message){$('toast').textContent=message;$('toast').style.display='block';clearTimeout(notify.timeout);notify.timeout=setTimeout(()=>$('toast').style.display='none',3500);}
function current(){return songs.find(s=>s.id===selected);}
let lastSavedRaw=null,lastShadowAt=0,nativeSaveTimer=null,pendingSaveTimer=null,pendingSaveSince=0;
// Typing updates the model immediately. Coalesce the full-library serialization,
// localStorage write and undo snapshot instead of blocking every input event.
function scheduleSave(){
  if(!pendingSaveSince)pendingSaveSince=Date.now();
  clearTimeout(pendingSaveTimer);
  pendingSaveTimer=setTimeout(()=>save(),Math.max(0,Math.min(250,1000-(Date.now()-pendingSaveSince))));
  $('status').textContent='Saving changes...';
}
function flushPendingSave(){if(pendingSaveTimer!==null)return save();return true;}
function librarySnapshot(){return {schemaVersion:1,savedAt:Date.now(),songs,selected,settings,meetingFolders,meetingSelected};}
function save(){
  clearTimeout(pendingSaveTimer);pendingSaveTimer=null;pendingSaveSince=0;
  let raw;
  try{
    raw=JSON.stringify(librarySnapshot());
    // Recovery must remain independent when localStorage is full or unavailable.
    if(window.promaxDesktop?.saveLibrary){clearTimeout(nativeSaveTimer);nativeSaveTimer=setTimeout(()=>window.promaxDesktop.saveLibrary(raw),350);}
    localStorage.setItem('promax-library',raw);
    if(lastSavedRaw&&Date.now()-lastShadowAt>10000){try{localStorage.setItem('promax-library-recovery',lastSavedRaw);lastShadowAt=Date.now();}catch{}}
    lastSavedRaw=raw;
    $('status').textContent='All changes saved';return true;
  }catch(e){$('status').textContent='Save failed';notify(raw&&window.promaxDesktop?.saveLibrary?'Could not save to local storage. A separate recovery copy is being attempted in app data.':'Could not save automatically. Your latest changes are not saved.');return false;}
}
const libraryRows=new Map();
let songFavoritesOnly=false;
function songFavorites(){return new Set(Array.isArray(settings.songFavorites)?settings.songFavorites.filter(id=>typeof id==='string'):[]);}
function toggleSongFavorite(){const ids=songFavorites();if(ids.has(selected))ids.delete(selected);else ids.add(selected);settings.songFavorites=[...ids];save();renderLibrary();}
function renderLibrary(){
  const term=$('search').value,list=$('library'),visible=[],ids=new Set(songs.map(song=>song.id)),favorites=songFavorites();
  const source=songFavoritesOnly?songs.filter(song=>favorites.has(song.id)):songs;
  const results=ProMaxSongSearch.search(source,term);
  if(settings.songOrder==='manual')results.sort((a,b)=>a.index-b.index);
  if($('song-order'))$('song-order').value=settings.songOrder==='manual'?'manual':'alphabetical';
  for(const {song,snippet} of results){
    let row=libraryRows.get(song.id);
    if(!row){
      const button=document.createElement('button'),title=document.createTextNode(''),count=document.createElement('small');
      const excerpt=document.createElement('small');excerpt.className='song-search-excerpt';
      button.className='song';button.dataset.songId=song.id;button.append(title,count,excerpt);button.onclick=()=>selectSong(song.id);
      row={button,title,count,excerpt};libraryRows.set(song.id,row);
    }
    const title=song.title||'Untitled song',count=`${favorites.has(song.id)?'★ Favorite · ':''}${song.slides.length} slides`,active=song.id===selected;
    if(row.title.textContent!==title)row.title.textContent=title;
    if(row.count.textContent!==count)row.count.textContent=count;
    if(row.excerpt.textContent!==snippet)row.excerpt.textContent=snippet;
    row.excerpt.hidden=!snippet;
    if(row.button.classList.contains('active')!==active)row.button.classList.toggle('active',active);
    visible.push(row.button);
  }
  for(const id of libraryRows.keys())if(!ids.has(id))libraryRows.delete(id);
  if(list.children.length!==visible.length||visible.some((row,i)=>list.children[i]!==row))list.replaceChildren(...visible);
  $('song-search-results').textContent=term.trim()||songFavoritesOnly?`${visible.length} ${visible.length===1?'song':'songs'} found` : '';
  $('song-search-empty').hidden=visible.length>0||(!term.trim()&&!songFavoritesOnly);
  $('song-search-empty').textContent=songFavoritesOnly?'No matching favorites. Mark a song with ☆ Favorite, or turn off the filter.':'No songs found. Try a title or a few words from the lyrics.';
  $('song-favorites').textContent=`★ Favorites (${songs.filter(s=>favorites.has(s.id)).length})`;
  $('song-favorites').setAttribute('aria-pressed',String(songFavoritesOnly));
  $('song-favorite').textContent=favorites.has(selected)?'★ Favorited':'☆ Favorite';$('song-favorite').setAttribute('aria-pressed',String(favorites.has(selected)));
}
let libraryRenderFrame=null;
function scheduleLibraryRender(){
  if(libraryRenderFrame!==null)return;
  libraryRenderFrame=requestAnimationFrame(()=>{libraryRenderFrame=null;renderLibrary();});
}
function cleanEmptySongs(keepId){
  const cleaned=ProMaxSongSearch.cleanup(songs,keepId),kept=new Set(cleaned.map(s=>s.id)),removed=new Set(songs.filter(s=>!kept.has(s.id)).map(s=>s.id));
  if(!removed.size)return;
  songs=cleaned;
  for(const folder of meetingFolders)folder.items=folder.items.filter(item=>item.type!=='song'||!removed.has(item.songId));
}
function selectSong(id){selected=id;cleanEmptySongs(id);const s=current(),live=window.ProMaxControls?.liveSlide?.();liveIndex=live?.songId===id?s.slides.findIndex(slide=>slide.id===live.slideId):-1;$('title').value=s.title;$('lyrics').value=s.lyrics;$('lines').value=s.lines;renderLibrary();renderSlides();save();}
const backgroundPosters=new Map();
function addBackgroundPoster(container,url){
  const image=document.createElement('img');image.className='media';image.alt='';container.prepend(image);
  const shade=document.createElement('div');shade.className='shade';container.insertBefore(shade,image.nextSibling);
  if(!backgroundPosters.has(url)){
    const ready=new Promise(resolve=>{
      const video=document.createElement('video');video.muted=true;video.preload='auto';video.playsInline=true;
      const finish=value=>{clearTimeout(timeout);video.onloadeddata=null;video.onerror=null;video.pause();video.removeAttribute('src');video.load();resolve(value);};
      const timeout=setTimeout(()=>finish(null),8000);
      video.onloadeddata=()=>{try{const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;const scale=Math.max(320/video.videoWidth,180/video.videoHeight),width=video.videoWidth*scale,height=video.videoHeight*scale;canvas.getContext('2d').drawImage(video,(320-width)/2,(180-height)/2,width,height);finish(canvas.toDataURL('image/jpeg',.75));}catch{finish(null);}};
      video.onerror=()=>finish(null);video.src=url;video.load();
    });
    backgroundPosters.set(url,ready);if(backgroundPosters.size>8)backgroundPosters.delete(backgroundPosters.keys().next().value);
  }
  backgroundPosters.get(url).then(poster=>{if(poster&&image.isConnected)image.src=poster;});
}
function addMedia(container,previewOnly=false,section=''){if(settings.visual){ProMaxVisuals.mount(container,settings.visual,!previewOnly,{...settings,section});return;}if(!media)return;if(previewOnly&&media.type.startsWith('video/')){addBackgroundPoster(container,media.url);return;}const el=document.createElement(media.type.startsWith('video/')?'video':'img');el.className='media';el.src=media.url;if(el.tagName==='VIDEO'){el.muted=true;el.loop=true;el.autoplay=!previewOnly;el.preload='auto';el.playsInline=true;}container.prepend(el);const shade=document.createElement('div');shade.className='shade';container.insertBefore(shade,el.nextSibling);}
let slidesRenderKey='';
function renderSlides(){
  const s=current();if(!s)return;
  const appearance=['color','visual','visualPalette','visualColors','visualColor','visualMotion','glassPalette','glassAuto','glassVariant'].map(k=>settings[k]);
  const renderKey=JSON.stringify([s.id,s.slides,appearance,media?.url]);
  if(renderKey===slidesRenderKey){[...$('slides').children].forEach((card,i)=>card.classList.toggle('active',i===liveIndex));return;}
  slidesRenderKey=renderKey;
  for(const canvas of $('slides').querySelectorAll('canvas'))canvas.stop?.();
  $('slides').replaceChildren();$('slide-count').textContent=s.slides.length;
  if(!s.slides.length){const empty=document.createElement('div');empty.className='empty';empty.textContent='Paste your song above, then generate slides. Use [Verse 1], [Chorus] and [Bridge] to name sections.';$('slides').append(empty);}
  const fragment=document.createDocumentFragment();
  s.slides.forEach((slide,i)=>{
    const card=document.createElement('div');card.className='slide-card'+(i===liveIndex?' active':'');card.dataset.songId=s.id;card.dataset.slideId=slide.id;
    const thumb=document.createElement('div');thumb.className='thumbnail';thumb.style.background=settings.color;if(!slide.image)addMedia(thumb,true,slide.section);
    const caption=document.createElement('div');caption.className='caption';ProMaxPlayback.renderText(caption,slide);thumb.append(caption);thumb.onclick=()=>goLive(i);
    ProMaxPlayback.addSlideImage(thumb,caption,slide.image);
    const footer=document.createElement('div');footer.className='card-footer';const label=document.createElement('span');label.textContent=`${i+1} · ${slide.section}`;
    const key=document.createElement('input');key.maxLength=1;key.value=slide.key;key.title='Custom shortcut for this slide';key.setAttribute('aria-label',`Shortcut for slide ${i+1}`);key.oninput=()=>{slide.key=key.value.toLowerCase().trim();scheduleSave();};
    const edit=document.createElement('button');edit.className='slide-edit-button';edit.textContent='Edit';edit.setAttribute('aria-label','Edit slide '+(i+1));edit.onclick=()=>openSlideEditor(i);
    footer.append(label,edit,key);card.append(thumb,footer);fragment.append(card);
  });$('slides').append(fragment);
}
function regenerateSlides(){
  const song=current();if(!song)return;const live=window.ProMaxControls?.liveSlide?.();
  song.slides=ProMaxSlideRegeneration.reconcile(song.slides,parseLyrics(song.lyrics,song.lines));
  liveIndex=live?.songId===song.id?song.slides.findIndex(slide=>slide.id===live.slideId):-1;
  save();renderLibrary();renderSlides();notify(`${song.slides.length} slides ready`);
}
let countdownCue=null,presentationHold=null,blackoutLatched=false;
const countdownClock=ProMaxCountdown.create({onChange:updateCountdown});
const stopwatchClock=ProMaxCountdown.createStopwatch({onChange:value=>updateCountdown({...value,mode:'stopwatch'})});
const selectedTimerMode=()=>$('timer-mode')?.value==='stopwatch'?'stopwatch':'countdown';
const selectedTimerClock=()=>selectedTimerMode()==='stopwatch'?stopwatchClock:countdownClock;
function updateCountdown(value){
  if((value.mode||'countdown')!==selectedTimerMode())return;
  const name=selectedTimerMode()==='stopwatch'?'stopwatch':'countdown',title=name==='stopwatch'?'Stopwatch':'Countdown';
  const active=value.phase==='running'||value.phase==='paused',pause=$('countdown-pause'),stop=$('stop-countdown'),status=$('countdown-status');
  pause.disabled=!active;pause.textContent=(value.phase==='paused'?'Resume ':'Pause ')+name;stop.disabled=value.phase==='idle';stop.textContent='Stop '+name;$('countdown').textContent='Start '+name;
  const label={idle:'',running:title+' running',paused:title+' paused',finished:title+' finished'}[value.phase];if(status.textContent!==label)status.textContent=label;status.hidden=value.phase==='idle';
  if(countdownCue===state&&value.phase!=='idle'){
    state.countdown={seconds:value.seconds,mode:name,position:ProMaxCountdownOverlay.position(settings.countdownPosition)};
    if(!state.youtube&&!state.video)state.text=ProMaxCountdown.format(value.seconds);
    paint();
  }
}
function stopTimer(){countdownCue=null;countdownClock.stop();stopwatchClock.stop();if(state.countdown){delete state.countdown;if(!state.youtube&&!state.video)state.text='';paint();}}
function clearText(){
  const {section}=state,black=state.black||blackoutLatched;
  // A new token cancels any slow, in-flight media cue. Keep the operator's
  // background settings (including the current section look) and blackout.
  state={text:'',section,black,pdf:null};liveIndex=-1;
  stopTimer();window.ProMaxFeatures?.externalCue(true);window.ProMaxYouTube?.pauseAll(document);
  window.ProMaxMeetings?.trackCue(null);$('live-label').textContent='Background only';
  paint();renderSlides();
}
function startCountdown(){
  const stopwatch=selectedTimerMode()==='stopwatch',minutes=Number($('minutes').value);if(!stopwatch&&(!Number.isFinite(minutes)||minutes<=0||minutes>180)){notify('Choose a duration between 0 and 180 minutes.');return;}
  countdownCue=null;countdownClock.stop();stopwatchClock.stop();
  if(!state.youtube&&!state.video){state={text:'',black:false,pdf:null};$('live-label').textContent=stopwatch?'Stopwatch':'Countdown';}
  countdownCue=state;selectedTimerClock().start(minutes*60000);pauseHeldCountdown();
}
function pauseHeldCountdown(){
  if(!presentationHold||countdownCue!==state)return;
  const clock=selectedTimerClock();
  if(clock.snapshot().phase!=='running')return;
  presentationHold.timer={cue:state,clock};clock.pause();
}
function toggleCountdownPause(){
  if(countdownCue!==state)return;
  const clock=selectedTimerClock();
  if(presentationHold){
    if(presentationHold.timer?.cue===state){presentationHold.timer=null;notify('Countdown will stay paused after unfreeze.');}
    else if(clock.snapshot().phase==='paused')presentationHold.timer={cue:state,clock};
    if(presentationHold.timer)notify('Countdown will resume after unfreeze.');
    return;
  }
  if(clock.snapshot().phase==='paused')clock.resume();else clock.pause();
}
function goLive(i){const s=current();if(!s.slides.length)return;stopTimer();liveIndex=Math.max(0,Math.min(s.slides.length-1,i));state={text:s.slides[liveIndex].text,section:s.slides[liveIndex].section,biblePassage:s.slides[liveIndex].biblePassage,...(s.slides[liveIndex].image?{image:s.slides[liveIndex].image}:{}),black:false,pdf:null};$('live-label').textContent=`${s.title} · ${s.slides[liveIndex].section} · ${liveIndex+1}/${s.slides.length}`;paint();renderSlides();if(typeof updateVisualName==='function')updateVisualName();}
function paintScreenContent(doc,container,isOutput,value){const {settings,media,prepareYouTube,warmVideos,...state}=value;if(ProMaxScoreboard.render(doc,container,state))return;if(ProMaxYouTube.render(doc,container,state,isOutput))return;if(ProMaxVisuals.renderGlass(doc,container,{...state,settings,media},isOutput))return;for(const canvas of container.querySelectorAll('canvas[data-glass]'))canvas.stop?.();if(window.ProMaxPlayback?.render(doc,container,state,isOutput))return;const existing=container.querySelector('.screen-text');const mediaKey=settings.visual||media?.url||'';if(existing&&!state.black&&!state.pdf&&container.dataset.mediaKey===mediaKey){container.style.background=settings.color;ProMaxPlayback.renderLiveText(existing,state);existing.style.textAlign=settings.align;existing.style.fontSize=isOutput?settings.fontSize+'vw':($('preview').clientWidth*settings.fontSize/100)+'px';return;}container.dataset.mediaKey=mediaKey;ProMaxPlayback.clear(doc,container);container.replaceChildren();container.style.background=state.black?'#000':settings.color;if(state.black)return;if(state.pdf){const frame=doc.createElement('iframe');frame.src=state.pdf;frame.style.cssText='width:100%;height:100%;border:0;position:absolute;inset:0';frame.title='PDF presentation';container.append(frame);return;}if(settings.visual){ProMaxVisuals.mount(container,settings.visual,true);}else if(media){const el=doc.createElement(media.type.startsWith('video/')?'video':'img');el.className='media';el.src=media.url;if(el.tagName==='VIDEO'){el.muted=true;el.loop=true;el.autoplay=true;el.preload='auto';el.playsInline=true;}container.append(el);const shade=doc.createElement('div');shade.className='shade';container.append(shade);}const text=existing||doc.createElement('div');text.className='screen-text';ProMaxPlayback.renderLiveText(text,state);text.style.textAlign=settings.align;text.style.fontSize=isOutput?settings.fontSize+'vw':($('preview').clientWidth*settings.fontSize/100)+'px';container.append(text);}
function paintScreen(doc,container,isOutput,value=outputPayload()){
  const finish=ProMaxVisuals.beginBackground(doc,container,value);
  paintScreenContent(doc,container,isOutput,value);finish();ProMaxCountdownOverlay.render(doc,container,value);
}
function outputActive(){return window.promaxDesktop?nativeOutputActive:!!output&&!output.closed;}
function outputPayload(){
  return {...state,black:state.black||blackoutLatched,settings,media,
    prepareYouTube:window.ProMaxYouTubeLibrary?.prepared(),warmVideos:window.ProMaxFeatures?.videoUrls()||[]};
}
function youtubeFreezeReady(){return !state.youtube||!!window.ProMaxYouTubeLibrary?.freezeReady?.(state.youtube,output?.document);}
function toggleFreeze(){
  if(presentationHold){unfreeze();return;}
  if(!outputActive()||state.black||blackoutLatched||!youtubeFreezeReady())return;
  presentationHold={snapshot:structuredClone(outputPayload()),video:state.video,black:false,publishedBlack:null,timer:null};
  pauseHeldCountdown();paint();
}
function unfreeze(){
  const hold=presentationHold;if(!hold)return;
  presentationHold=null;
  if(hold.black){
    blackoutLatched=true;state.black=true;
    if(state.video===hold.video&&state.video){
      // A retained stage can resume the real media element directly, except
      // when unfreezing under blackout removes it from the DOM.
      const position=$('preview').querySelector('video[data-cue]')?.currentTime;
      state.video={...state.video,position:Number.isFinite(position)?position:state.video.position,
        at:Date.now(),command:'freeze-black:'+uid()};
    }
  }
  if(state.video&&state.video!==hold.video)state.video={...state.video,at:Date.now()};
  paint();
  if(hold.timer?.cue===state&&countdownCue===state)hold.timer.clock.resume();
}
window.ProMaxOutput={isFrozen:()=>!!presentationHold,isBlackout:()=>presentationHold?.black??!!(state.black||blackoutLatched),refresh:syncLiveStatus,heldYouTube:()=>presentationHold?.snapshot.youtube||null};
function paint(){
  if(blackoutLatched&&!presentationHold)state.black=true;
  if(countdownCue&&countdownCue!==state){countdownCue=null;countdownClock.stop();stopwatchClock.stop();}
  const value=outputPayload(),hold=presentationHold;
  if(window.promaxDesktop){
    if(!hold)window.promaxDesktop.publish(value);
    else if(hold.publishedBlack!==hold.black){
      window.promaxDesktop.publish({...hold.snapshot,frozen:true,black:hold.black});
      hold.publishedBlack=hold.black;
    }
  }
  // While the stage is held, the muted operator preview shows the next cue.
  // Its video stays parked at the queued start/seek point until it is taken.
  const preview=hold&&value.video?{...value,video:{...value.video,paused:true}}:value;
  ProMaxYouTube.warm(document,value.prepareYouTube);
  paintScreen(document,$('preview'),false,preview);window.ProMaxPlayback?.fit($('preview'));syncLiveStatus();
  if(output&&!output.closed){
    try{
      const stage=output.document.getElementById('stage');
      if(hold?.snapshot.youtube&&!stage.dataset.outputFrozen)ProMaxYouTube.freeze?.(output.document,true);
      ProMaxPlayback.freezeStage(stage,!!hold,hold?.black??value.black);
      if(!hold){paintScreen(output.document,stage,true,value);ProMaxPlayback.fit(stage);}
    }catch(e){notify('Reopen the presentation window.');}
  }
}
function syncLiveStatus(){
  const active=outputActive(),hold=presentationHold,black=hold?.black??!!(state.black||blackoutLatched);
  const indicator=document.querySelector('.live-dot');
  indicator.textContent=!active?'● OUTPUT OFF':black?'● BLACKOUT':hold?'● FROZEN':'● LIVE';
  indicator.dataset.mode=!active?'off':black?'black':hold?'frozen':'live';
  const previewTitle=$('output-preview-title'), previewLabel=hold?'NEXT PREVIEW':'LIVE PREVIEW';
  if(previewTitle&&previewTitle.textContent!==previewLabel)previewTitle.textContent=previewLabel;
  if(indicator.closest('.control')?.dataset.outputMode!==indicator.dataset.mode)
    indicator.closest('.control').dataset.outputMode=indicator.dataset.mode;
  $('blackout').setAttribute('aria-pressed',String(black));$('blackout').textContent=black?'Restore':'Blackout';$('blackout').title=black?'Restore audience output (Ctrl+B, F6)':'Black out the audience output (Ctrl+B, F6)';
  const button=$('freeze');if(button){
    const youtube=active&&!hold&&!black&&!youtubeFreezeReady();
    button.disabled=!active||!hold&&(black||youtube);
    button.setAttribute('aria-pressed',String(!!hold));button.textContent=hold?'Unfreeze':'Freeze';
    button.title=hold?'Take the preview to the audience (F7)':youtube?'Wait until YouTube has a live frame before freezing.':black?'Restore output before freezing':!active?'Start presentation to freeze the audience output':'Hold the current audience frame while preparing the next cue (F7)';
    const status=$('freeze-status');if(status){
      const message=hold?(black?'Blackout is active. The audience frame is still frozen behind it.':'Audience output is frozen. Preview shows the next cue.'):blackoutLatched?'Blackout is still active. Restore output to show the prepared cue.':youtube?'Waiting for a live YouTube frame before Freeze is available.':'';
      status.hidden=!message;if(status.textContent!==message)status.textContent=message;
    }
  }
  window.ProMaxMeetings?.markLive(active&&!hold);
}
function toggleBlackout(){
  if(presentationHold){presentationHold.black=!presentationHold.black;paint();return;}
  const black=!(blackoutLatched||state.black);
  blackoutLatched=black;
  if(state.video){const cue=state.video;const position=black?($('preview').querySelector('video')?.currentTime??cue.position):cue.position;
    state.video={...cue,position,at:Date.now(),command:'blackout:'+uid()};
  }
  state.black=black;paint();
}
let nativeOutputActive=false;let presentationBusy=false;
let outputWatcher=null;
function syncOutputButton(){
    const active=outputActive();
    if(!active&&presentationHold)unfreeze();
    $('open-output').textContent=active?'Stop presentation':'Start presentation';
    $('open-output').setAttribute('aria-pressed',String(active));
    $('open-output').setAttribute('aria-busy',String(presentationBusy));
    $('open-output').title=active?'Close presentation and release the display (Ctrl+Enter)':'Show presentation fullscreen on the second display (Ctrl+Enter)';
    syncLiveStatus();
}
function closeOutput(){
    if(output&&!output.closed)output.close();
    output=null;
    clearInterval(outputWatcher);
    outputWatcher=null;
    syncOutputButton();
}
async function openOutput(){
    if(presentationBusy)return;
    if(window.promaxDesktop){
        presentationBusy=true;syncOutputButton();
        try{paint();const result=await window.promaxDesktop.toggle(settings.presentationDisplay);nativeOutputActive=result.active;if(result.error)notify(result.error);}
        catch(error){notify('Could not change the presentation display.');}
        finally{presentationBusy=false;syncOutputButton();}
        return;
    }
    if(output&&!output.closed){closeOutput();return;}
    presentationBusy=true;
    syncOutputButton();
    let targetScreen=null;
    try{
        if(!window.getScreenDetails){notify('Automatic display placement requires a recent Edge or Chrome.');return;}
        let details;
        try{details=await window.getScreenDetails();}
        catch(error){notify('Allow window management in browser settings to use the second display.');return;}
        // Browsers expose display geometry, not Windows display numbers.
        targetScreen=details.screens.find(s=>!s.isPrimary&&s!==details.currentScreen)
            ||details.screens.find(s=>s!==details.currentScreen);
        if(!targetScreen){notify('Connect a second display and use Extend displays in Windows.');return;}
        output=window.open('','promax-output',`popup,fullscreen,left=${targetScreen.availLeft},top=${targetScreen.availTop},width=${targetScreen.availWidth},height=${targetScreen.availHeight}`);
        if(!output){notify('Allow popups, then click Start presentation again.');return;}
        const presentation=output;
        presentation.document.open();
        presentation.document.write('<!doctype html><html><head><title>ProMax • Presentation</title><style>html,body{margin:0;background:#000;width:100%;height:100%;overflow:hidden;font-family:Segoe UI,Arial,sans-serif;color:white}#stage{position:relative;width:100vw;height:100vh;display:grid;place-items:center}.media{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}.shade{position:absolute;inset:0;background:#0005}.screen-text{position:relative;white-space:pre-line;line-height:1.3;font-weight:600;width:90%;text-shadow:0 2px 8px #000}#tip{position:fixed;bottom:14px;right:14px;font-size:12px;background:#0009;padding:9px;border-radius:5px;opacity:.6}</style></head><body><div id="stage"></div><div id="tip" hidden>Double-click for fullscreen</div></body></html>');
        presentation.document.close();
        const enterFullscreen=()=>presentation.document.documentElement.requestFullscreen({screen:targetScreen,navigationUI:'hide'});
        presentation.document.body.ondblclick=()=>enterFullscreen().catch(()=>notify('Fullscreen was blocked by the browser.'));
        presentation.document.addEventListener('fullscreenchange',()=>{
            presentation.document.getElementById('tip').hidden=!!presentation.document.fullscreenElement;
        });
        presentation.document.addEventListener('keydown',handleKey);
        presentation.document.addEventListener('promax-youtube-status',syncLiveStatus);
        paint();
        // Opening on another screen preserves activation in supporting browsers.
        if(!presentation.document.fullscreenElement){
            try{await enterFullscreen();}
            catch(error){presentation.document.getElementById('tip').hidden=false;notify('Presentation is on the second display. Double-click it if fullscreen was blocked.');}
        }
        clearInterval(outputWatcher);
        outputWatcher=setInterval(()=>{
            if(presentation.closed){if(output===presentation)output=null;clearInterval(outputWatcher);outputWatcher=null;syncOutputButton();}
        },300);
    }catch(error){closeOutput();notify('Could not open presentation. Please try again.');}
    finally{presentationBusy=false;syncOutputButton();}
}
document.addEventListener('focusout',()=>flushPendingSave());
document.addEventListener('visibilitychange',()=>{if(document.hidden)flushPendingSave();});
window.addEventListener('beforeunload',()=>{flushPendingSave();clearTimeout(nativeSaveTimer);if(songs.length)window.promaxDesktop?.saveLibrary?.(JSON.stringify(librarySnapshot()));closeOutput();});
function runPresentationCommand(command){
  const id={'clear-text':'clear',blackout:'blackout',presentation:'open-output',freeze:'freeze'}[command];if(id)$(id)?.click();
}
function handlePresentationKey(event){
  const command=ProMaxPresentationKeys.command(event);if(!command)return false;
  event.preventDefault();if(!event.repeat)runPresentationCommand(command);return true;
}
function handleKey(e){
  if(e.defaultPrevented||handlePresentationKey(e))return;
  if(document.querySelector('dialog[open]'))return;
  if(e.target.isContentEditable||e.key===' '&&e.target.closest?.('button,a[href],[role=button],summary'))return;
  if(state.scoreboard&&['ArrowLeft','ArrowRight',' '].includes(e.key))return;if(window.ProMaxFeatures?.handleKey(e))return;if(document.getElementById('visual-library')?.open||document.getElementById('slide-editor')?.open)return;if(/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)||e.ctrlKey||e.altKey||e.metaKey)return;const key=e.key.toLowerCase();if(key==='arrowright'||key===' '){e.preventDefault();goLive(liveIndex+1);}else if(key==='arrowleft'){e.preventDefault();goLive(liveIndex-1);}else if(key==='escape'){e.preventDefault();if(!e.repeat)toggleBlackout();}else if(!state.scoreboard){const matches=current().slides.map((s,i)=>s.key===key?i:-1).filter(i=>i>=0);if(matches.length){e.preventDefault();goLive(matches.find(i=>i>liveIndex)??matches[0]);}}}
let dbPromise=new Promise((resolve,reject)=>{const request=indexedDB.open('promax-media',1);request.onupgradeneeded=()=>request.result.createObjectStore('assets');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
async function storedAsset(action,value,key='background'){const db=await dbPromise;return new Promise((resolve,reject)=>{const tx=db.transaction('assets',action==='get'?'readonly':'readwrite');const store=tx.objectStore('assets');const req=action==='get'?store.get(key):action==='delete'?store.delete(key):store.put(value,key);tx.oncomplete=()=>resolve(req.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}
function setMedia(file){settings.visual=null;save();if(media)URL.revokeObjectURL(media.url);media=file?{url:URL.createObjectURL(file),type:file.type}:null;renderSlides();paint();if(typeof updateVisualName==='function')updateVisualName();}
function bind(){ $('song-favorite').onclick=toggleSongFavorite;$('song-favorites').onclick=()=>{songFavoritesOnly=!songFavoritesOnly;renderLibrary();};$('new-song').onclick=()=>{const s={id:uid(),title:'Untitled song',lyrics:'',lines:4,slides:[]};songs.push(s);selectSong(s.id);$('title').focus();};$('search').oninput=scheduleLibraryRender;$('quick-text').oninput=()=>{settings.quickText=$('quick-text').value;scheduleSave();};$('minutes').oninput=()=>{settings.countdownMinutes=$('minutes').value;scheduleSave();};for(const id of ['title','lyrics','lines'])$(id).oninput=()=>{const s=current();s.title=$('title').value;s.lyrics=$('lyrics').value;s.lines=Number($('lines').value);scheduleSave();if(id==='title'||id==='lyrics')scheduleLibraryRender();};$('build').onclick=regenerateSlides;$('delete-song').onclick=()=>{if(window.ProMaxControls){ProMaxControls.remove({type:'song',songId:selected});return;}if(!confirm(`Delete “${current().title}”?`))return;songs=songs.filter(s=>s.id!==selected);if(!songs.length)songs.push({id:uid(),title:'Untitled song',lyrics:'',lines:4,slides:[]});selectSong(songs[0].id);};$('open-output').onclick=openOutput;$('previous').onclick=()=>goLive(liveIndex-1);$('next').onclick=()=>goLive(liveIndex+1);$('clear').onclick=clearText;$('blackout').onclick=toggleBlackout;if($('freeze'))$('freeze').onclick=toggleFreeze;for(const [id,prop]of [['color','color'],['font-size','fontSize'],['align','align']])$(id).oninput=()=>{settings[prop]=id==='font-size'?Number($(id).value):$(id).value;scheduleSave();paint();if(id==='color')renderSlides();};$('background').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{await storedAsset('put',file);setMedia(file);notify('Background saved for offline use');}catch(err){notify('Could not save this media. Try a smaller file.');}e.target.value='';};$('remove-background').onclick=async()=>{try{await storedAsset('delete');setMedia(null);}catch(e){notify('Could not remove the background.');}};$('show-text').onclick=()=>{stopTimer();state={text:$('quick-text').value,black:false,pdf:null};paint();$('live-label').textContent='Temporary text';};$('timer-mode').onchange=()=>{stopTimer();settings.timerMode=selectedTimerMode();$('minutes').hidden=selectedTimerMode()==='stopwatch';$('minutes').nextElementSibling.hidden=$('minutes').hidden;scheduleSave();updateCountdown({...selectedTimerClock().snapshot(),mode:selectedTimerMode()});};$('countdown-position').onchange=()=>{settings.countdownPosition=ProMaxCountdownOverlay.position($('countdown-position').value);scheduleSave();if(state.countdown){state.countdown.position=settings.countdownPosition;paint();}};$('countdown').onclick=startCountdown;$('countdown-pause').onclick=toggleCountdownPause;$('stop-countdown').onclick=stopTimer;updateCountdown(countdownClock.snapshot());$('pdf').onchange=e=>{const file=e.target.files[0];if(!file)return;stopTimer();if(pdfUrl)URL.revokeObjectURL(pdfUrl);pdfUrl=URL.createObjectURL(file);state={text:'',black:false,pdf:pdfUrl};paint();$('live-label').textContent=file.name;e.target.value='';};document.addEventListener('keydown',handleKey);window.addEventListener('resize',paint);}
async function init(){
  let data=null,recovered=false,invalid=false;
  try{const raw=localStorage.getItem('promax-library');if(raw){data=ProMaxLibraryData.parse(raw);lastSavedRaw=raw;}}catch{invalid=true;}
  if(!data)try{const raw=localStorage.getItem('promax-library-recovery');if(raw){data=ProMaxLibraryData.parse(raw);recovered=true;}}catch{}
  const native=window.promaxDesktop?.initialData;
  if(data&&native?.library){
    try{const migrated=ProMaxMigration.reunite(JSON.parse(localStorage.getItem('promax-library')),structuredClone(native.library));if(migrated){data=ProMaxLibraryData.normalize(migrated);recovered=true;}}catch{}
  }
  if(native?.library&&(!data||native.library.savedAt>data.savedAt)){data=structuredClone(native.library);recovered=true;}
  if(data){songs=data.songs;selected=data.selected;settings={...settings,...data.settings};meetingFolders=data.meetingFolders;meetingSelected=data.meetingSelected;}
  if(data){cleanEmptySongs();if(!songs.length)songs=[{id:uid(),title:'Untitled song',lyrics:'',lines:4,slides:[]}];}
  if(!songs.length){sample.slides=parseLyrics(sample.lyrics,4);songs=[sample];}
  selected=songs.some(s=>s.id===selected)?selected:songs[0].id;
  if(settings.color.toLowerCase()==='#142a39')settings.color='#181818';
  $('color').value=settings.color;$('font-size').value=settings.fontSize;$('align').value=settings.align;$('quick-text').value=settings.quickText||'';$('minutes').value=settings.countdownMinutes||5;$('countdown-position').value=ProMaxCountdownOverlay.position(settings.countdownPosition);$('timer-mode').value=settings.timerMode==='stopwatch'?'stopwatch':'countdown';$('minutes').hidden=selectedTimerMode()==='stopwatch';$('minutes').nextElementSibling.hidden=$('minutes').hidden;updateCountdown({...selectedTimerClock().snapshot(),mode:selectedTimerMode()});
  bind();ProMaxFilePicker.enhanceLabels();bindVisualLibrary();bindSlideEditor();selectSong(selected);paint();
  if(recovered||invalid)setTimeout(()=>notify(recovered?'Your library was recovered from a saved copy.':'The saved library could not be read. Your media files are still kept in app data.'),900);
  if(native?.notice)setTimeout(()=>notify(native.notice.message),1200);
  try{const file=await storedAsset('get');if(file&&!settings.visual)setMedia(file);}catch(e){notify('Media storage is unavailable in this browser.');}
}
if(window.promaxDesktop){
    window.promaxDesktop.onLibraryError?.(message=>{$('status').textContent='Recovery copy failed';notify(message);});
    window.promaxDesktop.onActive(active=>{nativeOutputActive=active;syncOutputButton();});
    window.promaxDesktop.onKey(value=>{if(ProMaxPresentationKeys.isCommand(value?.command))runPresentationCommand(value.command);else if(typeof value==='string')handleKey({key:value,target:{tagName:'BODY'},preventDefault(){}});});
}
init();

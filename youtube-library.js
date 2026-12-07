(() => {
  let entries=[],prepared=null,onlyEntry=null,command=0,preparation=0;
  let entryQueue=Promise.resolve();
  function entryOperation(action){const operation=entryQueue.then(action);entryQueue=operation.catch(()=>{});return operation;}
  const statuses=new Map(),outputPositions=new Map(),browserInfo=new Map();
  const iframeReady=new Set();
  const frozen=()=>window.ProMaxOutput?.isFrozen?.()===true;
  const nativeBrowser=!!window.promaxDesktop?.prepareYouTubeBrowser;
  const node=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e;};
  const button=(text,action)=>{const b=node('button',text);b.type='button';b.onclick=action;return b;};
  async function persist(next){
    await storedAsset('put',next,'youtube-list');entries=next;
    if(prepared)prepared=entries.find(entry=>entry.id===prepared.id)||null;
    if(onlyEntry&&!entries.some(entry=>entry.id===onlyEntry))onlyEntry=null;
  }
  function refresh(){ProMaxFeatures.showTab('videos',{preserveFocus:true});window.ProMaxMeetings?.render();}
  function refreshIfVisible(){if(document.querySelector('[data-tab="videos"][aria-pressed="true"]'))refresh();else window.ProMaxMeetings?.render();}
  async function add(url,title){
    const parsed=ProMaxYouTubeLinks.parse(url),entry={...parsed,id:uid(),title:title.trim()||'YouTube · '+parsed.videoId};
    await entryOperation(()=>persist([...entries,entry]));await prepare(entry);return entry;
  }
  async function prepare(entry){
    if(nativeBrowser&&window.ProMaxOutput?.heldYouTube?.()?.nativeBrowser){
      notify('Unfreeze the presentation before preparing YouTube.');
      return;
    }
    if(state.youtube?.nativeBrowser){
      refreshIfVisible();
      notify(state.youtube.id===entry.id?'This video is already on the presentation screen.':'Stop the live YouTube video before preparing another one.');
      return;
    }
    const attempt=++preparation;prepared=entry;
    if(nativeBrowser&&!entry.localAssetId){browserInfo.delete(entry.id);statuses.set(entry.id,'Opening browser…');}
    ProMaxYouTube.warm(document,entry.localAssetId||nativeBrowser?null:entry);refresh();paint();
    if(nativeBrowser)document.querySelector('[data-native-youtube-preview]')?.scrollIntoView({block:'center'});
    if(nativeBrowser&&!entry.localAssetId){try{await window.promaxDesktop.prepareYouTubeBrowser(entry);if(attempt===preparation)window.ProMaxYouTubeBrowserUI?.update();}catch(error){if(attempt===preparation)notify('Could not open YouTube: '+error.message);}}
  }
  function closePreview(id){
    if(prepared?.id!==id)return;
    preparation++;prepared=null;
    if(state.youtube?.id!==id){statuses.set(id,'Not prepared');browserInfo.delete(id);}
    ProMaxYouTube.warm(document,null);refreshIfVisible();paint();
    window.promaxDesktop?.closeYouTubePreview?.(id).catch(error=>notify('Could not close the YouTube preview: '+error.message));
  }
  function closeDetails(){
    const id=onlyEntry;if(!id)return;
    onlyEntry=null;
    if(prepared?.id===id)closePreview(id);
    else refresh();
    document.querySelector('[data-tab="videos"]')?.focus({preventScroll:true});
  }
  async function play(entry){
    if(entry.localAssetId){const asset=ProMaxFeatures.getVideos().find(a=>a.id===entry.localAssetId);if(!asset){notify('The local copy is missing. Attach it again before presenting.');return;}await ProMaxFeatures.playVideo(asset,{start:entry.start,meetingContext:window.ProMaxMeetings?.cueContext('youtube',entry.id)});return;}
    if(window.promaxDesktop&&!nativeOutputActive){prepare(entry);notify('Turn on Presentation before showing this YouTube video.');return;}
    const meetingContext=window.ProMaxMeetings?.cueContext('youtube',entry.id);
    if(nativeBrowser){
      const previousCue=state,previousBlackout=state.black;
      if(prepared?.id!==entry.id)await prepare(entry);
      if(!nativeOutputActive||state!==previousCue||state.black!==previousBlackout||prepared?.id!==entry.id)return;
      if(!browserInfo.get(entry.id)?.ready){notify('Wait for the video to load in the browser preview. Choose its quality there before showing it.');return;}
    }
    prepared=entry;stopTimer();ProMaxFeatures.externalCue();ProMaxYouTube.pauseAll(document);
    state={text:'',black:false,pdf:null,youtube:{...entry,nativeBrowser,position:entry.start||0,paused:false,muted:false,loop:false,command:++command}};
    window.ProMaxMeetings?.trackCue(meetingContext);
    $('live-label').textContent=entry.title;paint();refresh();
  }
  function control(action){
    const cue=state.youtube;if(!cue)return;
    const position=outputPositions.get(cue.id)??ProMaxYouTube.position(document,cue)??cue.position;
    state.youtube={...cue,position:action==='restart'?cue.start||0:position,restart:action==='restart',paused:action==='pause'?!cue.paused:cue.paused,command:++command};
    if(action==='stop'){state={text:'',black:false,pdf:null};$('live-label').textContent='Nothing live';}
    paint();refresh();
  }
  async function attach(entry,file){
    const [asset]=await ProMaxFeatures.addVideos([file]);
    if(!asset)throw Error('Choose a playable local video file.');
    return entryOperation(async()=>{
      if(!entries.some(current=>current.id===entry.id))throw Error('This YouTube entry was removed before attachment. The imported video remains in the Video library.');
      await persist(entries.map(current=>current.id===entry.id?{...current,localAssetId:asset.id}:current));
      refreshIfVisible();notify('Local copy attached. This entry now uses the local video.');
    });
  }
  function render(view){
    window.ProMaxControls?.changed();
    const section=node('section');section.className='youtube-library';if(!onlyEntry)section.append(node('h2','YouTube'));
    else{
      const toolbar=node('div');toolbar.className='feature-actions youtube-detail-actions';
      const close=button('✕ Close video details',closeDetails);close.dataset.youtubeDetailsClose=onlyEntry;
      toolbar.append(close);section.append(toolbar);
    }
    section.append(node('p',onlyEntry?'Prepare the video silently and choose its quality. Show it on presentation when you are ready.':nativeBrowser?'Prepare opens regular YouTube, plays silently for about 10 seconds, then pauses at the start. Select quality with the player’s gear menu. The same browser moves to the presentation display without reloading. Ads and buffering may still occur.':'Prepare the player before the meeting. YouTube needs internet; ads and buffering may occur. Attach a local video file for ad-free playback.'));
    const form=node('form');form.className='youtube-add';
    const link=node('input');link.type='url';link.required=true;link.placeholder='Paste YouTube video link…';link.setAttribute('aria-label','YouTube video link');link.id='youtube-link';
    const title=node('input');title.placeholder='Name (optional)';title.setAttribute('aria-label','YouTube video name');title.id='youtube-title';
    const submit=node('button','Add video');submit.type='submit';
    form.append(link,title,submit);form.onsubmit=async event=>{event.preventDefault();submit.disabled=true;try{await add(link.value,title.value);}catch(error){notify(error.message);submit.disabled=false;}};if(!onlyEntry)section.append(form);
    const videoIds=new Set(ProMaxFeatures.getVideos().map(video=>video.id));
    for(const entry of entries.filter(e=>!onlyEntry||e.id===onlyEntry)){
      const card=node('div');card.className='youtube-card';card.dataset.youtubeId=entry.id;
      const heading=node('div');heading.className='youtube-card-heading';heading.append(node('strong',entry.title));
      const missingCopy=entry.localAssetId&&!videoIds.has(entry.localAssetId);
      const status=node('small');status.dataset.youtubeStatus=entry.id;status.textContent=missingCopy?'Local copy missing · Attach it again':entry.localAssetId?'Local copy · No YouTube ads':statuses.get(entry.id)||'Not prepared';heading.append(status);card.append(heading);
      const actions=node('div');actions.className='feature-actions';const show=button(entry.localAssetId?'Play local copy':'Show on presentation',()=>play(entry));show.disabled=!!missingCopy;
      if(!entry.localAssetId)actions.append(button('Prepare',()=>prepare(entry)));
      actions.append(show,...(!onlyEntry?[button('＋ Meeting',()=>window.ProMaxMeetings?.add({type:'youtube',assetId:entry.id,title:entry.title}))]:[]));
      actions.append(ProMaxFilePicker.create({text:'Attach local copy',key:'youtube-local:'+entry.id,accept:'video/*,.mp4,.webm,.mov,.m4v',onFiles:files=>attach(entry,files[0])}));if(!onlyEntry)actions.append(button('Remove',async()=>{try{await remove(entry.id);}catch{notify('Could not remove this YouTube entry.');}}));card.append(actions);
      if(prepared?.id===entry.id&&!entry.localAssetId){const toolbar=node('div');toolbar.className='feature-actions youtube-preview-actions';const close=button('✕ Close preview',()=>closePreview(entry.id));close.dataset.youtubePreviewClose=entry.id;close.setAttribute('aria-label','Close preview for '+entry.title);toolbar.append(close);const preview=node('div');preview.className='youtube-preparation';if(nativeBrowser){preview.dataset.nativeYoutubePreview=entry.id;preview.textContent='Opening YouTube browser…';}else preview.dataset.youtubePreview=entry.id;card.append(toolbar,preview);}
      section.append(card);
    }
    if(state.youtube&&(!onlyEntry||state.youtube.id===onlyEntry)){const controls=node('div');controls.className='feature-actions';controls.append(button(state.youtube.paused?'Resume YouTube':'Pause YouTube',()=>control('pause')),button('Restart YouTube',()=>control('restart')),button('Stop YouTube',()=>control('stop')));section.append(controls);}
    if(state.youtube&&onlyEntry&&state.youtube.id!==onlyEntry){
      section.append(button('Stop live video · '+state.youtube.title,()=>control('stop')));
    }
    view.append(section);
    for(const preview of section.querySelectorAll('[data-youtube-preview]'))ProMaxYouTube.preview(preview,entries.find(e=>e.id===preview.dataset.youtubePreview));
    window.ProMaxYouTubeBrowserUI?.update();
  }
  document.addEventListener('promax-youtube-status',event=>{
    const data=event.detail;
    if(['browser','browser-prepared'].includes(data.type)&&prepared?.id!==data.id&&state.youtube?.id!==data.id)return;
    if(data.type==='error'&&data.code==='browser'&&data.message){if(data.id&&(state.youtube?.id!==data.id||state.youtube.command!==data.command))return;notify(data.message);if(state.youtube?.nativeBrowser&&state.youtube.id===data.id){state={text:'',black:true,pdf:null};paint();}return;}
    if(data.type==='browser'){
      const old=browserInfo.get(data.id);browserInfo.set(data.id,data);
      if(old?.isOutput!==data.isOutput||old?.ready!==data.ready)window.ProMaxOutput?.refresh?.();
    }
    if(data.type==='browser'&&data.isOutput&&!data.frozen&&!frozen()&&!state.black&&state.youtube?.nativeBrowser&&state.youtube.id===data.id)state.youtube.paused=data.paused;
    if(data.isOutput&&Number.isFinite(data.position))outputPositions.set(data.id,data.position);
    if(data.isOutput&&!frozen()&&data.type==='playing'&&!iframeReady.has(data.id)){
      iframeReady.add(data.id);window.ProMaxOutput?.refresh?.();
    }
    if(data.isOutput&&!frozen()&&['ended','error'].includes(data.type)&&iframeReady.delete(data.id))window.ProMaxOutput?.refresh?.();
    if(data.isOutput&&!frozen()&&data.type==='ended'&&state.youtube?.id===data.id&&!state.youtube.loop){state={text:'',black:false,pdf:null};paint();refresh();}
    if(entries.find(e=>e.id===data.id)?.localAssetId)return;
    const errors={100:'Video unavailable or private',101:'Embedding disabled by the video owner',150:'Embedding disabled by the video owner',153:'YouTube could not identify the app',network:'Cannot connect to YouTube'};
    const label=data.type==='error'?(errors[data.code]||'YouTube playback failed'):data.type==='browser'?`${data.quality} · ${data.buffered} s buffered · ${data.paused?'Paused':data.isOutput?'Playing on output':'Playing silently'}`:data.type==='browser-prepared'?'Preview finished · Choose quality in the player':data.type==='ready'?'Player ready · Video may still buffer':data.type==='blocked'?'Playback blocked · Use the player’s Play button':data.type==='buffering'?'Buffering…':data.type==='position'?null:data.type;
    if(label){statuses.set(data.id,label);for(const e of document.querySelectorAll('[data-youtube-status]'))if(e.dataset.youtubeStatus===data.id)e.textContent=label;}
  });
  window.promaxDesktop?.onYouTubeStatus(data=>document.dispatchEvent(new CustomEvent('promax-youtube-status',{detail:data})));
  document.querySelector('.workspace-tabs').addEventListener('click',event=>{if(event.target.closest('[data-tab="videos"]')){onlyEntry=null;refresh();}});
  const ready=(async()=>{try{entries=await storedAsset('get',null,'youtube-list')||[];if(document.querySelector('[data-tab="videos"][aria-pressed="true"]'))refresh();}catch{notify('Could not restore YouTube links.');}})();
  function remove(id){return entryOperation(async()=>{await persist(entries.filter(e=>e.id!==id));refreshIfVisible();});}
  function reorder(sourceId,targetId,after){return entryOperation(async()=>{
    const next=entries.slice(),i=next.findIndex(e=>e.id===sourceId),j=next.findIndex(e=>e.id===targetId);if(i<0||j<0||i===j)return;
    const [entry]=next.splice(i,1);next.splice(j+(after?1:0)-(i<j?1:0),0,entry);await persist(next);
  });}
  const withPortableEntries=task=>entryOperation(()=>task({
    entries,apply:values=>{entries=values;}
  }));
  const history={take:()=>structuredClone(entries),apply:value=>entryOperation(()=>persist(structuredClone(value)))};
  function freezeReady(cue,outputDoc){
    if(cue?.nativeBrowser){const info=browserInfo.get(cue.id);return !!(info?.ready&&info.isOutput);}
    return !!cue&&(outputDoc?ProMaxYouTube.isReady(outputDoc,cue):iframeReady.has(cue.id));
  }
  window.ProMaxYouTubeLibrary={freezeReady,render,add,play,prepare,closePreview,attach,ready,history,withPortableEntries,remove,reorder,list:()=>entries,prepared:()=>prepared?.localAssetId||nativeBrowser?null:prepared,
    clearFocus:()=>{onlyEntry=null;},focused:()=>entries.find(e=>e.id===onlyEntry),
    open:entry=>{ProMaxFeatures.showTab('videos');onlyEntry=entry.id;refresh();}};
})();

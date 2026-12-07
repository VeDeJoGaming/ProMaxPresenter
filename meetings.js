(() => {
  let activeItem=null,liveCue=null,marked=null;
  let orderTarget=null,orderDraft=[],orderBase=null,orderSaving=false;
  const liveRows=new Map(),liveFolders=new Map();
  const liveJump=document.createElement('button');liveJump.id='meeting-open-live';liveJump.type='button';liveJump.className='subtle wide';liveJump.textContent='Open live item';liveJump.hidden=true;liveJump.onclick=returnToLive;$('live-label').after(liveJump);
  const node=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e;};
  const button=(text,action,label)=>{const b=node('button',text);b.type='button';b.onclick=action;if(label)b.setAttribute('aria-label',label);return b;};
  const folder=()=>meetingFolders.find(f=>f.id===meetingSelected);
  function cueContext(type,id){
    if(typeof id!=='string'||!id)return null;
    const f=folder(),item=f?.items.find(i=>i.id===activeItem);if(!item)return null;
    const matches=type==='prepared'?['bible','text'].includes(item.type)&&item.id===id:item.type===type&&(type==='song'?item.songId:item.assetId)===id;
    return matches?{folderId:f.id,itemId:item.id}:null;
  }
  function trackCue(context){liveCue=context?{...context,cue:state}:null;markLive();}
  function liveSongTarget(){const live=window.ProMaxControls?.liveSlide?.();return live&&songs.some(song=>song.id===live.songId&&song.slides.some(slide=>slide.id===live.slideId))?live:null;}
  async function returnToLive(){
    if($('open-output').getAttribute('aria-pressed')!=='true'||window.ProMaxOutput?.isFrozen())return false;
    const f=meetingFolders.find(f=>f.id===liveCue?.folderId),item=f?.items.find(i=>i.id===liveCue?.itemId);
    if(item&&liveCue.cue===state){meetingSelected=f.id;await open(item);liveRows.get(f.id+':'+item.id)?.article.querySelector('.meeting-item-open')?.focus();return true;}
    const song=liveSongTarget();if(!song)return false;select(null);selectSong(song.songId);$('library').querySelector('.song.active')?.focus();return true;
  }
  function markLive(active=$('open-output').getAttribute('aria-pressed')==='true'){
    const frozen=!!window.ProMaxOutput?.isFrozen();
    if(frozen)active=false;
    markSongSequence();
    const valid=active&&liveCue?.cue===state&&meetingFolders.some(f=>f.id===liveCue.folderId&&f.items.some(i=>i.id===liveCue.itemId));
    const canJump=valid||active&&!!liveSongTarget(),jumpLabel=valid?'Open live item':'Open live song';
    if(liveJump.hidden===!!canJump)liveJump.hidden=!canJump;if(liveJump.textContent!==jumpLabel)liveJump.textContent=jumpLabel;
    const row=valid?liveRows.get(liveCue.folderId+':'+liveCue.itemId):null,folderFlag=valid?liveFolders.get(liveCue.folderId):null,mode=valid?((window.ProMaxOutput?.isBlackout?.()??state.black)?'blackout':'live'):'';
    if(marked?.row===row&&marked?.folderFlag===folderFlag&&marked?.mode===mode)return;
    if(marked?.row){delete marked.row.article.dataset.liveCue;marked.row.flag.hidden=true;}if(marked?.folderFlag)marked.folderFlag.hidden=true;
    const label=mode==='blackout'?'BLACKOUT':'LIVE';if(row){row.article.dataset.liveCue=mode;row.flag.textContent=label;row.flag.hidden=false;}if(folderFlag){folderFlag.textContent=label;folderFlag.hidden=false;}
    marked={row,folderFlag,mode};
  }
  function create(name) {
    const f={id:uid(),name:name.trim()||'Untitled meeting',items:[]};
    meetingFolders.push(f);meetingSelected=f.id;activeItem=null;save();render();showOverview();return f;
  }
  function select(id) {
    meetingSelected=id;activeItem=null;save();render();
    const f=folder(),item=f?.items.find(i=>i.id===f.selectedItem)||f?.items[0];
    if(item)open(item);else showOverview();
  }
  function add(item) {
    const f=folder();if(!f){notify('Choose or create a meeting folder first.');return;}
    f.items.push({...item,id:uid()});save();render();notify('Added to '+f.name);
  }
  function addSong(song=current()) {add({type:'song',songId:song.id,title:song.title});}
  function title(item) {
    if(item.type==='song')return songs.find(s=>s.id===item.songId)?.title||item.title+' (unavailable)';
    return item.title;
  }
  async function open(item,live=false) {
    const f=folder();if(!f?.items.some(i=>i.id===item.id))return;
    activeItem=item.id;f.selectedItem=item.id;save();render();
    if(['video','document','youtube'].includes(item.type)){
      await ProMaxFeatures.ready;if(item.type==='youtube')await ProMaxYouTubeLibrary.ready;
      if(activeItem!==item.id||folder()!==f)return;
    }
    if(item.type==='song'){
      const song=songs.find(s=>s.id===item.songId);if(!song){showMissing(item);return;}
      if(Array.isArray(item.slideOrder))showSongSequence(item,song,live);
      else{selectSong(song.id);if(live)goLive(0);}
    } else if(item.type==='bible'||item.type==='text'){
      // Presenting is explicit; selecting the entry only previews its prepared slides.
      showPrepared(item,live);
    } else if(item.type==='video'){
      const asset=ProMaxFeatures.getVideos().find(a=>a.id===item.assetId);
      if(!asset){showMissing(item);return;}
      ProMaxFeatures.openMeetingMedia('videos',asset.id);if(live)await ProMaxFeatures.playVideo(asset);
    } else if(item.type==='document'){
      const doc=ProMaxFeatures.getDocuments().find(d=>d.id===item.assetId);
      if(!doc){showMissing(item);return;}
      ProMaxFeatures.openMeetingMedia('presentations',doc.id);if(live)ProMaxFeatures.showDeck({...doc,type:'document'},0);
    } else if(item.type==='youtube'){
      const entry=ProMaxYouTubeLibrary.list().find(e=>e.id===item.assetId);
      if(!entry){showMissing(item);return;}
      ProMaxYouTubeLibrary.open(entry);if(live)await ProMaxYouTubeLibrary.play(entry);
    }
    if(['video','document','youtube'].includes(item.type)){const heading=$('feature-view').querySelector('h2');if(heading)heading.textContent=item.title;}
    render();
  }
  function editSourceSong(song){selectSong(song.id);render();}
  function markSongSequence(){
    const grid=$('song-sequence-preview');
    if(!grid)return;
    const current=ProMaxFeatures.liveSongSequence(), frozen=!!window.ProMaxOutput?.isFrozen();
    const matches=current?.itemId===grid.dataset.sequenceItem&&JSON.stringify(current.order)===grid.dataset.sequenceOrder;
    const mark=!frozen&&matches?String(current.index):'';
    if(grid.dataset.sequencePosition!==mark){
      grid.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed','false');
      if(mark)grid.querySelector('[data-sequence-index="'+mark+'"]')?.setAttribute('aria-pressed','true');
      grid.dataset.sequencePosition=mark;
    }
    const status=$('song-sequence-live-status');
    const label=frozen?'Publikumsbildet er fryst.':
      current?.itemId!==grid.dataset.sequenceItem?'':
      matches?'Valgt posisjon: '+(current.index+1)+' av '+current.order.length:
      'Avspillingen følger den gamle rekkefølgen til du viser et nytt lysbilde.';
    if(status&&status.textContent!==label)status.textContent=label;
  }
  function showSongSequence(item,song,live=false){
    ProMaxFeatures.showTab('songs');
    const view=$('feature-view'), api=window.ProMaxSongSequence;
    for(const child of document.querySelector('.workspace').children)if(child!==view&&child.id!=='meeting-banner'&&!child.classList.contains('workspace-tabs'))child.hidden=true;
    view.hidden=false;
    const actions=node('div');actions.className='feature-actions';
    actions.append(button('Endre sangrekkefølgen',()=>editSongOrder(item)),button('Rediger originalsangen',()=>editSourceSong(song)));
    const rows=api.resolve(item.slideOrder,song.slides), available=api.snapshot(rows), missing=rows.length-available.slides.length;
    const status=node('p');status.id='song-sequence-live-status';status.className='sequence-status';status.setAttribute('role','status');
    view.replaceChildren(node('h2',song.title),node('p','Sangrekkefølge for dette innslaget. Trykk et lysbilde for å vise det.'),actions,status);
    if(missing)view.append(node('p',missing+' lysbilde'+(missing===1?' mangler':'r mangler')+' i originalsangen og hoppes over. Oppdater rekkefølgen før møtet.'));
    if(!available.slides.length){view.append(node('p','Ingen lysbilder å vise. Endre rekkefølgen eller bruk originalsangen.'));return;}
    const grid=node('div');grid.id='song-sequence-preview';grid.className='sequence-grid';
    grid.dataset.sequenceItem=item.id;grid.dataset.sequenceOrder=JSON.stringify(available.order);
    const cue={type:'meeting-song',meetingItemId:item.id,title:song.title,...available,meetingContext:cueContext('song',song.id)};
    let playIndex=0;
    for(const [i,row] of rows.entries()){
      if(!row.slide){
        const absent=button(''+(i+1)+'. Lysbilde mangler',()=>{});absent.className='sequence-card';absent.disabled=true;grid.append(absent);continue;
      }
      const position=playIndex++,slide=row.slide;
      const b=button('',()=>ProMaxFeatures.showDeck(cue,position),'Vis '+(i+1)+': '+(slide.section||slide.label||'Lysbilde'));
      b.className='sequence-card';b.dataset.sequenceIndex=String(position);b.setAttribute('aria-pressed','false');
      b.append(node('strong',(i+1)+'. '+(slide.section||slide.label||'Lysbilde')),node('span',slide.text.trim()|| (slide.image?'Bildelysbilde':'Tomt lysbilde')));
      grid.append(b);
    }
    view.append(grid);markSongSequence();if(live)ProMaxFeatures.showDeck(cue,0);
  }
  function orderSong(){
    const f=meetingFolders.find(f=>f.id===orderTarget?.folderId), item=f?.items.find(i=>i.id===orderTarget?.itemId);
    return {item,song:item?.type==='song'?songs.find(s=>s.id===item.songId):null};
  }
  function songOrderAction(folderId,itemId){
    const f=folder(),item=f?.id===folderId?f.items.find(i=>i.id===itemId&&i.type==='song'):null;
    if(!item||!songs.some(s=>s.id===item.songId&&s.slides.length))return null;
    return ()=>editSongOrder(item);
  }
  function editSongOrder(chosen){
    const f=folder(), item=chosen||f?.items.find(i=>i.id===activeItem);
    const song=item?.type==='song'?songs.find(s=>s.id===item.songId):null;
    if(!song)return;
    if(!song.slides.length){notify('Lag lysbilder i originalsangen først.');return;}
    orderTarget={folderId:f.id,itemId:item.id};orderBase=JSON.stringify(item.slideOrder??null);
    orderDraft=Array.isArray(item.slideOrder)?item.slideOrder.slice():song.slides.map(s=>s.id);
    orderStatus.textContent='';orderDialog.showModal();drawOrder();
  }
  function drawOrder(focusIndex,action){
    const {song}=orderSong(), y=orderList.scrollTop;
    const rows=window.ProMaxSongSequence.resolve(orderDraft,song?.slides||[]);
    const choice=orderAvailable.value;
    const groups=window.ProMaxSongSequence.sections(song?.slides||[]);
    orderOptions=[...groups.map(g=>({name:g.name+' · '+g.ids.length+' lysbilde'+(g.ids.length===1?'':'r')+' (fra '+(g.index+1)+')',ids:g.ids})),
      ...(song?.slides||[]).map((s,i)=>({name:'Lysbilde '+(i+1)+' · '+(s.section||s.label||'Lysbilde')+' · '+s.text.replace(/\s+/g,' ').slice(0,50),ids:[s.id]}))];
    const groupOptions=node('optgroup');groupOptions.label='Deler av sangen';
    const singleOptions=node('optgroup');singleOptions.label='Enkeltlysbilder';
    orderOptions.forEach((entry,index)=>(index<groups.length?groupOptions:singleOptions).append(new Option(entry.name,String(index))));
    orderAvailable.replaceChildren(groupOptions,singleOptions);
    if(choice&&orderOptions[Number(choice)])orderAvailable.value=choice;
    orderList.replaceChildren(...rows.map((row,index)=>{
      const li=node('li'), line=node('div');line.className='sequence-editor-row';line.dataset.position=String(index);
      const slide=row.slide;
      const label=node('span',slide?(slide.section||slide.label||'Lysbilde')+' · '+(slide.text.trim().replace(/\s+/g,' ').slice(0,65)||'Bildelysbilde'):'Lysbilde mangler i originalsangen');
      label.className='sequence-editor-label';line.append(label);
      const act=(command,text,cb)=>{
        const b=button(text,cb,command+' posisjon '+(index+1));b.dataset.action=command;return b;
      };
      const up=act('Flytt opp','↑',()=>moveOrder(index,-1));
      const down=act('Flytt ned','↓',()=>moveOrder(index,1));
      const duplicate=act('Gjenta','Gjenta',()=>{
        if(orderDraft.length>=window.ProMaxSongSequence.MAX)return;
        orderDraft.splice(index+1,0,row.id);drawOrder(index+1,'Gjenta');
      });
      const remove=act('Fjern','×',()=>{orderDraft.splice(index,1);drawOrder(Math.min(index,orderDraft.length-1),'Fjern');});
      up.disabled=index===0;down.disabled=index===rows.length-1;duplicate.disabled=!slide||rows.length>=window.ProMaxSongSequence.MAX;
      line.append(up,down,duplicate,remove);li.append(line);return li;
    }));
    orderSummary.textContent=''+rows.length+' posisjon'+(rows.length===1?'':'er')+(rows.some(r=>!r.slide)?' · noen lysbilder mangler':'');
    orderSave.disabled=orderSaving||!rows.some(r=>!!r.slide);
    orderAvailable.disabled=!orderOptions.length||orderSaving;orderAdd.disabled=!orderOptions.length||orderDraft.length>=window.ProMaxSongSequence.MAX||orderSaving;
    orderList.scrollTop=y;
    if(Number.isInteger(focusIndex)&&focusIndex>=0){
      const line=orderList.querySelector('[data-position="'+focusIndex+'"]');
      line?.querySelector('[data-action="'+action+'"]:not(:disabled)')?.focus();
      line?.scrollIntoView({block:'nearest'});
    }
  }
  function moveOrder(index,delta){
    const target=index+delta;
    if(target<0||target>=orderDraft.length)return;
    [orderDraft[index],orderDraft[target]]=[orderDraft[target],orderDraft[index]];
    drawOrder(target,delta<0?'Flytt opp':'Flytt ned');
  }
  async function saveOrder(original=false){
    if(orderSaving||ProMaxControls.busy)return;
    const {item,song}=orderSong();
    if(!item||!song||orderBase!==JSON.stringify(item.slideOrder??null)){orderStatus.textContent='Sangen eller rekkefølgen har endret seg. Lukk og prøv igjen.';return;}
    const useOriginal=original||window.ProMaxSongSequence.isOriginal(orderDraft,song.slides);
    if(!useOriginal&&!window.ProMaxSongSequence.resolve(orderDraft,song.slides).some(x=>x.slide))return;
    orderSaving=true;orderSave.disabled=true;
    const draft=orderDraft.slice();
    await ProMaxControls.mutate('Endre sangrekkefølge',()=>{
      const target=orderSong().item;
      if(!target)return;
      if(useOriginal)delete target.slideOrder;else target.slideOrder=draft;
    });
    orderSaving=false;
    const result=orderSong().item;
    if(!result||(useOriginal?result.slideOrder!==undefined:JSON.stringify(result.slideOrder)!==JSON.stringify(draft))){orderStatus.textContent='Kunne ikke lagre rekkefølgen.';drawOrder();return;}
    orderDialog.close();
  }
  function showPrepared(item,live=false){
    ProMaxFeatures.showTab('songs');
    const view=$('feature-view');
    for(const child of document.querySelector('.workspace').children)if(child!==view&&child.id!=='meeting-banner'&&!child.classList.contains('workspace-tabs'))child.hidden=true;
    view.hidden=false;view.replaceChildren(node('h2',item.title),node('p','Prepared for this meeting · Click a slide to show it live'));
    if(item.priceGame)view.append(button('Rediger varer og priser',()=>ProMaxPriceGameUI.edit(folder().id,item.id)));
    const grid=node('div');grid.className='prepared-slides';
    item.slides.forEach((slide,index)=>{
      const b=node('div');
      b.className='prepared-slide';b.dataset.folderId=folder().id;b.dataset.itemId=item.id;b.dataset.slideId=slide.id;b.setAttribute('role','group');b.setAttribute('aria-label',item.title+', slide '+(index+1));b.dataset.selected='false';
      const image=slide.priceRound?window.ProMaxPriceGame?.image(item,slide):slide.image;
      const thumbnail=button('',()=>ProMaxFeatures.showDeck({type:'bible',meetingItemId:item.id,title:item.title,slides:item.slides},index), 'Show slide '+(index+1));thumbnail.className='thumbnail';thumbnail.setAttribute('aria-pressed','false');thumbnail.style.background=settings.color;if(!image)addMedia(thumbnail,true,slide.section);
      const text=node('div');text.className='caption';ProMaxPlayback.renderText(text,slide);thumbnail.append(text);
      ProMaxPlayback.addSlideImage(thumbnail,text,image);if(slide.priceRound)text.hidden=true;
      const footer=node('div');footer.className='card-footer';
      const label=node('span',`${index+1} · ${slide.section||slide.label||'Text'}`);
      const edit=button('Edit',()=>openPreparedSlideEditor(folder().id,item.id,slide.id),'Edit slide '+(index+1));edit.className='slide-edit-button';
      footer.append(label,edit);b.append(thumbnail,footer);grid.append(b);
    });grid.dataset.meetingItem=item.id;view.append(grid);
    if(live)ProMaxFeatures.showDeck({type:'bible',meetingItemId:item.id,title:item.title,slides:item.slides},0);
  }
  function showMissing(item){
    ProMaxFeatures.showTab('songs');const view=$('feature-view');
    for(const child of document.querySelector('.workspace').children)if(child!==view&&child.id!=='meeting-banner'&&!child.classList.contains('workspace-tabs'))child.hidden=true;
    view.hidden=false;view.replaceChildren(node('h2',item.title),node('p','This item is no longer in your library. Add a replacement or remove it from the folder.'));
  }
  function move(index,delta){const f=folder(),target=index+delta;if(!f||target<0||target>=f.items.length)return;[f.items[index],f.items[target]]=[f.items[target],f.items[index]];save();render();}
  function remove(index){const f=folder();if(!f)return;const [removed]=f.items.splice(index,1);if(!removed)return;const wasActive=activeItem===removed.id;if(wasActive){activeItem=null;delete f.selectedItem;}save();render();if(wasActive){const next=f.items[Math.min(index,f.items.length-1)];if(next)open(next);else showOverview();}}
  function showOverview(){
    ProMaxFeatures.showTab('songs');
    const overview=$('meeting-overview');
    $('meeting-banner').hidden=!folder();
    if(!folder()){overview.hidden=true;return;}
    for(const child of document.querySelector('.workspace').children)if(child!==overview&&child.id!=='meeting-banner'&&!child.classList.contains('workspace-tabs'))child.hidden=true;
    overview.hidden=false;overview.replaceChildren(node('h2',folder().name),node('p',folder().items.length?'Choose an item in the left sidebar to open its slides or video.':'This folder is empty. Add songs, Bible passages, videos or presentations using the left sidebar.'));
  }
  function render(){
    const f=folder();$('meeting-folders').replaceChildren();liveRows.clear();liveFolders.clear();
    $('meeting-folder-browser').hidden=!!f;
    document.querySelector('.workspace-tabs').hidden=false;
    meetingFolders.forEach(entry=>{const b=button('',()=>select(entry.id));b.className='meeting-folder';b.dataset.folderId=entry.id;b.setAttribute('aria-pressed',String(entry===f));const count=node('small',String(entry.items.length)),flag=node('span','LIVE');flag.className='meeting-folder-live';flag.hidden=true;count.append(flag);liveFolders.set(entry.id,flag);b.append(node('span','▱ '+entry.name),count);$('meeting-folders').append(b);});
    $('all-library').setAttribute('aria-pressed',String(!f));
    document.querySelector('[data-tab="songs"]').textContent=f?'Meeting':'Songs';
    $('song-library-area').hidden=!!f;$('meeting-plan').hidden=!f;$('meeting-banner').hidden=!f;
    $('add-song-meeting').hidden=!f||f.items.some(item=>item.type==='song'&&item.songId===selected);
    const songItem=f?.items.find(item=>item.id===activeItem&&item.type==='song');
    orderOpen.hidden=!songItem||!songs.some(s=>s.id===songItem.songId&&s.slides.length);
    orderView.hidden=!Array.isArray(songItem?.slideOrder)||(!$('feature-view').hidden&&Boolean($('song-sequence-preview')));
    if(!f){markLive();document.dispatchEvent(new Event('promax:meetings-rendered'));return;}
    updateNotes();
    $('meeting-folder-title').textContent=f.name;
    if(document.activeElement!==$('meeting-name'))$('meeting-name').value=f.name;
    $('meeting-items').replaceChildren();$('meeting-count').textContent=`${f.items.length} items`;
    const planned=window.ProMaxMeetingPlan?.schedule({startTime:ProMaxMeetingPlan.start(f.plannedStart),items:f.items});
    for(const [index,item] of f.items.entries()){
      const row=node('div');row.className='meeting-item'+(activeItem===item.id?' active':'');row.dataset.folderId=f.id;row.dataset.itemId=item.id;
      const grip=button('⠿',()=>{},'Move '+title(item)+' · Drag or use Alt+↑ / Alt+↓');grip.className='meeting-item-drag-handle';grip.title='Drag to move this item';
      const selectButton=button('',()=>open(item));selectButton.className='meeting-item-open';selectButton.setAttribute('aria-pressed',String(activeItem===item.id));selectButton.append(node('small',`${index+1} · ${item.type==='document'?'PowerPoint':item.type}${Array.isArray(item.slideOrder)?' · Egen rekkefølge':''}`),node('span',title(item)));
      const noteFlag=node('small','✎ Operator note');noteFlag.className='meeting-item-note';noteFlag.hidden=!item.operatorNotes?.trim();selectButton.append(noteFlag);
      const liveFlag=node('small','LIVE');liveFlag.className='meeting-item-live';liveFlag.hidden=true;selectButton.append(liveFlag);liveRows.set(f.id+':'+item.id,{article:row,flag:liveFlag});
      if(planned){const time=planned.rows[index],duration=ProMaxMeetingPlan.minutes(item.plannedMinutes);if(duration!==null||time.start!==null){const badge=node('small',(time.start!==null?ProMaxMeetingPlan.clock(time.start)+(duration!==null?' · ':''):'')+(duration!==null?ProMaxMeetingPlan.durationLabel(duration):''));badge.className='meeting-item-timing';selectButton.append(badge);}}
      const actions=node('div');actions.className='meeting-item-actions';
      actions.append(button('×',()=>remove(index),'Remove '+title(item)+' from this meeting'));
      row.append(selectButton,grip,actions);$('meeting-items').append(row);
    }
    if(!f.items.length)$('meeting-items').append(node('p','Add only what you need for this meeting.'));
    markLive();document.dispatchEvent(new Event('promax:meetings-rendered'));
  }
  function renderPicker(){
    const q=$('meeting-song-search').value;const list=$('meeting-song-options');list.replaceChildren();
    ProMaxSongSearch.search(songs,q).forEach(({song,snippet})=>{const option=button(song.title,()=>addSong(song));if(snippet){const excerpt=node('small',snippet);excerpt.className='song-search-excerpt';option.append(excerpt);}list.append(option);});
    if(!list.children.length)list.append(node('p','No matching songs.'));
  }
  const workspace=document.querySelector('.workspace');
  const aside=document.querySelector('aside'),browser=node('div');browser.id='meeting-folder-browser';
  const folderHeading=aside.querySelector('.section-title');browser.append(folderHeading,$('meeting-folders'),$('all-library'));aside.prepend(browser);
  $('meeting-plan').prepend(button('← Meetings',()=>select(null),'Back to meeting folders'));
  const planHeading=$('meeting-plan').querySelector('.section-title'),count=$('meeting-count');
  const folderTitle=node('span');folderTitle.id='meeting-folder-title';planHeading.replaceChildren(folderTitle,count);
  const addMenu=node('details');addMenu.id='meeting-add-content';addMenu.append(node('summary','＋ Add content'));
  for(const [label,tab] of [['Bible passages','bible'],['Videos & YouTube','videos'],['PowerPoint','presentations'],['Gjett prisen','price-game']])addMenu.append(button(label,()=>{addMenu.open=false;ProMaxFeatures.showTab(tab);render();}));
  addMenu.append(button('Text',()=>{addMenu.open=false;$('quick-text').closest('details').open=true;$('quick-text').focus();}));
  $('meeting-plan').append(addMenu);
  const orderOpen=button('Sangrekkefølge',()=>editSongOrder());orderOpen.id='meeting-song-order';orderOpen.hidden=true;
  const orderView=button('Vis møtets sangrekkefølge',()=>{const f=folder(),item=f?.items.find(i=>i.id===activeItem);if(item)open(item);});orderView.id='meeting-song-order-view';orderView.hidden=true;
  $('meeting-plan').append(orderOpen,orderView);
  const orderDialog=node('dialog');orderDialog.id='meeting-song-sequence-dialog';orderDialog.setAttribute('aria-labelledby','meeting-song-sequence-title');
  const orderHeading=node('h2','Sangrekkefølge i møtet');orderHeading.id='meeting-song-sequence-title';
  const orderAddRow=node('div');orderAddRow.className='sequence-add-controls';
  const orderLabel=node('label','Del eller lysbilde');const orderAvailable=node('select');orderAvailable.id='meeting-song-sequence-source';orderLabel.append(orderAvailable);
  let orderOptions=[];
  const orderAdd=button('Legg til sist',()=>{const entry=orderOptions[Number(orderAvailable.value)];if(!entry)return;if(orderDraft.length+entry.ids.length>window.ProMaxSongSequence.MAX){orderStatus.textContent='Du kan ha opptil '+window.ProMaxSongSequence.MAX+' posisjoner.';return;}orderDraft.push(...entry.ids);drawOrder(orderDraft.length-1,'Gjenta');});
  orderAddRow.append(orderLabel,orderAdd);
  const orderList=node('ol');orderList.className='sequence-editor-list';orderList.id='meeting-song-sequence-list';
  const orderSummary=node('p');orderSummary.setAttribute('role','status');
  const orderStatus=node('p');orderStatus.setAttribute('role','status');
  const orderActions=node('div');orderActions.className='dialog-actions';
  const orderSave=button('Lagre rekkefølge',()=>saveOrder());orderSave.className='primary';
  orderActions.append(button('Avbryt',()=>orderDialog.close()),button('Bruk originalrekkefølgen',()=>saveOrder(true)),orderSave);
  orderDialog.append(orderHeading,node('p','Rekkefølgen gjelder bare dette innslaget. Bruk Gjenta, eller legg til et helt vers eller refreng fra lista.'),orderAddRow,orderSummary,orderList,orderStatus,orderActions);
  document.body.append(orderDialog);
  const banner=node('div');banner.id='meeting-banner';banner.hidden=true;
  const name=node('input');name.id='meeting-name';name.setAttribute('aria-label','Meeting name');
  name.oninput=()=>{const f=folder();if(f){f.name=name.value;scheduleSave();render();}};
  banner.append(name,button('Delete folder',()=>{const f=folder();if(!f)return;if(window.ProMaxControls){ProMaxControls.remove({type:'folder',folderId:f.id});return;}if(!confirm(`Delete the folder “${f.name}”? Songs and media remain in your library.`))return;meetingFolders=meetingFolders.filter(entry=>entry!==f);meetingSelected=null;activeItem=null;save();ProMaxFeatures.showTab('songs');render();}));
  const notes=node('details');notes.id='meeting-notes';const noteHeading=node('summary','Operator notes'),noteInput=node('textarea');noteInput.id='meeting-operator-note';noteInput.rows=3;noteInput.maxLength=8000;noteInput.setAttribute('aria-label','Operator notes');noteInput.placeholder='Reminders for the operator…';
  const noteScope=node('select');noteScope.id='meeting-notes-scope';noteScope.setAttribute('aria-label','Notes for');const itemScope=node('option','Selected item');itemScope.value='item';const meetingScope=node('option','Whole meeting');meetingScope.value='meeting';noteScope.append(itemScope,meetingScope);const scopeLabel=node('label','Notes for ');scopeLabel.className='meeting-notes-scope';scopeLabel.append(noteScope);
  notes.append(noteHeading,node('p','Saved with this meeting. These notes never appear on the presentation screen.'),scopeLabel,noteInput);banner.append(notes);
  function noteTarget(){const f=folder();return (noteScope.value==='item'&&f?.items.find(item=>item.id===activeItem))||f;}
  function updateNotes(keepOpen=false){const target=noteTarget();if(!target)return;const key=folder().id+':'+target.id;
    itemScope.disabled=!folder().items.some(item=>item.id===activeItem);
    if(noteInput.dataset.target!==key){noteInput.dataset.target=key;noteInput.value=target.operatorNotes||'';notes.open=keepOpen||!!target.operatorNotes?.trim();}
    else if(document.activeElement!==noteInput)noteInput.value=target.operatorNotes||'';
    noteHeading.textContent='Operator notes · '+(target===folder()?'Meeting':title(target));
  }
  noteScope.onchange=()=>updateNotes(true);
  noteInput.oninput=()=>{const target=noteTarget();if(!target)return;target.operatorNotes=noteInput.value;scheduleSave();
    const row=[...$('meeting-items').children].find(row=>row.dataset.itemId===target.id),flag=row?.querySelector('.meeting-item-note');if(flag)flag.hidden=!noteInput.value.trim();
  };
  workspace.insertBefore(banner,workspace.querySelector('.workspace-tabs').nextSibling);
  const overview=node('section');overview.id='meeting-overview';overview.hidden=true;workspace.append(overview);
  const lyrics=document.querySelector('.editor');const fold=node('details');fold.id='lyrics-fold';fold.open=false;fold.append(node('summary','Edit lyrics & slide settings'));lyrics.replaceWith(fold);fold.append(lyrics);
  for(const panel of document.querySelectorAll('.control .panel')){
    const fold=node('details');fold.className='control-fold';const title=panel.querySelector('.section-title');fold.append(node('summary',title.textContent));title.remove();panel.replaceWith(fold);fold.append(panel);
  }
  $('new-meeting').onclick=()=>{$('meeting-new-name').value='';$('meeting-new').showModal();$('meeting-new-name').focus();};
  $('meeting-new-form').onsubmit=e=>{e.preventDefault();create($('meeting-new-name').value);$('meeting-new').close();};
  $('meeting-new-close').onclick=()=>$('meeting-new').close();
  $('all-library').onclick=()=>{select(null);};
  $('meeting-add-song').onclick=()=>{renderPicker();$('meeting-song-picker').showModal();};
  $('meeting-song-search').oninput=renderPicker;$('meeting-song-close').onclick=()=>$('meeting-song-picker').close();
  $('meeting-new-song').onclick=()=>{$('new-song').click();addSong();open(folder().items.at(-1));};
  const newSong=$('new-song').onclick;$('new-song').onclick=()=>{newSong();$('lyrics-fold').open=true;};
  $('add-song-meeting').onclick=()=>addSong();
  const originalLibrary=renderLibrary;renderLibrary=function(){originalLibrary();render();};
  const originalSelect=selectSong;selectSong=function(id){const result=originalSelect(id);$('meeting-banner').hidden=!folder();return result;};
  // Feature tabs hide other workspace content; the meeting context remains visible.
  document.querySelector('.workspace-tabs').addEventListener('click',()=>{$('meeting-banner').hidden=!folder();});
  $('quick-add-meeting').onclick=()=>{const text=$('quick-text').value.trim();if(!text){notify('Write the text you want to add first.');return;}add({type:'text',title:text.split('\n')[0].slice(0,80),slides:[{text,label:'Text'}]});};
  function onTab(){overview.hidden=true;banner.hidden=!folder();document.querySelector('.workspace-tabs').hidden=false;}
  function markSlide(id,index){const grid=$('feature-view').querySelector('.prepared-slides');if(!grid||grid.dataset.meetingItem!==id)return;[...grid.children].forEach((b,i)=>{b.dataset.selected=String(i===index);b.querySelector('.thumbnail').setAttribute('aria-pressed',String(i===index));});}
  const originalLive=goLive;goLive=function(index){const context=cueContext('song',selected),before=state,result=originalLive(index);if(state!==before)trackCue(context);return result;};
  window.ProMaxMeetings={create,select,add,addSong,open,move,remove,render,folder,onTab,markSlide,songOrderAction,markSongSequence,cueContext,trackCue,markLive,returnToLive,refresh:()=>{const f=folder();const item=f?.items.find(i=>i.id===f.selectedItem);render();if(item)open(item);else if(f)showOverview();else selectSong(selected)}};
  render();if(folder())select(meetingSelected);
})();

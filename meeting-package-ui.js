(() => {
  'use strict';
  const api=window.ProMaxMeetingPackage;
  const nodes=(tag,text)=>{const el=document.createElement(tag);if(text)el.textContent=text;return el;};
  const button=(id,name,action)=>{const el=nodes('button',name);el.id=id;el.type='button';el.onclick=action;return el;};
  const dialog=nodes('dialog');dialog.id='meeting-package';dialog.setAttribute('aria-labelledby','meeting-package-title');
  const heading=nodes('h2','Møtepakke');heading.id='meeting-package-title';
  const intro=nodes('p');intro.className='feature-help';
  const included=nodes('p');included.className='feature-help';
  const issues=nodes('ul');issues.className='meeting-package-issues';issues.hidden=true;
  const message=nodes('p');message.setAttribute('role','status');message.setAttribute('aria-live','polite');
  const noteChoice=nodes('label');noteChoice.className='check-label';
  const notes=nodes('input');notes.type='checkbox';notes.id='meeting-package-notes';noteChoice.append(notes,' Ta med operatørnotater');
  const actions=nodes('div');actions.className='dialog-actions';
  const close=button('meeting-package-close','Lukk',()=>dialog.close());
  const primary=button('meeting-package-save','Lagre møtepakke',finish);primary.className='primary';
  const file=nodes('input');file.type='file';file.id='meeting-package-input';file.accept='.promaxmeeting';file.hidden=true;
  actions.append(close,primary);dialog.append(heading,intro,included,issues,noteChoice,message,actions);document.body.append(dialog,file);
  const launch=button('meeting-package-export','Ta med møtet',startExport);
  $('meeting-plan').append(launch);
  const importButton=button('meeting-package-import','Åpne møtepakke',()=>file.click());
  $('meeting-folder-browser').append(importButton);
  file.onchange=()=>{const selected=file.files[0];file.value='';if(selected)startImport(selected);};
  let task=null, mode='', busy=false, epoch=0;
  notes.onchange=()=>{if(mode==='export'&&task)task.promisedNotes=notes.checked;};
  dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
  dialog.addEventListener('close',()=>{epoch++;task=null;});
  const setBusy=value=>{
    busy=value;dialog.setAttribute('aria-busy',String(value));close.disabled=value;primary.disabled=value||!task;notes.disabled=value;
  };
  function open(title,text,kind) {
    task=null;mode=kind;epoch++;
    heading.textContent=title;intro.textContent=text;included.textContent='';issues.hidden=true;issues.replaceChildren();notes.checked=false;noteChoice.hidden=kind!=='export';
    message.textContent='Sjekker møteinnhold …';primary.textContent=kind==='export'?'Lagre møtepakke':'Importer som nytt møte';
    setBusy(true);if(!dialog.open)dialog.showModal();return epoch;
  }
  function details(manifest,bytes) {
    const list=api.warnings(manifest);
    included.textContent=manifest.folder.items.length+' innslag · '+manifest.song.length+' sanger · '+manifest.video.length+' lokale videoer · '+manifest.document.length+' PowerPoint-presentasjoner'+(bytes>=1048576?' · '+(bytes/1048576).toFixed(1)+' MiB':'');
    issues.replaceChildren(...list.map(warning=>nodes('li',warning)));issues.hidden=!list.length;
    message.textContent=list.length?'Noen innslag må sjekkes før møtet.': 'Alle innslag ligger i pakken. Test gjerne lokale videoer før møtet.';
  }
  async function bytes64(blob) {
    const bytes=new Uint8Array(await blob.arrayBuffer());
    let text='';for(let i=0;i<bytes.length;i+=16384)text+=String.fromCharCode(...bytes.subarray(i,i+16384));
    return btoa(text);
  }
  function pngBase64(text) {
    const decoded=atob(text),bytes=new Uint8Array(decoded.length);
    for(let i=0;i<decoded.length;i++)bytes[i]=decoded.charCodeAt(i);
    return new Blob([bytes],{type:'image/png'});
  }
  async function readSlide(url) {
    let blob;
    if (typeof url==='string'&&url.startsWith('data:image/png;base64,')) {
      if (url.length>32*1024*1024) throw Error('Et lysbilde er for stort.');
      blob=pngBase64(url.slice(22));
    } else if (typeof url==='string'&&url.startsWith('file:')&&window.proMaxPrivate) {
      const result=await window.proMaxPrivate.readFile(url);
      if (result?.error||!result?.name.endsWith('.png')) throw Error('Et lagret PowerPoint-lysbilde mangler.');
      blob=pngBase64(result.data);
    } else throw Error('Et PowerPoint-lysbilde er ikke lagret lokalt.');
    await api.checkPng(blob);return blob;
  }
  async function collect(folder, catalogs) {
    const blobs=[],manifest={version:1,folder:api.safeFolder(folder,false),song:[],video:[],document:[],youtube:[],parts:[]};
    let bytes=0;
    function add(kind,blob) {
      bytes+=blob.size;
      if (bytes>=2*1024**3) throw Error('Møtepakken kan være opptil 2 GiB.');
      manifest.parts.push({kind,size:blob.size});blobs.push(blob);return blobs.length-1;
    }
    const seen=new Set();
    async function video(id) {
      if (manifest.video.some(v=>v.id===id)) return true;
      const asset=catalogs.video.get(id);
      if (!asset) return false;
      const blob=await storedAsset('get',null,'video:'+id);
      if (!(blob instanceof Blob)||!blob.size) return false;
      const mime=blob.type||asset.type||'video/mp4';
      manifest.video.push({id,name:asset.name,mime:/^video\/[a-z0-9!#$&^_.+-]+$/i.test(mime)?mime:'video/mp4',part:add('video',blob)});
      return true;
    }
    for (const item of manifest.folder.items) {
      if (!item.ref||seen.has(item.type+':'+item.ref)) continue;
      seen.add(item.type+':'+item.ref);
      const source=catalogs[item.type].get(item.ref);
      if (!source) continue;
      if (item.type==='song') manifest.song.push(source);
      if (item.type==='video') await video(source.id);
      if (item.type==='youtube') {
        if (!/^[A-Za-z0-9_-]{11}$/.test(source.videoId||'')) continue;
        const localAssetId=source.localAssetId&&await video(source.localAssetId)?source.localAssetId:null;
        manifest.youtube.push({id:source.id,title:source.title,videoId:source.videoId,start:Math.floor(source.start||0),localAssetId});
      }
      if (item.type==='document'&&source.slides?.length) {
        let slides=[];
        try {for(const url of source.slides) slides.push(await readSlide(url));}
        catch {slides=[];}
        if (slides.length) manifest.document.push({id:source.id,title:source.title,slides:slides.map(blob=>add('png',blob))});
      }
    }
    return {manifest:api.validate(manifest),blobs};
  }
  async function startExport() {
    const current=window.ProMaxMeetings.folder();
    if (!current||busy) return;
    const stamp=open('Ta med møtet','Lagre bare dette møtet. PowerPoint legges ved som ferdige lysbilder og appens globale bakgrunn følger ikke med.','export');
    try {
      await ProMaxControls.ready;
      const folder=structuredClone(current);
      const catalog={song:songs,video:ProMaxFeatures.getVideos(),document:ProMaxFeatures.getDocuments(),youtube:ProMaxYouTubeLibrary.list()};
      const data=await collect(folder,Object.fromEntries(Object.entries(catalog).map(([kind,list])=>[kind,new Map(structuredClone(list).map(a=>[a.id,a]))])));
      if (stamp!==epoch) return;
      task={...data,folder};details(data.manifest,data.blobs.reduce((n,b)=>n+b.size,0));
    } catch (error) {message.textContent=error.message;}
    finally {if(stamp===epoch)setBusy(false);}
  }
  async function startImport(chosen) {
    if (busy) return;
    const stamp=open('Åpne møtepakke','Møtet legges til som en egen kopi. Det som vises live, endres ikke.','import');
    try {
      const decoded=await api.decode(chosen);
      if (stamp!==epoch) return;
      task=decoded;details(decoded.manifest,chosen.size);heading.textContent='Åpne «'+decoded.manifest.folder.name+'»';
      intro.textContent='Møtet legges til som en egen kopi. Sangene deles ikke automatisk med andre.';
    } catch (error) {message.textContent=error.message;}
    finally {if(stamp===epoch)setBusy(false);}
  }
  async function applyPackage({manifest,parts}) {
    await ProMaxControls.ready;
    if (ProMaxControls.busy||window.ProMaxPrivateBusy) throw Error('Vent til den andre endringen er ferdig og prøv igjen.');
    const folderId=uid(), ids=Object.fromEntries(['song','video','document','youtube'].map(k=>[k,new Map(manifest[k].map(a=>[a.id,uid()]))]));
    const importedSongs=manifest.song.map(s=>({...s,id:ids.song.get(s.id),portableLocal:true}));
    const videos=manifest.video.map(v=>({
      id:ids.video.get(v.id),name:v.name,size:parts[v.part].size,type:v.mime
    }));
    const docs=[];
    for (const d of manifest.document) {
      const id=ids.document.get(d.id),slides=[];
      for (const [i,part] of d.slides.entries()) {
        const data=await bytes64(parts[part]);
        if (window.promaxDesktop) {
          const result=await window.proMaxPrivate?.writeFile({name:id+'/slide-'+String(i+1).padStart(4,'0')+'.png',data});
          if (typeof result!=='string'||!result.startsWith('file:')) throw Error(result?.error||'Kunne ikke lagre PowerPoint-lysbildene.');
          slides.push(result);
        } else slides.push('data:image/png;base64,'+data);
      }
      docs.push({id,title:d.title,slides,portablePreview:true});
    }
    const entries=manifest.youtube.map(e=>({
      id:ids.youtube.get(e.id),title:e.title,videoId:e.videoId,start:e.start,url:'https://www.youtube.com/watch?v='+e.videoId,
      ...(e.localAssetId?{localAssetId:ids.video.get(e.localAssetId)}:{})
    }));
    const items=manifest.folder.items.map(({ref,...item})=>{
      const next={...item,id:uid()};
      if(ids[item.type])next[item.type==='song'?'songId':'assetId']=ids[item.type].get(ref)||uid();
      return next;
    });
    const folder={...manifest.folder,id:folderId,items};
    if (ProMaxControls.busy||window.ProMaxPrivateBusy) throw Error('Vent til den andre endringen er ferdig og prøv igjen.');
    let failure;
    await ProMaxControls.mutate('Importer møtepakke',()=>ProMaxFeatures.withPortableMedia(media=>
      ProMaxYouTubeLibrary.withPortableEntries(async links=>{
        if (songs.length+importedSongs.length>10000||meetingFolders.length>=10000) throw Error('Biblioteket er fullt.');
        const nextVideos=[...media.videos,...videos], nextDocs=[...media.documents,...docs], nextLinks=[...links.entries,...entries];
        const write=async (v,d,y,keep)=>new Promise((resolve,reject)=>{
          dbPromise.then(db=>{
            const tx=db.transaction('assets','readwrite'),store=tx.objectStore('assets');
            tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error('Kunne ikke lagre mediefilene.'));
            try {
              for (const [i,asset] of videos.entries()) {
                const key='video:'+asset.id;
                if (keep) store.put(parts[manifest.video[i].part].slice(0,asset.size,asset.type),key);
                else store.delete(key);
              }
              store.put(v,'video-list');store.put(d,'presentations');store.put(y,'youtube-list');
            } catch (error) {tx.abort();reject(error);}
          },reject);
        });
        try {
          await write(nextVideos,nextDocs,nextLinks,true);
          songs=[...songs,...importedSongs];meetingFolders=[...meetingFolders,folder];
          if (!save()) {
            songs=songs.filter(s=>!importedSongs.some(a=>a.id===s.id));
            meetingFolders=meetingFolders.filter(f=>f.id!==folderId);
            save();
            await write(media.videos,media.documents,links.entries,false);
            throw Error('Ikke nok lokal lagringsplass til å importere møtet.');
          }
          media.apply(nextVideos,nextDocs);links.apply(nextLinks);
        } catch (error) {failure=error;throw error;}
      })
    ));
    if (failure) throw failure;
    if (!meetingFolders.some(f=>f.id===folderId)) throw Error('Møtet ble ikke importert.');
  }
  async function finish() {
    if (!task||busy) return;
    const stamp=epoch;
    setBusy(true);
    try {
      if(mode==='export'){
        const manifest={...task.manifest,folder:api.safeFolder(task.folder,task.promisedNotes??false)};
        const blob=api.encode(manifest,task.blobs),url=URL.createObjectURL(blob);
        const anchor=nodes('a');
        const base=manifest.folder.name.replace(/[<>:"/\\|?*\x00-\x1f]/g,'-').replace(/[. ]+$/,'').slice(0,100);
        anchor.download=(base||'Møte')+'.promaxmeeting';anchor.href=url;document.body.append(anchor);anchor.click();anchor.remove();
        setTimeout(()=>URL.revokeObjectURL(url),60000);
        message.textContent='Møtepakken er klar til å lagres. Åpne fila med «Åpne møtepakke» på den andre maskinen.';
        primary.hidden=true;
      } else {
        await applyPackage(task);
        message.textContent='Møtet er lagt til i biblioteket. Ingen innslag er sendt live.';
        primary.hidden=true;
      }
    } catch (error) {message.textContent=error.message;}
    finally {if(stamp===epoch)setBusy(false);}
  }
  dialog.addEventListener('close',()=>{primary.hidden=false;});
})();

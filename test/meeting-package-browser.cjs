/* Synthetic cross-profile offline round trip through the actual operator controls. */
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),http=require('node:http'),path=require('node:path');
const {chromium}=require('playwright');
async function run() {
  const project=path.join(__dirname,'..');
  const server=http.createServer(async(req,res)=>{
    try {
      const name=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html';
      if(!/^[\w.-]+\.(js|css|html)$/.test(name)&&!/^visuals\/[\w.-]+\.(svg|png)$/.test(name))throw Error();
      res.setHeader('Content-Type',{'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.svg':'image/svg+xml'}[path.extname(name)]);
      res.end(await fs.readFile(path.join(project,name)));
    } catch {res.writeHead(404);res.end();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const browser=await chromium.launch({headless:true,executablePath:process.env.PROMAX_BROWSER_PATH});
  try {
    const origin='http://127.0.0.1:'+server.address().port, errors=[];
    // Two seconds of synthetic orange pixels, VP9/WebM, no audio.
    const demoClip64='GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAALeEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHWTbuMU6uEElTDZ1OsggEjTbuMU6uEHFO7a1OsggLI7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsCrXsYMPQkBNgIxMYXZmNjEuNy4xMDNXQYxMYXZmNjEuNy4xMDNEiYhAn0AAAAAAABZUrmvIrgEAAAAAAAA/14EBc8WILPl025oELSacgQAitZyDdW5kiIEAhoVWX1ZQOYOBASPjg4QJ7yGq4JCwgUC6gSSagQJVsIRVuYEBElTDZ0B/c3OfY8CAZ8iZRaOHRU5DT0RFUkSHjExhdmY2MS43LjEwM3Nz2mPAi2PFiCz5dNuaBC0mZ8ilRaOHRU5DT0RFUkSHmExhdmM2MS4xOS4xMDEgbGlidnB4LXZwOWfIoUWjiERVUkFUSU9ORIeTMDA6MDA6MDIuMDAwMDAwMDAwAB9DtnVBGueBAKOugQAAgIJJg0IAA/ACNgA4JBwYSgAAMGAAABO///bVgAAj////7xGf////5loAAKOTgQCnAIYAQJKcAFAAAAMgAABUcKOTgQFNAIYAQJKcAE7gAAMgAABUcKOTgQH0AIYAQJKcAFAAAAMgAABUcKOTgQKbAIYAQJKcAE1AAAMgAABUcKOTgQNBAIYAQJKcAFAAAAMgAABUcKOTgQPoAIYAQJKcAE7gAAMgAABUcKOTgQSPAIYAQJKcAFAAAAMgAABUcKOTgQU1AIYAQJKcAEogAAMgAABUcKOTgQXcAIYAQJKcAFAAAAMgAABUcKOTgQaDAIYAwJKcAEogAAMgAABUcKOTgQcpAIYAQJKcAFAAAAMgAABUcBxTu2uRu4+zgQC3iveBAfGCAajwgQM=';
    const context1=await browser.newContext({acceptDownloads:true});
    const context2=await browser.newContext({acceptDownloads:true});
    for(const context of [context1,context2]) await context.route('**/*',r=>r.request().url().startsWith(origin)||!r.request().url().startsWith('http')?r.continue():r.abort());
    const source=await context1.newPage(), target=await context2.newPage();
    for(const page of [source,target]) {
      page.on('pageerror',error=>errors.push(error.message));
      await page.goto(origin);
      await page.evaluate(()=>ProMaxControls.ready);
    }
    await source.evaluate(async demoClip64=>{
      const canvas=document.createElement('canvas');canvas.width=64;canvas.height=36;canvas.getContext('2d').fillRect(1,1,10,10);
      const image=canvas.toDataURL('image/png'),clip=new File([Uint8Array.from(atob(demoClip64),c=>c.charCodeAt(0))],'scene.webm',{type:'video/webm'});
      const [video]=await ProMaxFeatures.addVideos([clip]);
      const songId=songs[0].id;
      await ProMaxFeatures.withPortableMedia(async catalog=>{
        const deck={id:'synthetic-deck',title:'Deck',slides:[image],portablePreview:true};
        const next=[...catalog.documents,deck];await storedAsset('put',next,'presentations');catalog.apply(catalog.videos,next);
      });
      await ProMaxYouTubeLibrary.withPortableEntries(async library=>{
        const list=[...library.entries,{id:'video-yt',videoId:'dQw4w9WgXcQ',start:4,title:'Nettsang'}];await storedAsset('put',list,'youtube-list');library.apply(list);
      });
      const f=ProMaxMeetings.create('Testmøte');
      f.operatorNotes='Bare for operatør';
      for(const item of [
        {type:'song',songId,title:'Sang'},
        {type:'video',assetId:video.id,title:'Klipp'},
        {type:'document',assetId:'synthetic-deck',title:'Deck'},
        {type:'bible',title:'Skriftsted',slides:[{id:'verse-one',text:'Skriftsted'}]},
        {type:'youtube',assetId:'video-yt',title:'Nettsang'},
        {type:'video',assetId:'missing',title:'Savnet klipp'}
      ]) ProMaxMeetings.add(item);
      goLive(0);toggleBlackout();window.packageLive=state;
    },demoClip64);
    await source.getByRole('button',{name:'Ta med møtet'}).click();
    await source.getByText('5. Nettsang – trenger internett (YouTube)',{exact:true}).waitFor();
    await source.getByText('6. Savnet klipp – innhold mangler',{exact:true}).waitFor();
    const downloaded=source.waitForEvent('download');
    await source.getByRole('button',{name:'Lagre møtepakke'}).click();
    const download=await downloaded;assert.equal(download.suggestedFilename(),'Testmøte.promaxmeeting');
    const buffer=await fs.readFile(await download.path());
    assert.equal(await source.evaluate(()=>state===packageLive&&state.black),true);
    await target.evaluate(()=>{goLive(0);toggleBlackout();window.packageLive=state;window.oldSong=songs[0].id;});
    await target.locator('#meeting-package-input').setInputFiles({name:'Testmøte.promaxmeeting',mimeType:'application/octet-stream',buffer});
    await target.getByRole('heading',{name:'Åpne «Testmøte»'}).waitFor();
    await target.getByRole('button',{name:'Importer som nytt møte'}).click();
    await target.getByText('Møtet er lagt til i biblioteket. Ingen innslag er sendt live.').waitFor();
    const result=await target.evaluate(async()=>{
      const f=meetingFolders.find(f=>f.name==='Testmøte'),song=songs.find(s=>s.id===f.items[0].songId);
      const movie=ProMaxFeatures.getVideos().find(a=>a.id===f.items[1].assetId);
      const stored=await storedAsset('get',null,'video:'+movie.id);
      return {name:f.name,count:f.items.length,notes:f.operatorNotes,live:state===window.packageLive&&state.black,
        sameSong:song.id===oldSong,localOnly:song.portableLocal,original:songs[0].id===oldSong,video:btoa(String.fromCharCode(...new Uint8Array(await stored.arrayBuffer()))),
        deck:ProMaxFeatures.getDocuments().find(d=>d.id===f.items[2].assetId)?.slides[0].startsWith('data:image/png;base64,'),
        bible:f.items[3].slides[0].text,web:ProMaxYouTubeLibrary.list().find(y=>y.id===f.items[4].assetId)?.start};
    });
    assert.deepEqual(result,{name:'Testmøte',count:6,notes:undefined,live:true,sameSong:false,localOnly:true,original:true,
      video:demoClip64,deck:true,bible:'Skriftsted',web:4});
    await target.getByRole('button',{name:'Lukk'}).click();
    await target.reload();await target.evaluate(()=>ProMaxControls.ready);
    await target.locator('.meeting-folder').filter({hasText:'Testmøte'}).click();
    await target.getByRole('button',{name:/PowerPoint Deck/}).click();
    await target.getByRole('button',{name:'Deck, slide 1'}).click();
    assert.equal(await target.evaluate(()=>state.image?.startsWith('data:image/png;base64,')),true);
    assert.equal(await target.locator('#feature-view img').evaluate(image=>image.naturalWidth),64);
    await target.getByRole('button',{name:/video Klipp/}).click();
    await target.getByRole('button',{name:'Show on presentation'}).click();
    await target.waitForFunction(()=>state.video?.url&&document.querySelector('#preview video')?.readyState>=2);
    assert.equal(await target.locator('#preview video').evaluate(v=>v.videoWidth),64);
    assert.deepEqual(errors,[]);
    console.log('PASS: offline separate-profile import/export, notes privacy, data round trip, collisions, live blackout untouched, PowerPoint preview after restart.');
  } finally {await browser.close();server.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});

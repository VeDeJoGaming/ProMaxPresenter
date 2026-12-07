/* Local binary meeting package: fixed header, bounded JSON, then uncompressed media.
 * Blob slices avoid converting large videos into base64 or extracting archive paths. */
(function (root) {
  'use strict';
  const magic = new TextEncoder().encode('PROMAXM1');
  const HEADER = 12, MAX_MANIFEST = 8 * 1024 * 1024, MAX_PACKAGE = 2 * 1024 ** 3;
  const MAX_SLIDE = 24 * 1024 * 1024;
  const types = new Set(['song','bible','text','video','document','youtube']);
  const invalid = () => { throw Error('Møtepakken er skadet eller har et format denne versjonen ikke støtter.'); };
  const object = value => value && typeof value === 'object' && !Array.isArray(value) ? value : invalid();
  const array = (value, max) => Array.isArray(value) && value.length <= max ? value : invalid();
  const str = (value, max, empty = '') => {
    if (value == null) return empty;
    if (typeof value !== 'string' || value.length > max) invalid();
    return value;
  };
  const id = value => str(value, 128) || invalid();
  const num = (value, max) => Number.isInteger(value) && value >= 0 && value <= max ? value : invalid();
  const title = value => str(value, 500, 'Uten navn').trim() || 'Uten navn';
  const distinct = (values, field = 'id') => {
    if (new Set(values.map(value => value[field])).size !== values.length) invalid();
    return values;
  };
  const image = value => {
    if (!value) return '';
    // Only pixels. Do not replay remote URLs, file URLs or imported SVG documents.
    if (typeof value !== 'string' || value.length > 2 * 1024 * 1024 ||
        !/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) invalid();
    return value;
  };
  function slide(value) {
    const s = object(value), result = {id:id(s.id),text:str(s.text,1000000),section:str(s.section,100),key:str(s.key,1)};
    if (s.label != null) result.label = str(s.label, 100);
    if (s.image) result.image = image(s.image);
    if (s.priceRound) {
      const round=object(s.priceRound);
      if (typeof round.answer !== 'boolean') invalid();
      result.priceRound = {id:id(round.id),answer:round.answer};
    }
    return result;
  }
  function song(value) {
    const s = object(value);
    return {id:id(s.id),title:title(s.title),lyrics:str(s.lyrics,1000000),lines:[2,4,6,8].includes(s.lines)?s.lines:4,
      slides:distinct(array(s.slides,10000).map(slide))};
  }
  function game(value, slides) {
    const g = object(value);
    if (g.version !== 1 || !['kr','€','$','£'].includes(g.currency)) invalid();
    const rounds = distinct(array(g.rounds,30).map(value => {
      const r = object(value), price=r.price;
      if (!Number.isFinite(price) || price < 0 || price > 999999999.99) invalid();
      return {id:id(r.id),name:str(r.name,80),description:str(r.description,200),price,image:image(r.image)};
    }));
    const ids = new Set(rounds.map(r => r.id));
    if (!rounds.length || slides.some(s => s.priceRound && !ids.has(s.priceRound.id))) invalid();
    return {version:1,currency:g.currency,rounds};
  }
  function safeFolder(value, notes) {
    const f = object(value);
    return {name:title(f.name),plannedStart:/^([01]\d|2[0-3]):[0-5]\d$/.test(f.plannedStart||'')?f.plannedStart:'',
      ...(notes&&f.operatorNotes?{operatorNotes:str(f.operatorNotes,8000)}:{}), items:array(f.items,1000).map(value => {
        const i = object(value);
        if (!types.has(i.type)) invalid();
        const out = {title:title(i.title),type:i.type};
        if (i.plannedMinutes != null) out.plannedMinutes = num(i.plannedMinutes, 1440);
        if (notes&&i.operatorNotes) out.operatorNotes = str(i.operatorNotes,8000);
        if (i.type==='text'||i.type==='bible') {
          out.slides = distinct(array(i.slides,10000).map(slide));
          if (i.type==='text'&&i.priceGame) out.priceGame = game(i.priceGame,out.slides);
          else if (out.slides.some(s => s.priceRound)) invalid();
        } else {
          const ref = i.type==='song'?i.songId:i.assetId;
          out.ref = ref != null ? id(ref) : (i.ref != null?id(i.ref):null);
          if (i.type==='song'&&i.slideOrder!=null) out.slideOrder=array(i.slideOrder,5000).map(id);
        }
        return out;
      })};
  }
  function validate(value) {
    const m=object(value);
    if (m.version !== 1) invalid();
    const parts=array(m.parts,10000).map(part => {
      const p=object(part);
      if (p.kind !== 'png' && p.kind !== 'video') invalid();
      return {kind:p.kind,size:num(p.size,p.kind==='png'?MAX_SLIDE:MAX_PACKAGE)||invalid()};
    });
    const used=new Set();
    function part(i, kind) {
      num(i,parts.length-1);
      if (parts[i].kind!==kind) invalid();
      used.add(i);
      return i;
    }
    const video=array(m.video,1000).map(value => {
      const a=object(value), mime=str(a.mime,100);
      if (!/^video\/[a-z0-9!#$&^_.+-]+$/i.test(mime)) invalid();
      return {id:id(a.id),name:title(a.name),mime,part:part(a.part,'video')};
    });
    const videoIds = new Set(video.map(v=>v.id));
    const document=array(m.document,1000).map(value=> {
      const a=object(value), slides=array(a.slides,1000).map(i=>part(i,'png'));
      if (!slides.length) invalid();
      return {id:id(a.id),title:title(a.title),slides};
    });
    const youtube=array(m.youtube,1000).map(value => {
      const a=object(value);
      if (!/^[A-Za-z0-9_-]{11}$/.test(a.videoId||'')) invalid();
      const localAssetId=a.localAssetId==null?null:id(a.localAssetId);
      if (localAssetId&&!videoIds.has(localAssetId)) invalid();
      return {id:id(a.id),title:title(a.title),videoId:a.videoId,start:num(a.start,86400),localAssetId};
    });
    if (used.size!==parts.length) invalid();
    const folder=safeFolder(m.folder,true);
    const records={song:distinct(array(m.song,1000).map(song)),video:distinct(video),document:distinct(document),youtube:distinct(youtube)};
    const allowed=new Set(folder.items.map(i=>i.type+':'+i.ref));
    for (const a of youtube) if (a.localAssetId) allowed.add('video:'+a.localAssetId);
    for (const [kind,list] of Object.entries(records)) if (list.some(a=>!allowed.has(kind+':'+a.id))) invalid();
    return {version:1,folder,...records,parts};
  }
  function warnings(manifest) {
    const records=Object.fromEntries(['song','video','document','youtube'].map(k=>[k,new Map(manifest[k].map(a=>[a.id,a]))]));
    return manifest.folder.items.flatMap((item,index) => {
      const label=(index+1)+'. '+item.title;
      if (item.type==='text'||item.type==='bible') return item.slides.some(s=>s.text.trim()||s.image||s.priceRound)?[]:[label+' – ingen ferdige lysbilder'];
      const asset=records[item.type].get(item.ref);
      if (!asset) return [label+' – innhold mangler'];
      if (item.type==='song') {
        const source=new Map(asset.slides.map(s=>[s.id,s]));
        const slides=Array.isArray(item.slideOrder)?item.slideOrder.map(id=>source.get(id)):asset.slides;
        if (slides.some(s=>!s)) return [label+' – rekkefølgen inneholder lysbilder som mangler'];
        if (!slides.some(s=>s.text.trim()||s.image)) return [label+' – ingen ferdige lysbilder'];
      }
      if (item.type==='youtube'&&!asset.localAssetId) return [label+' – trenger internett (YouTube)'];
      return [];
    });
  }
  function encode(manifest, blobs) {
    const clean=validate(manifest), json=new TextEncoder().encode(JSON.stringify(clean));
    if (json.length>MAX_MANIFEST) throw Error('Møtepakken har mer enn 8 MiB med tekst eller lysbildebilder.');
    if (blobs.length!==clean.parts.length||blobs.some((b,i)=>!(b instanceof Blob)||b.size!==clean.parts[i].size)) invalid();
    if (HEADER+json.length+blobs.reduce((n,b)=>n+b.size,0)>MAX_PACKAGE) throw Error('Møtepakken kan være opptil 2 GiB.');
    const header=new Uint8Array(HEADER);
    header.set(magic);
    new DataView(header.buffer).setUint32(magic.length,json.length);
    return new Blob([header,json,...blobs],{type:'application/octet-stream'});
  }
  async function checkPng(blob) {
    if (blob.size<45||blob.size>MAX_SLIDE) invalid();
    const b=new Uint8Array(await blob.slice(0,33).arrayBuffer());
    if ([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82].some((n,i)=>b[i]!==n)) invalid();
    const view=new DataView(b.buffer), width=view.getUint32(16),height=view.getUint32(20);
    if(!width||!height||width>8192||height>8192||width*height>32*1024**2) invalid();
    const end=new Uint8Array(await blob.slice(-12).arrayBuffer());
    if ([0,0,0,0,73,69,78,68,174,66,96,130].some((n,i)=>end[i]!==n)) invalid();
  }
  async function decode(blob) {
    if (!(blob instanceof Blob)||blob.size<HEADER||blob.size>MAX_PACKAGE) invalid();
    const header=new Uint8Array(await blob.slice(0,HEADER).arrayBuffer());
    if (magic.some((n,i)=>header[i]!==n)) invalid();
    const length=new DataView(header.buffer).getUint32(magic.length);
    if (!length||length>MAX_MANIFEST||HEADER+length>blob.size) invalid();
    let json;
    try {json=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await blob.slice(HEADER,HEADER+length).arrayBuffer()));}
    catch {invalid();}
    const manifest=validate(json), parts=[];
    let offset=HEADER+length;
    for (const p of manifest.parts) {
      if (offset+p.size>blob.size) invalid();
      const slice=blob.slice(offset,offset+p.size,p.kind==='png'?'image/png':'');
      if (p.kind==='png') await checkPng(slice);
      parts.push(slice);offset+=p.size;
    }
    if (offset!==blob.size) invalid();
    return {manifest,parts};
  }
  const api={encode,decode,warnings,safeFolder,validate,checkPng};
  if (typeof module!=='undefined'&&module.exports) module.exports=api;else root.ProMaxMeetingPackage=api;
})(globalThis);

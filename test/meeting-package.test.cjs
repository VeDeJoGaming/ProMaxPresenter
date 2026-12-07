const test = require('node:test'), assert = require('node:assert/strict');
const {encode,decode,warnings,validate,safeFolder}=require('../meeting-package.js');

const png=new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jWkgAAAAASUVORK5CYII=','base64')]);
function fixture(){
  return {version:1,folder:{name:'Ungdomsmøte',operatorNotes:'Not to include by default',items:[
    {type:'song',title:'Åpningssang',ref:'s'},
    {type:'text',title:'Velkommen',slides:[{id:'welcome',text:'Velkommen'}]},
    {type:'video',title:'Klipp',ref:'v'},{type:'document',title:'Bilder',ref:'d'},
    {type:'youtube',title:'Krever nett',ref:'y'},{type:'youtube',title:'Finnes lokalt',ref:'yl'},
    {type:'video',title:'Borte',ref:'missing'}]},
  song:[{id:'s',title:'Åpningssang',lyrics:'Linje',lines:4,slides:[{id:'s1',text:'Linje'}],secret:'must not export'}],
  video:[{id:'v',name:'Klipp',mime:'video/mp4',part:0}],
  document:[{id:'d',title:'Bilder',slides:[1]}],
  youtube:[{id:'y',title:'Krever nett',videoId:'dQw4w9WgXcQ',start:12,localAssetId:null},{id:'yl',title:'Finnes lokalt',videoId:'dQw4w9WgXcQ',start:20,localAssetId:'v'}],
  parts:[{kind:'video',size:3},{kind:'png',size:png.size}]};
}
test('round trip preserves only the meeting and exact video/PNG payloads',async()=>{
  const m=fixture();m.folder=safeFolder(m.folder,false);
  const {manifest,parts}=await decode(encode(m,[new Blob(['abc']),png]));
  assert.equal(manifest.folder.name,'Ungdomsmøte');
  assert.equal(manifest.folder.operatorNotes,undefined);
  assert.equal(manifest.song[0].secret,undefined);
  assert.equal(manifest.youtube[1].localAssetId,'v');
  assert.equal(await parts[0].text(),'abc');
  assert.deepEqual(new Uint8Array(await parts[1].arrayBuffer()),new Uint8Array(await png.arrayBuffer()));
  assert.deepEqual(warnings(manifest),['5. Krever nett – trenger internett (YouTube)','7. Borte – innhold mangler']);
});
test('accepts explicit notes but blocks remote images, unrelated assets, aliases and unbounded fields',()=>{
  const m=fixture();assert.equal(safeFolder(m.folder,true).operatorNotes,m.folder.operatorNotes);
  for (const hostile of [
    x=>x.folder.items[1].slides[0].image='file:///C:/private',
    x=>x.folder.items[1].slides[0].image='data:image/svg+xml;base64,xxxx',
    x=>x.song.push({...x.song[0],id:'unrelated'}),
    x=>x.song.push(x.song[0]),
    x=>x.video[0].mime='text/html',
    x=>x.youtube[0].localAssetId='missing',
    x=>x.youtube[0].videoId='1234567890/',
    x=>x.document[0].slides=[0],
    x=>x.parts[0].size=3*1024**3
  ]) {const bad=fixture();hostile(bad);assert.throws(()=>validate(bad),/skadet/);}
});
test('rejects unexpected bytes, wrong header, truncated blobs and malformed PNG',async()=>{
  const packageBlob=encode(fixture(),[new Blob(['abc']),png]);
  await assert.rejects(decode(packageBlob.slice(0,-1)),/skadet/);
  await assert.rejects(decode(new Blob([packageBlob,'x'])),/skadet/);
  await assert.rejects(decode(new Blob(['x',packageBlob.slice(1)])),/skadet/);
  await assert.rejects(decode(encode(fixture(),[new Blob(['abc']),new Blob([new Uint8Array(png.size)])])),/skadet/);
});

const test=require('node:test'), assert=require('node:assert/strict');
const {resolve,sections,snapshot,shortcut,isOriginal}=require('../meeting-song-sequence.js');
const {normalize}=require('../library-data.js');
const {encode,decode,warnings}=require('../meeting-package.js');
const {assess}=require('../meeting-checks.js');
const slides=[
  {id:'v1',section:'Vers 1',text:'One',key:'v'},
  {id:'c1',section:'Refreng',text:'Refreng, del 1',key:'c'},
  {id:'c2',section:'Refreng',text:'Refreng, del 2',key:'c'},
  {id:'v2',section:'Vers 2',text:'Two',key:'v'}
];
const order=['v1','c1','c2','v2','c1','c2','c1','c2'];
const song={id:'s',title:'Test',slides,lyrics:'Lyrics'};
const item={id:'i',type:'song',title:song.title,songId:song.id,slideOrder:order};
test('multi-slide section grouping, repeat identity and shortcuts use occurrence order',()=>{
  assert.deepEqual(sections(slides).map(s=>s.ids),[['v1'],['c1','c2'],['v2']]);
  const lineup=snapshot(resolve(order,slides));
  assert.deepEqual(lineup.slides.map(s=>s.id),order);
  assert.equal(shortcut(lineup.slides,5,'C'),6);
  assert.equal(shortcut(lineup.slides,7,'c'),1);
  assert.equal(shortcut(lineup.slides,7,'x'),-1);
  assert.notEqual(lineup.slides[0],slides[0]);
  assert.equal(isOriginal(slides.map(s=>s.id),slides),true);
  assert.equal(isOriginal(order,slides),false);
});
test('missing IDs remain in the edit model and do not jump to unrelated source slides',()=>{
  const edited=slides.filter(s=>s.id!=='c2');
  const display=resolve(order,edited);
  assert.equal(display.filter(r=>!r.slide).length,3);
  assert.deepEqual(snapshot(display).order,['v1','c1','v2','c1','c1']);
  const scan=assess({items:[item]},{songs:[{...song,slides:edited}]});
  assert.equal(scan.rows[0].status,'attention');
  assert.match(scan.rows[0].message,/3 positions/);
});
test('order survives normal library and portable package round-trip while repeats remain references',async()=>{
  const f={id:'f',name:'Møte',items:[item]};
  assert.deepEqual(normalize({songs:[song],meetingFolders:[f]}).meetingFolders[0].items[0].slideOrder,order);
  const m={version:1,folder:f,song:[song],video:[],document:[],youtube:[],parts:[]};
  const clean=(await decode(encode(m,[]))).manifest;
  assert.deepEqual(clean.folder.items[0].slideOrder,order);
  assert.equal(clean.song[0].slides.length,4);
  assert.deepEqual(warnings(clean),[]);
  const damaged=(await decode(encode({...m,song:[{...song,slides:slides.slice(0,3)}]},[]))).manifest;
  assert.match(warnings(damaged)[0],/mangler/);
});

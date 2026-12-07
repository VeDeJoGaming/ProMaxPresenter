const assert=require('node:assert/strict'),test=require('node:test');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..');

function fakeBrowser(){
  const trace=[];
  class FakeView{
    constructor(){
      this.url='';this.visible=false;
      this.webContents={
        on(){},setWindowOpenHandler(){},getURL:()=>this.url,isDestroyed:()=>false,
        loadURL:async url=>{trace.push('load');this.url=url;},
        setAudioMuted:value=>trace.push(value?'mute':'unmute'),
        executeJavaScript:async code=>{
          if(code.includes("const key='__promaxPresentationPlayer'")){trace.push('stage');return {ready:true};}
          if(code.includes('ProMaxCountdownOverlay.render')){trace.push('countdown');return;}
          if(code.includes('__promaxRestorePlayer'))trace.push('restore');
          if(code.includes('.pause()'))trace.push('pause');
          if(code.includes('.play()'))trace.push('play');
        },close(){trace.push('close');}
      };
    }
    setBounds(){}
    setVisible(value){this.visible=value;}
  }
  const makeWindow=()=>({isDestroyed:()=>false,contentView:{addChildView(){trace.push('attach');},removeChildView(){trace.push('detach');}},getContentSize:()=>[850,650]});
  const operator=makeWindow(),output=makeWindow();
  const module={exports:{}};
  vm.runInNewContext(fs.readFileSync(path.join(root,'desktop/youtube-browser.js'),'utf8'),{
    module,__dirname:path.join(root,'desktop'),URL,
    require(id){return id==='electron'?{WebContentsView:FakeView,session:{fromPartition:()=>({setPermissionRequestHandler(){}})}}:
      id.startsWith('.')?require(path.join(root,'desktop',id)):require(id);},
    setInterval(){},clearInterval(){},setTimeout(){},clearTimeout(){},
  });
  const browser=module.exports.createYouTubeBrowser({getControl:()=>operator,getPresentation:()=>output,onStatus(){}});
  const update=async state=>{browser.immediate(state);await browser.sync(state);};
  return {trace,browser,update};
}

const entry={id:'one',videoId:'abcdefghijk',start:11};
const state=(options={},changes={})=>({text:'',black:false,youtube:{...entry,nativeBrowser:true,command:1,paused:false,...changes},...options});

test('native freeze mutes/pauses in place, preserves blackout and resumes the same player once',async()=>{
  const {browser,trace,update}=fakeBrowser();
  await browser.prepare(entry);await update(state());
  const view=browser.getView();assert.equal(view.visible,true);
  trace.length=0;
  await update(state({frozen:true}));
  assert.equal(view.visible,true);
  assert.equal(trace.filter(v=>v==='pause').length,1);
  assert.ok(trace.includes('mute'));
  await update(state({frozen:true,black:true}));assert.equal(view.visible,false);
  await update(state({frozen:true}));assert.equal(view.visible,true);
  await assert.rejects(browser.prepare({id:'two',videoId:'bbbbbbbbbbb'}),/Unfreeze/);
  assert.equal(browser.closePreview(entry.id).live,true);
  assert.equal(browser.getView(),view);
  assert.equal(trace.filter(v=>v==='pause').length,1);
  assert.ok(!trace.some(v=>['play','stage','load','close','detach','restore','countdown'].includes(v)));
  await update(state());
  assert.equal(trace.filter(v=>v==='play').length,1);
  assert.equal(browser.getView(),view);
});
test('native freeze does not resume a manually paused cue or park on an older queued cue',async()=>{
  const {browser,trace,update}=fakeBrowser();
  const paused=state({}, {paused:true});
  await browser.prepare(entry);await update(paused);
  trace.length=0;
  const held={...paused,frozen:true};
  browser.immediate(held);
  await browser.sync({text:'old queued lyric'});
  await browser.sync(held);
  await update(paused);
  assert.ok(!trace.some(v=>['detach','restore','play'].includes(v)));
});

test('iframe hold pauses the same frame once and resumes without seeking',async()=>{
  const sent=[],events={};
  const element=()=>({style:{},dataset:{},isConnected:true,children:[],
    contentWindow:{postMessage(data){sent.push(data);}},
    append(child){child.parentNode=this;this.children.push(child);},
    replaceChildren(){this.children=[];},
    remove(){this.parentNode=null;},
  });
  const doc={body:element(),createElement:element,dispatchEvent(){},defaultView:{
    addEventListener(name,fn){events[name]=fn;}, CustomEvent:class {},
  }};
  const window={};const ctx={window,URL,location:{href:'http://127.0.0.1/index.html'}};
  vm.runInNewContext(fs.readFileSync(path.join(root,'youtube.js'),'utf8'),ctx);
  const player=window.ProMaxYouTube,stage=element(),cue={...entry,command:1,paused:false};
  player.render(doc,stage,{youtube:cue},true);
  const frame=stage.children[0];
  await Promise.resolve();
  const notify=type=>events.message({source:frame.contentWindow,origin:'http://127.0.0.1',data:{promaxYouTube:true,videoId:cue.videoId,type}});
  notify('ready');notify('playing');
  assert.equal(player.isReady(doc,cue),true);
  sent.length=0;
  player.freeze(doc,true);player.freeze(doc,true);
  assert.equal(stage.children[0],frame);
  assert.deepEqual(sent.map(m=>m.action),['pause']);
  player.render(doc,stage,{youtube:cue},true);
  assert.deepEqual(sent.map(m=>m.action),['pause','play']);
  assert.equal(sent[1].position,undefined);
  assert.equal(stage.children[0],frame);
});

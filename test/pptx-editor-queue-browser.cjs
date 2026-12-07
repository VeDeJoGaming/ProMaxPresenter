const assert=require('node:assert/strict');
const path=require('node:path');
const http=require('node:http');
const {chromium}=require('playwright');
async function main(){
  const server=http.createServer((_,res)=>res.end('<!doctype html><style>body{color:white} .pptx-editor{--pm-accent:#fa7;--pm-panel:#111;--pm-text:#fff;--pm-muted:#ccc}.pptx-body{min-height:500px}</style>'));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try{
    browser=await chromium.launch({executablePath:process.env.PROMAX_BROWSER_PATH});
    const page=await browser.newPage({viewport:{width:1400,height:900}});
    await page.goto('http://127.0.0.1:'+server.address().port);
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.addStyleTag({path:path.join(__dirname,'../pptx-editor.css')});
    await page.addScriptTag({path:path.join(__dirname,'../pptx-editor.js')});
    await page.evaluate(async()=>{
      window.setup=async reopen=>{
        const slide='data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"><rect fill="orange" width="100%" height="100%"/></svg>';
        const shape={id:2,name:'Picture',picture:true,text:null,left:30,top:35,width:100,height:80};
        const doc={id:'test',nativeSource:'source.pptx',slides:[slide,slide],title:'Test'};
        const model={width:480,height:270,slides:[{objects:[{...shape}]},{objects:[{...shape}]}]};
        let revision=0;
        window.proof={calls:[],updates:[],model,pause:null,fail:false,liveCue:{text:'Do not change'}};
        window.promaxDesktop={async editPowerPoint(request){
          if(request.action==='inspect')return {model:structuredClone(model)};
          proof.calls.push(structuredClone(request));
          if(proof.pause)await proof.pause;
          if(proof.fail)return {error:'Simulated Office failure'};
          for(const edit of request.edits)Object.assign(model.slides[edit.slide-1].objects[0],edit.values);
          return {model:structuredClone(model),nativeSource:'revision-'+(++revision)+'.pptx',slides:doc.slides};
        }};
        window.ProMaxFeatures={async saveDocument(value){proof.updates.push(value.nativeSource);}};
        window.addEventListener('keydown',event=>ProMaxPptxEditor.handleKey(event),true);
        if(reopen){localStorage.setItem('promax-pptx-picture-draft-v1:test',JSON.stringify({source:'source.pptx',edits:[{slide:2,shape:2,values:{left:108}}]}));}
        await ProMaxPptxEditor.open(doc);
      };
      await setup(false);
    });
    const select=()=>page.getByRole('button',{name:'Select Picture',exact:true});
    const waitSaved=()=>page.waitForFunction(()=>document.querySelector('#pptx-status').textContent.startsWith('Saved to'));
    await page.locator('#pptx-object-list').selectOption('2');
    // Exercise the actual pointer path, then issue additional changes while Office is stalled.
    const box=await select().boundingBox(),px=box.x+box.width/2,py=box.y+box.height/2;
    await page.evaluate(()=>{proof.pause=new Promise(resolve=>{proof.unpause=resolve;});});
    await page.mouse.move(px,py);await page.mouse.down();
    await page.keyboard.down('Alt');await page.mouse.move(px+33,py+18,{steps:3});await page.mouse.up();await page.keyboard.up('Alt');
    assert.equal(await page.locator('.pptx-picture-preview').count(),1);
    assert.equal(await page.locator('#pptx-editor').getAttribute('aria-busy'),'false');
    await page.waitForFunction(()=>proof.calls.length===1);
    const first=await page.evaluate(()=>proof.calls[0]);
    assert.equal(first.action,'updatePictures');assert.equal(first.edits[0].slide,1);assert.ok(first.edits[0].values.left>30);
    await select().focus();await page.keyboard.press('ArrowRight');await page.keyboard.press('Shift+ArrowDown');
    await page.getByRole('button',{name:'Edit slide 2'}).click();
    await page.locator('#pptx-object-list').selectOption('2');await select().focus();
    await page.keyboard.press('ArrowRight');await page.keyboard.press('ArrowRight');await page.keyboard.press('ArrowRight');
    assert.equal(await page.locator('.pptx-picture-preview').count(),1);
    assert.deepEqual(await page.evaluate(()=>proof.updates),[]);
    assert.deepEqual(await page.evaluate(()=>proof.liveCue),{text:'Do not change'});
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('promax-pptx-picture-draft-v1:test')).edits.length),2);
    await page.evaluate(()=>{proof.unpause();proof.pause=null;});await waitSaved();
    const calls=await page.evaluate(()=>proof.calls);
    assert.equal(calls.length,2);assert.equal(calls[1].source,'revision-1.pptx');
    assert.deepEqual(calls[1].edits.map(e=>e.slide),[1,2]);
    assert.equal(calls[1].edits[0].values.left,first.edits[0].values.left+1);
    assert.equal(calls[1].edits[0].values.top,first.edits[0].values.top+10);
    assert.deepEqual(calls[1].edits[1],{slide:2,shape:2,values:{left:33}});
    assert.equal(await page.evaluate(()=>localStorage.getItem('promax-pptx-picture-draft-v1:test')),null);
    await page.evaluate(()=>{proof.fail=true;});
    await select().focus();await page.keyboard.press('ArrowRight');
    await page.getByRole('button',{name:'Close',exact:true}).click();
    await page.getByRole('button',{name:'Retry picture save',exact:true}).waitFor();
    assert.equal(await page.locator('#pptx-editor').evaluate(el=>el.open),true);
    assert.equal(await page.locator('.pptx-picture-preview').count(),1);
    assert.equal(await page.evaluate(()=>proof.updates.length),2);
    await page.evaluate(()=>{proof.fail=false;});
    await page.getByRole('button',{name:'Retry picture save',exact:true}).click();await waitSaved();
    assert.equal(await page.evaluate(()=>proof.model.slides[1].objects[0].left),34);
    await page.getByRole('button',{name:'Undo',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('#pptx-status').textContent==='Previous edit restored.');
    assert.equal(await page.locator('#pptx-left').inputValue(),'33');
    await page.getByRole('button',{name:'Close',exact:true}).click();
    await page.waitForFunction(()=>!document.querySelector('#pptx-editor').open);
    await page.evaluate(()=>setup(true));await waitSaved();
    assert.equal(await page.evaluate(()=>proof.model.slides[1].objects[0].left),108);
    assert.deepEqual(errors,[]);
    console.log('PASS: PPTX pointer placement, editable during commit, coalescing across slides, latest revision, retry, undo, close, and recovered local draft.');
  }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
}
main().catch(error=>{console.error(error);process.exitCode=1;});

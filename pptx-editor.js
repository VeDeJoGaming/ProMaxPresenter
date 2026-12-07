/* Native PowerPoint document editing. Slide previews and selection overlays share point coordinates. */
(() => {
  let dialog,doc,model,index=0,selected=null,busy=false,dirty=false,history=[];
  let gesture=null,queued=new Map(),inFlight=new Map(),saving=null,timer=null,saveError=false;
  const draftKey=()=>'promax-pptx-picture-draft-v1:'+encodeURIComponent(doc.id||doc.title);
  const key=(slide,id)=>slide+':'+id;
  const pending=()=>new Map([...inFlight,...queued].map(([k,e])=>[k,{...e,values:{...inFlight.get(k)?.values,...e.values}}]));
  const remaining=()=>queued.size||inFlight.size;
  const effective=(shape,slide=index)=>({...shape,...inFlight.get(key(slide,shape.id))?.values,...queued.get(key(slide,shape.id))?.values});
  function journal(){
    try{if(remaining())localStorage.setItem(draftKey(),JSON.stringify({source:doc.nativeSource,edits:[...pending().values()]}));
      else if(JSON.parse(localStorage.getItem(draftKey()))?.source===doc.nativeSource)localStorage.removeItem(draftKey());
      return true;
    }catch{return false;}
  }
  function restoreDraft(){
    try{
      const draft=JSON.parse(localStorage.getItem(draftKey()));
      if(draft?.source!==doc.nativeSource||!Array.isArray(draft.edits))return;
      for(const edit of draft.edits){
        if(!Number.isInteger(edit?.slide)||!model.slides[edit.slide-1]?.objects.some(s=>s.picture&&s.id===edit.shape))continue;
        const values=Object.fromEntries(Object.entries(edit.values||{}).filter(([k,v])=>['left','top','width','height'].includes(k)&&Number.isFinite(v)&&Math.abs(v)<=10000&&(!['width','height'].includes(k)||v>0)));
        if(Object.keys(values).length)queued.set(key(edit.slide-1,edit.shape),{slide:edit.slide,shape:edit.shape,values});
      }
    }catch{}
  }
  function refreshSaveButtons(){
    $('retry-save').hidden=!saveError;$('discard-pictures').hidden=!saveError;
    $('undo').disabled=busy||(!history.length&&!remaining());
  }
  function commitDraw(){
    if(dirty||gesture)return;
    const focused=document.activeElement,rail=$('slides'),top=rail.scrollTop;
    const slide=focused?.getAttribute('aria-label')?.match(/^Edit slide (\d+)$/)?.[1];
    const object=focused?.dataset.shapeId;const id=focused?.id?.startsWith('pptx-')?focused.id.slice(5):null;
    render();rail.scrollTop=top;
    if(slide)rail.children[Number(slide)-1]?.focus({preventScroll:true});
    else if(object)$('canvas').querySelector('[data-shape-id="'+object+'"]')?.focus({preventScroll:true});
    else if(id)$(id)?.focus({preventScroll:true});
  }
  function schedule(delay=480){
    clearTimeout(timer);if(!saveError&&queued.size)timer=setTimeout(()=>{timer=null;flushPictures();},delay);
  }
  function queuePicture(shape,values){
    if(!Object.keys(values).length)return;
    const k=key(index,shape.id),previous=queued.get(k);
    queued.set(k,{slide:index+1,shape:shape.id,values:{...previous?.values,...values}});
    const safe=journal();
    status(saveError?'Picture changes could not be saved. Retry or discard them.':safe?'Picture placement pending…':'Picture placement is not yet saved. Keep ProMax open until it finishes.');
    refreshSaveButtons();schedule();
  }
  async function flushPictures(){
    if(saving)return saving;
    if(!queued.size||saveError)return !saveError;
    clearTimeout(timer);timer=null;
    const changes=new Map([...queued].slice(0,500));for(const k of changes.keys())queued.delete(k);
    inFlight=changes;
    status('Saving picture changes in the background…');
    const previous={doc,model,index,selected};
    saving=(async()=>{
      try{
        const result=await request('updatePictures',{edits:[...changes.values()]});
        if(!result.model?.slides?.length||!result.nativeSource||!Array.isArray(result.slides))throw Error('PowerPoint did not return the saved copy.');
        const updated={...doc,nativeSource:result.nativeSource,slides:result.slides};
        await ProMaxFeatures.saveDocument(updated);
        history.push(previous);doc=updated;model=result.model;inFlight=new Map();
        if(!remaining()){
          try{if(JSON.parse(localStorage.getItem(draftKey()))?.source===previous.doc.nativeSource)localStorage.removeItem(draftKey());}catch{}
        }else journal();
        commitDraw();
        status(remaining()?'More picture changes pending…':'Saved to the library copy. Live output is unchanged.');
        return true;
      }catch(error){
        queued=pending();inFlight=new Map();saveError=true;journal();
        status('Picture changes not saved. Retry or discard them. '+error.message);return false;
      }finally{saving=null;refreshSaveButtons();if(!saveError&&remaining())schedule();}
    })();
    return saving;
  }
  async function flushAll(){
    clearTimeout(timer);timer=null;
    while(saving||queued.size){if(!await flushPictures())return false;}
    return true;
  }
  function discardPictures(){
    if(saving||!saveError||!canLeave())return;
    queued.clear();saveError=false;journal();commitDraw();refreshSaveButtons();status('Unsaved picture changes discarded.');
  }
  async function closeEditor(){
    if(!canLeave())return;lock(true);
    try{if(await flushAll())dialog.close();}finally{lock(false);}
  }
  const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
  const $=id=>dialog.querySelector('#pptx-'+id);
  const button=(text,fn,cls)=>{const b=el('button',text,cls);b.type='button';b.onclick=fn;return b;};
  function status(text){$('status').textContent=text;}
  function canLeave(){if(busy||gesture)return false;if(dirty){status('Apply your changes or discard them before continuing.');return false;}return true;}
  function create(){
    dialog=el('dialog',null,'pptx-editor');dialog.id='pptx-editor';dialog.setAttribute('aria-labelledby','pptx-title');
    const header=el('header'),titles=el('div');titles.append(el('h2','Edit PowerPoint'));titles.firstChild.id='pptx-title';titles.append(el('p','Edit the library copy. Save a PPTX copy when you want to use it elsewhere.'));header.append(titles,button('Close',closeEditor));
    const tools=el('div',null,'pptx-tools');
    const undoButton=button('Undo',undo);undoButton.id='pptx-undo';
    tools.append(button('Add text',()=>mutate('addText')),button('Add picture',()=>mutate('addImage')),button('Add shape',()=>mutate('addShape')),button('New slide',()=>mutate('addSlide')),button('Duplicate slide',()=>mutate('duplicateSlide')),button('Delete slide',()=>mutate('deleteSlide')),undoButton,button('Save PPTX copy',exportFile,'primary'));
    const body=el('div',null,'pptx-body'),rail=el('nav',null,'pptx-rail');rail.id='pptx-slides';rail.setAttribute('aria-label','PowerPoint slides');
    const center=el('section',null,'pptx-center'),canvas=el('div',null,'pptx-canvas');canvas.id='pptx-canvas';center.append(canvas);
    canvas.addEventListener('pointermove',movePicture);
    canvas.addEventListener('pointerup',event=>finishPicture(event));
    canvas.addEventListener('pointercancel',event=>finishPicture(event,true));
    canvas.addEventListener('lostpointercapture',event=>finishPicture(event,true));
    const inspector=el('aside',null,'pptx-inspector');inspector.id='pptx-inspector';body.append(rail,center,inspector);
    const footer=el('p','Opening editable PowerPoint…','pptx-status');footer.id='pptx-status';footer.setAttribute('role','status');
    const retry=button('Retry loading',inspect);retry.id='pptx-retry';retry.hidden=true;
    const retrySave=button('Retry picture save',()=>{saveError=false;refreshSaveButtons();flushAll();});retrySave.id='pptx-retry-save';retrySave.hidden=true;
    const discard=button('Discard unsaved picture changes',discardPictures);discard.id='pptx-discard-pictures';discard.hidden=true;
    header.lastChild.before(retry,retrySave,discard);
    dialog.append(header,tools,body,footer);document.body.append(dialog);
    dialog.addEventListener('cancel',event=>{
      if(gesture){event.preventDefault();finishPicture(null,true);}
      else {event.preventDefault();closeEditor();}
    });
    dialog.addEventListener('keydown',event=>event.stopPropagation());
  }
  function lock(value){busy=value;dialog.setAttribute('aria-busy',String(value));dialog.querySelectorAll('button,input,textarea,select').forEach(n=>n.disabled=value);dialog.querySelectorAll('.pptx-tools button').forEach(n=>n.disabled=value||!model);refreshSaveButtons();}
  async function request(action,extra={}){
    const result=await window.promaxDesktop.editPowerPoint({source:doc.nativeSource,action,slide:index+1,...extra});if(result.error)throw Error(result.error);return result;
  }
  async function open(value){
    if(!dialog)create();if(dialog.open)return;
    doc=value;model=null;index=0;selected=null;dirty=false;history=[];queued=new Map();inFlight=new Map();saveError=false;dialog.showModal();$('title').textContent='Edit PowerPoint · '+doc.title;
    $('slides').replaceChildren();$('canvas').replaceChildren();$('inspector').replaceChildren();
    $('retry').hidden=true;lock(false);
    if(!doc.nativeSource){status('This older import contains slide images only. Import the original PowerPoint again to enable editing.');return;}
    await inspect();
  }
  async function inspect(){
    if(busy||!doc?.nativeSource)return;
    $('retry').hidden=true;
    lock(true);status('Opening editable PowerPoint.');
    try{
      const result=await request('inspect');
      if(!result.model?.slides?.length)throw Error('No editable slides were returned.');
      model=result.model;restoreDraft();render();status(remaining()?'Recovered pending picture changes. Saving them now…':'Choose an object on the slide or in the object list.');schedule(0);
    }catch(error){model=null;status(error.message);$('retry').hidden=false;}finally{lock(false);}
  }
  function field(label,id,value,type='text'){
    const wrap=el('label',label),input=el(type==='textarea'?'textarea':'input');input.id='pptx-'+id;if(type!=='textarea')input.type=type;input.value=value??'';
    if(type==='number')input.step='any';
    input.oninput=()=>{dirty=true;status('Unsaved changes - Apply changes to save to the library copy.');};wrap.append(input);return wrap;
  }
  function render(){
    if(!model)return;index=Math.min(index,model.slides.length-1);dirty=false;
    const rail=$('slides');rail.replaceChildren();doc.slides.forEach((url,i)=>{const b=button('',()=>{if(canLeave()){index=i;selected=null;render();}});b.setAttribute('aria-label','Edit slide '+(i+1));b.setAttribute('aria-pressed',String(index===i));const img=el('img');img.src=url;img.alt='';b.append(img,el('span',String(i+1)));rail.append(b);});
    const canvas=$('canvas');canvas.replaceChildren();canvas.style.aspectRatio=model.width+'/'+model.height;
    const image=el('img');image.src=doc.slides[index];image.alt='Slide '+(index+1);canvas.append(image);
    const baseline=model.slides[index].objects,objects=baseline.map(shape=>effective(shape)),changes=pending();
    objects.forEach((shape,i)=>{
      if(shape.picture&&changes.has(key(index,shape.id)))canvas.append(picturePreview(baseline[i],shape));
      const b=button('',()=>choose(shape.id),'pptx-object');b.title=shape.name;b.setAttribute('aria-label','Select '+shape.name);b.setAttribute('aria-pressed',String(selected===shape.id));
      b.dataset.shapeId=shape.id;positionObject(b,shape);canvas.append(b);
      if(shape.picture){
        b.classList.add('pptx-picture');
        b.onpointerdown=event=>startPicture(event,shape);
      }
    });
    const picture=objects.find(shape=>shape.id===selected&&shape.picture);
    if(picture){
      const frame=el('div',null,'pptx-picture-frame');frame.setAttribute('aria-hidden','true');
      positionObject(frame,picture);
      for(const [corner,x,y] of [['nw',-1,-1],['ne',1,-1],['sw',-1,1],['se',1,1]]){
        const grip=el('span',null,'pptx-picture-grip');
        grip.dataset.corner=corner;
        grip.onpointerdown=event=>startPicture(event,picture,{x,y});
        frame.append(grip);
      }
      canvas.append(frame);
    }
    renderInspector();if(busy)lock(true);else refreshSaveButtons();
  }
  function picturePreview(base,placement){
    const box=el('div',null,'pptx-picture-preview');box.setAttribute('aria-hidden','true');box.dataset.shapeId=base.id;positionObject(box,placement);
    if(base.width>0&&base.height>0){
      const image=el('img');image.alt='';image.src=doc.slides[index];
      Object.assign(image.style,{width:100*model.width/base.width+'%',height:100*model.height/base.height+'%',
        left:-100*base.left/base.width+'%',top:-100*base.top/base.height+'%'});
      box.append(image);
    }
    return box;
  }
  function guides(values,shape,rect){
    const result={...values},canvas=$('canvas');
    for(const [position,size,extent,step,px] of [['left','width',model.width,'x',rect.width],['top','height',model.height,'y',rect.height]]){
      const targets=[0,extent/2,extent];let diff=6*extent/px,target;
      for(const value of [result[position],result[position]+shape[size]/2,result[position]+shape[size]]){
        for(const line of targets){
          if(Math.abs(line-value)<=Math.abs(diff)){diff=line-value;target=line;}
        }
      }
      if(target!==undefined){result[position]+=diff;canvas.style.setProperty('--pptx-guide-'+step,(100*target/extent)+'%');}
      else canvas.style.removeProperty('--pptx-guide-'+step);
    }
    return result;
  }
  function positionObject(node,{left,top,width,height}){
    Object.assign(node.style,{
      left:100*left/model.width+'%',top:100*top/model.height+'%',
      width:100*width/model.width+'%',height:100*height/model.height+'%'
    });
  }
  function choose(id){if(selected===id||!canLeave())return;selected=id;render();}
  function startPicture(event,shape,corner){
    if(!event.isPrimary||event.button!==0||!canLeave())return;
    if(corner&&!(shape.width>0&&shape.height>0))return;
    event.preventDefault();
    // Capture on the canvas so selecting a picture can replace its overlay.
    const canvas=$('canvas');
    canvas.setPointerCapture(event.pointerId);
    choose(shape.id);
    canvas.querySelector('.pptx-object[data-shape-id="'+shape.id+'"]')?.focus({preventScroll:true});
    const base=model.slides[index].objects.find(object=>object.id===shape.id);
    canvas.querySelector('.pptx-picture-preview[data-shape-id="'+shape.id+'"]')?.remove();
    const preview=picturePreview(base,shape);preview.hidden=true;canvas.append(preview);
    gesture={preview,
      pointerId:event.pointerId,shape,corner,x:event.clientX,y:event.clientY,
      frame:canvas.querySelector('.pptx-picture-frame'),values:null
    };
  }
  function movePicture(event){
    if(gesture?.pointerId!==event.pointerId)return;
    const {shape,corner,x,y,frame,preview}=gesture;
    const dx=event.clientX-x,dy=event.clientY-y;
    if(!gesture.values&&Math.hypot(dx,dy)<3)return;
    const rect=$('canvas').getBoundingClientRect();
    if(!rect.width||!rect.height)return;
    const slideX=dx*model.width/rect.width,slideY=dy*model.height/rect.height;
    let values={left:shape.left+slideX,top:shape.top+slideY};
    if(corner){
      // Project onto the starting diagonal and hold the opposite corner still.
      const vx=corner.x*shape.width,vy=corner.y*shape.height;
      const scale=Math.max(Math.min(1,8/Math.min(shape.width,shape.height)),1+(slideX*vx+slideY*vy)/(vx*vx+vy*vy));
      const width=shape.width*scale,height=shape.height*scale;
      values={
        width,height,left:shape.left+(corner.x<0?shape.width-width:0),
        top:shape.top+(corner.y<0?shape.height-height:0)
      };
    }
    if(!corner&&!event.altKey)values=guides(values,shape,rect);
    else{for(const axis of ['x','y'])$('canvas').style.removeProperty('--pptx-guide-'+axis);}
    for(const name of Object.keys(values))values[name]=Math.max(name==='width'||name==='height'?0.01:-10000,Math.min(10000,values[name]));
    gesture.values=values;preview.hidden=false;
    frame.classList.add('is-dragging');
    positionObject(frame,{...shape,...values});positionObject(preview,{...shape,...values});
  }
  async function finishPicture(event,canceled=false){
    if(!gesture||(event&&gesture.pointerId!==event.pointerId))return;
    if(!canceled)movePicture(event);
    const {pointerId,shape,frame,values}=gesture;
    gesture=null;
    const canvas=$('canvas');
    if(canvas.hasPointerCapture(pointerId))canvas.releasePointerCapture(pointerId);
    for(const axis of ['x','y'])canvas.style.removeProperty('--pptx-guide-'+axis);
    if(!canceled&&values&&Object.keys(values).some(key=>Math.abs(values[key]-shape[key])>=.01))queuePicture(shape,values);
    commitDraw();
  }
  function renderInspector(){
    const panel=$('inspector');panel.replaceChildren();const objects=model.slides[index].objects.map(shape=>effective(shape)),shape=objects.find(s=>s.id===selected);
    panel.append(el('h3','Objects'));const list=el('select');list.id='pptx-object-list';list.setAttribute('aria-label','Choose slide object');list.append(new Option('Choose an object',''));objects.forEach(s=>list.append(new Option(s.name,s.id)));list.value=selected??'';list.onchange=()=>{if(canLeave())choose(Number(list.value));else list.value=selected??'';};panel.append(list);
    if(!shape){panel.append(el('p','Select text, a picture or a shape to edit its properties. Grouped objects move as a group.'));return;}
    panel.append(el('h3',shape.name));
    if(shape.picture)panel.append(el('p','Drag to move, or use arrow keys (Shift for larger steps). Drag a corner to resize. Hold Alt to ignore guides. Placement previews save in the background.'));
    if(shape.text!==null){
      panel.append(field('Text','text',shape.text,'textarea'),field('Font','fontName',shape.fontName),field('Font size (pt)','fontSize',shape.fontSize>0?shape.fontSize:'','number'));
      const style=el('div',null,'pptx-fields');style.append(field('Text color','color',shape.color||'#ffffff','color'));const label=el('label','Bold'),bold=el('input');bold.type='checkbox';bold.id='pptx-bold';bold.checked=shape.bold;bold.onchange=()=>{dirty=true;};label.append(bold);style.append(label);panel.append(style);
    }
    const geometry=el('div',null,'pptx-fields');for(const [key,label] of [['left','X (pt)'],['top','Y (pt)'],['width','Width (pt)'],['height','Height (pt)']])geometry.append(field(label,key,Number(shape[key].toFixed(1)),'number'));panel.append(geometry);
    // Compare with the displayed values so untouched geometry and formatting are preserved.
    panel.querySelectorAll('input,textarea').forEach(n=>{n.dataset.initial=n.type==='checkbox'?String(n.checked):n.value;});
    panel.append(button('Apply changes',apply,'primary'),button('Discard changes',()=>{dirty=false;render();status('Changes discarded.');}),button('Delete object',()=>mutate('deleteObject',{shape:selected})));
  }
  async function apply(){
    const shape=model.slides[index].objects.find(s=>s.id===selected);if(!shape||busy||gesture)return;const values={};
    for(const input of $('inspector').querySelectorAll('input,textarea')){
      const key=input.id.slice('pptx-'.length);
      const value=input.type==='checkbox'?input.checked:input.value;
      if(input.type==='number'&&input.validity.badInput){
        status('Enter a valid number for '+input.labels[0].textContent+'.');input.focus();return;
      }
      if(String(value)===input.dataset.initial)continue;
      if(input.type!=='number'){values[key]=value;continue;}
      const number=input.valueAsNumber;
      const position=key==='left'||key==='top';
      if(!Number.isFinite(number)||Math.abs(number)>10000||(!position&&number<=0)){
        status('Enter a valid number for '+input.labels[0].textContent+'.');input.focus();return;
      }
      values[key]=number;
    }
    if(!Object.keys(values).length){dirty=false;status('No changes to save.');return;}
    await mutate('update',{shape:selected,values},true);
  }
  async function mutate(action,extra={},allowDirty=false){
    if(!model||busy||(!allowDirty&&!canLeave()))return;lock(true);status('Saving PowerPoint and refreshing slides…');
    try{
      if(!await flushAll())return;
      const result=await request(action,extra);if(result.canceled){status('Picture selection canceled.');return;}const previous={doc,model,index,selected};
      const updated={...doc,nativeSource:result.nativeSource,slides:result.slides};await ProMaxFeatures.saveDocument(updated);
      history.push(previous);doc=updated;model=result.model;dirty=false;
      if(action==='addSlide'||action==='duplicateSlide'){index++;selected=null;}if(action==='deleteObject'||action==='deleteSlide')selected=null;
      if(['addText','addImage','addShape'].includes(action))selected=model.slides[index].objects.at(-1)?.id??null;
      render();status('Saved to the library copy. The current live output stays unchanged until you show a slide.');
    }catch(error){status(error.message);}finally{lock(false);}
  }
  async function undo(){if((!history.length&&!remaining())||!canLeave())return;lock(true);try{if(!await flushAll()||!history.length)return;const previous=history.at(-1);await ProMaxFeatures.saveDocument(previous.doc);history.pop();({doc,model,index,selected}=previous);render();status('Previous edit restored.');}catch(error){status(error.message);}finally{lock(false);}}
  async function exportFile(){if(!model||!canLeave())return;lock(true);try{if(!await flushAll())return;const result=await window.promaxDesktop.exportPowerPoint({source:doc.nativeSource,title:doc.title});if(result.error)throw Error(result.error);status(result.saved?'Editable PPTX copy saved.':'Save canceled.');}catch(error){status(error.message);}finally{lock(false);}}
  function handleKey(event){
    if(!dialog?.open)return false;event.stopImmediatePropagation();
    if(gesture&&event.key==='Escape'){event.preventDefault();finishPicture(null,true);return true;}
    if(!busy&&!dirty&&!gesture&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)&&
      !event.target?.closest('input, textarea, select, .pptx-rail, .pptx-tools, header')){
      const base=model?.slides[index]?.objects.find(s=>s.id===selected&&s.picture);
      if(base){
        event.preventDefault();const shape=effective(base),step=event.shiftKey?10:1;
        const property=['ArrowLeft','ArrowRight'].includes(event.key)?'left':'top';
        const value=Math.max(-10000,Math.min(10000,shape[property]+(['ArrowLeft','ArrowUp'].includes(event.key)?-step:step)));
        queuePicture(shape,{[property]:value});commitDraw();return true;
      }
    }
    if(event.ctrlKey||event.metaKey){
      if(event.key.toLowerCase()==='s'){event.preventDefault();if(dirty&&!busy)apply();else if(remaining()&&!busy){saveError=false;refreshSaveButtons();flushAll();}}
      if(event.key.toLowerCase()==='z'&&!event.target.matches('input,textarea')){event.preventDefault();undo();}
    }
    return true;
  }
  window.ProMaxPptxEditor={open,handleKey};
})();

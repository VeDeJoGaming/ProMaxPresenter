/* Native PowerPoint document editing. Slide previews and selection overlays share point coordinates. */
(() => {
  let dialog,doc,model,index=0,selected=null,busy=false,dirty=false,history=[];
  let gesture=null;
  const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
  const $=id=>dialog.querySelector('#pptx-'+id);
  const button=(text,fn,cls)=>{const b=el('button',text,cls);b.type='button';b.onclick=fn;return b;};
  function status(text){$('status').textContent=text;}
  function canLeave(){if(busy||gesture)return false;if(dirty){status('Apply your changes or discard them before continuing.');return false;}return true;}
  function create(){
    dialog=el('dialog',null,'pptx-editor');dialog.id='pptx-editor';dialog.setAttribute('aria-labelledby','pptx-title');
    const header=el('header'),titles=el('div');titles.append(el('h2','Edit PowerPoint'));titles.firstChild.id='pptx-title';titles.append(el('p','Edit the library copy. Save a PPTX copy when you want to use it elsewhere.'));header.append(titles,button('Close',()=>{if(canLeave())dialog.close();}));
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
    header.lastChild.before(retry);
    dialog.append(header,tools,body,footer);document.body.append(dialog);
    dialog.addEventListener('cancel',event=>{
      if(gesture){event.preventDefault();finishPicture(null,true);}
      else if(!canLeave())event.preventDefault();
    });
    dialog.addEventListener('keydown',event=>event.stopPropagation());
  }
  function lock(value){busy=value;dialog.setAttribute('aria-busy',String(value));dialog.querySelectorAll('button,input,textarea,select').forEach(n=>n.disabled=value);dialog.querySelectorAll('.pptx-tools button').forEach(n=>n.disabled=value||!model);$('undo').disabled=value||!history.length;}
  async function request(action,extra={}){
    const result=await window.promaxDesktop.editPowerPoint({source:doc.nativeSource,action,slide:index+1,...extra});if(result.error)throw Error(result.error);return result;
  }
  async function open(value){
    if(!dialog)create();if(dialog.open)return;
    doc=value;model=null;index=0;selected=null;dirty=false;history=[];dialog.showModal();$('title').textContent='Edit PowerPoint · '+doc.title;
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
      model=result.model;render();status('Choose an object on the slide or in the object list.');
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
    const objects=model.slides[index].objects;
    objects.forEach(shape=>{
      const b=button('',()=>choose(shape.id),'pptx-object');b.title=shape.name;b.setAttribute('aria-label','Select '+shape.name);b.setAttribute('aria-pressed',String(selected===shape.id));
      positionObject(b,shape);canvas.append(b);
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
    renderInspector();$('undo').disabled=!history.length;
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
    gesture={
      pointerId:event.pointerId,shape,corner,x:event.clientX,y:event.clientY,
      frame:canvas.querySelector('.pptx-picture-frame'),values:null
    };
  }
  function movePicture(event){
    if(gesture?.pointerId!==event.pointerId)return;
    const {shape,corner,x,y,frame}=gesture;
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
    gesture.values=values;
    frame.classList.add('is-dragging');
    positionObject(frame,{...shape,...values});
  }
  async function finishPicture(event,canceled=false){
    if(!gesture||(event&&gesture.pointerId!==event.pointerId))return;
    if(!canceled)movePicture(event);
    const {pointerId,shape,frame,values}=gesture;
    gesture=null;
    const canvas=$('canvas');
    if(canvas.hasPointerCapture(pointerId))canvas.releasePointerCapture(pointerId);
    frame.classList.remove('is-dragging');
    if(canceled||!values||Object.keys(values).every(key=>Math.abs(values[key]-shape[key])<.01)){
      positionObject(frame,shape);
      return;
    }
    await mutate('update',{shape:shape.id,values});
    // Restore the original outline if saving failed and did not replace the frame.
    if(frame.isConnected)positionObject(frame,shape);
  }
  function renderInspector(){
    const panel=$('inspector');panel.replaceChildren();const objects=model.slides[index].objects,shape=objects.find(s=>s.id===selected);
    panel.append(el('h3','Objects'));const list=el('select');list.id='pptx-object-list';list.setAttribute('aria-label','Choose slide object');list.append(new Option('Choose an object',''));objects.forEach(s=>list.append(new Option(s.name,s.id)));list.value=selected??'';list.onchange=()=>{if(canLeave())choose(Number(list.value));else list.value=selected??'';};panel.append(list);
    if(!shape){panel.append(el('p','Select text, a picture or a shape to edit its properties. Grouped objects move as a group.'));return;}
    panel.append(el('h3',shape.name));
    if(shape.picture)panel.append(el('p','Drag the picture to move it. Drag a corner to resize it. Changes save when you release.'));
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
      const result=await request(action,extra);if(result.canceled){status('Picture selection canceled.');return;}const previous={doc,model,index,selected};
      const updated={...doc,nativeSource:result.nativeSource,slides:result.slides};await ProMaxFeatures.saveDocument(updated);
      history.push(previous);doc=updated;model=result.model;dirty=false;
      if(action==='addSlide'||action==='duplicateSlide'){index++;selected=null;}if(action==='deleteObject'||action==='deleteSlide')selected=null;
      if(['addText','addImage','addShape'].includes(action))selected=model.slides[index].objects.at(-1)?.id??null;
      render();status('Saved to the library copy. The current live output stays unchanged until you show a slide.');
    }catch(error){status(error.message);}finally{lock(false);}
  }
  async function undo(){if(!history.length||!canLeave())return;lock(true);try{const previous=history.at(-1);await ProMaxFeatures.saveDocument(previous.doc);history.pop();({doc,model,index,selected}=previous);render();status('Previous edit restored.');}catch(error){status(error.message);}finally{lock(false);}}
  async function exportFile(){if(!model||!canLeave())return;lock(true);try{const result=await window.promaxDesktop.exportPowerPoint({source:doc.nativeSource,title:doc.title});if(result.error)throw Error(result.error);status(result.saved?'Editable PPTX copy saved.':'Save canceled.');}catch(error){status(error.message);}finally{lock(false);}}
  function handleKey(event){
    if(!dialog?.open)return false;event.stopImmediatePropagation();
    if(gesture&&event.key==='Escape'){event.preventDefault();finishPicture(null,true);return true;}
    if(event.ctrlKey||event.metaKey){
      if(event.key.toLowerCase()==='s'){event.preventDefault();if(dirty&&!busy)apply();}
      if(event.key.toLowerCase()==='z'&&!event.target.matches('input,textarea')){event.preventDefault();undo();}
    }
    return true;
  }
  window.ProMaxPptxEditor={open,handleKey};
})();

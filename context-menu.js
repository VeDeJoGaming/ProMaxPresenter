/* Operator-only menus. All actions reuse existing controls or undoable editing commands. */
(() => {
  const targets='.song,.meeting-folder,.meeting-item,.slide-card,.prepared-slide,.document-slide,.asset-row,.youtube-card,.document-deck';
  const native='input,textarea,select,label,a[href],video,audio,iframe,webview,[contenteditable]:not([contenteditable=false]),.youtube-preparation,.youtube-preview-actions,[data-native-youtube-preview],dialog';
  let active=null;
  const button=(row,selector)=>row.querySelector(selector);
  const byLabel=(row,labels)=>Array.from(row.querySelectorAll(':scope > button, :scope > .feature-actions > button'))
    .find(b=>labels.includes(b.textContent.trim())&&!b.disabled);
  const click=(node)=>node&&!node.disabled ? ()=>node.click() : null;

  function actions(row){
    const controls=window.ProMaxControls;
    const descriptor=controls?.contextDescriptor(row);
    const duplicate=descriptor&&(()=>controls.duplicate(descriptor));
    const remove=descriptor&&(()=>controls.remove(descriptor));
    const is=selector=>row.matches(selector);
    if(is('.song'))return [['Open song',click(row)],['Duplicate',duplicate],['Delete song',remove,true]];
    if(is('.meeting-folder'))return [['Open meeting',click(row)],['Duplicate',duplicate],['Delete meeting',remove,true]];
    if(is('.meeting-item'))return [['Open item',click(button(row,'.meeting-item-open'))],['Sangrekkefølge',window.ProMaxMeetings?.songOrderAction(row.dataset.folderId,row.dataset.itemId)],['Duplicate',duplicate],['Remove from meeting',remove,true]];
    if(is('.slide-card,.prepared-slide,.document-slide')){
      return [['Edit slide',click(button(row,'.slide-edit-button'))],['Duplicate',duplicate],['Delete slide',remove,true],
        ['Show slide',click(is('.document-slide')?row:button(row,'.thumbnail'))]];
    }
    // Use only present, enabled actions. Avoid promoting controls that can
    // silently alter live output (for example "Use as background").
    if(is('.document-deck'))return [['Edit PowerPoint',click(byLabel(row,['Edit PowerPoint']))],
      ['Add to meeting',click(byLabel(row,['＋ Meeting']))],
      ['Remove from library',click(byLabel(row,['Remove from library'])),true]];
    return [['Add to meeting',click(byLabel(row,['＋ Meeting']))],
      ['Prepare preview',click(byLabel(row,['Prepare']))],['Play on presentation',click(byLabel(row,['Play','Play from start','Play local copy','Show on presentation']))],
      ['Remove from library',click(byLabel(row,['Remove'])),true]];
  }
  function rowFor(target){
    if(!(target instanceof Element)||target.closest(native)||target.isContentEditable||
      document.querySelector('dialog[open]')||window.ProMaxControls?.busy)return null;
    const selection=getSelection();
    return selection?.type==='Range'&&!selection.isCollapsed&&selection.containsNode(target,true)
      ? null : target.closest(targets);
  }
  function close(restore=false){
    if(!active)return;
    const {popup,trigger}=active;active=null;popup.remove();
    if(restore&&trigger.isConnected)trigger.focus({preventScroll:true});
  }
  function open(row,trigger,x,y){
    const entries=actions(row).filter(([,action])=>action);
    if(!entries.length)return false;
    close();
    const popup=document.createElement('div');
    popup.className='operator-context-menu';popup.setAttribute('role','menu');popup.setAttribute('aria-label','Item actions');
    const origin=trigger.closest('button,[tabindex]')||row;
    active={popup,trigger:origin,row,anchor:row.getBoundingClientRect(),items:[]};
    for(const [text,action,danger] of entries){
      const item=document.createElement('button');item.type='button';item.tabIndex=-1;item.setAttribute('role','menuitem');
      item.textContent=text;if(danger)item.classList.add('operator-context-danger');
      item.addEventListener('click',()=>{
        close(true);
        if(row.isConnected&&!window.ProMaxControls?.busy)action();
      });
      popup.append(item);active.items.push(item);
    }
    document.body.append(popup);
    const {width,height}=popup.getBoundingClientRect(),gap=8;
    popup.style.left=Math.max(gap,Math.min(x,innerWidth-width-gap))+'px';
    popup.style.top=Math.max(gap,Math.min(y,innerHeight-height-gap))+'px';
    active.items[0].focus({preventScroll:true});
    return true;
  }
  document.addEventListener('contextmenu',event=>{
    if(event.defaultPrevented)return;
    const row=rowFor(event.target);
    if(row&&open(row,event.target,event.clientX,event.clientY))event.preventDefault();
    else close();
  });
  document.addEventListener('keydown',event=>{
    if(active){
      const key=event.key;
      // Emergency blackout remains available while an operator menu has focus.
      if(key==='F6'||((event.ctrlKey||event.metaKey)&&key.toLowerCase()==='b')){close(true);return;}
      if(key==='Tab'){close(true);event.stopImmediatePropagation();return;}
      if(key==='Escape'){close(true);event.preventDefault();event.stopImmediatePropagation();return;}
      const items=active.items,index=items.indexOf(document.activeElement);
      const next=key==='Home'?0:key==='End'?items.length-1:key==='ArrowDown'?(index+1)%items.length:
        key==='ArrowUp'?(index-1+items.length)%items.length:-1;
      if(next>=0){event.preventDefault();items[next].focus();}
      // Keyboard commands must not also advance/change live output under the menu.
      if(key!=='Enter'&&key!==' ')event.preventDefault();
      event.stopImmediatePropagation();return;
    }
    if(event.defaultPrevented||!(event.key==='ContextMenu'||(event.shiftKey&&event.key==='F10')))return;
    const row=rowFor(event.target);
    if(row){
      const rect=event.target.getBoundingClientRect();
      if(open(row,event.target,rect.left,rect.bottom)){event.preventDefault();event.stopImmediatePropagation();}
    }
  },true);
  document.addEventListener('pointerdown',event=>{if(active&&!active.popup.contains(event.target))close();},true);
  document.addEventListener('focusin',event=>{if(active&&!active.popup.contains(event.target))close();});
  document.addEventListener('scroll',event=>{
    if(!active||active.popup.contains(event.target))return;
    if(!active.row.isConnected)return close();
    // A browser can deliver the final scroll event after the contextmenu
    // event. Don't close a menu that was already anchored at that position.
    const current=active.row.getBoundingClientRect(),before=active.anchor;
    if(Math.abs(current.left-before.left)>.5||Math.abs(current.top-before.top)>.5)close(true);
  },true);
  window.addEventListener('resize',()=>close(true));
  window.addEventListener('blur',()=>close());
})();

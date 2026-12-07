/* Per-occurrence position is separate from the library slide identity. */
(function(root){
  'use strict';
  const MAX=5000;
  const validId=value=>typeof value==='string'&&value.length>0&&value.length<=128;
  function resolve(order,slides){
    const lookup=new Map(slides.map(slide=>[slide.id,slide]));
    const ids=Array.isArray(order)?order:slides.map(slide=>slide.id);
    return ids.map((id,index)=>({id,index,slide:lookup.get(id)||null}));
  }
  function sections(slides){
    const list=[];
    for(const [index,slide] of slides.entries()){
      const name=slide.section||slide.label||'Lysbilder';
      const previous=list.at(-1);
      if(previous?.name===name)previous.ids.push(slide.id);
      else list.push({name,ids:[slide.id],index});
    }
    return list;
  }
  function isOriginal(order,slides){return order.length===slides.length&&order.every((id,i)=>id===slides[i].id);}
  function snapshot(rows){
    const available=rows.filter(row=>row.slide);
    return {slides:available.map(row=>({...row.slide})),order:available.map(row=>row.id)};
  }
  function shortcut(slides,position,key){
    const lower=key.toLowerCase(), matches=[];
    if(lower.length!==1||lower===' ')return -1;
    for(const [i,slide] of slides.entries())if(slide.key?.toLowerCase()===lower)matches.push(i);
    return matches.find(i=>i>position)??matches[0]??-1;
  }
  const api={MAX,validId,resolve,sections,isOriginal,snapshot,shortcut};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.ProMaxSongSequence=api;
})(globalThis);

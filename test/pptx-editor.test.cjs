const test=require('node:test'),assert=require('node:assert/strict');
const {validate,sourceFile}=require('../desktop/pptx-editor.cjs');
test('PPTX editing rejects unsupported commands, invalid properties and paths outside managed copies',async()=>{
  assert.throws(()=>validate({action:'shell'}));
  assert.throws(()=>validate({action:'update',slide:1,shape:2,values:{width:-1}}));
  assert.throws(()=>validate({action:'update',slide:1,shape:2,values:{color:'red'}}));
  assert.throws(()=>validate({action:'update',slide:1,shape:2,values:{code:'anything'}}));
  assert.throws(()=>validate({action:'deleteSlide',slide:0}));
  assert.doesNotThrow(()=>validate({action:'update',slide:1,shape:2,values:{text:'Ærlig tekst',left:12,bold:true,color:'#ff8a3d'}}));
  await assert.rejects(()=>sourceFile('C:\\example','file:///C:/example/secret.pptx'));
});
test('PPTX picture batch validates every edit and only accepts geometry',()=>{
  const pic={slide:2,shape:4,values:{left:-1,top:30,width:42,height:32}};
  const make=edits=>({action:'updatePictures',edits});
  assert.doesNotThrow(()=>validate(make([pic,{...pic,slide:1,values:{top:0}}])));
  for(const bad of [[],Array.from({length:501},()=>pic),[null],[{...pic,slide:0}],
    [{...pic,shape:0}],[{...pic,values:{left:NaN}}],[{...pic,values:{height:0}}],
    [{...pic,values:{text:'not a rendering operation'}}],[{...pic,values:{}}]]){
    assert.throws(()=>validate(make(bad)));
  }
});

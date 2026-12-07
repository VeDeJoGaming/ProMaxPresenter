const stage = document.getElementById('stage');
let previous = null;
addEventListener('resize',()=>{if(stage.dataset.outputFrozen)return;const text=stage.querySelector('.screen-text');if(previous){if(text)text.style.fontSize=previous.settings.fontSize+'vw';ProMaxPlayback.fit(stage);}});
let performanceCanvas=null,lastFrames=0,lastSample=performance.now();
setInterval(()=>{
  if(stage.dataset.outputFrozen){performanceCanvas=null;return;}
  const canvas=stage.querySelector('canvas[data-glass]'),stats=canvas?.getRenderStats?.(),now=performance.now();
  if(!stats||stats.preset==='solid'){if(performanceCanvas)window.promaxDesktop.performance(null);performanceCanvas=null;return;}
  if(performanceCanvas===canvas)window.promaxDesktop.performance({fps:Math.round((stats.frames-lastFrames)*1000/(now-lastSample)),width:stats.width,height:stats.height});
  performanceCanvas=canvas;lastFrames=stats.frames;lastSample=now;
},2000);
document.addEventListener('promax-youtube-status',event=>window.promaxDesktop.youtubeStatus(event.detail));
function paintOutput(value){
  const finish=ProMaxVisuals.beginBackground(document,stage,value);renderOutput(value);finish();ProMaxCountdownOverlay.render(document,stage,value);
}
window.promaxDesktop.onState(value => {
  if(value.frozen){
    if(!previous&&!value.black)paintOutput({...value,black:false});
    if(value.youtube&&!stage.dataset.outputFrozen)ProMaxYouTube.freeze?.(document,true);
    ProMaxPlayback.freezeStage(stage,true,value.black);
    return;
  }
  ProMaxPlayback.freezeStage(stage,false,value.black);
  paintOutput(value);
});
function renderOutput(value) {
  if(ProMaxScoreboard.render(document,stage,value)){previous=value;return;}
  ProMaxYouTube.warm(document,value.prepareYouTube);
  if(ProMaxYouTube.render(document,stage,value,true)){previous=value;return;}
  if(ProMaxVisuals.renderGlass(document,stage,value,true)){ProMaxPlayback.fit(stage);previous=value;return;}
  for(const canvas of stage.querySelectorAll('canvas[data-glass]'))canvas.stop?.();
  ProMaxPlayback.warm(document, value.warmVideos || []);
  if (ProMaxPlayback.render(document, stage, value, true)) { previous = value;return; }
  stage.style.background = value.black ? '#000' : value.settings.color;
  const rebuild = !previous || previous.scoreboard || previous.youtube || previous.image || previous.video || previous.black !== value.black || previous.pdf !== value.pdf || previous.media?.url !== value.media?.url || previous.settings.visual !== value.settings.visual || !!stage.querySelector('canvas[data-glass]');
  const previousText=stage.querySelector('.screen-text');
  if (rebuild) {
    ProMaxPlayback.clear(document,stage);
    stage.replaceChildren();
    if (!value.black && value.pdf) {
      const frame = document.createElement('iframe'); frame.src = value.pdf; frame.title = 'PDF presentation'; stage.append(frame);
    } else if (!value.black) {
      if (value.settings.visual) { ProMaxVisuals.mount(stage,value.settings.visual,true); } else if (value.media) {
        const element = document.createElement(value.media.type.startsWith('video/') ? 'video' : 'img');
        element.className = 'media'; element.src = value.media.url;
        if (element.tagName === 'VIDEO') { element.muted = true; element.loop = true; element.autoplay = true; element.preload = 'auto'; }
        const shade = document.createElement('div'); shade.className = 'shade'; stage.append(element, shade);
      }
      const text = previousText || document.createElement('div'); text.className = 'screen-text'; stage.append(text);
    }
  }
  const text = stage.querySelector('.screen-text');
  if (text) { ProMaxPlayback.renderLiveText(text,value); text.style.textAlign = value.settings.align; text.style.fontSize = value.settings.fontSize + 'vw'; }
  ProMaxPlayback.fit(stage);
  previous = value;
}
document.addEventListener('keydown', event => {
  const command=ProMaxPresentationKeys.command(event);
  if(command){event.preventDefault();if(!event.repeat)window.promaxDesktop.key({command});return;}
  if (event.ctrlKey || event.altKey || event.metaKey) return;
  if(event.repeat&&['F5','F6','Escape'].includes(event.key)){event.preventDefault();return;}
  event.preventDefault(); window.promaxDesktop.key(event.key);
});


import reader from './assets/reader.json';
import { themeKeys } from './theme';
import { articleTitle, fileDigest, pictureType, searchScope, sourceId, type ArticleKey, type FileKey } from './snapshot';
import { materialUrl } from './skills/meatmap/scripts/shared/core/materials.mjs';
export const demo = reader.demo;
// The constant bridge runs only in the trusted plug-in shell. The loaded
// snapshot remains data in a non-executable script tag.
const bridge = String.raw`<script>(function(){
  const target=document.getElementById('app');
  const send=(info)=>window.parent.postMessage(info,'*');
  if(window.parent!==window && typeof MessageChannel!=='undefined'){
    const keys=${JSON.stringify(themeKeys)};
    const {port1,port2}=new MessageChannel();
    const style=document.documentElement.style;
    port1.onmessage=({data})=>{
      if(!Array.isArray(data?.values)||data.values.length!==keys.length)return;
      style.colorScheme=data.scheme==='dark'?'dark':'light';
      document.documentElement.toggleAttribute('data-mm-touch',data.touch===true);
      keys.forEach((key,i)=>style.setProperty('--'+key,data.values[i]));
    };
    window.parent.postMessage({type:'mm.theme'},'*',[port2]);
    window.addEventListener('pagehide',()=>port1.close(),{once:true});
  }
  let last=0;
  let loaded=false;
  const measure=()=>{
    if(!target.children.length)return;
    const px=Math.ceil(target.getBoundingClientRect().height);
    if(px!==last && px>0){last=px;send({type:'mm.height',px});}
    loaded=true;
  };
  const observer=new ResizeObserver(measure);
  observer.observe(target);
  const onClick=(e)=>{
    if(!e.isTrusted || !(e.target instanceof Element))return;
    const ref=e.target.closest('button[data-mm-source]')?.getAttribute('data-mm-source');
    if(ref)send({type:'mm.source',ref});
  };
  // Dialogs stop bubbling to keep the backdrop from closing the panel.
  // Listen before they handle the click, still requiring a trusted event.
  document.addEventListener('click',onClick,true);
  // An unseen tab or a busy page may not measure a map that was drawn. Report a
  // failure only for an empty page, after one more turn for a queued render.
  const blank=()=>!loaded&&!target.children.length;
  let timer=setTimeout(()=>{
    if(blank())timer=setTimeout(()=>{if(blank())send({type:'mm.failed'})},1000);
  },5000);
  window.addEventListener('pagehide',()=>{
    clearTimeout(timer);
    observer.disconnect();
    document.removeEventListener('click',onClick,true);
  },{once:true});
})()</script>`;

export function frameHtml(snapshot: string, filePreview = false, panel = false, okf = false) {
  const model = JSON.parse(snapshot);
  const clean = JSON.stringify(model).replaceAll('<', '\\u003c');
  const flags = (filePreview ? ' data-mm-file-preview' : '') + (panel ? ' data-mm-panel' : '') +
    (model.storage === 'bb' ? ' data-mm-search' : '') + (okf ? ' data-mm-okf' : '');
  const head = reader.head.replace('data-mm-bb', 'data-mm-bb' + flags);
  return head + clean + reader.tail.replace('</body>', () => bridge + '</body>');
}
export function eventFor(
  event: MessageEvent,
  child: Window | null | undefined,
  known: Set<string>,
  model?: unknown,
  history?: { id: string; revision: string; article: string }[],
) {
  if (
    !child ||
    event.source !== child ||
    event.origin !== 'null' ||
    !event.data ||
    typeof event.data !== 'object'
  )
    return null;
  const { type, px, ref } = event.data;
  if (type === 'mm.height' && Number.isSafeInteger(px) && px > 0)
    return { height: Math.min(Math.max(240, px), 2000) };
  if (type === 'mm.failed') return { failed: true };
  if (type === 'mm.search' && event.ports?.length === 1) {
    const { project, frame, step, query } = event.data;
    const search = { project, frame, step, query };
    return searchScope(model, search) ? { search, port: event.ports[0] } : null;
  }
  if (type === 'mm.preview' || (type === 'mm.document' && event.ports?.length === 1)) {
    const { project, frame, id, revision, article } = event.data;
    const key: ArticleKey = { project, frame, id, revision, article };
    const archived = history && type === 'mm.document' && frame === 0 &&
      (model as { frames: { key: string }[] }).frames[0].key === project &&
      history.some(n => n.id === id && n.revision === revision && n.article === article);
    if (!archived && !articleTitle(model, key)) return null;
    return type === 'mm.preview' ? { preview: key } : { key, port: event.ports[0] };
  }
  if (type === 'mm.file' || (type === 'mm.picture' && event.ports?.length === 1)) {
    const { project, frame, path } = event.data;
    const linked: FileKey = { project, frame, path };
    if (!fileDigest(model, linked)) return null;
    if (type === 'mm.file') return { linked };
    return pictureType(path) ? { picture: linked, port: event.ports[0] } : null;
  }
  if (type !== 'mm.source' || typeof ref !== 'string' || !known.has(ref)) return null;
  const match = ref.match(sourceId);
  if (match) return { threadId: match[1], messageSeq: Number(match[2]) };
  const url = materialUrl(ref);
  return url ? { url } : null;
}

/**
 * Runs before first paint. Marks the page `js` and, only when WebGL works, motion is allowed and the screen is
 * not tiny, `js-film`. Everything else falls back to the static story, which is also what no-JS visitors get.
 */
const SCRIPT = `(function(){try{var d=document.documentElement;d.classList.add('js');var rm=matchMedia('(prefers-reduced-motion: reduce)').matches;if(rm||innerWidth<340)return;var c=document.createElement('canvas');var gl=c.getContext('webgl2',{failIfMajorPerformanceCaveat:false});if(gl){d.classList.add('js-film');var e=gl.getExtension('WEBGL_lose_context');if(e)e.loseContext();}}catch(e){}})();`;

export function HeadScript() {
  return <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />;
}

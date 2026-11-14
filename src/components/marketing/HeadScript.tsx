/**
 * Runs before first paint. Marks the page `js` and, only when WebGL works and the screen is not tiny, `js-film`.
 * With reduced motion the film still shows (scroll-driven only: no drift, parallax or autoplay). Everything else falls back to the static story, which is also what no-JS visitors get.
 */
const SCRIPT = `(function(){try{var d=document.documentElement;d.classList.add('js');if(innerWidth<340)return;var c=document.createElement('canvas');var gl=c.getContext('webgl2',{failIfMajorPerformanceCaveat:false});if(gl){d.classList.add('js-film');var e=gl.getExtension('WEBGL_lose_context');if(e)e.loseContext();}}catch(e){}})();`;

export function HeadScript() {
  return <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />;
}

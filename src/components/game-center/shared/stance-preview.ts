/** Keep the battery moving while the player chooses a uniform or a side.
 * Starting a game cancels this callback before the delivery clock takes over the same canvas. */
export function stancePreview(canvas:HTMLCanvasElement,draw:(now:number)=>void) {
  let frame=0, stopped=false;
  const tick=(now:number)=>{
    if(stopped || !canvas.isConnected) return;
    draw(now);
    frame=requestAnimationFrame(tick);
  };
  const visible=(show:boolean)=>{
    cancelAnimationFrame(frame);
    if(show && !stopped) frame=requestAnimationFrame(tick);
  };
  const observer=typeof IntersectionObserver==='undefined' ? null :
    new IntersectionObserver(([entry])=>visible(entry.isIntersecting));
  if(observer) observer.observe(canvas);
  else visible(true);
  return ()=>{
    stopped=true;
    observer?.disconnect();
    visible(false);
  };
}

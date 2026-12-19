/** Ignore minor layout/snap offsets at the start; only show a direction with content to reveal. */
export function carouselEdges(scrollLeft:number,clientWidth:number,scrollWidth:number,startOffset=0){
  const tolerance=2;
  const start=Math.max(0,startOffset);
  const end=Math.max(start,scrollWidth-clientWidth);
  const position=Math.min(end,Math.max(0,scrollLeft));
  return {left:position>start+tolerance,right:position<end-tolerance};
}

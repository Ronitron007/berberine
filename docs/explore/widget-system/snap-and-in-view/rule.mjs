// How much of a window is in view, and when the dock should change.
const cut=(a,b)=>{const x0=Math.max(a.x,b.x),y0=Math.max(a.y,b.y),x1=Math.min(a.x+a.w,b.x+b.w),y1=Math.min(a.y+a.h,b.y+b.h)
  if(x1<=x0||y1<=y0)return [a]
  return [{x:a.x,y:a.y,w:a.w,h:y0-a.y},{x:a.x,y:y1,w:a.w,h:a.y+a.h-y1},{x:a.x,y:y0,w:x0-a.x,h:y1-y0},{x:x1,y:y0,w:a.x+a.w-x1,h:y1-y0}].filter(r=>r.w>0&&r.h>0)}
const clip=(a,b)=>{const x=Math.max(a.x,b.x),y=Math.max(a.y,b.y);return {x,y,w:Math.min(a.x+a.w,b.x+b.w)-x,h:Math.min(a.y+a.h,b.y+b.h)-y}}
// list: front to back, as macOS gives it. Returns 0 to 1. A window that is not in the list gives 0.
export const inView=(list,id,displays,skip=()=>false)=>{const k=list.findIndex(w=>w.id===id);if(k<0)return 0
  const me=list[k];let parts=displays.map(d=>clip(me,d)).filter(r=>r.w>0&&r.h>0)
  for(const w of list.slice(0,k))if(w.alpha>=0.95&&!skip(w))parts=parts.flatMap(p=>cut(p,w))
  return parts.reduce((s,r)=>s+r.w*r.h,0)/(me.w*me.h)}
export const RULE={out:0.25,back:0.4,outMs:1000,backMs:150}
// One state for each widget: docked, and since when the share asks for a change.
export const step=(s,share,now,r=RULE)=>{const wants=s.docked?share>=r.back:share<r.out
  if(!wants)return {docked:s.docked,since:undefined}
  const since=s.since??now
  return now-since>=(s.docked?r.backMs:r.outMs)?{docked:!s.docked,since:undefined}:{docked:s.docked,since}}

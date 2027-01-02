import test from 'node:test';import assert from 'node:assert/strict'
import {inView,step,RULE} from './rule.mjs'
const D=[{x:0,y:0,w:2560,h:1440}],W=(id,x,y,w,h,alpha=1)=>({id,x,y,w,h,alpha}),me=W(1,1000,400,400,400)
test('share',()=>{
 assert.equal(inView([me],1,D),1);assert.equal(inView([W(2,900,300,800,800),me],1,D),0)
 assert.equal(inView([W(2,1000,400,200,400),me],1,D),.5);assert.equal(inView([me,W(2,0,0,2560,1440)],1,D),1)
 assert.equal(inView([W(2,1000,400,200,400),W(3,1200,400,200,400),me],1,D),0) // two windows cover it together
 assert.equal(inView([W(2,0,0,2560,1440,.5),me],1,D),1);assert.equal(inView([],1,D),0)
 assert.equal(inView([W(1,2360,400,400,400)],1,D),.5)})
const run=(f,ms,rule,tick)=>{let s={docked:false,since:undefined},n=0;for(let t=0;t<=ms;t+=tick){const a=step(s,f(t),t,rule);if(a.docked!==s.docked)n++;s=a}return {n,docked:s.docked}}
const over=x=>inView([W(2,x,300,900,700),me],1,D)
const scenes={
 'drag a window across it in 1.2 s':[t=>over(-900+Math.min(t,1200)/1200*3400),3000],
 'drag back and forth over it, 6 times':[t=>over(t<7200?500+500*Math.sin(t/1200*Math.PI*2):-900),9000],
 'flick between two apps, 8 times, 0.6 s each':[t=>t<9600&&Math.floor(t/600)%2?0:1,11000],
 'cover it and leave it covered':[t=>t<500?1:0,4000],
 'one edge of it stays in view (30%)':[t=>t<500?1:.3,4000]}
test('dock changes',()=>{const plain={out:.25,back:.25,outMs:0,backMs:0}
 for(const [name,[f,ms]] of Object.entries(scenes)){const a=run(f,ms,plain,250),b=run(f,ms,RULE,250);console.log(name,'| at once:',a.n,'| with the rule:',b.n,b.docked?'(in the dock)':'(not in the dock)')}
 assert.equal(run(...scenes['cover it and leave it covered'],RULE,250).docked,true)
 assert.equal(run(...scenes['drag a window across it in 1.2 s'],RULE,250).n,0)})
test('20 widgets, 60 windows',()=>{const l=Array.from({length:60},(_,i)=>W(i,(i*137)%2000,(i*89)%1000,700,500));const s=performance.now();for(let n=0;n<100;n++)for(let i=40;i<60;i++)inView(l,i,D);const ms=(performance.now()-s)/100;console.log('20 widgets among 60 windows:',ms.toFixed(2),'ms');assert.ok(ms<20)})

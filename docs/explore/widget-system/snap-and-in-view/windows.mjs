import {createRequire} from 'node:module'
const k=createRequire(new URL('../../../../apps/desktop/package.json',import.meta.url))('koffi')
const cg=k.load('/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics'),cf=k.load('/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation')
const R=k.struct('CGRect',{x:'double',y:'double',w:'double',h:'double'})
const copy=cg.func('void* CGWindowListCopyWindowInfo(uint32_t,uint32_t)'),rect=cg.func('bool CGRectMakeWithDictionaryRepresentation(void*,_Out_ CGRect*)')
const cnt=cf.func('long CFArrayGetCount(void*)'),at=cf.func('void* CFArrayGetValueAtIndex(void*,long)'),get=cf.func('void* CFDictionaryGetValue(void*,void*)'),num=cf.func('bool CFNumberGetValue(void*,long,_Out_ double*)'),rel=cf.func('void CFRelease(void*)'),str=cf.func('void* CFStringCreateWithCString(void*,const char*,uint32_t)')
const K=Object.fromEntries(['Number','OwnerPID','Layer','Alpha','Bounds'].map(x=>[x,str(null,'kCGWindow'+x,0x08000100)]))
const n=(d,key)=>{const o=[0];num(get(d,key),13,o);return o[0]}
export const windows=()=>{const a=copy(1|16,0);const out=[];for(let i=0;i<cnt(a);i++){const d=at(a,i),b={};rect(get(d,K.Bounds),b);out.push({id:n(d,K.Number),pid:n(d,K.OwnerPID),layer:n(d,K.Layer),alpha:n(d,K.Alpha),...b})}rel(a);return out}
if(process.argv[1]?.endsWith('windows.mjs')){const t=[];let w;for(let i=0;i<300;i++){const s=performance.now();w=windows();t.push(performance.now()-s)}t.sort((a,b)=>a-b);console.log('koffi ms median',t[150].toFixed(2),'p95',t[285].toFixed(2),'windows',w.length);console.log(w.filter(x=>x.layer<20))}

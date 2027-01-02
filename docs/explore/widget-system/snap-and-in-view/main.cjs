// Opens 3 small windows for about half a minute, writes live/result.json, and quits. It is not berberine.
const {app,BrowserWindow,screen}=require('electron'),{spawn}=require('child_process'),fs=require('fs'),path=require('path')
app.setPath('userData',path.join(__dirname,'profile'));app.setActivationPolicy?.('accessory')
const wait=ms=>new Promise(r=>setTimeout(r,ms)),out={steps:[]},note=(name,v)=>out.steps.push({name,...v})
const end=code=>{fs.writeFileSync(path.join(__dirname,'result.json'),JSON.stringify(out,null,1));app.exit(code)}
setTimeout(()=>{out.timeout=true;end(2)},60000)
app.whenReady().then(async()=>{const cover=spawn(path.join(__dirname,'cover'),[],{stdio:['pipe','pipe','inherit']})
 process.on('exit',()=>cover.kill())
 try{
 const {windows}=await import('./windows.mjs'),{inView}=await import('./rule.mjs')
 const area=screen.getPrimaryDisplay().workArea,displays=screen.getAllDisplays().map(d=>({x:d.bounds.x,y:d.bounds.y,w:d.bounds.width,h:d.bounds.height}))
 const t0=Date.now(),events=[]
 const make=(name,x,o)=>{const w=new BrowserWindow({x:area.x+x,y:area.y+200,width:360,height:328,frame:false,show:false,maxWidth:4096,maxHeight:4124,acceptFirstMouse:true,title:'spike '+name,...o})
  w.loadURL('data:text/html,<body style="font:20px system-ui;background:%23eee;display:grid;place-items:center;height:90vh">'+name);for(const e of ['show','hide'])w.on(e,()=>events.push({name,e,at:Date.now()-t0}));w.name=name;w.num=Number(w.getMediaSourceId().split(':')[1]);return w}
 const normal=make('normal',100,{}),pinned=make('pinned',500,{alwaysOnTop:true}),fixed=make('fixed',900,{resizable:false})
 pinned.setVisibleOnAllWorkspaces(true,{skipTransformProcessType:true})
 await wait(800);for(const w of [normal,pinned,fixed])w.showInactive();await wait(1200)
 const put=async(l)=>{cover.stdin.write(l+'\n');await wait(1500)}
 const look=(name)=>{const l=windows();note(name,{at:Date.now()-t0,share:Object.fromEntries([normal,pinned,fixed].map(w=>[w.name,+inView(l,w.num,displays).toFixed(2)])),isVisible:[normal,pinned,fixed].map(w=>w.isVisible()),events:events.splice(0)})}
 look('open');const b=normal.getBounds()
 for(const [n,l] of [['all of normal covered',[b.x-20,b.y-20,b.width+40,b.height+40]],['90% of normal covered',[b.x-20,b.y-20,b.width*.9+20,b.height+40]],['all three covered',[b.x-20,b.y-20,1240,b.height+40]]]){const s=Date.now()-t0;await put(l.join(' '));look(n);out.steps.at(-1).coveredAt=s}
 cover.stdin.write('hide\n');await wait(1200);look('uncovered')
 // macOS tiling, called by its own selector, on windows that show.
 const k=require(path.join(__dirname,'../../../../apps/desktop/node_modules/koffi')),o=k.load('/usr/lib/libobjc.A.dylib')
 const sel=o.func('void* sel_registerName(const char*)'),msg=o.func('objc_msgSend','void*',['void*','void*']),send=o.func('objc_msgSend','void',['void*','void*','void*'])
 for(const w of [normal,pinned,fixed]){const before=w.getBounds(),win=msg(w.getNativeWindowHandle().readBigUInt64LE(0),sel('window'));send(win,sel('_zoomLeft:'),null);await wait(1200);note('macOS tile left: '+w.name,{before,after:w.getBounds(),area});w.setBounds(before);await wait(400)}
 // Our own snap.
 const half={x:area.x+Math.ceil(area.width/2),y:area.y,width:Math.floor(area.width/2),height:area.height}
 for(const w of [normal,pinned,fixed]){const before=w.getBounds();const s=performance.now();if(w===fixed)w.setBounds({...before,x:area.x+area.width-before.width,y:area.y},true);else w.setBounds(half,true);const ms=performance.now()-s;await wait(1200);note('our snap right: '+w.name,{ms:Math.round(ms),want:w===fixed?'edge, same size':half,after:w.getBounds()});w.setBounds(before,true);await wait(600);note('back: '+w.name,{same:JSON.stringify(w.getBounds())===JSON.stringify(before)})}
 cover.stdin.write('quit\n');end(0)}catch(e){out.error=String(e.stack);cover.kill();end(1)}})

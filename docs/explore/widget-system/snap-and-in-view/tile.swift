import AppKit
import ObjectiveC
// Never orders a window in. Nothing shows on the screen.
let app=NSApplication.shared; app.setActivationPolicy(.prohibited)
var n:UInt32=0; let m=class_copyMethodList(NSWindow.self,&n)!
let names=(0..<Int(n)).map{NSStringFromSelector(method_getName(m[$0]))}
print("tiling selectors:",names.filter{let l=$0.lowercased();return l.contains("tiling")||l.contains("_zoomleft")||l.contains("_zoomright")||l.contains("_zoomfill")||l.contains("_tile")||l.contains("zoomtop")}.sorted().joined(separator:"\n  "))
func make(_ mask:NSWindow.StyleMask,_ level:NSWindow.Level,_ all:Bool,maxW:CGFloat=4096)->NSWindow{
 let w=NSWindow(contentRect:NSRect(x:300,y:300,width:600,height:500),styleMask:mask,backing:.buffered,defer:false)
 w.isReleasedWhenClosed=false; w.level=level; w.titlebarAppearsTransparent=true; w.titleVisibility = .hidden
 w.maxSize=NSSize(width:maxW,height:4124); if all {w.collectionBehavior.insert(.canJoinAllSpaces)}
 return w }
let base:NSWindow.StyleMask=[.titled,.closable,.miniaturizable,.fullSizeContentView]
let cases:[(String,NSWindow)]=[("resizable, normal",make(base.union(.resizable),.normal,false)),("resizable, on top, all spaces",make(base.union(.resizable),.floating,true)),("fixed size, normal",make(base,.normal,false)),("resizable, borderless",make([.borderless,.resizable],.normal,false))]
for (name,w) in cases {
 var out:[String]=[]
 for s in ["_zoomLeft:","_zoomRight:","_zoomFill:","_zoomCenter:"] { let sel=NSSelectorFromString(s)
  guard w.responds(to:sel) else {out.append("\(s) none");continue}
  let item=NSMenuItem(title:"x",action:sel,keyEquivalent:"")
  out.append("\(s) enabled=\((w as NSMenuItemValidation?)?.validateMenuItem(item) ?? false)") }
 print(name,"|",out.joined(separator:", "),"| visible",w.isVisible)
}

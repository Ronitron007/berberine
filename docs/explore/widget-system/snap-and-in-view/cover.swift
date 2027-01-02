import AppKit
// The window of "another app". Reads "x y w h" lines (top-left origin) and "quit" from stdin. Never takes the focus.
let app=NSApplication.shared;app.setActivationPolicy(.accessory)
let w=NSPanel(contentRect:.zero,styleMask:[.borderless,.nonactivatingPanel],backing:.buffered,defer:false)
w.backgroundColor=NSColor(red:0.1,green:0.55,blue:0.35,alpha:1);w.isOpaque=true;w.level = .normal;w.hidesOnDeactivate=false
DispatchQueue.global().async{while let l=readLine(){let p=l.split(separator:" ").compactMap{Double($0)}
 DispatchQueue.main.async{if p.count==4{let H=NSScreen.screens[0].frame.height;w.setFrame(NSRect(x:p[0],y:H-p[1]-p[3],width:p[2],height:p[3]),display:true);w.orderFrontRegardless();print("id \(w.windowNumber)");fflush(stdout)}else if l=="hide"{w.orderOut(nil);print("hidden");fflush(stdout)}else{exit(0)}}}
 exit(0)}
app.run()

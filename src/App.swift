import Cocoa
import WebKit
import UniformTypeIdentifiers
import AVFoundation

final class Host: NSObject, NSApplicationDelegate, WKScriptMessageHandler, WKNavigationDelegate, NSWindowDelegate {
    private var window:NSWindow!
    private var w:WKWebView!
    private var proc:Process?
    private let input=Pipe(), output=Pipe()
    private var bytes=Data(), ready=false, ended=false
    let bundle=Bundle.main.resourceURL!
    func applicationDidFinishLaunching(_ notification:Notification){
        let m=NSMenu()
        let ai=NSMenuItem()
        m.addItem(ai)
        let am=NSMenu();ai.submenu=am
        am.addItem(withTitle:"关于抖音本地回复", action:#selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent:"")
        am.addItem(.separator())
        am.addItem(withTitle:"隐藏", action:#selector(NSApplication.hide(_:)), keyEquivalent:"h")
        am.addItem(withTitle:"退出抖音本地回复",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
        let ei=NSMenuItem();m.addItem(ei)
        let em=NSMenu(title:"编辑");ei.submenu=em
        for (title,action,key) in [("撤销","undo:","z"),("剪切","cut:","x"),("拷贝","copy:","c"),("粘贴","paste:","v"),("全选","selectAll:","a")] {em.addItem(withTitle:title,action:NSSelectorFromString(action),keyEquivalent:key)}
        let wi=NSMenuItem();m.addItem(wi)
        let wm=NSMenu(title:"窗口");wi.submenu=wm
        wm.addItem(withTitle:"最小化",action:#selector(NSWindow.performMiniaturize(_:)),keyEquivalent:"m")
        wm.addItem(withTitle:"关闭窗口",action:#selector(NSWindow.performClose(_:)),keyEquivalent:"w")
        NSApplication.shared.mainMenu=m
        let cfg=WKWebViewConfiguration()
        cfg.userContentController.add(self,name:"desk")
        cfg.websiteDataStore = .nonPersistent()
        w=WKWebView(frame:.zero,configuration:cfg)
        w.navigationDelegate=self
        let screen=NSScreen.main?.visibleFrame.size ?? CGSize(width:1280,height:800)
        let rect=NSRect(x:0,y:0,width:min(1110,screen.width-32),height:min(758,screen.height-60))
        window=NSWindow(contentRect:rect,styleMask:[.titled,.closable,.miniaturizable,.resizable],backing:.buffered,defer:false)
        window.minSize=NSSize(width:885,height:605);window.isReleasedWhenClosed=false
        window.title="抖音本地回复";window.delegate=self;window.contentView=w;window.center()
        window.setFrameAutosaveName("DouyinLocalReplyWindow")
        if !CommandLine.arguments.contains("--background"){window.makeKeyAndOrderFront(nil);NSApp.activate(ignoringOtherApps:true)}
        let dir=bundle.appendingPathComponent("ui")
        w.loadFileURL(dir.appendingPathComponent("index.html"),allowingReadAccessTo:dir)
        launch()
    }
    func applicationShouldHandleReopen(_ sender:NSApplication, hasVisibleWindows flag:Bool)->Bool {
        window.makeKeyAndOrderFront(nil);NSApp.activate(ignoringOtherApps:true);return true
    }
    func windowShouldClose(_ sender:NSWindow)->Bool{NSApp.hide(nil);return false}
    func webView(_ webView:WKWebView,decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping (WKNavigationActionPolicy)->Void){
        decisionHandler(action.request.url?.standardizedFileURL.path == bundle.appendingPathComponent("ui/index.html").path && action.request.url?.isFileURL == true ? .allow:.cancel)
    }
    func webView(_ webView:WKWebView,didFinish navigation:WKNavigation!){
        ready=true
        if CommandLine.arguments.contains("--connect"){w.evaluateJavaScript("if(typeof nav==='function' && state){nav('account')}else{location.hash='connect'}")}
        if proc?.isRunning != true { failure() }
    }
    func reply(_ obj:Any){
        guard let d=try? JSONSerialization.data(withJSONObject:obj),let j=String(data:d,encoding:.utf8) else{return}
        w.evaluateJavaScript("window.receive && window.receive("+j+")")
    }
    func failure(){
        guard ready && !ended else{return}
        reply(["fatal":"本地服务未启动。请确认未重复打开应用，退出后重试。"])
    }
    func launch(){
        let p=Process()
        let config=NSHomeDirectory()+"/Library/Application Support/DouyinLocalReply/node-path"
        let configured=(try? String(contentsOfFile:config, encoding:.utf8))?.trimmingCharacters(in:.whitespacesAndNewlines) ?? ""
        let paths=[configured,"/opt/homebrew/bin/node","/usr/local/bin/node"]
        guard let n=paths.first(where:{$0.hasPrefix("/") && FileManager.default.isExecutableFile(atPath:$0)}) else {failure();return}
        p.executableURL=URL(fileURLWithPath:n)
        p.currentDirectoryURL=bundle
        p.arguments=[bundle.appendingPathComponent("engine.cjs").path] + (CommandLine.arguments.contains("--connect") ? ["--connect"]:[])
        var env=ProcessInfo.processInfo.environment
        for k in ["NODE_OPTIONS","NODE_PATH","NODE_DEBUG","PWDEBUG","DEBUG","PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH"] {env.removeValue(forKey:k)}
        env["PATH"]="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin";p.environment=env
        p.standardInput=input;p.standardOutput=output;p.standardError=FileHandle.nullDevice
        output.fileHandleForReading.readabilityHandler={ [weak self] h in
            let d=h.availableData
            if d.isEmpty{h.readabilityHandler=nil;return}
            DispatchQueue.main.async{self?.consume(d)}
        }
        p.terminationHandler={ [weak self] _ in DispatchQueue.main.async{self?.failure()} }
        proc=p
        do{try p.run()}catch{failure()}
    }
    func consume(_ data:Data){
        bytes.append(data)
        while let end=bytes.firstIndex(of:10){
            let line=Data(bytes[..<end]);bytes.removeSubrange(...end)
            if let o=try? JSONSerialization.jsonObject(with:line){reply(o)}
        }
    }
    func userContentController(_ userContentController: WKUserContentController,didReceive message:WKScriptMessage){
        guard message.frameInfo.isMainFrame,message.frameInfo.request.url?.isFileURL == true,let q=message.body as? [String:Any],let id=q["id"] as? Int,let action=q["a"] as? String else{return}
        let details=q["d"] as? [String:Any] ?? [:]
        if action=="pick"{
            let isCover=(details["type"] as? String)=="cover"
            let panel=NSOpenPanel();panel.allowsMultipleSelection=false;panel.canChooseDirectories=false
            panel.allowedContentTypes=isCover ? [.png,.jpeg]:[.mpeg4Movie,.quickTimeMovie,UTType(filenameExtension:"m4v")!]
            panel.beginSheetModal(for:window){[weak self] result in
                self?.reply(["id":id,"result":result == .OK ? panel.url?.path ?? "" : ""])
            };return
        }
        if action=="thumbnail"{
            guard let file=details["file"] as? String,["mp4","mov","m4v","jpg","png","jpeg"].contains(URL(fileURLWithPath:file).pathExtension.lowercased()) else{reply(["id":id,"result":""]);return}
            DispatchQueue.global().async{
                let url=URL(fileURLWithPath:file)
                var cg:CGImage?
                if ["mp4","mov","m4v"].contains(url.pathExtension.lowercased()){
                    let g=AVAssetImageGenerator(asset:AVURLAsset(url:url));g.appliesPreferredTrackTransform=true;g.maximumSize=NSSize(width:600,height:600)
                    cg=try? g.copyCGImage(at:.zero,actualTime:nil)
                } else if let src=CGImageSourceCreateWithURL(url as CFURL,nil) {
                    cg=CGImageSourceCreateThumbnailAtIndex(src,0,[kCGImageSourceCreateThumbnailFromImageAlways:true,kCGImageSourceThumbnailMaxPixelSize:600,kCGImageSourceCreateThumbnailWithTransform:true] as CFDictionary)
                }
                let encoded=cg.flatMap{NSBitmapImageRep(cgImage:$0).representation(using:.jpeg,properties:[.compressionFactor:0.8])?.base64EncodedString()} ?? ""
                DispatchQueue.main.async{[weak self] in self?.reply(["id":id,"result":encoded])}
            };return
        }
        guard proc?.isRunning == true, var d=try? JSONSerialization.data(withJSONObject:q) else{failure();return}
        d.append(10);try? input.fileHandleForWriting.write(contentsOf:d)
    }
    func applicationWillTerminate(_ notification:Notification){ended=true;try? input.fileHandleForWriting.close()}
}
signal(SIGPIPE,SIG_IGN)
let app=NSApplication.shared
let host=Host()
app.setActivationPolicy(.regular)
app.delegate=host
app.run()

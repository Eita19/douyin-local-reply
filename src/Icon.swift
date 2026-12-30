import AppKit
let dir=CommandLine.arguments[1]
for (size,scale) in [(16,1),(16,2),(32,1),(32,2),(128,1),(128,2),(256,1),(256,2),(512,1),(512,2)] {
 let n=size*scale
 let bmp=NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:n,pixelsHigh:n,bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
 NSGraphicsContext.current=NSGraphicsContext(bitmapImageRep:bmp)
 let tr=NSAffineTransform();tr.scale(by:CGFloat(n)/1024);tr.concat()
 let base=NSBezierPath(roundedRect:NSRect(x:86,y:86,width:852,height:852),xRadius:198,yRadius:198)
 NSGradient(starting:NSColor(srgbRed:0.22,green:0.26,blue:0.4,alpha:1),ending:NSColor(srgbRed:0.075,green:0.09,blue:0.16,alpha:1))!.draw(in:base,angle:-65)
 let plate=NSBezierPath(roundedRect:NSRect(x:203,y:215,width:618,height:594),xRadius:169,yRadius:169)
 NSGradient(starting:NSColor(srgbRed:1,green:0.45,blue:0.5,alpha:1),ending:NSColor(srgbRed:0.88,green:0.1,blue:0.31,alpha:1))!.draw(in:plate,angle:-64)
 let p=NSBezierPath();p.move(to:NSPoint(x:436,y:350));p.line(to:NSPoint(x:436,y:674));p.curve(to:NSPoint(x:490,y:699),controlPoint1:NSPoint(x:436,y:710),controlPoint2:NSPoint(x:460,y:716));p.line(to:NSPoint(x:725,y:546));p.curve(to:NSPoint(x:725,y:478),controlPoint1:NSPoint(x:752,y:528),controlPoint2:NSPoint(x:752,y:496));p.line(to:NSPoint(x:490,y:325));p.curve(to:NSPoint(x:436,y:350),controlPoint1:NSPoint(x:460,y:308),controlPoint2:NSPoint(x:436,y:314));NSColor.white.setFill();p.fill()
 NSColor(srgbRed:0.55,green:1,blue:0.93,alpha:1).setFill()
 NSBezierPath(roundedRect:NSRect(x:294,y:398,width:66,height:228),xRadius:33,yRadius:33).fill()
 NSGraphicsContext.current=nil
 try! bmp.representation(using:.png,properties:[:])!.write(to:URL(fileURLWithPath:dir+"/icon_\(size)x\(size)"+(scale==2 ? "@2x":"")+".png"))
}

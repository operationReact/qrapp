import Foundation
import CoreGraphics
import ImageIO
import UniformTypeIdentifiers

// Render the existing official transparent brand mark on an opaque white canvas.
// Keep generous padding for the system's rounded-corner mask.
enum IconError: Error { case invalidArguments, invalidSource, invalidCanvas, exportFailed }
guard CommandLine.arguments.count == 3 else { throw IconError.invalidArguments }
let sourceURL = URL(fileURLWithPath: CommandLine.arguments[1])
let targetURL = URL(fileURLWithPath: CommandLine.arguments[2])
guard let source = CGImageSourceCreateWithURL(sourceURL as CFURL, nil),
      let logo = CGImageSourceCreateImageAtIndex(source, 0, nil),
      logo.width > 0, logo.height > 0 else { throw IconError.invalidSource }

let size = 1024
let colorSpace = CGColorSpace(name: CGColorSpace.sRGB)!
guard let canvas = CGContext(data: nil, width: size, height: size,
                             bitsPerComponent: 8, bytesPerRow: size * 4,
                             space: colorSpace,
                             bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else {
    throw IconError.invalidCanvas
}
canvas.setFillColor(red: 1, green: 1, blue: 1, alpha: 1)
canvas.fill(CGRect(x: 0, y: 0, width: size, height: size))
let scale = min(768.0 / Double(logo.width), 768.0 / Double(logo.height))
let width = Double(logo.width) * scale
let height = Double(logo.height) * scale
canvas.interpolationQuality = .high
canvas.draw(logo, in: CGRect(x: (1024.0 - width) / 2, y: (1024.0 - height) / 2,
                             width: width, height: height))
guard let image = canvas.makeImage(),
      let destination = CGImageDestinationCreateWithURL(targetURL as CFURL, UTType.png.identifier as CFString, 1, nil)
else { throw IconError.exportFailed }
CGImageDestinationAddImage(destination, image, nil)
guard CGImageDestinationFinalize(destination) else { throw IconError.exportFailed }

import fs from "node:fs";
import path from "node:path";
import { configureAppIcon } from "./configure-ios-icon.mjs";

const plistPath = path.resolve("ios/App/App/Info.plist");

if (!fs.existsSync(plistPath)) {
  console.error(`[ios] Missing generated Info.plist at ${plistPath}. Run 'npx cap add ios' first.`);
  process.exit(1);
}

let plist = fs.readFileSync(plistPath, "utf8");

const entries = [
  [
    "NSLocationWhenInUseUsageDescription",
    "Bro & Bro uses your location only while you use the app to help show nearby food-court locations. You can also choose a location manually.",
  ],
  [
    "NSPhotoLibraryUsageDescription",
    "Bro & Bro lets you choose photos to submit to Hall of Happiness when you explicitly select an image for upload.",
  ],
];

const escapeXml = (value) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

for (const [key, value] of entries) {
  if (plist.includes(`<key>${key}</key>`)) continue;
  const rootEnd = plist.lastIndexOf("</dict>");
  if (rootEnd < 0) throw new Error(`Expected an XML dictionary in ${plistPath}`);
  const entry = `\t<key>${key}</key>\n\t<string>${escapeXml(value)}</string>\n`;
  plist = plist.slice(0, rootEnd) + entry + plist.slice(rootEnd);
}

fs.writeFileSync(plistPath, plist);
console.log("[ios] Applied App Store privacy purpose strings to Info.plist");

// iPhones have no Back button, so people expect to swipe from the left edge. Capacitor leaves that off.
const scenePath = path.resolve("ios/App/App/SceneDelegate.swift");
const scene = fs.readFileSync(scenePath, "utf8");
if (!scene.includes("BroViewController")) {
  const stock = "rootViewController = CAPBridgeViewController()";
  if (!scene.includes(stock)) throw new Error("Capacitor's SceneDelegate changed; swipe back could not be enabled");
  fs.writeFileSync(scenePath, scene.replace(stock, "rootViewController = BroViewController()") + `
import QuickLook

class BroViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        webView?.allowsBackForwardNavigationGestures = true
        NSLog("BroBro swipe back enabled")
        bridge?.registerPluginInstance(BroFiles())
        #if DEBUG
        // The iPhone check starts the app this way and photographs the result.
        if ProcessInfo.processInfo.arguments.contains("--open-sample-file") {
            DispatchQueue.main.asyncAfter(deadline: .now() + 20) { [weak self] in
                let page = UIGraphicsPDFRenderer(bounds: CGRect(x: 0, y: 0, width: 595, height: 842)).pdfData { pdf in
                    pdf.beginPage()
                    ("Sample invoice" as NSString).draw(at: CGPoint(x: 60, y: 80), withAttributes: [.font: UIFont.boldSystemFont(ofSize: 48)])
                }
                self?.webView?.evaluateJavaScript("window.Capacitor.nativePromise('BroFiles', 'open', { name: 'Sample.pdf', data: '\\(page.base64EncodedString())' }); null")
            }
        }
        #endif
    }
}

/// Shows a file from the web app in Apple's viewer, which can save, share and print it. See src/lib/saveFile.js.
class BroFiles: CAPPlugin, CAPBridgedPlugin, QLPreviewControllerDataSource {
    let identifier = "BroFiles"
    let jsName = "BroFiles"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise)]
    private var file: URL?

    @objc func open(_ call: CAPPluginCall) {
        guard let text = call.getString("data"), let data = Data(base64Encoded: text), !data.isEmpty,
              let name = call.getString("name").map({ ($0 as NSString).lastPathComponent }), !name.isEmpty else {
            call.reject("The file is missing")
            return
        }
        let target = FileManager.default.temporaryDirectory.appendingPathComponent(name)
        do { try data.write(to: target, options: .atomic) } catch {
            call.reject("The file could not be saved")
            return
        }
        DispatchQueue.main.async {
            guard let screen = self.bridge?.viewController, screen.presentedViewController == nil else {
                call.reject("Something else is open")
                return
            }
            self.file = target
            let viewer = QLPreviewController()
            viewer.dataSource = self
            screen.present(viewer, animated: true) {
                NSLog("BroBro file opened")
                call.resolve()
            }
        }
    }

    func numberOfPreviewItems(in controller: QLPreviewController) -> Int { file == nil ? 0 : 1 }
    func previewController(_ controller: QLPreviewController, previewItemAt index: Int) -> QLPreviewItem { file! as NSURL }
}
`);
}
console.log("[ios] Enabled swipe back and file viewing");

configureAppIcon();

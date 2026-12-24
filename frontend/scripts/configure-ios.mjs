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
class BroViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        webView?.allowsBackForwardNavigationGestures = true
        NSLog("BroBro swipe back enabled")
    }
}
`);
}
console.log("[ios] Enabled swipe back");

configureAppIcon();

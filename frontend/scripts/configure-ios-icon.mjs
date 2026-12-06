import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const scripts = path.dirname(fileURLToPath(import.meta.url));
export const ICON_FILENAME = "BroBro-AppIcon-1024.png";
export const brandSource = path.resolve(scripts, "../public/brand/main.png");

export function validateIcon(png) {
  if (png.length < 33 || png.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a"
      || png.toString("ascii", 12, 16) !== "IHDR"
      || png.readUInt32BE(16) !== 1024 || png.readUInt32BE(20) !== 1024
      || png[24] !== 8 || png[25] !== 2) {
    throw new Error("App icon must be 1024x1024, 8-bit RGB PNG without an alpha channel");
  }
}

export function configureAppIcon(root = process.cwd()) {
  if (process.platform !== "darwin") throw new Error("iOS icon rendering requires macOS");
  const catalog = path.resolve(root, "ios/App/App/Assets.xcassets/AppIcon.appiconset");
  const manifest = path.join(catalog, "Contents.json");
  if (!fs.existsSync(manifest)) throw new Error("Generated AppIcon asset catalog is missing; run npx cap add ios");
  if (!fs.existsSync(brandSource)) throw new Error("Official Bro & Bro brand mark is missing");
  const output = path.join(catalog, ICON_FILENAME);
  const temporary = path.join(catalog, ".brobro-icon.tmp.png");
  try {
    execFileSync("swift", [path.join(scripts, "render-ios-icon.swift"), brandSource, temporary], { stdio: "inherit" });
    validateIcon(fs.readFileSync(temporary));
    // Also use macOS ImageIO via sips to confirm the file decodes and has no alpha.
    const properties = execFileSync("sips", ["-g", "pixelWidth", "-g", "pixelHeight", "-g", "hasAlpha", temporary], { encoding: "utf8" });
    if (!/pixelWidth:\s*1024\b/.test(properties) || !/pixelHeight:\s*1024\b/.test(properties)
        || !/hasAlpha:\s*no\b/i.test(properties)) throw new Error("Unexpected rendered app icon properties");
    fs.renameSync(temporary, output);
    const contents = {
      images: [{ filename: ICON_FILENAME, idiom: "universal", platform: "ios", size: "1024x1024" }],
      info: { author: "xcode", version: 1 }
    };
    fs.writeFileSync(manifest, JSON.stringify(contents, null, 2) + "\n");
    // Remove unreferenced template image files only inside this dedicated icon set.
    for (const entry of fs.readdirSync(catalog, { withFileTypes: true })) {
      if (entry.isFile() && /\.(png|jpe?g)$/i.test(entry.name) && entry.name !== ICON_FILENAME) {
        fs.unlinkSync(path.join(catalog, entry.name));
      }
    }
    const installed = JSON.parse(fs.readFileSync(manifest, "utf8"));
    if (installed.images.length !== 1 || installed.images[0].filename !== ICON_FILENAME) throw new Error("Branded icon not selected");
    validateIcon(fs.readFileSync(output));
    console.log("[ios] Installed official Bro & Bro 1024x1024 opaque app icon");
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}

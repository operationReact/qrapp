import { registerPlugin } from "@capacitor/core";

// Added to the iPhone app by scripts/configure-ios.mjs: shows the file in Apple's viewer, with Save, Share and Print.
const appViewer = registerPlugin("BroFiles");

const base64Of = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(",")[1]);
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

/** Gives the customer a file. The iPhone app silently ignores ordinary web downloads, so it opens the file instead. */
export async function saveFile(blob, name, { win = window, viewer = appViewer, encode = base64Of } = {}) {
  if (win.Capacitor?.getPlatform?.() === "ios") {
    await viewer.open({ name, data: await encode(blob) });
    return;
  }
  const url = win.URL.createObjectURL(blob), link = win.document.createElement("a");
  link.href = url;
  link.download = name;
  win.document.body.append(link);
  link.click();
  link.remove();
  // Safari reads the file after the click, so the link has to outlive it.
  win.setTimeout(() => win.URL.revokeObjectURL(url), 60_000);
}

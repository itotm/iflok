// Drawing QR codes on a canvas (qrcode-generator, loaded only when needed)
// and reading them from a camera picture: BarcodeDetector where the browser
// has it (Chrome on Android, ChromeOS, macOS), jsQR elsewhere (Safari, Firefox,
// Chrome on Linux), also loaded only when needed.

export async function drawQr(canvas: HTMLCanvasElement, text: string, mode: "Byte" | "Alphanumeric", size = 360): Promise<void> {
  const { default: qrcode } = await import("qrcode-generator");
  const qr = qrcode(0, "L");
  qr.addData(text, mode);
  qr.make();
  const n = qr.getModuleCount();
  const margin = 4;
  const cell = Math.max(2, Math.floor(size / (n + 2 * margin)));
  canvas.width = canvas.height = (n + 2 * margin) * cell;
  const c = canvas.getContext("2d")!;
  c.fillStyle = "#fff";
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.fillStyle = "#000";
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (qr.isDark(r, k)) c.fillRect((k + margin) * cell, (r + margin) * cell, cell, cell);
}

interface Detector {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}

type Reader = (video: HTMLVideoElement) => Promise<string[]>;

/** a function that returns the texts of the QR codes in the current picture of a video */
export async function qrReader(): Promise<Reader> {
  const BD = (window as unknown as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> } }).BarcodeDetector;
  if (BD && (await BD.getSupportedFormats().catch(() => [] as string[])).includes("qr_code")) {
    const detector = new BD({ formats: ["qr_code"] });
    return async (video) => (await detector.detect(video)).map((b) => b.rawValue);
  }
  const { default: jsQR } = await import("jsqr");
  const canvas = document.createElement("canvas");
  const c = canvas.getContext("2d", { willReadFrequently: true })!;
  return async (video) => {
    if (!video.videoWidth) return [];
    // at most 800 pixels across: enough for a code that fills part of the picture, and fast
    const k = Math.min(1, 800 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * k);
    canvas.height = Math.round(video.videoHeight * k);
    c.drawImage(video, 0, 0, canvas.width, canvas.height);
    const img = c.getImageData(0, 0, canvas.width, canvas.height);
    const code = jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" });
    return code ? [code.data] : [];
  };
}

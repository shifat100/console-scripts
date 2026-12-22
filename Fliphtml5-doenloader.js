(async () => {
  // === CONFIGURE HERE ===
  const START_PAGE = 1;
  const END_PAGE = 10;
  const DELAY_MS = 1500;
  const SELECTOR = "div.side-image img";
  const OUTPUT_NAME = `pages_${START_PAGE}_to_${END_PAGE}.zip`;
  // ======================

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const seen = new Set();
  const urls = [];

  for (let p = START_PAGE; p <= END_PAGE; p++) {
    window.location.hash = `#p=${p}`;
    await sleep(DELAY_MS);

    // Wait briefly if images are still decoding
    for (let tries = 0; tries < 20; tries++) {
      const imgs = [...document.querySelectorAll(SELECTOR)];
      const ready = imgs.length > 0 && imgs.every((i) => !i.src || i.src.startsWith("data:") || (i.complete && i.naturalWidth > 0));
      if (ready) break;
      await sleep(250);
    }

    let added = 0;
    for (const img of document.querySelectorAll(SELECTOR)) {
      if (img.src && !img.src.startsWith("data:") && img.complete && img.naturalWidth > 10) {
        if (!seen.has(img.src)) {
          seen.add(img.src);
          urls.push(img.src);
          added++;
        }
      }
    }
    console.log(`[#p=${p}] +${added} new (Total: ${urls.length})`);
  }

  if (!urls.length) {
    console.error("No images collected.");
    return;
  }

  // Fetch all images
  const files = [];
  const pad = Math.max(3, String(urls.length).length);
  for (let i = 0; i < urls.length; i++) {
    const res = await fetch(urls[i]);
    const buf = new Uint8Array(await res.arrayBuffer());
    const match = new URL(urls[i]).pathname.match(/\.(webp|jpe?g|png|gif)$/i);
    const ext = match ? match[0].toLowerCase() : ".webp";
    const name = `page_${String(i + 1).padStart(pad, "0")}${ext}`;
    files.push({ name, data: buf });
    console.log(`Fetched ${name}`);
  }

  // Minimal pure-JS ZIP builder (STORE)
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    crcTable[n] = c >>> 0;
  }
  const crc32 = (bytes) => {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  };

  const enc = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const f of files) {
    const nameBytes = enc.encode(f.name);
    const crc = crc32(f.data);
    const size = f.data.length;

    const lfh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lfh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lfh.set(nameBytes, 30);

    const cdh = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cdh.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    cdh.set(nameBytes, 46);

    localParts.push(lfh, f.data);
    centralParts.push(cdh);
    offset += lfh.length + size;
  }

  const cdSize = centralParts.reduce((a, b) => a + b.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  const blob = new Blob([...localParts, ...centralParts, eocd], { type: "application/zip" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = OUTPUT_NAME;
  a.click();
  URL.revokeObjectURL(a.href);
  console.log(`Downloaded ${OUTPUT_NAME} (${files.length} images)`);
})();

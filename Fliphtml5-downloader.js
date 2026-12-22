(() => {
  const PANEL_ID = "fb-zip-downloader-panel";
  document.getElementById(PANEL_ID)?.remove();

  const SELECTOR = "div.side-image img";
  const currentMatch = window.location.hash.match(/p=(\d+)/i);
  const initialStart = currentMatch ? Number(currentMatch[1]) : 1;

  // --- Helper to create styled elements safely (Trusted Types / CSP friendly) ---
  const el = (tag, styles = {}, attrs = {}, children = []) => {
    const node = document.createElement(tag);
    Object.assign(node.style, styles);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "text") node.textContent = v;
      else node.setAttribute(k, v);
    }
    for (const child of children) node.appendChild(child);
    return node;
  };

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // --- Build Modern Floating UI ---
  const panel = el("div", {
    position: "fixed",
    top: "20px",
    right: "20px",
    width: "330px",
    zIndex: "2147483647",
    background: "rgba(18, 20, 28, 0.94)",
    backdropFilter: "blur(12px)",
    color: "#f3f4f6",
    border: "1px solid rgba(255, 255, 255, 0.14)",
    borderRadius: "14px",
    padding: "16px",
    boxShadow: "0 18px 45px rgba(0, 0, 0, 0.45)",
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
    fontSize: "13px",
    lineHeight: "1.4",
    boxSizing: "border-box",
  }, { id: PANEL_ID });

  // Prevent flipbook keyboard shortcuts from firing while typing in inputs
  ["keydown", "keyup", "keypress"].forEach((evt) =>
    panel.addEventListener(evt, (e) => e.stopPropagation())
  );

  let aborted = false;
  let stopEarly = false;

  const closeBtn = el("button", {
    background: "transparent",
    border: "none",
    color: "#9ca3af",
    fontSize: "18px",
    cursor: "pointer",
    padding: "0 4px",
    lineHeight: "1",
  }, { text: "×", title: "Close" });
  closeBtn.onclick = () => {
    aborted = true;
    panel.remove();
  };

  const header = el("div", {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "12px",
  }, {}, [
    el("div", { fontWeight: "700", fontSize: "15px", color: "#fff" }, { text: "Flipbook ZIP Downloader" }),
    closeBtn,
  ]);

  const inputStyle = {
    width: "100%",
    padding: "8px 10px",
    borderRadius: "8px",
    border: "1px solid rgba(255,255,255,0.16)",
    background: "rgba(255,255,255,0.07)",
    color: "#fff",
    fontSize: "13px",
    outline: "none",
    boxSizing: "border-box",
    marginTop: "4px",
  };

  const labelStyle = {
    display: "block",
    fontSize: "11px",
    fontWeight: "600",
    color: "#9ca3af",
    textTransform: "uppercase",
    letterSpacing: "0.04em",
  };

  const startInput = el("input", inputStyle, { type: "number", min: "1", value: String(initialStart) });
  const endInput = el("input", inputStyle, { type: "number", min: "1", value: String(initialStart + 9) });
  const delayInput = el("input", inputStyle, { type: "number", min: "200", step: "100", value: "1500" });

  const row = el("div", {
    display: "grid",
    gridTemplateColumns: "1fr 1fr 1fr",
    gap: "8px",
    marginBottom: "12px",
  }, {}, [
    el("label", labelStyle, { text: "Start Page" }, [startInput]),
    el("label", labelStyle, { text: "End Page" }, [endInput]),
    el("label", labelStyle, { text: "Delay (ms)" }, [delayInput]),
  ]);

  const btnBase = {
    width: "100%",
    padding: "10px 12px",
    borderRadius: "9px",
    border: "none",
    fontWeight: "600",
    fontSize: "13px",
    cursor: "pointer",
    transition: "opacity 0.15s",
  };

  const startBtn = el("button", {
    ...btnBase,
    background: "linear-gradient(135deg, #3b82f6, #6366f1)",
    color: "#fff",
  }, { text: "Start & Download ZIP" });

  const stopBtn = el("button", {
    ...btnBase,
    background: "rgba(245, 158, 11, 0.2)",
    color: "#fbbf24",
    border: "1px solid rgba(245, 158, 11, 0.4)",
    display: "none",
    marginTop: "8px",
  }, { text: "Stop Scanning & Zip Collected" });

  const progressWrap = el("div", {
    width: "100%",
    height: "6px",
    background: "rgba(255,255,255,0.1)",
    borderRadius: "999px",
    overflow: "hidden",
    marginTop: "12px",
    display: "none",
  });

  const progressBar = el("div", {
    width: "0%",
    height: "100%",
    background: "linear-gradient(90deg, #3b82f6, #10b981)",
    transition: "width 0.2s ease",
  });
  progressWrap.appendChild(progressBar);

  const statusText = el("div", {
    marginTop: "8px",
    fontSize: "12px",
    color: "#d1d5db",
    minHeight: "16px",
    wordBreak: "break-word",
  }, { text: "Choose your page range and click Start." });

  panel.append(header, row, startBtn, stopBtn, progressWrap, statusText);
  document.body.appendChild(panel);
  endInput.focus();
  endInput.select();

  // --- Pure-JS ZIP Builder (STORE, CRC32) ---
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

  const buildZipBlob = (files) => {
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
      lv.setUint16(6, 0x0800, true);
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
      cv.setUint16(8, 0x0800, true);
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

    return new Blob([...localParts, ...centralParts, eocd], { type: "application/zip" });
  };

  const getExt = (url, contentType = "") => {
    const match = new URL(url, location.href).pathname.match(/\.(webp|jpe?g|png|gif)$/i);
    if (match) return match[0].toLowerCase();
    const mime = contentType.split(";")[0].trim().toLowerCase();
    return { "image/webp": ".webp", "image/jpeg": ".jpg", "image/png": ".png", "image/gif": ".gif" }[mime] || ".webp";
  };

  // --- Main Execution ---
  const setControlsLocked = (locked) => {
    [startInput, endInput, delayInput, startBtn].forEach((c) => {
      c.disabled = locked;
      c.style.opacity = locked ? "0.55" : "1";
    });
  };

  const run = async () => {
    const startPage = parseInt(startInput.value, 10);
    const endPage = parseInt(endInput.value, 10);
    const delayMs = Math.max(200, parseInt(delayInput.value, 10) || 1500);

    if (!Number.isFinite(startPage) || !Number.isFinite(endPage) || startPage < 1 || endPage < startPage) {
      statusText.style.color = "#f87171";
      statusText.textContent = "Invalid range: End Page must be >= Start Page (and >= 1).";
      return;
    }

    aborted = false;
    stopEarly = false;
    setControlsLocked(true);
    stopBtn.style.display = "block";
    progressWrap.style.display = "block";
    progressBar.style.width = "0%";
    statusText.style.color = "#d1d5db";

    const seen = new Set();
    const urls = [];
    const totalPages = endPage - startPage + 1;
    let lastScannedPage = startPage;

    for (let p = startPage; p <= endPage; p++) {
      if (aborted || stopEarly) break;
      lastScannedPage = p;

      window.location.hash = `#p=${p}`;
      statusText.textContent = `Scanning #p=${p} of ${endPage}... (${urls.length} image${urls.length === 1 ? "" : "s"} found)`;
      await sleep(delayMs);

      for (let tries = 0; tries < 20; tries++) {
        if (aborted || stopEarly) break;
        const imgs = [...document.querySelectorAll(SELECTOR)];
        const ready = imgs.length > 0 && imgs.every((i) => !i.src || i.src.startsWith("data:") || (i.complete && i.naturalWidth > 0));
        if (ready) break;
        await sleep(250);
      }

      for (const img of document.querySelectorAll(SELECTOR)) {
        if (img.src && !img.src.startsWith("data:") && img.complete && img.naturalWidth > 10 && !seen.has(img.src)) {
          seen.add(img.src);
          urls.push(img.src);
        }
      }

      const pct = Math.round(((p - startPage + 1) / totalPages) * 50);
      progressBar.style.width = `${pct}%`;
    }

    stopBtn.style.display = "none";

    if (aborted) return;

    if (!urls.length) {
      statusText.style.color = "#f87171";
      statusText.textContent = "No images found. Try increasing Delay (ms).";
      setControlsLocked(false);
      return;
    }

    const files = [];
    const pad = Math.max(3, String(urls.length).length);
    let failed = 0;

    for (let i = 0; i < urls.length; i++) {
      if (aborted) return;
      statusText.textContent = `Downloading image ${i + 1} / ${urls.length}...`;
      try {
        const res = await fetch(urls[i], { credentials: "include" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = new Uint8Array(await res.arrayBuffer());
        const ext = getExt(urls[i], res.headers.get("content-type") || "");
        files.push({ name: `page_${String(i + 1).padStart(pad, "0")}${ext}`, data });
      } catch (err) {
        failed++;
        console.warn("Skipped image:", urls[i], err);
      }
      const pct = 50 + Math.round(((i + 1) / urls.length) * 50);
      progressBar.style.width = `${pct}%`;
    }

    if (!files.length) {
      statusText.style.color = "#f87171";
      statusText.textContent = "All image downloads failed (check console for CORS/network errors).";
      setControlsLocked(false);
      return;
    }

    statusText.textContent = "Creating ZIP file...";
    const outputName = `pages_${startPage}_to_${lastScannedPage}.zip`;
    const blob = buildZipBlob(files);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = outputName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);

    statusText.style.color = "#34d399";
    statusText.textContent = `Done! Saved ${files.length} images to ${outputName}${failed ? ` (${failed} failed)` : ""}.`;
    setControlsLocked(false);
  };

  startBtn.onclick = run;
  stopBtn.onclick = () => {
    stopEarly = true;
    stopBtn.textContent = "Finishing current page...";
    stopBtn.disabled = true;
  };
  [startInput, endInput, delayInput].forEach((inp) =>
    inp.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !startBtn.disabled) run();
    })
  );
})();

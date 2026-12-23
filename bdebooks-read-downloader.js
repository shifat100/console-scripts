(() => {
  const PANEL_ID = "ch-article-zip-panel";
  document.getElementById(PANEL_ID)?.remove();

  const currentMatch = window.location.hash.match(/chapter-(\d+)/i);
  const initialStart = currentMatch ? Number(currentMatch[1]) : 1;

  // --- Safe DOM Helper (Trusted Types / CSP friendly) ---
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

  const escapeHtml = (str) =>
    String(str).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[c]));

  // --- Floating UI ---
  const panel = el("div", {
    position: "fixed",
    top: "20px",
    right: "20px",
    width: "340px",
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

  // সাইটের keyboard shortcut যেন ইনপুটে টাইপ করার সময় না চলে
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
    el("div", { fontWeight: "700", fontSize: "15px", color: "#fff" }, { text: "Chapter HTML ZIP Downloader" }),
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
  const delayInput = el("input", inputStyle, { type: "number", min: "100", step: "100", value: "1000" });
  const selectorInput = el("input", { ...inputStyle, marginBottom: "12px" }, { type: "text", value: "article" });

  const row = el("div", {
    display: "grid",
    gridTemplateColumns: "1fr 1fr 1fr",
    gap: "8px",
    marginBottom: "10px",
  }, {}, [
    el("label", labelStyle, { text: "Start Ch" }, [startInput]),
    el("label", labelStyle, { text: "End Ch" }, [endInput]),
    el("label", labelStyle, { text: "Delay (ms)" }, [delayInput]),
  ]);

  const selectorRow = el("label", { ...labelStyle, marginBottom: "2px" }, { text: "CSS Selector" }, [selectorInput]);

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
  }, { text: "Stop & Zip Collected" });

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
  }, { text: "Chapter range দিয়ে Start ক্লিক করুন।" });

  panel.append(header, row, selectorRow, startBtn, stopBtn, progressWrap, statusText);
  document.body.appendChild(panel);
  endInput.focus();
  endInput.select();

  // --- Pure-JS ZIP Builder (STORE, CRC32, UTF-8) ---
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

  // --- Standalone HTML5 Document Builder ---
  const buildHtmlFile = (articleEl, chapterNum) => {
    const clone = articleEl.cloneNode(true);

    // Article-এর ভেতরের relative img src থাকলে absolute URL-এ রূপান্তর
    clone.querySelectorAll("img[src]").forEach((img) => {
      const src = img.getAttribute("src");
      if (src && !src.startsWith("data:") && !src.startsWith("blob:")) {
        try {
          img.setAttribute("src", new URL(src, location.href).href);
        } catch {}
      }
    });

    const heading = clone.querySelector("h1, h2, h3")?.textContent?.trim();
    const title = heading || `Chapter ${chapterNum}`;
    const lang = document.documentElement.lang || "bn";

    return `<!DOCTYPE html>
<html lang="${escapeHtml(lang)}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)}</title>
  <style>
    body {
      max-width: 820px;
      margin: 40px auto;
      padding: 0 20px;
      font-family: system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans Bengali", sans-serif;
      font-size: 18px;
      line-height: 1.8;
      color: #1f2937;
      background: #ffffff;
    }
    img { max-width: 100%; height: auto; display: block; margin: 16px auto; }
    h1, h2, h3 { line-height: 1.35; }
  </style>
</head>
<body>
${clone.outerHTML}
</body>
</html>`;
  };

  const setControlsLocked = (locked) => {
    [startInput, endInput, delayInput, selectorInput, startBtn].forEach((c) => {
      c.disabled = locked;
      c.style.opacity = locked ? "0.55" : "1";
    });
  };

  // --- Main Execution ---
  const run = async () => {
    const startCh = parseInt(startInput.value, 10);
    const endCh = parseInt(endInput.value, 10);
    const delayMs = Math.max(100, parseInt(delayInput.value, 10) || 1000);
    const selector = selectorInput.value.trim() || "article";

    if (!Number.isFinite(startCh) || !Number.isFinite(endCh) || startCh < 1 || endCh < startCh) {
      statusText.style.color = "#f87171";
      statusText.textContent = "ভুল রেঞ্জ: End Ch অবশ্যই Start Ch এর সমান বা বড় হতে হবে।";
      return;
    }

    aborted = false;
    stopEarly = false;
    setControlsLocked(true);

    stopBtn.disabled = false;
    stopBtn.textContent = "Stop & Zip Collected";
    stopBtn.style.display = "block";

    progressWrap.style.display = "block";
    progressBar.style.width = "0%";
    statusText.style.color = "#d1d5db";

    const enc = new TextEncoder();
    const files = [];
    const seenHtml = new Set();
    const totalChapters = endCh - startCh + 1;
    const pad = Math.max(3, String(endCh).length);
    let lastSavedCh = startCh;
    let skipped = 0;

    for (let ch = startCh; ch <= endCh; ch++) {
      if (aborted || stopEarly) break;

      const targetHash = `#chapter-${ch}`;
      const isSameHash = window.location.hash.toLowerCase() === targetHash.toLowerCase();
      const prevHtml = isSameHash ? "" : (document.querySelector(selector)?.innerHTML?.trim() || "");

      if (!isSameHash) {
        window.location.hash = targetHash;
      }

      statusText.textContent = `Loading ${targetHash} (of ${endCh})... (${files.length} saved)`;
      await sleep(delayMs);

      let article = null;
      for (let tries = 0; tries < 32; tries++) {
        if (aborted || stopEarly) break;
        const candidate = document.querySelector(selector);
        const html = candidate?.innerHTML?.trim() || "";
        const hasContent =
          html.length > 0 &&
          (candidate.textContent.trim().length > 0 || Boolean(candidate.querySelector("img")));

        if (hasContent && (isSameHash || html !== prevHtml)) {
          article = candidate;
          break;
        }
        await sleep(250);
      }

      if (aborted) break;
      if (!article) {
        if (stopEarly) break;
        skipped++;
        console.warn(`Skipped ${targetHash}: "${selector}" পাওয়া যায়নি বা আপডেট হয়নি।`);
        progressBar.style.width = `${Math.round(((ch - startCh + 1) / totalChapters) * 100)}%`;
        continue;
      }

      const rawHtml = article.innerHTML.trim();
      if (seenHtml.has(rawHtml)) {
        skipped++;
        console.warn(`Skipped ${targetHash}: ডুপ্লিকেট কন্টেন্ট।`);
        progressBar.style.width = `${Math.round(((ch - startCh + 1) / totalChapters) * 100)}%`;
        continue;
      }
      seenHtml.add(rawHtml);

      const htmlDoc = buildHtmlFile(article, ch);
      files.push({
        name: `chapter_${String(ch).padStart(pad, "0")}.html`,
        data: enc.encode(htmlDoc),
      });
      lastSavedCh = ch;

      progressBar.style.width = `${Math.round(((ch - startCh + 1) / totalChapters) * 100)}%`;
    }

    stopBtn.style.display = "none";
    if (aborted) return;

    if (!files.length) {
      statusText.style.color = "#f87171";
      statusText.textContent = `কোনো <${selector}> পাওয়া যায়নি। Delay বাড়িয়ে বা Selector চেক করে আবার চেষ্টা করুন।`;
      setControlsLocked(false);
      return;
    }

    statusText.textContent = "Creating ZIP file...";
    const outputName = `chapters_${startCh}_to_${lastSavedCh}.zip`;
    const blob = buildZipBlob(files);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = outputName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);

    statusText.style.color = "#34d399";
    statusText.textContent = `সম্পন্ন! ${files.length}টি HTML ফাইল ${outputName}-এ সেভ হয়েছে${skipped ? ` (${skipped}টি স্কিপড)` : ""}।`;
    setControlsLocked(false);
  };

  startBtn.onclick = run;
  stopBtn.onclick = () => {
    stopEarly = true;
    stopBtn.textContent = "Finishing current chapter...";
    stopBtn.disabled = true;
  };
  [startInput, endInput, delayInput, selectorInput].forEach((inp) =>
    inp.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !startBtn.disabled) run();
    })
  );
})();

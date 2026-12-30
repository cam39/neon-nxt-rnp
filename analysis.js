/* Neon™ NxT CRISPR RNP Workbench — Step 5: Sanger QC & ICE Analysis Module (Zero-Build) */
(function (global) {
  'use strict';

  // Session-only in-memory store for uploaded .ab1 files (not persisted to localStorage)
  // Map<filename, { name, bytes: Uint8Array, parsed: Object|null, error: string|null }>
  const ab1Files = new Map();
  let selectedViewerRxnId = null;
  let viewerCenterOffset = 0; // bp shift from cut site
  let viewerWindowBp = 70;
  let viewerYScale = 1.0;     // vertical peak height multiplier (0.4 .. 5.0)
  let pasteBuffer = '';
  let outcomeViewMode = 'group'; // 'group' | 'summary'

  // ==================== 0. SHARED OUTCOME COLUMN VISIBILITY ====================
  const OUTCOME_COLS_KEY = 'neon_nxt_outcome_cols_v1';
  const OUTCOME_COL_DEFS = [
    { key: 'sgrna', label: 'sgRNA', defaultOn: true },
    { key: 'donor', label: 'Donor', defaultOn: true },
    { key: 'sourceGrp', label: '来源段', defaultOn: true, summaryOnly: true },
    { key: 'status', label: '电转状态', defaultOn: false },
    { key: 'viab', label: '活率 (%)', defaultOn: false },
    { key: 'koScore', label: 'KO-Score (%)', defaultOn: true },
    { key: 'r2', label: 'R²', defaultOn: true },
    { key: 'note', label: '备注', defaultOn: true }
  ];

  function getDefaultOutcomeCols() {
    const map = {};
    OUTCOME_COL_DEFS.forEach(d => { map[d.key] = !!d.defaultOn; });
    return map;
  }

  function loadOutcomeCols() {
    const base = getDefaultOutcomeCols();
    try {
      const raw = global.localStorage ? global.localStorage.getItem(OUTCOME_COLS_KEY) : null;
      if (!raw) return base;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        OUTCOME_COL_DEFS.forEach(d => {
          if (typeof parsed[d.key] === 'boolean') base[d.key] = parsed[d.key];
        });
      }
    } catch (e) {}
    return base;
  }

  function saveOutcomeCols(cols) {
    try {
      if (global.localStorage) global.localStorage.setItem(OUTCOME_COLS_KEY, JSON.stringify(cols));
      return true;
    } catch (e) { return false; }
  }

  function renderColVisHtml(cols, opts = {}) {
    const isSummary = !!opts.isSummary;
    const defs = OUTCOME_COL_DEFS.filter(d => !d.summaryOnly || isSummary);
    const itemsHtml = defs.map(d =>
      `<label class="col-vis-item"><input type="checkbox" data-col-vis="${d.key}" ${cols[d.key] ? 'checked' : ''} /><span>${d.label}</span></label>`
    ).join('');
    return `<details class="col-vis-wrap"><summary class="btn btn-xs col-vis-btn" title="自定义显示或隐藏表格列（分析页与 Protocol 页同步生效）">⚙ 列显示</summary><div class="col-vis-menu"><div class="col-vis-head"><span>显示可选列</span><button type="button" class="col-vis-reset" data-col-vis-reset="1">恢复默认</button></div><div class="col-vis-list">${itemsHtml}</div></div></details>`;
  }

  function bindColVisMenu(container, onChange) {
    if (!container) return;
    container.querySelectorAll('.col-vis-wrap').forEach(wrap => {
      wrap.querySelectorAll('[data-col-vis]').forEach(cb => {
        cb.onchange = () => {
          const cols = loadOutcomeCols();
          cols[cb.dataset.colVis] = cb.checked;
          saveOutcomeCols(cols);
          if (typeof onChange === 'function') onChange(cols);
        };
      });
      const rst = wrap.querySelector('[data-col-vis-reset]');
      if (rst) rst.onclick = () => {
        const cols = getDefaultOutcomeCols();
        saveOutcomeCols(cols);
        if (typeof onChange === 'function') onChange(cols);
      };
    });
  }

  function syncOutcomeToGroups(state, rxnId, key, val) {
    if (!state || !state.analysis || !state.analysis.groupOutcomes) return;
    const goAll = state.analysis.groupOutcomes;
    const gdAll = state.analysis.groupData || {};
    const keys = Object.keys(goAll);
    if (!keys.length) return;
    let synced = false;
    keys.forEach(gk => {
      const owned = gdAll[gk]?.fileMap?.[rxnId]?.included !== false;
      if (goAll[gk]?.[rxnId] || owned) {
        if (!goAll[gk]) goAll[gk] = {};
        if (!goAll[gk][rxnId]) goAll[gk][rxnId] = {};
        goAll[gk][rxnId][key] = val;
        synced = true;
      }
    });
    if (!synced && keys.length === 1) {
      const gk = keys[0];
      if (!goAll[gk][rxnId]) goAll[gk][rxnId] = {};
      goAll[gk][rxnId][key] = val;
    }
  }

  // ==================== 1. ZERO-DEPENDENCY ZIP & XLSX BUILDERS ====================
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  function strToUtf8(str) {
    return new TextEncoder().encode(String(str || ''));
  }

  // Build standard STORE (method 0) ZIP archive as Uint8Array
  function buildZip(entries) {
    const localParts = [];
    const centralParts = [];
    let offset = 0;
    const now = new Date();
    const dosTime = ((now.getHours() & 31) << 11) | ((now.getMinutes() & 63) << 5) | ((now.getSeconds() >> 1) & 31);
    const dosDate = (((Math.max(1980, now.getFullYear()) - 1980) & 127) << 9) | (((now.getMonth() + 1) & 15) << 5) | (now.getDate() & 31);

    entries.forEach(({ name, data }) => {
      const nameBytes = strToUtf8(name);
      const dataBytes = data instanceof Uint8Array ? data : strToUtf8(data);
      const crc = crc32(dataBytes);
      const size = dataBytes.length;

      const lh = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
      lv.setUint16(8, 0, true);      // STORE
      lv.setUint16(10, dosTime, true);
      lv.setUint16(12, dosDate, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      lh.set(nameBytes, 30);

      localParts.push(lh, dataBytes);

      const ch = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      ch.set(nameBytes, 46);

      centralParts.push(ch);
      offset += lh.length + size;
    });

    const cdSize = centralParts.reduce((s, p) => s + p.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    const totalLen = offset + cdSize + 22;
    const out = new Uint8Array(totalLen);
    let pos = 0;
    localParts.forEach(p => { out.set(p, pos); pos += p.length; });
    centralParts.forEach(p => { out.set(p, pos); pos += p.length; });
    out.set(eocd, pos);
    return out;
  }

  function xmlEsc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  }

  function colLetter(idx) {
    let s = '', n = idx + 1;
    while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
    return s;
  }

  // Build valid minimal OOXML .xlsx (readable by Excel, openpyxl, Synthego/EditCo ICE)
  function buildXlsx(rows, sheetName = 'ICE_Definitions') {
    const rowXml = rows.map((row, rIdx) => {
      const rNum = rIdx + 1;
      const cells = row.map((val, cIdx) => {
        const ref = `${colLetter(cIdx)}${rNum}`;
        const str = val == null ? '' : String(val);
        if (!str) return '';
        return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(str)}</t></is></c>`;
      }).join('');
      return `<row r="${rNum}">${cells}</row>`;
    }).join('');

    const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`;

    const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

    const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="${xmlEsc(sheetName)}" sheetId="1" r:id="rId1"/></sheets>
</workbook>`;

    const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`;

    const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${rowXml}</sheetData>
</worksheet>`;

    return buildZip([
      { name: '[Content_Types].xml', data: contentTypes },
      { name: '_rels/.rels', data: rootRels },
      { name: 'xl/workbook.xml', data: workbook },
      { name: 'xl/_rels/workbook.xml.rels', data: wbRels },
      { name: 'xl/worksheets/sheet1.xml', data: sheet }
    ]);
  }

  function triggerBlobDownload(bytes, filename, mime) {
    const blob = new Blob([bytes], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 400);
  }

  // Strict EditCo ICE ASCII sanitizer (only A-Z, a-z, 0-9, _, -, .)
  function toIceAscii(str, fallback = 'neon_nxt', maxLen = 200) {
    const cleaned = String(str || '')
      .replace(/[^A-Za-z0-9._\-]+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^[_\.]+|[_\.]+$/g, '');
    return (cleaned || fallback).slice(0, maxLen);
  }

  // Sanitize .ab1 filename to strict ASCII while preserving .ab1 extension and avoiding collisions
  function buildSanitizedAb1Map(names) {
    const map = new Map();
    const used = new Set();
    names.forEach(orig => {
      const m = orig.match(/^(.*?)(\.ab1|\.abi)$/i);
      const base = m ? m[1] : orig;
      const ext = m ? m[2].toLowerCase() : '.ab1';
      let safe = toIceAscii(base, 'trace', 180) + ext;
      if (used.has(safe)) {
        let idx = 2;
        while (used.has(`${toIceAscii(base, 'trace', 170)}_${idx}${ext}`)) idx++;
        safe = `${toIceAscii(base, 'trace', 170)}_${idx}${ext}`;
      }
      used.add(safe);
      map.set(orig, safe);
    });
    return map;
  }

  // ==================== 2. ABIF (.ab1) PARSER & SEQUENCE HELPERS ====================
  function parseAb1(bytes) {
    if (!bytes || bytes.length < 128) throw new Error('文件过小，非有效 .ab1');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const magic = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
    if (magic !== 'ABIF') throw new Error('文件头不是 ABIF 格式');

    const numEntries = view.getInt32(18, false);
    const dirOffset = view.getInt32(26, false);
    if (numEntries <= 0 || dirOffset + numEntries * 28 > bytes.length) throw new Error('ABIF 目录损坏');

    const tags = {};
    for (let i = 0; i < numEntries; i++) {
      const p = dirOffset + i * 28;
      const name = String.fromCharCode(bytes[p], bytes[p + 1], bytes[p + 2], bytes[p + 3]);
      const number = view.getInt32(p + 4, false);
      const elemType = view.getInt16(p + 8, false);
      const elemSize = view.getInt16(p + 10, false);
      const count = view.getInt32(p + 12, false);
      const dataSize = view.getInt32(p + 16, false);
      const dataOffset = view.getInt32(p + 20, false);
      tags[`${name}_${number}`] = { name, number, elemType, elemSize, count, dataSize, dataOffset, inlineOffset: p + 20 };
    }

    const readBytes = tag => {
      if (!tag) return null;
      const start = tag.dataSize <= 4 ? tag.inlineOffset : tag.dataOffset;
      return bytes.subarray(start, start + tag.dataSize);
    };
    const readInt16Arr = tag => {
      if (!tag) return [];
      const start = tag.dataSize <= 4 ? tag.inlineOffset : tag.dataOffset;
      const arr = new Int16Array(tag.count);
      for (let i = 0; i < tag.count; i++) arr[i] = view.getInt16(start + i * 2, false);
      return arr;
    };

    const fwoBytes = readBytes(tags['FWO__1']);
    const fwo = fwoBytes && fwoBytes.length >= 4
      ? String.fromCharCode(fwoBytes[0], fwoBytes[1], fwoBytes[2], fwoBytes[3])
      : 'GATC';

    const traces = { A: [], C: [], G: [], T: [] };
    for (let ch = 0; ch < 4; ch++) {
      const base = fwo[ch] || 'GATC'[ch];
      traces[base] = readInt16Arr(tags[`DATA_${9 + ch}`] || tags[`DATA_${1 + ch}`]);
    }

    const pbasBytes = readBytes(tags['PBAS_2'] || tags['PBAS_1']);
    const seq = pbasBytes ? Array.from(pbasBytes).map(b => String.fromCharCode(b)).join('').toUpperCase() : '';
    const ploc = readInt16Arr(tags['PLOC_2'] || tags['PLOC_1']);
    const pconBytes = readBytes(tags['PCON_2'] || tags['PCON_1']);
    const qual = pconBytes ? Array.from(pconBytes) : [];
    const meanQ = qual.length ? Math.round((qual.reduce((a, b) => a + b, 0) / qual.length) * 10) / 10 : null;
    const traceLen = Math.max(traces.A.length, traces.C.length, traces.G.length, traces.T.length);

    return { seq, ploc, qual, meanQ, traces, traceLen, fwo };
  }

  function cleanDna(s) {
    return String(s || '').toUpperCase().replace(/U/g, 'T').replace(/[^ACGT]/g, '');
  }

  function revComp(s) {
    const map = { A: 'T', T: 'A', C: 'G', G: 'C', N: 'N' };
    return String(s || '').toUpperCase().split('').reverse().map(c => map[c] || 'N').join('');
  }

  // Locate sgRNA in sequence (forward or reverse complement, allowing up to 2 mismatches if exact fails)
  function findGuideInSeq(seq, guideRaw) {
    const g = cleanDna(guideRaw);
    if (!seq || g.length < 10) return null;
    const rc = revComp(g);
    const exactF = seq.indexOf(g);
    if (exactF >= 0) return { start: exactF, len: g.length, strand: '+', cutBaseIdx: exactF + g.length - 3, pamStart: exactF + g.length, mismatches: 0 };
    const exactR = seq.indexOf(rc);
    if (exactR >= 0) return { start: exactR, len: g.length, strand: '-', cutBaseIdx: exactR + 3, pamStart: Math.max(0, exactR - 3), mismatches: 0 };

    let best = null;
    for (const [pat, strand] of [[g, '+'], [rc, '-']]) {
      for (let i = 0; i <= seq.length - pat.length; i++) {
        let mm = 0;
        for (let j = 0; j < pat.length; j++) {
          if (seq[i + j] !== pat[j]) { mm++; if (mm > 2) break; }
        }
        if (mm <= 2 && (!best || mm < best.mismatches)) {
          best = {
            start: i, len: pat.length, strand, mismatches: mm,
            cutBaseIdx: strand === '+' ? i + pat.length - 3 : i + 3,
            pamStart: strand === '+' ? i + pat.length : Math.max(0, i - 3)
          };
        }
      }
    }
    return best;
  }

  // Align edited trace to control trace using an anchor 14-mer upstream of cut site
  function findOffsetInEdited(ctrlSeq, editSeq, anchorIdx) {
    if (!ctrlSeq || !editSeq) return 0;
    for (const shift of [-30, -45, -20, -60, 20]) {
      const pos = Math.max(10, Math.min(ctrlSeq.length - 16, anchorIdx + shift));
      const kmer = ctrlSeq.slice(pos, pos + 14);
      if (kmer.length < 12) continue;
      const hit = editSeq.indexOf(kmer);
      if (hit >= 0) return hit - pos;
    }
    return 0;
  }

  // Trim non-homologous 5' / 3' overhangs from a Donor sequence by aligning against WT Sanger sequence
  function trimDonorAgainstWt(donorRaw, wtSeqRaw) {
    const donor = cleanDna(donorRaw);
    const wt = cleanDna(wtSeqRaw);
    if (donor.length < 24 || wt.length < 40) {
      return { seq: donor, trimmed5: 0, trimmed3: 0, matched: false };
    }

    const alignOneStrand = (wtStr) => {
      for (const k of [12, 10]) {
        const hits = [];
        for (let i = 0; i <= donor.length - k; i++) {
          const kmer = donor.slice(i, i + k);
          let pos = wtStr.indexOf(kmer);
          while (pos >= 0) {
            hits.push({ i, pos, diag: pos - i });
            pos = wtStr.indexOf(kmer, pos + 1);
          }
        }
        if (hits.length < 2) continue;

        // Find dominant alignment cluster (tolerant to ±80 bp KI insertion/deletion between left & right HA)
        let bestCluster = [];
        for (let a = 0; a < hits.length; a++) {
          const d0 = hits[a].diag;
          const cluster = hits.filter(h => Math.abs(h.diag - d0) <= 80);
          if (cluster.length > bestCluster.length) bestCluster = cluster;
        }
        if (bestCluster.length < 2) continue;

        let minH = bestCluster[0], maxH = bestCluster[0];
        bestCluster.forEach(h => {
          if (h.i < minH.i) minH = h;
          if (h.i > maxH.i) maxH = h;
        });

        let left = minH.i, wtL = minH.pos;
        while (left > 0 && wtL > 0 && donor[left - 1] === wtStr[wtL - 1]) { left--; wtL--; }

        let right = maxH.i + k, wtR = maxH.pos + k;
        while (right < donor.length && wtR < wtStr.length && donor[right] === wtStr[wtR]) { right++; wtR++; }

        if (right - left >= 20) {
          return { score: bestCluster.length, left, right };
        }
      }
      return null;
    };

    const fRes = alignOneStrand(wt);
    const rRes = alignOneStrand(revComp(wt));
    const best = (!fRes && !rRes) ? null : (!rRes || (fRes && fRes.score >= rRes.score)) ? fRes : rRes;
    if (!best) return { seq: donor, trimmed5: 0, trimmed3: 0, matched: false };

    return {
      seq: donor.slice(best.left, best.right),
      trimmed5: best.left,
      trimmed3: donor.length - best.right,
      matched: true
    };
  }

  // ==================== 3. FILENAME PARSING, GROUPING & MULTI-STRATEGY MATCHING ====================
  // Strip sequencing company primer/order suffixes: "A-1.AF.P612251046.ab1" -> "A-1"
  function stripSeqFilename(filename) {
    const noExt = String(filename || '').replace(/\.(ab1|abi)$/i, '');
    const dotParts = noExt.split('.');
    return (dotParts[0] || noExt).trim();
  }

  function isCtrlFilename(filename) {
    const core = stripSeqFilename(filename);
    return /(^|[_\-\s])(wt|ctrl|control|unedited|mock|untreated)([_\-\s]|$)/i.test(core) ||
      /(^|[_\-\s])(wt|ctrl|control|unedited|mock|untreated)([_\-\s.]|$)/i.test(filename) ||
      /(^|[_\-\s])0$/i.test(core) ||
      /^0$/.test(core);
  }

  // Detect leading amplicon/primer prefix groups like "A-", "B-"
  function detectPrefixGroups(names) {
    const map = new Map();
    names.forEach(n => {
      const core = stripSeqFilename(n);
      const m = core.match(/^([A-Za-z][A-Za-z0-9]{0,5})([-_])/);
      if (m) {
        const key = `${m[1]}${m[2]}`;
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(n);
      }
    });
    const groups = [];
    map.forEach((files, prefix) => {
      if (files.length >= 2) groups.push({ prefix, label: prefix.replace(/[-_]$/, ''), files });
    });
    groups.sort((a, b) => a.prefix.localeCompare(b.prefix));
    return groups;
  }

  // Extract order number from core sample tube name (e.g. "A-1" -> 1, "B_12" -> 12, "#3" -> 3, "S5" -> 5)
  function extractOrderNum(filename) {
    const core = stripSeqFilename(filename);
    if (isCtrlFilename(filename)) return null;
    // Ignore well-like tokens (e.g. A1, B2) when extracting pure order numbers unless explicitly prefixed like "A-1"
    const mDelim = core.match(/(?:^|[-_\s#])(\d{1,3})$/);
    if (mDelim) return Number(mDelim[1]);
    const mPure = core.match(/^[Ss]?(\d{1,3})$/);
    if (mPure) return Number(mPure[1]);
    return null;
  }

  // Extract well key token (e.g. A1, B12) from core name
  function extractWellToken(filename) {
    const core = stripSeqFilename(filename);
    const m = core.match(/(?:^|[-_\s])([A-Ha-h](?:1[0-2]|[1-9]))(?:$|[-_\s])/);
    return m ? m[1].toUpperCase() : null;
  }

  // Recursively read files from dragged folders or files (synchronous snapshot first for Safari/Chrome reliability)
  function isValidAb1File(name, path = '') {
    const n = String(name || '').trim();
    if (!/\.(ab1|abi)$/i.test(n)) return false;
    if (n.startsWith('.') || String(path || '').includes('__MACOSX')) return false;
    return true;
  }

  async function extractDroppedAb1Files(dataTransfer) {
    // Must snapshot files, FileSystemHandles & entries synchronously during the drop event tick before any await
    const syncFiles = dataTransfer && dataTransfer.files ? Array.from(dataTransfer.files) : [];
    const items = dataTransfer && dataTransfer.items ? Array.from(dataTransfer.items) : [];
    const handlePromises = items
      .map(it => (it && typeof it.getAsFileSystemHandle === 'function' ? it.getAsFileSystemHandle().catch(() => null) : null))
      .filter(Boolean);
    const entries = items
      .map(it => (it && typeof it.webkitGetAsEntry === 'function' ? it.webkitGetAsEntry() : null))
      .filter(Boolean);

    let rawCount = syncFiles.length;
    let hasZip = syncFiles.some(f => /\.zip$/i.test(f.name || ''));
    let sawDirectory = entries.some(e => e && e.isDirectory);
    const collected = [];

    // 1) Prefer modern FileSystemHandle API (more reliable for folders on Chrome/Edge)
    if (handlePromises.length) {
      const walkHandle = async (handle, path = '') => {
        if (!handle) return;
        if (handle.kind === 'file') {
          try {
            const f = await handle.getFile();
            if (f) {
              rawCount++;
              if (/\.zip$/i.test(f.name || '')) hasZip = true;
              if (isValidAb1File(f.name, path)) collected.push(f);
            }
          } catch (e) {}
        } else if (handle.kind === 'directory') {
          sawDirectory = true;
          try {
            for await (const sub of handle.values()) {
              await walkHandle(sub, `${path}/${handle.name}`);
            }
          } catch (e) {}
        }
      };
      const handles = await Promise.all(handlePromises);
      await Promise.all(handles.map(h => walkHandle(h, '')));
      if (collected.length) return { files: collected, rawCount, hasZip, sawDirectory };
    }

    // 2) Fallback to webkitGetAsEntry recursive reader
    const readEntry = (entry, path = '') => new Promise(resolve => {
      if (!entry) return resolve();
      if (entry.isFile) {
        entry.file(f => {
          if (f) {
            rawCount++;
            if (/\.zip$/i.test(f.name || '')) hasZip = true;
            if (isValidAb1File(f.name, path)) collected.push(f);
          }
          resolve();
        }, () => resolve());
      } else if (entry.isDirectory) {
        sawDirectory = true;
        const reader = entry.createReader();
        const subEntries = [];
        const readBatch = () => {
          reader.readEntries(batch => {
            if (!batch || !batch.length) {
              Promise.all(subEntries.map(sub => readEntry(sub, `${path}/${entry.name}`))).then(resolve, resolve);
              return;
            }
            for (const sub of batch) subEntries.push(sub);
            readBatch();
          }, () => resolve());
        };
        readBatch();
      } else {
        resolve();
      }
    });

    if (entries.length) {
      await Promise.all(entries.map(ent => readEntry(ent, '')));
      if (collected.length) return { files: collected, rawCount, hasZip, sawDirectory };
    }

    // 3) Final fallback to synchronous DataTransfer.files snapshot
    const fallback = syncFiles.filter(f => isValidAb1File(f.name, f.webkitRelativePath || ''));
    if (!sawDirectory && syncFiles.some(f => f && !f.type && f.size === 0 && !/\.[a-z0-9]{1,6}$/i.test(f.name || ''))) {
      sawDirectory = true;
    }
    return { files: fallback, rawCount, hasZip, sawDirectory };
  }

  // ==================== 3.5 ANONYMOUS TUBE NAMING HELPER ====================
  const TUBE_NAMING_STORAGE_KEY = 'neon_nxt_tube_naming_v2';
  const TUBE_NAMING_PRESETS = [
    { id: 'stealth_zero', name: '纯数字隐蔽对照（推荐默认）', desc: '例: A-0, A-1..A-9；连 WT 字样都隐藏，本工具会自动将 -0 识别为 WT 对照', template: '{prefix}{sep}{order}', defaultCtrl: '0', defaultSep: '-' },
    { id: 'prefix_order', name: '片段-顺序号 (WT)', desc: '例: A-WT, A-1..A-9；可自动按 A/B 分组并按序号匹配', template: '{prefix}{sep}{order}', defaultCtrl: 'WT', defaultSep: '-' },
    { id: 'prefix_well', name: '片段-孔位', desc: '例: A-0, A-A1..A-C1；直接对应 96 孔板孔位', template: '{prefix}{sep}{well}', defaultCtrl: '0', defaultSep: '-' },
    { id: 'date_prefix_order', name: '日期-片段-顺序', desc: '例: 0412-A-0, 0412-A-1；多批次送测不易混淆', template: '{date}{sep}{prefix}{sep}{order}', defaultCtrl: '0', defaultSep: '-' },
    { id: 'custom', name: '自定义模板', desc: '支持变量 {prefix} {order} {well} {date} {sep}', template: '{prefix}{sep}{order}', defaultCtrl: '0', defaultSep: '-' }
  ];

  function getDefaultTubeNamingPref() {
    return { preset: 'stealth_zero', prefixes: 'A, B', sep: '-', ctrlToken: '0', customTemplate: '{prefix}{sep}{order}' };
  }

  function loadTubeNamingPref() {
    const base = getDefaultTubeNamingPref();
    try {
      const raw = global.localStorage ? global.localStorage.getItem(TUBE_NAMING_STORAGE_KEY) : null;
      if (!raw) return base;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return Object.assign(base, parsed);
    } catch (e) {}
    return base;
  }

  function saveTubeNamingPref(pref) {
    try {
      if (global.localStorage) global.localStorage.setItem(TUBE_NAMING_STORAGE_KEY, JSON.stringify(pref));
      return true;
    } catch (e) { return false; }
  }

  function formatTubeCode(cfg, { prefix, order, well, dateStr, isCtrl }) {
    const presetObj = TUBE_NAMING_PRESETS.find(p => p.id === cfg.preset) || TUBE_NAMING_PRESETS[0];
    const tpl = (cfg.preset === 'custom' ? (cfg.customTemplate || '{prefix}{sep}{order}') : presetObj.template);
    const sep = cfg.sep !== undefined ? cfg.sep : '-';
    const ctrl = (cfg.ctrlToken || 'WT').trim() || 'WT';
    const orderVal = isCtrl ? ctrl : String(order);
    const wellVal = isCtrl ? ctrl : String(well || order);
    const raw = tpl
      .replace(/\{prefix\}/g, String(prefix || 'A').trim())
      .replace(/\{sep\}/g, sep)
      .replace(/\{order\}/g, orderVal)
      .replace(/\{well\}/g, wellVal)
      .replace(/\{date\}/g, dateStr || '');
    return raw.replace(/[-_]{2,}/g, sep || '-').replace(/^[-_]+|[-_]+$/g, '');
  }

  // ==================== 4. ICE / TIDE RESULT PASTE & CSV PARSER ====================
  function parseIceResultsText(rawText) {
    const text = String(rawText || '');
    if (!text.trim()) return [];
    const rawLines = text.split(/\r?\n/).filter(l => l.trim().length > 0);
    if (!rawLines.length) return [];

    const cleanNum = v => {
      if (v == null) return '';
      const m = String(v).replace(/%/g, '').trim().match(/^-?\d+(?:\.\d+)?/);
      return m ? m[0] : '';
    };

    // 1) Native EditCo / Synthego ICE v3.0 multi-line page copy (Cmd+A -> Cmd+C)
    // Format per sample:
    //   [optional icon line: check_circle / error / warning]
    //   SampleName
    //   GCTAGCTAGCTAGCTAGCTA\tspcas9
    //   14\t1\t\t14\t   (strict tab columns: INDEL % | MODEL FIT R² | KO-SCORE | KI-SCORE)
    const isGuideLine = line => /^[ACGTNacgtn]{10,50}(?:[\t ]+[A-Za-z0-9_.-]+)?$/.test(line.trim());
    const isIconLine = line => /^(check_circle|error|cancel|warning|highlight_off|info|pending)$/i.test(line.trim());
    const blockResults = [];
    for (let i = 1; i < rawLines.length - 1; i++) {
      if (!isGuideLine(rawLines[i])) continue;
      const sampleLine = rawLines[i - 1].trim();
      if (!sampleLine || isIconLine(sampleLine) || isGuideLine(sampleLine)) continue;
      const metricsRaw = rawLines[i + 1];
      if (!metricsRaw.includes('\t') && !/^\s*-?\d/.test(metricsRaw)) continue;
      const cols = metricsRaw.includes('\t')
        ? metricsRaw.split('\t').map(x => x.trim())
        : metricsRaw.trim().split(/\s+/).map(x => x.trim());
      const indel = cleanNum(cols[0]);
      const r2 = cleanNum(cols[1]);
      const koScore = cleanNum(cols[2]);
      const ki = cleanNum(cols[3]);
      if (indel !== '' || r2 !== '' || koScore !== '' || ki !== '') {
        blockResults.push({ sample: sampleLine, indel, koScore, ki, r2, status: '' });
        i += 1;
      }
    }
    if (blockResults.length) return blockResults;

    // 2) Standard CSV / TSV table (with or without header)
    const lines = rawLines.map(l => l.trim());
    const splitCsv = line => {
      const out = []; let cur = '', inQ = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') { if (inQ && line[i + 1] === '"') { cur += '"'; i++; } else inQ = !inQ; }
        else if (ch === ',' && !inQ) { out.push(cur.trim()); cur = ''; }
        else cur += ch;
      }
      out.push(cur.trim());
      return out;
    };

    const splitLine = line => {
      if (line.includes('\t')) return line.split('\t').map(x => x.trim());
      if (line.includes(',')) return splitCsv(line);
      return line.split(/\s{2,}/).map(x => x.trim());
    };

    const parsedRows = lines.map(splitLine);
    const headerRowIdx = parsedRows.findIndex(cols => {
      const joined = cols.join(' ').toLowerCase();
      return (joined.includes('sample') || joined.includes('label')) &&
        (joined.includes('indel') || joined.includes('knockout') || joined.includes('knock-in') || joined.includes('r2') || joined.includes('r²') || joined.includes('model fit') || joined.includes('eff'));
    });

    const results = [];
    if (headerRowIdx >= 0) {
      const hdr = parsedRows[headerRowIdx].map(h => h.toLowerCase());
      const findCol = pats => hdr.findIndex(h => pats.some(p => h.includes(p)));
      const iSample = Math.max(0, findCol(['sample', 'label', 'name']));
      const iIndel = findCol(['indel', 'total eff', 'editing eff', 'ice']);
      const iKoScore = findCol(['knockout', 'ko-score', 'ko score']);
      const iKi = findCol(['knock-in', 'knockin', 'ki-score', 'ki score', 'hdr']);
      const iR2 = findCol(['r2', 'r²', 'model fit', 'r^2']);
      const iStatus = findCol(['status', 'error', 'message']);

      for (let r = headerRowIdx + 1; r < parsedRows.length; r++) {
        const cols = parsedRows[r];
        const sample = (cols[iSample] || '').trim();
        if (!sample) continue;
        const indel = iIndel >= 0 ? cleanNum(cols[iIndel]) : '';
        const koScore = iKoScore >= 0 ? cleanNum(cols[iKoScore]) : '';
        const ki = iKi >= 0 ? cleanNum(cols[iKi]) : '';
        const r2 = iR2 >= 0 ? cleanNum(cols[iR2]) : '';
        const status = iStatus >= 0 ? (cols[iStatus] || '') : '';
        if (indel !== '' || koScore !== '' || ki !== '' || r2 !== '') {
          results.push({ sample, indel, koScore, ki, r2, status });
        }
      }
      return results;
    }

    parsedRows.forEach(cols => {
      if (cols.length < 2) return;
      const sample = cols[0];
      const nums = cols.slice(1).map(c => ({ raw: c, val: cleanNum(c) })).filter(x => x.val !== '');
      if (!nums.length) return;
      let indel = '', r2 = '', koScore = '', ki = '';
      const r2Idx = nums.findIndex(x => !x.raw.includes('%') && Number(x.val) >= 0 && Number(x.val) <= 1 && x.val.includes('.'));
      if (r2Idx >= 0) {
        r2 = nums[r2Idx].val;
        const others = nums.filter((_, i) => i !== r2Idx);
        indel = others[0]?.val || '';
        koScore = others[1]?.val || '';
        ki = others[2]?.val || '';
      } else {
        indel = nums[0]?.val || '';
        koScore = nums[1]?.val || '';
        ki = nums[2]?.val || '';
      }
      results.push({ sample, indel, koScore, ki, r2, status: '' });
    });

    return results;
  }

  function matchReaction(sampleName, reactions) {
    const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]/g, '');
    const target = norm(sampleName);
    if (!target) return null;
    let hit = reactions.find(r =>
      norm(r.label) === target ||
      norm(`${r.wellKey}_${r.label}`) === target ||
      norm(toIceAscii(`${r.wellKey}_${r.label}`)) === target ||
      norm(r.wellKey) === target
    );
    if (hit) return hit;
    hit = reactions.find(r => target.includes(norm(r.label)) || norm(r.label).includes(target));
    if (hit) return hit;
    const wellMatch = String(sampleName).match(/(?:^|[_\-\s])([A-H](?:1[0-2]|[1-9]))(?:$|[_\-\s])/i);
    if (wellMatch) {
      const wk = wellMatch[1].toUpperCase();
      hit = reactions.find(r => r.wellKey.toUpperCase().endsWith(wk));
      if (hit) return hit;
    }
    return null;
  }

  // ==================== 5. CHROMATOGRAM & BAR CHART RENDERERS ====================
  function drawDualChromatogram(canvas, ctrlEntry, editEntry, guideSeq, isDark) {
    if (!canvas) return { info: '未选择文件' };
    const dpr = Math.max(2, window.devicePixelRatio || 2);
    const cssW = Math.max(640, canvas.parentElement?.clientWidth || 840);
    const cssH = 318;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;

    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.fillStyle = isDark ? '#162032' : '#ffffff';
    ctx.fillRect(0, 0, cssW, cssH);

    const ctrl = ctrlEntry?.parsed;
    const edit = editEntry?.parsed;
    if (!ctrl && !edit) {
      ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
      ctx.font = '13px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('请先在上方拖入并匹配至少一个 .ab1 测序文件', cssW / 2, cssH / 2);
      return { info: '等待 .ab1 文件' };
    }

    const ref = ctrl || edit;
    const gHit = findGuideInSeq(ref.seq, guideSeq);
    const baseCutIdx = gHit ? gHit.cutBaseIdx : Math.floor(ref.seq.length / 2);
    const centerBase = Math.max(15, Math.min(ref.seq.length - 15, baseCutIdx + viewerCenterOffset));
    const halfW = Math.floor(viewerWindowBp / 2);
    const bStart = Math.max(0, centerBase - halfW);
    const bEnd = Math.min(ref.seq.length - 1, centerBase + halfW);

    const editShift = (ctrl && edit) ? findOffsetInEdited(ctrl.seq, edit.seq, baseCutIdx) : 0;

    const colors = {
      A: '#16a34a',
      T: '#dc2626',
      C: '#2563eb',
      G: isDark ? '#e2e8f0' : '#1e293b'
    };

    const padL = 44, padR = 16, plotW = cssW - padL - padR;

    const drawTrack = (parsed, title, yTop, trackH, shiftBp) => {
      ctx.fillStyle = isDark ? 'rgba(30,41,59,0.55)' : '#f8faff';
      ctx.fillRect(padL, yTop, plotW, trackH);
      ctx.strokeStyle = isDark ? '#334155' : '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.strokeRect(padL, yTop, plotW, trackH);

      ctx.fillStyle = isDark ? '#cbd5e1' : '#334155';
      ctx.font = '600 11px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(title, padL + 6, yTop + 14);

      if (!parsed || !parsed.ploc.length) {
        ctx.fillStyle = isDark ? '#64748b' : '#94a3b8';
        ctx.font = '12px -apple-system, BlinkMacSystemFont, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('未匹配此轨道 .ab1 文件', padL + plotW / 2, yTop + trackH / 2 + 4);
        return;
      }

      const sIdx = Math.max(0, Math.min(parsed.ploc.length - 2, bStart + shiftBp));
      const eIdx = Math.max(sIdx + 1, Math.min(parsed.ploc.length - 1, bEnd + shiftBp));
      const tStart = Math.max(0, parsed.ploc[sIdx] - 6);
      const tEnd = Math.min(parsed.traceLen - 1, parsed.ploc[eIdx] + 6);
      const tSpan = Math.max(1, tEnd - tStart);

      let maxH = 50;
      for (const b of ['A', 'C', 'G', 'T']) {
        const arr = parsed.traces[b];
        for (let t = tStart; t <= tEnd && t < arr.length; t++) {
          if (arr[t] > maxH) maxH = arr[t];
        }
      }

      const traceTop = yTop + 34;
      const traceBot = yTop + trackH - 8;
      const traceH = traceBot - traceTop;
      const xOf = t => padL + ((t - tStart) / tSpan) * plotW;

      // Highlight sgRNA & PAM region on track
      if (gHit) {
        const gS = gHit.start + shiftBp, gE = gHit.start + gHit.len - 1 + shiftBp;
        if (gE >= sIdx && gS <= eIdx) {
          const x1 = xOf(parsed.ploc[Math.max(sIdx, gS)] - 4);
          const x2 = xOf(parsed.ploc[Math.min(eIdx, gE)] + 4);
          ctx.fillStyle = isDark ? 'rgba(96,165,250,0.14)' : 'rgba(47,84,235,0.08)';
          ctx.fillRect(x1, yTop + 18, Math.max(4, x2 - x1), trackH - 18);
        }
        const pS = gHit.pamStart + shiftBp, pE = gHit.pamStart + 2 + shiftBp;
        if (pE >= sIdx && pS <= eIdx) {
          const x1 = xOf(parsed.ploc[Math.max(sIdx, pS)] - 4);
          const x2 = xOf(parsed.ploc[Math.min(eIdx, pE)] + 4);
          ctx.fillStyle = isDark ? 'rgba(248,113,113,0.18)' : 'rgba(220,38,38,0.10)';
          ctx.fillRect(x1, yTop + 18, Math.max(4, x2 - x1), trackH - 18);
        }
      }

      // Draw 4 fluorescence channels with clipping so amplified peaks stay cleanly inside the trace box
      ctx.save();
      ctx.beginPath();
      ctx.rect(padL + 1, traceTop, plotW - 2, traceH + 2);
      ctx.clip();
      for (const b of ['A', 'C', 'G', 'T']) {
        const arr = parsed.traces[b];
        if (!arr || !arr.length) continue;
        ctx.beginPath();
        ctx.strokeStyle = colors[b];
        ctx.lineWidth = 1.35;
        let started = false;
        for (let t = tStart; t <= tEnd && t < arr.length; t++) {
          const x = xOf(t);
          const y = traceBot - ((Math.max(0, arr[t]) / maxH) * viewerYScale) * traceH;
          if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.restore();

      // Basecall letters
      ctx.font = '700 10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      for (let i = sIdx; i <= eIdx; i++) {
        const ch = parsed.seq[i] || 'N';
        const x = xOf(parsed.ploc[i]);
        ctx.fillStyle = colors[ch] || (isDark ? '#94a3b8' : '#64748b');
        ctx.fillText(ch, x, yTop + 28);
      }

      // Cas9 cut site dashed line
      if (gHit) {
        const cIdx = gHit.cutBaseIdx + shiftBp;
        if (cIdx >= sIdx && cIdx <= eIdx && parsed.ploc[cIdx] != null) {
          const prevX = cIdx > 0 ? xOf(parsed.ploc[cIdx - 1]) : xOf(parsed.ploc[cIdx]);
          const cutX = (prevX + xOf(parsed.ploc[cIdx])) / 2;
          ctx.save();
          ctx.setLineDash([4, 3]);
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(cutX, yTop + 18);
          ctx.lineTo(cutX, yTop + trackH);
          ctx.stroke();
          ctx.restore();
        }
      }
    };

    const qCtrl = ctrl?.meanQ != null ? ` · 平均 Q${ctrl.meanQ}` : '';
    const qEdit = edit?.meanQ != null ? ` · 平均 Q${edit.meanQ}` : '';
    drawTrack(ctrl, `WT 对照：${ctrlEntry?.name || '未指定'}${qCtrl}`, 10, 138, 0);
    drawTrack(edit, `编辑样本：${editEntry?.name || '未指定'}${qEdit}`, 160, 138, editShift);

    ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
    ctx.font = '11px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'left';
    const guideMsg = gHit
      ? `已定位 sgRNA (${gHit.strand === '+' ? '正向' : '反向互补'}${gHit.mismatches ? `, ${gHit.mismatches} 错配` : ''}) · 蓝底=sgRNA · 红底=PAM · 红虚线=切点 · 峰高 ${viewerYScale.toFixed(1)}× (上下拖动可缩放)`
      : (cleanDna(guideSeq).length >= 10 ? `未在对照序列中匹配到当前 sgRNA · 峰高 ${viewerYScale.toFixed(1)}× (上下拖动可缩放)` : `填入 20 nt sgRNA 序列可标出切点 · 峰高 ${viewerYScale.toFixed(1)}× (上下拖动可缩放)`);
    ctx.fillText(guideMsg, padL, 311);

    return { gHit, bStart, bEnd, seqLen: ref.seq.length };
  }

  function drawEfficiencyBarChart(canvas, plan, outcomes, isDark) {
    if (!canvas) return;
    const rows = plan.reactions.map(r => {
      const o = outcomes[r.rxnId] || {};
      return {
        label: r.label,
        wellKey: r.wellKey,
        editType: r.editType,
        indel: o.ko !== '' && o.ko != null && Number.isFinite(Number(o.ko)) ? Number(o.ko) : null,
        koScore: o.koScore !== '' && o.koScore != null && Number.isFinite(Number(o.koScore)) ? Number(o.koScore) : null,
        ki: o.ki !== '' && o.ki != null && Number.isFinite(Number(o.ki)) ? Number(o.ki) : null,
        r2: o.r2 !== '' && o.r2 != null && Number.isFinite(Number(o.r2)) ? Number(o.r2) : null
      };
    });
    const hasAny = rows.some(r => r.indel !== null || r.koScore !== null || r.ki !== null);
    const hasKoScore = rows.some(r => r.koScore !== null);
    const hasKi = rows.some(r => r.ki !== null);

    const dpr = Math.max(2, window.devicePixelRatio || 2);
    const cssW = Math.max(560, Math.min(1100, Math.max(canvas.parentElement?.clientWidth || 760, rows.length * 92 + 120)));
    const cssH = 290;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;

    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.fillStyle = isDark ? '#162032' : '#ffffff';
    ctx.fillRect(0, 0, cssW, cssH);

    if (!hasAny) {
      ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
      ctx.font = '13px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('粘贴 ICE 分析结果或手动填入 Indel / KI 效率后，此处自动生成编辑效率柱状图', cssW / 2, cssH / 2);
      return;
    }

    const padL = 50, padR = 24, padT = 40, padB = 62;
    const plotW = cssW - padL - padR, plotH = cssH - padT - padB;

    ctx.strokeStyle = isDark ? '#334155' : '#e2e8f0';
    ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
    ctx.font = '11px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'right';
    for (let v = 0; v <= 100; v += 20) {
      const y = padT + plotH - (v / 100) * plotH;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();
      ctx.fillText(`${v}%`, padL - 8, y + 4);
    }

    // Colorblind-safe Okabe-Ito palette (Wong 2011, Nature Methods) for clear Indel / KO-Score / KI distinction
    const series = [{ key: 'indel', name: 'Indel %', color: isDark ? '#2b8fd6' : '#0072B2' }];
    if (hasKoScore) series.push({ key: 'koScore', name: 'KO-Score %', color: isDark ? '#f0a818' : '#E69F00' });
    if (hasKi) series.push({ key: 'ki', name: 'KI / HDR %', color: isDark ? '#10b981' : '#009E73' });

    let lx = padL;
    ctx.textAlign = 'left';
    ctx.font = '600 11.5px -apple-system, BlinkMacSystemFont, sans-serif';
    series.forEach(s => {
      ctx.fillStyle = s.color;
      ctx.fillRect(lx, 13, 12, 12);
      ctx.fillStyle = isDark ? '#e2e8f0' : '#1e293b';
      ctx.fillText(s.name, lx + 17, 23);
      lx += ctx.measureText(s.name).width + 34;
    });

    const grpW = plotW / Math.max(1, rows.length);
    const barW = Math.min(28, Math.max(10, (grpW * 0.68) / series.length));
    const totalBarsW = barW * series.length + (series.length - 1) * 4;

    rows.forEach((r, idx) => {
      const cx = padL + grpW * idx + grpW / 2;
      const startX = cx - totalBarsW / 2;
      series.forEach((s, si) => {
        const val = r[s.key];
        if (val === null) return;
        const clamped = Math.max(0, Math.min(100, val));
        const h = (clamped / 100) * plotH;
        const x = startX + si * (barW + 4);
        const y = padT + plotH - h;
        ctx.fillStyle = s.color;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x, y, barW, h, [4, 4, 0, 0]);
        else ctx.rect(x, y, barW, h);
        ctx.fill();

        ctx.fillStyle = isDark ? '#e2e8f0' : '#1e293b';
        ctx.font = '700 10px -apple-system, BlinkMacSystemFont, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`${Math.round(val)}`, x + barW / 2, Math.max(padT + 10, y - 4));
      });

      ctx.fillStyle = isDark ? '#cbd5e1' : '#334155';
      ctx.font = '600 11px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      const shortLbl = r.label.length > 12 ? r.label.slice(0, 11) + '…' : r.label;
      ctx.fillText(shortLbl, cx, padT + plotH + 18);
      ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
      ctx.font = '10px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(`${r.wellKey}${r.r2 !== null ? ` · R²=${r.r2}` : ''}`, cx, padT + plotH + 34);
    });
  }

  // ==================== 6. STATE & SMART AUTO-MATCHING ====================
  function ensureAnalysisState(state) {
    if (!state.analysis) state.analysis = {};
    const a = state.analysis;
    if (typeof a.defaultCtrlFile !== 'string') a.defaultCtrlFile = '';
    if (!a.fileMap || typeof a.fileMap !== 'object') a.fileMap = {};
    if (!a.groupData || typeof a.groupData !== 'object') a.groupData = {};
    if (!a.groupOutcomes || typeof a.groupOutcomes !== 'object') a.groupOutcomes = {};
    if (!a.groupDetails || typeof a.groupDetails !== 'object') a.groupDetails = {};
    if (typeof a.activeGroup !== 'string') a.activeGroup = '';
    if (!['smart', 'order', 'well', 'name'].includes(a.matchMode)) a.matchMode = 'smart';
    if (typeof a.autoTrimDonor !== 'boolean') a.autoTrimDonor = true;
    if (!Number.isFinite(Number(a.donorTrim5))) a.donorTrim5 = 0;
    if (!Number.isFinite(Number(a.donorTrim3))) a.donorTrim3 = 0;
    if (!state.outcomes) state.outcomes = {};
  }

  function getGroupStore(state, grpKey) {
    ensureAnalysisState(state);
    const k = grpKey || '_all';
    if (!state.analysis.groupData[k] || typeof state.analysis.groupData[k] !== 'object') {
      state.analysis.groupData[k] = { defaultCtrlFile: '', fileMap: {} };
    }
    const g = state.analysis.groupData[k];
    if (typeof g.defaultCtrlFile !== 'string') g.defaultCtrlFile = '';
    if (!g.fileMap || typeof g.fileMap !== 'object') g.fileMap = {};
    return g;
  }

  function getGroupOutcomes(state, grpKey) {
    ensureAnalysisState(state);
    const k = grpKey || '_all';
    if (!state.analysis.groupOutcomes[k] || typeof state.analysis.groupOutcomes[k] !== 'object') {
      state.analysis.groupOutcomes[k] = {};
    }
    return state.analysis.groupOutcomes[k];
  }

  function getGroupDetails(state, grpKey) {
    ensureAnalysisState(state);
    const k = grpKey || '_all';
    if (!state.analysis.groupDetails[k] || typeof state.analysis.groupDetails[k] !== 'object') {
      state.analysis.groupDetails[k] = {};
    }
    return state.analysis.groupDetails[k];
  }

  // Detect short anonymous tube codes like "A-1", "B_12", "0412-A-3", "S5", "3", "A-B2"
  function isAnonymousCodeFilename(filename) {
    const core = stripSeqFilename(filename);
    return /^[A-Za-z][A-Za-z0-9]{0,5}[-_]\d{1,3}$/.test(core) ||
      /^\d{4,8}[-_][A-Za-z][A-Za-z0-9]{0,5}[-_]\d{1,3}$/.test(core) ||
      /^[Ss#]?\d{1,3}$/.test(core) ||
      /^(?:[A-Za-z0-9]{1,5}[-_])?[A-Ha-h](?:1[0-2]|[1-9])$/.test(core);
  }

  function isOrderCodedPool(nonCtrlPool) {
    if (!nonCtrlPool || nonCtrlPool.length < 2) return false;
    const nums = [];
    nonCtrlPool.forEach(n => {
      if (isAnonymousCodeFilename(n)) {
        const num = extractOrderNum(n);
        if (num !== null) nums.push(num);
      }
    });
    if (nums.length < Math.ceil(nonCtrlPool.length * 0.5)) return false;
    return new Set(nums).size >= Math.ceil(nums.length * 0.8);
  }

  function matchSinglePool(r, pool, mode, usedSet) {
    const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]/g, '');
    const nonCtrl = pool.filter(n => !isCtrlFilename(n));
    const basePool = nonCtrl.length ? nonCtrl : pool;
    const candidates = usedSet ? basePool.filter(n => !usedSet.has(n)) : basePool;
    const lblN = norm(r.label);
    const wkU = r.wellKey.toUpperCase().replace(/^P\d+-/, '');

    const byExactName = () => candidates.find(n => {
      const cn = norm(stripSeqFilename(n));
      return lblN && cn && cn === lblN;
    });
    const byName = () => byExactName() || candidates.find(n => {
      const cn = norm(stripSeqFilename(n));
      if (!lblN || !cn) return false;
      // Prevent short/anonymous tube codes (e.g. "A-1" -> "a1") from falsely matching substrings like "Cell-1 LineA #1" ("cell1linea1")
      if (cn.length < 4 || lblN.length < 4) return false;
      if (isAnonymousCodeFilename(n)) return false;
      return cn.includes(lblN) || lblN.includes(cn);
    });
    const byWell = () => candidates.find(n => extractWellToken(n) === wkU);
    const byOrder = () => candidates.find(n => extractOrderNum(n) === Number(r.runOrder));

    if (mode === 'order') return byOrder() || '';
    if (mode === 'well') return byWell() || '';
    if (mode === 'name') return byName() || '';
    // Smart: exact name first; if pool is anonymous sequential tube codes (A-1..A-9), prioritize order before well/name
    if (isOrderCodedPool(basePool)) {
      return byExactName() || byOrder() || byWell() || byName() || '';
    }
    return byName() || byWell() || byOrder() || '';
  }

  function matchOneGroup(store, state, plan, E, grpKey, pool, isMultiGroup, forceRematch = false) {
    const gStore = getGroupStore(state, grpKey);
    const mode = state.analysis.matchMode || 'smart';
    const ctrls = pool.filter(isCtrlFilename);
    if (ctrls.length && (forceRematch || !gStore.defaultCtrlFile || !pool.includes(gStore.defaultCtrlFile))) {
      gStore.defaultCtrlFile = ctrls[0];
    }
    const wtName = gStore.defaultCtrlFile || '';
    const wtSeq = (wtName && ab1Files.has(wtName)) ? (ab1Files.get(wtName)?.parsed?.seq || '') : '';

    // Check which reactions belong to this amplicon by aligning sgRNA or Donor against this group's WT sequence
    const locusHits = new Map();
    let hitCount = 0;
    if (wtSeq.length >= 40) {
      plan.reactions.forEach(r => {
        const sg = E.findById(store.reagents.sgrnas, r.sgrnaId);
        const dn = r.editType === 'KI' ? E.findById(store.reagents.donors, r.donorId) : null;
        const sgHit = !!(sg && cleanDna(sg.seq).length >= 10 && findGuideInSeq(wtSeq, sg.seq));
        const dnHit = !!(dn && cleanDna(dn.seq).length >= 24 && trimDonorAgainstWt(dn.seq, wtSeq).matched);
        const ok = sgHit || dnHit;
        locusHits.set(r.rxnId, ok);
        if (ok) hitCount++;
      });
    }

    // Auto-heal legacy duplicate exp mappings saved before 1-to-1 matching fix
    let hasDupSavedExp = false;
    if (!forceRematch) {
      const seenSaved = new Set();
      plan.reactions.forEach(r => {
        const ex = gStore.fileMap[r.rxnId]?.exp;
        if (ex && ab1Files.has(ex) && pool.includes(ex)) {
          if (seenSaved.has(ex)) hasDupSavedExp = true;
          seenSaved.add(ex);
        }
      });
    }
    const rematchExp = forceRematch || hasDupSavedExp;
    const usedExp = new Set();
    if (!rematchExp) {
      plan.reactions.forEach(r => {
        const ex = gStore.fileMap[r.rxnId]?.exp;
        if (ex && ab1Files.has(ex) && pool.includes(ex)) usedExp.add(ex);
      });
    }

    const activeGrpTag = (grpKey && grpKey !== '_all') ? String(grpKey).replace(/[-_]$/, '').trim().toUpperCase() : '';
    const hasTagMatch = !!(activeGrpTag && plan.reactions.some(r => {
      const sg = E.findById(store.reagents.sgrnas, r.sgrnaId);
      return String(sg?.ampliconTag || '').trim().toUpperCase() === activeGrpTag;
    }));

    let matched = 0;
    plan.reactions.forEach(r => {
      if (!gStore.fileMap[r.rxnId]) gStore.fileMap[r.rxnId] = { ctrl: '', exp: '', included: true };
      const fm = gStore.fileMap[r.rxnId];
      if (forceRematch || !fm.ctrl || !ab1Files.has(fm.ctrl) || !pool.includes(fm.ctrl)) {
        fm.ctrl = wtName;
      }
      if (rematchExp || !fm.exp || !ab1Files.has(fm.exp) || !pool.includes(fm.exp)) {
        const hit = matchSinglePool(r, pool, mode, usedExp);
        if (hit) { fm.exp = hit; usedExp.add(hit); matched++; }
        else if (rematchExp) { fm.exp = ''; }
      }
      if (forceRematch || !fm.manualInclude) {
        if (isMultiGroup && hitCount > 0) {
          fm.included = !!locusHits.get(r.rxnId);
        } else if (isMultiGroup && hasTagMatch) {
          const sg = E.findById(store.reagents.sgrnas, r.sgrnaId);
          fm.included = String(sg?.ampliconTag || '').trim().toUpperCase() === activeGrpTag;
        } else {
          fm.included = true;
        }
        if (forceRematch) fm.manualInclude = false;
      }
    });
    return matched;
  }

  function autoMatchAb1Files(store, state, plan, E, forceRematch = false, targetGrpOnly = '') {
    ensureAnalysisState(state);
    const allNames = Array.from(ab1Files.keys());
    if (!allNames.length) return 0;

    const groups = detectPrefixGroups(allNames);
    if (groups.length) {
      if (!state.analysis.activeGroup || !groups.some(g => g.prefix === state.analysis.activeGroup)) {
        state.analysis.activeGroup = groups[0].prefix;
      }
      let activeMatched = 0;
      groups.forEach(g => {
        if (targetGrpOnly && g.prefix !== targetGrpOnly) return;
        const n = matchOneGroup(store, state, plan, E, g.prefix, g.files, groups.length >= 2, forceRematch);
        if (g.prefix === state.analysis.activeGroup) activeMatched = n;
      });
      const cur = getGroupStore(state, state.analysis.activeGroup);
      state.analysis.defaultCtrlFile = cur.defaultCtrlFile;
      state.analysis.fileMap = cur.fileMap;
      return activeMatched;
    } else {
      state.analysis.activeGroup = '';
      const n = matchOneGroup(store, state, plan, E, '_all', allNames, false, forceRematch);
      const cur = getGroupStore(state, '_all');
      state.analysis.defaultCtrlFile = cur.defaultCtrlFile;
      state.analysis.fileMap = cur.fileMap;
      return n;
    }
  }

  // Compute effective Donor sequence for ICE export (without mutating store)
  function getExportDonorSeq(dnSeqRaw, ctrlFileName, analysisCfg) {
    let seq = cleanDna(dnSeqRaw);
    if (!seq) return { seq: '', trimmed5: 0, trimmed3: 0, method: '', matched: false, wtAvailable: false };

    const t5 = Math.max(0, parseInt(analysisCfg.donorTrim5, 10) || 0);
    const t3 = Math.max(0, parseInt(analysisCfg.donorTrim3, 10) || 0);
    let totalT5 = 0, totalT3 = 0, method = '';
    let matched = false, wtAvailable = false;

    if (t5 > 0 || t3 > 0) {
      if (t5 + t3 < seq.length - 14) {
        seq = seq.slice(t5, seq.length - t3);
        totalT5 += t5;
        totalT3 += t3;
        method = 'manual';
      }
    }

    if (analysisCfg.autoTrimDonor && ctrlFileName && ab1Files.has(ctrlFileName)) {
      const wtSeq = ab1Files.get(ctrlFileName)?.parsed?.seq || '';
      if (wtSeq.length >= 40) {
        wtAvailable = true;
        const res = trimDonorAgainstWt(seq, wtSeq);
        matched = !!res.matched;
        if (res.matched && (res.trimmed5 > 0 || res.trimmed3 > 0)) {
          seq = res.seq;
          totalT5 += res.trimmed5;
          totalT3 += res.trimmed3;
          method = method ? 'manual+wt' : 'wt';
        }
      }
    }

    return { seq, trimmed5: totalT5, trimmed3: totalT3, method, matched, wtAvailable };
  }

  // ==================== 7. MAIN STEP 5 RENDERER ====================
  function renderStep5(root, ctx) {
    const { store, state, plan, E, esc, haptic, pushUndo, persist, showToast, copyTableAsTsv, initExcelColResize, openModal, closeModal, openReagentModal } = ctx;
    ensureAnalysisState(state);
    const allAb1Names = Array.from(ab1Files.keys());
    const groups = detectPrefixGroups(allAb1Names);
    if (groups.length) {
      if (!state.analysis.activeGroup || !groups.some(g => g.prefix === state.analysis.activeGroup)) {
        state.analysis.activeGroup = groups[0].prefix;
      }
    } else {
      state.analysis.activeGroup = '';
    }
    const activeGrp = state.analysis.activeGroup;
    const grpKey = activeGrp || '_all';
    const activeGrpObj = groups.find(g => g.prefix === activeGrp) || null;
    const activeGrpLabel = activeGrpObj ? activeGrpObj.label : '';
    const activeGrpTagU = String(activeGrpLabel || '').trim().toUpperCase();
    const ampGroups = typeof E.getProjectAmpliconSummary === 'function' ? E.getProjectAmpliconSummary(store, plan) : [];
    const scopedNames = activeGrpObj ? activeGrpObj.files : allAb1Names;
    const gStore = getGroupStore(state, grpKey);
    const gOutcomes = getGroupOutcomes(state, grpKey);
    const gDetails = getGroupDetails(state, grpKey);
    state.analysis.defaultCtrlFile = gStore.defaultCtrlFile;
    state.analysis.fileMap = gStore.fileMap;
    const isDark = store.theme === 'dark';

    const includedReactions = plan.reactions.filter(r => (gStore.fileMap[r.rxnId]?.included !== false));
    if (!selectedViewerRxnId || !plan.reactions.some(r => r.rxnId === selectedViewerRxnId)) {
      selectedViewerRxnId = (includedReactions[0] || plan.reactions[0])?.rxnId || null;
    }

    const fileOptions = (cur, list = scopedNames) => {
      const extra = (cur && !list.includes(cur) && ab1Files.has(cur)) ? `<option value="${esc(cur)}" selected>${esc(cur)}</option>` : '';
      return `<option value="">-- 未选 --</option>${extra}${list.map(n => `<option value="${esc(n)}" ${cur === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}`;
    };

    let unalignedCheckedKi = 0;
    let tagMismatchChecked = 0;
    const mapRowsHtml = plan.reactions.map(r => {
      const sg = E.findById(store.reagents.sgrnas, r.sgrnaId);
      const dn = r.editType === 'KI' ? E.findById(store.reagents.donors, r.donorId) : null;
      const fm = gStore.fileMap[r.rxnId] || { ctrl: gStore.defaultCtrlFile || '', exp: '', included: true };
      const isIncl = fm.included !== false;
      const ctrlVal = fm.ctrl || gStore.defaultCtrlFile || '';
      const hasTrace = (ctrlVal && ab1Files.has(ctrlVal)) || (fm.exp && ab1Files.has(fm.exp));
      const dnTrimInfo = (r.editType === 'KI' && dn && dn.seq) ? getExportDonorSeq(dn.seq, ctrlVal, state.analysis) : null;
      const sgTag = String(sg?.ampliconTag || '').trim().toUpperCase();
      const isTagMismatch = !!(activeGrpTagU && sgTag && sgTag !== activeGrpTagU);
      if (isIncl && isTagMismatch) tagMismatchChecked++;
      const sgTagHtml = sgTag
        ? `<span class="s5-amp-tag${isTagMismatch ? ' is-mismatch' : ''}" title="${isTagMismatch ? `该 sgRNA 在试剂库中标记为 ${esc(sgTag)} 段，与当前 ${esc(activeGrpTagU)} 段不一致` : `所属扩增段：${esc(sgTag)} 段`}">${esc(sgTag)}</span>`
        : '';

      let trimBadgeHtml = '';
      if (r.editType === 'KI' && dn && dn.seq && state.analysis.autoTrimDonor) {
        if (dnTrimInfo && (dnTrimInfo.trimmed5 > 0 || dnTrimInfo.trimmed3 > 0)) {
          trimBadgeHtml = `<div class="s5-trim-tag s5-trim-ok">✂ 导出裁 ${dnTrimInfo.trimmed5 > 0 ? `5'-${dnTrimInfo.trimmed5}nt ` : ''}${dnTrimInfo.trimmed3 > 0 ? `3'-${dnTrimInfo.trimmed3}nt` : ''}</div>`;
        } else if (dnTrimInfo && dnTrimInfo.wtAvailable && dnTrimInfo.matched) {
          trimBadgeHtml = `<div class="s5-trim-tag s5-trim-ok">✓ 已对齐 WT</div>`;
        } else if (dnTrimInfo && dnTrimInfo.wtAvailable && !dnTrimInfo.matched) {
          if (isIncl) unalignedCheckedKi++;
          trimBadgeHtml = `<div class="s5-trim-tag s5-trim-warn" title="该 Donor 序列与当前 WT 对照未对齐（可能属于另一扩增段），导出时将原样保留不裁切">⚠ 未对齐当前 WT，不裁切</div>`;
        }
      }

      return `<tr class="${isIncl ? '' : 's5-row-dim'}">
        <td class="ex-calc-cell" style="text-align:center;"><input type="checkbox" data-incl-rxn="${r.rxnId}" ${isIncl ? 'checked' : ''} title="勾选表示该样本属于当前扩增段并参与本次 ICE 导出" /></td>
        <td class="ex-calc-cell"><div class="ex-readonly"><strong>${esc(r.wellKey)}</strong> <span class="muted-num">#${r.runOrder}</span></div></td>
        <td style="padding:0 8px !important;white-space:nowrap;"><strong>${esc(r.label)}</strong></td>
        <td class="ex-calc-cell"><div class="ex-readonly"><span class="pill ${r.editType === 'KI' ? 'pill-purple' : 'pill-blue'}">${r.editType}</span></div></td>
        <td class="ex-calc-cell"><div class="ex-readonly" title="${esc(r.sgrnaName)}"><strong>${esc(r.sgrnaName)}</strong>${sgTagHtml}</div></td>
        <td><input class="ex-in ex-mono" data-sync-sg="${esc(r.sgrnaId)}" value="${esc(sg?.seq || '')}" placeholder="填 20nt (不含PAM)" title="${esc(r.sgrnaName)}：修改后全局同步至试剂库" /></td>
        <td class="ex-calc-cell"><div class="ex-readonly" title="${esc(r.editType === 'KI' ? r.donorName : '-')}">${r.editType === 'KI' ? `<strong>${esc(r.donorName)}</strong>` : '<span class="ex-dash">-</span>'}</div></td>
        <td>${r.editType === 'KI' && dn
          ? `<div><input class="ex-in ex-mono" data-sync-dn="${esc(r.donorId)}" value="${esc(dn.seq || '')}" placeholder="填完整 Donor 序列" />${trimBadgeHtml}</div>`
          : '<span class="ex-dash">- (KO)</span>'}</td>
        <td><select class="ex-sel" data-ab-rxn="${r.rxnId}" data-ab-role="ctrl">${fileOptions(ctrlVal)}</select></td>
        <td><select class="ex-sel" data-ab-rxn="${r.rxnId}" data-ab-role="exp">${fileOptions(fm.exp)}</select></td>
        <td><div class="ex-act"><button type="button" class="btn btn-xs${selectedViewerRxnId === r.rxnId ? ' btn-primary' : ''}" data-view-rxn="${r.rxnId}" ${hasTrace ? '' : 'title="拖入 .ab1 后可查看峰图"'}>峰图</button></div></td>
      </tr>`;
    }).join('');

    if (groups.length < 2) outcomeViewMode = 'group';
    const isSummaryView = groups.length >= 2 && outcomeViewMode === 'summary';
    const outcomeCols = loadOutcomeCols();

    const hasOutcomeMetrics = (o) => !!(o && (
      (o.ko !== '' && o.ko != null) ||
      (o.koScore !== '' && o.koScore != null) ||
      (o.ki !== '' && o.ki != null) ||
      (o.r2 !== '' && o.r2 != null) ||
      (o.note && String(o.note).trim() !== '')
    ));

    // Merged cross-segment outcome resolver for summary view
    const getMergedOutcome = (rxnId) => {
      const mo = state.outcomes[rxnId] || {};
      let srcKey = '', srcLabel = '', picked = null;
      // 1) Prefer owning group (included !== false) with actual data
      for (const g of groups) {
        const gs = getGroupStore(state, g.prefix);
        const go = getGroupOutcomes(state, g.prefix)[rxnId];
        if (gs.fileMap[rxnId]?.included !== false && hasOutcomeMetrics(go)) {
          srcKey = g.prefix; srcLabel = g.label; picked = go; break;
        }
      }
      // 2) Fallback to any group with actual data
      if (!picked) {
        for (const g of groups) {
          const go = getGroupOutcomes(state, g.prefix)[rxnId];
          if (hasOutcomeMetrics(go)) {
            srcKey = g.prefix; srcLabel = g.label; picked = go; break;
          }
        }
      }
      // 3) Fallback to owning group even if not yet filled (so 来源段 badge shows A/B)
      if (!srcKey) {
        for (const g of groups) {
          const gs = getGroupStore(state, g.prefix);
          if (gs.fileMap[rxnId]?.included !== false) {
            srcKey = g.prefix; srcLabel = g.label;
            picked = getGroupOutcomes(state, g.prefix)[rxnId] || null;
            break;
          }
        }
      }
      const merged = picked
        ? Object.assign({ status: mo.status || '正常', viab: mo.viab || '' }, picked)
        : Object.assign({ status: '正常', viab: '' }, mo);
      return { outcome: merged, sourceKey: srcKey, sourceLabel: srcLabel };
    };

    // Outcomes for active group (or merged summary)
    const getRowOutcome = (rxnId) => {
      if (isSummaryView) return getMergedOutcome(rxnId).outcome;
      const go = gOutcomes[rxnId];
      const mo = state.outcomes[rxnId] || {};
      if (groups.length >= 2) {
        return Object.assign({ status: mo.status || '正常', viab: mo.viab || '' }, go || {});
      }
      return Object.assign({}, mo, go || {});
    };

    const unwrapDetail = d => (d && d.detail && typeof d.detail === 'object' && !Array.isArray(d.contribs) ? d.detail : d);
    const getRowDetail = (rxnId) => {
      if (isSummaryView) {
        const m = getMergedOutcome(rxnId);
        if (m.sourceKey) {
          const d = unwrapDetail(getGroupDetails(state, m.sourceKey)[rxnId]);
          if (d) return { detail: d, segLabel: m.sourceLabel };
        }
        for (const g of groups) {
          const d = unwrapDetail(getGroupDetails(state, g.prefix)[rxnId]);
          if (d) return { detail: d, segLabel: g.label };
        }
      }
      if (gDetails[rxnId]) return { detail: unwrapDetail(gDetails[rxnId]), segLabel: activeGrpLabel };
      if (groups.length < 2) {
        const allKeys = Object.keys(state.analysis.groupDetails || {});
        for (const k of allKeys) {
          const d = unwrapDetail(state.analysis.groupDetails[k]?.[rxnId]);
          if (d) return { detail: d, segLabel: k === '_all' ? '' : k.replace(/[-_]$/, '') };
        }
      }
      return { detail: null, segLabel: activeGrpLabel };
    };

    const archivedDetailCount = plan.reactions.reduce((acc, r) => acc + (getRowDetail(r.rxnId).detail ? 1 : 0), 0);

    const outcomeRowsHtml = plan.reactions.map(r => {
      const fm = gStore.fileMap[r.rxnId] || { included: true };
      const isIncl = fm.included !== false;
      const mergedInfo = isSummaryView ? getMergedOutcome(r.rxnId) : null;
      const o = isSummaryView ? mergedInfo.outcome : getRowOutcome(r.rxnId);
      const detailInfo = getRowDetail(r.rxnId);
      const st = o.status || '正常';
      const r2Num = o.r2 !== '' && o.r2 != null && Number.isFinite(Number(o.r2)) ? Number(o.r2) : null;
      const r2Cls = r2Num !== null && r2Num < 0.8 ? 'ex-bad' : (r2Num !== null ? 'ex-ok' : '');
      const dimCls = (!isSummaryView && groups.length >= 2 && !isIncl) ? 's5-row-dim' : '';
      return `<tr class="${dimCls}">
        <td class="ex-calc-cell"><div class="ex-readonly"><strong>${esc(r.wellKey)}</strong></div></td>
        <td style="padding:0 8px !important;white-space:nowrap;"><strong>${esc(r.label)}</strong></td>
        <td class="ex-calc-cell"><div class="ex-readonly"><span class="pill ${r.editType === 'KI' ? 'pill-purple' : 'pill-blue'}">${r.editType}</span></div></td>
        ${isSummaryView && outcomeCols.sourceGrp ? `<td class="ex-calc-cell"><div class="ex-readonly">${mergedInfo.sourceLabel ? `<span class="pill pill-blue">${esc(mergedInfo.sourceLabel)}段</span>` : '<span class="ex-dash">-</span>'}</div></td>` : ''}
        ${outcomeCols.sgrna ? `<td class="ex-calc-cell"><div class="ex-readonly" title="${esc(r.sgrnaName)}"><strong>${esc(r.sgrnaName)}</strong></div></td>` : ''}
        ${outcomeCols.donor ? `<td class="ex-calc-cell"><div class="ex-readonly" title="${esc(r.editType === 'KI' ? r.donorName : '-')}">${r.editType === 'KI' ? `<strong>${esc(r.donorName)}</strong>` : '<span class="ex-dash">-</span>'}</div></td>` : ''}
        ${outcomeCols.status ? `<td><select class="ex-sel" data-s5-out="${r.rxnId}" data-k="status"><option value="正常" ${st === '正常' ? 'selected' : ''}>正常</option><option value="气泡" ${st === '气泡' ? 'selected' : ''}>气泡</option><option value="电弧" ${st === '电弧' ? 'selected' : ''}>电弧</option></select></td>` : ''}
        ${outcomeCols.viab ? `<td><input class="ex-in ex-num" data-s5-out="${r.rxnId}" data-k="viab" value="${esc(o.viab || '')}" placeholder="-" /></td>` : ''}
        <td><input class="ex-in ex-num" data-s5-out="${r.rxnId}" data-k="ko" value="${esc(o.ko || '')}" placeholder="-" /></td>
        ${outcomeCols.koScore ? `<td><input class="ex-in ex-num" data-s5-out="${r.rxnId}" data-k="koScore" value="${esc(o.koScore || '')}" placeholder="-" /></td>` : ''}
        <td>${r.editType === 'KI' ? `<input class="ex-in ex-num" data-s5-out="${r.rxnId}" data-k="ki" value="${esc(o.ki || '')}" placeholder="-" />` : '<span class="ex-dash">-</span>'}</td>
        ${outcomeCols.r2 ? `<td class="${r2Cls}"><input class="ex-in ex-num" data-s5-out="${r.rxnId}" data-k="r2" value="${esc(o.r2 || '')}" placeholder="-" title="${r2Num !== null && r2Num < 0.8 ? '模型拟合度 R² < 0.8，建议检查测序峰图质量' : 'ICE / TIDE 模型拟合度 R²'}" /></td>` : ''}
        ${outcomeCols.note ? `<td><input class="ex-in" data-s5-out="${r.rxnId}" data-k="note" value="${esc(o.note || '')}" placeholder="测序方法 / 异常备注..." /></td>` : ''}
        <td><div class="ex-act">${detailInfo.detail ? `<button type="button" class="btn btn-xs ice-detail-btn" data-open-ice-detail="${r.rxnId}" title="查看已存档的 ICE 4-Tab 详情（Contributions / Donor Alignment / Indel Distribution / Traces）">🔍 详情</button>` : '<span class="ex-dash" title="导入 EditCo ICE 下载的 .zip 详情包后可查看 4-Tab 详情">-</span>'}</div></td>
      </tr>`;
    }).join('');

    const grpTabsHtml = groups.length ? `
      <div class="s5-group-bar">
        <div class="s5-group-tabs">
          <span class="s5-inline-lbl" style="font-weight:600;">当前扩增段：</span>
          ${groups.map(g => {
            const gs = getGroupStore(state, g.prefix);
            const inclCnt = plan.reactions.filter(r => gs.fileMap[r.rxnId]?.included !== false).length;
            return `<button type="button" class="s5-group-tab${activeGrp === g.prefix ? ' active' : ''}" data-switch-grp="${esc(g.prefix)}">${esc(g.label)} 段 <span class="tab-cnt">${g.files.length}文件 · 选${inclCnt}样</span></button>`;
          }).join('')}
        </div>
        ${groups.length >= 2 ? `<button type="button" class="btn btn-xs btn-primary" id="btnDlAllGroups" title="按扩增段分别导出各自的 ice_definitions.xlsx 与 ice_traces.zip，各自匹配自己的 WT 对照">📦 一键分套导出全部段 (${groups.map(g => g.label).join(' / ')})</button>` : ''}
      </div>` : '';

    const renderPrimerChips = (g) => {
      const fTitle = g.primerFName ? `${esc(g.primerFName)}: ` : 'F: ';
      const rTitle = g.primerRName ? `${esc(g.primerRName)}: ` : 'R: ';
      const parts = [];
      if (g.primerF || g.primerFName) parts.push(`<span class="s5-primer-chip"><strong>${fTitle}</strong><code>${esc(g.primerF || '未填序列')}</code></span>`);
      if (g.primerR || g.primerRName) parts.push(`<span class="s5-primer-chip"><strong>${rTitle}</strong><code>${esc(g.primerR || '未填序列')}</code></span>`);
      if (g.ampliconBp) parts.push(`<span class="muted-num">${esc(g.ampliconBp)} bp</span>`);
      return parts.join('');
    };

    let primerBarHtml = '';
    if (activeGrpTagU) {
      const activeAmp = ampGroups.find(g => g.tag === activeGrpTagU) || null;
      if (activeAmp && activeAmp.hasPrimer) {
        primerBarHtml = `
          <div class="s5-primer-bar">
            <div class="s5-primer-main">
              <span class="pill pill-blue">🧬 ${esc(activeGrpTagU)} 段引物</span>
              ${renderPrimerChips(activeAmp)}
              ${activeAmp.sgrnaNames.length ? `<span class="muted-num">覆盖: ${esc(activeAmp.sgrnaNames.join('、'))}</span>` : ''}
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button type="button" class="btn btn-xs" id="btnCopyActivePrimers">📋 复制 F/R</button>
              <button type="button" class="btn btn-xs btn-ghost" id="btnEditActivePrimers">✎ 编辑引物</button>
            </div>
          </div>`;
      } else {
        primerBarHtml = `
          <div class="s5-primer-bar is-empty">
            <div class="s5-primer-main">
              <span class="muted-num">🧬 当前 <strong>${esc(activeGrpTagU)} 段</strong>尚未在试剂库登记 F/R 测序引物${activeAmp && activeAmp.sgrnaNames.length ? `（已关联：${esc(activeAmp.sgrnaNames.join('、'))}）` : ''}</span>
            </div>
            <button type="button" class="btn btn-xs btn-ghost" id="btnEditActivePrimers">去试剂库补充 →</button>
          </div>`;
      }
    } else if (ampGroups.length > 0) {
      const anyHasPrimer = ampGroups.some(g => g.hasPrimer);
      primerBarHtml = `
        <div class="s5-primer-bar">
          <div class="s5-primer-main">
            ${ampGroups.map(g => `<span class="pill pill-blue">🧬 ${esc(g.tag || '未分段')}段</span>${g.hasPrimer ? renderPrimerChips(g) : `<span class="muted-num">${esc(g.sgrnaNames.join('、'))}（未填引物）</span>`}`).join('<span class="muted-num">|</span>')}
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            ${anyHasPrimer ? '<button type="button" class="btn btn-xs" id="btnCopyActivePrimers">📋 复制 F/R</button>' : ''}
            <button type="button" class="btn btn-xs btn-ghost" id="btnEditActivePrimers">✎ 编辑引物</button>
          </div>
        </div>`;
    } else {
      primerBarHtml = `
        <div class="s5-primer-bar is-empty">
          <div class="s5-primer-main">
            <span class="muted-num">💡 尚未在试剂库配置扩增段（如 A / B）与 F/R 测序引物；配置后此处、送测管号助手与 Protocol 将全局同步提示</span>
          </div>
          <button type="button" class="btn btn-xs btn-ghost" id="btnEditActivePrimers">去试剂库配置 →</button>
        </div>`;
    }

    const grpTag = activeGrpLabel ? `（${esc(activeGrpLabel)} 段）` : '';
    const dlLabelPrefix = activeGrpLabel ? `[${esc(activeGrpLabel)}段] ` : '';
    const allChecked = plan.reactions.length > 0 && includedReactions.length === plan.reactions.length;

    root.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">1. Sanger 测序配置与 ICE 批量打包</h2>
            <div class="card-sub">支持多对引物/多扩增段（如 A/B 段）独立匹配与分套打包；填改 sgRNA / Donor 序列实时全局同步；导出文件自动纯 ASCII 清洗适配 EditCo ICE</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-xs" id="btnCopyTubeCodes" title="打开匿名送测管号预览与命名模板设置（默认纯数字隐蔽对照 A-0, A-1..），支持多方案切换与自定义">🏷 送测管号助手</button>
            <a class="btn btn-xs btn-secondary" href="https://ice.editco.bio/" target="_blank" rel="noopener">↗ EditCo ICE</a>
            <a class="btn btn-xs btn-ghost" href="https://tide.nki.nl/" target="_blank" rel="noopener">↗ NKI TIDE</a>
          </div>
        </div>

        <div class="ab1-dropzone" id="ab1Dropzone">
          <div>
            <strong>📂 拖入 <code>.ab1</code> 文件或整个文件夹</strong>
            <span class="muted-num" style="margin-left:8px;">${allAb1Names.length ? `已载入 ${allAb1Names.length} 个 .ab1${groups.length ? `（已分 ${groups.length} 段：${groups.map(g => `${g.label}段 ${g.files.length}个`).join(' / ')}）` : ''}` : '自动递归提取文件夹内的 .ab1（本地 file:// 若拦截拖文件夹，请点右侧「选择文件夹」）'}</span>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            <input type="file" id="ab1FileInput" multiple class="hidden" />
            <input type="file" id="ab1DirInput" webkitdirectory directory multiple class="hidden" />
            <button type="button" class="btn btn-xs btn-secondary" id="btnPickAb1">选择文件</button>
            <button type="button" class="btn btn-xs btn-secondary" id="btnPickAb1Dir">选择文件夹</button>
            ${allAb1Names.length ? `<button type="button" class="btn btn-xs btn-danger-ghost" id="btnClearAb1">清空</button>` : ''}
          </div>
        </div>

        ${grpTabsHtml}
        ${primerBarHtml}

        <div class="s5-action-bar">
          <div class="s5-action-group">
            <div class="s5-ctrl-pill">
              <span class="s5-ctrl-pill-lbl">匹配方式</span>
              <select id="selMatchMode" style="width:128px;">
                <option value="smart" ${state.analysis.matchMode === 'smart' ? 'selected' : ''}>智能 (名/孔/序)</option>
                <option value="order" ${state.analysis.matchMode === 'order' ? 'selected' : ''}>按顺序 (#1~#N)</option>
                <option value="well" ${state.analysis.matchMode === 'well' ? 'selected' : ''}>按孔位 (A1~)</option>
                <option value="name" ${state.analysis.matchMode === 'name' ? 'selected' : ''}>按样本名</option>
              </select>
            </div>
            <div class="s5-ctrl-pill">
              <span class="s5-ctrl-pill-lbl">本段 WT</span>
              <select id="selDefaultCtrl" style="max-width:190px;">${fileOptions(gStore.defaultCtrlFile || '')}</select>
            </div>
            ${allAb1Names.length ? '<button type="button" class="btn btn-xs" id="btnAutoMatchAb1">⚡ 重新匹配</button>' : ''}
            <button type="button" class="btn btn-xs" id="btnCopyIceMap">📋 复制表格</button>
            <button type="button" class="btn btn-xs btn-danger-ghost" id="btnClearIceMap" title="清空当前扩增段的 WT 与样本文件匹配选择（不删除已载入文件和序列）">🧹 清空匹配</button>
          </div>
          <div class="s5-action-group">
            <button type="button" class="btn btn-sm btn-primary" id="btnDlIceXlsx">📦 下载 ${dlLabelPrefix}ice_definitions.xlsx</button>
            <button type="button" class="btn btn-sm btn-secondary" id="btnDlIceZip" ${scopedNames.length ? '' : 'disabled'}>🗜 打包 ${dlLabelPrefix}ice_traces.zip</button>
          </div>
        </div>

        <div class="s5-trim-bar">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <label class="cap-toggle" title="导出 ICE 表格时自动与当前 WT 测序序列比对，裁掉 Donor 5'/3' 端非同源附加序列（如接头/保护碱基），试剂库原序列保持不变">
              <input type="checkbox" id="chkAutoTrimDonor" ${state.analysis.autoTrimDonor ? 'checked' : ''} />
              导出 ICE 时自动裁切 Donor 5'/3' 非同源端（对齐当前 WT，不改原序列）
            </label>
            ${unalignedCheckedKi > 0 ? `<span class="s5-trim-alert">⚠ 有 ${unalignedCheckedKi} 条已勾选 KI 样本未对齐当前 WT（请确认是否属于另一扩增段）</span>` : ''}
            ${tagMismatchChecked > 0 ? `<span class="s5-trim-alert">⚠ 有 ${tagMismatchChecked} 条已勾选样本的 sgRNA 标记属于其他扩增段</span>` : ''}
          </div>
          <span class="s5-trim-manual">
            手动去端兜底：5' 去 <input type="number" min="0" max="200" class="table-input" style="width:46px;padding:2px 4px;" id="inDonorTrim5" value="${state.analysis.donorTrim5 || 0}" /> nt · 3' 去 <input type="number" min="0" max="200" class="table-input" style="width:46px;padding:2px 4px;" id="inDonorTrim3" value="${state.analysis.donorTrim3 || 0}" /> nt
          </span>
        </div>

        <div class="table-wrap">
          <table class="batch-excel sticky-first" id="s5MapTable">
            <thead>
              <tr>
                <th style="width:42px;text-align:center;" title="勾选参与本段 ICE 导出的样本；多扩增段时按 WT 序列自动勾选匹配位点"><input type="checkbox" id="chkToggleAllIncl" ${allChecked ? 'checked' : ''} /></th>
                <th style="width:74px;">孔位 / 序</th>
                <th style="width:124px;">样本名 (Label)</th>
                <th style="width:48px;">策略</th>
                <th style="width:92px;">sgRNA</th>
                <th style="min-width:168px;" title="5'→3' sgRNA 靶向序列（不含 PAM，10–50 nt）；修改会全局同步至试剂库">sgRNA 序列 (全局同步)</th>
                <th style="width:112px;">Donor</th>
                <th style="min-width:195px;" title="5'→3' 完整 Donor 序列；修改全局同步；导出 ICE 时可自动去除非同源端">Donor 序列 (全局同步)</th>
                <th style="min-width:142px;">WT 对照 (.ab1)</th>
                <th style="min-width:142px;">编辑样本 (.ab1)</th>
                <th style="width:54px;">操作</th>
              </tr>
            </thead>
            <tbody>${mapRowsHtml}</tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">2. 离线 Sanger <code>.ab1</code> 峰图质控（WT vs 编辑样本）${grpTag}</h2>
            <div class="card-sub">本地解析 ABIF 四色峰图，自动标出 sgRNA / PAM / Cas9 切点；在峰图上<strong>按住上下拖动</strong>可自由缩放峰高看套峰</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            ${groups.length >= 2 ? `<div class="s5-group-tabs">${groups.map(g => `<button type="button" class="s5-group-tab${activeGrp === g.prefix ? ' active' : ''}" data-switch-grp="${esc(g.prefix)}">${esc(g.label)} 段</button>`).join('')}</div>` : ''}
            <select class="table-select" id="selViewerSample" style="max-width:190px;">
              ${plan.reactions.map(r => `<option value="${r.rxnId}" ${r.rxnId === selectedViewerRxnId ? 'selected' : ''}>${esc(r.wellKey)} #${r.runOrder} · ${esc(r.label)}</option>`).join('')}
            </select>
            <button type="button" class="btn btn-xs" id="btnPanLeft">◀ 左移</button>
            <button type="button" class="btn btn-xs" id="btnPanReset">切点居中</button>
            <button type="button" class="btn btn-xs" id="btnPanRight">右移 ▶</button>
            <span class="unit-seg" title="调节峰高倍率（也可在峰图上直接按住鼠标上下拖动）">
              <span class="unit-seg-label">峰高</span>
              <button type="button" id="btnYDown">−</button>
              <button type="button" id="btnYReset" class="active">${viewerYScale.toFixed(1)}×</button>
              <button type="button" id="btnYUp">＋</button>
            </span>
            <button type="button" class="btn btn-xs btn-secondary" id="btnExportChromPng">导出峰图 PNG</button>
          </div>
        </div>
        <div class="chrom-viewer-shell">
          <div class="chrom-y-rail" title="上下拖动滑杆快速缩放峰高（点击底部数值恢复 1.0×）">
            <span class="chrom-y-icon">＋</span>
            <input type="range" id="rngChromY" class="chrom-y-slider" min="0.4" max="5.0" step="0.1" value="${viewerYScale.toFixed(1)}" aria-label="峰高缩放" />
            <span class="chrom-y-icon">−</span>
            <button type="button" class="chrom-y-val" id="btnChromYBadge" title="点击恢复 1.0× 默认峰高">${viewerYScale.toFixed(1)}×</button>
          </div>
          <div class="canvas-scroll-wrap" style="flex:1;min-width:0;">
            <canvas id="ab1ChromCanvas" class="chrom-drag-canvas" title="拖动左侧滑杆或按住峰图上下拖动均可缩放峰高"></canvas>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">3. ICE / TIDE 结果免下载粘贴回填 &amp; 编辑效率图 ${isSummaryView ? '（全部汇总）' : grpTag}</h2>
            <div class="card-sub">在 EditCo ICE 结果页直接按 <strong>⌘A 全选 → ⌘C 复制 → 粘贴到下方</strong>即可精准识别；所有表格均支持<strong>鼠标框选后 Delete 清空 / ⌘C 复制</strong></div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            ${groups.length >= 2 ? `<div class="s5-group-tabs">${groups.map(g => `<button type="button" class="s5-group-tab${!isSummaryView && activeGrp === g.prefix ? ' active' : ''}" data-switch-grp="${esc(g.prefix)}">${esc(g.label)} 段</button>`).join('')}<button type="button" class="s5-group-tab${isSummaryView ? ' active' : ''}" id="btnSwitchSummary">📊 全部汇总</button></div>` : ''}
            ${renderColVisHtml(outcomeCols, { isSummary: isSummaryView })}
            ${!isSummaryView ? `<input type="file" id="iceZipInput" accept=".zip" class="hidden" /><button type="button" class="btn btn-xs btn-secondary" id="btnImportIceZip" title="导入 EditCo ICE 右下角「Download Analysis Data」下载的 .zip，自动回填指标并永久离线存档 4 个详情页">📥 导入 ICE 详情包 (.zip)</button>` : ''}
            ${!isSummaryView ? `<input type="file" id="iceCsvInput" accept=".csv,.tsv,.txt" class="hidden" /><button type="button" class="btn btn-xs" id="btnImportIceCsv">导入 CSV</button>` : ''}
            <button type="button" class="btn btn-xs btn-secondary" id="btnExportHtmlReport" title="导出单文件离线交互式 HTML 报告（含总表超链接目录、柱状图与每个样本的 4-Tab ICE 详情，支持一键打印/另存为 PDF）">📄 导出交互报告 (.html)${archivedDetailCount ? ` (${archivedDetailCount})` : ''}</button>
            <button type="button" class="btn btn-xs" id="btnCopyS5Outcomes">📋 ${isSummaryView ? '复制汇总表' : '复制结果表'}</button>
            ${!isSummaryView ? `<button type="button" class="btn btn-xs btn-danger-ghost" id="btnClearS5Outcomes" title="清空当前分段所有已填的编辑效率结果（支持撤销）">🧹 清空本段结果</button>` : ''}
            <button type="button" class="btn btn-xs btn-primary" id="btnExportChartPng">📊 导出柱状图 PNG</button>
          </div>
        </div>

        ${isSummaryView ? `
        <div class="s5-ice-url-bar">
          <span class="s5-inline-lbl">📊 跨分段自动汇总视图：</span>
          <span class="muted-num">已按各样本所属扩增段自动合并 ${groups.map(g => `${esc(g.label)}段`).join(' + ')} 的编辑效率；点击表格右侧「🔍 详情」可直接查看已存档的 4-Tab 详情，或点上方「导出交互报告 (.html)」生成带超链接的完整离线报告</span>
        </div>` : `
        <div class="s5-ice-url-bar">
          <span class="s5-inline-lbl">🔗 ${activeGrpLabel ? `${esc(activeGrpLabel)}段 ` : ''}ICE 结果链接：</span>
          <input type="url" class="input" id="inGroupIceUrl" value="${esc(gStore.iceUrl || '')}" placeholder="粘贴 EditCo ICE 结果页网址（如 https://ice.editco.bio/#/analyze/results/...），或点上方「导入 ICE 详情包 (.zip)」离线永久存档" />
          ${gStore.iceUrl && /^https?:\/\//i.test(gStore.iceUrl) ? `<a class="btn btn-xs btn-secondary" href="${esc(gStore.iceUrl)}" target="_blank" rel="noopener">↗ 打开结果页</a>` : ''}
        </div>

        <div class="ice-paste-box" id="iceDropBox">
          <textarea class="input" id="icePasteArea" rows="3" placeholder="可直接拖入 EditCo ICE 详情包 (.zip) 或 CSV（松手即自动回填下方结果表并存档 4-Tab 图谱）；也可在 ICE 结果页 ⌘A → ⌘C 粘贴到这里...">${esc(pasteBuffer)}</textarea>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:6px;flex-wrap:wrap;">
            <span class="muted-num">📥 <strong>支持直接拖入 ICE 详情包 (.zip) / CSV</strong> 自动填表并存档 4-Tab，或粘贴整页文本；<strong>R² &lt; 0.8</strong> 自动标红</span>
            <div style="display:flex;gap:6px;">
              <button type="button" class="btn btn-xs btn-ghost" id="btnClearPaste">清空文本框</button>
              <button type="button" class="btn btn-xs btn-primary" id="btnParseIcePaste">⚡ 解析并批量回填</button>
            </div>
          </div>
        </div>`}

        <div class="table-wrap" style="margin-top:12px;">
          <table class="batch-excel sticky-first" id="s5OutcomeTable">
            <thead>
              <tr>
                <th style="width:58px;">孔位</th>
                <th style="width:130px;">样本</th>
                <th style="width:52px;">策略</th>
                ${isSummaryView && outcomeCols.sourceGrp ? '<th style="width:62px;">来源段</th>' : ''}
                ${outcomeCols.sgrna ? '<th style="width:96px;">sgRNA</th>' : ''}
                ${outcomeCols.donor ? '<th style="width:116px;">Donor</th>' : ''}
                ${outcomeCols.status ? '<th style="width:82px;">电转状态</th>' : ''}
                ${outcomeCols.viab ? '<th style="width:74px;">活率 (%)</th>' : ''}
                <th style="width:82px;" title="总 Indel 编辑效率 (%)，同步界面 4 的 Indel (%) 列">Indel (%)</th>
                ${outcomeCols.koScore ? '<th style="width:94px;" title="ICE Knockout-Score（移码或 ≥21 bp 缺失比例）">KO-Score (%)</th>' : ''}
                <th style="width:88px;" title="HDR / Knock-in 精确敲入效率 (%)">KI / HDR (%)</th>
                ${outcomeCols.r2 ? '<th style="width:66px;" title="ICE / TIDE 模型拟合度 R²；低于 0.8 自动标红">R²</th>' : ''}
                ${outcomeCols.note ? '<th style="min-width:150px;">备注</th>' : ''}
                <th style="width:72px;" title="导入 EditCo ICE .zip 详情包后可查看 Contributions / Donor Alignment / Indel Distribution / Traces">详情</th>
              </tr>
            </thead>
            <tbody>${outcomeRowsHtml}</tbody>
          </table>
        </div>

        <div class="canvas-scroll-wrap" style="margin-top:14px;">
          <canvas id="s5ChartCanvas"></canvas>
        </div>
      </div>
    `;

    // ---- Event Binding ----
    const ingestFiles = async (fileArr, meta = {}) => {
      const allList = Array.from(fileArr || []);
      const hasZip = meta.hasZip || allList.some(f => /\.zip$/i.test(f.name || ''));
      const files = allList.filter(f => isValidAb1File(f.name, f.webkitRelativePath || ''));
      if (!files.length) {
        if (hasZip) {
          showToast('检测到 .zip 压缩包，请先解压后再拖入文件夹或 .ab1 文件');
        } else if (meta.sawDirectory) {
          const isFileProto = global.location && global.location.protocol === 'file:';
          showToast(isFileProto
            ? '本地 file:// 页面受 Chrome 安全限制无法直接拖入文件夹，请点右侧「选择文件夹」按钮（网页版可直接拖入）'
            : '拖入的文件夹中未读取到 .ab1 文件，请改点右侧「选择文件夹」按钮', true);
        } else if (meta.rawCount > 0 || allList.length > 0) {
          showToast(`共收到 ${meta.rawCount || allList.length} 个文件，但未发现 .ab1 / .abi 后缀文件`);
        } else {
          showToast('未检测到有效 .ab1 文件（可改用右侧「选择文件」或「选择文件夹」）');
        }
        return;
      }
      let okCount = 0;
      for (const f of files) {
        try {
          const buf = await f.arrayBuffer();
          const bytes = new Uint8Array(buf);
          let parsed = null, err = null;
          try { parsed = parseAb1(bytes); } catch (e) { err = e.message; }
          ab1Files.set(f.name, { name: f.name, bytes, parsed, error: err });
          okCount++;
        } catch (e) {}
      }
      const matched = autoMatchAb1Files(store, state, plan, E, false);
      const newGroups = detectPrefixGroups(Array.from(ab1Files.keys()));
      E.saveStore(store);
      haptic('success');
      showToast(`已载入 ${okCount} 个 .ab1 文件${newGroups.length >= 2 ? `（已自动拆分为 ${newGroups.map(g => g.label + '段').join(' / ')}）` : (matched ? `，自动匹配 ${matched} 个样本` : '')}`);
      renderStep5(root, ctx);
    };

    const dz = document.getElementById('ab1Dropzone');
    const fi = document.getElementById('ab1FileInput');
    const di = document.getElementById('ab1DirInput');
    document.getElementById('btnPickAb1').onclick = () => fi.click();
    document.getElementById('btnPickAb1Dir').onclick = () => di.click();
    fi.onchange = e => { ingestFiles(e.target.files); e.target.value = ''; };
    di.onchange = e => { ingestFiles(e.target.files); e.target.value = ''; };
    dz.ondragover = e => { e.preventDefault(); dz.classList.add('drag-over'); };
    dz.ondragleave = () => dz.classList.remove('drag-over');
    dz.ondrop = async e => {
      e.preventDefault();
      dz.classList.remove('drag-over');
      const res = await extractDroppedAb1Files(e.dataTransfer);
      ingestFiles(res.files, { rawCount: res.rawCount, hasZip: res.hasZip, sawDirectory: res.sawDirectory });
    };

    const btnCopyPrimers = document.getElementById('btnCopyActivePrimers');
    if (btnCopyPrimers) btnCopyPrimers.onclick = async () => {
      const targets = activeGrpTagU
        ? ampGroups.filter(g => g.tag === activeGrpTagU && g.hasPrimer)
        : ampGroups.filter(g => g.hasPrimer);
      if (!targets.length) return;
      const lines = [['扩增段', '覆盖 sgRNA', 'F引物名', 'F引物(5->3)', 'R引物名', 'R引物(5->3)', '产物(bp)'].join('\t')];
      targets.forEach(g => {
        lines.push([g.tag || '-', g.sgrnaNames.join(', '), g.primerFName || '-', g.primerF || '-', g.primerRName || '-', g.primerR || '-', g.ampliconBp || '-'].join('\t'));
      });
      const txt = lines.join('\n');
      try {
        await navigator.clipboard.writeText(txt);
      } catch (e) {
        const ta = document.createElement('textarea');
        ta.value = txt;
        ta.style.cssText = 'position:fixed;top:-9999px;opacity:0;';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      haptic('success');
      showToast(`已复制${activeGrpTagU ? ` ${activeGrpTagU} 段` : '全部'} F/R 测序引物清单`);
    };

    const btnEditPrimers = document.getElementById('btnEditActivePrimers');
    if (btnEditPrimers) btnEditPrimers.onclick = () => {
      if (typeof openReagentModal === 'function') openReagentModal('sgrnas');
    };

    // Interactive anonymous tube naming helper modal (presets + custom + default persistence)
    const openTubeNamingModal = () => {
      const savedPref = loadTubeNamingPref();
      const draft = Object.assign({}, savedPref);
      const taggedAmpGroups = ampGroups.filter(g => g.tag);
      if (draft.prefixes.trim() === 'A, B' && taggedAmpGroups.length > 0) {
        draft.prefixes = taggedAmpGroups.map(g => g.tag).join(', ');
      }
      const now = new Date();
      const dateStr = `${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;

      const getPrefixes = () => {
        const list = String(draft.prefixes || 'A').split(/[,，\s]+/).map(s => s.trim()).filter(Boolean);
        return list.length ? list : ['A'];
      };

      const buildRows = () => {
        const prefixes = getPrefixes();
        const rows = [{
          orderLabel: '0', well: '-', name: 'WT 未编辑对照', editType: 'CTRL',
          codes: prefixes.map(p => formatTubeCode(draft, { prefix: p, order: 0, well: '-', dateStr, isCtrl: true }))
        }];
        plan.reactions.forEach(r => {
          rows.push({
            orderLabel: `#${r.runOrder}`, well: r.wellKey, name: r.label, editType: r.editType,
            codes: prefixes.map(p => formatTubeCode(draft, { prefix: p, order: r.runOrder, well: r.wellKey, dateStr, isCtrl: false }))
          });
        });
        return { prefixes, rows };
      };

      const copyText = async (text, msg) => {
        try {
          await navigator.clipboard.writeText(text);
        } catch (e) {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.style.cssText = 'position:fixed;top:-9999px;opacity:0;';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          ta.remove();
        }
        haptic('success');
        showToast(msg);
      };

      const bodyHtml = `
        <div style="font-size:12.5px;color:var(--text-secondary);line-height:1.55;margin-bottom:12px;">
          送测序时可用不含基因/细胞名的匿名管号保护课题信息；测序公司发回 <code>.ab1</code> 后，本工具可直接按前缀分组并自动匹配回对应样本。
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:10px;margin-bottom:10px;">
          <div>
            <label class="field-label" style="display:block;font-size:12px;margin-bottom:4px;">命名方案 <span id="tnDefaultBadge" class="badge" style="margin-left:4px;font-size:10px;">当前默认</span></label>
            <select id="tnPreset" class="input" style="width:100%;font-size:12.5px;">
              ${TUBE_NAMING_PRESETS.map(p => `<option value="${p.id}" ${draft.preset === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="field-label" style="display:block;font-size:12px;margin-bottom:4px;">扩增段前缀（逗号分隔）</label>
            <input type="text" id="tnPrefixes" class="input" value="${esc(draft.prefixes)}" placeholder="A, B" style="width:100%;font-size:12.5px;" />
          </div>
          <div>
            <label class="field-label" style="display:block;font-size:12px;margin-bottom:4px;">对照标识（WT / 0 / C）</label>
            <input type="text" id="tnCtrl" class="input" value="${esc(draft.ctrlToken)}" placeholder="WT" style="width:100%;font-size:12.5px;" />
          </div>
          <div>
            <label class="field-label" style="display:block;font-size:12px;margin-bottom:4px;">分隔符</label>
            <select id="tnSep" class="input" style="width:100%;font-size:12.5px;">
              <option value="-" ${draft.sep === '-' ? 'selected' : ''}>连字符 ( - )</option>
              <option value="_" ${draft.sep === '_' ? 'selected' : ''}>下划线 ( _ )</option>
              <option value="" ${draft.sep === '' ? 'selected' : ''}>无分隔符</option>
            </select>
          </div>
        </div>
        <div id="tnCustomRow" style="margin-bottom:10px;${draft.preset === 'custom' ? '' : 'display:none;'}">
          <label class="field-label" style="display:block;font-size:12px;margin-bottom:4px;">自定义模板（可用变量：<code>{prefix}</code> <code>{order}</code> <code>{well}</code> <code>{date}</code> <code>{sep}</code>）</label>
          <input type="text" id="tnCustomTpl" class="input" value="${esc(draft.customTemplate)}" placeholder="{prefix}{sep}{order}" style="width:100%;font-family:var(--mono);font-size:12.5px;" />
        </div>
        <div id="tnPresetDesc" style="font-size:11.5px;color:var(--text-muted);margin-bottom:10px;"></div>
        ${ampGroups.some(g => g.hasPrimer) ? `
        <div class="tn-primer-strip">
          ${ampGroups.filter(g => g.hasPrimer).map(g => `
            <div class="tn-primer-row">
              <span class="pill pill-blue">${esc(g.tag || '未分段')}段</span>
              ${g.primerF || g.primerFName ? `<span class="s5-primer-chip"><strong>${g.primerFName ? `${esc(g.primerFName)}: ` : 'F: '}</strong><code>${esc(g.primerF || '未填')}</code></span>` : ''}
              ${g.primerR || g.primerRName ? `<span class="s5-primer-chip"><strong>${g.primerRName ? `${esc(g.primerRName)}: ` : 'R: '}</strong><code>${esc(g.primerR || '未填')}</code></span>` : ''}
              ${g.ampliconBp ? `<span class="muted-num">${esc(g.ampliconBp)} bp</span>` : ''}
            </div>`).join('')}
        </div>` : ''}
        <div class="table-wrap" style="max-height:300px;overflow:auto;">
          <table class="excel-table" id="tnPreviewTable"></table>
        </div>
      `;
      const footerHtml = `
        <button type="button" class="btn btn-sm btn-ghost" id="btnTnSaveDefault">⭐ 设为默认</button>
        <div style="flex:1;"></div>
        <button type="button" class="btn btn-sm btn-secondary" id="btnTnCopyCodesOnly">仅复制管号列</button>
        <button type="button" class="btn btn-sm btn-primary" id="btnTnCopyFull">📋 复制完整对照表</button>
        <button type="button" class="btn btn-sm" id="btnTnClose">关闭</button>
      `;

      if (typeof openModal !== 'function') {
        const { prefixes, rows } = buildRows();
        const lines = [['顺序', '孔位', '样本名', '策略', ...prefixes.map(p => `${p}段管号`)].join('\t')];
        rows.forEach(r => lines.push([r.orderLabel, r.well, r.name, r.editType, ...r.codes].join('\t')));
        copyText(lines.join('\n'), '已复制匿名送测管号清单');
        return;
      }

      openModal('🏷 匿名送测管号助手', bodyHtml, footerHtml, 'tube_naming', 'wide');

      const elPreset = document.getElementById('tnPreset');
      const elPrefixes = document.getElementById('tnPrefixes');
      const elCtrl = document.getElementById('tnCtrl');
      const elSep = document.getElementById('tnSep');
      const elCustomRow = document.getElementById('tnCustomRow');
      const elCustomTpl = document.getElementById('tnCustomTpl');
      const elDesc = document.getElementById('tnPresetDesc');
      const elBadge = document.getElementById('tnDefaultBadge');
      const elTable = document.getElementById('tnPreviewTable');

      let currentSaved = Object.assign({}, savedPref);

      const refreshPreview = () => {
        const presetObj = TUBE_NAMING_PRESETS.find(p => p.id === draft.preset) || TUBE_NAMING_PRESETS[0];
        elCustomRow.style.display = draft.preset === 'custom' ? '' : 'none';
        elDesc.textContent = presetObj.desc;
        const isSameAsDefault = JSON.stringify(draft) === JSON.stringify(currentSaved);
        elBadge.style.display = isSameAsDefault ? '' : 'none';

        const { prefixes, rows } = buildRows();
        elTable.innerHTML = `
          <thead>
            <tr>
              <th style="width:56px;">顺序</th>
              <th style="width:56px;">孔位</th>
              <th>样本名</th>
              <th style="width:60px;">策略</th>
              ${prefixes.map(p => `<th>${esc(p)} 段管号</th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${rows.map(r => `
              <tr>
                <td class="mono">${esc(r.orderLabel)}</td>
                <td class="mono">${esc(r.well)}</td>
                <td>${esc(r.name)}</td>
                <td><span class="badge">${esc(r.editType)}</span></td>
                ${r.codes.map(c => `<td class="mono" style="font-weight:600;color:var(--primary);">${esc(c)}</td>`).join('')}
              </tr>`).join('')}
          </tbody>
        `;
      };

      elPreset.onchange = () => {
        draft.preset = elPreset.value;
        const presetObj = TUBE_NAMING_PRESETS.find(p => p.id === draft.preset);
        if (presetObj && draft.preset !== 'custom') {
          draft.ctrlToken = presetObj.defaultCtrl;
          elCtrl.value = draft.ctrlToken;
        }
        refreshPreview();
      };
      elPrefixes.oninput = () => { draft.prefixes = elPrefixes.value; refreshPreview(); };
      elCtrl.oninput = () => { draft.ctrlToken = elCtrl.value; refreshPreview(); };
      elSep.onchange = () => { draft.sep = elSep.value; refreshPreview(); };
      elCustomTpl.oninput = () => { draft.customTemplate = elCustomTpl.value; refreshPreview(); };

      document.getElementById('btnTnSaveDefault').onclick = () => {
        saveTubeNamingPref(draft);
        currentSaved = Object.assign({}, draft);
        refreshPreview();
        haptic('success');
        showToast('已将当前命名方案设为默认');
      };
      document.getElementById('btnTnCopyCodesOnly').onclick = () => {
        const { prefixes, rows } = buildRows();
        const lines = prefixes.length > 1
          ? [prefixes.map(p => `${p}段`).join('\t'), ...rows.map(r => r.codes.join('\t'))]
          : rows.map(r => r.codes[0]);
        copyText(lines.join('\n'), '已复制管号列，可直接粘贴到测序公司下单表');
      };
      document.getElementById('btnTnCopyFull').onclick = () => {
        const { prefixes, rows } = buildRows();
        const lines = [['顺序', '孔位', '样本名', '策略', ...prefixes.map(p => `${p}段管号`)].join('\t')];
        rows.forEach(r => lines.push([r.orderLabel, r.well, r.name, r.editType, ...r.codes].join('\t')));
        copyText(lines.join('\n'), '已复制完整匿名送测对照表 (TSV)');
      };
      document.getElementById('btnTnClose').onclick = () => { if (typeof closeModal === 'function') closeModal(true); };

      refreshPreview();
    };

    document.getElementById('btnCopyTubeCodes').onclick = openTubeNamingModal;

    // Amplicon group tab switchers (shared across Module 1 / 2 / 3)
    root.querySelectorAll('[data-switch-grp]').forEach(btn => {
      btn.onclick = () => {
        const target = btn.dataset.switchGrp;
        const wasSummary = outcomeViewMode === 'summary';
        if (target === state.analysis.activeGroup && !wasSummary) return;
        haptic('selection');
        outcomeViewMode = 'group';
        pasteBuffer = '';
        state.analysis.activeGroup = target;
        const nextStore = getGroupStore(state, target);
        const firstIncl = plan.reactions.find(r => nextStore.fileMap[r.rxnId]?.included !== false);
        if (firstIncl) selectedViewerRxnId = firstIncl.rxnId;
        viewerCenterOffset = 0;
        E.saveStore(store);
        renderStep5(root, ctx);
      };
    });

    const btnSwitchSummary = document.getElementById('btnSwitchSummary');
    if (btnSwitchSummary) btnSwitchSummary.onclick = () => {
      if (outcomeViewMode === 'summary') return;
      haptic('selection');
      outcomeViewMode = 'summary';
      renderStep5(root, ctx);
    };

    bindColVisMenu(root, () => { haptic('selection'); renderStep5(root, ctx); });

    // Row inclusion checkboxes for active group
    const chkAllIncl = document.getElementById('chkToggleAllIncl');
    if (chkAllIncl) chkAllIncl.onchange = e => {
      const checked = e.target.checked;
      plan.reactions.forEach(r => {
        if (!gStore.fileMap[r.rxnId]) gStore.fileMap[r.rxnId] = { ctrl: gStore.defaultCtrlFile || '', exp: '', included: checked };
        gStore.fileMap[r.rxnId].included = checked;
        gStore.fileMap[r.rxnId].manualInclude = true;
      });
      E.saveStore(store);
      renderStep5(root, ctx);
    };
    root.querySelectorAll('[data-incl-rxn]').forEach(chk => {
      chk.onchange = () => {
        const rid = chk.dataset.inclRxn;
        if (!gStore.fileMap[rid]) gStore.fileMap[rid] = { ctrl: gStore.defaultCtrlFile || '', exp: '', included: chk.checked };
        gStore.fileMap[rid].included = chk.checked;
        gStore.fileMap[rid].manualInclude = true;
        E.saveStore(store);
        renderStep5(root, ctx);
      };
    });

    const selMode = document.getElementById('selMatchMode');
    if (selMode) selMode.onchange = e => {
      haptic('selection');
      state.analysis.matchMode = e.target.value;
      const n = autoMatchAb1Files(store, state, plan, E, true);
      E.saveStore(store);
      showToast(`已按新规则重新匹配全部分段（当前段匹配 ${n} 个样本）`);
      renderStep5(root, ctx);
    };

    const btnAuto = document.getElementById('btnAutoMatchAb1');
    if (btnAuto) btnAuto.onclick = () => {
      const n = autoMatchAb1Files(store, state, plan, E, true, activeGrp);
      E.saveStore(store);
      haptic('light');
      showToast(n ? `已重新匹配本段 ${n} 个样本的 .ab1` : '未找到可自动匹配项，请检查匹配方式或手动下拉选择');
      renderStep5(root, ctx);
    };

    const btnClr = document.getElementById('btnClearAb1');
    if (btnClr) btnClr.onclick = () => {
      ab1Files.clear();
      state.analysis.defaultCtrlFile = '';
      state.analysis.activeGroup = '';
      state.analysis.fileMap = {};
      state.analysis.groupData = {};
      E.saveStore(store);
      haptic('warn');
      showToast('已清空已载入的 .ab1 文件');
      renderStep5(root, ctx);
    };

    document.getElementById('selDefaultCtrl').onchange = e => {
      const val = e.target.value;
      gStore.defaultCtrlFile = val;
      state.analysis.defaultCtrlFile = val;
      plan.reactions.forEach(r => {
        if (!gStore.fileMap[r.rxnId]) gStore.fileMap[r.rxnId] = { ctrl: '', exp: '', included: true };
        gStore.fileMap[r.rxnId].ctrl = val;
      });
      E.saveStore(store);
      renderStep5(root, ctx);
    };

    // Donor trimming controls
    document.getElementById('chkAutoTrimDonor').onchange = e => {
      state.analysis.autoTrimDonor = e.target.checked;
      E.saveStore(store);
      renderStep5(root, ctx);
    };
    document.getElementById('inDonorTrim5').onchange = e => {
      state.analysis.donorTrim5 = Math.max(0, Math.min(200, parseInt(e.target.value, 10) || 0));
      E.saveStore(store);
      renderStep5(root, ctx);
    };
    document.getElementById('inDonorTrim3').onchange = e => {
      state.analysis.donorTrim3 = Math.max(0, Math.min(200, parseInt(e.target.value, 10) || 0));
      E.saveStore(store);
      renderStep5(root, ctx);
    };

    // Global synchronized sgRNA & Donor sequence editing
    root.querySelectorAll('[data-sync-sg]').forEach(el => {
      el.onchange = () => {
        const sg = E.findById(store.reagents.sgrnas, el.dataset.syncSg);
        if (!sg) return;
        pushUndo();
        sg.seq = el.value.trim();
        persist(false);
        root.querySelectorAll(`[data-sync-sg="${el.dataset.syncSg}"]`).forEach(other => { if (other !== el) other.value = sg.seq; });
        redrawChrom();
        showToast(`已全局同步 ${sg.name} 序列至试剂库`);
      };
    });

    root.querySelectorAll('[data-sync-dn]').forEach(el => {
      el.onchange = () => {
        const dn = E.findById(store.reagents.donors, el.dataset.syncDn);
        if (!dn) return;
        pushUndo();
        dn.seq = el.value.trim();
        const ln = E.cleanSeqLen(dn.seq);
        if (ln > 0) dn.seqLen = ln;
        persist(false);
        root.querySelectorAll(`[data-sync-dn="${el.dataset.syncDn}"]`).forEach(other => { if (other !== el) other.value = dn.seq; });
        showToast(`已全局同步 ${dn.name} 序列${ln > 0 ? ` (${ln} nt)` : ''} 至试剂库`);
      };
    });

    root.querySelectorAll('[data-ab-rxn]').forEach(sel => {
      sel.onchange = () => {
        const rid = sel.dataset.abRxn, role = sel.dataset.abRole;
        if (!gStore.fileMap[rid]) gStore.fileMap[rid] = { ctrl: gStore.defaultCtrlFile || '', exp: '', included: true };
        gStore.fileMap[rid][role] = sel.value;
        E.saveStore(store);
        if (role === 'ctrl') renderStep5(root, ctx);
        else if (selectedViewerRxnId === rid) redrawChrom();
      };
    });

    root.querySelectorAll('[data-view-rxn]').forEach(btn => {
      btn.onclick = () => {
        haptic('selection');
        selectedViewerRxnId = btn.dataset.viewRxn;
        viewerCenterOffset = 0;
        renderStep5(root, ctx);
        document.getElementById('ab1ChromCanvas')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      };
    });

    // Build sanitized .ab1 filename map for a given amplicon group (only checked rows)
    const getGroupExportBundle = (targetGrpKey, fallbackPool) => {
      const gs = getGroupStore(state, targetGrpKey);
      const targetRxns = plan.reactions.filter(r => gs.fileMap[r.rxnId]?.included !== false);
      const needed = new Set();
      targetRxns.forEach(r => {
        const fm = gs.fileMap[r.rxnId] || {};
        const c = fm.ctrl || gs.defaultCtrlFile || '';
        if (c && ab1Files.has(c)) needed.add(c);
        if (fm.exp && ab1Files.has(fm.exp)) needed.add(fm.exp);
      });
      const list = needed.size ? Array.from(needed) : (fallbackPool || []);
      return { gs, targetRxns, list, nameMap: buildSanitizedAb1Map(list) };
    };

    const getIceBaseSlug = (targetGrpPrefix = activeGrp) => {
      const projSlug = toIceAscii(state.projectName, 'neon_nxt', 60);
      const grpSlug = targetGrpPrefix ? `_${toIceAscii(targetGrpPrefix.replace(/[-_]$/, ''), 'grp', 16)}` : '';
      return `${projSlug}${grpSlug}`;
    };

    const buildGroupXlsxPayload = (targetGrpKey, targetGrpPrefix, fallbackPool) => {
      const { gs, targetRxns, nameMap } = getGroupExportBundle(targetGrpKey, fallbackPool);
      const rows = [['Label', 'Control File', 'Experiment File', 'Guide Sequence', 'Donor Sequence']];
      const usedLabels = new Set();
      let missingGuide = 0, trimmedDonors = 0, unalignedDonors = 0;

      targetRxns.forEach(r => {
        const sg = E.findById(store.reagents.sgrnas, r.sgrnaId);
        const dn = r.editType === 'KI' ? E.findById(store.reagents.donors, r.donorId) : null;
        const fm = gs.fileMap[r.rxnId] || {};
        const rawCtrl = fm.ctrl || gs.defaultCtrlFile || '';
        const rawExp = fm.exp || '';
        const ctrlName = rawCtrl ? (nameMap.get(rawCtrl) || toIceAscii(rawCtrl, 'ctrl.ab1', 180)) : '';
        const expName = rawExp ? (nameMap.get(rawExp) || toIceAscii(rawExp, 'exp.ab1', 180)) : '';
        const gSeq = cleanDna(sg?.seq || '');
        if (!gSeq) missingGuide++;

        let dSeq = '';
        if (r.editType === 'KI' && dn?.seq) {
          const dInfo = getExportDonorSeq(dn.seq, rawCtrl, state.analysis);
          dSeq = dInfo.seq;
          if (dInfo.trimmed5 > 0 || dInfo.trimmed3 > 0) trimmedDonors++;
          else if (state.analysis.autoTrimDonor && dInfo.wtAvailable && !dInfo.matched) unalignedDonors++;
        }

        let safeLabel = toIceAscii(`${r.wellKey}_${r.label}`, `S${r.runOrder}`, 240);
        if (usedLabels.has(safeLabel)) {
          let k = 2;
          while (usedLabels.has(`${safeLabel}_${k}`)) k++;
          safeLabel = `${safeLabel}_${k}`;
        }
        usedLabels.add(safeLabel);
        rows.push([safeLabel, ctrlName, expName, gSeq, dSeq]);
      });

      return {
        bytes: buildXlsx(rows, 'ICE_Definitions'),
        fname: `${getIceBaseSlug(targetGrpPrefix)}_ice_definitions.xlsx`,
        rowCount: targetRxns.length,
        missingGuide,
        trimmedDonors,
        unalignedDonors
      };
    };

    const buildGroupZipPayload = (targetGrpKey, targetGrpPrefix, fallbackPool) => {
      const { list, nameMap } = getGroupExportBundle(targetGrpKey, fallbackPool);
      if (!list.length) return null;
      return {
        bytes: buildZip(list.map(orig => ({ name: nameMap.get(orig) || orig, data: ab1Files.get(orig).bytes }))),
        fname: `${getIceBaseSlug(targetGrpPrefix)}_ice_traces.zip`,
        count: list.length
      };
    };

    // Download official 5-column ICE Definitions .xlsx for active group
    document.getElementById('btnDlIceXlsx').onclick = () => {
      const payload = buildGroupXlsxPayload(grpKey, activeGrp, scopedNames);
      if (!payload.rowCount) { showToast('当前扩增段未勾选任何样本，请先勾选至少 1 行'); return; }
      triggerBlobDownload(payload.bytes, payload.fname, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      haptic('success');
      const notes = [`共 ${payload.rowCount} 个样本`];
      if (payload.trimmedDonors) notes.push(`已裁切 ${payload.trimmedDonors} 条 Donor 非同源端`);
      if (payload.unalignedDonors) notes.push(`${payload.unalignedDonors} 条未对齐 WT 未裁切`);
      if (payload.missingGuide) notes.push(`${payload.missingGuide} 行未填 sgRNA`);
      showToast(`已下载 ${payload.fname}（${notes.join('；')}）`);
    };

    // Download matched .ab1 ZIP for active group
    document.getElementById('btnDlIceZip').onclick = () => {
      const payload = buildGroupZipPayload(grpKey, activeGrp, scopedNames);
      if (!payload) { showToast('请先拖入 .ab1 文件'); return; }
      triggerBlobDownload(payload.bytes, payload.fname, 'application/zip');
      haptic('success');
      showToast(`已打包 ${payload.count} 个 .ab1 为 ${payload.fname}`);
    };

    // One-click staggered export of ALL amplicon groups (separate xlsx + zip per group)
    const btnDlAll = document.getElementById('btnDlAllGroups');
    if (btnDlAll) btnDlAll.onclick = () => {
      const tasks = [];
      groups.forEach(g => {
        const x = buildGroupXlsxPayload(g.prefix, g.prefix, g.files);
        if (x.rowCount > 0) {
          tasks.push({ bytes: x.bytes, fname: x.fname, mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
          const z = buildGroupZipPayload(g.prefix, g.prefix, g.files);
          if (z) tasks.push({ bytes: z.bytes, fname: z.fname, mime: 'application/zip' });
        }
      });
      if (!tasks.length) { showToast('各扩增段均未勾选样本'); return; }
      tasks.forEach((t, idx) => {
        setTimeout(() => triggerBlobDownload(t.bytes, t.fname, t.mime), idx * 350);
      });
      haptic('success');
      showToast(`正在按扩增段分套下载 ${tasks.length} 个文件（${groups.map(g => g.label + '段').join(' + ')} 各自独立成套）`, true);
    };

    document.getElementById('btnCopyIceMap').onclick = () => copyTableAsTsv(document.getElementById('s5MapTable'), 'Sanger 与 ICE 配置表');
    document.getElementById('btnCopyS5Outcomes').onclick = () => copyTableAsTsv(document.getElementById('s5OutcomeTable'), '基因编辑效率结果表');

    const btnClrMap = document.getElementById('btnClearIceMap');
    if (btnClrMap) btnClrMap.onclick = () => {
      pushUndo();
      gStore.defaultCtrlFile = '';
      state.analysis.defaultCtrlFile = '';
      plan.reactions.forEach(r => {
        if (!gStore.fileMap[r.rxnId]) gStore.fileMap[r.rxnId] = { ctrl: '', exp: '', included: true };
        gStore.fileMap[r.rxnId].ctrl = '';
        gStore.fileMap[r.rxnId].exp = '';
      });
      persist(false);
      haptic('warn');
      showToast(`已清空${activeGrpLabel ? ` ${activeGrpLabel} 段` : '当前'}的 .ab1 匹配选择`);
      renderStep5(root, ctx);
    };

    const btnClrOut = document.getElementById('btnClearS5Outcomes');
    if (btnClrOut) btnClrOut.onclick = () => {
      pushUndo();
      const inclSet = new Set(((groups.length >= 2 && includedReactions.length) ? includedReactions : plan.reactions).map(r => r.rxnId));
      // Clear ALL rows in current group's gOutcomes (including any stale excluded rows)
      plan.reactions.forEach(r => {
        if (gOutcomes[r.rxnId]) {
          gOutcomes[r.rxnId].ko = '';
          gOutcomes[r.rxnId].koScore = '';
          gOutcomes[r.rxnId].ki = '';
          gOutcomes[r.rxnId].r2 = '';
          gOutcomes[r.rxnId].note = '';
        }
        // Only clear main state.outcomes for rows belonging to this group so other segments are untouched
        if (inclSet.has(r.rxnId) && state.outcomes[r.rxnId]) {
          state.outcomes[r.rxnId].ko = '';
          state.outcomes[r.rxnId].koScore = '';
          state.outcomes[r.rxnId].ki = '';
          state.outcomes[r.rxnId].r2 = '';
          state.outcomes[r.rxnId].note = '';
        }
      });
      persist(false);
      haptic('warn');
      showToast(`已清空${activeGrpLabel ? ` ${activeGrpLabel} 段` : '当前'}的编辑效率结果（可撤销）`);
      renderStep5(root, ctx);
    };

    const inIceUrl = document.getElementById('inGroupIceUrl');
    if (inIceUrl) inIceUrl.onchange = () => {
      gStore.iceUrl = inIceUrl.value.trim();
      E.saveStore(store);
      renderStep5(root, ctx);
    };

    // Chromatogram viewer controls + SnapGene-style left vertical slider + canvas drag zoom
    const updateYScaleBtn = () => {
      const label = `${viewerYScale.toFixed(1)}×`;
      const b = document.getElementById('btnYReset');
      if (b) b.textContent = label;
      const badge = document.getElementById('btnChromYBadge');
      if (badge) badge.textContent = label;
      const rng = document.getElementById('rngChromY');
      if (rng && Math.abs(parseFloat(rng.value) - viewerYScale) > 0.01) rng.value = viewerYScale.toFixed(1);
    };
    const redrawChrom = () => {
      const r = plan.reactions.find(x => x.rxnId === selectedViewerRxnId);
      if (!r) return;
      const sg = E.findById(store.reagents.sgrnas, r.sgrnaId);
      const fm = gStore.fileMap[r.rxnId] || {};
      const ctrlName = fm.ctrl || gStore.defaultCtrlFile || '';
      drawDualChromatogram(
        document.getElementById('ab1ChromCanvas'),
        ctrlName ? ab1Files.get(ctrlName) : null,
        fm.exp ? ab1Files.get(fm.exp) : null,
        sg?.seq || '',
        isDark
      );
      updateYScaleBtn();
    };

    const setYScale = v => {
      viewerYScale = Math.max(0.4, Math.min(5.0, Math.round(v * 10) / 10));
      redrawChrom();
    };

    document.getElementById('selViewerSample').onchange = e => {
      selectedViewerRxnId = e.target.value;
      viewerCenterOffset = 0;
      redrawChrom();
    };
    document.getElementById('btnPanLeft').onclick = () => { viewerCenterOffset -= 20; redrawChrom(); };
    document.getElementById('btnPanRight').onclick = () => { viewerCenterOffset += 20; redrawChrom(); };
    document.getElementById('btnPanReset').onclick = () => { viewerCenterOffset = 0; redrawChrom(); };
    document.getElementById('btnYDown').onclick = () => setYScale(viewerYScale - 0.2);
    document.getElementById('btnYUp').onclick = () => setYScale(viewerYScale + 0.2);
    document.getElementById('btnYReset').onclick = () => setYScale(1.0);
    const rngChromY = document.getElementById('rngChromY');
    if (rngChromY) rngChromY.oninput = e => setYScale(parseFloat(e.target.value));
    const btnChromYBadge = document.getElementById('btnChromYBadge');
    if (btnChromYBadge) btnChromYBadge.onclick = () => setYScale(1.0);

    // Drag up/down directly on canvas to scale peak height
    const chromCanvas = document.getElementById('ab1ChromCanvas');
    if (chromCanvas) {
      let draggingY = false, startY = 0, startScale = 1.0;
      chromCanvas.addEventListener('pointerdown', e => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        draggingY = true;
        startY = e.clientY;
        startScale = viewerYScale;
        chromCanvas.setPointerCapture(e.pointerId);
      });
      chromCanvas.addEventListener('pointermove', e => {
        if (!draggingY) return;
        const dy = startY - e.clientY; // drag up -> taller peaks
        viewerYScale = Math.max(0.4, Math.min(5.0, startScale * Math.exp(dy * 0.008)));
        redrawChrom();
      });
      const stopDrag = e => {
        if (!draggingY) return;
        draggingY = false;
        try { chromCanvas.releasePointerCapture(e.pointerId); } catch (err) {}
      };
      chromCanvas.addEventListener('pointerup', stopDrag);
      chromCanvas.addEventListener('pointercancel', stopDrag);
    }

    document.getElementById('btnExportChromPng').onclick = () => {
      const c = document.getElementById('ab1ChromCanvas');
      if (!c) return;
      const a = document.createElement('a');
      a.href = c.toDataURL('image/png');
      a.download = `sanger_trace_${toIceAscii(selectedViewerRxnId, 'sample', 40)}.png`;
      a.click();
      showToast('已导出 2× Sanger 峰图 PNG');
    };

    // ICE paste & CSV import (only present in single-segment mode)
    const pasteEl = document.getElementById('icePasteArea');
    if (pasteEl) pasteEl.oninput = () => { pasteBuffer = pasteEl.value; };
    const btnClearPaste = document.getElementById('btnClearPaste');
    if (btnClearPaste && pasteEl) btnClearPaste.onclick = () => { pasteBuffer = ''; pasteEl.value = ''; };

    const applyParsedResults = (items) => {
      if (!items.length) { haptic('warn'); showToast('未识别到有效效率数据，请确认复制了 ICE 结果表'); return; }
      pushUndo();
      let matchedCount = 0;
      const unmatched = [];
      const isMulti = groups.length >= 2 && includedReactions.length > 0;
      const poolRxns = isMulti ? includedReactions : plan.reactions;
      const inclSet = new Set(poolRxns.map(r => r.rxnId));

      // Purge any stale values in excluded (greyed-out) rows of this segment's gOutcomes
      if (isMulti) {
        plan.reactions.forEach(r => {
          if (!inclSet.has(r.rxnId) && gOutcomes[r.rxnId]) {
            delete gOutcomes[r.rxnId];
          }
        });
      }

      items.forEach((it, idx) => {
        // In multi-group mode, strictly match only rows belonging to the active segment
        let rxn = isMulti ? matchReaction(it.sample, poolRxns) : (matchReaction(it.sample, poolRxns) || matchReaction(it.sample, plan.reactions));
        if (!rxn && items.length === poolRxns.length && items.every(x => !matchReaction(x.sample, poolRxns))) {
          rxn = poolRxns[idx];
        }
        if (!rxn) { unmatched.push(it.sample); return; }
        if (!gOutcomes[rxn.rxnId]) gOutcomes[rxn.rxnId] = {};
        if (!state.outcomes[rxn.rxnId]) state.outcomes[rxn.rxnId] = {};
        const targets = [gOutcomes[rxn.rxnId], state.outcomes[rxn.rxnId]];
        targets.forEach(o => {
          // Overwrite all 4 ICE metrics cleanly so stale numbers from previous pastes never linger
          o.ko = it.indel;
          o.koScore = it.koScore;
          o.ki = rxn.editType === 'KI' ? it.ki : '';
          o.r2 = it.r2;
          if (it.status && !o.note) o.note = it.status;
        });
        matchedCount++;
      });
      if (matchedCount > 0) pasteBuffer = '';
      persist(false);
      haptic('success');
      showToast(`已成功回填 ${activeGrpLabel ? `${activeGrpLabel} 段 ` : ''}${matchedCount} 个样本${unmatched.length ? `（${unmatched.length} 行未匹配：${unmatched.slice(0, 2).join('、')}）` : ''}`, true);
      renderStep5(root, ctx);
    };

    const btnParsePaste = document.getElementById('btnParseIcePaste');
    if (btnParsePaste && pasteEl) btnParsePaste.onclick = () => {
      const items = parseIceResultsText(pasteEl.value);
      applyParsedResults(items);
    };

    const csvIn = document.getElementById('iceCsvInput');
    const btnImpCsv = document.getElementById('btnImportIceCsv');
    if (btnImpCsv && csvIn) btnImpCsv.onclick = () => csvIn.click();
    if (csvIn) csvIn.onchange = async e => {
      const f = e.target.files[0]; if (!f) return; e.target.value = '';
      const txt = await f.text();
      pasteBuffer = txt;
      if (pasteEl) pasteEl.value = txt;
      applyParsedResults(parseIceResultsText(txt));
    };

    // Import EditCo ICE "Download Analysis Data" .zip (metrics + full 4-tab archive + auto-fill table)
    const importIceZipFile = async (f) => {
      if (!f) return;
      if (!global.NeonIceViewer || typeof global.NeonIceViewer.parseIceResultZip !== 'function') {
        showToast('ICE 详情解析模块未加载，请刷新页面重试');
        return;
      }
      try {
        const buf = await f.arrayBuffer();
        const parsed = await global.NeonIceViewer.parseIceResultZip(new Uint8Array(buf));
        const list = parsed.samples || [];
        if (!list.length) {
          haptic('warn');
          showToast('压缩包中未识别到 EditCo ICE 结果文件（请确认是 ICE 右下角 Download Analysis Data 下载的 .zip）');
          return;
        }
        pushUndo();
        const isMulti = groups.length >= 2 && includedReactions.length > 0;
        const poolRxns = isMulti ? includedReactions : plan.reactions;
        let matchedCount = 0;
        const unmatched = [];
        list.forEach((item, idx) => {
          const d = (item && item.detail && typeof item.detail === 'object') ? item.detail : item;
          const sName = item?.sample || d?.sample || '';
          let rxn = isMulti ? matchReaction(sName, poolRxns) : (matchReaction(sName, poolRxns) || matchReaction(sName, plan.reactions));
          if (!rxn && list.length === poolRxns.length && list.every(x => !matchReaction(x?.sample || x?.detail?.sample || '', poolRxns))) {
            rxn = poolRxns[idx];
          }
          if (!rxn) { unmatched.push(sName); return; }
          gDetails[rxn.rxnId] = d;
          if (!gOutcomes[rxn.rxnId]) gOutcomes[rxn.rxnId] = {};
          if (!state.outcomes[rxn.rxnId]) state.outcomes[rxn.rxnId] = {};
          [gOutcomes[rxn.rxnId], state.outcomes[rxn.rxnId]].forEach(o => {
            if (d.indel !== '' && d.indel != null) o.ko = String(d.indel);
            if (d.koScore !== '' && d.koScore != null) o.koScore = String(d.koScore);
            o.ki = rxn.editType === 'KI' ? (d.ki !== '' && d.ki != null ? String(d.ki) : '') : '';
            if (d.r2 !== '' && d.r2 != null) o.r2 = String(d.r2);
            if (d.notes && !o.note) o.note = d.notes;
          });
          matchedCount++;
        });
        persist(false);
        haptic('success');
        showToast(`已导入 ICE 详情包：自动回填并存档 ${matchedCount} 个样本（含 4-Tab 图谱与柱状图）${unmatched.length ? `；${unmatched.length} 个未匹配：${unmatched.slice(0, 2).join('、')}` : ''}`, true);
        renderStep5(root, ctx);
      } catch (err) {
        haptic('warn');
        showToast(`ICE 详情包解析失败：${err.message || err}`);
      }
    };

    const zipIn = document.getElementById('iceZipInput');
    const btnImpZip = document.getElementById('btnImportIceZip');
    if (btnImpZip && zipIn) btnImpZip.onclick = () => zipIn.click();
    if (zipIn) zipIn.onchange = async e => {
      const f = e.target.files[0]; if (!f) return; e.target.value = '';
      await importIceZipFile(f);
    };

    // Drag-and-drop .zip or .csv/.tsv/.txt directly onto the paste box
    const iceDropBox = document.getElementById('iceDropBox');
    if (iceDropBox) {
      let dragDepth = 0;
      iceDropBox.ondragenter = e => {
        if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) {
          e.preventDefault(); dragDepth++; iceDropBox.classList.add('drag-over');
        }
      };
      iceDropBox.ondragover = e => {
        if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) {
          e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; iceDropBox.classList.add('drag-over');
        }
      };
      iceDropBox.ondragleave = () => {
        dragDepth = Math.max(0, dragDepth - 1);
        if (dragDepth === 0) iceDropBox.classList.remove('drag-over');
      };
      iceDropBox.ondrop = async e => {
        const files = Array.from(e.dataTransfer?.files || []);
        if (!files.length) return;
        e.preventDefault();
        dragDepth = 0;
        iceDropBox.classList.remove('drag-over');
        const zipFile = files.find(x => /\.zip$/i.test(x.name));
        if (zipFile) { await importIceZipFile(zipFile); return; }
        const txtFile = files.find(x => /\.(csv|tsv|txt)$/i.test(x.name));
        if (txtFile) {
          const txt = await txtFile.text();
          pasteBuffer = txt;
          if (pasteEl) pasteEl.value = txt;
          applyParsedResults(parseIceResultsText(txt));
          return;
        }
        haptic('warn');
        showToast('请拖入 EditCo ICE 详情包 (.zip) 或结果表格 (.csv / .tsv)');
      };
    }

    // Open in-app 4-Tab ICE Detail Modal
    root.querySelectorAll('[data-open-ice-detail]').forEach(btn => {
      btn.onclick = () => {
        if (!global.NeonIceViewer || typeof global.NeonIceViewer.openIceDetailModal !== 'function') return;
        const targetId = btn.dataset.openIceDetail;
        const items = [];
        plan.reactions.forEach(r => {
          const info = getRowDetail(r.rxnId);
          if (!info.detail) return;
          items.push({
            rxnId: r.rxnId,
            wellKey: r.wellKey,
            label: r.label,
            segLabel: info.segLabel,
            sgrnaName: r.sgrnaName,
            donorName: r.editType === 'KI' ? r.donorName : '',
            detail: info.detail
          });
        });
        const initialIndex = Math.max(0, items.findIndex(it => it.rxnId === targetId));
        haptic('selection');
        global.NeonIceViewer.openIceDetailModal({ items, initialIndex, isDark, openModal, closeModal, haptic, showToast });
      };
    });

    // Export standalone self-contained interactive HTML report (with clickable anchors & print-to-PDF CSS)
    const btnExpHtml = document.getElementById('btnExportHtmlReport');
    if (btnExpHtml) btnExpHtml.onclick = async () => {
      if (!global.NeonIceViewer || typeof global.NeonIceViewer.buildIceHtmlReport !== 'function') return;
      const rows = plan.reactions.map(r => {
        const sg = E.findById(store.reagents.sgrnas, r.sgrnaId);
        const mergedInfo = isSummaryView ? getMergedOutcome(r.rxnId) : null;
        const o = isSummaryView ? mergedInfo.outcome : getRowOutcome(r.rxnId);
        const dInfo = getRowDetail(r.rxnId);
        return {
          rxnId: r.rxnId,
          wellKey: r.wellKey,
          label: r.label,
          editType: r.editType,
          segLabel: isSummaryView ? (mergedInfo.sourceLabel || dInfo.segLabel) : (activeGrpLabel || dInfo.segLabel),
          sgrnaName: r.sgrnaName,
          sgrnaSeq: sg?.seq || '',
          donorName: r.editType === 'KI' ? r.donorName : '',
          ko: o.ko != null ? o.ko : '',
          koScore: o.koScore != null ? o.koScore : '',
          ki: r.editType === 'KI' && o.ki != null ? o.ki : '',
          r2: o.r2 != null ? o.r2 : '',
          detail: dInfo.detail || null
        };
      });
      const html = global.NeonIceViewer.buildIceHtmlReport({
        projectName: state.projectName || 'CRISPR RNP Editing Report',
        operatorName: store.operatorName || '',
        ampGroups,
        rows
      });
      const fname = `${getIceBaseSlug(isSummaryView ? '' : activeGrp)}_ice_report.html`;
      let res = null;
      if (global.NeonExporters && typeof global.NeonExporters.triggerDownload === 'function') {
        res = await global.NeonExporters.triggerDownload(fname, html, 'text/html;charset=utf-8');
      } else {
        triggerBlobDownload(strToUtf8(html), fname, 'text/html;charset=utf-8');
      }
      haptic('success');
      showToast(res && res.savedToDir ? `已保存 ${fname} 至目录「${res.savedToDir}」` : `已导出交互式离线报告 ${fname}（含目录超链接与打印 PDF 样式）`);
    };

    const getChartOutcomes = () => {
      const map = {};
      plan.reactions.forEach(r => { map[r.rxnId] = getRowOutcome(r.rxnId); });
      return map;
    };
    const redrawChart = () => drawEfficiencyBarChart(document.getElementById('s5ChartCanvas'), plan, getChartOutcomes(), isDark);

    root.querySelectorAll('[data-s5-out]').forEach(el => {
      el.onchange = () => {
        const id = el.dataset.s5Out, k = el.dataset.k, vStr = el.value.trim();
        if (!state.outcomes[id]) state.outcomes[id] = {};
        state.outcomes[id][k] = vStr;
        if (isSummaryView) {
          const m = getMergedOutcome(id);
          const targetGo = m.sourceKey ? getGroupOutcomes(state, m.sourceKey) : gOutcomes;
          if (!targetGo[id]) targetGo[id] = {};
          targetGo[id][k] = vStr;
        } else {
          if (!gOutcomes[id]) gOutcomes[id] = {};
          gOutcomes[id][k] = vStr;
        }
        E.saveStore(store);
        if (k === 'r2') {
          const td = el.closest('td'), v = vStr !== '' && Number.isFinite(Number(vStr)) ? Number(vStr) : null;
          td.classList.toggle('ex-bad', v !== null && v < 0.8);
          td.classList.toggle('ex-ok', v !== null && v >= 0.8);
        }
        redrawChart();
      };
    });

    document.getElementById('btnExportChartPng').onclick = () => {
      const c = document.getElementById('s5ChartCanvas');
      if (!c) return;
      const a = document.createElement('a');
      a.href = c.toDataURL('image/png');
      a.download = `${getIceBaseSlug()}_editing_efficiency.png`;
      a.click();
      haptic('success');
      showToast('已导出 2× 高清编辑效率柱状图 PNG');
    };

    initExcelColResize(document.getElementById('s5MapTable'), 's5_map');
    initExcelColResize(document.getElementById('s5OutcomeTable'), 's5_out');

    requestAnimationFrame(() => { redrawChrom(); redrawChart(); });
  }

  global.NeonAnalysis = {
    renderStep5,
    buildXlsx,
    buildZip,
    parseAb1,
    parseIceResultsText,
    toIceAscii,
    trimDonorAgainstWt,
    detectPrefixGroups,
    extractOrderNum,
    extractWellToken,
    matchSinglePool,
    extractDroppedAb1Files,
    formatTubeCode,
    TUBE_NAMING_PRESETS,
    OUTCOME_COL_DEFS,
    loadOutcomeCols,
    saveOutcomeCols,
    renderColVisHtml,
    bindColVisMenu,
    syncOutcomeToGroups
  };
})(window);

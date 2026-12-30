/* Neon™ NxT CRISPR RNP Workbench — EditCo ICE Result ZIP Parser, 4-Tab Detail Viewer & Offline HTML Report Exporter (Zero-Build) */
(function (global) {
  'use strict';

  // ==================== 1. PURE-JS ZIP READER (STORE + DEFLATE) ====================
  async function inflateRawBytes(compressed) {
    if (typeof DecompressionStream === 'function') {
      const ds = new DecompressionStream('deflate-raw');
      const writer = ds.writable.getWriter();
      writer.write(compressed);
      writer.close();
      const chunks = [];
      const reader = ds.readable.getReader();
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        total += value.length;
      }
      const out = new Uint8Array(total);
      let pos = 0;
      for (const c of chunks) { out.set(c, pos); pos += c.length; }
      return out;
    }
    throw new Error('当前浏览器不支持原生 DecompressionStream，请升级至 Chrome 80+ / Safari 16.4+ / Edge 80+');
  }

  async function parseZipBytes(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let eocdPos = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65558); i--) {
      if (view.getUint32(i, true) === 0x06054b50) { eocdPos = i; break; }
    }
    if (eocdPos < 0) throw new Error('无效的 ZIP 文件（未找到 EOCD 目录尾）');

    const totalEntries = view.getUint16(eocdPos + 10, true);
    const cdOffset = view.getUint32(eocdPos + 16, true);
    const td = new TextDecoder('utf-8');
    const entries = new Map();

    let ptr = cdOffset;
    for (let i = 0; i < totalEntries; i++) {
      if (ptr + 46 > u8.length || view.getUint32(ptr, true) !== 0x02014b50) break;
      const compMethod = view.getUint16(ptr + 10, true);
      const compSize = view.getUint32(ptr + 20, true);
      const nameLen = view.getUint16(ptr + 28, true);
      const extraLen = view.getUint16(ptr + 30, true);
      const commentLen = view.getUint16(ptr + 32, true);
      const localOffset = view.getUint32(ptr + 42, true);
      const name = td.decode(u8.subarray(ptr + 46, ptr + 46 + nameLen));
      ptr += 46 + nameLen + extraLen + commentLen;

      if (name.endsWith('/') || name.includes('__MACOSX') || name.split('/').pop().startsWith('.')) continue;

      if (localOffset + 30 > u8.length || view.getUint32(localOffset, true) !== 0x04034b50) continue;
      const lNameLen = view.getUint16(localOffset + 26, true);
      const lExtraLen = view.getUint16(localOffset + 28, true);
      const dataStart = localOffset + 30 + lNameLen + lExtraLen;
      const rawSlice = u8.subarray(dataStart, dataStart + compSize);

      entries.set(name, {
        name,
        compMethod,
        rawSlice,
        async getBytes() {
          if (compMethod === 0) return rawSlice;
          if (compMethod === 8) return inflateRawBytes(rawSlice);
          throw new Error(`不支持的 ZIP 压缩方式: ${compMethod}`);
        },
        async getText() {
          const b = await this.getBytes();
          return td.decode(b);
        }
      });
    }
    return entries;
  }

  // ==================== 2. EDITCO ICE ZIP PARSER & COMPACTOR ====================
  function parseCsvRows(text) {
    const rows = [];
    let row = [], cell = '', inQ = false;
    const s = String(text || '');
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (inQ) {
        if (ch === '"') {
          if (s[i + 1] === '"') { cell += '"'; i++; }
          else inQ = false;
        } else cell += ch;
      } else {
        if (ch === '"') inQ = true;
        else if (ch === ',') { row.push(cell); cell = ''; }
        else if (ch === '\n' || ch === '\r') {
          if (ch === '\r' && s[i + 1] === '\n') i++;
          row.push(cell);
          if (row.some(x => x.trim() !== '')) rows.push(row);
          row = []; cell = '';
        } else cell += ch;
      }
    }
    if (cell.length || row.length) {
      row.push(cell);
      if (row.some(x => x.trim() !== '')) rows.push(row);
    }
    return rows;
  }

  function compactTraceSide(sideObj) {
    if (!sideObj || !Array.isArray(sideObj.trace_data) || !sideObj.trace_data.length) return null;
    const td = sideObj.trace_data;
    const A = [], C = [], G = [], T = [], calls = [];
    for (let i = 0; i < td.length; i++) {
      const p = td[i];
      A.push(Math.round(Number(p.A) || 0));
      C.push(Math.round(Number(p.C) || 0));
      G.push(Math.round(Number(p.G) || 0));
      T.push(Math.round(Number(p.T) || 0));
      if (p.basecall) calls.push([i, String(p.basecall), Number(p.basecall_bp_coord) || 0]);
    }
    const out = {
      A, C, G, T, calls,
      cutsite: sideObj.cutsite != null ? Number(sideObj.cutsite) : null
    };
    if (sideObj.guide_start != null) out.guideStart = Number(sideObj.guide_start);
    if (sideObj.guide_end != null) out.guideEnd = Number(sideObj.guide_end);
    if (sideObj.pam_start != null) out.pamStart = Number(sideObj.pam_start);
    if (sideObj.pam_end != null) out.pamEnd = Number(sideObj.pam_end);
    return out;
  }

  function revComp(seq) {
    const map = { A: 'T', T: 'A', C: 'G', G: 'C', N: 'N' };
    return String(seq || '').toUpperCase().split('').reverse().map(b => map[b] || b).join('');
  }

  function extractPamFromTrace(ctrlCompact, guideSeq) {
    if (!ctrlCompact || !Array.isArray(ctrlCompact.calls) || !ctrlCompact.calls.length) return '';
    const fullSeq = ctrlCompact.calls.map(c => c[1]).join('').toUpperCase();
    const g = String(guideSeq || '').replace(/[^ACGTNacgtn]/g, '').toUpperCase();
    if (g.length >= 15) {
      const fwdIdx = fullSeq.indexOf(g);
      if (fwdIdx >= 0 && fwdIdx + g.length + 3 <= fullSeq.length) {
        return fullSeq.slice(fwdIdx + g.length, fwdIdx + g.length + 3);
      }
      const rcG = revComp(g);
      const revIdx = fullSeq.indexOf(rcG);
      if (revIdx >= 3) {
        return revComp(fullSeq.slice(revIdx - 3, revIdx));
      }
    }
    if (ctrlCompact.pamStart == null || ctrlCompact.pamEnd == null) return '';
    const lo = Math.min(ctrlCompact.pamStart, ctrlCompact.pamEnd);
    const hi = Math.max(ctrlCompact.pamStart, ctrlCompact.pamEnd);
    const bases = ctrlCompact.calls
      .filter(c => c[0] >= lo && c[0] <= hi)
      .map(c => c[1]).join('').toUpperCase();
    if (!bases) return '';
    const isRev = ctrlCompact.guideStart != null && ctrlCompact.pamStart < ctrlCompact.guideStart;
    return isRev ? revComp(bases).slice(0, 3) : bases.slice(0, 3);
  }

  function compactPlot(plotObj) {
    if (!plotObj || typeof plotObj !== 'object') return null;
    const outcomes = {};
    if (plotObj.editing_outcomes && typeof plotObj.editing_outcomes === 'object') {
      Object.entries(plotObj.editing_outcomes).forEach(([k, v]) => {
        const n = Number(v);
        if (Number.isFinite(n) && n !== 0) outcomes[k] = Math.round(n * 100) / 100;
      });
    }
    const dp = plotObj.discord_plot || null;
    let discord = null;
    if (dp && Array.isArray(dp.bp) && dp.bp.length) {
      discord = {
        bp: dp.bp,
        ctrl: (dp.control_discord || []).map(v => Math.round((Number(v) || 0) * 1000) / 1000),
        edit: (dp.edited_discord || []).map(v => Math.round((Number(v) || 0) * 1000) / 1000),
        alnStart: dp.aln_start != null ? Number(dp.aln_start) : null,
        alnEnd: dp.aln_end != null ? Number(dp.aln_end) : null,
        infStart: dp.inf_start != null ? Number(dp.inf_start) : null,
        infEnd: dp.inf_end != null ? Number(dp.inf_end) : null,
        cutsite: Array.isArray(dp.guide_targets) && dp.guide_targets[0] ? Number(dp.guide_targets[0].ctrl_cutsite) : null
      };
    }
    return {
      outcomes,
      hdrPct: plotObj.hdr_percentage != null && Number.isFinite(Number(plotObj.hdr_percentage)) ? Number(plotObj.hdr_percentage) : null,
      rSq: plotObj.r_sq != null && Number.isFinite(Number(plotObj.r_sq)) ? Number(plotObj.r_sq) : null,
      discord
    };
  }

  function compactContribs(contribsObj) {
    if (!contribsObj || !Array.isArray(contribsObj.contribs_list)) return [];
    return contribsObj.contribs_list
      .map(item => ({
        ab: Number(item.rel_abundance) || 0,
        seq: String(item.human_readable || ''),
        indel: item.indel && item.indel.total !== undefined ? item.indel.total : 0,
        wt: !!item.wt
      }))
      .sort((a, b) => b.ab - a.ab);
  }

  async function parseIceResultZip(bytes) {
    const entries = await parseZipBytes(bytes);
    let batchId = '';
    const summaryMap = new Map();

    // 1) Parse summary_*.csv
    for (const [name, entry] of entries) {
      const base = name.split('/').pop();
      const m = base.match(/^summary_([A-Za-z0-9_-]+)\.csv$/i);
      if (m || base.toLowerCase() === 'summary.csv') {
        if (m) batchId = m[1];
        const csvText = await entry.getText();
        const rows = parseCsvRows(csvText);
        if (rows.length >= 2) {
          const hdr = rows[0].map(h => h.trim().toLowerCase());
          const col = pats => hdr.findIndex(h => pats.some(p => h === p || h.includes(p)));
          const iLbl = Math.max(0, col(['label', 'sample']));
          const iIce = col(['ice']);
          const iKo = col(['ko-score', 'ko score', 'knockout']);
          const iKi = col(['ki-score', 'ki score', 'knock-in']);
          const iR2 = col(['r squared', 'r2', 'r²', 'model fit']);
          const iGuide = col(['guide sequences', 'guide']);
          const iCtrlQ = col(['control sample quality']);
          const iEditQ = col(['edit sample quality']);
          const iNotes = col(['notes']);
          const cleanVal = v => {
            const t = String(v == null ? '' : v).trim();
            if (!t || /^none$/i.test(t) || /^nan$/i.test(t)) return '';
            return t;
          };
          for (let r = 1; r < rows.length; r++) {
            const cols = rows[r];
            const label = cleanVal(cols[iLbl]);
            if (!label) continue;
            summaryMap.set(label, {
              sample: label,
              indel: iIce >= 0 ? cleanVal(cols[iIce]) : '',
              koScore: iKo >= 0 ? cleanVal(cols[iKo]) : '',
              ki: iKi >= 0 ? cleanVal(cols[iKi]) : '',
              r2: iR2 >= 0 ? cleanVal(cols[iR2]) : '',
              guide: iGuide >= 0 ? cleanVal(cols[iGuide]) : '',
              ctrlQ: iCtrlQ >= 0 ? cleanVal(cols[iCtrlQ]) : '',
              editQ: iEditQ >= 0 ? cleanVal(cols[iEditQ]) : '',
              notes: iNotes >= 0 ? cleanVal(cols[iNotes]) : ''
            });
          }
        }
        break;
      }
    }

    // 2) Group per-sample files under results/<sample>/
    const sampleBuckets = new Map();
    for (const [name, entry] of entries) {
      const m = name.match(/(?:^|\/)results\/([^/]+)\/([^/]+)$/i);
      if (!m) continue;
      const sampleName = m[1];
      const fileName = m[2].toLowerCase();
      if (!sampleBuckets.has(sampleName)) sampleBuckets.set(sampleName, {});
      sampleBuckets.get(sampleName)[fileName] = entry;
    }

    const allSampleNames = new Set([...summaryMap.keys(), ...sampleBuckets.keys()]);
    const samples = [];
    for (const sampleName of allSampleNames) {
      const sum = summaryMap.get(sampleName) || {
        sample: sampleName, indel: '', koScore: '', ki: '', r2: '', guide: '', ctrlQ: '', editQ: '', notes: ''
      };
      const files = sampleBuckets.get(sampleName) || {};
      const readJsonSafe = async (key) => {
        if (!files[key]) return null;
        try { return JSON.parse(await files[key].getText()); } catch (e) { return null; }
      };

      const [contribsRaw, donorRaw, plotRaw, traceRaw] = await Promise.all([
        readJsonSafe('contribs.json'),
        readJsonSafe('donor.json'),
        readJsonSafe('plot.json'),
        readJsonSafe('trace.json')
      ]);

      const contribs = compactContribs(contribsRaw);
      const donor = (donorRaw && donorRaw.control && donorRaw.edited)
        ? { ctrl: String(donorRaw.control), edit: String(donorRaw.edited) }
        : null;
      const plot = compactPlot(plotRaw);
      const trace = traceRaw ? {
        ctrl: compactTraceSide(traceRaw.ctrl_sample),
        edit: compactTraceSide(traceRaw.edited_sample)
      } : null;
      const pam = extractPamFromTrace(trace?.ctrl, sum.guide);

      samples.push({
        sample: sampleName,
        summary: sum,
        detail: {
          sample: sampleName,
          batchId,
          guide: sum.guide,
          pam,
          nuclease: 'spcas9',
          status: sum.notes && /fail|error/i.test(sum.notes) ? sum.notes : 'Succeeded',
          indel: sum.indel,
          koScore: sum.koScore,
          ki: sum.ki,
          r2: sum.r2,
          ctrlQ: sum.ctrlQ,
          editQ: sum.editQ,
          notes: sum.notes,
          contribs,
          donor,
          plot,
          trace,
          importedAt: new Date().toISOString().slice(0, 10)
        }
      });
    }

    return { batchId, samples };
  }

  // ==================== 3. VISUALIZATION RENDERERS (4 TABS) ====================
  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function formatSpacedSeq(seq) {
    return String(seq || '').toUpperCase().split('').join(' ');
  }

  function renderContributionsHtml(detail) {
    const list = Array.isArray(detail?.contribs) ? detail.contribs : [];
    if (!list.length) {
      return '<div class="ice-empty-box">该样本无 Contributions 序列贡献数据（可能分析未收敛或未包含 contribs.json）</div>';
    }
    const rowsHtml = list.map(row => {
      const pct = Math.round((Number(row.ab) || 0) * 1000) / 10;
      const pctStr = pct % 1 === 0 ? `${pct}%` : `${pct.toFixed(1)}%`;
      const isHdr = String(row.indel).toLowerCase() === 'hdr';
      const isWt = !!row.wt;
      const indelLbl = isHdr ? '' : (Number(row.indel) > 0 ? `+${row.indel}` : String(row.indel));

      const seqChars = String(row.seq || '').split('');
      const seqHtml = seqChars.map(ch => {
        if (ch === '|') return '<span class="ice-cut-sep" title="Cas9 预测切点"></span>';
        if (ch === '-') return '<span class="ice-base ice-base-del">-</span>';
        if (ch === 'n' || ch === 'N') return '<span class="ice-base ice-base-ins">N</span>';
        const isLower = ch >= 'a' && ch <= 'z';
        const u = ch.toUpperCase();
        if (isLower) {
          return `<span class="ice-base ice-base-hdr-mut" title="HDR 精准突变碱基 (${u})">${u}</span>`;
        }
        return `<span class="ice-base ice-base-${u}">${u}</span>`;
      }).join('');

      return `<tr class="${isHdr ? 'ice-hdr-row' : ''}${isWt ? ' ice-wt-row' : ''}">
        <td class="ice-c-flag">${isHdr ? '<span class="ice-hdr-pill">HDR</span>' : (isWt ? '<span class="ice-wt-plus" title="野生型 (Wild-Type)">+</span>' : '')}</td>
        <td class="ice-c-indel">${escHtml(indelLbl)}</td>
        <td class="ice-c-bar">
          <div class="ice-bar-track"><div class="ice-bar-fill${isHdr ? ' is-hdr' : ''}" style="width:${Math.max(2, Math.min(100, pct))}%"></div></div>
          <span class="ice-bar-pct">${pctStr}</span>
        </td>
        <td class="ice-c-seq"><div class="ice-seq-strip">${seqHtml}</div></td>
      </tr>`;
    }).join('');

    return `
      <div class="ice-sec-head">
        <span>RELATIVE CONTRIBUTION OF EACH SEQUENCE (NORMALIZED)</span>
        <span class="muted-num">共 ${list.length} 条推断序列 · 竖虚线为 Cas9 切点 · <code>+</code> 为 WT · 橙底碱基为 HDR 突变</span>
      </div>
      <div class="ice-contrib-wrap">
        <table class="ice-contrib-table">
          <thead>
            <tr>
              <th style="width:44px;"></th>
              <th style="width:48px;text-align:right;">INDEL</th>
              <th style="width:128px;">CONTRIBUTION</th>
              <th>SEQUENCE</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `;
  }

  function renderDonorAlignmentHtml(detail) {
    const d = detail?.donor;
    if (!d || !d.ctrl || !d.edit) {
      return '<div class="ice-empty-box">该样本为 KO 或未提供 Donor 序列，无 Donor Alignment 数据。</div>';
    }
    const ctrl = d.ctrl;
    const edit = d.edit;
    const len = Math.max(ctrl.length, edit.length);

    let firstDonorIdx = -1, lastDonorIdx = -1;
    const mismatchIdxs = [];
    for (let i = 0; i < len; i++) {
      const e = edit[i] || '-';
      const c = ctrl[i] || '-';
      if (e !== '-') {
        if (firstDonorIdx < 0) firstDonorIdx = i;
        lastDonorIdx = i;
        if (e.toUpperCase() !== c.toUpperCase()) mismatchIdxs.push(i);
      }
    }

    const colsHtml = [];
    const miniHtml = [];
    for (let i = 0; i < len; i++) {
      const c = (ctrl[i] || '-').toUpperCase();
      const e = (edit[i] || '-').toUpperCase();
      const isDonorBase = e !== '-';
      const isMismatch = isDonorBase && c !== '-' && e !== c;
      const tick = ((i + 1) % 4 === 0) ? String(i + 1) : '';
      const barCh = isDonorBase ? (isMismatch ? '·' : '|') : '';
      colsHtml.push(`<div class="ice-da-col${isMismatch ? ' is-mm' : ''}${isDonorBase ? ' has-donor' : ''}" data-pos="${i}">
        <span class="ice-da-tick">${tick}</span>
        <span class="ice-base ${isMismatch ? 'ice-base-hdr-mut' : (e === '-' ? 'ice-base-del' : `ice-base-${e}`)}">${e}</span>
        <span class="ice-da-link${isMismatch ? ' is-mm' : ''}">${barCh}</span>
        <span class="ice-base ${c === '-' ? 'ice-base-del' : `ice-base-${c}`}">${c}</span>
      </div>`);
      miniHtml.push(`<span class="ice-mini-seg${isDonorBase ? ' has-donor' : ''}${isMismatch ? ' is-mm' : ''}"></span>`);
    }

    const jumpPos = mismatchIdxs.length ? mismatchIdxs[0] : Math.max(0, firstDonorIdx);
    const pStart = firstDonorIdx >= 0 ? Math.max(0, firstDonorIdx - 12) : 0;
    const pEnd = lastDonorIdx >= 0 ? Math.min(len, lastDonorIdx + 13) : Math.min(len, 120);
    const printBlocks = [];
    for (let s = pStart; s < pEnd; s += 55) {
      const eIdx = Math.min(pEnd, s + 55);
      printBlocks.push(`<div class="ice-da-print-row"><div class="ice-da-print-lbl"><span>${s + 1}–${eIdx} bp</span><span>DONOR</span><span></span><span>CTRL</span></div><div class="ice-da-grid">${colsHtml.slice(s, eIdx).join('')}</div></div>`);
    }
    return `
      <div class="ice-sec-head">
        <span>ALIGNMENT OF DONOR TO CONTROL</span>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <span class="muted-num">全长 ${len} bp${firstDonorIdx >= 0 ? ` · Donor 覆盖 ${firstDonorIdx + 1}–${lastDonorIdx + 1} bp` : ''}${mismatchIdxs.length ? ` · 发现 <strong>${mismatchIdxs.length}</strong> 处 HDR 差异位点 (${mismatchIdxs.map(x => `${x + 1}bp`).join(', ')})` : ''}</span>
          ${firstDonorIdx >= 0 ? `<button type="button" class="btn btn-xs btn-secondary no-print" data-da-jump="${jumpPos}">🎯 定位到${mismatchIdxs.length ? '突变位点' : 'Donor 区域'}</button>` : ''}
        </div>
      </div>
      <div class="ice-da-shell">
        <div class="ice-da-labels">
          <div class="ice-da-lbl-tick">bp</div>
          <div class="ice-da-lbl">DONOR</div>
          <div class="ice-da-lbl-link"></div>
          <div class="ice-da-lbl">CONTROL</div>
        </div>
        <div class="ice-da-scroller" data-initial-jump="${jumpPos}">
          <div class="ice-da-grid">${colsHtml.join('')}</div>
        </div>
      </div>
      <div class="ice-da-print-box">${printBlocks.join('')}</div>
      <div class="ice-da-minimap" title="点击或拖动快速跳转到对应序列位置">
        <div class="ice-mini-bars">${miniHtml.join('')}</div>
        <div class="ice-mini-viewport"></div>
      </div>
      <div class="ice-da-legend muted-num">竖线 <code>|</code> 表示 Donor 与 Control 碱基一致；橙色高亮与缺失竖线处即为预期的 HDR 点突变/插入位点。</div>
    `;
  }

  function bindDonorAlignmentScroller(container) {
    const scroller = container.querySelector('.ice-da-scroller');
    const minimap = container.querySelector('.ice-da-minimap');
    const vp = container.querySelector('.ice-mini-viewport');
    if (!scroller) return;

    const updateViewport = () => {
      if (!minimap || !vp) return;
      const total = Math.max(1, scroller.scrollWidth);
      const vis = scroller.clientWidth;
      const leftPct = (scroller.scrollLeft / total) * 100;
      const wPct = Math.min(100, (vis / total) * 100);
      vp.style.left = `${leftPct}%`;
      vp.style.width = `${Math.max(4, wPct)}%`;
    };

    const jumpToPos = (pos) => {
      const col = scroller.querySelector(`.ice-da-col[data-pos="${pos}"]`);
      if (col) {
        scroller.scrollLeft = Math.max(0, col.offsetLeft - scroller.clientWidth * 0.42);
      }
      updateViewport();
    };

    scroller.addEventListener('scroll', updateViewport);
    if (minimap) {
      minimap.addEventListener('click', e => {
        const rect = minimap.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        scroller.scrollLeft = Math.max(0, ratio * scroller.scrollWidth - scroller.clientWidth / 2);
        updateViewport();
      });
    }
    container.querySelectorAll('[data-da-jump]').forEach(btn => {
      btn.onclick = () => jumpToPos(Number(btn.dataset.daJump) || 0);
    });

    const initPos = Number(scroller.dataset.initialJump);
    requestAnimationFrame(() => {
      if (Number.isFinite(initPos) && initPos > 0) jumpToPos(initPos);
      else updateViewport();
    });
  }

  function drawIndelDistCanvas(canvas, plot, isDark) {
    if (!canvas || !plot) return;
    const dpr = Math.max(2, window.devicePixelRatio || 2);
    const cssW = Math.max(360, canvas.parentElement?.clientWidth || 440);
    const cssH = 260;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;

    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.fillStyle = isDark ? '#162032' : '#ffffff';
    ctx.fillRect(0, 0, cssW, cssH);

    const outcomes = plot.outcomes || {};
    const hdr = plot.hdrPct != null ? Number(plot.hdrPct) : null;
    const minK = -30, maxK = 15;
    let maxVal = Math.max(10, hdr || 0);
    Object.entries(outcomes).forEach(([k, v]) => {
      const n = Number(v);
      if (Number.isFinite(n) && n > maxVal) maxVal = n;
    });
    const yMax = Math.ceil((maxVal * 1.15) / 5) * 5;

    const padL = 44, padR = 16, padT = 24, padB = 42;
    const hasHdr = hdr !== null;
    const hdrZoneW = hasHdr ? 56 : 0;
    const plotW = cssW - padL - padR - hdrZoneW;
    const plotH = cssH - padT - padB;

    ctx.strokeStyle = isDark ? '#334155' : '#e2e8f0';
    ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
    ctx.font = '10.5px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'right';
    const steps = 5;
    for (let i = 0; i <= steps; i++) {
      const val = Math.round((yMax / steps) * i);
      const y = padT + plotH - (val / yMax) * plotH;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(cssW - padR, y);
      ctx.stroke();
      ctx.fillText(`${val}%`, padL - 6, y + 3.5);
    }

    const span = maxK - minK + 1;
    const slotW = plotW / span;
    const barW = Math.max(3, Math.min(10, slotW * 0.72));

    for (let k = minK; k <= maxK; k++) {
      const val = Number(outcomes[String(k)]) || 0;
      const cx = padL + (k - minK + 0.5) * slotW;
      if (val > 0) {
        const h = (val / yMax) * plotH;
        const y = padT + plotH - h;
        ctx.fillStyle = k === 0
          ? (isDark ? '#64748b' : '#94a3b8')
          : (isDark ? '#2b8fd6' : '#0072B2');
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(cx - barW / 2, y, barW, h, [2, 2, 0, 0]);
        else ctx.rect(cx - barW / 2, y, barW, h);
        ctx.fill();
        if (val >= 5) {
          ctx.fillStyle = isDark ? '#e2e8f0' : '#334155';
          ctx.font = '700 9px -apple-system, BlinkMacSystemFont, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(`${Math.round(val)}`, cx, Math.max(padT + 9, y - 3));
        }
      }
      if (k % 5 === 0) {
        ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
        ctx.font = '10px -apple-system, BlinkMacSystemFont, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(String(k), cx, padT + plotH + 15);
      }
    }

    if (hasHdr) {
      const hx = padL + plotW + hdrZoneW / 2 + 4;
      const hBarW = Math.max(10, barW * 1.4);
      if (hdr > 0) {
        const h = (hdr / yMax) * plotH;
        const y = padT + plotH - h;
        ctx.fillStyle = isDark ? '#10b981' : '#009E73';
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(hx - hBarW / 2, y, hBarW, h, [3, 3, 0, 0]);
        else ctx.rect(hx - hBarW / 2, y, hBarW, h);
        ctx.fill();
        ctx.fillStyle = isDark ? '#10b981' : '#007a5a';
        ctx.font = '700 10px -apple-system, BlinkMacSystemFont, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`${Math.round(hdr)}%`, hx, Math.max(padT + 10, y - 4));
      }
      ctx.fillStyle = isDark ? '#10b981' : '#007a5a';
      ctx.font = '700 10.5px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('HDR', hx, padT + plotH + 15);
    }

    ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
    ctx.font = '600 10.5px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('INDEL SIZE (bp)  ·  灰=WT(0)  蓝=Indel  绿=HDR', padL + plotW / 2, cssH - 8);
  }

  function drawDiscordCanvas(canvas, plot, isDark) {
    if (!canvas || !plot || !plot.discord) return;
    const d = plot.discord;
    const dpr = Math.max(2, window.devicePixelRatio || 2);
    const cssW = Math.max(360, canvas.parentElement?.clientWidth || 440);
    const cssH = 260;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;

    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.fillStyle = isDark ? '#162032' : '#ffffff';
    ctx.fillRect(0, 0, cssW, cssH);

    const padL = 42, padR = 16, padT = 24, padB = 42;
    const plotW = cssW - padL - padR;
    const plotH = cssH - padT - padB;
    const maxBp = Math.max(1, d.bp[d.bp.length - 1] || d.bp.length);
    const xOf = bp => padL + (bp / maxBp) * plotW;
    const yOf = v => padT + plotH - Math.max(0, Math.min(1, v)) * plotH;

    if (d.alnStart != null && d.alnEnd != null) {
      const x1 = xOf(d.alnStart), x2 = xOf(d.alnEnd);
      ctx.fillStyle = isDark ? 'rgba(244,63,94,0.10)' : 'rgba(244,63,94,0.08)';
      ctx.fillRect(x1, padT, Math.max(1, x2 - x1), plotH);
      ctx.strokeStyle = isDark ? 'rgba(244,63,94,0.45)' : 'rgba(244,63,94,0.35)';
      ctx.beginPath(); ctx.moveTo(x1, padT); ctx.lineTo(x1, padT + plotH); ctx.stroke();
    }
    if (d.infStart != null && d.infEnd != null) {
      const x1 = xOf(d.infStart), x2 = xOf(d.infEnd);
      ctx.fillStyle = isDark ? 'rgba(245,158,11,0.10)' : 'rgba(245,158,11,0.09)';
      ctx.fillRect(x1, padT, Math.max(1, x2 - x1), plotH);
      ctx.strokeStyle = isDark ? 'rgba(245,158,11,0.5)' : 'rgba(245,158,11,0.4)';
      ctx.beginPath(); ctx.moveTo(x1, padT); ctx.lineTo(x1, padT + plotH); ctx.stroke();
    }

    ctx.strokeStyle = isDark ? '#334155' : '#e2e8f0';
    ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
    ctx.font = '10.5px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'right';
    for (let v = 0; v <= 10; v += 2) {
      const y = yOf(v / 10);
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + plotW, y); ctx.stroke();
      ctx.fillText((v / 10).toFixed(1), padL - 6, y + 3.5);
    }

    if (d.cutsite != null) {
      const cx = xOf(d.cutsite);
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = isDark ? '#e2e8f0' : '#475569';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(cx, padT); ctx.lineTo(cx, padT + plotH); ctx.stroke();
      ctx.restore();
    }

    const drawLine = (arr, color) => {
      if (!arr || !arr.length) return;
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.25;
      for (let i = 0; i < d.bp.length && i < arr.length; i++) {
        const x = xOf(d.bp[i]), y = yOf(arr[i]);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };
    drawLine(d.ctrl, isDark ? '#f0a818' : '#E69F00');
    drawLine(d.edit, isDark ? '#10b981' : '#009E73');

    ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
    ctx.font = '10px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'center';
    const xStep = Math.max(20, Math.round(maxBp / 8 / 10) * 10);
    for (let bp = 0; bp <= maxBp; bp += xStep) {
      ctx.fillText(String(bp), xOf(bp), padT + plotH + 15);
    }

    ctx.textAlign = 'left';
    ctx.font = '600 10.5px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillStyle = isDark ? '#f0a818' : '#E69F00';
    ctx.fillRect(padL, 8, 10, 10);
    ctx.fillStyle = isDark ? '#cbd5e1' : '#334155';
    ctx.fillText('CONTROL', padL + 14, 17);
    ctx.fillStyle = isDark ? '#10b981' : '#009E73';
    ctx.fillRect(padL + 80, 8, 10, 10);
    ctx.fillStyle = isDark ? '#cbd5e1' : '#334155';
    ctx.fillText('EDITED', padL + 94, 17);
    if (plot.rSq != null) {
      ctx.textAlign = 'right';
      ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
      ctx.fillText(`R² = ${(plot.rSq > 1 ? plot.rSq / 100 : plot.rSq).toFixed(2)}`, padL + plotW, 17);
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
    ctx.fillText('SANGER COORDINATES (bp)  ·  粉区=对齐窗口  黄区=推断窗口  虚线=切点', padL + plotW / 2, cssH - 8);
  }

  function drawIceTraceCanvas(canvas, traceObj, isDark, yScale = 1.0) {
    if (!canvas) return;
    const dpr = Math.max(2, window.devicePixelRatio || 2);
    const cssW = Math.max(640, canvas.parentElement?.clientWidth || 840);
    const cssH = 320;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;

    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.fillStyle = isDark ? '#162032' : '#ffffff';
    ctx.fillRect(0, 0, cssW, cssH);

    if (!traceObj || (!traceObj.ctrl && !traceObj.edit)) {
      ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
      ctx.font = '13px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('该样本未包含 ICE Traces 峰图数据', cssW / 2, cssH / 2);
      return;
    }

    const colors = { A: '#16a34a', T: '#dc2626', C: '#2563eb', G: isDark ? '#e2e8f0' : '#1e293b' };
    const padL = 44, padR = 16, plotW = cssW - padL - padR;

    const drawSide = (side, label, yTop, trackH, isCtrl) => {
      ctx.fillStyle = isDark ? 'rgba(30,41,59,0.5)' : '#f8faff';
      ctx.fillRect(padL, yTop, plotW, trackH);
      ctx.strokeStyle = isDark ? '#334155' : '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.strokeRect(padL, yTop, plotW, trackH);

      const bpLo = side?.calls?.[0]?.[2];
      const bpHi = side?.calls?.[side.calls.length - 1]?.[2];
      const titleStr = bpLo != null && bpHi != null ? `${label} (${bpLo} – ${bpHi} bp)` : label;
      ctx.fillStyle = isDark ? '#cbd5e1' : '#334155';
      ctx.font = '700 11px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(titleStr, padL + 6, yTop + 14);

      if (!side || !side.A || !side.A.length) return;
      const n = side.A.length;
      let maxH = 50;
      for (const b of ['A', 'C', 'G', 'T']) {
        const arr = side[b];
        for (let i = 0; i < arr.length; i++) if (arr[i] > maxH) maxH = arr[i];
      }

      const traceTop = yTop + 34;
      const traceBot = yTop + trackH - 18;
      const traceH = traceBot - traceTop;
      const xOf = idx => padL + (idx / Math.max(1, n - 1)) * plotW;

      ctx.save();
      ctx.beginPath();
      ctx.rect(padL + 1, traceTop, plotW - 2, traceH + 2);
      ctx.clip();
      for (const b of ['A', 'C', 'G', 'T']) {
        const arr = side[b];
        ctx.beginPath();
        ctx.strokeStyle = colors[b];
        ctx.lineWidth = 1.25;
        for (let i = 0; i < arr.length; i++) {
          const x = xOf(i);
          const y = traceBot - ((Math.max(0, arr[i]) / maxH) * yScale) * traceH;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.restore();

      ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      (side.calls || []).forEach(([idx, ch, bp]) => {
        const x = xOf(idx);
        ctx.fillStyle = colors[ch.toUpperCase()] || (isDark ? '#94a3b8' : '#64748b');
        ctx.fillText(ch.toUpperCase(), x, yTop + 28);
        if (bp % 5 === 0) {
          ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
          ctx.font = '9.5px -apple-system, BlinkMacSystemFont, sans-serif';
          ctx.fillText(String(bp), x, yTop + trackH - 5);
          ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, monospace';
        }
      });

      if (isCtrl && side.guideStart != null && side.guideEnd != null) {
        ctx.save();
        ctx.strokeStyle = isDark ? '#e2e8f0' : '#0f172a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(xOf(side.guideStart), yTop + 31);
        ctx.lineTo(xOf(side.guideEnd), yTop + 31);
        ctx.stroke();
        ctx.restore();
      }
      if (isCtrl && side.pamStart != null && side.pamEnd != null) {
        ctx.save();
        ctx.setLineDash([3, 2]);
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(xOf(side.pamStart), yTop + 31);
        ctx.lineTo(xOf(side.pamEnd), yTop + 31);
        ctx.stroke();
        ctx.restore();
      }

      if (side.cutsite != null) {
        const cx = xOf(side.cutsite);
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(cx, yTop + 18);
        ctx.lineTo(cx, traceBot);
        ctx.stroke();
        ctx.restore();
      }
    };

    drawSide(traceObj.edit, 'EDITED SAMPLE', 8, 146, false);
    drawSide(traceObj.ctrl, 'CONTROL SAMPLE', 162, 146, true);
  }

  // ==================== 4. IN-APP 4-TAB DETAIL MODAL ====================
  function openIceDetailModal(opts) {
    const { items, initialIndex = 0, isDark = false, openModal, closeModal, haptic, showToast } = opts;
    if (!Array.isArray(items) || !items.length || typeof openModal !== 'function') return;

    let curIdx = Math.max(0, Math.min(items.length - 1, initialIndex));
    let activeTab = 'contribs';
    let traceYScale = 1.0;

    const renderBody = () => {
      const entry = items[curIdx];
      const d = entry.detail;
      const r2Num = d.r2 !== '' && d.r2 != null && Number.isFinite(Number(d.r2)) ? Number(d.r2) : null;
      const r2Cls = r2Num !== null && r2Num < 0.8 ? 'color:var(--danger);' : 'color:var(--ok);';

      let tabBody = '';
      if (activeTab === 'contribs') {
        tabBody = renderContributionsHtml(d);
      } else if (activeTab === 'donor') {
        tabBody = renderDonorAlignmentHtml(d);
      } else if (activeTab === 'indel') {
        tabBody = `
          <div class="ice-dual-charts">
            <div class="ice-chart-box">
              <div class="ice-sec-head"><span>INDEL DISTRIBUTION</span></div>
              <canvas id="iceModalIndelCanvas"></canvas>
            </div>
            <div class="ice-chart-box">
              <div class="ice-sec-head"><span>DISCORDANCE PLOT</span></div>
              <canvas id="iceModalDiscordCanvas"></canvas>
            </div>
          </div>`;
      } else if (activeTab === 'traces') {
        tabBody = `
          <div class="ice-sec-head">
            <span>ICE CUT-SITE TRACES（实黑线=sgRNA · 红虚线=PAM · 竖虚线=切点）</span>
            <div style="display:flex;gap:6px;align-items:center;">
              <span class="muted-num">峰高 ${traceYScale.toFixed(1)}×</span>
              <input type="range" id="iceTraceScaleRng" min="0.5" max="3.0" step="0.1" value="${traceYScale.toFixed(1)}" style="width:90px;" />
              <button type="button" class="btn btn-xs btn-secondary" id="btnExportIceTracePng">导出 PNG</button>
            </div>
          </div>
          <div class="canvas-scroll-wrap"><canvas id="iceModalTraceCanvas"></canvas></div>`;
      }

      const bodyHtml = `
        <div class="ice-modal-topbar">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <select id="iceModalSampleSel" class="input" style="font-weight:700;min-width:200px;">
              ${items.map((it, idx) => `<option value="${idx}" ${idx === curIdx ? 'selected' : ''}>${escHtml(it.wellKey)} · ${escHtml(it.label)}${it.segLabel ? ` [${escHtml(it.segLabel)}段]` : ''}</option>`).join('')}
            </select>
            ${entry.sgrnaName ? `<span class="pill pill-blue">${escHtml(entry.sgrnaName)}</span>` : ''}
            ${entry.donorName ? `<span class="pill pill-purple">${escHtml(entry.donorName)}</span>` : ''}
          </div>
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn btn-xs" id="btnIcePrev" ${curIdx <= 0 ? 'disabled' : ''}>◀ 上一个</button>
            <button type="button" class="btn btn-xs" id="btnIceNext" ${curIdx >= items.length - 1 ? 'disabled' : ''}>下一个 ▶</button>
          </div>
        </div>

        <div class="ice-tabs">
          <button type="button" class="ice-tab${activeTab === 'contribs' ? ' active' : ''}" data-ice-tab="contribs">Contributions</button>
          <button type="button" class="ice-tab${activeTab === 'donor' ? ' active' : ''}" data-ice-tab="donor">Donor Alignment${d.donor ? '' : ' (无)'}</button>
          <button type="button" class="ice-tab${activeTab === 'indel' ? ' active' : ''}" data-ice-tab="indel">Indel Distribution</button>
          <button type="button" class="ice-tab${activeTab === 'traces' ? ' active' : ''}" data-ice-tab="traces">Traces</button>
        </div>

        <div class="ice-kpi-strip">
          <div class="ice-kpi"><span class="ice-kpi-lbl">Status</span><strong style="color:var(--ok);">✓ ${escHtml(d.status || 'Succeeded')}</strong></div>
          <div class="ice-kpi ice-kpi-wide"><span class="ice-kpi-lbl">Guide Target</span><strong class="mono">${escHtml(formatSpacedSeq(d.guide || entry.sgrnaSeq || '-'))}</strong></div>
          <div class="ice-kpi"><span class="ice-kpi-lbl">PAM</span><strong class="mono">${escHtml(formatSpacedSeq(d.pam || '-'))}</strong></div>
          <div class="ice-kpi"><span class="ice-kpi-lbl">Indel %</span><strong>${d.indel !== '' ? `${escHtml(d.indel)}%` : '-'}</strong></div>
          <div class="ice-kpi"><span class="ice-kpi-lbl">Model Fit (R²)</span><strong style="${r2Cls}">${d.r2 !== '' ? escHtml(d.r2) : '-'}</strong></div>
          ${d.ki !== '' ? `<div class="ice-kpi"><span class="ice-kpi-lbl">Knockin-Score</span><strong style="color:var(--ok);">${escHtml(d.ki)}%</strong></div>` : ''}
          ${d.koScore !== '' ? `<div class="ice-kpi"><span class="ice-kpi-lbl">KO-Score</span><strong>${escHtml(d.koScore)}%</strong></div>` : ''}
          ${d.ctrlQ || d.editQ ? `<div class="ice-kpi"><span class="ice-kpi-lbl">Q-Score (WT/Edit)</span><strong>${escHtml(d.ctrlQ || '-')} / ${escHtml(d.editQ || '-')}</strong></div>` : ''}
        </div>

        <div class="ice-tab-panel" id="iceTabPanel">${tabBody}</div>
      `;

      const footerHtml = `
        <span class="muted-num" style="font-size:11.5px;">归档日期：${escHtml(d.importedAt || '-')} · 本地离线永久存档</span>
        <div style="flex:1;"></div>
        <button type="button" class="btn btn-sm" id="btnIceModalClose">关闭</button>
      `;

      openModal(`🔬 ICE 编辑详情 — ${entry.label}`, bodyHtml, footerHtml, 'ice_detail', 'wide');

      const rootEl = document.getElementById('iceTabPanel')?.closest('.modal-card') || document;
      const sel = document.getElementById('iceModalSampleSel');
      if (sel) sel.onchange = () => { curIdx = Number(sel.value) || 0; renderBody(); };
      const prevBtn = document.getElementById('btnIcePrev');
      if (prevBtn) prevBtn.onclick = () => { if (curIdx > 0) { curIdx--; renderBody(); } };
      const nextBtn = document.getElementById('btnIceNext');
      if (nextBtn) nextBtn.onclick = () => { if (curIdx < items.length - 1) { curIdx++; renderBody(); } };
      const closeBtn = document.getElementById('btnIceModalClose');
      if (closeBtn) closeBtn.onclick = () => { if (typeof closeModal === 'function') closeModal(true); };

      rootEl.querySelectorAll('[data-ice-tab]').forEach(btn => {
        btn.onclick = () => {
          activeTab = btn.dataset.iceTab;
          if (typeof haptic === 'function') haptic('selection');
          renderBody();
        };
      });

      if (activeTab === 'donor') {
        bindDonorAlignmentScroller(rootEl);
      } else if (activeTab === 'indel') {
        requestAnimationFrame(() => {
          drawIndelDistCanvas(document.getElementById('iceModalIndelCanvas'), d.plot, isDark);
          drawDiscordCanvas(document.getElementById('iceModalDiscordCanvas'), d.plot, isDark);
        });
      } else if (activeTab === 'traces') {
        const redraw = () => drawIceTraceCanvas(document.getElementById('iceModalTraceCanvas'), d.trace, isDark, traceYScale);
        requestAnimationFrame(redraw);
        const rng = document.getElementById('iceTraceScaleRng');
        if (rng) rng.oninput = () => {
          traceYScale = Number(rng.value) || 1.0;
          rng.previousElementSibling.textContent = `峰高 ${traceYScale.toFixed(1)}×`;
          redraw();
        };
        const expBtn = document.getElementById('btnExportIceTracePng');
        if (expBtn) expBtn.onclick = () => {
          const c = document.getElementById('iceModalTraceCanvas');
          if (!c) return;
          const a = document.createElement('a');
          a.href = c.toDataURL('image/png');
          a.download = `ICE_Trace_${entry.wellKey}_${entry.label.replace(/[^A-Za-z0-9_-]+/g, '_')}.png`;
          a.click();
          if (typeof showToast === 'function') showToast('已导出 2× ICE 峰图 PNG');
        };
      }
    };

    renderBody();
  }

  // ==================== 5. STANDALONE SELF-CONTAINED INTERACTIVE HTML REPORT ====================
  function buildIceHtmlReport(opts) {
    const {
      projectName = 'CRISPR RNP Editing Report',
      operatorName = '',
      ampGroups = [],
      rows = [],
      generatedAt = new Date().toISOString().slice(0, 16).replace('T', ' ')
    } = opts;

    const safeJson = obj => JSON.stringify(obj).replace(/<\//g, '<\\/');

    const primerBlockHtml = ampGroups.length ? `
      <div class="card">
        <div class="sec-title">🧬 PCR 测序验证引物清单</div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>扩增段</th><th>覆盖 sgRNA</th><th>F 引物名</th><th>F 引物 (5'→3')</th><th>R 引物名</th><th>R 引物 (5'→3')</th><th>产物 (bp)</th></tr></thead>
            <tbody>
              ${ampGroups.map(g => `<tr>
                <td><span class="pill blue">${escHtml(g.tag || '未分段')}段</span></td>
                <td>${escHtml((g.sgrnaNames || []).join('、') || '-')}</td>
                <td>${escHtml(g.primerFName || '-')}</td>
                <td class="mono">${escHtml(g.primerF || '-')}</td>
                <td>${escHtml(g.primerRName || '-')}</td>
                <td class="mono">${escHtml(g.primerR || '-')}</td>
                <td>${escHtml(g.ampliconBp || '-')}</td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>` : '';

    const summaryRowsHtml = rows.map((r, idx) => {
      const anchor = `sample-${idx + 1}`;
      const r2Num = r.r2 !== '' && r.r2 != null && Number.isFinite(Number(r.r2)) ? Number(r.r2) : null;
      const r2Cls = r2Num !== null && r2Num < 0.8 ? 'bad' : (r2Num !== null ? 'ok' : '');
      return `<tr>
        <td><strong>${escHtml(r.wellKey)}</strong></td>
        <td>${r.detail ? `<a class="sample-link" href="#${anchor}">${escHtml(r.label)}</a>` : `<strong>${escHtml(r.label)}</strong>`}</td>
        <td><span class="pill ${r.editType === 'KI' ? 'purple' : 'blue'}">${escHtml(r.editType)}</span></td>
        <td>${r.segLabel ? `<span class="pill blue">${escHtml(r.segLabel)}段</span>` : '-'}</td>
        <td>${escHtml(r.sgrnaName || '-')}</td>
        <td>${escHtml(r.editType === 'KI' ? (r.donorName || '-') : '-')}</td>
        <td class="num"><strong>${r.ko !== '' && r.ko != null ? `${escHtml(r.ko)}%` : '-'}</strong></td>
        <td class="num">${r.koScore !== '' && r.koScore != null ? `${escHtml(r.koScore)}%` : '-'}</td>
        <td class="num"><strong style="color:#009E73;">${r.ki !== '' && r.ki != null ? `${escHtml(r.ki)}%` : '-'}</strong></td>
        <td class="num ${r2Cls}">${r.r2 !== '' && r.r2 != null ? escHtml(r.r2) : '-'}</td>
        <td>${r.detail ? `<a class="btn-link" href="#${anchor}">查看详情 →</a>` : '<span class="muted">未导入详情</span>'}</td>
      </tr>`;
    }).join('');

    const detailedRows = rows.map((r, idx) => ({ ...r, anchor: `sample-${idx + 1}` })).filter(r => r.detail);

    const detailSectionsHtml = detailedRows.map(r => {
      const d = r.detail;
      return `
        <section class="card sample-card" id="${r.anchor}" data-sample-anchor="${r.anchor}">
          <div class="sample-head">
            <div>
              <h2 class="sample-title">${escHtml(r.wellKey)} · ${escHtml(r.label)} ${r.segLabel ? `<span class="pill blue">${escHtml(r.segLabel)}段</span>` : ''}</h2>
              <div class="muted" style="font-size:12px;">sgRNA: <strong>${escHtml(r.sgrnaName || '-')}</strong>${r.editType === 'KI' && r.donorName ? ` · Donor: <strong>${escHtml(r.donorName)}</strong>` : ''}</div>
            </div>
            <a class="btn-link" href="#top-summary">↑ 返回总表</a>
          </div>
          <div class="kpi-row">
            <div class="kpi"><span>Status</span><strong style="color:#009E73;">✓ ${escHtml(d.status || 'Succeeded')}</strong></div>
            <div class="kpi wide"><span>Guide Target</span><strong class="mono">${escHtml(formatSpacedSeq(d.guide || r.sgrnaSeq || '-'))}</strong></div>
            <div class="kpi"><span>PAM</span><strong class="mono">${escHtml(formatSpacedSeq(d.pam || '-'))}</strong></div>
            <div class="kpi"><span>Indel %</span><strong>${d.indel !== '' ? `${escHtml(d.indel)}%` : '-'}</strong></div>
            <div class="kpi"><span>Model Fit (R²)</span><strong class="${Number(d.r2) < 0.8 ? 'bad' : 'ok'}">${d.r2 !== '' ? escHtml(d.r2) : '-'}</strong></div>
            ${d.ki !== '' ? `<div class="kpi"><span>Knockin-Score</span><strong style="color:#009E73;">${escHtml(d.ki)}%</strong></div>` : ''}
            ${d.koScore !== '' ? `<div class="kpi"><span>KO-Score</span><strong>${escHtml(d.koScore)}%</strong></div>` : ''}
          </div>
          <div class="tab-bar no-print">
            <button type="button" class="tab-btn active" data-tab="contribs">Contributions</button>
            <button type="button" class="tab-btn" data-tab="donor">Donor Alignment${d.donor ? '' : ' (无)'}</button>
            <button type="button" class="tab-btn" data-tab="indel">Indel Distribution</button>
            <button type="button" class="tab-btn" data-tab="traces">Traces</button>
          </div>
          <div class="tab-pane active" data-pane="contribs">${renderContributionsHtml(d)}</div>
          <div class="tab-pane" data-pane="donor">${renderDonorAlignmentHtml(d)}</div>
          <div class="tab-pane" data-pane="indel">
            <div class="dual-charts">
              <div class="chart-box"><div class="sub-lbl">INDEL DISTRIBUTION</div><canvas class="js-indel-canvas" data-anchor="${r.anchor}"></canvas></div>
              <div class="chart-box"><div class="sub-lbl">DISCORDANCE PLOT</div><canvas class="js-discord-canvas" data-anchor="${r.anchor}"></canvas></div>
            </div>
          </div>
          <div class="tab-pane" data-pane="traces">
            <div class="sub-lbl">ICE CUT-SITE TRACES（实黑线=sgRNA · 红虚线=PAM · 竖虚线=切点）</div>
            <div class="canvas-wrap"><canvas class="js-trace-canvas" data-anchor="${r.anchor}"></canvas></div>
          </div>
        </section>`;
    }).join('');

    const payload = {
      summary: rows.map(r => ({
        wellKey: r.wellKey, label: r.label,
        indel: r.ko !== '' && r.ko != null && Number.isFinite(Number(r.ko)) ? Number(r.ko) : null,
        koScore: r.koScore !== '' && r.koScore != null && Number.isFinite(Number(r.koScore)) ? Number(r.koScore) : null,
        ki: r.ki !== '' && r.ki != null && Number.isFinite(Number(r.ki)) ? Number(r.ki) : null,
        r2: r.r2 !== '' && r.r2 != null && Number.isFinite(Number(r.r2)) ? Number(r.r2) : null
      })),
      details: Object.fromEntries(detailedRows.map(r => [r.anchor, { plot: r.detail.plot, trace: r.detail.trace }]))
    };

    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escHtml(projectName)} — ICE 基因编辑分析报告</title>
<style>
  :root{--bg:#f4f7fb;--card:#ffffff;--border:#e2e8f0;--text:#0f172a;--muted:#64748b;--primary:#0072B2;--ok:#009E73;--warn:#E69F00;--danger:#dc2626;--mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;}
  *{box-sizing:border-box;}
  body{margin:0;background:var(--bg);color:var(--text);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;line-height:1.5;}
  .wrap{max-width:1160px;margin:0 auto;padding:22px 18px 60px;}
  .hero{background:linear-gradient(135deg,#0f172a,#1e3a5f);color:#fff;border-radius:14px;padding:22px 24px;margin-bottom:16px;display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap;}
  .hero h1{margin:0 0 6px;font-size:21px;}
  .hero-meta{font-size:12.5px;color:#cbd5e1;}
  .hero-actions{display:flex;gap:8px;flex-wrap:wrap;}
  .btn{border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.12);color:#fff;border-radius:8px;padding:7px 13px;font-size:12.5px;font-weight:600;cursor:pointer;}
  .btn:hover{background:rgba(255,255,255,.22);}
  .btn.solid{background:#009E73;border-color:#009E73;}
  .btn-xs{border:1px solid var(--border);background:#fff;color:var(--text);border-radius:6px;padding:3px 9px;font-size:11.5px;font-weight:600;cursor:pointer;}
  .card{background:var(--card);border:1px solid var(--border);border-radius:12px;padding:18px 20px;margin-bottom:16px;box-shadow:0 2px 8px rgba(15,23,42,.04);}
  .sec-title{font-size:15px;font-weight:700;margin-bottom:12px;}
  .toc-pills{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;}
  .toc-pill{display:inline-flex;align-items:center;gap:5px;padding:4px 10px;border-radius:999px;background:#eff6ff;color:#0072B2;border:1px solid #bfdbfe;text-decoration:none;font-size:12px;font-weight:600;}
  .toc-pill:hover{background:#dbeafe;}
  .table-wrap{overflow-x:auto;}
  table{width:100%;border-collapse:collapse;font-size:12.5px;}
  th,td{padding:8px 10px;border-bottom:1px solid var(--border);text-align:left;white-space:nowrap;}
  th{background:#f8fafc;color:#475569;font-weight:700;font-size:11.5px;}
  td.num{text-align:right;font-variant-numeric:tabular-nums;}
  .mono{font-family:var(--mono);font-size:12px;}
  .muted,.muted-num{color:var(--muted);}
  .ok{color:var(--ok);font-weight:700;}
  .bad{color:var(--danger);font-weight:700;}
  .pill{display:inline-block;padding:2px 7px;border-radius:999px;font-size:11px;font-weight:700;}
  .pill.blue{background:#e0f2fe;color:#0369a1;}
  .pill.purple{background:#f3e8ff;color:#7e22ce;}
  .sample-link,.btn-link{color:var(--primary);text-decoration:none;font-weight:700;}
  .sample-link:hover,.btn-link:hover{text-decoration:underline;}
  .sample-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:12px;flex-wrap:wrap;}
  .sample-title{margin:0 0 4px;font-size:16.5px;}
  .kpi-row{display:flex;gap:12px;flex-wrap:wrap;padding:10px 14px;background:#f8fafc;border:1px solid var(--border);border-radius:10px;margin-bottom:12px;}
  .kpi{display:flex;flex-direction:column;gap:2px;padding-right:12px;border-right:1px solid var(--border);}
  .kpi:last-child{border-right:none;}
  .kpi span{font-size:11px;color:var(--muted);}
  .kpi strong{font-size:14px;}
  .tab-bar{display:flex;gap:6px;border-bottom:1px solid var(--border);margin-bottom:12px;flex-wrap:wrap;}
  .tab-btn{border:none;background:transparent;padding:8px 14px;font-size:12.5px;font-weight:700;color:var(--muted);cursor:pointer;border-bottom:2px solid transparent;}
  .tab-btn.active{color:var(--primary);border-bottom-color:var(--primary);}
  .tab-pane{display:none;}
  .tab-pane.active{display:block;}
  body.expand-all .tab-pane{display:block;margin-bottom:18px;padding-bottom:14px;border-bottom:1px dashed var(--border);}
  .ice-sec-head{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;font-size:11.5px;font-weight:700;color:#475569;margin-bottom:8px;}
  .ice-contrib-wrap{overflow-x:auto;}
  .ice-contrib-table{width:100%;border-collapse:separate;border-spacing:0 3px;font-size:12px;}
  .ice-contrib-table th{background:transparent;border-bottom:1px solid var(--border);padding:5px 6px;font-size:11px;}
  .ice-contrib-table td{border-bottom:none;padding:4px 6px;vertical-align:middle;}
  .ice-hdr-row td{border-top:1.5px solid #f97316;border-bottom:1.5px solid #f97316;background:#fff7ed;}
  .ice-hdr-row td:first-child{border-left:1.5px solid #f97316;border-radius:6px 0 0 6px;}
  .ice-hdr-row td:last-child{border-right:1.5px solid #f97316;border-radius:0 6px 6px 0;}
  .ice-hdr-pill{display:inline-block;padding:2px 6px;border-radius:4px;background:#f97316;color:#fff;font-size:10.5px;font-weight:800;}
  .ice-wt-plus{color:#f97316;font-weight:900;font-size:15px;}
  .ice-c-indel{text-align:right;font-family:var(--mono);font-weight:600;color:#334155;}
  .ice-c-bar{display:flex;align-items:center;gap:6px;}
  .ice-bar-track{width:68px;height:6px;background:#e2e8f0;border-radius:999px;overflow:hidden;}
  .ice-bar-fill{height:100%;background:#0072B2;border-radius:999px;}
  .ice-bar-fill.is-hdr{background:#009E73;}
  .ice-bar-pct{font-family:var(--mono);font-size:11.5px;font-weight:600;min-width:34px;text-align:right;}
  .ice-seq-strip{display:inline-flex;align-items:center;font-family:var(--mono);font-size:11.5px;font-weight:700;white-space:nowrap;}
  .ice-base{display:inline-flex;align-items:center;justify-content:center;width:13px;height:18px;border-radius:2px;}
  .ice-base-A{background:rgba(22,163,74,.14);color:#15803d;}
  .ice-base-T{background:rgba(220,38,38,.13);color:#b91c1c;}
  .ice-base-C{background:rgba(37,99,235,.13);color:#1d4ed8;}
  .ice-base-G{background:rgba(30,41,59,.08);color:#0f172a;}
  .ice-base-del{color:#94a3b8;background:transparent;}
  .ice-base-ins{background:#fef3c7;color:#b45309;}
  .ice-base-hdr-mut{background:#f97316;color:#fff;font-weight:800;}
  .ice-cut-sep{display:inline-block;width:0;height:20px;border-left:1.5px dashed #334155;margin:0 3px;}
  .ice-da-shell{display:flex;border:1px solid var(--border);border-radius:8px;overflow:hidden;background:#fff;}
  .ice-da-labels{flex-shrink:0;width:68px;background:#f8fafc;border-right:1px solid var(--border);display:flex;flex-direction:column;font-size:10.5px;font-weight:700;color:#475569;padding:4px 6px;}
  .ice-da-lbl-tick{height:16px;font-size:10px;color:#94a3b8;}
  .ice-da-lbl{height:18px;line-height:18px;}
  .ice-da-lbl-link{height:14px;}
  .ice-da-scroller{flex:1;overflow-x:auto;padding:4px 6px;}
  .ice-da-grid{display:inline-flex;gap:1px;}
  .ice-da-col{display:flex;flex-direction:column;align-items:center;width:14px;}
  .ice-da-tick{height:16px;font-size:9px;color:#94a3b8;font-family:var(--mono);}
  .ice-da-link{height:14px;line-height:14px;font-size:10px;color:#94a3b8;font-family:var(--mono);}
  .ice-da-link.is-mm{color:#f97316;font-weight:900;}
  .ice-da-minimap{position:relative;height:18px;border:1px solid var(--border);border-radius:6px;margin-top:8px;overflow:hidden;cursor:pointer;background:#f1f5f9;}
  .ice-mini-bars{display:flex;height:100%;width:100%;}
  .ice-mini-seg{flex:1;height:100%;background:#cbd5e1;}
  .ice-mini-seg.has-donor{background:#93c5fd;}
  .ice-mini-seg.is-mm{background:#f97316;}
  .ice-mini-viewport{position:absolute;top:0;bottom:0;border:2px solid #0072B2;background:rgba(0,114,178,.15);pointer-events:none;}
  .ice-da-legend{font-size:11.5px;margin-top:6px;}
  .dual-charts{display:grid;grid-template-columns:repeat(auto-fit,minmax(360px,1fr));gap:14px;}
  .chart-box{border:1px solid var(--border);border-radius:10px;padding:10px 12px;background:#fff;}
  .sub-lbl{font-size:11.5px;font-weight:700;color:#475569;margin-bottom:6px;}
  .canvas-wrap{overflow-x:auto;}
  .ice-da-print-box{display:none;}
  .ice-da-print-row{display:flex;align-items:flex-start;gap:6px;margin-bottom:8px;padding:4px 6px;border:1px solid var(--border);border-radius:6px;break-inside:avoid;}
  .ice-da-print-lbl{width:62px;flex-shrink:0;display:flex;flex-direction:column;font-size:9px;font-weight:700;color:#475569;line-height:16px;}
  @media print{
    body{background:#fff;}
    .no-print,.hero-actions,.tab-bar,.btn-link,.ice-da-minimap,.ice-da-shell{display:none !important;}
    .ice-da-print-box{display:block !important;}
    .card{box-shadow:none;break-inside:avoid;}
    .tab-pane{display:block !important;margin-bottom:14px;}
  }
</style>
</head>
<body>
<div class="wrap" id="top-summary">
  <div class="hero">
    <div>
      <h1>🧬 ${escHtml(projectName)} — 基因编辑分析归档报告</h1>
      <div class="hero-meta">生成时间：${escHtml(generatedAt)}${operatorName ? ` · 操作人：${escHtml(operatorName)}` : ''} · 共 ${rows.length} 个样本（已含 ${detailedRows.length} 份 ICE 完整详情） · 完全离线永久可读</div>
    </div>
    <div class="hero-actions no-print">
      <button type="button" class="btn" id="btnToggleExpand">📖 展开全部视图</button>
      <button type="button" class="btn solid" onclick="window.print()">🖨 打印 / 另存为 PDF</button>
    </div>
  </div>

  ${primerBlockHtml}

  <div class="card">
    <div class="sec-title">📊 样本编辑效率总表（点击样本名直达对应详情）</div>
    ${detailedRows.length ? `<div class="toc-pills no-print">${detailedRows.map(r => `<a class="toc-pill" href="#${r.anchor}">${escHtml(r.wellKey)} · ${escHtml(r.label)}</a>`).join('')}</div>` : ''}
    <div class="table-wrap">
      <table>
        <thead><tr><th>孔位</th><th>样本</th><th>策略</th><th>来源段</th><th>sgRNA</th><th>Donor</th><th style="text-align:right;">Indel %</th><th style="text-align:right;">KO-Score</th><th style="text-align:right;">KI / HDR %</th><th style="text-align:right;">R²</th><th>详情</th></tr></thead>
        <tbody>${summaryRowsHtml}</tbody>
      </table>
    </div>
    <div class="canvas-wrap" style="margin-top:14px;"><canvas id="summaryBarCanvas"></canvas></div>
  </div>

  ${detailSectionsHtml}
</div>

<script>
const REPORT_DATA = ${safeJson(payload)};
const drawIndelDistCanvas = ${drawIndelDistCanvas.toString()};
const drawDiscordCanvas = ${drawDiscordCanvas.toString()};
const drawIceTraceCanvas = ${drawIceTraceCanvas.toString()};
const bindDonorAlignmentScroller = ${bindDonorAlignmentScroller.toString()};

function drawSummaryChart() {
  const canvas = document.getElementById('summaryBarCanvas');
  if (!canvas) return;
  const rows = REPORT_DATA.summary || [];
  const hasAny = rows.some(r => r.indel !== null || r.koScore !== null || r.ki !== null);
  if (!hasAny) { canvas.style.display = 'none'; return; }
  const hasKo = rows.some(r => r.koScore !== null);
  const hasKi = rows.some(r => r.ki !== null);
  const dpr = Math.max(2, window.devicePixelRatio || 2);
  const cssW = Math.max(560, Math.min(1100, Math.max(canvas.parentElement.clientWidth || 760, rows.length * 92 + 120)));
  const cssH = 280;
  canvas.width = Math.round(cssW * dpr); canvas.height = Math.round(cssH * dpr);
  canvas.style.width = cssW + 'px'; canvas.style.height = cssH + 'px';
  const ctx = canvas.getContext('2d'); ctx.scale(dpr, dpr);
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cssW, cssH);
  const padL = 48, padR = 20, padT = 38, padB = 58, plotW = cssW - padL - padR, plotH = cssH - padT - padB;
  ctx.strokeStyle = '#e2e8f0'; ctx.fillStyle = '#64748b'; ctx.font = '11px -apple-system,sans-serif'; ctx.textAlign = 'right';
  for (let v = 0; v <= 100; v += 20) {
    const y = padT + plotH - (v / 100) * plotH;
    ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + plotW, y); ctx.stroke();
    ctx.fillText(v + '%', padL - 8, y + 4);
  }
  const series = [{ key: 'indel', name: 'Indel %', color: '#0072B2' }];
  if (hasKo) series.push({ key: 'koScore', name: 'KO-Score %', color: '#E69F00' });
  if (hasKi) series.push({ key: 'ki', name: 'KI / HDR %', color: '#009E73' });
  let lx = padL; ctx.textAlign = 'left'; ctx.font = '600 11.5px -apple-system,sans-serif';
  series.forEach(s => { ctx.fillStyle = s.color; ctx.fillRect(lx, 12, 12, 12); ctx.fillStyle = '#1e293b'; ctx.fillText(s.name, lx + 17, 22); lx += ctx.measureText(s.name).width + 34; });
  const grpW = plotW / Math.max(1, rows.length);
  const barW = Math.min(28, Math.max(10, (grpW * 0.68) / series.length));
  const totalW = barW * series.length + (series.length - 1) * 4;
  rows.forEach((r, idx) => {
    const cx = padL + grpW * idx + grpW / 2, sx = cx - totalW / 2;
    series.forEach((s, si) => {
      const val = r[s.key]; if (val === null) return;
      const h = (Math.max(0, Math.min(100, val)) / 100) * plotH;
      const x = sx + si * (barW + 4), y = padT + plotH - h;
      ctx.fillStyle = s.color; ctx.fillRect(x, y, barW, h);
      ctx.fillStyle = '#1e293b'; ctx.font = '700 10px -apple-system,sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(Math.round(val), x + barW / 2, Math.max(padT + 10, y - 4));
    });
    ctx.fillStyle = '#334155'; ctx.font = '600 11px -apple-system,sans-serif'; ctx.textAlign = 'center';
    const lbl = r.label.length > 12 ? r.label.slice(0, 11) + '…' : r.label;
    ctx.fillText(lbl, cx, padT + plotH + 18);
    ctx.fillStyle = '#64748b'; ctx.font = '10px -apple-system,sans-serif';
    ctx.fillText(r.wellKey + (r.r2 !== null ? ' · R²=' + r.r2 : ''), cx, padT + plotH + 34);
  });
}

function renderCardCharts(card) {
  const anchor = card.dataset.sampleAnchor;
  const data = REPORT_DATA.details[anchor];
  if (!data) return;
  const ic = card.querySelector('.js-indel-canvas');
  const dc = card.querySelector('.js-discord-canvas');
  const tc = card.querySelector('.js-trace-canvas');
  if (ic && data.plot) drawIndelDistCanvas(ic, data.plot, false);
  if (dc && data.plot) drawDiscordCanvas(dc, data.plot, false);
  if (tc && data.trace) drawIceTraceCanvas(tc, data.trace, false, 1.0);
}

document.querySelectorAll('.sample-card').forEach(card => {
  card.querySelectorAll('.tab-btn').forEach(btn => {
    btn.onclick = () => {
      const target = btn.dataset.tab;
      card.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b === btn));
      card.querySelectorAll('.tab-pane').forEach(p => p.classList.toggle('active', p.dataset.pane === target));
      if (target === 'donor') bindDonorAlignmentScroller(card);
      if (target === 'indel' || target === 'traces') requestAnimationFrame(() => renderCardCharts(card));
    };
  });
});

document.getElementById('btnToggleExpand').onclick = function() {
  const exp = document.body.classList.toggle('expand-all');
  this.textContent = exp ? '📑 恢复分标签视图' : '📖 展开全部视图';
  if (exp) {
    document.querySelectorAll('.sample-card').forEach(c => { bindDonorAlignmentScroller(c); renderCardCharts(c); });
  }
};

window.addEventListener('beforeprint', () => {
  document.querySelectorAll('.sample-card').forEach(c => renderCardCharts(c));
});

drawSummaryChart();
</script>
</body>
</html>`;
  }

  function buildProjectIceReportHtml(store, state, plan, E) {
    const gdAll = state?.analysis?.groupDetails || {};
    const unwrap = d => (d && d.detail && typeof d.detail === 'object' && !Array.isArray(d.contribs) ? d.detail : d);
    const findDetail = (rxnId) => {
      for (const k of Object.keys(gdAll)) {
        const d = unwrap(gdAll[k]?.[rxnId]);
        if (d) return { detail: d, segLabel: k === '_all' ? '' : k.replace(/[-_]$/, '') };
      }
      return { detail: null, segLabel: '' };
    };
    const ampGroups = (E && typeof E.getProjectAmpliconSummary === 'function') ? E.getProjectAmpliconSummary(store, plan) : [];
    const rows = (plan?.reactions || []).map(r => {
      const sg = (E && typeof E.findById === 'function') ? E.findById(store.reagents.sgrnas, r.sgrnaId) : null;
      const o = (state.outcomes && state.outcomes[r.rxnId]) || {};
      const dInfo = findDetail(r.rxnId);
      return {
        rxnId: r.rxnId,
        wellKey: r.wellKey || '-',
        label: r.label,
        editType: r.editType,
        segLabel: dInfo.segLabel || (sg?.ampliconTag || ''),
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
    return buildIceHtmlReport({
      projectName: state?.projectName || 'CRISPR RNP Editing Report',
      operatorName: store?.operatorName || '',
      ampGroups,
      rows
    });
  }

  global.NeonIceViewer = {
    parseZipBytes,
    parseIceResultZip,
    renderContributionsHtml,
    renderDonorAlignmentHtml,
    drawIndelDistCanvas,
    drawDiscordCanvas,
    drawIceTraceCanvas,
    openIceDetailModal,
    buildIceHtmlReport,
    buildProjectIceReportHtml
  };
})(window);

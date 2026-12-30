(function (global) {
  'use strict';

  const E = global.NeonEngine;
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const opPrefix = store => { const n = (store && store.operatorName || '').trim(); return n ? `操作者：${n} ｜ ` : ''; };

  let _archiveDirHandle = null;
  function supportsDirPicker() { return typeof global.showDirectoryPicker === 'function'; }
  function getArchiveDirName() { return _archiveDirHandle ? _archiveDirHandle.name : ''; }
  async function initArchiveDir() {
    if (!supportsDirPicker() || !E || typeof E.idbGet !== 'function') return '';
    try {
      const h = await E.idbGet('handles', 'archiveDir');
      if (h && typeof h.getFileHandle === 'function') { _archiveDirHandle = h; return h.name || ''; }
    } catch (e) {}
    return '';
  }
  async function pickArchiveDir() {
    if (!supportsDirPicker()) throw new Error('当前浏览器不支持指定文件夹保存（仅 Chrome / Edge 支持）');
    const h = await global.showDirectoryPicker({ mode: 'readwrite' });
    _archiveDirHandle = h;
    if (E && typeof E.idbPut === 'function') await E.idbPut('handles', 'archiveDir', h);
    return h.name || '';
  }
  async function clearArchiveDir() {
    _archiveDirHandle = null;
    if (E && typeof E.idbDelete === 'function') await E.idbDelete('handles', 'archiveDir');
  }

  function browserFallbackDownload(name, blob) {
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { savedToDir: '', name };
  }

  async function saveFileSmart(name, data, mime) {
    const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
    if (_archiveDirHandle && typeof _archiveDirHandle.getFileHandle === 'function') {
      try {
        let perm = typeof _archiveDirHandle.queryPermission === 'function' ? await _archiveDirHandle.queryPermission({ mode: 'readwrite' }) : 'granted';
        if (perm === 'prompt' && typeof _archiveDirHandle.requestPermission === 'function') {
          perm = await _archiveDirHandle.requestPermission({ mode: 'readwrite' });
        }
        if (perm === 'granted') {
          const fh = await _archiveDirHandle.getFileHandle(name, { create: true });
          const wr = await fh.createWritable();
          await wr.write(blob);
          await wr.close();
          return { savedToDir: _archiveDirHandle.name || '已选目录', name };
        }
      } catch (e) {}
    }
    return browserFallbackDownload(name, blob);
  }

  function triggerDownload(name, data, mime) {
    return saveFileSmart(name, data, mime);
  }

  // Zero-dependency STORE ZIP builder (UTF-8 filenames + CRC-32, works offline in all browsers)
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      t[i] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function buildZipBlob(files) {
    const te = new TextEncoder();
    const locals = [], centrals = [];
    let offset = 0;
    files.forEach(f => {
      const nameBytes = te.encode(String(f.name || 'file.txt'));
      const dataBytes = f.data instanceof Uint8Array ? f.data : te.encode(String(f.data ?? ''));
      const crc = crc32(dataBytes);
      const lfh = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(lfh.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, 0, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, dataBytes.length, true);
      lv.setUint32(22, dataBytes.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lfh.set(nameBytes, 30);
      locals.push(lfh, dataBytes);

      const cdh = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(cdh.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, dataBytes.length, true);
      cv.setUint32(24, dataBytes.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint32(42, offset, true);
      cdh.set(nameBytes, 46);
      centrals.push(cdh);
      offset += lfh.length + dataBytes.length;
    });
    const cdSize = centrals.reduce((s, a) => s + a.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);
    return new Blob([...locals, ...centrals, eocd], { type: 'application/zip' });
  }

  function safeName(project, suffix, ext) {
    return `${(project.projectName || 'neon-nxt').replace(/[\\/:*?"<>|\s]+/g, '_')}${suffix ? '_' + suffix : ''}_${new Date().toISOString().slice(0, 10)}.${ext}`;
  }

  function getKeySummaryRows(project, plan) {
    const cu = plan.culture;
    const headers = ['孔位', '顺序', '样本', '细胞/亚株', '细胞/10µL', '策略', 'Buffer', 'Cas9', 'sgRNA', 'Donor', '电转参数', '单管体系 (12µL)', '添加剂'];
    const rows = plan.reactions.map(r => {
      const mix = r.editType === 'KI'
        ? `RNP ${r.rnpVolUl}µL+Donor ${r.donorVolUl}µL+细胞 ${r.cellVolUl}µL`
        : (r.padVolUl > 0 ? `RNP ${r.rnpVolUl}µL+补液 ${r.padVolUl}µL+细胞 ${r.cellVolUl}µL` : `RNP ${r.rnpVolUl}µL+细胞 ${r.cellVolUl}µL`);
      return [
        r.wellKey || '-', `#${r.runOrder}`, r.label, r.cellDisplay || r.cellName, `${r.cellsPer10uL}×10⁴`, r.editType, r.buffer,
        `${r.cas9Final_uM} µM`, `${r.sgrnaName} (${r.sgFinal_uM} µM)`,
        r.editType === 'KI' ? `${r.donorName} (${r.donorType === 'ssODN' ? r.donorFinal_uM + ' µM' : r.dsTargetNg + ' ng'})` : '-',
        r.paramsText, mix, cu.additiveEnabled ? `${cu.additiveName} ${cu.additiveFinal_uM}µM` : '无'
      ];
    });
    return { headers, rows };
  }

  function exitKeySummaryPreview() {
    document.body.classList.remove('print-key-only');
    window.removeEventListener('afterprint', exitKeySummaryPreview);
  }

  function printKeySummary(project, plan, store) {
    const mount = document.getElementById('printKeySummaryMount');
    if (!mount) return;
    const { headers, rows } = getKeySummaryRows(project, plan), cu = plan.culture;
    mount.innerHTML = `
      <div class="key-print-bar no-print">
        <div style="font-size:12.5px;"><strong>单页关键参数汇总表预览</strong></div>
        <div style="display:flex;gap:8px;">
          <button class="btn btn-primary btn-sm" id="btnDoKeyPrintNow">立即打印 / 存 PDF</button>
          <button class="btn btn-sm" id="btnExitKeyPrint">✕ 返回工作台</button>
        </div>
      </div>
      <div style="margin-bottom:8px;">
        <h2 style="margin:0 0 3px;font-size:13.5pt;">${esc(project.projectName)} — 关键实验参数汇总表</h2>
        <div style="font-size:8.5pt;color:#334155;">${esc(opPrefix(store))}日期：${new Date().toLocaleDateString('zh-CN')} ｜ Neon™ NxT (${project.config.tipSize} µL) ｜ ${plan.eBufferName} ${project.config.tubeBufferVol_mL} mL/管 × ${plan.metrics.tubeCount} 管 ｜ ${project.plate.format} 孔板 × ${cu.plateCount} 块 (${cu.wellVol_uL} µL/孔)</div>
      </div>
      <div class="table-wrap"><table><thead><tr>${headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(v => `<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    document.getElementById('btnDoKeyPrintNow').onclick = () => window.print();
    document.getElementById('btnExitKeyPrint').onclick = exitKeySummaryPreview;
    document.body.classList.add('print-key-only');
    window.scrollTo({ top: 0, behavior: 'instant' });
    window.removeEventListener('afterprint', exitKeySummaryPreview);
    window.addEventListener('afterprint', exitKeySummaryPreview, { once: true });
    requestAnimationFrame(() => setTimeout(() => window.print(), 220));
  }

  async function copyKeySummaryTable(project, plan) {
    const { headers, rows } = getKeySummaryRows(project, plan);
    const tsv = [headers, ...rows].map(r => r.join('\t')).join('\n');
    const html = `<table><thead><tr>${headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(v => `<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    try {
      if (navigator.clipboard && window.ClipboardItem) { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([tsv], { type: 'text/plain' }) })]); return true; }
      if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(tsv); return true; }
    } catch (e) {}
    const ta = document.createElement('textarea'); ta.value = tsv; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove();
    return ok;
  }

  function buildKeySummaryCsvText(project, plan) {
    const { headers, rows } = getKeySummaryRows(project, plan);
    return '\uFEFF' + [headers, ...rows].map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  }
  function downloadKeySummaryCsv(project, plan) {
    return triggerDownload(safeName(project, 'key_params', 'csv'), buildKeySummaryCsvText(project, plan), 'text/csv;charset=utf-8');
  }

  function buildFullCsvText(store, project, plan) {
    const { headers, rows } = getKeySummaryRows(project, plan);
    const out = [headers, ...rows, [], ['Cas9 总 Mix', 'Buffer', 'Cas9原液(uL)', 'Buffer(uL)']];
    plan.cas9MasterMixes.forEach(p => out.push([p.cas9Name, p.buffer, p.stockUl, p.bufUl]));
    const fmtBrText = br => br.mergeMode === 'inTube'
      ? `[原管加Donor] ${br.labels.join('/')}：孵育完原管加${br.mixDonorUl}uL ${br.donorName}→每管分${br.perRxnPremixUl}uL+${br.cellVolUl}uL细胞`
      : br.mergeMode === 'subMix'
      ? `[RNP+Donor预混] ${br.labels.join('/')}：另取1管混${br.mixRnpUl}uL RNP+${br.mixDonorUl}uL ${br.donorName}→每管分${br.perRxnPremixUl}uL+${br.cellVolUl}uL细胞`
      : `${br.labels.join('/')}：${br.rnpVolUl}uL RNP${br.editType === 'KI' ? `+${br.donorVolUl}uL ${br.donorName}` : (br.padVolUl > 0 ? `+${br.padVolUl}uL补液` : '')}+${br.cellVolUl}uL细胞`;
    out.push([], ['RNP 组装', 'Buffer', '取Cas9悬液(uL)', '加sgRNA(uL)', '孵育后分装与加样']);
    plan.rnpMixes.forEach(m => out.push([m.sgrnaName, m.buffer, m.cas9SubMixUl, m.sgWorkMixUl, m.branches.map(fmtBrText).join('；')]));
    out.push([], ['细胞/亚株', 'Buffer', '计划/10uL', '总细胞(x10^6)', '吸取公式', '起始浓度(x10^6/mL)', '吸取离心', '重悬Buffer(uL)', '每管加细胞(uL)']);
    plan.cellGroups.forEach(cg => out.push([cg.cellName, cg.buffer, `${cg.cellsPer10uL}x10^4`, cg.totalCellsM, `${cg.totalCellsM}/C mL`, cg.initConcM, cg.harvestText, cg.totalBufUl, cg.perRxnCellUl]));
    const ampGroups = (store && typeof E.getProjectAmpliconSummary === 'function') ? E.getProjectAmpliconSummary(store, plan) : [];
    if (ampGroups.length) {
      out.push([], ['PCR验证-扩增段', '覆盖sgRNA', 'F引物名', "F引物(5'->3')", 'R引物名', "R引物(5'->3')", '产物(bp)']);
      ampGroups.forEach(g => out.push([g.tag ? `${g.tag}段` : '未分段', (g.sgrnaNames || []).join(' / '), g.primerFName || '-', g.primerF || '-', g.primerRName || '-', g.primerR || '-', g.ampliconBp || '-']));
    }
    const oc = project.outcomes || {};
    const filledOc = plan.reactions.filter(r => { const o = oc[r.rxnId]; return o && (o.viab || o.ko || o.koScore || o.ki || o.r2 || o.note || (o.status && o.status !== '正常')); });
    if (filledOc.length) {
      out.push([], ['结果回填-孔位', '样本', '电转状态', '活率(%)', 'Indel(%)', 'KO-Score(%)', 'KI/HDR(%)', 'R2', '备注']);
      filledOc.forEach(r => { const o = oc[r.rxnId] || {}; out.push([r.wellKey || '-', r.label, o.status || '正常', o.viab || '', o.ko || '', o.koScore || '', r.editType === 'KI' ? (o.ki || '') : '-', o.r2 || '', o.note || '']); });
    }
    return '\uFEFF' + out.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  }
  function downloadFullCsv(project, plan, store = null) {
    return triggerDownload(safeName(project, 'full', 'csv'), buildFullCsvText(store, project, plan), 'text/csv;charset=utf-8');
  }

  function buildProjectJsonText(store, project, opts = {}) {
    const includeIceDetails = opts.includeIceDetails !== false;
    const projOut = includeIceDetails
      ? project
      : { ...project, analysis: project.analysis ? { ...project.analysis, groupDetails: {} } : project.analysis };
    return JSON.stringify({ version: 44, singleProject: true, includeIceDetails, operatorName: store.operatorName || '', cells: store.cells, reagents: store.reagents, project: projOut }, null, 2);
  }
  function downloadAllStoreJson(store) { return triggerDownload(`neon_nxt_backup_all_${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ ...store, version: 44 }, null, 2), 'application/json;charset=utf-8'); }
  function downloadProjectJson(store, project, opts = {}) { return triggerDownload(safeName(project, opts.includeIceDetails === false ? 'project_lite' : 'project', 'json'), buildProjectJsonText(store, project, opts), 'application/json;charset=utf-8'); }

  function buildMarkdownText(store, project, plan, modules, timelineItems) {
    const cfg = project.config, cu = plan.culture, isFormula = project.plate.printFormulaMode !== false;
    const md = [`# ${project.projectName}`, `> ${opPrefix(store)}日期：${new Date().toLocaleDateString('zh-CN')} | 仪器：Invitrogen™ Neon™ NxT (${cfg.tipSize} µL)\n`];
    if (modules.summary) md.push('## 一、总览', `- ${plan.metrics.totalRxns} 管（KO ${plan.metrics.koCount} / KI ${plan.metrics.kiCount}）｜Buffer：${plan.usedBuffers.join('、')}｜${plan.eBufferName} × ${plan.metrics.tubeCount} 管`, `- ${project.plate.format} 孔板 × ${cu.plateCount} 块 (${cu.wellVol_uL} µL/孔，配 ${cu.prepMedium_mL} mL${cu.additiveEnabled ? ` + ${cu.additiveAdd_uL} µL ${cu.additiveName}` : ''})\n`);
    if (modules.supplies) { md.push('## 物资速备清单'); plan.supplies.forEach(s => md.push(`- [ ] ${s}`)); md.push(''); }
    if (modules.tables) {
      md.push('## 二、Cas9 总 Mix 与 RNP 组装（室温 10–20 min）', '| Buffer | 加 Cas9 原液 | 加 Buffer |', '| :--- | :--- | :--- |');
      plan.cas9MasterMixes.forEach(p => md.push(`| ${p.buffer} | ${p.stockUl} µL | ${p.bufUl} µL |`));
      md.push('', '| sgRNA | Buffer | 取 Cas9 悬液 | 加 sgRNA | 孵育后分装与加样 |', '| :--- | :--- | :--- | :--- | :--- |');
      plan.rnpMixes.forEach(m => md.push(`| ${m.sgrnaName} | ${m.buffer} | ${m.cas9SubMixUl} µL | ${m.sgWorkMixUl} µL | ${m.branches.map(br => br.mergeMode === 'inTube' ? `[原管加Donor] ${br.labels.join('/')}：孵育完原管加 ${br.mixDonorUl}µL ${br.donorName} → 每管分 ${br.perRxnPremixUl}µL+${br.cellVolUl}µL细胞` : br.mergeMode === 'subMix' ? `[RNP+Donor预混] ${br.labels.join('/')}：另取1管混 ${br.mixRnpUl}µL RNP+${br.mixDonorUl}µL ${br.donorName} → 每管分 ${br.perRxnPremixUl}µL+${br.cellVolUl}µL细胞` : `${br.labels.join('/')}：${br.rnpVolUl}µL RNP${br.editType === 'KI' ? `+${br.donorVolUl}µL ${br.donorName}` : (br.padVolUl > 0 ? `+${br.padVolUl}µL补液` : '')}+${br.cellVolUl}µL细胞`).join('；')} |`));
      md.push('');
    }
    if (modules.protocol) {
      md.push('## 三、细胞离心与重悬', isFormula ? '| 细胞/亚株 | Buffer | 总细胞 | 现场速算 (C: ×10⁶/mL) | 洗后重悬 | 每管加细胞 |' : '| 细胞/亚株 | Buffer | 吸取离心 | 洗后重悬 | 每管加细胞 |', isFormula ? '| :--- | :--- | :--- | :--- | :--- | :--- |' : '| :--- | :--- | :--- | :--- | :--- |');
      plan.cellGroups.forEach(cg => md.push(isFormula ? `| ${cg.cellName} | ${cg.buffer} | ${cg.totalCellsText} | ${cg.totalCellsM} ÷ C = ____ mL (${cg.lookupText}) | ${cg.totalBufUl} µL ${cg.buffer} | ${cg.perRxnCellUl} µL |` : `| ${cg.cellName} | ${cg.buffer} | ${cg.harvestText} | ${cg.totalBufUl} µL ${cg.buffer} | ${cg.perRxnCellUl} µL |`));
      md.push('');
    }
    if (modules.order) { const { headers, rows } = getKeySummaryRows(project, plan); md.push('## 四、上样顺序与关键参数', `| ${headers.join(' | ')} |`, `| ${headers.map(() => ':---').join(' | ')} |`); rows.forEach(r => md.push(`| ${r.join(' | ')} |`)); md.push(''); }
    if (modules.timeline) { md.push('## 五、电转后细胞培养与检测时间线'); timelineItems.forEach(t => md.push(`- [ ] **${t.time}**：${t.text}`)); md.push(''); }
    const ampGroups = typeof E.getProjectAmpliconSummary === 'function' ? E.getProjectAmpliconSummary(store, plan) : [];
    if (ampGroups.length) {
      md.push('## PCR 测序验证引物清单', "| 扩增段 | 覆盖 sgRNA | F 引物名 | F 引物 (5'→3') | R 引物名 | R 引物 (5'→3') | 产物 (bp) |", '| :--- | :--- | :--- | :--- | :--- | :--- | :--- |');
      ampGroups.forEach(g => md.push(`| ${g.tag ? `${g.tag} 段` : '未分段'} | ${(g.sgrnaNames || []).join(' / ')} | ${g.primerFName || '-'} | \`${g.primerF || '-'}\` | ${g.primerRName || '-'} | \`${g.primerR || '-'}\` | ${g.ampliconBp || '-'} |`));
      md.push('');
    }
    const oc = project.outcomes || {};
    const filledOc = plan.reactions.filter(r => { const o = oc[r.rxnId]; return o && (o.viab || o.ko || o.koScore || o.ki || o.r2 || o.note || (o.status && o.status !== '正常')); });
    if (filledOc.length) {
      md.push('## 实验结果与编辑效率记录', '| 孔位 | 样本 | 电转状态 | 活率 (%) | Indel (%) | KO-Score (%) | KI / HDR (%) | R² | 备注 |', '| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |');
      filledOc.forEach(r => { const o = oc[r.rxnId] || {}; md.push(`| ${r.wellKey || '-'} | ${r.label} | ${o.status || '正常'} | ${o.viab || '-'} | ${o.ko || '-'} | ${o.koScore || '-'} | ${r.editType === 'KI' ? (o.ki || '-') : '-'} | ${o.r2 || '-'} | ${o.note || '-'} |`); });
      md.push('');
    }
    const arch = [];
    store.reagents.cas9.forEach(c => { if (c.company || c.catalogNo) arch.push(`- **${c.name}**：${c.company || '-'} #${c.catalogNo || '-'} (${c.concMgMl} mg/mL / ${E.round(E.cas9MgToUm(c.concMgMl, c.mwKda), 1)} µM)`); });
    store.reagents.sgrnas.forEach(g => { if (g.seq || g.targetGene || g.primerF || g.primerR) arch.push(`- **${g.name}**（${g.targetGene || '-'}${g.ampliconTag ? ` · ${g.ampliconTag}段` : ''}，全长 ${g.synthLen || 100} nt）：5'→3' \`${g.seq || '-'}\` ｜ F(${g.primerFName || 'F'})：\`${g.primerF || '-'}\` ｜ R(${g.primerRName || 'R'})：\`${g.primerR || '-'}\` ｜ ${g.ampliconBp || '-'} bp`); });
    store.reagents.donors.forEach(d => { if (d.seq || d.targetGene) arch.push(`- **${d.name}**（${d.type} · ${d.targetGene || '-'}${d.seqLen ? ` · ${d.seqLen} ${d.type === 'dsDNA' ? 'bp' : 'nt'}` : ''}）：5'→3' \`${d.seq || '-'}\``); });
    if (arch.length) md.push('## 试剂货号、序列与引物归档', ...arch, '');
    if (modules.appendix) md.push('## 附录：Neon 枪头回收与复用参考', '1. 9 µL DNase I Buffer + 1 µL DNase I 室温 15–20 min → Stop Solution 冲 1 次；', '2. ddH₂O ×3 → 70% 乙醇 ×3 → 空打柱塞 10–15 次 → 风干并静置 ≥ 12 h。\n');
    md.push('---\n*Created by Cambridge · Powered by Gemini 4*');
    return md.join('\n');
  }
  function downloadMarkdown(store, project, plan, modules, timelineItems) {
    return triggerDownload(safeName(project, 'protocol', 'md'), buildMarkdownText(store, project, plan, modules, timelineItems), 'text/markdown;charset=utf-8');
  }

  function downloadFullArchiveZip(store, project, plan, modules, timelineItems, iceReportHtml = '') {
    const files = [
      { name: safeName(project, 'project', 'json'), data: buildProjectJsonText(store, project, { includeIceDetails: true }) },
      { name: safeName(project, 'protocol', 'md'), data: buildMarkdownText(store, project, plan, modules, timelineItems) },
      { name: safeName(project, 'key_params', 'csv'), data: buildKeySummaryCsvText(project, plan) },
      { name: safeName(project, 'full', 'csv'), data: buildFullCsvText(store, project, plan) },
      { name: safeName(project, 'plate', 'svg'), data: buildPlateSvg(project, plan, store).svg }
    ];
    if (iceReportHtml) {
      files.unshift({ name: safeName(project, 'ice_report', 'html'), data: iceReportHtml });
    }
    const zipBlob = buildZipBlob(files);
    return triggerDownload(safeName(project, 'archive', 'zip'), zipBlob, 'application/zip');
  }

  function getPlateColorMap(project) {
    const mode = project.plate.colorBy || 'combo', pal = E.CB_PALETTE, map = new Map(), legend = [];
    const rxnItems = Object.values(project.plate.assignments || {}).filter(it => it && it.type === 'reaction');
    const baseOf = it => `${it.cellName}·${it.editType}·${it.sgrnaName}${it.editType === 'KI' ? '+' + it.donorName : ''} (${it.buffer})`;
    const varyMap = new Map();
    rxnItems.forEach(it => {
      const b = baseOf(it);
      if (!varyMap.has(b)) varyMap.set(b, { params: new Set(), cells: new Set(), donors: new Set() });
      const v = varyMap.get(b);
      if (it.paramsText) v.params.add(it.paramsText);
      if (it.cellsPer10uL) v.cells.add(it.cellsPer10uL);
      if (it.editType === 'KI' && it.donorFinal_uM) v.donors.add(it.donorFinal_uM);
    });
    const keyAndLabel = it => {
      if (it.type === 'untreated') return { key: '__U__', label: '未电转对照 (Untreated)' };
      if (mode === 'cell') return { key: `c_${it.cellDisplay || it.cellName}`, label: it.cellDisplay || it.cellName };
      if (mode === 'sgrna') return { key: `g_${it.sgrnaName}`, label: it.sgrnaName };
      if (mode === 'buffer') return { key: `b_${it.buffer}`, label: it.buffer };
      if (mode === 'editType') return { key: `t_${it.editType}`, label: it.editType };
      const base = baseOf(it), v = varyMap.get(base), diffs = [];
      if (v && v.params.size > 1 && it.paramsText) diffs.push(it.paramsText);
      if (v && v.cells.size > 1 && it.cellsPer10uL) diffs.push(`${it.cellsPer10uL}万`);
      if (v && v.donors.size > 1 && it.editType === 'KI' && it.donorFinal_uM) diffs.push(`${it.donorFinal_uM}µM`);
      return { key: it.comboKey || (diffs.length ? `${base} [${diffs.join(' · ')}]` : base), label: diffs.length ? `${base} [${diffs.join(' · ')}]` : base };
    };
    Object.values(project.plate.assignments || {}).forEach(it => {
      if (!it) return;
      const { key, label } = keyAndLabel(it);
      if (map.has(key)) return;
      if (key === '__U__') { map.set(key, E.UNTREATED_STYLE); legend.push({ label, style: E.UNTREATED_STYLE }); }
      else { const st = pal[legend.filter(x => !x.label.includes('Untreated')).length % pal.length]; map.set(key, st); legend.push({ label, style: st }); }
    });
    return { getStyle: it => map.get(keyAndLabel(it).key) || pal[0], legend };
  }

  function buildPlateSvg(project, plan, store) {
    const pl = project.plate, meta = E.PLATE_FORMATS[pl.format] || E.PLATE_FORMATS[12], { getStyle, legend } = getPlateColorMap(project);
    const pCount = plan.culture.plateCount || 1, cellW = pl.format == 96 ? 78 : pl.format == 48 ? 104 : 138, cellH = pl.format == 96 ? 56 : 74, padX = 48, gap = 8;
    const plateH = 26 + meta.rows * (cellH + gap), plateGap = 30, W = Math.max(660, padX + meta.cols * (cellW + gap) + 24);
    const perRow = legend.some(l => l.label.length > 26) ? 2 : 3, lRows = Math.max(1, Math.ceil(legend.length / perRow));
    const H = 64 + pCount * plateH + (pCount - 1) * plateGap + 24 + lRows * 20 + 28;
    const parts = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="font-family:-apple-system,PingFang SC,sans-serif;background:#fff;"><rect width="${W}" height="${H}" fill="#fff"/>`];
    parts.push(`<text x="20" y="28" font-size="16" font-weight="700" fill="#16203a">${esc(project.projectName)} — ${pl.format} 孔板 × ${pCount} 块 (${pl.wellVol_uL} µL/孔)</text>`);
    parts.push(`<text x="20" y="46" font-size="11" fill="#5b6782">${esc(opPrefix(store))}Neon™ NxT ${project.config.tipSize} µL ｜ ${esc(plan.usedBuffers.join(' / '))}${plan.culture.additiveEnabled ? ` ｜ ${esc(plan.culture.additiveName)} ${plan.culture.additiveFinal_uM} µM` : ''}</text>`);
    for (let p = 1; p <= pCount; p++) {
      const py = 64 + (p - 1) * (plateH + plateGap), pName = (pl.plateNames && pl.plateNames[p - 1]) || `板 ${p}`, gridTop = py + 24;
      if (pCount > 1) parts.push(`<text x="20" y="${py + 8}" font-size="12" font-weight="700" fill="#2f54eb">${esc(pName)} (P${p})</text>`);
      for (let c = 1; c <= meta.cols; c++) parts.push(`<text x="${padX + (c - 1) * (cellW + gap) + cellW / 2}" y="${gridTop - 6}" text-anchor="middle" font-size="11" font-weight="700" fill="#5b6782">${c}</text>`);
      for (let r = 0; r < meta.rows; r++) {
        const ch = String.fromCharCode(65 + r), y = gridTop + r * (cellH + gap);
        parts.push(`<text x="26" y="${y + cellH / 2 + 4}" text-anchor="middle" font-size="12" font-weight="700" fill="#5b6782">${ch}</text>`);
        for (let c = 1; c <= meta.cols; c++) {
          const shortK = `${ch}${c}`, k = pCount > 1 ? `P${p}-${shortK}` : shortK, x = padX + (c - 1) * (cellW + gap), it = pl.assignments[k];
          if (it) {
            const st = getStyle(it), lbl = it.label.slice(0, 14), sub = (it.type === 'untreated' ? 'Untreated' : `${it.editType} · ${it.editType === 'KI' ? it.donorName : it.sgrnaName}`).slice(0, 17);
            parts.push(`<rect x="${x}" y="${y}" width="${cellW}" height="${cellH}" rx="10" fill="${st.bg}" stroke="${st.border}" stroke-width="2"/><text x="${x + cellW / 2}" y="${y + 15}" text-anchor="middle" font-size="10" font-weight="700" fill="${st.text}" opacity="0.75">${shortK}</text><text x="${x + cellW / 2}" y="${y + cellH / 2 + 3}" text-anchor="middle" font-size="11" font-weight="700" fill="${st.text}">${esc(lbl)}</text><text x="${x + cellW / 2}" y="${y + cellH - 10}" text-anchor="middle" font-size="9.5" fill="${st.text}">${esc(sub)}</text>`);
          } else { parts.push(`<rect x="${x}" y="${y}" width="${cellW}" height="${cellH}" rx="10" fill="#f4f6fb" stroke="#d5deef" stroke-dasharray="4 3"/><text x="${x + cellW / 2}" y="${y + cellH / 2 + 4}" text-anchor="middle" font-size="10" fill="#94a3b8">${shortK}</text>`); }
        }
      }
    }
    const baseLy = 64 + pCount * plateH + (pCount - 1) * plateGap + 18, colW = Math.floor((W - 40) / perRow);
    legend.forEach((l, i) => parts.push(`<rect x="${20 + (i % perRow) * colW}" y="${baseLy + Math.floor(i / perRow) * 20 - 10}" width="12" height="12" rx="3" fill="${l.style.bg}" stroke="${l.style.border}"/><text x="${37 + (i % perRow) * colW}" y="${baseLy + Math.floor(i / perRow) * 20}" font-size="10.5" font-weight="600" fill="#16203a">${esc(l.label.slice(0, 38))}</text>`));
    parts.push(`<text x="${W - 20}" y="${H - 12}" text-anchor="end" font-size="11" fill="#64748b">Created by <tspan font-size="14" font-style="italic" font-weight="600" fill="#16203a" style="font-family:Baskerville,Didot,Georgia,serif;letter-spacing:0.04em;">Cambridge</tspan> · Powered by Gemini 4</text></svg>`);
    return { svg: parts.join(''), width: W, height: H };
  }

  function downloadPlateSvg(project, plan, store) { return triggerDownload(safeName(project, 'plate', 'svg'), buildPlateSvg(project, plan, store).svg, 'image/svg+xml;charset=utf-8'); }
  function downloadPlatePng(project, plan, onDone, store) {
    const { svg, width, height } = buildPlateSvg(project, plan, store), img = new Image(), url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
    img.onload = () => { const c = document.createElement('canvas'); c.width = width * 2; c.height = height * 2; const ctx = c.getContext('2d'); ctx.scale(2, 2); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, width, height); ctx.drawImage(img, 0, 0); URL.revokeObjectURL(url); c.toBlob(b => { if (b) { Promise.resolve(triggerDownload(safeName(project, 'plate', 'png'), b, 'image/png')).then(res => { if (onDone) onDone(res); }); } }, 'image/png'); };
    img.src = url;
  }

  global.NeonExporters = { supportsDirPicker, getArchiveDirName, initArchiveDir, pickArchiveDir, clearArchiveDir, triggerDownload, buildZipBlob, getKeySummaryRows, printKeySummary, copyKeySummaryTable, downloadKeySummaryCsv, downloadFullCsv, downloadAllStoreJson, downloadProjectJson, downloadMarkdown, downloadFullArchiveZip, getPlateColorMap, buildPlateSvg, downloadPlateSvg, downloadPlatePng };
})(window);
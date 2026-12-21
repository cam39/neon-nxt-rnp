(function (global) {
  'use strict';

  const E = global.NeonEngine;
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const opPrefix = store => { const n = (store && store.operatorName || '').trim(); return n ? `操作者：${n} ｜ ` : ''; };

  function triggerDownload(name, data, mime) {
    const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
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

  function downloadKeySummaryCsv(project, plan) {
    const { headers, rows } = getKeySummaryRows(project, plan);
    triggerDownload(safeName(project, 'key_params', 'csv'), '\uFEFF' + [headers, ...rows].map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n'), 'text/csv;charset=utf-8');
  }

  function downloadFullCsv(project, plan) {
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
    const oc = project.outcomes || {};
    const filledOc = plan.reactions.filter(r => { const o = oc[r.rxnId]; return o && (o.viab || o.ko || o.ki || o.note || (o.status && o.status !== '正常')); });
    if (filledOc.length) {
      out.push([], ['结果回填-孔位', '样本', '电转状态', '活率(%)', 'KO/Indel(%)', 'KI(%)', '备注']);
      filledOc.forEach(r => { const o = oc[r.rxnId] || {}; out.push([r.wellKey || '-', r.label, o.status || '正常', o.viab || '', o.ko || '', r.editType === 'KI' ? (o.ki || '') : '-', o.note || '']); });
    }
    triggerDownload(safeName(project, 'full', 'csv'), '\uFEFF' + out.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n'), 'text/csv;charset=utf-8');
  }

  function downloadAllStoreJson(store) { triggerDownload(`neon_nxt_backup_all_${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(store, null, 2), 'application/json;charset=utf-8'); }
  function downloadProjectJson(store, project) { triggerDownload(safeName(project, 'project', 'json'), JSON.stringify({ version: 42, singleProject: true, operatorName: store.operatorName || '', cells: store.cells, reagents: store.reagents, project }, null, 2), 'application/json;charset=utf-8'); }

  function downloadMarkdown(store, project, plan, modules, timelineItems) {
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
    const oc = project.outcomes || {};
    const filledOc = plan.reactions.filter(r => { const o = oc[r.rxnId]; return o && (o.viab || o.ko || o.ki || o.note || (o.status && o.status !== '正常')); });
    if (filledOc.length) {
      md.push('## 实验结果回填记录', '| 孔位 | 样本 | 电转状态 | 活率 (%) | KO/Indel (%) | KI (%) | 备注 |', '| :--- | :--- | :--- | :--- | :--- | :--- | :--- |');
      filledOc.forEach(r => { const o = oc[r.rxnId] || {}; md.push(`| ${r.wellKey || '-'} | ${r.label} | ${o.status || '正常'} | ${o.viab || '-'} | ${o.ko || '-'} | ${r.editType === 'KI' ? (o.ki || '-') : '-'} | ${o.note || '-'} |`); });
      md.push('');
    }
    const arch = [];
    store.reagents.cas9.forEach(c => { if (c.company || c.catalogNo) arch.push(`- **${c.name}**：${c.company || '-'} #${c.catalogNo || '-'} (${c.concMgMl} mg/mL / ${E.round(E.cas9MgToUm(c.concMgMl, c.mwKda), 1)} µM)`); });
    store.reagents.sgrnas.forEach(g => { if (g.seq || g.targetGene || g.primerF || g.primerR) arch.push(`- **${g.name}**（${g.targetGene || '-'}，全长 ${g.synthLen || 100} nt）：5'→3' \`${g.seq || '-'}\` ｜ F：\`${g.primerF || '-'}\` ｜ R：\`${g.primerR || '-'}\` ｜ ${g.ampliconBp || '-'} bp`); });
    store.reagents.donors.forEach(d => { if (d.seq || d.targetGene) arch.push(`- **${d.name}**（${d.type} · ${d.targetGene || '-'}${d.seqLen ? ` · ${d.seqLen} ${d.type === 'dsDNA' ? 'bp' : 'nt'}` : ''}）：5'→3' \`${d.seq || '-'}\``); });
    if (arch.length) md.push('## 试剂货号、序列与引物归档', ...arch, '');
    if (modules.appendix) md.push('## 附录：Neon 枪头回收与复用参考', '1. 9 µL DNase I Buffer + 1 µL DNase I 室温 15–20 min → Stop Solution 冲 1 次；', '2. ddH₂O ×3 → 70% 乙醇 ×3 → 空打柱塞 10–15 次 → 风干并静置 ≥ 12 h。\n');
    md.push('---\n*Created by Cambridge · Powered by Gemini 4*');
    triggerDownload(safeName(project, 'protocol', 'md'), md.join('\n'), 'text/markdown;charset=utf-8');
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

  function downloadPlateSvg(project, plan, store) { triggerDownload(safeName(project, 'plate', 'svg'), buildPlateSvg(project, plan, store).svg, 'image/svg+xml;charset=utf-8'); }
  function downloadPlatePng(project, plan, onDone, store) {
    const { svg, width, height } = buildPlateSvg(project, plan, store), img = new Image(), url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
    img.onload = () => { const c = document.createElement('canvas'); c.width = width * 2; c.height = height * 2; const ctx = c.getContext('2d'); ctx.scale(2, 2); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, width, height); ctx.drawImage(img, 0, 0); URL.revokeObjectURL(url); c.toBlob(b => { if (b) { triggerDownload(safeName(project, 'plate', 'png'), b, 'image/png'); if (onDone) onDone(); } }, 'image/png'); };
    img.src = url;
  }

  global.NeonExporters = { getKeySummaryRows, printKeySummary, copyKeySummaryTable, downloadKeySummaryCsv, downloadFullCsv, downloadAllStoreJson, downloadProjectJson, downloadMarkdown, getPlateColorMap, buildPlateSvg, downloadPlateSvg, downloadPlatePng };
})(window);
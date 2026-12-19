(function (global) {
  'use strict';

  if (!global.NeonEngine || !global.NeonExporters) {
    document.addEventListener('DOMContentLoaded', () => {
      const root = document.getElementById('stepContent');
      if (root) root.innerHTML = '<div class="alert alert-danger"><div><strong>脚本加载不完整：</strong>请确认 5 个文件均已完整保存后刷新页面。</div></div>';
    });
    return;
  }

  const E = global.NeonEngine;
  const X = global.NeonExporters;
  const WEB3FORMS_KEY = 'db890e3d-02d3-45c9-9d05-9515f81b089a';
  const APP_VERSION = 'v3.11';
  const SEEN_VER_KEY = 'neon_nxt_seen_ver';

  const CHANGELOG = [
    {
      ver: 'v3.11', date: '2026-12-19',
      items: [
        '「样本与电转矩阵」批量表格升级为紧凑 Excel 网格风格，所有简写表头增加悬停详细说明，完整显示 Donor 全名',
        '「电转后细胞培养与检测时间线」支持全面自定义：可编辑/删除预制节点、↑/↓ 调换顺序及一键按当前参数重置',
        '顶部新增全局「操作者姓名」，自动同步显示于打印单、单页参数表、Markdown 与孔板导出图，并预填至反馈弹窗',
        '修复打印底部 Cambridge 页脚消失问题与表 2B 标题孤行落底分页问题'
      ]
    },
    {
      ver: 'v3.10', date: '2026-12-19',
      items: [
        '新增多孔板支持（自动扩板、手动加减板、自定义板名、跨板互换、按亚株分板排板、多板拼接导出 SVG/PNG）',
        '表 3 透明标注 1.2× 换算（= 24×10⁴/12µL）；打印版默认提供「总细胞 ÷ C」填空速算公式与 1/2/5/10/12.5/15 速查'
      ]
    },
    {
      ver: 'v3.9', date: '2026-12-19',
      items: [
        '新增样本级选填「亚株 / 基因型」（如 WT / Mut）；表 4 支持拖拽 ⋮⋮ 与 ↑/↓ 排序并双向同步孔板',
        '新增严格/省管分管策略、全库搜索、通用细胞稀释计算器及 iPhone/iPad 单页打印修复'
      ]
    }
  ];

  let store = E.loadStore();
  if (typeof store.operatorName !== 'string') store.operatorName = '';
  let state = E.getActiveProject(store);
  let plan = null;
  let undoStack = [];
  let redoStack = [];
  let selectedWellKey = null;
  let dragRxnId = null;
  let reagentTab = 'sgrnas';
  let smpSearchTerm = '';
  let libSearchTerm = '';
  let cellSearchTerm = '';
  let genCalc = { concM: 1.0, targetWan: 20, totalVolUl: 1000 };
  const expandedLibRows = new Set();
  let exportModules = {
    summary: true, supplies: true, tables: true, protocol: true,
    order: true, plate: true, timeline: true, appendix: false, refs: false
  };
  const timers = {
    rnp:  { total: 900, remain: 900, running: false, handle: null },
    cell: { total: 900, remain: 900, running: false, handle: null }
  };

  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const fmtClock = sec => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

  function showToast(msg, withUndo = false) {
    const el = document.getElementById('toast'); if (!el) return;
    el.innerHTML = `<span>${esc(msg)}</span>${withUndo ? '<button class="toast-undo" id="toastUndoBtn">撤销</button>' : ''}`;
    el.classList.remove('hidden');
    if (withUndo) { const ub = document.getElementById('toastUndoBtn'); if (ub) ub.onclick = () => { doUndo(); el.classList.add('hidden'); }; }
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.add('hidden'), withUndo ? 3200 : 2400);
  }

  function snapshotStore() { return JSON.stringify({ activeProjectId: store.activeProjectId, operatorName: store.operatorName || '', cells: store.cells, reagents: store.reagents, projects: store.projects }); }
  function restoreSnapshot(raw) {
    const snap = JSON.parse(raw);
    store.activeProjectId = snap.activeProjectId; store.operatorName = snap.operatorName || '';
    store.cells = snap.cells; store.reagents = snap.reagents; store.projects = snap.projects;
    state = E.getActiveProject(store); E.saveStore(store); updateHistoryBtns(); renderAll();
  }
  function pushUndo() { undoStack.push(snapshotStore()); if (undoStack.length > 30) undoStack.shift(); redoStack = []; updateHistoryBtns(); }
  function doUndo() { if (!undoStack.length) return; redoStack.push(snapshotStore()); restoreSnapshot(undoStack.pop()); showToast('已撤销上一步'); }
  function doRedo() { if (!redoStack.length) return; undoStack.push(snapshotStore()); restoreSnapshot(redoStack.pop()); showToast('已前进 / 重做'); }
  function updateHistoryBtns() {
    const u = document.getElementById('btnUndo'), r = document.getElementById('btnRedo');
    if (u) u.disabled = undoStack.length === 0; if (r) r.disabled = redoStack.length === 0;
  }
  function persist(rerender = true) { E.saveStore(store); if (rerender) renderAll(); }
  function applyTheme() {
    const dark = store.theme === 'dark';
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    const tb = document.getElementById('btnThemeToggle'); if (tb) tb.textContent = dark ? '☀' : '☾';
  }

  function nextCellSampleLabel(cellId, subline = '', excludeId = null) {
    const cell = E.findById(store.cells, cellId), sub = (subline || '').trim();
    const base = cell ? (sub ? `${cell.name} ${sub}` : cell.name) : '样本';
    const usedNums = new Set(), re = new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+#(\\d+)$`);
    (state.samples || []).forEach(s => { if (s.id === excludeId) return; const m = (s.label || '').trim().match(re); if (m) usedNums.add(Number(m[1])); });
    let n = 1; while (usedNums.has(n)) n++;
    return `${base} #${n}`;
  }

  function repairReferences() {
    const dc = store.cells[0]?.id || '', d9 = store.reagents.cas9[0]?.id || '', dg = store.reagents.sgrnas[0]?.id || '', dd = store.reagents.donors[0]?.id || '';
    store.projects.forEach(p => (p.samples || []).forEach(s => {
      if (!store.cells.some(c => c.id === s.cellId)) s.cellId = dc;
      if (!store.reagents.cas9.some(c => c.id === s.cas9Id)) s.cas9Id = d9;
      if (!store.reagents.sgrnas.some(g => g.id === s.sgrnaId)) s.sgrnaId = dg;
      if (!store.reagents.donors.some(d => d.id === s.donorId)) s.donorId = dd;
    }));
  }

  function getPlateKeys(format, plateCount = 1, fillDir = 'row') {
    const meta = E.PLATE_FORMATS[format] || E.PLATE_FORMATS[12], keys = [];
    for (let p = 1; p <= plateCount; p++) {
      const prefix = plateCount > 1 ? `P${p}-` : '';
      if (fillDir === 'col') { for (let c = 1; c <= meta.cols; c++) for (let r = 0; r < meta.rows; r++) keys.push(`${prefix}${String.fromCharCode(65 + r)}${c}`); }
      else { for (let r = 0; r < meta.rows; r++) for (let c = 1; c <= meta.cols; c++) keys.push(`${prefix}${String.fromCharCode(65 + r)}${c}`); }
    }
    return { meta, keys };
  }

  function migrateWellKey(k, pCount) { return pCount > 1 ? (/^P\d+-/.test(k) ? k : `P1-${k}`) : k.replace(/^P1-/, ''); }
  function ensurePlateNames(pCount) { if (!Array.isArray(state.plate.plateNames)) state.plate.plateNames = []; for (let i = 0; i < pCount; i++) if (!state.plate.plateNames[i]) state.plate.plateNames[i] = `板 ${i + 1}`; }

  function syncPlateAssignments(curPlan, forceReset = false) {
    const pCount = curPlan.culture.plateCount; state.plate.plateCount = pCount; ensurePlateNames(pCount);
    const { keys } = getPlateKeys(state.plate.format, pCount, state.plate.fillDir || 'row');
    const items = curPlan.reactions.map(r => ({ itemId: r.rxnId, type: 'reaction', rxnId: r.rxnId, sampleId: r.sampleId, label: r.label, cellId: r.cellId, subline: r.subline, cellSubKey: r.cellSubKey, cellName: r.cellName, cellDisplay: r.cellDisplay, editType: r.editType, buffer: r.buffer, sgrnaName: r.sgrnaName, donorName: r.donorName, runOrder: r.runOrder, tubeIndex: r.tubeIndex, paramsText: r.paramsText, cellsPer10uL: r.cellsPer10uL, donorFinal_uM: r.donorFinal_uM, comboKey: r.comboKey }));
    if (state.plate.includeUntreated) curPlan.uniqueCellMeta.forEach(cm => items.push({ itemId: `untreated_${cm.key}`, type: 'untreated', label: `${cm.display} 未电转对照`, cellId: cm.cellId, subline: cm.subline, cellSubKey: cm.key, cellName: cm.cellName, cellDisplay: cm.display, editType: 'UNTREATED', buffer: '-', sgrnaName: 'Untreated', donorName: '-' }));
    const itemMap = new Map(items.map(it => [it.itemId, it])), next = {};
    if (!forceReset && state.plate.customLayout && state.plate.assignments) {
      const placed = new Set();
      Object.entries(state.plate.assignments).forEach(([rawK, v]) => { const k = migrateWellKey(rawK, pCount); if (keys.includes(k) && v && itemMap.has(v.itemId) && !placed.has(v.itemId)) { next[k] = itemMap.get(v.itemId); placed.add(v.itemId); } });
      let i = 0; items.forEach(it => { if (!placed.has(it.itemId)) { while (i < keys.length && next[keys[i]]) i++; if (i < keys.length) next[keys[i++]] = it; } });
    } else { items.forEach((it, idx) => { if (idx < keys.length) next[keys[idx]] = it; }); state.plate.customLayout = false; }
    state.plate.assignments = next;
    const wellByRxn = {}; Object.entries(next).forEach(([k, v]) => { if (v && v.type === 'reaction') wellByRxn[v.rxnId] = k; });
    curPlan.reactions.forEach(r => { r.wellKey = wellByRxn[r.rxnId] || '-'; });
  }

  function syncOrderFromPlate() {
    const { keys } = getPlateKeys(state.plate.format, plan.culture.plateCount, state.plate.fillDir || 'row'), ordered = [];
    keys.forEach(k => { const it = state.plate.assignments[k]; if (it && it.type === 'reaction') ordered.push(it.rxnId); });
    if (ordered.length) state.runOrderIds = ordered;
  }

  function applySublineLayout() {
    const meta = E.PLATE_FORMATS[state.plate.format] || E.PLATE_FORMATS[12], groups = plan.uniqueCellMeta, pCount = plan.culture.plateCount, next = {}, placedRxns = [];
    const makeItem = r => ({ itemId: r.rxnId, type: 'reaction', rxnId: r.rxnId, sampleId: r.sampleId, label: r.label, cellId: r.cellId, subline: r.subline, cellSubKey: r.cellSubKey, cellName: r.cellName, cellDisplay: r.cellDisplay, editType: r.editType, buffer: r.buffer, sgrnaName: r.sgrnaName, donorName: r.donorName, paramsText: r.paramsText, cellsPer10uL: r.cellsPer10uL, donorFinal_uM: r.donorFinal_uM, comboKey: r.comboKey });
    const makeUnt = cm => ({ itemId: `untreated_${cm.key}`, type: 'untreated', label: `${cm.display} 未电转对照`, cellId: cm.cellId, subline: cm.subline, cellSubKey: cm.key, cellName: cm.cellName, cellDisplay: cm.display, editType: 'UNTREATED', buffer: '-', sgrnaName: 'Untreated', donorName: '-' });
    const fitsPerPlate = groups.every(cm => plan.reactions.filter(r => r.cellSubKey === cm.key).length + (state.plate.includeUntreated ? 1 : 0) <= plan.culture.plateCap);
    if (pCount >= groups.length && pCount > 1 && fitsPerPlate) {
      groups.forEach((cm, gi) => {
        const pNum = gi + 1; state.plate.plateNames[pNum - 1] = `板 ${pNum} · ${cm.display}`;
        const grpItems = plan.reactions.filter(r => r.cellSubKey === cm.key).map(makeItem);
        if (state.plate.includeUntreated) grpItems.push(makeUnt(cm));
        const { keys } = getPlateKeys(state.plate.format, 1, state.plate.fillDir || 'row');
        grpItems.forEach((it, idx) => { if (idx < keys.length) { next[`P${pNum}-${keys[idx]}`] = it; if (it.type === 'reaction') placedRxns.push(it.rxnId); } });
      });
    } else {
      let pNum = 1, rIdx = 0; const adv = () => { rIdx++; if (rIdx >= meta.rows) { rIdx = 0; pNum++; } };
      groups.forEach(cm => {
        const grpItems = plan.reactions.filter(r => r.cellSubKey === cm.key).map(makeItem);
        if (state.plate.includeUntreated) grpItems.push(makeUnt(cm));
        let cIdx = 0; grpItems.forEach(it => { if (cIdx >= meta.cols) { adv(); cIdx = 0; } if (pNum > pCount) return; const sk = `${String.fromCharCode(65 + rIdx)}${cIdx + 1}`; next[pCount > 1 ? `P${pNum}-${sk}` : sk] = it; if (it.type === 'reaction') placedRxns.push(it.rxnId); cIdx++; });
        adv();
      });
    }
    state.plate.assignments = next; state.plate.customLayout = true;
    if (state.plate.syncWithOrder !== false && placedRxns.length) state.runOrderIds = placedRxns;
  }

  function renderProjectSelect() {
    const sel = document.getElementById('projectSelect');
    if (sel) sel.innerHTML = store.projects.map(p => `<option value="${p.id}" ${p.id === state.id ? 'selected' : ''}>${esc(p.projectName)}</option>`).join('');
  }

  function renderAll() {
    repairReferences(); state = E.getActiveProject(store); plan = E.computePlan(store, state);
    syncPlateAssignments(plan, false); applyTheme(); renderProjectSelect(); updateHistoryBtns();
    document.querySelectorAll('.step-tab').forEach(b => b.classList.toggle('active', Number(b.dataset.step) === state.activeStep));
    const ni = document.getElementById('projectNameInput'); if (ni && document.activeElement !== ni) ni.value = state.projectName;
    const oi = document.getElementById('operatorInput'); if (oi && document.activeElement !== oi) oi.value = store.operatorName || '';
    const m = plan.metrics, sumEl = document.getElementById('heroSummary');
    if (sumEl) sumEl.innerHTML = `<span class="pill pill-blue">${m.totalRxns} 管（KO ${m.koCount} / KI ${m.kiCount}）</span><span class="pill">NxT ${state.config.tipSize} µL × ${m.tipCount} 根</span><span class="pill">电转管 × ${m.tubeCount} 管（${plan.eBufferName} ${m.totalEBuffer_mL} mL）</span><span class="pill pill-purple">${esc(plan.usedBuffers.join(' + '))}</span><span class="pill">${state.plate.format} 孔板 × ${m.plateCount} 块</span>${plan.culture.additiveEnabled ? `<span class="pill pill-warn">${esc(plan.culture.additiveName)} ${plan.culture.additiveFinal_uM} µM</span>` : ''}`;
    renderWarnings();
    const root = document.getElementById('stepContent');
    if (root) { if (state.activeStep === 1) renderStep1(root); else if (state.activeStep === 2) renderStep2(root); else if (state.activeStep === 3) renderStep3(root); else renderStep4(root); }
    renderStepFooter(); renderProtoToc();
  }

  function renderWarnings() {
    const box = document.getElementById('warningBanner'); if (!box) return;
    if (!plan.warnings.length) { box.innerHTML = ''; return; }
    box.innerHTML = plan.warnings.map((w, i) => `<div class="alert alert-${w.level}"><div><span class="alert-title">${w.level === 'danger' ? '⚠' : '!'} ${esc(w.title)}</span><span>${esc(w.detail)}</span></div><button class="alert-source-btn" data-wi="${i}">ⓘ 依据</button></div>`).join('');
    box.querySelectorAll('[data-wi]').forEach(b => { b.onclick = () => { const w = plan.warnings[Number(b.dataset.wi)]; if (w) openModal('规则与文献依据', `<p><strong>${esc(w.title)}</strong></p><p style="color:var(--text-sub)">${esc(w.detail)}</p><div class="alert alert-ok" style="margin-top:10px"><div><strong>出处：</strong>${esc(w.source)}</div></div>`, `<button class="btn btn-primary" onclick="NeonApp.closeModal()">知道了</button>`); }; });
  }

  function renderStepFooter() {
    const f = document.getElementById('stepFooter'); if (!f) return;
    f.innerHTML = `${state.activeStep > 1 ? '<button class="btn" id="btnPrevStep">← 上一步</button>' : '<span></span>'}${state.activeStep < 4 ? '<button class="btn btn-primary" id="btnNextStep">下一步 →</button>' : '<button class="btn btn-primary" id="btnFootExp">导出 / 打印中心</button>'}`;
    const p = document.getElementById('btnPrevStep'), n = document.getElementById('btnNextStep'), e = document.getElementById('btnFootExp');
    if (p) p.onclick = () => goStep(state.activeStep - 1); if (n) n.onclick = () => goStep(state.activeStep + 1); if (e) e.onclick = openExportModal;
  }
  function goStep(s) { state.activeStep = Math.min(4, Math.max(1, s)); persist(true); window.scrollTo({ top: 0, behavior: 'smooth' }); }

  const TOC_ITEMS = [{ id: 'sec-summary', label: '总览与物资' }, { id: 'sec-s1', label: '阶段 1 · RNP' }, { id: 'sec-s2', label: '阶段 2 · 细胞' }, { id: 'sec-s3', label: '阶段 3 · 电转' }, { id: 'sec-s4', label: '阶段 4 · 孔板' }, { id: 'sec-s5', label: '阶段 5 · 培养' }, { id: 'sec-extra', label: '排错与附录' }];
  function renderProtoToc() {
    const toc = document.getElementById('protoToc'), fab = document.getElementById('tocMobileFab'); if (!toc || !fab) return;
    if (state.activeStep !== 4) { toc.classList.add('hidden'); toc.classList.remove('open-overlay'); fab.classList.add('hidden'); return; }
    toc.classList.remove('hidden'); fab.classList.remove('hidden');
    toc.innerHTML = `<div class="proto-toc-title">PROTOCOL 导航</div>` + TOC_ITEMS.map((it, i) => `<button class="toc-link ${i === 0 ? 'active' : ''}" data-jump="${it.id}">${it.label}</button>`).join('');
    toc.querySelectorAll('[data-jump]').forEach(btn => { btn.onclick = () => { const t = document.getElementById(btn.dataset.jump); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); toc.classList.remove('open-overlay'); }; });
    updateActiveToc();
  }
  function updateActiveToc() {
    if (state.activeStep !== 4) return;
    let cur = TOC_ITEMS[0].id;
    TOC_ITEMS.forEach(it => { const el = document.getElementById(it.id); if (el && el.getBoundingClientRect().top <= 130) cur = it.id; });
    document.querySelectorAll('#protoToc .toc-link').forEach(b => b.classList.toggle('active', b.dataset.jump === cur));
  }
// ==================== STEP 1 ====================
  function openBufferGuideModal() {
    const html = Object.values(E.BUFFER_GUIDES).map(g => `<div class="metric-tile" style="margin-bottom:10px;"><div style="font-weight:700;color:var(--primary);margin-bottom:4px;">${esc(g.label)}</div><div style="font-size:13px;">${esc(g.desc)}</div>${g.bullets.length ? `<ul style="margin:5px 0 0 18px;font-size:12.5px;">${g.bullets.map(b => `<li>${esc(b)}</li>`).join('')}</ul>` : ''}</div>`).join('');
    openModal('Neon™ NxT 重悬缓冲液官方选用指南', html, `<button class="btn btn-primary" onclick="NeonApp.closeModal()">知道了</button>`);
  }

  function filterSamples(list) {
    const q = (smpSearchTerm || '').trim().toLowerCase(); if (!q) return list;
    return list.filter(s => `${s.label} ${E.findById(store.cells, s.cellId)?.name || ''} ${s.subline || ''} ${s.editType} ${s.buffer} ${E.findById(store.reagents.sgrnas, s.sgrnaId)?.name || ''} ${E.findById(store.reagents.donors, s.donorId)?.name || ''} ${s.note || ''}`.toLowerCase().includes(q));
  }

  function renderStep1(root) {
    const cfg = state.config, visible = filterSamples(state.samples);
    root.innerHTML = `<div class="card">
        <div class="card-header"><h2 class="card-title">全局实验设定</h2><button class="btn btn-ghost btn-sm" id="btnBufGuide">ⓘ Buffer 选用指南</button></div>
        <div class="global-bar" style="grid-template-columns:repeat(auto-fit,minmax(170px,1fr));">
          <div class="field"><label>枪头规格</label><select id="cfgTipSize"><option value="10" ${cfg.tipSize == 10 ? 'selected' : ''}>10 µL (E10 · 2 mL/管)</option><option value="100" ${cfg.tipSize == 100 ? 'selected' : ''}>100 µL (E100 · 2 mL/管)</option></select></div>
          <div class="field"><label>电转管分管策略</label><select id="cfgTubeSplit"><option value="strict" ${(cfg.tubeSplitMode || 'strict') === 'strict' ? 'selected' : ''}>严格防污染（亚株+载荷）</option><option value="save" ${cfg.tubeSplitMode === 'save' ? 'selected' : ''}>省管模式（同载荷共用）</option></select></div>
          <div class="field"><label>配液离心管</label><select id="cfgMixTube">${['0.6 mL EP 管', '0.2 mL PCR 管', '1.5 mL EP 管'].map(t => `<option value="${t}" ${cfg.mixTubeType === t ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
          <div class="field"><label>小分子添加剂</label><select id="cfgAdditiveId"><option value="none" ${cfg.additiveId === 'none' ? 'selected' : ''}>无（仅完全培养基）</option><option value="m3814" ${cfg.additiveId === 'm3814' ? 'selected' : ''}>M3814 (2 µM)</option><option value="hdr_v2" ${cfg.additiveId === 'hdr_v2' ? 'selected' : ''}>HDR Enhancer V2 (1 µM)</option><option value="custom" ${cfg.additiveId === 'custom' ? 'selected' : ''}>自定义添加剂</option></select></div>
          <div class="field"><label>双抗 (P/S) 时机</label><select id="cfgAbTiming"><option value="delayed_4_6h" ${cfg.antibioticTiming === 'delayed_4_6h' ? 'selected' : ''}>0h 无双抗，4–6h 补双抗</option><option value="at_24h" ${cfg.antibioticTiming === 'at_24h' ? 'selected' : ''}>前 24h 无双抗，换液恢复</option><option value="immediate_0h" ${cfg.antibioticTiming === 'immediate_0h' ? 'selected' : ''}>0h 直接含双抗（不推荐）</option></select></div>
        </div>
        ${cfg.additiveId !== 'none' ? `<div class="additive-row"><div class="field"><label>名称</label><input class="input" id="cfgAddName" value="${esc(cfg.additiveName)}" /></div><div class="field"><label>母液(mM)</label><input type="number" step="0.01" class="input" id="cfgAddStock" value="${cfg.additiveStock_mM}" /></div><div class="field"><label>终浓度(µM)</label><input type="number" step="0.1" class="input" id="cfgAddFinal" value="${cfg.additiveFinal_uM}" /></div><div class="field"><label>撤药(h)</label><input type="number" class="input" id="cfgAddWash" value="${cfg.additiveWashout_h}" /></div></div>` : ''}
      </div>
      <div class="card">
        <div class="card-header">
          <div><h2 class="card-title">样本与电转矩阵</h2><div class="card-sub">同细胞系有不同基因型时填「亚株」（如 WT / Mut）；表格表头悬停可查看完整说明</div></div>
          <div style="display:flex;gap:7px;flex-wrap:wrap;align-items:center;">
            <input class="search-input" id="smpSearch" value="${esc(smpSearchTerm)}" placeholder="🔍 搜样本 / 亚株 / sgRNA..." />
            <div class="seg" style="width:128px;"><button type="button" class="${state.viewMode === 'cards' ? 'active' : ''}" id="btnViewCards">卡片</button><button type="button" class="${state.viewMode === 'batch' ? 'active' : ''}" id="btnViewBatch">表格</button></div>
            <button class="btn btn-secondary btn-sm" id="btnOpenOptimizer">⚡ 摸条件</button>
            <button class="btn btn-primary btn-sm" id="btnAddSample">+ 添加样本</button>
          </div>
        </div>
        ${visible.length ? (state.viewMode === 'batch' ? renderBatchTableHtml(visible) : renderSampleCardsHtml(visible)) : '<p style="color:var(--text-sub);text-align:center;padding:18px 0;">未找到匹配样本</p>'}
      </div>`;
    bindStep1Events(root);
  }

  function renderSampleCardsHtml(list) {
    return list.map(s => {
      const idx = state.samples.indexOf(s), dn = E.findById(store.reagents.donors, s.donorId), isDs = dn && dn.type === 'dsDNA';
      return `<div class="sample-card" data-smp-id="${s.id}">
        <div class="sample-head">
          <div style="display:flex;align-items:center;gap:8px;"><span class="sample-index">#${String(idx + 1).padStart(2, '0')}</span><input class="sample-name-input" data-field="label" value="${esc(s.label)}" title="${esc(s.label)}" />${Number(s.rnpScale || 1) !== 1 ? `<span class="pill pill-warn">${s.rnpScale}× RNP</span>` : ''}</div>
          <div style="display:flex;gap:6px;"><button class="btn btn-xs" data-act="dup">复制</button>${state.samples.length > 1 ? '<button class="btn btn-xs btn-danger-ghost" data-act="del">删除</button>' : ''}</div>
        </div>
        <div class="smp-row-1">
          <div class="field"><label>策略</label><div class="seg"><button type="button" class="${s.editType === 'KO' ? 'active' : ''}" data-et="KO">KO</button><button type="button" class="${s.editType === 'KI' ? 'active ki' : ''}" data-et="KI">KI</button></div></div>
          <div class="field"><label>细胞系</label><select data-field="cellId">${store.cells.map(c => `<option value="${c.id}" ${c.id === s.cellId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}<option value="__ADD_CELL__">＋ 新增细胞系...</option></select></div>
          <div class="field"><label>亚株/基因型</label><input class="input" data-field="subline" value="${esc(s.subline || '')}" placeholder="如 WT" /></div>
          <div class="field"><label>电转条件 (V / ms / p)</label><div class="pulse-group"><div class="pulse-unit"><input type="number" class="input" data-num="voltage" value="${s.voltage}" /><span>V</span></div><div class="pulse-unit"><input type="number" class="input" data-num="width" value="${s.width}" /><span>ms</span></div><div class="pulse-unit"><input type="number" class="input" data-num="pulses" value="${s.pulses}" /><span>p</span></div></div></div>
          <div class="field"><label>重悬 Buffer</label><select data-field="buffer"><option value="Buffer R" ${s.buffer === 'Buffer R' ? 'selected' : ''}>Buffer R</option><option value="GE Buffer" ${s.buffer === 'GE Buffer' ? 'selected' : ''}>GE Buffer</option><option value="Buffer T" ${s.buffer === 'Buffer T' ? 'selected' : ''}>Buffer T</option></select></div>
          <div class="field"><label>细胞(×10⁴/10µL)</label><input type="number" min="1" class="input" style="text-align:center;" data-num="cellsPer10uL" value="${s.cellsPer10uL}" /></div>
        </div>
        <div class="smp-row-2">
          <div class="field"><label>Cas9</label><select data-field="cas9Id">${store.reagents.cas9.map(c => `<option value="${c.id}" ${c.id === s.cas9Id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
          <div class="field"><label>sgRNA</label><select data-field="sgrnaId">${store.reagents.sgrnas.map(g => `<option value="${g.id}" ${g.id === s.sgrnaId ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}<option value="__ADD_SG__">＋ 新增...</option></select></div>
          <div class="field"><label>Donor</label>${s.editType === 'KI' ? `<select data-field="donorId">${store.reagents.donors.map(d => `<option value="${d.id}" ${d.id === s.donorId ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}<option value="__ADD_DN__">＋ 新增...</option></select>` : '<input class="input" disabled value="- (KO)" />'}</div>
          <div class="field"><label>${isDs && s.editType === 'KI' ? 'dsDNA(ng)' : 'Donor(µM)'}</label>${s.editType === 'KI' ? (isDs ? `<input type="number" class="input" style="text-align:center;" data-dsng="${dn.id}" value="${dn.dsTargetNg10 || 500}" />` : `<input type="number" step="0.1" class="input" style="text-align:center;" data-numfloat="donorFinal_uM" value="${s.donorFinal_uM}" />`) : '<input class="input" disabled value="-" />'}</div>
          <div class="field"><label>复孔</label><input type="number" min="1" max="24" class="input" style="text-align:center;" data-num="replicates" value="${s.replicates || 1}" /></div>
          <div class="field"><label>备注</label><input class="input" data-field="note" value="${esc(s.note)}" placeholder="选填..." /></div>
        </div>
      </div>`;
    }).join('');
  }

  function renderBatchTableHtml(list) {
    return `<div style="margin-bottom:8px;"><button class="btn btn-xs" id="btnFillDownCell">↓ 第一行细胞/参数向下填充</button></div>
      <div class="table-wrap"><table class="batch-excel">
        <thead><tr>
          <th style="min-width:118px;" title="样本显示名称；未手动改名时，切换细胞系或亚株会自动按 #1 起编号">样本名</th>
          <th style="width:52px;" title="KO = 基因敲除 (Knockout)；KI = 基因敲入 (Knock-in，需配合 Donor)">策略</th>
          <th style="min-width:104px;" title="选择细胞系后自动带入官方推荐电转参数与细胞数">细胞系</th>
          <th style="width:68px;" title="选填基因型/批次标签（如 WT / Mut）；不同亚株在表 3 自动分开离心计算">亚株</th>
          <th style="width:128px;" title="电转参数：电压 (V) / 脉宽 (ms) / 脉冲数 (pulses)">V / ms / p</th>
          <th style="width:66px;" title="重悬缓冲液：R = Buffer R (标准)；GE = GE Buffer (KI 专用)；T = Buffer T (≥1900V / 难转染)">Buffer</th>
          <th style="width:54px;" title="计划每 10 µL 电转反应装入的细胞数（×10⁴ 个，配制 12 µL 时自动 ×1.2）">细胞</th>
          <th style="min-width:96px;" title="选择靶向 sgRNA（下拉底部可快捷新增）">sgRNA</th>
          <th style="min-width:136px;" title="选择 KI 修复模板（ssODN 或 dsDNA；KO 无需选择）">Donor</th>
          <th style="width:56px;" title="Donor 用量：ssODN 填终浓度 (µM，默认 3)；dsDNA 填每 10 µL 质量 (ng，默认 500)">量</th>
          <th style="width:46px;" title="相同条件重复电转的管数">复孔</th>
          <th style="width:68px;" title="复 = 复制此行；删 = 删除此行">操作</th>
        </tr></thead>
        <tbody>${list.map(s => {
          const dn = E.findById(store.reagents.donors, s.donorId), isDs = dn && dn.type === 'dsDNA';
          const sg = E.findById(store.reagents.sgrnas, s.sgrnaId);
          return `<tr data-smp-id="${s.id}">
            <td><input class="ex-in" data-field="label" value="${esc(s.label)}" title="${esc(s.label)}" /></td>
            <td><select class="ex-sel" data-field="editType"><option value="KO" ${s.editType === 'KO' ? 'selected' : ''}>KO</option><option value="KI" ${s.editType === 'KI' ? 'selected' : ''}>KI</option></select></td>
            <td><select class="ex-sel" data-field="cellId" title="${esc(E.findById(store.cells, s.cellId)?.name || '')}">${store.cells.map(c => `<option value="${c.id}" ${c.id === s.cellId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}<option value="__ADD_CELL__">＋ 新增...</option></select></td>
            <td><input class="ex-in ex-num" data-field="subline" value="${esc(s.subline || '')}" placeholder="WT" title="选填亚株/基因型" /></td>
            <td><div class="ex-pulse"><input type="number" class="ex-in ex-num" data-num="voltage" value="${s.voltage}" title="电压 (V)" /><input type="number" class="ex-in ex-num" data-num="width" value="${s.width}" title="脉宽 (ms)" /><input type="number" class="ex-in ex-num" data-num="pulses" value="${s.pulses}" title="脉冲数 (p)" /></div></td>
            <td><select class="ex-sel" data-field="buffer" title="${esc(s.buffer)}"><option value="Buffer R" ${s.buffer === 'Buffer R' ? 'selected' : ''}>R</option><option value="GE Buffer" ${s.buffer === 'GE Buffer' ? 'selected' : ''}>GE</option><option value="Buffer T" ${s.buffer === 'Buffer T' ? 'selected' : ''}>T</option></select></td>
            <td><input type="number" class="ex-in ex-num" data-num="cellsPer10uL" value="${s.cellsPer10uL}" title="${s.cellsPer10uL}×10⁴/10µL（配12µL自动×1.2）" /></td>
            <td><select class="ex-sel" data-field="sgrnaId" title="${esc(sg?.name || '')}">${store.reagents.sgrnas.map(g => `<option value="${g.id}" ${g.id === s.sgrnaId ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}<option value="__ADD_SG__">＋ 新增...</option></select></td>
            <td>${s.editType === 'KI' ? `<select class="ex-sel" data-field="donorId" title="${esc(dn?.name || '')}">${store.reagents.donors.map(d => `<option value="${d.id}" ${d.id === s.donorId ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}<option value="__ADD_DN__">＋ 新增...</option></select>` : '<span class="ex-dash">-</span>'}</td>
            <td>${s.editType === 'KI' ? (isDs ? `<input type="number" class="ex-in ex-num" data-dsng="${dn.id}" value="${dn.dsTargetNg10 || 500}" title="dsDNA 用量 (ng/10µL)" />` : `<input type="number" step="0.1" class="ex-in ex-num" data-numfloat="donorFinal_uM" value="${s.donorFinal_uM}" title="ssODN 终浓度 (µM)" />`) : '<span class="ex-dash">-</span>'}</td>
            <td><input type="number" min="1" class="ex-in ex-num" data-num="replicates" value="${s.replicates || 1}" title="复孔数" /></td>
            <td><div class="ex-act"><button class="btn btn-xs" data-act="dup" title="复制此行">复</button>${state.samples.length > 1 ? '<button class="btn btn-xs btn-danger-ghost" data-act="del" title="删除此行">删</button>' : ''}</div></td>
          </tr>`;
        }).join('')}</tbody>
      </table></div>`;
  }

  function bindStep1Events(root) {
    const cfg = state.config;
    document.getElementById('btnBufGuide').onclick = openBufferGuideModal;
    document.getElementById('cfgTipSize').onchange = e => { pushUndo(); cfg.tipSize = Number(e.target.value); persist(true); };
    document.getElementById('cfgTubeSplit').onchange = e => { pushUndo(); cfg.tubeSplitMode = e.target.value; persist(true); };
    document.getElementById('cfgMixTube').onchange = e => { cfg.mixTubeType = e.target.value; persist(true); };
    document.getElementById('cfgAbTiming').onchange = e => { cfg.antibioticTiming = e.target.value; persist(true); };
    document.getElementById('cfgAdditiveId').onchange = e => { cfg.additiveId = e.target.value; const p = E.ADDITIVE_PRESETS[cfg.additiveId]; if (p && cfg.additiveId !== 'none') { cfg.additiveName = p.name; cfg.additiveStock_mM = p.stock_mM; cfg.additiveFinal_uM = p.final_uM; cfg.additiveWashout_h = p.washout_h; } persist(true); };
    [['cfgAddName', 'additiveName', false], ['cfgAddStock', 'additiveStock_mM', true], ['cfgAddFinal', 'additiveFinal_uM', true], ['cfgAddWash', 'additiveWashout_h', true]].forEach(([id, k, num]) => { const el = document.getElementById(id); if (el) el.onchange = () => { cfg[k] = num ? (Number(el.value) || 0) : el.value; persist(true); }; });
    const ss = document.getElementById('smpSearch'); if (ss) ss.oninput = e => { smpSearchTerm = e.target.value; renderStep1(root); const x = document.getElementById('smpSearch'); if (x) { x.focus(); x.setSelectionRange(x.value.length, x.value.length); } };
    document.getElementById('btnViewCards').onclick = () => { state.viewMode = 'cards'; persist(true); };
    document.getElementById('btnViewBatch').onclick = () => { state.viewMode = 'batch'; persist(true); };
    document.getElementById('btnOpenOptimizer').onclick = openOptimizerModal;
    document.getElementById('btnAddSample').onclick = () => { pushUndo(); const b = state.samples[state.samples.length - 1] || {}, c = E.findById(store.cells, b.cellId || 'thp1'); state.samples.push(E.makeSample({ ...b, id: E.uid('smp'), label: nextCellSampleLabel(c.id, b.subline || ''), customLabel: false, replicates: 1, bufferManual: false }, c, cfg.donorFinal_uM)); persist(true); };
    const fillBtn = document.getElementById('btnFillDownCell'); if (fillBtn) fillBtn.onclick = () => { pushUndo(); const f = state.samples[0]; state.samples.forEach(s => { s.cellId = f.cellId; s.cas9Id = f.cas9Id; s.voltage = f.voltage; s.width = f.width; s.pulses = f.pulses; s.cellsPer10uL = f.cellsPer10uL; }); persist(true); showToast('已向下填充细胞系与参数', true); };
    root.querySelectorAll('[data-smp-id]').forEach(container => {
      const smp = state.samples.find(x => x.id === container.dataset.smpId); if (!smp) return;
      const setEditType = t => { pushUndo(); smp.editType = t; if (smp.buffer !== 'Buffer T') smp.buffer = t === 'KI' ? 'GE Buffer' : 'Buffer R'; if (t === 'KI' && (!smp.donorFinal_uM || Number(smp.donorFinal_uM) <= 0)) smp.donorFinal_uM = cfg.donorFinal_uM || 3; persist(true); };
      container.querySelectorAll('[data-et]').forEach(b => { b.onclick = () => setEditType(b.dataset.et); });
      container.querySelectorAll('[data-act]').forEach(b => { b.onclick = () => { if (b.dataset.act === 'dup') { pushUndo(); state.samples.push({ ...smp, id: E.uid('smp'), label: nextCellSampleLabel(smp.cellId, smp.subline || ''), customLabel: false, bufferManual: false }); persist(true); } else if (b.dataset.act === 'del' && state.samples.length > 1) { pushUndo(); state.samples = state.samples.filter(x => x.id !== smp.id); persist(true); showToast('已删除样本', true); } }; });
      container.querySelectorAll('[data-field]').forEach(el => {
        const f = el.dataset.field;
        if (el.tagName === 'SELECT') {
          el.onchange = () => {
            if (el.value === '__ADD_CELL__') { renderAll(); openCellModal(true); return; }
            if (el.value === '__ADD_SG__') { renderAll(); openReagentModal('sgrnas'); return; }
            if (el.value === '__ADD_DN__') { renderAll(); openReagentModal('donors'); return; }
            if (f === 'editType') { setEditType(el.value); return; }
            pushUndo(); smp[f] = el.value; if (f === 'buffer') smp.bufferManual = true;
            if (f === 'cellId') { const c = E.findById(store.cells, el.value); if (c) { if (!smp.customLabel) smp.label = nextCellSampleLabel(c.id, smp.subline || '', smp.id); smp.voltage = c.voltage; smp.width = c.width; smp.pulses = c.pulses; smp.cellsPer10uL = c.cellsPer10uL; } }
            persist(true);
          };
        } else if (f === 'subline') { el.onchange = () => { pushUndo(); smp.subline = el.value.trim(); if (!smp.customLabel) smp.label = nextCellSampleLabel(smp.cellId, smp.subline, smp.id); persist(true); }; }
        else if (f === 'label') { el.oninput = () => { smp.label = el.value; smp.customLabel = el.value.trim().length > 0; E.saveStore(store); }; el.onblur = () => { if (!smp.label.trim()) { smp.customLabel = false; smp.label = nextCellSampleLabel(smp.cellId, smp.subline || '', smp.id); } renderAll(); }; }
        else { el.oninput = () => { smp[f] = el.value; E.saveStore(store); }; el.onblur = () => renderAll(); }
      });
      container.querySelectorAll('[data-num]').forEach(el => { el.onchange = () => { pushUndo(); smp[el.dataset.num] = Math.max(1, Number(el.value) || 1); persist(true); }; });
      container.querySelectorAll('[data-numfloat]').forEach(el => { el.onchange = () => { pushUndo(); smp[el.dataset.numfloat] = Math.max(0.1, Number(el.value) || 3); persist(true); }; });
      container.querySelectorAll('[data-dsng]').forEach(el => { el.onchange = () => { const d = store.reagents.donors.find(x => x.id === el.dataset.dsng); if (d) { pushUndo(); d.dsTargetNg10 = Math.max(10, Number(el.value) || 500); persist(true); } }; });
    });
  }

  function buildCenteredSeq(center, count, step, minVal) {
    const start = center - Math.floor((count - 1) / 2) * step;
    let arr = Array.from({ length: count }, (_, i) => E.round(start + i * step, 1));
    if (arr[0] < minVal) { const shift = Math.ceil((minVal - arr[0]) / step) * step; arr = arr.map(v => E.round(v + shift, 1)); }
    return arr;
  }

  function openOptimizerModal() {
    const initCell = E.findById(store.cells, state.samples[0]?.cellId || 'thp1'), defDenStep = initCell.cellsPer10uL >= 20 ? 10 : (initCell.cellsPer10uL >= 10 ? 5 : 4);
    openModal('⚡ 摸条件梯度 & 批量矩阵生成器', `<div class="form-grid" style="margin-bottom:12px;"><div class="field"><label>目标细胞系</label><select id="optCell">${store.cells.map(c => `<option value="${c.id}" ${c.id === initCell.id ? 'selected' : ''}>${esc(c.name)} (${c.voltage}V/${c.width}ms/${c.pulses}p · ${c.cellsPer10uL}万)</option>`).join('')}</select></div><div class="field"><label>生成方式</label><select id="optMode"><option value="replace">替换当前样本</option><option value="append">追加到现有样本后</option></select></div></div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px;">
        <div class="metric-tile"><div style="font-weight:700;margin-bottom:6px;">1. 电转参数梯度</div><div class="form-grid" style="grid-template-columns:1.2fr 0.8fr 0.9fr;gap:6px;margin-bottom:6px;"><div class="field"><label>维度</label><select id="optEpAxis"><option value="voltage">电压(V)</option><option value="width">脉宽(ms)</option><option value="pulses">脉冲(p)</option></select></div><div class="field"><label>管数</label><input type="number" min="2" max="12" class="input" id="optEpCount" value="3" /></div><div class="field"><label>步进</label><input type="number" min="1" class="input" id="optEpStep" value="100" /></div></div><div class="metric-sub" id="optEpPrev" style="margin-bottom:8px;color:var(--primary);font-weight:600;"></div><button class="btn btn-secondary btn-xs" id="optVolt">生成电转梯度</button></div>
        <div class="metric-tile"><div style="font-weight:700;margin-bottom:6px;">2. Donor 终浓度梯度 (KI)</div><div class="form-grid" style="grid-template-columns:1fr 1fr 1fr;gap:6px;margin-bottom:6px;"><div class="field"><label>KI管数</label><input type="number" min="2" max="12" class="input" id="optDnCount" value="4" /></div><div class="field"><label>起始µM</label><input type="number" min="0.1" step="0.5" class="input" id="optDnStart" value="1" /></div><div class="field"><label>步进µM</label><input type="number" min="0.1" step="0.5" class="input" id="optDnStep" value="1" /></div></div><label style="font-size:11.5px;display:inline-flex;align-items:center;gap:5px;margin-bottom:4px;"><input type="checkbox" id="optDnWithKo" checked /> 附带 KO 对照</label><div class="metric-sub" id="optDnPrev" style="margin-bottom:8px;color:var(--primary);font-weight:600;"></div><button class="btn btn-secondary btn-xs" id="optDonor">生成浓度梯度</button></div>
        <div class="metric-tile"><div style="font-weight:700;margin-bottom:6px;">3. 细胞密度梯度</div><div class="form-grid" style="grid-template-columns:1fr 1fr;gap:6px;margin-bottom:6px;"><div class="field"><label>管数</label><input type="number" min="2" max="10" class="input" id="optDenCount" value="3" /></div><div class="field"><label>步进(×10⁴)</label><input type="number" min="1" class="input" id="optDenStep" value="${defDenStep}" /></div></div><div class="metric-sub" id="optDenPrev" style="margin-bottom:8px;color:var(--primary);font-weight:600;"></div><button class="btn btn-secondary btn-xs" id="optDens">生成密度梯度</button></div>
        <div class="metric-tile"><div style="font-weight:700;margin-bottom:6px;">4. RNP 浓度倍数梯度</div><div class="form-grid" style="grid-template-columns:1fr 1fr 1fr;gap:6px;margin-bottom:6px;"><div class="field"><label>管数</label><input type="number" min="2" max="8" class="input" id="optRnpCount" value="3" /></div><div class="field"><label>起始倍</label><input type="number" min="0.25" step="0.25" class="input" id="optRnpStart" value="0.5" /></div><div class="field"><label>步进倍</label><input type="number" min="0.25" step="0.25" class="input" id="optRnpStep" value="0.5" /></div></div><div class="metric-sub" id="optRnpPrev" style="margin-bottom:8px;color:var(--primary);font-weight:600;"></div><button class="btn btn-secondary btn-xs" id="optRnp">生成 RNP 梯度</button></div>
      </div><div class="metric-tile" style="margin-top:10px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;"><div><strong>5. 按试剂库批量生成</strong><div class="metric-sub">按现有 ${store.reagents.sgrnas.length} 条 sgRNA × Donor 建行</div></div><button class="btn btn-secondary btn-sm" id="optMatrix">批量生成</button></div>`, `<button class="btn" onclick="NeonApp.closeModal()">关闭</button>`);
    const gc = () => E.findById(store.cells, document.getElementById('optCell').value);
    const apply = arr => { pushUndo(); state.runOrderIds = []; state.samples = document.getElementById('optMode').value === 'append' ? state.samples.concat(arr) : arr; state.viewMode = 'batch'; closeModal(); persist(true); showToast(`已生成 ${arr.length} 管样本`, true); };
    const getEp = () => { const c = gc(), ax = document.getElementById('optEpAxis').value; return { c, ax, arr: buildCenteredSeq(ax === 'voltage' ? c.voltage : ax === 'width' ? c.width : c.pulses, Math.max(2, Math.min(12, parseInt(document.getElementById('optEpCount').value, 10) || 3)), Math.max(1, Number(document.getElementById('optEpStep').value) || 1), ax === 'voltage' ? 200 : 1) }; };
    const getDn = () => ({ withKo: document.getElementById('optDnWithKo').checked, arr: Array.from({ length: Math.max(2, Math.min(12, parseInt(document.getElementById('optDnCount').value, 10) || 4)) }, (_, i) => E.round((Math.max(0.1, Number(document.getElementById('optDnStart').value) || 1)) + i * (Math.max(0.1, Number(document.getElementById('optDnStep').value) || 1)), 2)) });
    const getDe = () => { const c = gc(); return { c, arr: buildCenteredSeq(c.cellsPer10uL, Math.max(2, Math.min(10, parseInt(document.getElementById('optDenCount').value, 10) || 3)), Math.max(1, Number(document.getElementById('optDenStep').value) || 5), 2) }; };
    const getRn = () => Array.from({ length: Math.max(2, Math.min(8, parseInt(document.getElementById('optRnpCount').value, 10) || 3)) }, (_, i) => E.round((Math.max(0.25, Number(document.getElementById('optRnpStart').value) || 0.5)) + i * (Math.max(0.25, Number(document.getElementById('optRnpStep').value) || 0.5)), 2));
    const prev = () => { const ep = getEp(), u = ep.ax === 'voltage' ? 'V' : ep.ax === 'width' ? 'ms' : 'p'; document.getElementById('optEpPrev').textContent = `基准 ${ep.c.voltage}V/${ep.c.width}ms/${ep.c.pulses}p → ${ep.arr.map(v => `${v}${u}`).join(' / ')}`; const dn = getDn(); document.getElementById('optDnPrev').textContent = `${dn.withKo ? 'KO + ' : ''}KI：${dn.arr.map(v => `${v}µM`).join(' / ')}`; const de = getDe(); document.getElementById('optDenPrev').textContent = `推荐 ${de.c.cellsPer10uL}万 → ${de.arr.map(v => `${v}万`).join(' / ')}`; const rn = getRn(), bc = Number(state.config.cas9Final_uM) || 1.55; document.getElementById('optRnpPrev').textContent = rn.map(s => `${s}×(${E.round(bc * s, 2)}µM)`).join(' / '); };
    document.getElementById('optEpAxis').onchange = e => { document.getElementById('optEpStep').value = e.target.value === 'voltage' ? 100 : e.target.value === 'width' ? 5 : 1; prev(); };
    document.getElementById('optCell').onchange = () => { const c = gc(); document.getElementById('optDenStep').value = c.cellsPer10uL >= 20 ? 10 : (c.cellsPer10uL >= 10 ? 5 : 4); prev(); };
    ['optEpCount', 'optEpStep', 'optDnCount', 'optDnStart', 'optDnStep', 'optDnWithKo', 'optDenCount', 'optDenStep', 'optRnpCount', 'optRnpStart', 'optRnpStep'].forEach(id => { document.getElementById(id).oninput = document.getElementById(id).onchange = prev; });
    prev();
    document.getElementById('optVolt').onclick = () => { const { c, ax, arr } = getEp(), u = ax === 'voltage' ? 'V' : ax === 'width' ? 'ms' : 'p'; apply(arr.map(v => E.makeSample({ label: `${c.name} ${v}${u}`, customLabel: false, cellId: c.id, editType: 'KO', [ax]: v }, c))); };
    document.getElementById('optDonor').onclick = () => { const c = gc(), { withKo, arr } = getDn(), l = []; if (withKo) l.push(E.makeSample({ label: `${c.name} KO对照`, customLabel: false, cellId: c.id, editType: 'KO', buffer: 'Buffer R' }, c)); arr.forEach(u => l.push(E.makeSample({ label: `${c.name} KI ${u}µM`, customLabel: false, cellId: c.id, editType: 'KI', buffer: 'GE Buffer', donorFinal_uM: u }, c))); apply(l); };
    document.getElementById('optDens').onclick = () => { const { c, arr } = getDe(); apply(arr.map(d => E.makeSample({ label: `${c.name} ${d}万`, customLabel: false, cellId: c.id, editType: 'KO', cellsPer10uL: d }, c))); };
    document.getElementById('optRnp').onclick = () => { const c = gc(), arr = getRn(); apply(arr.map(s => E.makeSample({ label: `${c.name} ${s}×RNP`, customLabel: false, cellId: c.id, editType: 'KO', rnpScale: s }, c))); };
    document.getElementById('optMatrix').onclick = () => { const c = gc(); apply(store.reagents.sgrnas.map((g, i) => { const dn = store.reagents.donors[i] || store.reagents.donors[0]; return E.makeSample({ label: `${c.name} ${g.name}`, customLabel: false, cellId: c.id, editType: dn ? 'KI' : 'KO', sgrnaId: g.id, donorId: dn ? dn.id : '' }, c); })); };
  }

  // ==================== STEP 2 ====================
  function renderTable1Html(interactive) {
    const rows = [];
    store.reagents.cas9.forEach((c, i) => { const use = plan.cas9UseMap.get(c.id); if (!interactive && !use) return; rows.push(`<tr><td>${interactive ? `<input class="table-input table-input-text" style="width:136px;" data-t1="cas9" data-i="${i}" data-k="name" value="${esc(c.name)}" />` : `<strong>${esc(c.name)}</strong>`}</td><td>Cas9</td><td>${interactive ? `<input type="number" step="0.1" class="table-input" data-t1="cas9" data-i="${i}" data-k="concMgMl" value="${c.concMgMl}" /> mg/mL` : `${c.concMgMl} mg/mL`}</td><td class="muted-num">≈ ${E.round(E.cas9MgToUm(c.concMgMl, c.mwKda), 1)} µM</td><td><span class="pill">原液</span></td><td>${use ? `接表 2A（共 ${use} µL）` : '<span class="muted-num">未用</span>'}</td>${interactive ? '<td>-</td>' : ''}</tr>`); });
    store.reagents.sgrnas.forEach((g, i) => { const st = plan.sgStatusMap.get(g.id); if (!interactive && !st) return; const altC = g.altTarget_uM || 44, altV = E.calcReconstituteVol(g.volFor100uM, altC); rows.push(`<tr><td>${interactive ? `<input class="table-input table-input-text" style="width:136px;" data-t1="sgrnas" data-i="${i}" data-k="name" value="${esc(g.name)}" />` : `<strong>${esc(g.name)}</strong>`}</td><td>sgRNA</td><td style="white-space:nowrap;">${interactive ? `加 <input type="number" step="0.1" class="table-input" style="width:52px;" data-t1="sgrnas" data-i="${i}" data-k="volFor100uM" value="${g.volFor100uM}" /> µL` : `加 ${g.volFor100uM} µL`}</td><td style="white-space:nowrap;">${interactive ? `<input type="number" class="table-input" style="width:46px;" data-t1="sgrnas" data-i="${i}" data-k="altTarget_uM" value="${altC}" /> µM → <strong>${altV} µL</strong>` : `${altC} µM → <strong>${altV} µL</strong>`}</td><td>${interactive ? `<select class="table-select" data-t1="sgrnas" data-i="${i}" data-k="useStockMode"><option value="100" ${g.useStockMode !== 'alt' ? 'selected' : ''}>100 µM</option><option value="alt" ${g.useStockMode === 'alt' ? 'selected' : ''}>${altC} µM</option></select>` : `<span class="pill pill-blue">${E.getActiveOligoConc(g)} µM</span>`}</td><td>${st ? (st.needDilute ? `稀至 44 µM：<strong>${st.stockTakeUl}+${st.waterAddUl} µL</strong>` : '<span class="text-ok">免稀释，接表 2B</span>') : '<span class="muted-num">未用</span>'}</td>${interactive ? `<td>${store.reagents.sgrnas.length > 1 ? `<button class="row-del-btn" data-t1del="sgrnas" data-i="${i}">×</button>` : ''}</td>` : ''}</tr>`); });
    store.reagents.donors.forEach((d, i) => { const use = plan.donorStatusMap.get(d.id); if (!interactive && !use) return; const isDs = d.type === 'dsDNA', altC = d.altTarget_uM || 72, altV = !isDs ? E.calcReconstituteVol(d.volFor100uM, altC) : E.calcDsReconstituteVol(d.dsTotalNg, d.stockNgUl), rx = plan.reactions.find(r => r.editType === 'KI' && r.donorId === d.id); rows.push(`<tr><td>${interactive ? `<input class="table-input table-input-text" style="width:136px;" data-t1="donors" data-i="${i}" data-k="name" value="${esc(d.name)}" />` : `<strong>${esc(d.name)}</strong>`}</td><td>${esc(d.type)}</td><td style="white-space:nowrap;">${!isDs ? (interactive ? `加 <input type="number" step="0.1" class="table-input" style="width:52px;" data-t1="donors" data-i="${i}" data-k="volFor100uM" value="${d.volFor100uM}" /> µL` : `加 ${d.volFor100uM} µL`) : (interactive ? `<input type="number" step="50" class="table-input" style="width:62px;" data-t1="donors" data-i="${i}" data-k="dsTotalNg" value="${d.dsTotalNg || 1000}" /> ng` : `总 ${d.dsTotalNg || 1000} ng`)}</td><td style="white-space:nowrap;">${!isDs ? (interactive ? `<input type="number" class="table-input" style="width:46px;" data-t1="donors" data-i="${i}" data-k="altTarget_uM" value="${altC}" /> µM → <strong>${altV} µL</strong>` : `${altC} µM → <strong>${altV} µL</strong>`) : (interactive ? `<input type="number" step="50" class="table-input" style="width:62px;" data-t1="donors" data-i="${i}" data-k="stockNgUl" value="${d.stockNgUl || 1000}" /> ng/µL → <strong>${altV} µL</strong>` : `${d.stockNgUl || 1000} ng/µL → <strong>${altV} µL</strong>`)}</td><td>${!isDs ? (interactive ? `<select class="table-select" data-t1="donors" data-i="${i}" data-k="useStockMode"><option value="100" ${d.useStockMode !== 'alt' ? 'selected' : ''}>100 µM</option><option value="alt" ${d.useStockMode === 'alt' ? 'selected' : ''}>${altC} µM</option></select>` : `<span class="pill pill-purple">${E.getActiveOligoConc(d)} µM</span>`) : (interactive ? `<input type="number" step="50" class="table-input" style="width:58px;" data-t1="donors" data-i="${i}" data-k="dsTargetNg10" value="${d.dsTargetNg10 || 500}" /> ng/管` : `<span class="pill pill-purple">${d.dsTargetNg10 || 500} ng/管</span>`)}</td><td>${use ? (rx ? `接表 2B（${rx.donorVolUl} µL/管，共 ${use} µL）` : `接表 2B（共 ${use} µL）`) : '<span class="muted-num">未用</span>'}</td>${interactive ? `<td>${store.reagents.donors.length > 1 ? `<button class="row-del-btn" data-t1del="donors" data-i="${i}">×</button>` : ''}</td>` : ''}</tr>`); });
    return `<div class="table-caption"><span>表 1 · 干粉溶解与母液设置（均用无菌无酶水溶解/稀释）</span>${interactive ? '<div style="display:flex;gap:6px;"><button class="btn btn-xs btn-secondary" id="t1AddSg">+ sgRNA</button><button class="btn btn-xs btn-secondary" id="t1AddDn">+ Donor</button></div>' : ''}</div><div class="table-wrap"><table><thead><tr><th style="min-width:142px;">试剂</th><th>类型</th><th>100 µM 水 / 干粉</th><th>自定义水体积</th><th>当前母液 / 用量</th><th>下一步衔接</th>${interactive ? '<th style="width:32px;"></th>' : ''}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
  }

  function renderTable2Html(simplified = false) {
    const tube = esc(state.config.mixTubeType || '0.6 mL EP 管');
    const wf = simplified ? '' : `<div class="workflow-box"><strong>标准两步法流程：</strong><ol><li><strong>Step A</strong>：按<strong>表 2A</strong> 按 Buffer 配好大管 36 µM Cas9 总 Mix。</li><li><strong>Step B</strong>：按<strong>表 2B</strong> 分装至各 sgRNA 管加 44 µM sgRNA，<strong>室温孵育 10–20 min</strong>（室温暂存 ≤ 1 h）。</li><li><strong>Step C</strong>：瞬离 3–5 s 分装至 ${tube}，KI 组加对应 Donor 混匀。</li><li><strong>Step D</strong>：加表 3 细胞至 ${plan.rxnTotalUl} µL，吸 ${plan.aspirateUl} µL 在 <strong>15 min 内</strong>电完（≤ 30 min）。</li></ol></div>`;
    const t2a = simplified
      ? `<div class="table-caption">表 2A · Cas9 悬液总 Mix（36 µM，按 Buffer）</div><div class="table-wrap" style="margin-bottom:10px;"><table><thead><tr><th>Buffer</th><th>加 Cas9 原液</th><th>加 Buffer</th></tr></thead><tbody>${plan.cas9MasterMixes.map(p => `<tr><td><span class="pill ${p.buffer === 'GE Buffer' ? 'pill-purple' : 'pill-blue'}">${esc(p.buffer)}</span></td><td class="highlight-val num">${p.stockUl} µL</td><td class="highlight-val num">${p.bufUl} µL</td></tr>`).join('')}</tbody></table></div>`
      : `<div class="table-caption">表 2A · Cas9 悬液总 Mix（36 µM，按 Buffer 合并）</div><div class="table-wrap" style="margin-bottom:14px;"><table><thead><tr><th>Cas9</th><th>Buffer</th><th>涵盖 sgRNA</th><th>管数 (+余量)</th><th>加 Cas9 原液</th><th>加 Buffer</th><th>总体积</th></tr></thead><tbody>${plan.cas9MasterMixes.map(p => `<tr><td><strong>${esc(p.cas9Name)}</strong></td><td><span class="pill ${p.buffer === 'GE Buffer' ? 'pill-purple' : 'pill-blue'}">${esc(p.buffer)}</span></td><td class="ellipsis" title="${esc(p.sgListText)}">${esc(p.sgListText)}</td><td class="muted-num">${p.rxnCount} (+${E.round(p.effRxnCount - p.rxnCount, 2)})</td><td class="highlight-val num">${p.stockUl} µL</td><td class="highlight-val num">${p.bufUl} µL</td><td class="muted-num">${p.totalUl} µL</td></tr>`).join('')}</tbody></table></div>`;
    const t2b = simplified
      ? `<div class="table-caption">表 2B · 各 sgRNA 组装与分装加样</div><div class="table-wrap"><table><thead><tr><th>sgRNA</th><th>Buffer</th><th>取 Cas9 悬液</th><th>加 sgRNA</th><th>每管分装与加样 (→${plan.rxnTotalUl} µL)</th></tr></thead><tbody>${plan.rnpMixes.map(m => `<tr><td><strong>${esc(m.sgrnaName)}</strong>${m.rnpScale !== 1 ? ` <span class="pill">${m.rnpScale}×</span>` : ''}</td><td><span class="pill ${m.buffer === 'GE Buffer' ? 'pill-purple' : 'pill-blue'}">${esc(m.buffer)}</span></td><td class="highlight-val num">${m.cas9SubMixUl} µL</td><td class="highlight-val num">${m.sgWorkMixUl} µL</td><td>${m.branches.map(br => `<div><strong>${br.labels.map(esc).join('、')}</strong>：${br.rnpVolUl} µL RNP${br.editType === 'KI' ? ` + <strong>${br.donorVolUl} µL ${esc(br.donorName)}</strong>` : (br.padVolUl > 0 ? ` + ${br.padVolUl} µL 补液` : '')} + ${br.cellVolUl} µL 细胞</div>`).join('')}</td></tr>`).join('')}</tbody></table></div>`
      : `<div class="table-caption">表 2B · 各 sgRNA 组装与 Donor 分装明细</div><div class="table-wrap"><table><thead><tr><th>sgRNA</th><th>Buffer</th><th>管数 (+余量)</th><th>取 Cas9 悬液</th><th>加 sgRNA</th><th>RNP / 摩尔比</th><th>分装与 Donor / 细胞加样</th></tr></thead><tbody>${plan.rnpMixes.map(m => `<tr><td><strong>${esc(m.sgrnaName)}</strong>${m.rnpScale !== 1 ? ` <span class="pill pill-warn">${m.rnpScale}×</span>` : ''}</td><td><span class="pill ${m.buffer === 'GE Buffer' ? 'pill-purple' : 'pill-blue'}">${esc(m.buffer)}</span></td><td class="muted-num">${m.rxnCount} (+${plan.mixExtra})</td><td class="highlight-val num">${m.cas9SubMixUl} µL</td><td class="highlight-val num">${m.sgWorkMixUl} µL <span class="muted-num">(${m.sgWorkConc}µM)</span></td><td class="muted-num">${m.totalRnpMixUl} µL · ${m.molarRatio}:1</td><td style="font-size:12px;">${m.branches.map(br => `<div><strong>${br.labels.map(esc).join('、')}</strong>：${br.rnpVolUl} µL RNP${br.editType === 'KI' ? ` + <strong style="color:var(--purple);">${br.donorVolUl} µL ${esc(br.donorName)}</strong> (${br.donorType === 'ssODN' ? br.donorFinal_uM + 'µM' : br.dsTargetNg + 'ng'})` : (br.padVolUl > 0 ? ` + 补 ${br.padVolUl} µL` : '')} + ${br.cellVolUl} µL 细胞</div>`).join('')}</td></tr>`).join('')}</tbody></table></div>`;
    return `${wf}${t2a}${t2b}`;
  }

  function renderUntreatedNoteHtml(forPrint = false) {
    if (!state.plate.includeUntreated || !plan.uniqueCellMeta.length) return '';
    const isFormula = forPrint && state.plate.printFormulaMode !== false;
    const items = plan.uniqueCellMeta.map(cm => isFormula ? `<strong>${esc(cm.display)}</strong> (${cm.cellsM}×10⁶)：<strong>${cm.cellsM} ÷ C = <span class="formula-blank"></span> mL</strong>（补培养基至 ${plan.culture.wellVol_uL} µL）` : `<strong>${esc(cm.display)}</strong>：另取 <strong class="highlight-val">${cm.takeUl} µL</strong> 悬液 (${cm.cellsWan}×10⁴) + ${cm.addMedUl} µL 培养基`).join('；');
    return `<div style="margin-top:8px;padding:7px 11px;border-radius:8px;background:var(--surface-soft);border:1px dashed var(--border-strong);font-size:12px;color:var(--text-sub);">未电转对照孔（无需进 Buffer 洗涤，直接从原瓶取）：${items}</div>`;
  }

  function renderTable3Html(mode = 'edit') {
    const isPrint = mode === 'print', isFormula = isPrint && state.plate.printFormulaMode !== false, uNote = renderUntreatedNoteHtml(isPrint);
    if (isPrint) return `<div class="table-caption"><span>表 3 · 细胞离心与重悬体积表（各亚株独立离心）</span>${isFormula ? '<span class="muted-num" style="font-weight:400;">C 为现场实测浓度 (×10⁶/mL)</span>' : ''}</div><div class="table-wrap"><table><thead><tr><th>细胞 / 亚株</th><th>Buffer</th>${isFormula ? '<th>所需总细胞</th><th>现场速算：吸取离心 (mL)</th>' : '<th>吸取起始细胞离心</th>'}<th>PBS 洗后加重悬液</th><th>每管加细胞 (→${plan.rxnTotalUl} µL)</th></tr></thead><tbody>${plan.cellGroups.map(cg => `<tr><td><strong>${esc(cg.cellName)}</strong></td><td><span class="pill ${cg.buffer === 'GE Buffer' ? 'pill-purple' : 'pill-blue'}">${esc(cg.buffer)}</span></td>${isFormula ? `<td class="num">${cg.totalCellsText}</td><td><div class="formula-main">${cg.totalCellsM} ÷ C = <span class="formula-blank"></span> mL</div><div class="formula-lookup">${esc(cg.lookupText)}</div></td>` : `<td class="highlight-val num">${esc(cg.harvestText)}</td>`}<td class="highlight-val num">${cg.totalBufUl} µL ${esc(cg.buffer)}</td><td class="num"><strong>${cg.perRxnCellUl} µL</strong></td></tr>`).join('')}</tbody></table></div>${uNote}`;
    return `<div class="table-caption"><span>表 3 · 细胞计数、离心与重悬计算表（按细胞系 + 亚株 + Buffer + 密度分组）</span><label style="font-size:12px;font-weight:600;color:var(--text-sub);display:inline-flex;align-items:center;gap:5px;cursor:pointer;"><input type="checkbox" id="chkPrintFormula" ${state.plate.printFormulaMode !== false ? 'checked' : ''} /> 打印版改为现场速算公式</label></div><div class="table-wrap"><table><thead><tr><th>细胞 / 亚株</th><th>Buffer</th><th>计划/10µL (×10⁴)</th><th>管数 (+余量)</th><th>总细胞</th><th>起始浓度 (×10⁶/mL)</th><th>吸取离心</th><th>洗后加重悬液</th><th>每管加细胞</th></tr></thead><tbody>${plan.cellGroups.map(cg => `<tr><td><strong>${esc(cg.cellName)}</strong></td><td><span class="pill ${cg.buffer === 'GE Buffer' ? 'pill-purple' : 'pill-blue'}">${esc(cg.buffer)}</span></td><td><input type="number" step="1" min="1" class="table-input" data-t3-plan="${cg.key}" value="${cg.cellsPer10uL}" /><div class="muted-num" style="text-align:center;font-size:10.5px;">=${cg.cellsPer12uLWan}万/${plan.rxnTotalUl}µL</div></td><td class="muted-num">${cg.rxnCount} (+${cg.extraRxn})</td><td class="muted-num">${cg.totalCellsText}</td><td><input type="number" step="0.05" min="0.05" class="table-input" data-sub-conc="${cg.cellSubKey}" value="${cg.initConcM}" /></td><td class="highlight-val num">${esc(cg.harvestText)}</td><td class="highlight-val num">${cg.totalBufUl} µL ${esc(cg.buffer)}</td><td class="num">${cg.perRxnCellUl} µL</td></tr>`).join('')}</tbody></table></div>${uNote}`;
  }

  function renderGenCalcResultHtml() {
    const c = Math.max(0.01, Number(genCalc.concM) || 1), t = Math.max(0.1, Number(genCalc.targetWan) || 20), v = Math.max(1, Number(genCalc.totalVolUl) || 1000);
    const takeUl = E.round((t * 10) / c, 1), medUl = E.round(v - takeUl, 1);
    return medUl < 0 ? `<span style="color:var(--danger);font-weight:700;">需吸取 ${takeUl} µL > 目标总体积，请先离心浓缩或调大体积。</span>` : `<span>吸取原细胞悬液：<strong class="highlight-val num">${takeUl} µL</strong></span><span>＋ 补加培养基：<strong class="highlight-val num">${medUl} µL</strong></span><span class="muted-num">（总 ${v} µL，含 ${t} × 10⁴ 细胞）</span>`;
  }

  function renderStep2(root) {
    const cfg = state.config;
    root.innerHTML = `<div class="param-bar"><span class="param-chip">Cas9 <input type="number" step="0.05" id="pCas9" value="${cfg.cas9Final_uM}" /> µM</span><span class="param-chip">sgRNA <input type="number" step="0.05" id="pSg" value="${cfg.sgFinal_uM}" /> µM</span><span class="param-chip">Donor <input type="number" step="0.1" id="pDn" value="${cfg.donorFinal_uM}" /> µM</span><span class="param-chip">Mix 多配 +<input type="number" step="0.1" min="0" id="pMixEx" value="${cfg.mixExtraRxn}" /> 份</span><span class="param-chip">细胞多配 +<input type="number" step="0.1" min="0" id="pCellEx" value="${cfg.cellExtraRxn}" /> 份</span>${cfg.trackInventory ? '<button class="btn btn-secondary btn-xs" style="margin-left:auto;" id="btnDeductStock">确认扣减库存</button>' : ''}</div><div class="card">${renderTable1Html(true)}</div><div class="card">${renderTable2Html(false)}</div><div class="card">${renderTable3Html('edit')}<details class="drawer" style="margin-top:12px;"><summary>🧮 通用细胞计数 / 稀释计算器（日常铺板与传代通用）</summary><div class="drawer-body"><div class="calc-inline-grid"><div class="field"><label>起始浓度 (×10⁶/mL)</label><input type="number" step="0.05" min="0.01" class="input" id="gcConc" value="${genCalc.concM}" /></div><div class="field"><label>目标细胞数 (×10⁴)</label><input type="number" step="1" min="0.1" class="input" id="gcTarget" value="${genCalc.targetWan}" /></div><div class="field"><label>目标总体积 (µL)</label><input type="number" step="50" min="10" class="input" id="gcVol" value="${genCalc.totalVolUl}" /></div></div><div class="calc-result-box" id="gcResult">${renderGenCalcResultHtml()}</div></div></details></div>`;
    [['pCas9', 'cas9Final_uM', 0.1], ['pSg', 'sgFinal_uM', 0.1], ['pMixEx', 'mixExtraRxn', 0], ['pCellEx', 'cellExtraRxn', 0]].forEach(([id, k, min]) => { document.getElementById(id).onchange = e => { pushUndo(); cfg[k] = Math.max(min, Number(e.target.value) || 0); persist(true); }; });
    document.getElementById('pDn').onchange = e => { pushUndo(); const oldV = Number(cfg.donorFinal_uM), nv = Math.max(0.1, Number(e.target.value) || 3); cfg.donorFinal_uM = nv; state.samples.forEach(s => { if (Number(s.donorFinal_uM) === oldV) s.donorFinal_uM = nv; }); persist(true); };
    document.getElementById('chkPrintFormula').onchange = e => { state.plate.printFormulaMode = e.target.checked; E.saveStore(store); };
    const ded = document.getElementById('btnDeductStock'); if (ded) ded.onclick = openDeductModal;
    root.querySelectorAll('[data-t1]').forEach(el => { el.onchange = () => { pushUndo(); const it = store.reagents[el.dataset.t1][Number(el.dataset.i)]; if (it) it[el.dataset.k] = el.type === 'number' ? Number(el.value) : el.value; persist(true); }; });
    root.querySelectorAll('[data-t1del]').forEach(b => { b.onclick = () => { pushUndo(); store.reagents[b.dataset.t1del].splice(Number(b.dataset.i), 1); repairReferences(); persist(true); showToast('已删除试剂', true); }; });
    document.getElementById('t1AddSg').onclick = () => { pushUndo(); store.reagents.sgrnas.push({ id: E.uid('sg'), name: `sgRNA-${store.reagents.sgrnas.length + 1}`, volFor100uM: 7.5, altTarget_uM: 44, useStockMode: '100', remainingUl: '', targetGene: '', seq: '', primerF: '', primerR: '', ampliconBp: '' }); persist(true); };
    document.getElementById('t1AddDn').onclick = () => { pushUndo(); store.reagents.donors.push({ id: E.uid('dn'), name: `Donor-${store.reagents.donors.length + 1}`, type: 'ssODN', volFor100uM: 9.0, altTarget_uM: 72, useStockMode: '100', dsTotalNg: 1000, stockNgUl: 1000, dsTargetNg10: 500, remainingUl: '', targetGene: '', seq: '' }); persist(true); };
    root.querySelectorAll('[data-sub-conc]').forEach(el => { el.onchange = () => { if (!state.sublineConcs) state.sublineConcs = {}; state.sublineConcs[el.dataset.subConc] = Math.max(0.05, Number(el.value) || 1.0); persist(true); }; });
    root.querySelectorAll('[data-t3-plan]').forEach(el => { el.onchange = () => { const cg = plan.cellGroups.find(x => x.key === el.dataset.t3Plan); if (!cg) return; pushUndo(); const v = Math.max(1, Number(el.value) || 20); cg.sampleIds.forEach(sid => { const s = state.samples.find(x => x.id === sid); if (s) s.cellsPer10uL = v; }); persist(true); }; });
    const syncGc = () => { genCalc.concM = Number(document.getElementById('gcConc').value) || 1; genCalc.targetWan = Number(document.getElementById('gcTarget').value) || 20; genCalc.totalVolUl = Number(document.getElementById('gcVol').value) || 1000; document.getElementById('gcResult').innerHTML = renderGenCalcResultHtml(); };
    ['gcConc', 'gcTarget', 'gcVol'].forEach(id => { const el = document.getElementById(id); if (el) el.oninput = el.onchange = syncGc; });
  }
// ==================== STEP 3 ====================
  function renderPlateHtml(interactive = true) {
    const pl = state.plate, meta = E.PLATE_FORMATS[pl.format] || E.PLATE_FORMATS[12];
    const pCount = plan.culture.plateCount || 1, { getStyle, legend } = X.getPlateColorMap(state);
    ensurePlateNames(pCount);
    const plates = [];
    for (let p = 1; p <= pCount; p++) {
      const pName = pl.plateNames[p - 1] || `板 ${p}`;
      const cells = ['<div></div>'];
      for (let c = 1; c <= meta.cols; c++) cells.push(`<div class="plate-col-head">${c}</div>`);
      for (let r = 0; r < meta.rows; r++) {
        const ch = String.fromCharCode(65 + r);
        cells.push(`<div class="plate-row-head">${ch}</div>`);
        for (let c = 1; c <= meta.cols; c++) {
          const shortK = `${ch}${c}`, k = pCount > 1 ? `P${p}-${shortK}` : shortK, it = pl.assignments[k];
          if (it) {
            const st = getStyle(it), sel = interactive && selectedWellKey === k ? ' selected' : '';
            const cls = it.type === 'untreated' ? 'well-untreated' : (it.editType === 'KI' ? 'well-ki' : 'well-ko');
            const sub = it.type === 'untreated' ? 'Untreated' : `${it.editType}·${it.editType === 'KI' ? it.donorName : it.sgrnaName}`;
            cells.push(`<div class="well ${cls}${sel}" ${interactive ? `data-well="${k}"` : ''} style="background:${st.bg};border-color:${st.border};color:${st.text};" title="${esc(k + ' · ' + it.label + (it.paramsText ? ' (' + it.paramsText + ')' : '') + (interactive && it.type === 'reaction' ? ' — 单击互换 / 双击编辑' : ''))}"><div class="well-id">${shortK}</div><div class="well-label">${esc(it.label)}</div><div class="well-sub">${esc(sub)}</div></div>`);
          } else {
            const sel = interactive && selectedWellKey === k ? ' selected' : '';
            cells.push(`<div class="well empty${sel}" ${interactive ? `data-well="${k}"` : ''} title="${k} 空孔"><div class="well-id">${shortK}</div></div>`);
          }
        }
      }
      plates.push(`<div class="plate-shell${pl.format == 96 ? ' plate-96' : ''}"><div class="plate-card-head">${interactive ? `<input class="plate-name-input" data-pname="${p - 1}" value="${esc(pName)}" />` : `<strong>${esc(pName)}</strong>`}<span class="muted-num">${pl.format} 孔板 · P${p}/${pCount} · ${pl.wellVol_uL} µL/孔</span></div><div class="plate-grid" style="grid-template-columns:24px repeat(${meta.cols}, minmax(0, 1fr));">${cells.join('')}</div></div>`);
    }
    const legHtml = legend.length ? `<div class="legend-row">${legend.map(l => `<span class="legend-item"><span class="legend-dot" style="background:${l.style.bg};border-color:${l.style.border};"></span>${esc(l.label)}</span>`).join('')}</div>` : '';
    return `<div class="plate-stack">${plates.join('')}</div>${legHtml}`;
  }

  function renderStep3(root) {
    const pl = state.plate, cu = plan.culture;
    root.innerHTML = `<div class="card">
      <div class="card-header">
        <div><h2 class="card-title">培养孔板与排布</h2><div class="card-sub">单击两孔互换（支持跨板）；双击样本孔直接编辑并全局同步；共 ${cu.totalWells} 孔 / ${cu.plateCount} 块 ${pl.format} 孔板（每孔 ${cu.wellVol_uL} µL，备液 ${cu.prepMedium_mL} mL${cu.additiveEnabled ? ` + ${cu.additiveAdd_uL} µL ${esc(cu.additiveName)}` : ''}）</div></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="btn btn-sm" id="btnPlateSvg">导出 SVG</button>
          <button class="btn btn-primary btn-sm" id="btnPlatePng">导出 PNG</button>
        </div>
      </div>
      <div class="plate-toolbar">
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <select id="plFormat" style="width:auto;">${[6, 12, 24, 48, 96].map(f => `<option value="${f}" ${pl.format == f ? 'selected' : ''}>${f} 孔板</option>`).join('')}</select>
          <label style="font-size:12px;display:inline-flex;align-items:center;gap:4px;">孔体积 <input type="number" step="50" min="50" class="table-input" style="width:68px;" id="plVol" value="${pl.wellVol_uL}" /> µL</label>
          <select id="plColorBy" style="width:auto;"><option value="combo" ${pl.colorBy === 'combo' ? 'selected' : ''}>同配方同色</option><option value="cell" ${pl.colorBy === 'cell' ? 'selected' : ''}>按细胞/亚株</option><option value="sgrna" ${pl.colorBy === 'sgrna' ? 'selected' : ''}>按 sgRNA</option><option value="buffer" ${pl.colorBy === 'buffer' ? 'selected' : ''}>按 Buffer</option><option value="editType" ${pl.colorBy === 'editType' ? 'selected' : ''}>按 KO/KI</option></select>
          <select id="plFillDir" style="width:auto;"><option value="row" ${(pl.fillDir || 'row') === 'row' ? 'selected' : ''}>横向排板 (A1→A2)</option><option value="col" ${pl.fillDir === 'col' ? 'selected' : ''}>纵向排板 (A1→B1)</option></select>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <button class="btn btn-xs" id="btnAddPlate">＋ 加板</button>
          <button class="btn btn-xs" id="btnRemPlate" ${cu.plateCount <= cu.minPlates ? 'disabled' : ''}>－ 删板</button>
          <label style="font-size:12px;display:inline-flex;align-items:center;gap:4px;cursor:pointer;"><input type="checkbox" id="plUntreated" ${pl.includeUntreated ? 'checked' : ''} /> 含未电转对照</label>
          <label style="font-size:12px;display:inline-flex;align-items:center;gap:4px;cursor:pointer;"><input type="checkbox" id="plSyncOrder" ${pl.syncWithOrder !== false ? 'checked' : ''} /> 孔板↔顺序联动</label>
        </div>
      </div>
      ${renderPlateHtml(true)}
    </div>
    <div class="card">
      <div class="card-header">
        <div><h2 class="card-title">表 4 · 推荐上样顺序与电转管分组</h2><div class="card-sub">拖拽 ⋮⋮ 或点击 ↑/↓ 调整顺序；共 ${plan.metrics.tubeCount} 管电转管（${plan.eBufferName} ${state.config.tubeBufferVol_mL} mL/管）</div></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="btn btn-xs btn-secondary" id="btnSublineLayout">按亚株分板/分行排板</button>
          <button class="btn btn-xs" id="btnResetOrder">按防污染重排</button>
        </div>
      </div>
      <div class="table-wrap"><table><thead><tr><th style="width:82px;">顺序</th><th>孔位</th><th>样本</th><th>细胞/亚株</th><th>策略</th><th>Buffer</th><th>sgRNA / Donor</th><th>电转参数</th><th>电转管</th></tr></thead><tbody>
        ${plan.reactions.map((r, i) => `<tr draggable="true" data-rxn-id="${r.rxnId}">
          <td><div class="order-cell"><span class="drag-handle" title="拖拽排序">⋮⋮</span><span class="num">#${r.runOrder}</span><button class="order-move-btn" data-mv="-1" data-i="${i}" ${i === 0 ? 'disabled' : ''}>↑</button><button class="order-move-btn" data-mv="1" data-i="${i}" ${i === plan.reactions.length - 1 ? 'disabled' : ''}>↓</button></div></td>
          <td><span class="pill">${esc(r.wellKey)}</span></td>
          <td><strong>${esc(r.label)}</strong></td>
          <td>${esc(r.cellDisplay)}</td>
          <td><span class="pill ${r.editType === 'KI' ? 'pill-purple' : 'pill-blue'}">${r.editType}</span></td>
          <td>${esc(r.buffer)}</td>
          <td style="font-size:12px;">${esc(r.sgrnaName)}${r.editType === 'KI' ? ` + ${esc(r.donorName)}` : ''}</td>
          <td class="muted-num">${esc(r.paramsText)}</td>
          <td><span class="pill">管 #${r.tubeIndex}</span></td>
        </tr>`).join('')}
      </tbody></table></div>
    </div>`;
    bindStep3Events(root);
  }

  function bindStep3Events(root) {
    const pl = state.plate;
    document.getElementById('plFormat').onchange = e => { pushUndo(); pl.format = Number(e.target.value); pl.wellVol_uL = E.PLATE_FORMATS[pl.format].defaultVol; syncPlateAssignments(plan, true); persist(true); };
    document.getElementById('plVol').onchange = e => { pl.wellVol_uL = Math.max(50, Number(e.target.value) || 500); persist(true); };
    document.getElementById('plColorBy').onchange = e => { pl.colorBy = e.target.value; persist(true); };
    document.getElementById('plFillDir').onchange = e => { pushUndo(); pl.fillDir = e.target.value; if (!pl.customLayout) syncPlateAssignments(plan, true); persist(true); };
    document.getElementById('plUntreated').onchange = e => { pushUndo(); pl.includeUntreated = e.target.checked; persist(true); };
    document.getElementById('plSyncOrder').onchange = e => { pl.syncWithOrder = e.target.checked; persist(true); };
    document.getElementById('btnAddPlate').onclick = () => { pushUndo(); pl.plateCount = (plan.culture.plateCount || 1) + 1; ensurePlateNames(pl.plateCount); persist(true); };
    document.getElementById('btnRemPlate').onclick = () => { if ((plan.culture.plateCount || 1) > plan.culture.minPlates) { pushUndo(); pl.plateCount = plan.culture.plateCount - 1; syncPlateAssignments(plan, false); persist(true); } };
    document.getElementById('btnPlateSvg').onclick = () => { X.downloadPlateSvg(state, plan, store); showToast('已导出孔板 SVG'); };
    document.getElementById('btnPlatePng').onclick = () => X.downloadPlatePng(state, plan, () => showToast('已导出 2× 高清 PNG'), store);
    document.getElementById('btnResetOrder').onclick = () => { pushUndo(); state.runOrderIds = []; pl.customLayout = false; persist(true); showToast('已按防污染顺序重排并同步孔板', true); };
    document.getElementById('btnSublineLayout').onclick = () => { pushUndo(); applySublineLayout(); persist(true); showToast('已按亚株分板/分行排板', true); };
    root.querySelectorAll('[data-pname]').forEach(el => { el.onchange = () => { pl.plateNames[Number(el.dataset.pname)] = el.value.trim() || `板 ${Number(el.dataset.pname) + 1}`; E.saveStore(store); }; });
    root.querySelectorAll('[data-well]').forEach(el => {
      const k = el.dataset.well;
      el.onclick = () => {
        if (!selectedWellKey) { selectedWellKey = k; renderStep3(root); return; }
        if (selectedWellKey === k) { selectedWellKey = null; renderStep3(root); return; }
        pushUndo(); const tmp = pl.assignments[selectedWellKey];
        if (pl.assignments[k]) pl.assignments[selectedWellKey] = pl.assignments[k]; else delete pl.assignments[selectedWellKey];
        if (tmp) pl.assignments[k] = tmp; else delete pl.assignments[k];
        pl.customLayout = true; selectedWellKey = null;
        if (pl.syncWithOrder !== false) syncOrderFromPlate();
        persist(true); showToast('已互换孔位', true);
      };
      el.ondblclick = () => { const it = pl.assignments[k]; if (it && it.type === 'reaction') { selectedWellKey = null; openWellEditModal(it.sampleId); } };
    });
    const reorder = (from, to) => {
      const ids = plan.reactions.map(r => r.rxnId); if (from < 0 || to < 0 || from >= ids.length || to >= ids.length || from === to) return;
      pushUndo(); const [m] = ids.splice(from, 1); ids.splice(to, 0, m); state.runOrderIds = ids;
      if (pl.syncWithOrder !== false) pl.customLayout = false;
      persist(true);
    };
    root.querySelectorAll('[data-mv]').forEach(b => { b.onclick = () => reorder(Number(b.dataset.i), Number(b.dataset.i) + Number(b.dataset.mv)); });
    root.querySelectorAll('tr[data-rxn-id]').forEach(tr => {
      tr.ondragstart = () => { dragRxnId = tr.dataset.rxnId; tr.classList.add('dragging'); };
      tr.ondragend = () => { tr.classList.remove('dragging'); root.querySelectorAll('.drag-over').forEach(x => x.classList.remove('drag-over')); };
      tr.ondragover = e => { e.preventDefault(); tr.classList.add('drag-over'); };
      tr.ondragleave = () => tr.classList.remove('drag-over');
      tr.ondrop = e => { e.preventDefault(); const ids = plan.reactions.map(r => r.rxnId); reorder(ids.indexOf(dragRxnId), ids.indexOf(tr.dataset.rxnId)); };
    });
  }// ==================== STEP 4 ====================
  function getDefaultTimeline() {
    const cu = plan.culture, ab = state.config.antibioticTiming;
    const list = [
      { time: '0 h', text: `电转后立即轻柔转入预热${ab === 'immediate_0h' ? '含双抗' : '无双抗'}培养基（${cu.wellVol_uL} µL/孔${cu.additiveEnabled ? `，含 ${cu.additiveName} ${cu.additiveFinal_uM} µM` : ''}），严禁吹打。` },
      { time: ab === 'delayed_4_6h' ? '4–6 h' : (ab === 'at_24h' ? '24 h (补双抗)' : '24 h'), text: ab === 'delayed_4_6h' ? `每孔补加 100× 双抗 (P/S) ${cu.psAdd_uL_perWell} µL（轻晃混匀），继续培养恢复。` : (ab === 'at_24h' ? '更换为含双抗完全培养基，观察细胞状态与活率。' : '观察细胞贴壁/聚团状态与活率。') }
    ];
    if (cu.additiveEnabled) list.push({ time: `${cu.additiveWashout_h} h (撤药)`, text: `轻柔换液去除 ${cu.additiveName}，恢复正常完全培养基。` });
    list.push({ time: '48–72 h', text: '收样提基因组 DNA，PCR 扩增靶位点送 Sanger 测序（ICE / TIDE）或 NGS 评估 KO/KI 效率；必要时同步收蛋白/流式。' });
    return list;
  }

  function getActiveTimeline() {
    const pr = state.protocol || {};
    return pr.timelineCustom ? (pr.customTimeline || []) : getDefaultTimeline();
  }

  function ensureCustomTimeline() {
    if (!state.protocol) state.protocol = { checks: {}, customNotes: {}, customTimeline: [], timelineCustom: false };
    if (!state.protocol.timelineCustom) {
      state.protocol.customTimeline = getDefaultTimeline().map(x => ({ ...x }));
      state.protocol.timelineCustom = true;
    }
  }

  function toggleTimer(key, label) {
    const t = timers[key]; if (!t) return;
    if (t.running) { clearInterval(t.handle); t.running = false; t.handle = null; updateTimerBtns(); return; }
    if (t.remain <= 0) t.remain = t.total;
    t.running = true;
    t.handle = setInterval(() => {
      t.remain = Math.max(0, t.remain - 1);
      if (t.remain === 0) { clearInterval(t.handle); t.running = false; t.handle = null; showToast(`⏱ ${label} 倒计时结束！`); }
      updateTimerBtns();
    }, 1000);
    updateTimerBtns();
  }

  function updateTimerBtns() {
    document.querySelectorAll('[data-timer]').forEach(btn => {
      const k = btn.dataset.timer, t = timers[k]; if (!t) return;
      btn.classList.toggle('running', t.running); btn.classList.toggle('done', t.remain === 0 && !t.running);
      btn.textContent = t.remain === 0 && !t.running ? `✓ ${btn.dataset.label} 完成` : `${t.running ? '⏸' : '▶'} ${btn.dataset.label} ${fmtClock(t.remain)}`;
    });
  }

  function checkRow(id, html) {
    const done = !!(state.protocol.checks && state.protocol.checks[id]);
    return `<label class="check-item${done ? ' done' : ''}"><input type="checkbox" data-chk="${id}" ${done ? 'checked' : ''} /><span class="check-text">${html}</span></label>`;
  }

  function renderStep4(root) {
    const cu = plan.culture, op = (store.operatorName || '').trim(), tl = getActiveTimeline(), isCustomTl = !!state.protocol.timelineCustom;
    const t4Simple = `<div class="table-caption">表 4 · 电转上样顺序与参数（电转管 × ${plan.metrics.tubeCount} 管，${plan.eBufferName} ${state.config.tubeBufferVol_mL} mL/管）</div><div class="table-wrap"><table><thead><tr><th>顺序</th><th>孔位</th><th>样本</th><th>细胞/亚株</th><th>Buffer</th><th>电转参数</th><th>管号</th><th>核对</th></tr></thead><tbody>${plan.reactions.map(r => `<tr><td class="num">#${r.runOrder}</td><td><strong>${esc(r.wellKey)}</strong></td><td>${esc(r.label)}</td><td>${esc(r.cellDisplay)}</td><td>${esc(r.buffer)}</td><td class="num">${esc(r.paramsText)}</td><td>管#${r.tubeIndex}</td><td style="width:36px;text-align:center;">☐</td></tr>`).join('')}</tbody></table></div>`;
    root.innerHTML = `<div class="proto-doc${state.benchMode ? ' bench-mode' : ''}">
      <div class="proto-section" id="sec-summary">
        <div class="proto-section-head">
          <div><h2 style="margin:0;font-size:17px;">${esc(state.projectName)} — 实验操作单</h2><div style="font-size:12px;color:var(--text-sub);margin-top:2px;">${op ? `操作者：<strong>${esc(op)}</strong> ｜ ` : ''}${new Date().toLocaleDateString('zh-CN')} ｜ Invitrogen™ Neon™ NxT (${state.config.tipSize} µL) ｜ ${plan.metrics.totalRxns} 管 (KO ${plan.metrics.koCount} / KI ${plan.metrics.kiCount})</div></div>
          <div class="no-print" style="display:flex;gap:6px;flex-wrap:wrap;">
            <button class="btn btn-sm${state.benchMode ? ' btn-primary' : ''}" id="btnBenchMode">${state.benchMode ? '退出大字' : '大字专注'}</button>
            <button class="btn btn-sm" id="btnResetChecks">重置勾选</button>
            <button class="btn btn-sm" id="btnPrintProto">打印完整单</button>
            <button class="btn btn-primary btn-sm" id="btnProtoExport">导出中心</button>
          </div>
        </div>
        <details class="drawer" open><summary>物资速备清单（默认随操作单打印）</summary><div class="drawer-body">${plan.supplies.map((s, i) => checkRow(`sup_${i}`, esc(s))).join('')}</div></details>
      </div>
      <div class="proto-section" id="sec-s1">
        <div class="proto-section-head"><div><span class="proto-step-badge">阶段 1</span> <strong>Cas9 悬液与 RNP 组装</strong></div><span class="np-timing">TIMING 15–25 min</span></div>
        ${renderTable1Html(false)}<div style="height:10px;"></div>${renderTable2Html(true)}
        ${checkRow('s1_a', '按 <strong>表 2A</strong> 在冰上配制 36 µM Cas9 总 Mix（按 Buffer 合并），轻柔混匀。')}
        ${checkRow('s1_b', `<button type="button" class="inline-timer" data-timer="rnp" data-label="RNP 孵育">▶ RNP 孵育 ${fmtClock(timers.rnp.remain)}</button>按 <strong>表 2B</strong> 分装至各 sgRNA 管加 44 µM sgRNA，<strong>室温孵育 10–20 min</strong>。<span class="np-pause">PAUSE</span>室温暂存 ≤ 1 h。`)}
        ${checkRow('s1_c', `瞬离 3–5 s 分装至 ${esc(state.config.mixTubeType || '0.6 mL EP 管')}，KI 组加入对应 Donor 轻柔混匀。`)}
      </div>
      <div class="proto-section" id="sec-s2">
        <div class="proto-section-head"><div><span class="proto-step-badge">阶段 2</span> <strong>细胞计数、洗涤与重悬</strong></div><span class="np-timing">TIMING 10–15 min</span></div>
        ${renderTable3Html('print')}
        ${checkRow('s2_a', '收集对数生长期细胞（活率 > 90%），计数后按 <strong>表 3</strong> 吸取对应体积，300 × g 离心 5 min。')}
        ${checkRow('s2_b', '<span class="np-critical">CRITICAL</span>用无钙镁 PBS 轻柔洗涤 1 次，<strong>尽量吸干残液</strong>（血清 RNase 会降解 sgRNA）。')}
        ${checkRow('s2_c', `按 <strong>表 3</strong> 加入对应 Buffer 轻柔重悬，避免气泡；<strong>随后 15 min 内完成电转</strong>（≤ 30 min）。`)}
      </div>
      <div class="proto-section" id="sec-s3">
        <div class="proto-section-head"><div><span class="proto-step-badge">阶段 3</span> <strong>Neon™ NxT 电转上样与脉冲</strong></div><span class="np-timing">TIMING ~${plan.metrics.estTotalMin} min</span></div>
        ${t4Simple}
        ${checkRow('s3_a', `<button type="button" class="inline-timer" data-timer="cell" data-label="重悬计时">▶ 重悬计时 ${fmtClock(timers.cell.remain)}</button>在电转管中加入 <strong>${state.config.tubeBufferVol_mL} mL ${plan.eBufferName}</strong>（勿用 PBS），卡紧至底座咔哒就位。`)}
        ${checkRow('s3_b', `<span class="np-critical">CRITICAL</span>将细胞加入 RNP 管至 ${plan.rxnTotalUl} µL，用枪头轻柔混匀，<strong>缓慢吸取 ${plan.aspirateUl} µL</strong>，严禁产生气泡（气泡易致电弧）。`)}
        ${checkRow('s3_c', '按 <strong>表 4</strong> 顺序逐管电转；电完立即轻轻推入对应预热培养基孔内，<strong>严禁吹打</strong>。')}
      </div>
      <div class="proto-section" id="sec-s4">
        <div class="proto-section-head"><div><span class="proto-step-badge">阶段 4</span> <strong>培养孔板排布图</strong></div><span class="np-timing">${state.plate.format} 孔板 × ${cu.plateCount} 块</span></div>
        ${renderPlateHtml(false)}
      </div>
      <div class="proto-section" id="sec-s5">
        <div class="proto-section-head">
          <div><span class="proto-step-badge">阶段 5</span> <strong>电转后细胞培养与检测时间线</strong> ${isCustomTl ? '<span class="pill pill-warn" style="margin-left:6px;">已自定义</span>' : ''}</div>
          <div class="no-print" style="display:flex;gap:6px;flex-wrap:wrap;">
            ${isCustomTl ? '<button class="btn btn-xs" id="btnTlReset">↺ 按参数重置</button>' : ''}
            <button class="btn btn-xs btn-secondary" id="btnTlAdd">＋ 新增节点</button>
          </div>
        </div>
        ${tl.length ? `<div class="timeline-list">${tl.map((it, i) => `<div class="timeline-card"><div class="tl-head"><span class="timeline-time">${esc(it.time)}</span><span class="tl-actions no-print"><button class="tl-btn" data-tlmv="-1" data-i="${i}" ${i === 0 ? 'disabled' : ''} title="前移">↑</button><button class="tl-btn" data-tlmv="1" data-i="${i}" ${i === tl.length - 1 ? 'disabled' : ''} title="后移">↓</button><button class="tl-btn" data-tledit="${i}" title="编辑">✎</button><button class="tl-btn del" data-tldel="${i}" title="删除">✕</button></span></div><div style="font-size:12.5px;">${esc(it.text)}</div></div>`).join('')}</div>` : '<p class="muted-num" style="margin:6px 0;">当前无时间线节点，可点击「＋ 新增节点」或「↺ 按参数重置」。</p>'}
      </div>
      <div class="proto-section" id="sec-extra">
        <details class="drawer print-hidden"><summary>常见异常排查（Thermo 官方 MAN0026677）</summary><div class="drawer-body"><div class="table-wrap"><table><thead><tr><th>异常现象</th><th>可能原因</th><th>建议处理</th></tr></thead><tbody>${E.OFFICIAL_TROUBLESHOOTING.map(t => `<tr><td><strong>${esc(t.issue)}</strong></td><td>${esc(t.cause)}</td><td>${esc(t.action)}</td></tr>`).join('')}</tbody></table></div></div></details>
        <details class="drawer print-hidden"><summary>实验结果回填记录（活率 / 编辑效率 / 备注）</summary><div class="drawer-body"><div class="table-wrap"><table><thead><tr><th>样本</th><th>活率 (%)</th><th>KO/Indel (%)</th><th>KI (%)</th><th>备注</th></tr></thead><tbody>${plan.reactions.map(r => { const o = state.outcomes[r.rxnId] || {}; return `<tr><td><strong>${esc(r.label)}</strong></td><td><input class="table-input" data-out="${r.rxnId}" data-k="viab" value="${esc(o.viab || '')}" /></td><td><input class="table-input" data-out="${r.rxnId}" data-k="ko" value="${esc(o.ko || '')}" /></td><td><input class="table-input" data-out="${r.rxnId}" data-k="ki" value="${esc(o.ki || '')}" /></td><td><input class="table-input table-input-text" style="width:180px;" data-out="${r.rxnId}" data-k="note" value="${esc(o.note || '')}" /></td></tr>`; }).join('')}</tbody></table></div></div></details>
        <details class="drawer print-hidden"><summary>附录：Neon 枪头回收与复用参考（默认不打印）</summary><div class="drawer-body"><ol style="margin:4px 0 0 18px;font-size:12.5px;line-height:1.7;"><li>9 µL DNase I Buffer + 1 µL DNase I 室温 15–20 min，随后用 Stop Solution 冲洗 1 次；</li><li>ddH₂O 冲洗 3 次 → 70% 乙醇冲洗 3 次 → 空打柱塞 10–15 次 → 风干并静置 ≥ 12 h；严禁高压灭菌。</li></ol></div></details>
      </div>
    </div>`;
    bindStep4Events(root); updateTimerBtns();
  }

  function bindStep4Events(root) {
    document.getElementById('btnBenchMode').onclick = () => { state.benchMode = !state.benchMode; persist(true); };
    document.getElementById('btnResetChecks').onclick = () => { state.protocol.checks = {}; persist(true); };
    document.getElementById('btnPrintProto').onclick = () => window.print();
    document.getElementById('btnProtoExport').onclick = openExportModal;
    root.querySelectorAll('[data-chk]').forEach(cb => { cb.onchange = () => { if (!state.protocol.checks) state.protocol.checks = {}; state.protocol.checks[cb.dataset.chk] = cb.checked; cb.closest('.check-item').classList.toggle('done', cb.checked); E.saveStore(store); }; });
    root.querySelectorAll('[data-timer]').forEach(b => { b.onclick = e => { e.preventDefault(); e.stopPropagation(); toggleTimer(b.dataset.timer, b.dataset.label); }; });
    root.querySelectorAll('[data-out]').forEach(el => { el.onchange = () => { const id = el.dataset.out; if (!state.outcomes[id]) state.outcomes[id] = {}; state.outcomes[id][el.dataset.k] = el.value; E.saveStore(store); }; });
    const tlAdd = document.getElementById('btnTlAdd'); if (tlAdd) tlAdd.onclick = () => openTimelineItemModal(-1);
    const tlRst = document.getElementById('btnTlReset'); if (tlRst) tlRst.onclick = () => { pushUndo(); state.protocol.timelineCustom = false; state.protocol.customTimeline = []; persist(true); showToast('已按当前参数重置时间线', true); };
    root.querySelectorAll('[data-tlmv]').forEach(b => { b.onclick = () => { pushUndo(); ensureCustomTimeline(); const arr = state.protocol.customTimeline, i = Number(b.dataset.i), j = i + Number(b.dataset.tlmv); if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; persist(true); }; });
    root.querySelectorAll('[data-tledit]').forEach(b => { b.onclick = () => openTimelineItemModal(Number(b.dataset.tledit)); });
    root.querySelectorAll('[data-tldel]').forEach(b => { b.onclick = () => { pushUndo(); ensureCustomTimeline(); state.protocol.customTimeline.splice(Number(b.dataset.tldel), 1); persist(true); showToast('已删除时间线节点', true); }; });
  }// ==================== MODALS CORE ====================
  function openModal(title, bodyHtml, footerHtml = '') {
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('modalBody').innerHTML = bodyHtml;
    document.getElementById('modalFooter').innerHTML = footerHtml;
    document.getElementById('modalBackdrop').classList.remove('hidden');
  }
  function closeModal() { document.getElementById('modalBackdrop').classList.add('hidden'); }

  function openTimelineItemModal(idx) {
    ensureCustomTimeline();
    const isNew = idx < 0, cur = isNew ? { time: '', text: '' } : state.protocol.customTimeline[idx];
    openModal(isNew ? '新增时间线节点' : '编辑时间线节点', `<div class="form-grid" style="grid-template-columns:1fr;"><div class="field"><label>时间点（如 24 h / 第 3 天）</label><input class="input" id="tlTimeIn" value="${esc(cur.time)}" placeholder="例如：48 h" /></div><div class="field"><label>操作 / 检测内容</label><textarea class="input" id="tlTextIn" rows="3" placeholder="填写具体培养、换液或检测步骤...">${esc(cur.text)}</textarea></div></div>`, `<button class="btn" onclick="NeonApp.closeModal()">取消</button><button class="btn btn-primary" id="btnTlSave">保存</button>`);
    document.getElementById('btnTlSave').onclick = () => {
      const time = document.getElementById('tlTimeIn').value.trim() || '待定', text = document.getElementById('tlTextIn').value.trim();
      if (!text) { showToast('请填写内容'); return; }
      pushUndo(); if (isNew) state.protocol.customTimeline.push({ time, text }); else state.protocol.customTimeline[idx] = { time, text };
      closeModal(); persist(true); showToast(isNew ? '已新增节点' : '已更新节点', true);
    };
  }

  function openWellEditModal(sampleId) {
    const s = state.samples.find(x => x.id === sampleId); if (!s) return;
    openModal(`编辑样本：${s.label}`, `<div class="form-grid">
      <div class="field"><label>样本名</label><input class="input" id="weLabel" value="${esc(s.label)}" /></div>
      <div class="field"><label>亚株/基因型</label><input class="input" id="weSub" value="${esc(s.subline || '')}" /></div>
      <div class="field"><label>策略</label><select id="weType"><option value="KO" ${s.editType === 'KO' ? 'selected' : ''}>KO</option><option value="KI" ${s.editType === 'KI' ? 'selected' : ''}>KI</option></select></div>
      <div class="field"><label>Buffer</label><select id="weBuf"><option value="Buffer R" ${s.buffer === 'Buffer R' ? 'selected' : ''}>Buffer R</option><option value="GE Buffer" ${s.buffer === 'GE Buffer' ? 'selected' : ''}>GE Buffer</option><option value="Buffer T" ${s.buffer === 'Buffer T' ? 'selected' : ''}>Buffer T</option></select></div>
      <div class="field"><label>电压 (V)</label><input type="number" class="input" id="weV" value="${s.voltage}" /></div>
      <div class="field"><label>脉宽 (ms)</label><input type="number" class="input" id="weW" value="${s.width}" /></div>
      <div class="field"><label>脉冲 (p)</label><input type="number" class="input" id="weP" value="${s.pulses}" /></div>
      <div class="field"><label>细胞(×10⁴/10µL)</label><input type="number" class="input" id="weDen" value="${s.cellsPer10uL}" /></div>
      <div class="field"><label>sgRNA</label><select id="weSg">${store.reagents.sgrnas.map(g => `<option value="${g.id}" ${g.id === s.sgrnaId ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></div>
      <div class="field"><label>Donor</label><select id="weDn">${store.reagents.donors.map(d => `<option value="${d.id}" ${d.id === s.donorId ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></div>
      <div class="field"><label>Donor终浓度(µM)</label><input type="number" step="0.1" class="input" id="weDnC" value="${s.donorFinal_uM}" /></div>
      <div class="field"><label>备注</label><input class="input" id="weNote" value="${esc(s.note || '')}" /></div>
    </div>`, `<button class="btn" onclick="NeonApp.closeModal()">取消</button><button class="btn btn-primary" id="btnWeSave">保存并全局联动</button>`);
    document.getElementById('btnWeSave').onclick = () => {
      pushUndo(); s.label = document.getElementById('weLabel').value.trim() || s.label; s.customLabel = true;
      s.subline = document.getElementById('weSub').value.trim(); s.editType = document.getElementById('weType').value;
      s.buffer = document.getElementById('weBuf').value; s.bufferManual = true;
      s.voltage = Number(document.getElementById('weV').value) || s.voltage; s.width = Number(document.getElementById('weW').value) || s.width;
      s.pulses = Number(document.getElementById('weP').value) || s.pulses; s.cellsPer10uL = Number(document.getElementById('weDen').value) || s.cellsPer10uL;
      s.sgrnaId = document.getElementById('weSg').value; s.donorId = document.getElementById('weDn').value;
      s.donorFinal_uM = Math.max(0.1, Number(document.getElementById('weDnC').value) || 3); s.note = document.getElementById('weNote').value;
      closeModal(); persist(true); showToast('样本已更新并联动全表', true);
    };
  }

  function openDeductModal() {
    const rows = plan.stockDeductions.map(d => {
      const rem = d.remainingUl !== '' && Number.isFinite(Number(d.remainingUl)) ? Number(d.remainingUl) : null;
      return `<tr><td><strong>${esc(d.name)}</strong></td><td class="num">${d.useUl} µL</td><td class="num">${rem === null ? '未登记' : `${rem} µL → ${E.round(Math.max(0, rem - d.useUl), 2)} µL`}</td></tr>`;
    }).join('');
    openModal('确认扣减试剂库存', `<div class="table-wrap"><table><thead><tr><th>试剂</th><th>本次消耗</th><th>余量变化</th></tr></thead><tbody>${rows}</tbody></table></div>`, `<button class="btn" onclick="NeonApp.closeModal()">取消</button><button class="btn btn-primary" id="btnDoDeduct">确认扣减</button>`);
    document.getElementById('btnDoDeduct').onclick = () => {
      pushUndo();
      plan.stockDeductions.forEach(d => { const list = store.reagents[d.category]; const it = list && list.find(x => x.id === d.id); if (it && it.remainingUl !== '' && Number.isFinite(Number(it.remainingUl))) it.remainingUl = E.round(Math.max(0, Number(it.remainingUl) - d.useUl), 2); });
      closeModal(); persist(true); showToast('已完成余量扣减', true);
    };
  }

  function openProjectModal() {
    const rows = store.projects.map(p => `<tr><td><strong>${esc(p.projectName)}</strong>${p.id === state.id ? ' <span class="pill pill-blue">当前</span>' : ''}</td><td class="muted-num">${(p.samples || []).length} 样本</td><td style="text-align:right;white-space:nowrap;"><button class="btn btn-xs" data-psel="${p.id}">切换</button> <button class="btn btn-xs" data-pdup="${p.id}">复制</button>${store.projects.length > 1 ? ` <button class="btn btn-xs btn-danger-ghost" data-pdel="${p.id}">删</button>` : ''}</td></tr>`).join('');
    openModal('实验方案管理', `<div style="display:flex;gap:8px;margin-bottom:10px;"><input class="input" id="newProjName" placeholder="新方案名称，如 Jurkat KO 筛选..." /><button class="btn btn-primary btn-sm" id="btnCreateProj">新建方案</button></div><div class="table-wrap"><table><tbody>${rows}</tbody></table></div>`, `<button class="btn" onclick="NeonApp.closeModal()">关闭</button>`);
    document.getElementById('btnCreateProj').onclick = () => { const nm = document.getElementById('newProjName').value.trim() || `新方案 ${store.projects.length + 1}`; pushUndo(); const np = E.createDefaultProject(nm, store.cells, store.reagents); store.projects.push(np); store.activeProjectId = np.id; closeModal(); persist(true); };
    const mb = document.getElementById('modalBody');
    mb.querySelectorAll('[data-psel]').forEach(b => { b.onclick = () => { store.activeProjectId = b.dataset.psel; closeModal(); persist(true); }; });
    mb.querySelectorAll('[data-pdup]').forEach(b => { b.onclick = () => { const src = store.projects.find(x => x.id === b.dataset.pdup); if (!src) return; pushUndo(); const cp = JSON.parse(JSON.stringify(src)); cp.id = E.uid('proj'); cp.projectName = `${src.projectName} (副本)`; store.projects.push(cp); store.activeProjectId = cp.id; closeModal(); persist(true); }; });
    mb.querySelectorAll('[data-pdel]').forEach(b => { b.onclick = () => { if (store.projects.length <= 1) return; pushUndo(); store.projects = store.projects.filter(x => x.id !== b.dataset.pdel); if (store.activeProjectId === b.dataset.pdel) store.activeProjectId = store.projects[0].id; persist(true); openProjectModal(); }; });
  }

  function openDataModal() {
    openModal('数据导入与本地备份', `<p style="font-size:13px;color:var(--text-sub);margin-top:0;">所有自定义细胞库、试剂库（含序列/引物）、操作者姓名与实验方案均保存在当前浏览器本地。更换设备或清理缓存前请导出 <code>.json</code>。</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
        <button class="btn btn-primary btn-sm" id="btnExpAllJson">导出全部备份 (.json)</button>
        <button class="btn btn-secondary btn-sm" id="btnExpProjJson">仅导出当前方案 (.json)</button>
        <button class="btn btn-sm" id="btnImpJson">从 .json 文件导入还原</button>
      </div>`, `<button class="btn" onclick="NeonApp.closeModal()">关闭</button>`);
    document.getElementById('btnExpAllJson').onclick = () => { X.downloadAllStoreJson(store); showToast('已导出全部备份 JSON'); };
    document.getElementById('btnExpProjJson').onclick = () => { X.downloadProjectJson(store, state); showToast('已导出当前方案 JSON'); };
    document.getElementById('btnImpJson').onclick = () => document.getElementById('jsonFileInput').click();
  }// ==================== CELL & REAGENT LIBRARIES ====================
  function openCellModal(addNow = false) {
    if (addNow) { pushUndo(); store.cells.push({ id: E.uid('cell'), name: `自定义细胞-${store.cells.length + 1}`, cellsPer10uL: 15, voltage: 1400, width: 20, pulses: 2, presetCode: 'Custom', initConcM: 1.0, source: '自定义', note: '' }); }
    const q = (cellSearchTerm || '').trim().toLowerCase();
    const list = store.cells.map((c, i) => ({ c, i })).filter(({ c }) => !q || `${c.name} ${c.presetCode || ''} ${c.source || ''} ${c.note || ''}`.toLowerCase().includes(q));
    openModal(`细胞库管理（共 ${store.cells.length} 种）`,
      `<div style="display:flex;gap:8px;justify-content:space-between;flex-wrap:wrap;margin-bottom:10px;"><input class="search-input" id="cellLibSearch" value="${esc(cellSearchTerm)}" placeholder="🔍 搜细胞系 / 来源..." /><div style="display:flex;gap:6px;"><button class="btn btn-xs" id="btnResetCells">恢复默认 24 种</button><button class="btn btn-primary btn-xs" id="btnAddCellRow">＋ 新增</button></div></div>
      <div class="table-wrap"><table><thead><tr><th>名称</th><th>V</th><th>ms</th><th>p</th><th>×10⁴</th><th>默认浓度(M)</th><th>来源/备注</th><th></th></tr></thead><tbody>
      ${list.map(({ c, i }) => `<tr><td><input class="table-input table-input-text" style="width:124px;" data-ci="${i}" data-k="name" value="${esc(c.name)}" /></td><td><input type="number" class="table-input" style="width:52px;" data-ci="${i}" data-k="voltage" value="${c.voltage}" /></td><td><input type="number" class="table-input" style="width:44px;" data-ci="${i}" data-k="width" value="${c.width}" /></td><td><input type="number" class="table-input" style="width:38px;" data-ci="${i}" data-k="pulses" value="${c.pulses}" /></td><td><input type="number" class="table-input" style="width:48px;" data-ci="${i}" data-k="cellsPer10uL" value="${c.cellsPer10uL}" /></td><td><input type="number" step="0.1" class="table-input" style="width:52px;" data-ci="${i}" data-k="initConcM" value="${c.initConcM || 1}" /></td><td><input class="table-input table-input-text" style="width:130px;" data-ci="${i}" data-k="note" value="${esc(c.note || c.source || '')}" /></td><td>${store.cells.length > 1 ? `<button class="row-del-btn" data-cdel="${i}">×</button>` : ''}</td></tr>`).join('')}
      </tbody></table></div>`, `<button class="btn btn-primary" onclick="NeonApp.closeModal()">完成</button>`);
    const mb = document.getElementById('modalBody'), cs = document.getElementById('cellLibSearch');
    cs.oninput = e => { cellSearchTerm = e.target.value; openCellModal(false); const x = document.getElementById('cellLibSearch'); if (x) { x.focus(); x.setSelectionRange(x.value.length, x.value.length); } };
    document.getElementById('btnAddCellRow').onclick = () => { openCellModal(true); persist(true); };
    document.getElementById('btnResetCells').onclick = () => { pushUndo(); store.cells = JSON.parse(JSON.stringify(E.OFFICIAL_CELL_PRESETS)); repairReferences(); persist(true); openCellModal(false); showToast('已恢复默认 24 种细胞', true); };
    mb.querySelectorAll('[data-ci]').forEach(el => { el.onchange = () => { const c = store.cells[Number(el.dataset.ci)]; if (!c) return; pushUndo(); c[el.dataset.k] = el.type === 'number' ? Number(el.value) : el.value; persist(true); }; });
    mb.querySelectorAll('[data-cdel]').forEach(b => { b.onclick = () => { pushUndo(); store.cells.splice(Number(b.dataset.cdel), 1); repairReferences(); persist(true); openCellModal(false); }; });
  }

  function openReagentModal(tab = reagentTab) {
    reagentTab = tab;
    const q = (libSearchTerm || '').trim().toLowerCase(), list = store.reagents[tab] || [];
    const filtered = list.map((it, i) => ({ it, i })).filter(({ it }) => !q || JSON.stringify(it).toLowerCase().includes(q));
    const head = tab === 'cas9' ? '<th>名称</th><th>公司/货号</th><th>mg/mL</th><th>剩余(µL)</th><th>详情</th><th></th>'
      : tab === 'sgrnas' ? '<th>名称</th><th>靶基因</th><th>100µM水</th><th>剩余(µL)</th><th>详情</th><th></th>'
      : '<th>名称</th><th>类型</th><th>靶基因</th><th>剩余(µL)</th><th>详情</th><th></th>';
    const rows = filtered.map(({ it, i }) => {
      const exp = expandedLibRows.has(it.id);
      const main = tab === 'cas9'
        ? `<td><input class="table-input table-input-text" style="width:116px;" data-ri="${i}" data-k="name" value="${esc(it.name)}" /></td><td style="white-space:nowrap;"><input class="table-input table-input-text" style="width:62px;" data-ri="${i}" data-k="company" value="${esc(it.company || '')}" /> <input class="table-input table-input-text" style="width:76px;" data-ri="${i}" data-k="catalogNo" value="${esc(it.catalogNo || '')}" /></td><td><input type="number" step="0.1" class="table-input" data-ri="${i}" data-k="concMgMl" value="${it.concMgMl}" /></td>`
        : tab === 'sgrnas'
        ? `<td><input class="table-input table-input-text" style="width:124px;" data-ri="${i}" data-k="name" value="${esc(it.name)}" /></td><td><input class="table-input table-input-text" style="width:86px;" data-ri="${i}" data-k="targetGene" value="${esc(it.targetGene || '')}" /></td><td><input type="number" step="0.1" class="table-input" data-ri="${i}" data-k="volFor100uM" value="${it.volFor100uM}" /></td>`
        : `<td><input class="table-input table-input-text" style="width:136px;" data-ri="${i}" data-k="name" value="${esc(it.name)}" /></td><td><select class="table-select" data-ri="${i}" data-k="type"><option value="ssODN" ${it.type !== 'dsDNA' ? 'selected' : ''}>ssODN</option><option value="dsDNA" ${it.type === 'dsDNA' ? 'selected' : ''}>dsDNA</option></select></td><td><input class="table-input table-input-text" style="width:86px;" data-ri="${i}" data-k="targetGene" value="${esc(it.targetGene || '')}" /></td>`;
      const detail = tab === 'cas9'
        ? `<div class="form-grid"><div class="field"><label>分子量 (kDa)</label><input type="number" step="0.1" class="input" data-ri="${i}" data-k="mwKda" value="${it.mwKda || 161.3}" /></div><div class="field"><label>甘油 (%)</label><input type="number" class="input" data-ri="${i}" data-k="glycerolPct" value="${it.glycerolPct ?? 50}" /></div></div>`
        : tab === 'sgrnas'
        ? `<div class="form-grid"><div class="field" style="grid-column:1/-1;"><label>Spacer / sgRNA 序列</label><input class="input" data-ri="${i}" data-k="seq" value="${esc(it.seq || '')}" /></div><div class="field"><label>F 引物</label><input class="input" data-ri="${i}" data-k="primerF" value="${esc(it.primerF || '')}" /></div><div class="field"><label>R 引物</label><input class="input" data-ri="${i}" data-k="primerR" value="${esc(it.primerR || '')}" /></div><div class="field"><label>扩增子 (bp)</label><input class="input" data-ri="${i}" data-k="ampliconBp" value="${esc(it.ampliconBp || '')}" /></div></div>`
        : `<div class="form-grid"><div class="field" style="grid-column:1/-1;"><label>Donor 序列</label><textarea class="input" rows="2" data-ri="${i}" data-k="seq">${esc(it.seq || '')}</textarea></div>${it.type === 'dsDNA' ? `<div class="field"><label>总干粉 (ng)</label><input type="number" class="input" data-ri="${i}" data-k="dsTotalNg" value="${it.dsTotalNg || 1000}" /></div><div class="field"><label>母液 (ng/µL)</label><input type="number" class="input" data-ri="${i}" data-k="stockNgUl" value="${it.stockNgUl || 1000}" /></div><div class="field"><label>用量 (ng/10µL)</label><input type="number" class="input" data-ri="${i}" data-k="dsTargetNg10" value="${it.dsTargetNg10 || 500}" /></div>` : `<div class="field"><label>100µM 水 (µL)</label><input type="number" step="0.1" class="input" data-ri="${i}" data-k="volFor100uM" value="${it.volFor100uM}" /></div><div class="field"><label>自定义 (µM)</label><input type="number" class="input" data-ri="${i}" data-k="altTarget_uM" value="${it.altTarget_uM || 72}" /></div>`}</div>`;
      return `<tr>${main}<td><input type="number" step="0.5" class="table-input" style="width:58px;" data-ri="${i}" data-k="remainingUl" value="${esc(it.remainingUl ?? '')}" placeholder="-" /></td><td><button class="btn btn-xs" data-rexp="${it.id}">${exp ? '收起' : '展开'}</button></td><td>${list.length > 1 ? `<button class="row-del-btn" data-rdel="${i}">×</button>` : ''}</td></tr>${exp ? `<tr class="sub-row"><td colspan="6">${detail}</td></tr>` : ''}`;
    }).join('');
    openModal('共享试剂库（sgRNA / Donor / Cas9）',
      `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;"><div class="tab-pills">${[['sgrnas', 'sgRNA'], ['donors', 'Donor'], ['cas9', 'Cas9']].map(([k, l]) => `<button class="tab-pill${tab === k ? ' active' : ''}" data-rtab="${k}">${l} (${store.reagents[k].length})</button>`).join('')}</div><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;"><label style="font-size:12px;display:inline-flex;align-items:center;gap:4px;"><input type="checkbox" id="chkTrackInv" ${state.config.trackInventory ? 'checked' : ''} /> 启用余量校验</label><input class="search-input" id="libSearch" value="${esc(libSearchTerm)}" placeholder="🔍 搜名称/基因/序列..." /><button class="btn btn-primary btn-xs" id="btnAddReag">＋ 新增</button></div></div>
      <div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`, `<button class="btn btn-primary" onclick="NeonApp.closeModal()">完成</button>`);
    const mb = document.getElementById('modalBody');
    mb.querySelectorAll('[data-rtab]').forEach(b => { b.onclick = () => openReagentModal(b.dataset.rtab); });
    document.getElementById('chkTrackInv').onchange = e => { state.config.trackInventory = e.target.checked; persist(true); };
    document.getElementById('libSearch').oninput = e => { libSearchTerm = e.target.value; openReagentModal(tab); const x = document.getElementById('libSearch'); if (x) { x.focus(); x.setSelectionRange(x.value.length, x.value.length); } };
    document.getElementById('btnAddReag').onclick = () => {
      pushUndo();
      if (tab === 'cas9') store.reagents.cas9.push({ id: E.uid('cas9'), name: `Cas9-${list.length + 1}`, company: '', catalogNo: '', concMgMl: 10, mwKda: 161.3, glycerolPct: 50, remainingUl: '' });
      else if (tab === 'sgrnas') store.reagents.sgrnas.push({ id: E.uid('sg'), name: `sgRNA-${list.length + 1}`, volFor100uM: 7.5, altTarget_uM: 44, useStockMode: '100', remainingUl: '', targetGene: '', seq: '', primerF: '', primerR: '', ampliconBp: '' });
      else store.reagents.donors.push({ id: E.uid('dn'), name: `Donor-${list.length + 1}`, type: 'ssODN', volFor100uM: 9.0, altTarget_uM: 72, useStockMode: '100', dsTotalNg: 1000, stockNgUl: 1000, dsTargetNg10: 500, remainingUl: '', targetGene: '', seq: '' });
      persist(true); openReagentModal(tab);
    };
    mb.querySelectorAll('[data-rexp]').forEach(b => { b.onclick = () => { const id = b.dataset.rexp; expandedLibRows.has(id) ? expandedLibRows.delete(id) : expandedLibRows.add(id); openReagentModal(tab); }; });
    mb.querySelectorAll('[data-ri]').forEach(el => { el.onchange = () => { const it = list[Number(el.dataset.ri)]; if (!it) return; pushUndo(); it[el.dataset.k] = el.type === 'number' ? (el.value === '' ? '' : Number(el.value)) : el.value; persist(true); if (el.dataset.k === 'type') openReagentModal(tab); }; });
    mb.querySelectorAll('[data-rdel]').forEach(b => { b.onclick = () => { pushUndo(); list.splice(Number(b.dataset.rdel), 1); repairReferences(); persist(true); openReagentModal(tab); }; });
  }// ==================== EXPORT, FEEDBACK, CHANGELOG & INIT ====================
  function openExportModal() {
    openModal('导出 / 打印中心',
      `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;">
        <div class="metric-tile"><div style="font-weight:700;margin-bottom:6px;">打印 / PDF</div><div style="display:flex;flex-direction:column;gap:6px;"><button class="btn btn-primary btn-sm" id="xFullPdf">完整操作单 (A4 打印 / PDF)</button><button class="btn btn-secondary btn-sm" id="xKeyPrint">单页关键参数汇总表 (打印/PDF)</button></div></div>
        <div class="metric-tile"><div style="font-weight:700;margin-bottom:6px;">表格与文本</div><div style="display:flex;flex-direction:column;gap:6px;"><button class="btn btn-sm" id="xCopyKey">复制关键参数表 (贴 Excel/Notion)</button><button class="btn btn-sm" id="xKeyCsv">下载关键参数 CSV</button><button class="btn btn-sm" id="xFullCsv">下载完整配方 CSV</button><button class="btn btn-sm" id="xMd">下载 Markdown (.md)</button></div></div>
        <div class="metric-tile"><div style="font-weight:700;margin-bottom:6px;">孔板图与备份</div><div style="display:flex;flex-direction:column;gap:6px;"><button class="btn btn-sm" id="xSvg">下载孔板矢量图 (.svg)</button><button class="btn btn-sm" id="xPng">下载孔板高清图 (.png)</button><button class="btn btn-sm" id="xJson">导出当前方案 (.json)</button></div></div>
      </div>
      <div style="margin-top:10px;display:flex;gap:12px;flex-wrap:wrap;font-size:12px;">
        <label><input type="checkbox" id="mApp" ${exportModules.appendix ? 'checked' : ''} /> Markdown 含枪头复用附录</label>
        <label><input type="checkbox" id="mSup" ${exportModules.supplies ? 'checked' : ''} /> Markdown 含物资清单</label>
      </div>`, `<button class="btn" onclick="NeonApp.closeModal()">关闭</button>`);
    document.getElementById('mApp').onchange = e => { exportModules.appendix = e.target.checked; };
    document.getElementById('mSup').onchange = e => { exportModules.supplies = e.target.checked; };
    document.getElementById('xFullPdf').onclick = () => { closeModal(); goStep(4); window.removeEventListener('afterprint', () => {}); requestAnimationFrame(() => setTimeout(() => window.print(), 220)); };
    document.getElementById('xKeyPrint').onclick = () => { closeModal(); X.printKeySummary(state, plan, store); };
    document.getElementById('xCopyKey').onclick = async () => { const ok = await X.copyKeySummaryTable(state, plan); showToast(ok ? '已复制关键参数表' : '复制失败，请用 CSV'); };
    document.getElementById('xKeyCsv').onclick = () => X.downloadKeySummaryCsv(state, plan);
    document.getElementById('xFullCsv').onclick = () => X.downloadFullCsv(state, plan);
    document.getElementById('xMd').onclick = () => X.downloadMarkdown(store, state, plan, exportModules, getActiveTimeline());
    document.getElementById('xSvg').onclick = () => X.downloadPlateSvg(state, plan, store);
    document.getElementById('xPng').onclick = () => X.downloadPlatePng(state, plan, () => showToast('已导出 2× PNG'), store);
    document.getElementById('xJson').onclick = () => X.downloadProjectJson(store, state);
  }

  function openFeedbackModal() {
    openModal('意见反馈', `<div class="form-grid" style="grid-template-columns:1fr;"><div class="field"><label>你的称呼（选填）</label><input class="input" id="fbName" value="${esc(store.operatorName || '')}" placeholder="自动带入操作者姓名" /></div><div class="field"><label>反馈 / 建议内容</label><textarea class="input" id="fbMsg" rows="4" placeholder="欢迎反馈 Bug、新细胞参数或功能建议..."></textarea></div></div><div class="muted-num" style="margin-top:6px;">仅发送上述留言与当前版本号（${APP_VERSION}），不会上传任何实验数据或序列。</div>`, `<button class="btn" onclick="NeonApp.closeModal()">取消</button><button class="btn btn-primary" id="btnSendFb">提交反馈</button>`);
    document.getElementById('btnSendFb').onclick = async () => {
      const msg = document.getElementById('fbMsg').value.trim(), nm = document.getElementById('fbName').value.trim();
      if (!msg) { showToast('请输入反馈内容'); return; }
      const btn = document.getElementById('btnSendFb'); btn.disabled = true; btn.textContent = '发送中...';
      try {
        const res = await fetch('https://api.web3forms.com/submit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ access_key: WEB3FORMS_KEY, subject: `Neon NxT ${APP_VERSION} Feedback`, name: nm || 'Anonymous', message: msg }) });
        if (res.ok) { closeModal(); showToast('感谢反馈，已发送！'); } else { throw new Error('fail'); }
      } catch (e) { btn.disabled = false; btn.textContent = '提交反馈'; showToast('发送失败，请检查网络'); }
    };
  }

  function openChangelogModal() {
    openModal(`更新日志（当前 ${APP_VERSION}）`, CHANGELOG.map(c => `<div class="metric-tile" style="margin-bottom:10px;"><div style="font-weight:800;color:var(--primary);margin-bottom:4px;">${c.ver} <span class="muted-num" style="font-weight:400;">${c.date}</span></div><ul style="margin:0 0 0 18px;font-size:12.5px;line-height:1.65;">${c.items.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`).join(''), `<button class="btn btn-primary" onclick="NeonApp.closeModal()">知道了</button>`);
  }

  function bindGlobalEvents() {
    document.querySelectorAll('.step-tab').forEach(b => { b.onclick = () => goStep(Number(b.dataset.step)); });
    document.getElementById('projectSelect').onchange = e => { store.activeProjectId = e.target.value; persist(true); };
    document.getElementById('btnProjectMenu').onclick = openProjectModal;
    document.getElementById('btnUndo').onclick = doUndo;
    document.getElementById('btnRedo').onclick = doRedo;
    document.getElementById('btnOpenReagentLib').onclick = () => openReagentModal('sgrnas');
    document.getElementById('btnOpenCellLib').onclick = () => openCellModal(false);
    document.getElementById('btnThemeToggle').onclick = () => { store.theme = store.theme === 'dark' ? 'light' : 'dark'; applyTheme(); E.saveStore(store); };
    document.getElementById('btnQuickExport').onclick = openExportModal;
    document.getElementById('btnOpenData').onclick = openDataModal;
    document.getElementById('btnOpenFeedback').onclick = openFeedbackModal;
    const ffb = document.getElementById('btnFooterFeedback'); if (ffb) ffb.onclick = openFeedbackModal;
    const fcl = document.getElementById('btnFooterChangelog'); if (fcl) fcl.onclick = openChangelogModal;
    document.getElementById('btnResetDemo').onclick = () => { if (!confirm('确定恢复当前方案为默认 THP-1 示例？')) return; pushUndo(); const np = E.createDefaultProject('THP-1 RNP 电转方案', store.cells, store.reagents); const i = store.projects.findIndex(p => p.id === state.id); if (i >= 0) store.projects[i] = np; store.activeProjectId = np.id; persist(true); showToast('已恢复示例', true); };
    const ni = document.getElementById('projectNameInput'); ni.oninput = () => { state.projectName = ni.value; E.saveStore(store); renderProjectSelect(); };
    const oi = document.getElementById('operatorInput'); if (oi) oi.oninput = () => { store.operatorName = oi.value; E.saveStore(store); };
    document.getElementById('btnCloseModal').onclick = closeModal;
    document.getElementById('modalBackdrop').onclick = e => { if (e.target.id === 'modalBackdrop') closeModal(); };
    document.getElementById('tocMobileFab').onclick = () => document.getElementById('protoToc').classList.toggle('open-overlay');
    const btt = document.getElementById('btnBackToTop'); btt.onclick = () => window.scrollTo({ top: 0, behavior: 'smooth' });
    window.addEventListener('scroll', () => { btt.classList.toggle('hidden', window.scrollY < 320); updateActiveToc(); }, { passive: true });
    document.getElementById('jsonFileInput').onchange = e => {
      const f = e.target.files[0]; if (!f) return; e.target.value = '';
      const r = new FileReader(); r.onload = () => {
        try {
          const data = JSON.parse(r.result); pushUndo();
          if (data.singleProject && data.project) {
            if (typeof data.operatorName === 'string' && data.operatorName) store.operatorName = data.operatorName;
            if (Array.isArray(data.cells) && data.cells.length) store.cells = data.cells;
            if (data.reagents) store.reagents = E.normalizeReagents(data.reagents);
            const np = E.normalizeProject(data.project, store.cells, store.reagents); np.id = E.uid('proj');
            store.projects.push(np); store.activeProjectId = np.id;
          } else if (Array.isArray(data.projects) && data.projects.length) {
            store.operatorName = typeof data.operatorName === 'string' ? data.operatorName : (store.operatorName || '');
            store.cells = (data.cells && data.cells.length) ? data.cells : store.cells;
            store.reagents = E.normalizeReagents(data.reagents);
            store.projects = data.projects.map(p => E.normalizeProject(p, store.cells, store.reagents));
            store.activeProjectId = store.projects.some(x => x.id === data.activeProjectId) ? data.activeProjectId : store.projects[0].id;
          } else { throw new Error('bad'); }
          closeModal(); persist(true); showToast('导入成功！');
        } catch (err) { showToast('JSON 格式无法识别'); }
      }; r.readAsText(f);
    };
    window.addEventListener('keydown', e => {
      const modalOpen = !document.getElementById('modalBackdrop').classList.contains('hidden');
      if (e.key === 'Escape' && modalOpen) { closeModal(); return; }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) { e.preventDefault(); e.shiftKey ? doRedo() : doUndo(); }
    });
  }

  global.NeonApp = { closeModal, openExportModal, openChangelogModal, openFeedbackModal };
  document.addEventListener('DOMContentLoaded', () => {
    bindGlobalEvents(); renderAll();
    try { if (localStorage.getItem(SEEN_VER_KEY) !== APP_VERSION) { localStorage.setItem(SEEN_VER_KEY, APP_VERSION); openChangelogModal(); } } catch (e) {}
  });
})(window);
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
  const APP_VERSION = 'v3.9';
  const SEEN_VER_KEY = 'neon_nxt_seen_ver';

  const CHANGELOG = [
    {
      ver: 'v3.9', date: '2026-12-19',
      items: [
        '新增样本级选填「亚株 / 基因型」字段（如 WT / Mut），表 3 自动分开计算细胞数与重悬体积，并附未电转对照直接取细胞体积',
        '修复表 4 默认排序改按库顺序排列；支持拖拽 ⋮⋮ 与 ↑/↓ 排序，并与培养孔板双向同步（横向 / 纵向可选）及「按亚株分行排板」',
        '新增电转管分管策略（默认严格防污染：按亚株+载荷分管；可选省管模式）；全站电转管单位统一为「管」',
        '修复 iPhone / iPad 单页关键参数表打印显示全页的问题，优化手机/平板响应式排版与紧凑批量表格',
        '修复切换细胞系/亚株自动从 #1 起命名逻辑；表 3 下方新增折叠「通用细胞计数 / 稀释计算器」；全库支持实时搜索'
      ]
    },
    {
      ver: 'v3.8', date: '2026-12-19',
      items: [
        '摸条件生成器新增「RNP 浓度倍数梯度」并支持全细胞系动态自适应预览',
        'Donor 余量严格与「Mix 多配 +X 份」联动；孔板图例自动区分参数差异；新增版本更新日志'
      ]
    },
    {
      ver: 'v3.7', date: '2026-12-18',
      items: [
        '弹窗支持 Enter 回车保存；表 4 拆分细胞与参数并补全 µL 单位',
        '打印默认隐藏浏览器网址与页眉时间，每页固定 Cambridge 页脚；新增匿名意见反馈'
      ]
    }
  ];

  let store = E.loadStore();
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
    const el = document.getElementById('toast');
    if (!el) return;
    el.innerHTML = `<span>${esc(msg)}</span>${withUndo ? '<button class="toast-undo" id="toastUndoBtn">撤销</button>' : ''}`;
    el.classList.remove('hidden');
    if (withUndo) { const ub = document.getElementById('toastUndoBtn'); if (ub) ub.onclick = () => { doUndo(); el.classList.add('hidden'); }; }
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.add('hidden'), withUndo ? 3200 : 2400);
  }

  function snapshotStore() { return JSON.stringify({ activeProjectId: store.activeProjectId, cells: store.cells, reagents: store.reagents, projects: store.projects }); }
  function restoreSnapshot(raw) {
    const snap = JSON.parse(raw);
    store.activeProjectId = snap.activeProjectId; store.cells = snap.cells; store.reagents = snap.reagents; store.projects = snap.projects;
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

  function getPlateKeys(format, fillDir = 'row') {
    const meta = E.PLATE_FORMATS[format] || E.PLATE_FORMATS[12], keys = [];
    if (fillDir === 'col') { for (let c = 1; c <= meta.cols; c++) for (let r = 0; r < meta.rows; r++) keys.push(`${String.fromCharCode(65 + r)}${c}`); }
    else { for (let r = 0; r < meta.rows; r++) for (let c = 1; c <= meta.cols; c++) keys.push(`${String.fromCharCode(65 + r)}${c}`); }
    return { meta, keys };
  }

  function syncPlateAssignments(curPlan, forceReset = false) {
    const { keys } = getPlateKeys(state.plate.format, state.plate.fillDir || 'row');
    const items = curPlan.reactions.map(r => ({
      itemId: r.rxnId, type: 'reaction', rxnId: r.rxnId, sampleId: r.sampleId, label: r.label,
      cellId: r.cellId, subline: r.subline, cellSubKey: r.cellSubKey, cellName: r.cellName, cellDisplay: r.cellDisplay,
      editType: r.editType, buffer: r.buffer, sgrnaName: r.sgrnaName, donorName: r.donorName,
      runOrder: r.runOrder, tubeIndex: r.tubeIndex, paramsText: r.paramsText, cellsPer10uL: r.cellsPer10uL,
      donorFinal_uM: r.donorFinal_uM, comboKey: r.comboKey
    }));
    if (state.plate.includeUntreated) {
      curPlan.uniqueCellMeta.forEach(cm => items.push({
        itemId: `untreated_${cm.key}`, type: 'untreated', label: `${cm.display} 未电转对照`,
        cellId: cm.cellId, subline: cm.subline, cellSubKey: cm.key, cellName: cm.cellName, cellDisplay: cm.display,
        editType: 'UNTREATED', buffer: '-', sgrnaName: 'Untreated', donorName: '-'
      }));
    }
    const itemMap = new Map(items.map(it => [it.itemId, it])), next = {};
    if (!forceReset && state.plate.customLayout && state.plate.assignments) {
      const placed = new Set();
      Object.entries(state.plate.assignments).forEach(([k, v]) => { if (keys.includes(k) && v && itemMap.has(v.itemId)) { next[k] = itemMap.get(v.itemId); placed.add(v.itemId); } });
      let i = 0; items.forEach(it => { if (!placed.has(it.itemId)) { while (i < keys.length && next[keys[i]]) i++; if (i < keys.length) next[keys[i++]] = it; } });
    } else { items.forEach((it, idx) => { if (idx < keys.length) next[keys[idx]] = it; }); state.plate.customLayout = false; }
    state.plate.assignments = next;
    const wellByRxn = {}; Object.entries(next).forEach(([k, v]) => { if (v && v.type === 'reaction') wellByRxn[v.rxnId] = k; });
    curPlan.reactions.forEach(r => { r.wellKey = wellByRxn[r.rxnId] || '-'; });
  }

  function syncOrderFromPlate() {
    const { keys } = getPlateKeys(state.plate.format, state.plate.fillDir || 'row'), ordered = [];
    keys.forEach(k => { const it = state.plate.assignments[k]; if (it && it.type === 'reaction') ordered.push(it.rxnId); });
    if (ordered.length) state.runOrderIds = ordered;
  }

  function applySublineRowLayout() {
    const meta = E.PLATE_FORMATS[state.plate.format] || E.PLATE_FORMATS[12], next = {}, placedRxns = []; let rIdx = 0;
    plan.uniqueCellMeta.forEach(cm => {
      const grpRxns = plan.reactions.filter(r => r.cellSubKey === cm.key); let cIdx = 0;
      grpRxns.forEach(r => {
        if (cIdx >= meta.cols) { rIdx++; cIdx = 0; } if (rIdx >= meta.rows) return;
        next[`${String.fromCharCode(65 + rIdx)}${cIdx + 1}`] = { itemId: r.rxnId, type: 'reaction', rxnId: r.rxnId, sampleId: r.sampleId, label: r.label, cellId: r.cellId, subline: r.subline, cellSubKey: r.cellSubKey, cellName: r.cellName, cellDisplay: r.cellDisplay, editType: r.editType, buffer: r.buffer, sgrnaName: r.sgrnaName, donorName: r.donorName, paramsText: r.paramsText, cellsPer10uL: r.cellsPer10uL, donorFinal_uM: r.donorFinal_uM, comboKey: r.comboKey };
        placedRxns.push(r.rxnId); cIdx++;
      });
      if (state.plate.includeUntreated) {
        if (cIdx >= meta.cols) { rIdx++; cIdx = 0; }
        if (rIdx < meta.rows) next[`${String.fromCharCode(65 + rIdx)}${cIdx + 1}`] = { itemId: `untreated_${cm.key}`, type: 'untreated', label: `${cm.display} 未电转对照`, cellId: cm.cellId, subline: cm.subline, cellSubKey: cm.key, cellName: cm.cellName, cellDisplay: cm.display, editType: 'UNTREATED', buffer: '-', sgrnaName: 'Untreated', donorName: '-' };
      }
      rIdx++;
    });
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
    const m = plan.metrics, sumEl = document.getElementById('heroSummary');
    if (sumEl) sumEl.innerHTML = `<span class="pill pill-blue">${m.totalRxns} 管（KO ${m.koCount} / KI ${m.kiCount}）</span><span class="pill">NxT ${state.config.tipSize} µL × ${m.tipCount} 根</span><span class="pill">电转管 × ${m.tubeCount} 管（${plan.eBufferName} ${m.totalEBuffer_mL} mL）</span><span class="pill pill-purple">${esc(plan.usedBuffers.join(' + '))}</span><span class="pill">${state.plate.format} 孔板</span>${plan.culture.additiveEnabled ? `<span class="pill pill-warn">${esc(plan.culture.additiveName)} ${plan.culture.additiveFinal_uM} µM</span>` : ''}`;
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
    const html = Object.values(E.BUFFER_GUIDES).map(g => `
      <div class="metric-tile" style="margin-bottom:10px;">
        <div style="font-weight:700;color:var(--primary);margin-bottom:4px;">${esc(g.label)}</div>
        <div style="font-size:13px;">${esc(g.desc)}</div>
        ${g.bullets.length ? `<ul style="margin:5px 0 0 18px;font-size:12.5px;">${g.bullets.map(b => `<li>${esc(b)}</li>`).join('')}</ul>` : ''}
      </div>`).join('');
    openModal('Neon™ NxT 重悬缓冲液官方选用指南', html, `<button class="btn btn-primary" onclick="NeonApp.closeModal()">知道了</button>`);
  }

  function filterSamples(list) {
    const q = (smpSearchTerm || '').trim().toLowerCase();
    if (!q) return list;
    return list.filter(s => {
      const c = E.findById(store.cells, s.cellId)?.name || '';
      const g = E.findById(store.reagents.sgrnas, s.sgrnaId)?.name || '';
      const d = E.findById(store.reagents.donors, s.donorId)?.name || '';
      return `${s.label} ${c} ${s.subline || ''} ${s.editType} ${s.buffer} ${g} ${d} ${s.note || ''}`.toLowerCase().includes(q);
    });
  }

  function renderStep1(root) {
    const cfg = state.config, visible = filterSamples(state.samples);
    root.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">全局实验设定</h2>
          <button class="btn btn-ghost btn-sm" id="btnBufGuide">ⓘ Buffer 选用指南</button>
        </div>
        <div class="global-bar" style="grid-template-columns:repeat(auto-fit,minmax(170px,1fr));">
          <div class="field"><label>枪头规格</label>
            <select id="cfgTipSize">
              <option value="10" ${cfg.tipSize == 10 ? 'selected' : ''}>10 µL (E10 · 2 mL/管)</option>
              <option value="100" ${cfg.tipSize == 100 ? 'selected' : ''}>100 µL (E100 · 2 mL/管)</option>
            </select>
          </div>
          <div class="field"><label>电转管分管策略</label>
            <select id="cfgTubeSplit">
              <option value="strict" ${(cfg.tubeSplitMode || 'strict') === 'strict' ? 'selected' : ''}>严格防污染（亚株+载荷）</option>
              <option value="save" ${cfg.tubeSplitMode === 'save' ? 'selected' : ''}>省管模式（同载荷共用）</option>
            </select>
          </div>
          <div class="field"><label>配液离心管</label>
            <select id="cfgMixTube">${['0.6 mL EP 管', '0.2 mL PCR 管', '1.5 mL EP 管'].map(t => `<option value="${t}" ${cfg.mixTubeType === t ? 'selected' : ''}>${t}</option>`).join('')}</select>
          </div>
          <div class="field"><label>小分子添加剂</label>
            <select id="cfgAdditiveId">
              <option value="none" ${cfg.additiveId === 'none' ? 'selected' : ''}>无（仅完全培养基）</option>
              <option value="m3814" ${cfg.additiveId === 'm3814' ? 'selected' : ''}>M3814 (2 µM)</option>
              <option value="hdr_v2" ${cfg.additiveId === 'hdr_v2' ? 'selected' : ''}>HDR Enhancer V2 (1 µM)</option>
              <option value="custom" ${cfg.additiveId === 'custom' ? 'selected' : ''}>自定义添加剂</option>
            </select>
          </div>
          <div class="field"><label>双抗 (P/S) 时机</label>
            <select id="cfgAbTiming">
              <option value="delayed_4_6h" ${cfg.antibioticTiming === 'delayed_4_6h' ? 'selected' : ''}>0h 无双抗，4–6h 补双抗</option>
              <option value="at_24h" ${cfg.antibioticTiming === 'at_24h' ? 'selected' : ''}>前 24h 无双抗，换液恢复</option>
              <option value="immediate_0h" ${cfg.antibioticTiming === 'immediate_0h' ? 'selected' : ''}>0h 直接含双抗（不推荐）</option>
            </select>
          </div>
        </div>
        ${cfg.additiveId !== 'none' ? `<div class="additive-row">
          <div class="field"><label>添加剂名称</label><input class="input" id="cfgAddName" value="${esc(cfg.additiveName)}" /></div>
          <div class="field"><label>母液浓度 (mM)</label><input type="number" step="0.01" class="input" id="cfgAddStock" value="${cfg.additiveStock_mM}" /></div>
          <div class="field"><label>终浓度 (µM)</label><input type="number" step="0.1" class="input" id="cfgAddFinal" value="${cfg.additiveFinal_uM}" /></div>
          <div class="field"><label>撤药 (h)</label><input type="number" class="input" id="cfgAddWash" value="${cfg.additiveWashout_h}" /></div>
        </div>` : ''}
      </div>
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">样本与电转矩阵</h2>
            <div class="card-sub">同细胞系有不同基因型时填「亚株」（如 WT / Mut），表 3 与对照孔自动分开计算</div>
          </div>
          <div style="display:flex;gap:7px;flex-wrap:wrap;align-items:center;">
            <input class="search-input" id="smpSearch" value="${esc(smpSearchTerm)}" placeholder="🔍 搜样本 / 亚株 / sgRNA..." />
            <div class="seg" style="width:128px;">
              <button type="button" class="${state.viewMode === 'cards' ? 'active' : ''}" id="btnViewCards">卡片</button>
              <button type="button" class="${state.viewMode === 'batch' ? 'active' : ''}" id="btnViewBatch">表格</button>
            </div>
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
      const idx = state.samples.indexOf(s);
      const cell = E.findById(store.cells, s.cellId);
      const dn = E.findById(store.reagents.donors, s.donorId);
      const isDs = dn && dn.type === 'dsDNA';
      return `<div class="sample-card" data-smp-id="${s.id}">
        <div class="sample-head">
          <div style="display:flex;align-items:center;gap:8px;">
            <span class="sample-index">#${String(idx + 1).padStart(2, '0')}</span>
            <input class="sample-name-input" data-field="label" value="${esc(s.label)}" title="${esc(s.label)}" />
            ${Number(s.rnpScale || 1) !== 1 ? `<span class="pill pill-warn">${s.rnpScale}× RNP</span>` : ''}
          </div>
          <div style="display:flex;gap:6px;">
            <button class="btn btn-xs" data-act="dup">复制</button>
            ${state.samples.length > 1 ? '<button class="btn btn-xs btn-danger-ghost" data-act="del">删除</button>' : ''}
          </div>
        </div>
        <div class="smp-row-1">
          <div class="field"><label>策略</label><div class="seg">
            <button type="button" class="${s.editType === 'KO' ? 'active' : ''}" data-et="KO">KO</button>
            <button type="button" class="${s.editType === 'KI' ? 'active ki' : ''}" data-et="KI">KI</button>
          </div></div>
          <div class="field"><label>细胞系</label><select data-field="cellId" title="${esc(cell ? cell.name : '')}">
            ${store.cells.map(c => `<option value="${c.id}" ${c.id === s.cellId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
            <option value="__ADD_CELL__">＋ 新增细胞系...</option></select></div>
          <div class="field"><label>亚株/基因型</label><input class="input" data-field="subline" value="${esc(s.subline || '')}" placeholder="如 WT" /></div>
          <div class="field"><label>电转条件 (V / ms / p)</label><div class="pulse-group">
            <div class="pulse-unit"><input type="number" class="input" data-num="voltage" value="${s.voltage}" /><span>V</span></div>
            <div class="pulse-unit"><input type="number" class="input" data-num="width" value="${s.width}" /><span>ms</span></div>
            <div class="pulse-unit"><input type="number" class="input" data-num="pulses" value="${s.pulses}" /><span>p</span></div>
          </div></div>
          <div class="field"><label>重悬 Buffer</label><select data-field="buffer">
            <option value="Buffer R" ${s.buffer === 'Buffer R' ? 'selected' : ''}>Buffer R</option>
            <option value="GE Buffer" ${s.buffer === 'GE Buffer' ? 'selected' : ''}>GE Buffer</option>
            <option value="Buffer T" ${s.buffer === 'Buffer T' ? 'selected' : ''}>Buffer T</option>
          </select></div>
          <div class="field"><label>细胞(×10⁴/10µL)</label><input type="number" min="1" class="input" style="text-align:center;" data-num="cellsPer10uL" value="${s.cellsPer10uL}" /></div>
        </div>
        <div class="smp-row-2">
          <div class="field"><label>Cas9</label><select data-field="cas9Id">${store.reagents.cas9.map(c => `<option value="${c.id}" ${c.id === s.cas9Id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
          <div class="field"><label>sgRNA</label><select data-field="sgrnaId">${store.reagents.sgrnas.map(g => `<option value="${g.id}" ${g.id === s.sgrnaId ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}<option value="__ADD_SG__">＋ 新增...</option></select></div>
          <div class="field"><label>Donor</label>${s.editType === 'KI' ? `<select data-field="donorId">${store.reagents.donors.map(d => `<option value="${d.id}" ${d.id === s.donorId ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}<option value="__ADD_DN__">＋ 新增...</option></select>` : '<input class="input" disabled value="- (KO)" />'}</div>
          <div class="field"><label>${isDs && s.editType === 'KI' ? 'dsDNA(ng)' : 'Donor(µM)'}</label>${s.editType === 'KI' ? (isDs ? `<input type="number" class="input" style="text-align:center;" data-dsng="${dn.id}" value="${dn.dsTargetNg10 || 500}" />` : `<input type="number" step="0.1" class="input" style="text-align:center;" data-numfloat="donorFinal_uM" value="${s.donorFinal_uM}" />`) : '<input class="input" disabled value="-" />'}</div>
          <div class="field"><label>复孔</label><input type="number" min="1" max="24" class="input" style="text-align:center;" data-num="replicates" value="${s.replicates || 1}" /></div>
          <div class="field"><label>备注（选填）</label><input class="input" data-field="note" value="${esc(s.note)}" placeholder="选填..." /></div>
        </div>
      </div>`;
    }).join('');
  }

  function renderBatchTableHtml(list) {
    return `<div style="margin-bottom:8px;"><button class="btn btn-xs" id="btnFillDownCell">↓ 第一行细胞/参数向下填充</button></div>
      <div class="table-wrap"><table class="batch-tight">
        <thead><tr><th>样本名</th><th>策略</th><th>细胞系</th><th>亚株</th><th>V/ms/p</th><th>Buffer</th><th>细胞</th><th>sgRNA</th><th>Donor</th><th>量</th><th>复孔</th><th>操作</th></tr></thead>
        <tbody>${list.map(s => {
          const dn = E.findById(store.reagents.donors, s.donorId), isDs = dn && dn.type === 'dsDNA';
          return `<tr data-smp-id="${s.id}">
            <td><input class="table-input table-input-text" style="width:94px;" data-field="label" value="${esc(s.label)}" title="${esc(s.label)}" /></td>
            <td><select class="table-select" style="width:48px;" data-field="editType"><option value="KO" ${s.editType === 'KO' ? 'selected' : ''}>KO</option><option value="KI" ${s.editType === 'KI' ? 'selected' : ''}>KI</option></select></td>
            <td><select class="table-select" style="width:92px;" data-field="cellId">${store.cells.map(c => `<option value="${c.id}" ${c.id === s.cellId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}<option value="__ADD_CELL__">＋ 新增...</option></select></td>
            <td><input class="table-input table-input-text" style="width:54px;" data-field="subline" value="${esc(s.subline || '')}" placeholder="WT" /></td>
            <td style="white-space:nowrap;">
              <input type="number" class="table-input" style="width:48px;" data-num="voltage" value="${s.voltage}" />
              <input type="number" class="table-input" style="width:34px;" data-num="width" value="${s.width}" />
              <input type="number" class="table-input" style="width:30px;" data-num="pulses" value="${s.pulses}" />
            </td>
            <td><select class="table-select" style="width:82px;" data-field="buffer"><option value="Buffer R" ${s.buffer === 'Buffer R' ? 'selected' : ''}>R</option><option value="GE Buffer" ${s.buffer === 'GE Buffer' ? 'selected' : ''}>GE</option><option value="Buffer T" ${s.buffer === 'Buffer T' ? 'selected' : ''}>T</option></select></td>
            <td><input type="number" class="table-input" style="width:40px;" data-num="cellsPer10uL" value="${s.cellsPer10uL}" /></td>
            <td><select class="table-select" style="width:84px;" data-field="sgrnaId">${store.reagents.sgrnas.map(g => `<option value="${g.id}" ${g.id === s.sgrnaId ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}<option value="__ADD_SG__">＋</option></select></td>
            <td>${s.editType === 'KI' ? `<select class="table-select" style="width:90px;" data-field="donorId">${store.reagents.donors.map(d => `<option value="${d.id}" ${d.id === s.donorId ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}<option value="__ADD_DN__">＋</option></select>` : '-'}</td>
            <td>${s.editType === 'KI' ? (isDs ? `<input type="number" class="table-input" style="width:48px;" data-dsng="${dn.id}" value="${dn.dsTargetNg10 || 500}" />` : `<input type="number" step="0.1" class="table-input" style="width:42px;" data-numfloat="donorFinal_uM" value="${s.donorFinal_uM}" />`) : '-'}</td>
            <td><input type="number" min="1" class="table-input" style="width:36px;" data-num="replicates" value="${s.replicates || 1}" /></td>
            <td style="white-space:nowrap;"><button class="btn btn-xs" data-act="dup">复</button>${state.samples.length > 1 ? ' <button class="btn btn-xs btn-danger-ghost" data-act="del">删</button>' : ''}</td>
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
    document.getElementById('cfgAdditiveId').onchange = e => {
      cfg.additiveId = e.target.value;
      const p = E.ADDITIVE_PRESETS[cfg.additiveId];
      if (p && cfg.additiveId !== 'none') {
        cfg.additiveName = p.name; cfg.additiveStock_mM = p.stock_mM;
        cfg.additiveFinal_uM = p.final_uM; cfg.additiveWashout_h = p.washout_h;
      }
      persist(true);
    };
    [['cfgAddName', 'additiveName', false], ['cfgAddStock', 'additiveStock_mM', true], ['cfgAddFinal', 'additiveFinal_uM', true], ['cfgAddWash', 'additiveWashout_h', true]].forEach(([id, k, num]) => {
      const el = document.getElementById(id); if (el) el.onchange = () => { cfg[k] = num ? (Number(el.value) || 0) : el.value; persist(true); };
    });
    const ss = document.getElementById('smpSearch');
    if (ss) ss.oninput = e => { smpSearchTerm = e.target.value; renderStep1(root); const x = document.getElementById('smpSearch'); if (x) { x.focus(); x.setSelectionRange(x.value.length, x.value.length); } };
    document.getElementById('btnViewCards').onclick = () => { state.viewMode = 'cards'; persist(true); };
    document.getElementById('btnViewBatch').onclick = () => { state.viewMode = 'batch'; persist(true); };
    document.getElementById('btnOpenOptimizer').onclick = openOptimizerModal;
    document.getElementById('btnAddSample').onclick = () => {
      pushUndo();
      const b = state.samples[state.samples.length - 1] || {};
      const c = E.findById(store.cells, b.cellId || 'thp1');
      state.samples.push(E.makeSample({ ...b, id: E.uid('smp'), label: nextCellSampleLabel(c.id, b.subline || ''), customLabel: false, replicates: 1, bufferManual: false }, c, cfg.donorFinal_uM));
      persist(true);
    };
    const fillBtn = document.getElementById('btnFillDownCell');
    if (fillBtn) fillBtn.onclick = () => {
      pushUndo(); const f = state.samples[0];
      state.samples.forEach(s => { s.cellId = f.cellId; s.cas9Id = f.cas9Id; s.voltage = f.voltage; s.width = f.width; s.pulses = f.pulses; s.cellsPer10uL = f.cellsPer10uL; });
      persist(true); showToast('已向下填充细胞系与参数', true);
    };

    root.querySelectorAll('[data-smp-id]').forEach(container => {
      const smp = state.samples.find(x => x.id === container.dataset.smpId); if (!smp) return;
      const setEditType = t => {
        pushUndo(); smp.editType = t;
        if (smp.buffer !== 'Buffer T') smp.buffer = t === 'KI' ? 'GE Buffer' : 'Buffer R';
        if (t === 'KI' && (!smp.donorFinal_uM || Number(smp.donorFinal_uM) <= 0)) smp.donorFinal_uM = cfg.donorFinal_uM || 3;
        persist(true);
      };
      container.querySelectorAll('[data-et]').forEach(b => { b.onclick = () => setEditType(b.dataset.et); });
      container.querySelectorAll('[data-act]').forEach(b => {
        b.onclick = () => {
          if (b.dataset.act === 'dup') {
            pushUndo();
            state.samples.push({ ...smp, id: E.uid('smp'), label: nextCellSampleLabel(smp.cellId, smp.subline || ''), customLabel: false, bufferManual: false });
            persist(true);
          } else if (b.dataset.act === 'del' && state.samples.length > 1) {
            pushUndo(); state.samples = state.samples.filter(x => x.id !== smp.id); persist(true); showToast('已删除样本', true);
          }
        };
      });
      container.querySelectorAll('[data-field]').forEach(el => {
        const f = el.dataset.field;
        if (el.tagName === 'SELECT') {
          el.onchange = () => {
            if (el.value === '__ADD_CELL__') { renderAll(); openCellModal(true); return; }
            if (el.value === '__ADD_SG__') { renderAll(); openReagentModal('sgrnas'); return; }
            if (el.value === '__ADD_DN__') { renderAll(); openReagentModal('donors'); return; }
            if (f === 'editType') { setEditType(el.value); return; }
            pushUndo(); smp[f] = el.value;
            if (f === 'buffer') smp.bufferManual = true;
            if (f === 'cellId') {
              const c = E.findById(store.cells, el.value);
              if (c) {
                if (!smp.customLabel) smp.label = nextCellSampleLabel(c.id, smp.subline || '', smp.id);
                smp.voltage = c.voltage; smp.width = c.width; smp.pulses = c.pulses; smp.cellsPer10uL = c.cellsPer10uL;
              }
            }
            persist(true);
          };
        } else if (f === 'subline') {
          el.onchange = () => {
            pushUndo(); smp.subline = el.value.trim();
            if (!smp.customLabel) smp.label = nextCellSampleLabel(smp.cellId, smp.subline, smp.id);
            persist(true);
          };
        } else if (f === 'label') {
          el.oninput = () => { smp.label = el.value; smp.customLabel = el.value.trim().length > 0; E.saveStore(store); };
          el.onblur = () => { if (!smp.label.trim()) { smp.customLabel = false; smp.label = nextCellSampleLabel(smp.cellId, smp.subline || '', smp.id); } renderAll(); };
        } else {
          el.oninput = () => { smp[f] = el.value; E.saveStore(store); };
          el.onblur = () => renderAll();
        }
      });
      container.querySelectorAll('[data-num]').forEach(el => { el.onchange = () => { pushUndo(); smp[el.dataset.num] = Math.max(1, Number(el.value) || 1); persist(true); }; });
      container.querySelectorAll('[data-numfloat]').forEach(el => { el.onchange = () => { pushUndo(); smp[el.dataset.numfloat] = Math.max(0.1, Number(el.value) || 3); persist(true); }; });
      container.querySelectorAll('[data-dsng]').forEach(el => { el.onchange = () => { const d = store.reagents.donors.find(x => x.id === el.dataset.dsng); if (d) { pushUndo(); d.dsTargetNg10 = Math.max(10, Number(el.value) || 500); persist(true); } }; });
    });
  }
function buildCenteredSeq(center, count, step, minVal) {
    const start = center - Math.floor((count - 1) / 2) * step;
    let arr = Array.from({ length: count }, (_, i) => E.round(start + i * step, 1));
    if (arr[0] < minVal) {
      const shift = Math.ceil((minVal - arr[0]) / step) * step;
      arr = arr.map(v => E.round(v + shift, 1));
    }
    return arr;
  }

  function openOptimizerModal() {
    const initCell = E.findById(store.cells, state.samples[0]?.cellId || 'thp1');
    const defDenStep = initCell.cellsPer10uL >= 20 ? 10 : (initCell.cellsPer10uL >= 10 ? 5 : 4);
    openModal('⚡ 摸条件梯度 & 批量矩阵生成器', `
      <div class="form-grid" style="margin-bottom:12px;">
        <div class="field"><label>目标细胞系</label>
          <select id="optCell">${store.cells.map(c => `<option value="${c.id}" ${c.id === initCell.id ? 'selected' : ''}>${esc(c.name)} (${c.voltage}V/${c.width}ms/${c.pulses}p · ${c.cellsPer10uL}万)</option>`).join('')}</select>
        </div>
        <div class="field"><label>生成方式</label>
          <select id="optMode"><option value="replace">替换当前样本列表</option><option value="append">追加到现有样本后</option></select>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px;">
        <div class="metric-tile">
          <div style="font-weight:700;margin-bottom:6px;">1. 电转参数梯度</div>
          <div class="form-grid" style="grid-template-columns:1.2fr 0.8fr 0.9fr;gap:6px;margin-bottom:6px;">
            <div class="field"><label>维度</label><select id="optEpAxis"><option value="voltage">电压(V)</option><option value="width">脉宽(ms)</option><option value="pulses">脉冲(p)</option></select></div>
            <div class="field"><label>管数</label><input type="number" min="2" max="12" class="input" id="optEpCount" value="3" /></div>
            <div class="field"><label>步进</label><input type="number" min="1" class="input" id="optEpStep" value="100" /></div>
          </div>
          <div class="metric-sub" id="optEpPrev" style="margin-bottom:8px;color:var(--primary);font-weight:600;"></div>
          <button class="btn btn-secondary btn-xs" id="optVolt">生成电转梯度</button>
        </div>
        <div class="metric-tile">
          <div style="font-weight:700;margin-bottom:6px;">2. Donor 终浓度梯度 (KI)</div>
          <div class="form-grid" style="grid-template-columns:1fr 1fr 1fr;gap:6px;margin-bottom:6px;">
            <div class="field"><label>KI管数</label><input type="number" min="2" max="12" class="input" id="optDnCount" value="4" /></div>
            <div class="field"><label>起始µM</label><input type="number" min="0.1" step="0.5" class="input" id="optDnStart" value="1" /></div>
            <div class="field"><label>步进µM</label><input type="number" min="0.1" step="0.5" class="input" id="optDnStep" value="1" /></div>
          </div>
          <label style="font-size:11.5px;display:inline-flex;align-items:center;gap:5px;margin-bottom:4px;"><input type="checkbox" id="optDnWithKo" checked /> 附带 KO 对照</label>
          <div class="metric-sub" id="optDnPrev" style="margin-bottom:8px;color:var(--primary);font-weight:600;"></div>
          <button class="btn btn-secondary btn-xs" id="optDonor">生成浓度梯度</button>
        </div>
        <div class="metric-tile">
          <div style="font-weight:700;margin-bottom:6px;">3. 细胞密度梯度</div>
          <div class="form-grid" style="grid-template-columns:1fr 1fr;gap:6px;margin-bottom:6px;">
            <div class="field"><label>管数</label><input type="number" min="2" max="10" class="input" id="optDenCount" value="3" /></div>
            <div class="field"><label>步进(×10⁴)</label><input type="number" min="1" class="input" id="optDenStep" value="${defDenStep}" /></div>
          </div>
          <div class="metric-sub" id="optDenPrev" style="margin-bottom:8px;color:var(--primary);font-weight:600;"></div>
          <button class="btn btn-secondary btn-xs" id="optDens">生成密度梯度</button>
        </div>
        <div class="metric-tile">
          <div style="font-weight:700;margin-bottom:6px;">4. RNP 浓度倍数梯度</div>
          <div class="form-grid" style="grid-template-columns:1fr 1fr 1fr;gap:6px;margin-bottom:6px;">
            <div class="field"><label>管数</label><input type="number" min="2" max="8" class="input" id="optRnpCount" value="3" /></div>
            <div class="field"><label>起始倍</label><input type="number" min="0.25" step="0.25" class="input" id="optRnpStart" value="0.5" /></div>
            <div class="field"><label>步进倍</label><input type="number" min="0.25" step="0.25" class="input" id="optRnpStep" value="0.5" /></div>
          </div>
          <div class="metric-sub" id="optRnpPrev" style="margin-bottom:8px;color:var(--primary);font-weight:600;"></div>
          <button class="btn btn-secondary btn-xs" id="optRnp">生成 RNP 梯度</button>
        </div>
      </div>
      <div class="metric-tile" style="margin-top:10px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
        <div><strong>5. 按全局试剂库批量生成</strong><div class="metric-sub">按现有 ${store.reagents.sgrnas.length} 条 sgRNA × Donor 建行</div></div>
        <button class="btn btn-secondary btn-sm" id="optMatrix">批量生成</button>
      </div>`, `<button class="btn" onclick="NeonApp.closeModal()">关闭</button>`);

    const gc = () => E.findById(store.cells, document.getElementById('optCell').value);
    const apply = arr => {
      pushUndo(); state.runOrderIds = [];
      state.samples = document.getElementById('optMode').value === 'append' ? state.samples.concat(arr) : arr;
      state.viewMode = 'batch'; closeModal(); persist(true); showToast(`已生成 ${arr.length} 管样本`, true);
    };
    const getEp = () => {
      const c = gc(), ax = document.getElementById('optEpAxis').value;
      const cnt = Math.max(2, Math.min(12, parseInt(document.getElementById('optEpCount').value, 10) || 3));
      const sp = Math.max(1, Number(document.getElementById('optEpStep').value) || 1);
      return { c, ax, arr: buildCenteredSeq(ax === 'voltage' ? c.voltage : ax === 'width' ? c.width : c.pulses, cnt, sp, ax === 'voltage' ? 200 : 1) };
    };
    const getDn = () => ({
      withKo: document.getElementById('optDnWithKo').checked,
      arr: Array.from({ length: Math.max(2, Math.min(12, parseInt(document.getElementById('optDnCount').value, 10) || 4)) }, (_, i) => E.round((Math.max(0.1, Number(document.getElementById('optDnStart').value) || 1)) + i * (Math.max(0.1, Number(document.getElementById('optDnStep').value) || 1)), 2))
    });
    const getDe = () => {
      const c = gc();
      return { c, arr: buildCenteredSeq(c.cellsPer10uL, Math.max(2, Math.min(10, parseInt(document.getElementById('optDenCount').value, 10) || 3)), Math.max(1, Number(document.getElementById('optDenStep').value) || 5), 2) };
    };
    const getRn = () => Array.from({ length: Math.max(2, Math.min(8, parseInt(document.getElementById('optRnpCount').value, 10) || 3)) }, (_, i) => E.round((Math.max(0.25, Number(document.getElementById('optRnpStart').value) || 0.5)) + i * (Math.max(0.25, Number(document.getElementById('optRnpStep').value) || 0.5)), 2));

    const prev = () => {
      const ep = getEp(), u = ep.ax === 'voltage' ? 'V' : ep.ax === 'width' ? 'ms' : 'p';
      document.getElementById('optEpPrev').textContent = `基准 ${ep.c.voltage}V/${ep.c.width}ms/${ep.c.pulses}p → ${ep.arr.map(v => `${v}${u}`).join(' / ')}`;
      const dn = getDn();
      document.getElementById('optDnPrev').textContent = `${dn.withKo ? 'KO + ' : ''}KI：${dn.arr.map(v => `${v}µM`).join(' / ')}`;
      const de = getDe();
      document.getElementById('optDenPrev').textContent = `推荐 ${de.c.cellsPer10uL}万 → ${de.arr.map(v => `${v}万`).join(' / ')}`;
      const rn = getRn(), bc = Number(state.config.cas9Final_uM) || 1.55;
      document.getElementById('optRnpPrev').textContent = rn.map(s => `${s}×(${E.round(bc * s, 2)}µM)`).join(' / ');
    };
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
    store.reagents.cas9.forEach((c, i) => {
      const use = plan.cas9UseMap.get(c.id); if (!interactive && !use) return;
      rows.push(`<tr>
        <td>${interactive ? `<input class="table-input table-input-text" style="width:136px;" data-t1="cas9" data-i="${i}" data-k="name" value="${esc(c.name)}" />` : `<strong>${esc(c.name)}</strong>`}</td>
        <td>Cas9</td>
        <td>${interactive ? `<input type="number" step="0.1" class="table-input" data-t1="cas9" data-i="${i}" data-k="concMgMl" value="${c.concMgMl}" /> mg/mL` : `${c.concMgMl} mg/mL`}</td>
        <td class="muted-num">≈ ${E.round(E.cas9MgToUm(c.concMgMl, c.mwKda), 1)} µM</td>
        <td><span class="pill">原液</span></td>
        <td>${use ? `接表 2A（共 ${use} µL）` : '<span class="muted-num">未用</span>'}</td>
        ${interactive ? '<td>-</td>' : ''}
      </tr>`);
    });
    store.reagents.sgrnas.forEach((g, i) => {
      const st = plan.sgStatusMap.get(g.id); if (!interactive && !st) return;
      const altC = g.altTarget_uM || 44, altV = E.calcReconstituteVol(g.volFor100uM, altC);
      rows.push(`<tr>
        <td>${interactive ? `<input class="table-input table-input-text" style="width:136px;" data-t1="sgrnas" data-i="${i}" data-k="name" value="${esc(g.name)}" title="${esc(g.name)}" />` : `<strong>${esc(g.name)}</strong>`}</td>
        <td>sgRNA</td>
        <td style="white-space:nowrap;">${interactive ? `加 <input type="number" step="0.1" class="table-input" style="width:52px;" data-t1="sgrnas" data-i="${i}" data-k="volFor100uM" value="${g.volFor100uM}" /> µL` : `加 ${g.volFor100uM} µL`}</td>
        <td style="white-space:nowrap;">${interactive ? `<input type="number" class="table-input" style="width:46px;" data-t1="sgrnas" data-i="${i}" data-k="altTarget_uM" value="${altC}" /> µM → <strong>${altV} µL</strong>` : `${altC} µM → <strong>${altV} µL</strong>`}</td>
        <td>${interactive ? `<select class="table-select" data-t1="sgrnas" data-i="${i}" data-k="useStockMode"><option value="100" ${g.useStockMode !== 'alt' ? 'selected' : ''}>100 µM</option><option value="alt" ${g.useStockMode === 'alt' ? 'selected' : ''}>${altC} µM</option></select>` : `<span class="pill pill-blue">${E.getActiveOligoConc(g)} µM</span>`}</td>
        <td>${st ? (st.needDilute ? `稀至 44 µM：<strong>${st.stockTakeUl}+${st.waterAddUl} µL</strong>` : '<span class="text-ok">免稀释，接表 2B</span>') : '<span class="muted-num">未用</span>'}</td>
        ${interactive ? `<td>${store.reagents.sgrnas.length > 1 ? `<button class="row-del-btn" data-t1del="sgrnas" data-i="${i}">×</button>` : ''}</td>` : ''}
      </tr>`);
    });
    store.reagents.donors.forEach((d, i) => {
      const use = plan.donorStatusMap.get(d.id); if (!interactive && !use) return;
      const isDs = d.type === 'dsDNA', altC = d.altTarget_uM || 72;
      const altV = !isDs ? E.calcReconstituteVol(d.volFor100uM, altC) : E.calcDsReconstituteVol(d.dsTotalNg, d.stockNgUl);
      const rx = plan.reactions.find(r => r.editType === 'KI' && r.donorId === d.id);
      const nextTxt = use ? (rx ? `接表 2B（${rx.donorVolUl} µL/管，共 ${use} µL）` : `接表 2B（共 ${use} µL）`) : '<span class="muted-num">未用</span>';
      rows.push(`<tr>
        <td>${interactive ? `<input class="table-input table-input-text" style="width:136px;" data-t1="donors" data-i="${i}" data-k="name" value="${esc(d.name)}" title="${esc(d.name)}" />` : `<strong>${esc(d.name)}</strong>`}</td>
        <td>${esc(d.type)}</td>
        <td style="white-space:nowrap;">${!isDs ? (interactive ? `加 <input type="number" step="0.1" class="table-input" style="width:52px;" data-t1="donors" data-i="${i}" data-k="volFor100uM" value="${d.volFor100uM}" /> µL` : `加 ${d.volFor100uM} µL`) : (interactive ? `<input type="number" step="50" class="table-input" style="width:62px;" data-t1="donors" data-i="${i}" data-k="dsTotalNg" value="${d.dsTotalNg || 1000}" /> ng` : `总 ${d.dsTotalNg || 1000} ng`)}</td>
        <td style="white-space:nowrap;">${!isDs ? (interactive ? `<input type="number" class="table-input" style="width:46px;" data-t1="donors" data-i="${i}" data-k="altTarget_uM" value="${altC}" /> µM → <strong>${altV} µL</strong>` : `${altC} µM → <strong>${altV} µL</strong>`) : (interactive ? `<input type="number" step="50" class="table-input" style="width:62px;" data-t1="donors" data-i="${i}" data-k="stockNgUl" value="${d.stockNgUl || 1000}" /> ng/µL → <strong>${altV} µL</strong>` : `${d.stockNgUl || 1000} ng/µL → <strong>${altV} µL</strong>`)}</td>
        <td>${!isDs ? (interactive ? `<select class="table-select" data-t1="donors" data-i="${i}" data-k="useStockMode"><option value="100" ${d.useStockMode !== 'alt' ? 'selected' : ''}>100 µM</option><option value="alt" ${d.useStockMode === 'alt' ? 'selected' : ''}>${altC} µM</option></select>` : `<span class="pill pill-purple">${E.getActiveOligoConc(d)} µM</span>`) : (interactive ? `<input type="number" step="50" class="table-input" style="width:58px;" data-t1="donors" data-i="${i}" data-k="dsTargetNg10" value="${d.dsTargetNg10 || 500}" /> ng/管` : `<span class="pill pill-purple">${d.dsTargetNg10 || 500} ng/管</span>`)}</td>
        <td>${nextTxt}</td>
        ${interactive ? `<td>${store.reagents.donors.length > 1 ? `<button class="row-del-btn" data-t1del="donors" data-i="${i}">×</button>` : ''}</td>` : ''}
      </tr>`);
    });
    return `<div class="table-caption"><span>表 1 · 干粉溶解与母液设置（均用无菌无酶水溶解/稀释）</span>${interactive ? '<div style="display:flex;gap:6px;"><button class="btn btn-xs btn-secondary" id="t1AddSg">+ sgRNA</button><button class="btn btn-xs btn-secondary" id="t1AddDn">+ Donor</button></div>' : ''}</div>
      <div class="table-wrap"><table><thead><tr><th style="min-width:142px;">试剂</th><th>类型</th><th>100 µM 水 / 干粉</th><th>自定义水体积</th><th>当前母液 / 用量</th><th>下一步衔接</th>${interactive ? '<th style="width:32px;"></th>' : ''}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
  }
function renderTable2Html(simplified = false) {
    const tube = esc(state.config.mixTubeType || '0.6 mL EP 管');
    const wf = simplified ? '' : `<div class="workflow-box">
      <strong>标准两步法流程：</strong>
      <ol>
        <li><strong>Step A</strong>：按<strong>表 2A</strong> 按 Buffer 配好大管 36 µM Cas9 总 Mix。</li>
        <li><strong>Step B</strong>：按<strong>表 2B</strong> 分装至各 sgRNA 管加 44 µM sgRNA，<strong>室温孵育 10–20 min</strong>（室温暂存 ≤ 1 h）。</li>
        <li><strong>Step C</strong>：瞬离 3–5 s 分装至 ${tube}，KI 组加对应 Donor 混匀。</li>
        <li><strong>Step D</strong>：加表 3 细胞至 ${plan.rxnTotalUl} µL，吸 ${plan.aspirateUl} µL 在 <strong>15 min 内</strong>电完（≤ 30 min）。</li>
      </ol></div>`;
    const t2a = simplified
      ? `<div class="table-caption">表 2A · Cas9 悬液总 Mix（36 µM，按 Buffer）</div>
         <div class="table-wrap" style="margin-bottom:10px;"><table>
           <thead><tr><th>Buffer</th><th>加 Cas9 原液</th><th>加 Buffer</th></tr></thead>
           <tbody>${plan.cas9MasterMixes.map(p => `<tr><td><span class="pill ${p.buffer === 'GE Buffer' ? 'pill-purple' : 'pill-blue'}">${esc(p.buffer)}</span></td><td class="highlight-val num">${p.stockUl} µL</td><td class="highlight-val num">${p.bufUl} µL</td></tr>`).join('')}</tbody>
         </table></div>`
      : `<div class="table-caption">表 2A · Cas9 悬液总 Mix（36 µM，按 Buffer 合并）</div>
         <div class="table-wrap" style="margin-bottom:14px;"><table>
           <thead><tr><th>Cas9</th><th>Buffer</th><th>涵盖 sgRNA</th><th>管数 (+余量)</th><th>加 Cas9 原液</th><th>加 Buffer</th><th>总体积</th></tr></thead>
           <tbody>${plan.cas9MasterMixes.map(p => `<tr><td><strong>${esc(p.cas9Name)}</strong></td><td><span class="pill ${p.buffer === 'GE Buffer' ? 'pill-purple' : 'pill-blue'}">${esc(p.buffer)}</span></td><td class="ellipsis" title="${esc(p.sgListText)}">${esc(p.sgListText)}</td><td class="muted-num">${p.rxnCount} (+${E.round(p.effRxnCount - p.rxnCount, 2)})</td><td class="highlight-val num">${p.stockUl} µL</td><td class="highlight-val num">${p.bufUl} µL</td><td class="muted-num">${p.totalUl} µL</td></tr>`).join('')}</tbody>
         </table></div>`;
    const t2b = simplified
      ? `<div class="table-caption">表 2B · 各 sgRNA 组装与分装加样</div>
         <div class="table-wrap"><table>
           <thead><tr><th>sgRNA</th><th>Buffer</th><th>取 Cas9 悬液</th><th>加 sgRNA</th><th>每管分装与加样 (→${plan.rxnTotalUl} µL)</th></tr></thead>
           <tbody>${plan.rnpMixes.map(m => `<tr>
             <td><strong>${esc(m.sgrnaName)}</strong>${m.rnpScale !== 1 ? ` <span class="pill">${m.rnpScale}×</span>` : ''}</td>
             <td><span class="pill ${m.buffer === 'GE Buffer' ? 'pill-purple' : 'pill-blue'}">${esc(m.buffer)}</span></td>
             <td class="highlight-val num">${m.cas9SubMixUl} µL</td>
             <td class="highlight-val num">${m.sgWorkMixUl} µL</td>
             <td>${m.branches.map(br => `<div><strong>${br.labels.map(esc).join('、')}</strong>：${br.rnpVolUl} µL RNP${br.editType === 'KI' ? ` + <strong>${br.donorVolUl} µL ${esc(br.donorName)}</strong>` : (br.padVolUl > 0 ? ` + ${br.padVolUl} µL 补液` : '')} + ${br.cellVolUl} µL 细胞</div>`).join('')}</td>
           </tr>`).join('')}</tbody>
         </table></div>`
      : `<div class="table-caption">表 2B · 各 sgRNA 组装与 Donor 分装明细</div>
         <div class="table-wrap"><table>
           <thead><tr><th>sgRNA</th><th>Buffer</th><th>管数 (+余量)</th><th>取 Cas9 悬液</th><th>加 sgRNA</th><th>RNP / 摩尔比</th><th>分装与 Donor / 细胞加样</th></tr></thead>
           <tbody>${plan.rnpMixes.map(m => `<tr>
             <td><strong>${esc(m.sgrnaName)}</strong>${m.rnpScale !== 1 ? ` <span class="pill pill-warn">${m.rnpScale}×</span>` : ''}</td>
             <td><span class="pill ${m.buffer === 'GE Buffer' ? 'pill-purple' : 'pill-blue'}">${esc(m.buffer)}</span></td>
             <td class="muted-num">${m.rxnCount} (+${plan.mixExtra})</td>
             <td class="highlight-val num">${m.cas9SubMixUl} µL</td>
             <td class="highlight-val num">${m.sgWorkMixUl} µL <span class="muted-num">(${m.sgWorkConc}µM)</span></td>
             <td class="muted-num">${m.totalRnpMixUl} µL · ${m.molarRatio}:1</td>
             <td style="font-size:12px;">${m.branches.map(br => `<div><strong>${br.labels.map(esc).join('、')}</strong>：${br.rnpVolUl} µL RNP${br.editType === 'KI' ? ` + <strong style="color:var(--purple);">${br.donorVolUl} µL ${esc(br.donorName)}</strong> (${br.donorType === 'ssODN' ? br.donorFinal_uM + 'µM' : br.dsTargetNg + 'ng'})` : (br.padVolUl > 0 ? ` + 补 ${br.padVolUl} µL` : '')} + ${br.cellVolUl} µL 细胞</div>`).join('')}</td>
           </tr>`).join('')}</tbody>
         </table></div>`;
    return `${wf}${t2a}${t2b}`;
  }

  function renderUntreatedNoteHtml() {
    if (!state.plate.includeUntreated || !plan.uniqueCellMeta.length) return '';
    const items = plan.uniqueCellMeta.map(cm =>
      `<strong>${esc(cm.display)}</strong>：直接从原瓶另取 <strong class="highlight-val">${cm.takeUl} µL</strong> 细胞悬液 (${cm.cellsWan}×10⁴) + ${cm.addMedUl} µL 培养基`
    ).join('；');
    return `<div style="margin-top:8px;padding:7px 11px;border-radius:8px;background:var(--surface-soft);border:1px dashed var(--border-strong);font-size:12px;color:var(--text-sub);">
      未电转对照孔（无需进 Buffer 洗涤，直接铺板）：${items}
    </div>`;
  }

  function renderTable3Html(mode = 'edit') {
    const uNote = renderUntreatedNoteHtml();
    if (mode === 'print') {
      return `<div class="table-caption">表 3 · 细胞离心与重悬体积表（各亚株独立离心）</div>
        <div class="table-wrap"><table>
          <thead><tr><th>细胞 / 亚株</th><th>重悬 Buffer</th><th>吸取起始细胞离心</th><th>PBS 洗后加重悬液</th><th>每管加细胞 (→${plan.rxnTotalUl} µL)</th></tr></thead>
          <tbody>${plan.cellGroups.map(cg => `<tr><td><strong>${esc(cg.cellName)}</strong></td><td><span class="pill ${cg.buffer === 'GE Buffer' ? 'pill-purple' : 'pill-blue'}">${esc(cg.buffer)}</span></td><td class="highlight-val num">${esc(cg.harvestText)}</td><td class="highlight-val num">${cg.totalBufUl} µL ${esc(cg.buffer)}</td><td class="num"><strong>${cg.perRxnCellUl} µL</strong></td></tr>`).join('')}</tbody>
        </table></div>${uNote}`;
    }
    return `<div class="table-caption">表 3 · 细胞计数、离心与重悬计算表（按细胞系 + 亚株 + Buffer + 密度独立分组）</div>
      <div class="table-wrap"><table>
        <thead><tr><th>细胞 / 亚株</th><th>Buffer</th><th>计划/10µL (×10⁴)</th><th>管数 (+余量)</th><th>总细胞</th><th>起始浓度 (×10⁶/mL)</th><th>吸取离心</th><th>洗后加重悬液</th><th>每管加细胞</th></tr></thead>
        <tbody>${plan.cellGroups.map(cg => `<tr>
          <td><strong>${esc(cg.cellName)}</strong></td>
          <td><span class="pill ${cg.buffer === 'GE Buffer' ? 'pill-purple' : 'pill-blue'}">${esc(cg.buffer)}</span></td>
          <td><input type="number" step="1" min="1" class="table-input" data-t3-plan="${cg.key}" value="${cg.cellsPer10uL}" /></td>
          <td class="muted-num">${cg.rxnCount} (+${cg.extraRxn})</td>
          <td class="muted-num">${cg.totalCellsText}</td>
          <td><input type="number" step="0.05" min="0.05" class="table-input" data-sub-conc="${cg.cellSubKey}" value="${cg.initConcM}" title="该亚株独立起始浓度" /></td>
          <td class="highlight-val num">${esc(cg.harvestText)}</td>
          <td class="highlight-val num">${cg.totalBufUl} µL ${esc(cg.buffer)}</td>
          <td class="num">${cg.perRxnCellUl} µL</td>
        </tr>`).join('')}</tbody>
      </table></div>${uNote}`;
  }

  function calcGenRes() {
    const c = Math.max(0.01, Number(genCalc.concM) || 1);
    const t = Math.max(0.1, Number(genCalc.targetWan) || 20);
    const v = Math.max(1, Number(genCalc.totalVolUl) || 1000);
    const takeUl = E.round((t * 10) / c, 1);
    const medUl = E.round(v - takeUl, 1);
    return { takeUl, medUl };
  }

  function renderGenCalcResultHtml() {
    const { takeUl, medUl } = calcGenRes();
    if (medUl < 0) return `<span style="color:var(--danger);font-weight:700;">需吸取 ${takeUl} µL > 目标总体积，请先离心浓缩细胞或调大目标体积。</span>`;
    return `<span>吸取原细胞悬液：<strong class="highlight-val num">${takeUl} µL</strong></span><span>＋ 补加培养基：<strong class="highlight-val num">${medUl} µL</strong></span><span class="muted-num">（总 ${genCalc.totalVolUl} µL，含 ${genCalc.targetWan} × 10⁴ 细胞）</span>`;
  }

  function renderStep2(root) {
    const cfg = state.config;
    root.innerHTML = `
      <div class="param-bar">
        <span class="param-chip">Cas9 <input type="number" step="0.05" id="pCas9" value="${cfg.cas9Final_uM}" /> µM</span>
        <span class="param-chip">sgRNA <input type="number" step="0.05" id="pSg" value="${cfg.sgFinal_uM}" /> µM</span>
        <span class="param-chip">Donor <input type="number" step="0.1" id="pDn" value="${cfg.donorFinal_uM}" /> µM</span>
        <span class="param-chip">Mix 多配 +<input type="number" step="0.1" min="0" id="pMixEx" value="${cfg.mixExtraRxn}" /> 份</span>
        <span class="param-chip">细胞多配 +<input type="number" step="0.1" min="0" id="pCellEx" value="${cfg.cellExtraRxn}" /> 份</span>
        ${cfg.trackInventory ? '<button class="btn btn-secondary btn-xs" style="margin-left:auto;" id="btnDeductStock">确认扣减库存</button>' : ''}
      </div>
      <div class="card">${renderTable1Html(true)}</div>
      <div class="card">${renderTable2Html(false)}</div>
      <div class="card">
        ${renderTable3Html('edit')}
        <details class="drawer" style="margin-top:12px;">
          <summary>🧮 通用细胞计数 / 稀释计算器（日常铺板与传代通用）</summary>
          <div class="drawer-body">
            <div class="calc-inline-grid">
              <div class="field"><label>起始浓度 (×10⁶ cells/mL)</label><input type="number" step="0.05" min="0.01" class="input" id="gcConc" value="${genCalc.concM}" /></div>
              <div class="field"><label>目标细胞数 (×10⁴)</label><input type="number" step="1" min="0.1" class="input" id="gcTarget" value="${genCalc.targetWan}" /></div>
              <div class="field"><label>目标总体积 (µL)</label><input type="number" step="50" min="10" class="input" id="gcVol" value="${genCalc.totalVolUl}" /></div>
            </div>
            <div class="calc-result-box" id="gcResult">${renderGenCalcResultHtml()}</div>
          </div>
        </details>
      </div>`;

    [['pCas9', 'cas9Final_uM', 0.1], ['pSg', 'sgFinal_uM', 0.1], ['pMixEx', 'mixExtraRxn', 0], ['pCellEx', 'cellExtraRxn', 0]].forEach(([id, k, min]) => {
      document.getElementById(id).onchange = e => { pushUndo(); cfg[k] = Math.max(min, Number(e.target.value) || 0); persist(true); };
    });
    document.getElementById('pDn').onchange = e => {
      pushUndo(); const oldV = Number(cfg.donorFinal_uM), nv = Math.max(0.1, Number(e.target.value) || 3);
      cfg.donorFinal_uM = nv; state.samples.forEach(s => { if (Number(s.donorFinal_uM) === oldV) s.donorFinal_uM = nv; });
      persist(true);
    };
    const ded = document.getElementById('btnDeductStock'); if (ded) ded.onclick = openDeductModal;
    root.querySelectorAll('[data-t1]').forEach(el => { el.onchange = () => { pushUndo(); const it = store.reagents[el.dataset.t1][Number(el.dataset.i)]; if (it) it[el.dataset.k] = el.type === 'number' ? Number(el.value) : el.value; persist(true); }; });
    root.querySelectorAll('[data-t1del]').forEach(b => { b.onclick = () => { pushUndo(); store.reagents[b.dataset.t1del].splice(Number(b.dataset.i), 1); repairReferences(); persist(true); showToast('已删除试剂', true); }; });
    document.getElementById('t1AddSg').onclick = () => { pushUndo(); store.reagents.sgrnas.push({ id: E.uid('sg'), name: `sgRNA-${store.reagents.sgrnas.length + 1}`, volFor100uM: 7.5, altTarget_uM: 44, useStockMode: '100', remainingUl: '', targetGene: '', seq: '', primerF: '', primerR: '', ampliconBp: '' }); persist(true); };
    document.getElementById('t1AddDn').onclick = () => { pushUndo(); store.reagents.donors.push({ id: E.uid('dn'), name: `Donor-${store.reagents.donors.length + 1}`, type: 'ssODN', volFor100uM: 9.0, altTarget_uM: 72, useStockMode: '100', dsTotalNg: 1000, stockNgUl: 1000, dsTargetNg10: 500, remainingUl: '', targetGene: '', seq: '' }); persist(true); };
    root.querySelectorAll('[data-sub-conc]').forEach(el => { el.onchange = () => { if (!state.sublineConcs) state.sublineConcs = {}; state.sublineConcs[el.dataset.subConc] = Math.max(0.05, Number(el.value) || 1.0); persist(true); }; });
    root.querySelectorAll('[data-t3-plan]').forEach(el => { el.onchange = () => { const cg = plan.cellGroups.find(x => x.key === el.dataset.t3Plan); if (!cg) return; pushUndo(); const v = Math.max(1, Number(el.value) || 20); cg.sampleIds.forEach(sid => { const s = state.samples.find(x => x.id === sid); if (s) s.cellsPer10uL = v; }); persist(true); }; });

    const syncGc = () => {
      genCalc.concM = Number(document.getElementById('gcConc').value) || 1;
      genCalc.targetWan = Number(document.getElementById('gcTarget').value) || 20;
      genCalc.totalVolUl = Number(document.getElementById('gcVol').value) || 1000;
      document.getElementById('gcResult').innerHTML = renderGenCalcResultHtml();
    };
    ['gcConc', 'gcTarget', 'gcVol'].forEach(id => { const el = document.getElementById(id); if (el) el.oninput = el.onchange = syncGc; });
  }
// ==================== STEP 3: 表 4 + 交互式培养孔板 ====================
  function renderTable4Html(interactive = false) {
    const rxns = plan.reactions;
    return `<div class="table-caption">
        <span>表 4 · 单通道上样顺序表（${state.config.tubeBufferVol_mL} mL ${plan.eBufferName}/管 · 共 ${plan.metrics.tubeCount} 管）</span>
        ${interactive ? `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;font-weight:600;color:var(--text-sub);font-size:12px;">
          <label style="display:inline-flex;align-items:center;gap:4px;cursor:pointer;">
            <input type="checkbox" id="plateSyncOrder" ${state.plate.syncWithOrder !== false ? 'checked' : ''} /> 顺序与孔板双向同步
          </label>
          <select id="plateFillDir" class="table-select" style="width:auto;">
            <option value="row" ${(state.plate.fillDir || 'row') === 'row' ? 'selected' : ''}>横向 (A1→A4)</option>
            <option value="col" ${state.plate.fillDir === 'col' ? 'selected' : ''}>纵向 (A1→C1)</option>
          </select>
          <button class="btn btn-xs" id="btnResetOrder">按防污染重排</button>
          <button class="btn btn-xs btn-secondary" id="btnLayoutSubline">按亚株分行排板</button>
        </div>` : ''}
      </div>
      <div class="table-wrap"><table>
        <thead><tr><th>顺序</th><th>样本</th><th>细胞 / 亚株</th><th>电转参数</th><th>策略</th><th>Buffer</th><th>单管体系 (${plan.rxnTotalUl} µL → 吸 ${plan.aspirateUl} µL)</th><th>孔位</th></tr></thead>
        <tbody>${rxns.map((r, idx) => {
          const mix = r.editType === 'KI'
            ? `${r.rnpVolUl} µL RNP + ${r.donorVolUl} µL ${esc(r.donorName)} + ${r.cellVolUl} µL 细胞`
            : (r.padVolUl > 0 ? `${r.rnpVolUl} µL RNP + ${r.padVolUl} µL 补液 + ${r.cellVolUl} µL 细胞` : `${r.rnpVolUl} µL RNP + ${r.cellVolUl} µL 细胞`);
          const orderCell = interactive
            ? `<span class="order-cell"><span class="drag-handle" title="按住上下拖拽排序">⋮⋮</span><span class="num">#${r.runOrder}</span><button class="order-move-btn" data-move="${idx}" data-dir="-1" ${idx === 0 ? 'disabled' : ''}>↑</button><button class="order-move-btn" data-move="${idx}" data-dir="1" ${idx === rxns.length - 1 ? 'disabled' : ''}>↓</button></span>`
            : `<span class="num">#${r.runOrder}</span>`;
          return `<tr ${interactive ? `draggable="true" data-drag-rxn="${r.rxnId}"` : ''}>
            <td>${orderCell}</td>
            <td title="${esc(r.label)}"><strong>${esc(r.label)}</strong><div style="font-size:11px;color:var(--text-sub);">${esc(r.sgrnaName)}</div></td>
            <td>${esc(r.cellDisplay)}</td>
            <td class="num" style="font-size:12px;">${esc(r.paramsText)}</td>
            <td><span class="pill ${r.editType === 'KI' ? 'pill-purple' : 'pill-blue'}">${r.editType}</span></td>
            <td><span class="pill">${esc(r.buffer)}</span></td>
            <td style="font-size:12px;">${mix}</td>
            <td class="highlight-val num">${esc(r.wellKey)}</td>
          </tr>`;
        }).join('')}</tbody>
      </table></div>`;
  }

  function renderPlateGridHtml(interactive) {
    const pl = state.plate, { meta } = getPlateKeys(pl.format, 'row'), { getStyle, legend } = X.getPlateColorMap(state);
    let cells = '<div></div>';
    for (let c = 1; c <= meta.cols; c++) cells += `<div class="plate-col-head">${c}</div>`;
    for (let r = 0; r < meta.rows; r++) {
      const ch = String.fromCharCode(65 + r);
      cells += `<div class="plate-row-head">${ch}</div>`;
      for (let c = 1; c <= meta.cols; c++) {
        const k = `${ch}${c}`, it = pl.assignments[k], sel = interactive && selectedWellKey === k;
        if (it) {
          const st = getStyle(it);
          const cls = it.type === 'untreated' ? 'well-untreated' : (it.editType === 'KI' ? 'well-ki' : 'well-ko');
          const tip = it.type === 'untreated' ? `${k}: ${it.label}` : `${k}: ${it.label} | ${it.cellDisplay || it.cellName} | ${it.editType} | ${it.buffer} | ${it.paramsText}（双击编辑）`;
          cells += `<div class="well ${cls} ${sel ? 'selected' : ''}" ${interactive ? `data-well="${k}"` : ''} title="${esc(tip)}" style="background:${st.bg};border-color:${st.border};color:${st.text};">
            <div class="well-id">${k}</div>
            <div class="well-label">${esc(it.label)}</div>
            <div class="well-sub">${it.type === 'untreated' ? 'Untreated' : `${it.editType} · ${esc(it.editType === 'KI' ? it.donorName : it.sgrnaName)}`}</div>
          </div>`;
        } else {
          cells += `<div class="well empty ${sel ? 'selected' : ''}" ${interactive ? `data-well="${k}"` : ''}><div class="well-id">${k}</div></div>`;
        }
      }
    }
    return `<div class="plate-shell ${pl.format == 96 ? 'plate-96' : ''}">
      <div class="plate-grid" style="grid-template-columns:24px repeat(${meta.cols}, minmax(0,1fr));">${cells}</div>
      <div class="legend-row">${legend.map(l => `<span class="legend-item"><span class="legend-dot" style="background:${l.style.bg};border-color:${l.style.border}"></span>${esc(l.label)}</span>`).join('')}</div>
    </div>`;
  }

  function applyOrderList(newIds) {
    pushUndo();
    state.runOrderIds = newIds;
    plan = E.computePlan(store, state);
    if (state.plate.syncWithOrder !== false) syncPlateAssignments(plan, true);
    persist(true);
  }

  function renderStep3(root) {
    const pl = state.plate, cu = plan.culture, sel = selectedWellKey ? pl.assignments[selectedWellKey] : null;
    root.innerHTML = `<div class="card">${renderTable4Html(true)}</div>
      <div class="card">
        <div class="card-header">
          <div><h2 class="card-title">交互式培养孔板</h2><div class="card-sub">同配方同色（色盲友好）；单击两孔互换位置，<strong>双击样本孔直接编辑</strong></div></div>
          <div style="display:flex;gap:7px;flex-wrap:wrap;">
            <button class="btn btn-sm" id="btnAutoPlate">重新排板</button>
            <button class="btn btn-sm btn-secondary" id="btnExpPng">下载 PNG</button>
            <button class="btn btn-sm btn-secondary" id="btnExpSvg">下载 SVG</button>
          </div>
        </div>
        <div class="plate-toolbar"><div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
          <label style="font-size:12px;font-weight:600;color:var(--text-sub);">规格 <select id="plateFmt" style="width:auto;margin-left:4px;">${[6, 12, 24, 48, 96].map(f => `<option value="${f}" ${pl.format == f ? 'selected' : ''}>${f} 孔板</option>`).join('')}</select></label>
          <label style="font-size:12px;font-weight:600;color:var(--text-sub);">单孔(µL) <input type="number" id="plateVol" class="input" style="width:76px;display:inline-block;margin-left:4px;" value="${pl.wellVol_uL}" /></label>
          <label style="font-size:12px;font-weight:600;color:var(--text-sub);">配色规则 <select id="plateCol" style="width:auto;margin-left:4px;"><option value="combo" ${pl.colorBy === 'combo' ? 'selected' : ''}>同配方同色（默认）</option><option value="editType" ${pl.colorBy === 'editType' ? 'selected' : ''}>按 KO / KI</option><option value="buffer" ${pl.colorBy === 'buffer' ? 'selected' : ''}>按 Buffer</option><option value="cell" ${pl.colorBy === 'cell' ? 'selected' : ''}>按细胞/亚株</option><option value="sgrna" ${pl.colorBy === 'sgrna' ? 'selected' : ''}>按 sgRNA</option></select></label>
          <label style="font-size:12px;font-weight:600;display:inline-flex;align-items:center;gap:5px;cursor:pointer;"><input type="checkbox" id="plateUnt" ${pl.includeUntreated ? 'checked' : ''} /> 未电转对照 (Untreated)</label>
        </div></div>
        <div class="grid-plate">
          <div>${renderPlateGridHtml(true)}</div>
          <div>
            <div class="metric-tile" style="margin-bottom:10px;">
              <div class="metric-label">整板培养基配制（含 20% 余量）</div>
              <div class="metric-value" style="font-size:16px;">${cu.prepMedium_mL} mL ${state.config.antibioticTiming === 'immediate_0h' ? '含双抗' : '无双抗'}培养基</div>
              <div class="metric-sub">${cu.totalWells} 孔 × ${cu.wellVol_uL} µL = ${cu.totalMedium_mL} mL</div>
              ${cu.additiveEnabled ? `<div style="margin-top:6px;padding-top:6px;border-top:1px dashed var(--border);font-size:12px;">加 <strong>${esc(cu.additiveName)}</strong> (${cu.additiveStock_mM} mM)：<span class="highlight-val">${cu.additiveAdd_uL} µL</span> → ${cu.additiveFinal_uM} µM</div>` : ''}
              ${state.config.antibioticTiming === 'delayed_4_6h' ? `<div style="margin-top:5px;font-size:11.5px;color:var(--ok);">4–6h 后每孔补 100× 双抗：<strong>${cu.psAdd_uL_perWell} µL</strong></div>` : ''}
            </div>
            <div class="metric-tile">
              <div class="metric-label">孔位详情 ${selectedWellKey ? `(${selectedWellKey})` : ''}</div>
              ${selectedWellKey && sel ? `<div style="margin-top:6px;font-size:12.5px;">
                <strong>${esc(sel.label)}</strong>
                <div style="color:var(--text-sub);margin-top:3px;">${esc(sel.cellDisplay || sel.cellName)} ｜ ${sel.type === 'untreated' ? 'Untreated' : `${sel.editType} · ${esc(sel.buffer)}`}</div>
                ${sel.type === 'reaction' ? `<div style="color:var(--text-sub);">sgRNA：${esc(sel.sgrnaName)} ｜ Donor：${esc(sel.donorName)}</div><div style="color:var(--text-sub);">参数：${esc(sel.paramsText)} ｜ 顺序 #${sel.runOrder}</div><button class="btn btn-secondary btn-xs" style="margin-top:8px;" id="btnEditSelWell">✎ 编辑此孔样本</button>` : ''}
              </div>` : `<div style="margin-top:6px;font-size:12px;color:var(--text-sub);">单击两孔互换；双击样本孔直接改名和参数。</div>`}
            </div>
          </div>
        </div>
      </div>`;

    document.getElementById('plateSyncOrder').onchange = e => { pl.syncWithOrder = e.target.checked; if (pl.syncWithOrder) syncPlateAssignments(plan, true); persist(true); showToast(pl.syncWithOrder ? '已开启顺序与孔板双向同步' : '已关闭同步，两者独立排布'); };
    document.getElementById('plateFillDir').onchange = e => { pl.fillDir = e.target.value; if (pl.syncWithOrder !== false) syncPlateAssignments(plan, true); persist(true); };
    document.getElementById('btnResetOrder').onclick = () => { pushUndo(); state.runOrderIds = []; plan = E.computePlan(store, state); if (pl.syncWithOrder !== false) syncPlateAssignments(plan, true); persist(true); showToast('已按防污染规则重排', true); };
    document.getElementById('btnLayoutSubline').onclick = () => { pushUndo(); applySublineRowLayout(); persist(true); showToast('已按亚株分行排板', true); };
    document.getElementById('plateFmt').onchange = e => { pl.format = Number(e.target.value); pl.wellVol_uL = E.PLATE_FORMATS[pl.format]?.defaultVol || 1000; pl.customLayout = false; selectedWellKey = null; persist(true); };
    document.getElementById('plateVol').onchange = e => { pl.wellVol_uL = Math.max(50, Number(e.target.value) || 1000); persist(true); };
    document.getElementById('plateCol').onchange = e => { pl.colorBy = e.target.value; persist(true); };
    document.getElementById('plateUnt').onchange = e => { pl.includeUntreated = e.target.checked; persist(true); };
    document.getElementById('btnAutoPlate').onclick = () => { pushUndo(); selectedWellKey = null; syncPlateAssignments(plan, true); persist(true); showToast('已重新排板', true); };
    document.getElementById('btnExpPng').onclick = () => X.downloadPlatePng(state, plan, () => showToast('已导出 2× 高清孔板 PNG'));
    document.getElementById('btnExpSvg').onclick = () => { X.downloadPlateSvg(state, plan); showToast('已导出矢量孔板 SVG'); };
    const eb = document.getElementById('btnEditSelWell'); if (eb && sel?.sampleId) eb.onclick = () => openWellEditModal(sel.sampleId, selectedWellKey);

    root.querySelectorAll('[data-move]').forEach(btn => {
      btn.onclick = () => {
        const i = Number(btn.dataset.move), j = i + Number(btn.dataset.dir), ids = plan.reactions.map(r => r.rxnId);
        if (j < 0 || j >= ids.length) return;
        [ids[i], ids[j]] = [ids[j], ids[i]]; applyOrderList(ids);
      };
    });
    root.querySelectorAll('tr[data-drag-rxn]').forEach(tr => {
      tr.ondragstart = () => { dragRxnId = tr.dataset.dragRxn; tr.classList.add('dragging'); };
      tr.ondragend = () => { dragRxnId = null; tr.classList.remove('dragging'); root.querySelectorAll('.drag-over').forEach(x => x.classList.remove('drag-over')); };
      tr.ondragover = e => { e.preventDefault(); if (dragRxnId && dragRxnId !== tr.dataset.dragRxn) tr.classList.add('drag-over'); };
      tr.ondragleave = () => tr.classList.remove('drag-over');
      tr.ondrop = e => {
        e.preventDefault(); tr.classList.remove('drag-over');
        const dstId = tr.dataset.dragRxn; if (!dragRxnId || dragRxnId === dstId) return;
        const ids = plan.reactions.map(r => r.rxnId), from = ids.indexOf(dragRxnId), to = ids.indexOf(dstId);
        if (from < 0 || to < 0) return;
        const [moved] = ids.splice(from, 1); ids.splice(to, 0, moved);
        applyOrderList(ids); showToast('已调整顺序' + (pl.syncWithOrder !== false ? '并同步孔板' : ''), true);
      };
    });

    root.querySelectorAll('.well[data-well]').forEach(w => {
      const k = w.dataset.well;
      w.ondblclick = e => { e.stopPropagation(); const it = pl.assignments[k]; if (it?.type === 'reaction' && it.sampleId) openWellEditModal(it.sampleId, k); };
      w.onclick = () => {
        if (!selectedWellKey) { selectedWellKey = k; renderStep3(root); }
        else if (selectedWellKey === k) { selectedWellKey = null; renderStep3(root); }
        else {
          pushUndo();
          const a = pl.assignments[selectedWellKey], b = pl.assignments[k];
          if (a) pl.assignments[k] = a; else delete pl.assignments[k];
          if (b) pl.assignments[selectedWellKey] = b; else delete pl.assignments[selectedWellKey];
          pl.customLayout = true;
          if (pl.syncWithOrder !== false) syncOrderFromPlate();
          const from = selectedWellKey; selectedWellKey = null;
          persist(true); showToast(`已互换 ${from} ↔ ${k}` + (pl.syncWithOrder !== false ? '（顺序表已同步）' : ''), true);
        }
      };
    });
  }

  function openWellEditModal(sampleId, wellKey) {
    const s = state.samples.find(x => x.id === sampleId); if (!s) return;
    openModal(`编辑孔位 ${wellKey} 对应样本`, `<div class="form-grid">
      <div class="field"><label>样本名</label><input class="input" id="weLabel" value="${esc(s.label)}" /></div>
      <div class="field"><label>策略</label><select id="weType"><option value="KO" ${s.editType === 'KO' ? 'selected' : ''}>KO</option><option value="KI" ${s.editType === 'KI' ? 'selected' : ''}>KI</option></select></div>
      <div class="field"><label>Buffer</label><select id="weBuf"><option value="Buffer R" ${s.buffer === 'Buffer R' ? 'selected' : ''}>Buffer R</option><option value="GE Buffer" ${s.buffer === 'GE Buffer' ? 'selected' : ''}>GE Buffer</option><option value="Buffer T" ${s.buffer === 'Buffer T' ? 'selected' : ''}>Buffer T</option></select></div>
      <div class="field"><label>细胞系</label><select id="weCell">${store.cells.map(c => `<option value="${c.id}" ${c.id === s.cellId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
      <div class="field"><label>亚株/基因型</label><input class="input" id="weSub" value="${esc(s.subline || '')}" placeholder="如 WT / Mut" /></div>
      <div class="field"><label>电压 (V)</label><input type="number" class="input" id="weV" value="${s.voltage}" /></div>
      <div class="field"><label>脉宽 (ms)</label><input type="number" class="input" id="weW" value="${s.width}" /></div>
      <div class="field"><label>脉冲数</label><input type="number" class="input" id="weP" value="${s.pulses}" /></div>
      <div class="field"><label>细胞 (×10⁴/10µL)</label><input type="number" class="input" id="weC" value="${s.cellsPer10uL}" /></div>
      <div class="field"><label>sgRNA</label><select id="weSg">${store.reagents.sgrnas.map(g => `<option value="${g.id}" ${g.id === s.sgrnaId ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></div>
      <div class="field"><label>Donor</label><select id="weDn">${store.reagents.donors.map(d => `<option value="${d.id}" ${d.id === s.donorId ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></div>
      <div class="field"><label>Donor 终浓度 (µM)</label><input type="number" step="0.1" class="input" id="weDf" value="${s.donorFinal_uM}" /></div>
    </div>`, `<button class="btn" onclick="NeonApp.closeModal()">取消</button><button class="btn btn-primary" id="btnSaveWell">保存并同步全局</button>`);
    document.getElementById('weType').onchange = e => { const bufEl = document.getElementById('weBuf'); if (bufEl.value !== 'Buffer T') bufEl.value = e.target.value === 'KI' ? 'GE Buffer' : 'Buffer R'; };
    document.getElementById('weCell').onchange = e => {
      const c = E.findById(store.cells, e.target.value);
      if (c) {
        if (!s.customLabel) document.getElementById('weLabel').value = nextCellSampleLabel(c.id, document.getElementById('weSub').value.trim(), s.id);
        document.getElementById('weV').value = c.voltage; document.getElementById('weW').value = c.width;
        document.getElementById('weP').value = c.pulses; document.getElementById('weC').value = c.cellsPer10uL;
      }
    };
    document.getElementById('btnSaveWell').onclick = () => {
      pushUndo();
      const newLbl = document.getElementById('weLabel').value.trim();
      if (newLbl !== s.label) s.customLabel = newLbl.length > 0;
      s.label = newLbl || s.label; s.editType = document.getElementById('weType').value;
      s.buffer = document.getElementById('weBuf').value; s.cellId = document.getElementById('weCell').value;
      s.subline = document.getElementById('weSub').value.trim();
      s.voltage = Number(document.getElementById('weV').value) || s.voltage;
      s.width = Number(document.getElementById('weW').value) || s.width;
      s.pulses = Number(document.getElementById('weP').value) || s.pulses;
      s.cellsPer10uL = Number(document.getElementById('weC').value) || s.cellsPer10uL;
      s.sgrnaId = document.getElementById('weSg').value; s.donorId = document.getElementById('weDn').value;
      s.donorFinal_uM = Math.max(0.1, Number(document.getElementById('weDf').value) || 3);
      closeModal(); persist(true); showToast(`已同步更新 ${wellKey}`, true);
    };
  }
// ==================== STEP 4: Nature Protocols 终版 ====================
  function buildTimelineItems() {
    const cfg = state.config, cu = plan.culture;
    const list = [{
      time: '0 h（电转后立刻）',
      text: `用 Dispense 推杆在液面下轻柔打入预热 ${state.plate.format} 孔板（${cu.wellVol_uL} µL/孔，${cfg.antibioticTiming === 'immediate_0h' ? '含双抗' : '无双抗'}${cu.additiveEnabled ? ` + ${cu.additiveFinal_uM} µM ${cu.additiveName}` : ''}），严禁吹打，十字轻晃混匀。`
    }];
    if (cfg.antibioticTiming === 'delayed_4_6h') {
      list.push({ time: '4–6 h（细胞膜闭合）', text: `每孔补加 100× 青/链霉素双抗 ${cu.psAdd_uL_perWell} µL，轻晃混匀即可，无需换液。` });
    }
    if (cu.additiveEnabled) {
      list.push({ time: `${cu.additiveWashout_h} h（撤药换液）`, text: `300 × g 离心 5 min 弃去含 ${cu.additiveName} 上清，换回新鲜含双抗完全培养基继续扩增。` });
    } else if (cfg.antibioticTiming === 'at_24h') {
      list.push({ time: '24 h（恢复双抗）', text: '观察活率并更换或补加含双抗完全培养基。' });
    }
    list.push({ time: '48–72 h（效率检测）', text: '收一半细胞提基因组 PCR + Sanger 测序（Synthego ICE / TIDE 评估 KO 与 KI 效率），另一半继续扩增或分选单克隆。' });
    (state.protocol.customTimeline || []).forEach((ct, i) => list.push({ time: ct.time, text: ct.text, customIdx: i }));
    return list;
  }

  function chk(id, html) {
    return `<label class="check-item ${state.protocol.checks[id] ? 'done' : ''}"><input type="checkbox" data-cid="${id}" ${state.protocol.checks[id] ? 'checked' : ''} /><span class="check-text">${html}</span></label>`;
  }

  function timerBtn(key, label) {
    const t = timers[key];
    return `<button type="button" class="inline-timer no-print ${t.running ? 'running' : (t.remain === 0 ? 'done' : '')}" data-timer="${key}" title="单击开始/暂停，双击重置">${t.running ? '⏸' : (t.remain === 0 ? '✓' : '⏱')} ${label} ${fmtClock(t.remain)}</button>`;
  }

  function syncTimerDom(key) {
    const t = timers[key], l = key === 'rnp' ? '孵育' : '重悬';
    document.querySelectorAll(`[data-timer="${key}"]`).forEach(el => {
      el.classList.toggle('running', t.running && t.remain > 0);
      el.classList.toggle('done', t.remain === 0);
      el.textContent = `${t.running ? '⏸' : (t.remain === 0 ? '✓' : '⏱')} ${l} ${fmtClock(t.remain)}`;
    });
  }

  function toggleTimer(key) {
    const t = timers[key];
    if (t.remain === 0) t.remain = t.total;
    if (t.running) { clearInterval(t.handle); t.running = false; }
    else {
      t.running = true;
      t.handle = setInterval(() => {
        t.remain = Math.max(0, t.remain - 1);
        syncTimerDom(key);
        if (t.remain === 0) {
          clearInterval(t.handle); t.running = false; syncTimerDom(key);
          showToast(key === 'rnp' ? '⏰ RNP 孵育到时！' : '⏰ 细胞重悬已满 15 min！');
        }
      }, 1000);
    }
    syncTimerDom(key);
  }

  function renderStep4(root) {
    const cfg = state.config, cu = plan.culture, tl = buildTimelineItems();
    root.innerHTML = `
      <div class="card no-print" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:11px 16px;">
        <div style="display:flex;gap:7px;flex-wrap:wrap;">
          <button class="btn btn-sm ${state.benchMode ? 'btn-primary' : ''}" id="btnBenchMode">🧤 ${state.benchMode ? '退出大字模式' : '细胞间大字模式'}</button>
          <button class="btn btn-sm btn-secondary" id="btnCopyKeyTbl">📋 复制关键参数表</button>
          <button class="btn btn-sm btn-secondary" id="btnPrintKeyTbl">📄 打印单页参数表</button>
        </div>
        <div style="display:flex;gap:7px;flex-wrap:wrap;">
          <button class="btn btn-sm" id="btnResetChk">重置勾选</button>
          <button class="btn btn-primary btn-sm" id="btnOpenExpC">导出 / 打印中心</button>
        </div>
      </div>
      <div id="printableProtocol" class="proto-doc ${state.benchMode ? 'bench-mode' : ''}">
        <div class="proto-section" id="sec-summary" data-exp-sec="summary">
          <div class="proto-section-head">
            <div style="display:flex;align-items:center;gap:8px;"><span class="proto-step-badge">OVERVIEW</span><strong>${esc(state.projectName)}</strong></div>
            <span class="np-timing">${new Date().toLocaleDateString('zh-CN')} · Neon™ NxT (${cfg.tipSize} µL)</span>
          </div>
          <div class="hero-summary" style="margin-bottom:8px;">
            <span class="pill pill-blue">${plan.metrics.totalRxns} 管（KO ${plan.metrics.koCount} / KI ${plan.metrics.kiCount}）</span>
            <span class="pill">Buffer：${esc(plan.usedBuffers.join(' + '))}</span>
            <span class="pill">${plan.eBufferName} × ${plan.metrics.tubeCount} 管 (${cfg.tubeBufferVol_mL} mL/管)</span>
            <span class="pill">${esc(cfg.mixTubeType)}</span>
            <span class="pill">${state.plate.format} 孔板 (${cu.wellVol_uL} µL/孔)</span>
          </div>
          <details class="drawer" id="suppliesDrawer" data-exp-sec="supplies">
            <summary>🧳 进细胞间前 10 秒物资速备清单（共 ${plan.supplies.length} 项）</summary>
            <div class="drawer-body">${plan.supplies.map((sp, i) => chk(`sup_${i}`, esc(sp))).join('')}</div>
          </details>
        </div>
        <div class="proto-section" id="sec-s1" data-exp-sec="tables">
          <div class="proto-section-head">
            <div style="display:flex;align-items:center;gap:8px;"><span class="proto-step-badge">阶段 1</span><strong>干粉溶解、Cas9 总 Mix 与 RNP 组装</strong></div>
            <span class="np-timing">● TIMING 15–25 min</span>
          </div>
          ${chk('p1_1', '<span class="np-pause">■ PAUSE POINT</span> 干粉管 12,000 × g 瞬离 1 min 甩底，按<strong>表 1</strong> 加无菌无酶水溶解静置 5 min（<strong>sgRNA 分装冻存 -80°C，Donor 冻存 -20°C</strong>）。')}
          <div style="margin:6px 0 10px;">${renderTable1Html(false)}</div>
          ${chk('p1_2', '按<strong>表 2A</strong> 配大管 36 µM Cas9 悬液总 Mix；再按<strong>表 2B</strong> 分装至各 sgRNA 管并加 44 µM sgRNA 轻柔混匀。')}
          ${chk('p1_3', `${timerBtn('rnp', '孵育')}<span class="np-critical">▲ CRITICAL STEP</span> <strong>室温孵育 10–20 min</strong> 组装稳定 RNP（可暂存室温 ≤ 1 h），瞬离 3–5 s 甩底。`)}
          ${chk('p1_4', `按<strong>表 2B</strong> 分装至 <strong>${esc(cfg.mixTubeType)}</strong>，KI 组加对应体积 Donor 混匀。`)}
          <div style="margin:6px 0 8px;">${renderTable2Html(true)}</div>
        </div>
        <div class="proto-section" id="sec-s2" data-exp-sec="protocol">
          <div class="proto-section-head">
            <div style="display:flex;align-items:center;gap:8px;"><span class="proto-step-badge">阶段 2</span><strong>培养板预热与细胞洗涤重悬</strong></div>
            <span class="np-timing">● TIMING 10–15 min</span>
          </div>
          ${chk('p2_1', `配制 <strong>${cu.prepMedium_mL} mL</strong> 预热【${cfg.antibioticTiming === 'immediate_0h' ? '含双抗' : '无双抗'}培养基${cu.additiveEnabled ? ` + <strong>${cu.additiveAdd_uL} µL</strong> ${esc(cu.additiveName)}` : ''}】，按 <strong>${cu.wellVol_uL} µL/孔</strong> 铺入 ${state.plate.format} 孔板 37°C 预热。`)}
          ${chk('p2_2', '<span class="np-critical">▲ CRITICAL STEP</span> 按<strong>表 3</strong> 各亚株分别吸取细胞，300 × g 离心 5 min，<strong>无钙镁 PBS 洗 1 次</strong>去血清 RNase，吸干上清。')}
          ${chk('p2_3', `${timerBtn('cell', '重悬')}<span class="np-critical">▲ CRITICAL STEP</span> 按<strong>表 3</strong> 分别加对应重悬 Buffer 轻柔重悬，尽量 <strong>15 min 内</strong>电完（≤ 30 min）。`)}
          <div style="margin:6px 0 8px;">${renderTable3Html('print')}</div>
        </div>
        <div class="proto-section" id="sec-s3" data-exp-sec="order">
          <div class="proto-section-head">
            <div style="display:flex;align-items:center;gap:8px;"><span class="proto-step-badge">阶段 3</span><strong>Neon™ NxT 单通道上机与电转</strong></div>
            <span class="np-timing">● TIMING ~${plan.metrics.estTotalMin} min</span>
          </div>
          ${chk('p3_1', `准备 <strong>${plan.metrics.tubeCount} 管电转管</strong>，每管加 <strong>${cfg.tubeBufferVol_mL} mL ${plan.eBufferName}</strong>，插到底听到咔哒声。`)}
          ${chk('p3_2', `按<strong>表 4</strong> 加对应亚株重悬细胞至 <strong>${plan.rxnTotalUl} µL</strong> 混匀，用 <strong>Aspirate 推杆</strong>缓吸 <strong>${plan.aspirateUl} µL</strong>，对光确认<strong>无气泡</strong>后按序电转。`)}
          ${chk('p3_3', '<span class="np-critical">▲ CRITICAL STEP</span> 电转后立即在液面下用 <strong>Dispense 推杆</strong>轻柔打出，<strong>严禁吹打</strong>，轻晃十字混匀。同一样本单枪头上限 2 次、单管上限 12 次。')}
          <div style="margin:6px 0 8px;">${renderTable4Html(false)}</div>
        </div>
        <div class="proto-section" id="sec-s4" data-exp-sec="plate">
          <div class="proto-section-head">
            <div style="display:flex;align-items:center;gap:8px;"><span class="proto-step-badge">阶段 4</span><strong>${state.plate.format} 孔板排布图</strong></div>
            <span class="np-timing">${cu.totalWells} 孔 · ${cu.wellVol_uL} µL/孔</span>
          </div>
          ${renderPlateGridHtml(false)}
        </div>
        <div class="proto-section" id="sec-s5" data-exp-sec="timeline">
          <div class="proto-section-head">
            <div style="display:flex;align-items:center;gap:8px;"><span class="proto-step-badge">阶段 5</span><strong>电转后细胞培养与检测时间线</strong></div>
            <button class="btn btn-xs no-print" id="btnAddTl">+ 添加节点</button>
          </div>
          <div class="timeline-list">${tl.map(t => `<div class="timeline-card"><div style="display:flex;justify-content:space-between;align-items:center;"><div class="timeline-time">${esc(t.time)}</div>${t.customIdx !== undefined ? `<button class="icon-btn no-print" data-dtl="${t.customIdx}">✕</button>` : ''}</div><div style="font-size:12.5px;">${esc(t.text)}</div></div>`).join('')}</div>
        </div>
        <div class="proto-section" id="sec-extra">
          <details class="drawer print-hidden">
            <summary>? TROUBLESHOOTING — 官方通用异常排查 (MAN0026677)</summary>
            <div class="drawer-body"><div class="table-wrap"><table><thead><tr><th style="width:20%;">异常现象</th><th style="width:36%;">常见原因</th><th>解决措施</th></tr></thead><tbody>${E.OFFICIAL_TROUBLESHOOTING.map(tr => `<tr><td><strong>${esc(tr.issue)}</strong></td><td>${esc(tr.cause)}</td><td>${esc(tr.action)}</td></tr>`).join('')}</tbody></table></div></div>
          </details>
          <details class="drawer no-print">
            <summary>📊 实验结果回填（逐样本记录活率、KO / KI 效率）</summary>
            <div class="drawer-body"><div class="table-wrap" style="margin-top:6px;"><table>
              <thead><tr><th>孔位</th><th>样本</th><th>条件</th><th>电弧</th><th>24h活率(%)</th><th>KO(%)</th><th>KI(%)</th><th>备注</th></tr></thead>
              <tbody>${plan.reactions.map(r => {
                const o = (state.outcomes || {})[r.rxnId] || {};
                return `<tr data-oc-rxn="${r.rxnId}"><td class="num">${esc(r.wellKey)}</td><td><strong>${esc(r.label)}</strong></td><td class="muted-num">${esc(r.cellDisplay)} · ${esc(r.buffer)} · ${esc(r.paramsText)}</td><td><select class="table-select" data-ock="arcing"><option ${o.arcing !== '有电弧' ? 'selected' : ''}>无</option><option ${o.arcing === '有电弧' ? 'selected' : ''}>有电弧</option></select></td><td><input type="number" class="table-input" style="width:56px;" data-ock="viability24h" value="${esc(o.viability24h || '')}" /></td><td><input type="number" class="table-input" style="width:56px;" data-ock="koPct" value="${esc(o.koPct || '')}" /></td><td><input type="number" class="table-input" style="width:56px;" data-ock="kiPct" value="${esc(o.kiPct || '')}" /></td><td><input class="table-input table-input-text" style="width:130px;" data-ock="note" value="${esc(o.note || '')}" /></td></tr>`;
              }).join('')}</tbody>
            </table></div></div>
          </details>
          <details class="drawer ${exportModules.appendix ? '' : 'print-hidden'}" data-exp-sec="appendix">
            <summary>附录：Neon 枪头回收与复用参考</summary>
            <div class="drawer-body" style="font-size:12.5px;">
              <p style="margin:6px 0;"><span class="np-critical">▲ CRITICAL</span> 原文提醒 CRISPR/siRNA 原则上建议用全新枪头；应急复用须<strong>按靶点专头专用、出现电弧即弃、严禁高压灭菌、上限 ≤ 10 次</strong>。</p>
              <ol style="margin:6px 0 8px 18px;padding:0;line-height:1.7;">
                <li><strong>去 DNA</strong>：<code>9 µL DNase I Buffer + 1 µL DNase I</code> 室温 15–20 min → Stop Solution 冲 1 次。</li>
                <li><strong>冲洗消毒</strong>：ddH₂O ×3 → 70% 乙醇 ×3 → 空打柱塞 10–15 次 → 风干并静置 <strong>≥ 12 h</strong>。</li>
              </ol>
              <div style="font-size:11.5px;color:var(--text-sub);">来源：<a href="https://wiki.phagocytes.ca/index.php/Neon%C2%AE_Transfection_System" target="_blank" rel="noopener">Heit Lab Wiki ↗</a> ｜ <a href="https://pubmed.ncbi.nlm.nih.gov/25172131/" target="_blank" rel="noopener">Brees &amp; Fransen (2014) ↗</a></div>
            </div>
          </details>
        </div>
      </div>`;

    document.getElementById('btnBenchMode').onclick = () => { state.benchMode = !state.benchMode; persist(true); };
    document.getElementById('btnCopyKeyTbl').onclick = async () => { const ok = await X.copyKeySummaryTable(state, plan); showToast(ok ? '已复制关键参数表，⌘V 粘贴' : '复制失败'); };
    document.getElementById('btnPrintKeyTbl').onclick = () => X.printKeySummary(state, plan);
    document.getElementById('btnResetChk').onclick = () => { state.protocol.checks = {}; persist(true); showToast('已重置勾选'); };
    document.getElementById('btnOpenExpC').onclick = openExportModal;
    root.querySelectorAll('[data-timer]').forEach(btn => {
      const k = btn.dataset.timer;
      btn.onclick = e => { e.preventDefault(); e.stopPropagation(); toggleTimer(k); };
      btn.ondblclick = e => { e.preventDefault(); e.stopPropagation(); clearInterval(timers[k].handle); timers[k].running = false; timers[k].remain = timers[k].total; syncTimerDom(k); showToast('倒计时已重置'); };
    });
    root.querySelectorAll('[data-cid]').forEach(cb => { cb.onchange = () => { state.protocol.checks[cb.dataset.cid] = cb.checked; cb.closest('.check-item').classList.toggle('done', cb.checked); E.saveStore(store); }; });
    root.querySelectorAll('[data-oc-rxn]').forEach(tr => {
      const rid = tr.dataset.ocRxn;
      tr.querySelectorAll('[data-ock]').forEach(el => { el.oninput = el.onchange = () => { if (!state.outcomes) state.outcomes = {}; if (!state.outcomes[rid]) state.outcomes[rid] = {}; state.outcomes[rid][el.dataset.ock] = el.value; E.saveStore(store); }; });
    });
    document.getElementById('btnAddTl').onclick = () => {
      openModal('添加时间节点', `<div class="field" style="margin-bottom:8px;"><label>时间点</label><input class="input" id="nTlT" placeholder="例如：Day 5 单克隆" /></div><div class="field"><label>内容</label><textarea class="input" id="nTlX" rows="3"></textarea></div>`, `<button class="btn" onclick="NeonApp.closeModal()">取消</button><button class="btn btn-primary" id="btnSvTl">添加</button>`);
      document.getElementById('btnSvTl').onclick = () => { const time = document.getElementById('nTlT').value.trim(), text = document.getElementById('nTlX').value.trim(); if (!time || !text) return showToast('请填写完整'); state.protocol.customTimeline.push({ time, text }); closeModal(); persist(true); };
    };
    root.querySelectorAll('[data-dtl]').forEach(b => { b.onclick = () => { state.protocol.customTimeline.splice(Number(b.dataset.dtl), 1); persist(true); }; });
  }
// ==================== 全局试剂库 & 细胞库（均带实时搜索） ====================
  function openReagentModal(tab = 'sgrnas') { reagentTab = tab; libSearchTerm = ''; renderReagentModal(); }
  function renderReagentModal(focusLast = false) {
    const showInv = !!state.config.trackInventory, q = (libSearchTerm || '').trim().toLowerCase();
    const tabs = [{ id: 'sgrnas', label: 'sgRNA 库' }, { id: 'donors', label: 'Donor 库' }, { id: 'cas9', label: 'Cas9 库' }];
    if (showInv) tabs.push({ id: 'history', label: '消耗记录' });
    if (reagentTab === 'history' && !showInv) reagentTab = 'sgrnas';
    const match = txt => !q || String(txt || '').toLowerCase().includes(q);
    let bodyHtml = '';
    if (reagentTab === 'sgrnas') {
      const cs = showInv ? 8 : 7, list = store.reagents.sgrnas.map((g, i) => ({ g, i })).filter(({ g }) => match(`${g.name} ${g.targetGene} ${g.seq} ${g.primerF} ${g.primerR}`));
      bodyHtml = `<div class="table-wrap" style="margin-bottom:10px;"><table><thead><tr><th style="min-width:120px;">名称</th><th>100µM水</th><th>自定义溶法(水)</th><th>选用</th><th>目标位点</th>${showInv ? '<th>余量</th>' : ''}<th>序列/引物</th><th>删</th></tr></thead><tbody>${list.map(({ g, i }) => {
        const altC = g.altTarget_uM || 44, altV = E.calcReconstituteVol(g.volFor100uM, altC), ek = `sg_${g.id}`, isE = expandedLibRows.has(ek), hasS = !!(g.seq || g.primerF || g.primerR || g.ampliconBp);
        return `<tr>
          <td><input class="table-input table-input-text" style="width:120px;" data-lib="sgrnas" data-i="${i}" data-k="name" value="${esc(g.name)}" /></td>
          <td><input type="number" step="0.1" class="table-input" style="width:54px;" data-lib="sgrnas" data-i="${i}" data-k="volFor100uM" value="${g.volFor100uM}" /></td>
          <td style="white-space:nowrap;"><input type="number" class="table-input" style="width:46px;" data-lib="sgrnas" data-i="${i}" data-k="altTarget_uM" value="${altC}" />µM→<strong>${altV}µL</strong></td>
          <td><select class="table-select" data-lib="sgrnas" data-i="${i}" data-k="useStockMode"><option value="100" ${g.useStockMode !== 'alt' ? 'selected' : ''}>100µM</option><option value="alt" ${g.useStockMode === 'alt' ? 'selected' : ''}>${altC}µM</option></select></td>
          <td><input class="table-input table-input-text" style="width:100px;" data-lib="sgrnas" data-i="${i}" data-k="targetGene" value="${esc(g.targetGene || '')}" placeholder="选填" /></td>
          ${showInv ? `<td><input type="number" step="0.1" class="table-input" style="width:52px;" data-lib="sgrnas" data-i="${i}" data-k="remainingUl" value="${g.remainingUl ?? ''}" /></td>` : ''}
          <td><button class="btn btn-xs ${hasS ? 'btn-secondary' : 'btn-ghost'}" data-exprow="${ek}">${isE ? '▾ 收起' : (hasS ? '▸ 已填' : '▸ 序列')}</button></td>
          <td>${store.reagents.sgrnas.length > 1 ? `<button class="row-del-btn" data-ldel="sgrnas" data-i="${i}">×</button>` : ''}</td>
        </tr>${isE ? `<tr class="sub-row"><td colspan="${cs}"><div style="display:grid;grid-template-columns:1.5fr 1.3fr 1.3fr 0.7fr;gap:10px;">
          <div class="field"><label>sgRNA 序列 5'→3'</label><input class="input" data-lib="sgrnas" data-i="${i}" data-k="seq" value="${esc(g.seq || '')}" /></div>
          <div class="field"><label>鉴定引物 F</label><input class="input" data-lib="sgrnas" data-i="${i}" data-k="primerF" value="${esc(g.primerF || '')}" /></div>
          <div class="field"><label>鉴定引物 R</label><input class="input" data-lib="sgrnas" data-i="${i}" data-k="primerR" value="${esc(g.primerR || '')}" /></div>
          <div class="field"><label>产物 (bp)</label><input type="number" class="input" data-lib="sgrnas" data-i="${i}" data-k="ampliconBp" value="${esc(g.ampliconBp || '')}" /></div>
        </div></td></tr>` : ''}`;
      }).join('')}</tbody></table></div><button class="btn btn-secondary btn-sm" id="btnLibAdd">+ 新增 sgRNA</button>`;
    } else if (reagentTab === 'donors') {
      const cs = showInv ? 9 : 8, list = store.reagents.donors.map((d, i) => ({ d, i })).filter(({ d }) => match(`${d.name} ${d.type} ${d.targetGene} ${d.seq}`));
      bodyHtml = `<div class="table-wrap" style="margin-bottom:10px;"><table><thead><tr><th style="min-width:130px;">名称</th><th>类型</th><th>100µM/ng</th><th>自定义(水)</th><th>选用/用量</th><th>位点</th>${showInv ? '<th>余量</th>' : ''}<th>序列</th><th>删</th></tr></thead><tbody>${list.map(({ d, i }) => {
        const isDs = d.type === 'dsDNA', altC = d.altTarget_uM || 72, altV = !isDs ? E.calcReconstituteVol(d.volFor100uM, altC) : E.calcDsReconstituteVol(d.dsTotalNg, d.stockNgUl), ek = `dn_${d.id}`, isE = expandedLibRows.has(ek);
        return `<tr>
          <td><input class="table-input table-input-text" style="width:130px;" data-lib="donors" data-i="${i}" data-k="name" value="${esc(d.name)}" /></td>
          <td><select class="table-select" data-lib="donors" data-i="${i}" data-k="type"><option value="ssODN" ${!isDs ? 'selected' : ''}>ssODN</option><option value="dsDNA" ${isDs ? 'selected' : ''}>dsDNA</option></select></td>
          <td>${!isDs ? `<input type="number" step="0.1" class="table-input" style="width:52px;" data-lib="donors" data-i="${i}" data-k="volFor100uM" value="${d.volFor100uM}" />µL` : `<input type="number" step="50" class="table-input" style="width:60px;" data-lib="donors" data-i="${i}" data-k="dsTotalNg" value="${d.dsTotalNg || 1000}" />ng`}</td>
          <td style="white-space:nowrap;">${!isDs ? `<input type="number" class="table-input" style="width:44px;" data-lib="donors" data-i="${i}" data-k="altTarget_uM" value="${altC}" />µM→<strong>${altV}µL</strong>` : `<input type="number" step="50" class="table-input" style="width:58px;" data-lib="donors" data-i="${i}" data-k="stockNgUl" value="${d.stockNgUl || 1000}" />→<strong>${altV}µL</strong>`}</td>
          <td>${!isDs ? `<select class="table-select" data-lib="donors" data-i="${i}" data-k="useStockMode"><option value="100" ${d.useStockMode !== 'alt' ? 'selected' : ''}>100µM</option><option value="alt" ${d.useStockMode === 'alt' ? 'selected' : ''}>${altC}µM</option></select>` : `<input type="number" step="50" class="table-input" style="width:54px;" data-lib="donors" data-i="${i}" data-k="dsTargetNg10" value="${d.dsTargetNg10 || 500}" />ng`}</td>
          <td><input class="table-input table-input-text" style="width:88px;" data-lib="donors" data-i="${i}" data-k="targetGene" value="${esc(d.targetGene || '')}" placeholder="选填" /></td>
          ${showInv ? `<td><input type="number" step="0.1" class="table-input" style="width:50px;" data-lib="donors" data-i="${i}" data-k="remainingUl" value="${d.remainingUl ?? ''}" /></td>` : ''}
          <td><button class="btn btn-xs ${d.seq ? 'btn-secondary' : 'btn-ghost'}" data-exprow="${ek}">${isE ? '▾ 收起' : (d.seq ? '▸ 已填' : '▸ 序列')}</button></td>
          <td>${store.reagents.donors.length > 1 ? `<button class="row-del-btn" data-ldel="donors" data-i="${i}">×</button>` : ''}</td>
        </tr>${isE ? `<tr class="sub-row"><td colspan="${cs}"><div class="field"><label>Donor 序列 (5'→3')</label><input class="input" data-lib="donors" data-i="${i}" data-k="seq" value="${esc(d.seq || '')}" /></div></td></tr>` : ''}`;
      }).join('')}</tbody></table></div><button class="btn btn-secondary btn-sm" id="btnLibAdd">+ 新增 Donor</button>`;
    } else if (reagentTab === 'cas9') {
      const list = store.reagents.cas9.map((c, i) => ({ c, i })).filter(({ c }) => match(`${c.name} ${c.company} ${c.catalogNo}`));
      bodyHtml = `<div class="table-wrap" style="margin-bottom:10px;"><table><thead><tr><th>名称</th><th>公司</th><th>货号</th><th>浓度(mg/mL)</th><th>换算µM</th><th>甘油(%)</th>${showInv ? '<th>余量</th>' : ''}<th>删</th></tr></thead><tbody>${list.map(({ c, i }) => `<tr>
        <td><input class="table-input table-input-text" style="width:96px;" data-lib="cas9" data-i="${i}" data-k="name" value="${esc(c.name)}" /></td>
        <td><input class="table-input table-input-text" style="width:90px;" data-lib="cas9" data-i="${i}" data-k="company" value="${esc(c.company || '')}" /></td>
        <td><input class="table-input table-input-text" style="width:100px;" data-lib="cas9" data-i="${i}" data-k="catalogNo" value="${esc(c.catalogNo || '')}" /></td>
        <td><input type="number" step="0.1" class="table-input" style="width:62px;" data-lib="cas9" data-i="${i}" data-k="concMgMl" value="${c.concMgMl}" /></td>
        <td class="num">${E.round(E.cas9MgToUm(c.concMgMl, c.mwKda), 1)} µM</td>
        <td><input type="number" class="table-input" style="width:52px;" data-lib="cas9" data-i="${i}" data-k="glycerolPct" value="${c.glycerolPct}" /></td>
        ${showInv ? `<td><input type="number" step="0.1" class="table-input" style="width:56px;" data-lib="cas9" data-i="${i}" data-k="remainingUl" value="${c.remainingUl ?? ''}" /></td>` : ''}
        <td>${store.reagents.cas9.length > 1 ? `<button class="row-del-btn" data-ldel="cas9" data-i="${i}">×</button>` : ''}</td>
      </tr>`).join('')}</tbody></table></div><button class="btn btn-secondary btn-sm" id="btnLibAdd">+ 新增 Cas9</button>`;
    } else {
      const h = state.usageHistory || [];
      bodyHtml = h.length ? `<div class="table-wrap"><table><thead><tr><th>时间</th><th>项目</th><th>扣减明细</th></tr></thead><tbody>${h.map(x => `<tr><td>${esc(x.time)}</td><td>${esc(x.project)}</td><td>${esc(x.summary)}</td></tr>`).join('')}</tbody></table></div>` : `<p style="color:var(--text-sub);">暂无扣减记录。</p>`;
    }

    openModal('全局试剂库', `<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;"><div class="tab-pills">${tabs.map(t => `<button class="tab-pill ${reagentTab === t.id ? 'active' : ''}" data-lt="${t.id}">${t.label}</button>`).join('')}</div><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;"><input class="search-input" id="libSearch" value="${esc(libSearchTerm)}" placeholder="🔍 搜名称 / 位点 / 序列..." /><label style="font-size:12px;font-weight:600;color:var(--text-sub);display:inline-flex;align-items:center;gap:4px;cursor:pointer;"><input type="checkbox" id="chkTrackInv" ${showInv ? 'checked' : ''} /> 余量记录</label></div></div>${bodyHtml}`, `<button class="btn btn-primary" onclick="NeonApp.closeModal()">完成</button>`);
    const b = document.getElementById('modalBody'), ls = document.getElementById('libSearch');
    if (ls) ls.oninput = e => { libSearchTerm = e.target.value; renderReagentModal(); const x = document.getElementById('libSearch'); if (x) { x.focus(); x.setSelectionRange(x.value.length, x.value.length); } };
    document.getElementById('chkTrackInv').onchange = e => { state.config.trackInventory = e.target.checked; persist(true); renderReagentModal(); };
    b.querySelectorAll('[data-lt]').forEach(x => { x.onclick = () => { reagentTab = x.dataset.lt; renderReagentModal(); }; });
    b.querySelectorAll('[data-exprow]').forEach(x => { x.onclick = () => { const k = x.dataset.exprow; if (expandedLibRows.has(k)) expandedLibRows.delete(k); else expandedLibRows.add(k); renderReagentModal(); }; });
    b.querySelectorAll('[data-lib]').forEach(el => { el.onchange = () => { pushUndo(); const it = store.reagents[el.dataset.lib][Number(el.dataset.i)], k = el.dataset.k; it[k] = el.type === 'number' ? (el.value === '' ? '' : Number(el.value)) : el.value; persist(true); if (['type', 'concMgMl', 'volFor100uM', 'altTarget_uM', 'useStockMode', 'dsTotalNg', 'stockNgUl'].includes(k)) renderReagentModal(); }; });
    b.querySelectorAll('[data-ldel]').forEach(x => { x.onclick = () => { pushUndo(); store.reagents[x.dataset.ldel].splice(Number(x.dataset.i), 1); repairReferences(); persist(true); renderReagentModal(); }; });
    const ab = document.getElementById('btnLibAdd');
    if (ab) ab.onclick = () => {
      pushUndo(); libSearchTerm = '';
      if (reagentTab === 'sgrnas') store.reagents.sgrnas.push({ id: E.uid('sg'), name: `sgRNA-${store.reagents.sgrnas.length + 1}`, volFor100uM: 7.5, altTarget_uM: 44, useStockMode: '100', remainingUl: '', targetGene: '', seq: '', primerF: '', primerR: '', ampliconBp: '' });
      else if (reagentTab === 'donors') store.reagents.donors.push({ id: E.uid('dn'), name: `Donor-${store.reagents.donors.length + 1}`, type: 'ssODN', volFor100uM: 9.0, altTarget_uM: 72, useStockMode: '100', dsTotalNg: 1000, stockNgUl: 1000, dsTargetNg10: 500, remainingUl: '', targetGene: '', seq: '' });
      else if (reagentTab === 'cas9') store.reagents.cas9.push({ id: E.uid('cas9'), name: `Cas9-${store.reagents.cas9.length + 1}`, company: '', catalogNo: '', concMgMl: 10, mwKda: 161.3, glycerolPct: 50, remainingUl: '' });
      persist(true); renderReagentModal(true);
    };
    if (focusLast) { b.scrollTop = b.scrollHeight; const inp = b.querySelectorAll('input[data-k="name"]'); if (inp.length) { inp[inp.length - 1].focus(); inp[inp.length - 1].select(); } }
  }

  function openCellModal(autoAdd = false) {
    if (autoAdd) { cellSearchTerm = ''; pushUndo(); store.cells.push({ id: E.uid('cell'), name: '新细胞系', cellsPer10uL: 20, voltage: 1400, width: 20, pulses: 2, presetCode: 'Custom', initConcM: 1.0, source: '用户自定义', note: '' }); persist(true); }
    const q = (cellSearchTerm || '').trim().toLowerCase();
    const list = store.cells.map((c, i) => ({ c, i })).filter(({ c }) => !q || `${c.name} ${c.source || ''} ${c.note || ''} ${c.presetCode || ''}`.toLowerCase().includes(q));
    openModal(`全局细胞系参数库（${store.cells.length} 种）`, `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;"><input class="search-input" id="cellSearch" style="width:240px;" value="${esc(cellSearchTerm)}" placeholder="🔍 搜细胞名 / 来源 / 备注..." /><div style="display:flex;gap:8px;"><button class="btn btn-secondary btn-sm" id="btnAddCell">+ 新增自定义细胞系</button><button class="btn btn-sm" id="btnResetCells">恢复默认 24 种</button></div></div>
      <div class="table-wrap"><table><thead><tr><th>细胞系</th><th>电压(V)</th><th>脉宽(ms)</th><th>脉冲</th><th>细胞/10µL(×10⁴)</th><th>程序 / 来源</th><th>删</th></tr></thead><tbody>${list.map(({ c, i }) => `<tr><td><input class="table-input table-input-text" style="width:136px;" data-ci="${i}" data-k="name" value="${esc(c.name)}" /></td><td><input type="number" class="table-input" style="width:64px;" data-ci="${i}" data-k="voltage" value="${c.voltage}" /></td><td><input type="number" class="table-input" style="width:50px;" data-ci="${i}" data-k="width" value="${c.width}" /></td><td><input type="number" class="table-input" style="width:44px;" data-ci="${i}" data-k="pulses" value="${c.pulses}" /></td><td><input type="number" class="table-input" style="width:54px;" data-ci="${i}" data-k="cellsPer10uL" value="${c.cellsPer10uL}" /></td><td style="font-size:11.5px;color:var(--text-sub);"><strong>${esc(c.presetCode || '-')}</strong> · ${esc(c.source || '自定义')}${c.note ? ` · ${esc(c.note)}` : ''}</td><td>${store.cells.length > 1 ? `<button class="row-del-btn" data-cdel="${i}">×</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`, `<button class="btn btn-primary" onclick="NeonApp.closeModal()">完成</button>`);
    const b = document.getElementById('modalBody'), cs = document.getElementById('cellSearch');
    if (cs) cs.oninput = e => { cellSearchTerm = e.target.value; openCellModal(false); const x = document.getElementById('cellSearch'); if (x) { x.focus(); x.setSelectionRange(x.value.length, x.value.length); } };
    b.querySelectorAll('[data-ci]').forEach(el => { el.onchange = () => { pushUndo(); store.cells[Number(el.dataset.ci)][el.dataset.k] = el.type === 'number' ? Number(el.value) : el.value; persist(true); }; });
    b.querySelectorAll('[data-cdel]').forEach(x => { x.onclick = () => { pushUndo(); store.cells.splice(Number(x.dataset.cdel), 1); repairReferences(); persist(true); openCellModal(false); }; });
    document.getElementById('btnAddCell').onclick = () => openCellModal(true);
    document.getElementById('btnResetCells').onclick = () => { if (!confirm('恢复为默认 24 种预设？')) return; pushUndo(); store.cells = JSON.parse(JSON.stringify(E.OFFICIAL_CELL_PRESETS)); repairReferences(); persist(true); openCellModal(false); showToast('已恢复 24 种预设'); };
    if (autoAdd) { b.scrollTop = b.scrollHeight; const inp = b.querySelectorAll('input[data-k="name"]'); if (inp.length) { inp[inp.length - 1].focus(); inp[inp.length - 1].select(); } }
  }
// ==================== 项目管理 / 库存 / 备份 / 更新日志 / 反馈 / 导出 / 初始化 ====================
  function openProjectModal() {
    openModal('多方案实验管理', `<div class="table-wrap" style="margin-bottom:10px;"><table><thead><tr><th>方案名称</th><th>样本数</th><th>操作</th></tr></thead><tbody>${store.projects.map(p => `<tr><td><strong>${esc(p.projectName)}</strong> ${p.id === state.id ? '<span class="pill pill-blue">当前</span>' : ''}</td><td class="num">${(p.samples || []).length} 组</td><td style="white-space:nowrap;">${p.id !== state.id ? `<button class="btn btn-xs btn-secondary" data-swp="${p.id}">切换</button>` : ''} ${store.projects.length > 1 ? `<button class="btn btn-xs btn-danger-ghost" data-delp="${p.id}">删</button>` : ''}</td></tr>`).join('')}</tbody></table></div><div style="display:flex;gap:8px;"><button class="btn btn-primary btn-sm" id="btnNewProj">+ 新建方案</button><button class="btn btn-secondary btn-sm" id="btnDupProj">复制当前方案</button></div>`, `<button class="btn" onclick="NeonApp.closeModal()">关闭</button>`);
    document.querySelectorAll('[data-swp]').forEach(b => { b.onclick = () => { store.activeProjectId = b.dataset.swp; selectedWellKey = null; closeModal(); persist(true); showToast('已切换方案'); }; });
    document.querySelectorAll('[data-delp]').forEach(b => { b.onclick = () => { if (store.projects.length <= 1 || !confirm('删除此方案？')) return; pushUndo(); store.projects = store.projects.filter(x => x.id !== b.dataset.delp); if (store.activeProjectId === b.dataset.delp) store.activeProjectId = store.projects[0].id; persist(true); openProjectModal(); }; });
    document.getElementById('btnNewProj').onclick = () => { pushUndo(); const p = E.createDefaultProject(`实验方案 ${store.projects.length + 1}`, store.cells, store.reagents); store.projects.push(p); store.activeProjectId = p.id; closeModal(); persist(true); showToast('已新建方案'); };
    document.getElementById('btnDupProj').onclick = () => { pushUndo(); const copy = E.normalizeProject(JSON.parse(JSON.stringify(state)), store.cells, store.reagents); copy.id = E.uid('proj'); copy.projectName = `${state.projectName} 副本`; store.projects.push(copy); store.activeProjectId = copy.id; closeModal(); persist(true); showToast('已另存为新方案'); };
  }

  function openDeductModal() {
    const items = plan.stockDeductions;
    openModal('确认消耗并扣减库存', `<div class="table-wrap"><table><thead><tr><th>试剂</th><th>本次消耗</th><th>当前余量</th><th>扣减后</th></tr></thead><tbody>${items.map(d => { const cur = d.remainingUl !== '' && Number.isFinite(Number(d.remainingUl)) ? Number(d.remainingUl) : null; return `<tr><td><strong>${esc(d.name)}</strong></td><td class="num">-${d.useUl} µL</td><td class="num">${cur !== null ? cur + ' µL' : '未登记'}</td><td class="highlight-val num">${cur !== null ? E.round(Math.max(0, cur - d.useUl), 2) + ' µL' : '未登记'}</td></tr>`; }).join('')}</tbody></table></div>`, `<button class="btn" onclick="NeonApp.closeModal()">取消</button><button class="btn btn-primary" id="btnOkDed">确认扣减</button>`);
    document.getElementById('btnOkDed').onclick = () => { pushUndo(); const logs = []; items.forEach(d => { const t = (store.reagents[d.category] || []).find(x => x.id === d.id); if (t && t.remainingUl !== '' && Number.isFinite(Number(t.remainingUl))) { t.remainingUl = E.round(Math.max(0, Number(t.remainingUl) - d.useUl), 2); logs.push(`${d.name} -${d.useUl}µL`); } }); state.usageHistory.unshift({ time: new Date().toLocaleString('zh-CN'), project: state.projectName, summary: logs.join('；') || '无已登记余量' }); closeModal(); persist(true); showToast('已完成库存扣减'); };
  }

  function openDataModal() {
    openModal('本地数据备份与跨设备一键迁移 (.json)', `<div class="alert alert-ok" style="margin-bottom:12px;"><div><strong>跨设备一键迁移：</strong>本工具纯本地缓存运行（非云端）。导出「全量数据备份」含 <strong>细胞库 (${store.cells.length} 种) + 试剂库 + 全部方案 (${store.projects.length} 套)</strong>，换设备导入即可还原。</div></div><div style="display:flex;gap:8px;flex-wrap:wrap;"><button class="btn btn-primary" id="dExpAll">导出全量备份 (.json)</button><button class="btn btn-secondary" id="dExpCur">仅导出当前方案 (.json)</button><button class="btn" id="dImp">一键导入还原 (.json)</button></div>`, `<button class="btn" onclick="NeonApp.closeModal()">关闭</button>`);
    document.getElementById('dExpAll').onclick = () => { X.downloadAllStoreJson(store); showToast('已导出全量备份 .json'); };
    document.getElementById('dExpCur').onclick = () => { X.downloadProjectJson(store, state); showToast('已导出当前方案 .json'); };
    document.getElementById('dImp').onclick = () => document.getElementById('jsonFileInput').click();
  }

  function openChangelogModal() {
    try { localStorage.setItem(SEEN_VER_KEY, APP_VERSION); } catch (e) {}
    const html = CHANGELOG.map((c, idx) => `<div class="metric-tile" style="margin-bottom:10px;"><div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;"><div><span class="pill ${idx === 0 ? 'pill-blue' : ''}">${esc(c.ver)}</span>${idx === 0 ? ' <strong style="font-size:12px;color:var(--primary);">最新版本</strong>' : ''}</div><span class="muted-num">${esc(c.date)}</span></div><ul style="margin:0 0 0 18px;padding:0;font-size:12.5px;line-height:1.7;">${c.items.map(it => `<li>${esc(it)}</li>`).join('')}</ul></div>`).join('');
    openModal(`更新日志 · What's New (${APP_VERSION})`, html, `<button class="btn btn-primary" onclick="NeonApp.closeModal()">知道了</button>`);
  }

  function openFeedbackModal() {
    openModal('💬 意见反馈与问题提交', `<p style="margin-top:0;font-size:12.5px;color:var(--text-sub);">遇到计算疑问、界面小 Bug 或希望补充细胞系参数？提交后将直接转达给作者。</p><div class="form-grid" style="margin-bottom:10px;"><div class="field"><label>反馈类型</label><select id="fbType"><option>功能建议</option><option>计算 / 参数问题</option><option>界面排版优化</option><option>细胞参数补充</option><option>其他反馈</option></select></div><div class="field"><label>您的称呼/联系方式（选填）</label><input class="input" id="fbContact" placeholder="选填，方便回复" /></div></div><div class="field"><label>详细说明（必填）</label><textarea class="input" id="fbMsg" rows="4" placeholder="请描述问题或建议..."></textarea></div>`, `<button class="btn" onclick="NeonApp.closeModal()">取消</button><button class="btn btn-primary" id="btnSendFb">发送反馈</button>`);
    document.getElementById('btnSendFb').onclick = async () => {
      const msg = document.getElementById('fbMsg').value.trim(); if (!msg) return showToast('请先填写内容');
      const btn = document.getElementById('btnSendFb'); btn.disabled = true; btn.textContent = '发送中...';
      try {
        const res = await fetch('https://api.web3forms.com/submit', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ access_key: WEB3FORMS_KEY, subject: `[Neon NxT Workbench] ${document.getElementById('fbType').value}`, from_name: document.getElementById('fbContact').value.trim() || 'Workbench User', message: `${msg}\n\n---\n类型: ${document.getElementById('fbType').value}\n联系: ${document.getElementById('fbContact').value.trim() || '未填'}\n版本: ${APP_VERSION} | 方案: ${state.projectName}` }) });
        const data = await res.json();
        if (data && data.success) { closeModal(); showToast('✓ 感谢反馈！信息已发送给作者'); } else { btn.disabled = false; btn.textContent = '发送反馈'; showToast('发送失败'); }
      } catch (err) { btn.disabled = false; btn.textContent = '发送反馈'; showToast('网络异常'); }
    };
  }

  function openExportModal() {
    const mods = [['summary', '总览'], ['supplies', '进细胞间物资速备清单'], ['tables', '表1 & 表2A/2B'], ['protocol', '表3 细胞离心与重悬'], ['order', '表4 上样顺序表'], ['plate', `${state.plate.format} 孔板排布图`], ['timeline', '阶段 5 时间线'], ['appendix', '附录：Neon 枪头回收参考'], ['refs', '底部参考资料链接']];
    openModal('导出与打印中心（无网址黑白友好 · 每页底部页脚）', `<div class="metric-tile" style="margin-bottom:12px;"><div style="font-weight:700;margin-bottom:6px;">⚡ 单页关键参数汇总表</div><div style="display:flex;gap:8px;flex-wrap:wrap;"><button class="btn btn-primary btn-sm" id="xKeyPdf">打印单页参数表 (PDF)</button><button class="btn btn-secondary btn-sm" id="xKeyCopy">📋 复制表格</button><button class="btn btn-sm" id="xKeyCsv">下载 (.csv)</button></div></div><div style="margin-bottom:12px;"><div style="font-weight:700;margin-bottom:6px;">完整 Protocol 导出模块：</div><div class="form-grid" style="grid-template-columns:1fr 1fr;">${mods.map(([k, l]) => `<label style="display:flex;align-items:center;gap:6px;font-size:12.5px;cursor:pointer;"><input type="checkbox" data-em="${k}" ${exportModules[k] ? 'checked' : ''} /> ${l}</label>`).join('')}</div></div><div style="display:flex;gap:8px;flex-wrap:wrap;"><button class="btn btn-primary" id="xFullPdf">打印完整 Protocol</button><button class="btn btn-secondary" id="xMd">Markdown (.md)</button><button class="btn btn-secondary" id="xPng">孔板图 (.png)</button><button class="btn btn-secondary" id="xSvg">孔板图 (.svg)</button><button class="btn btn-secondary" id="xCsv">完整表格 (.csv)</button><button class="btn" id="xJson">全量备份 (.json)</button></div>`, `<button class="btn" onclick="NeonApp.closeModal()">关闭</button>`);
    document.querySelectorAll('[data-em]').forEach(c => { c.onchange = () => { exportModules[c.dataset.em] = c.checked; }; });
    document.getElementById('xKeyPdf').onclick = () => { closeModal(); X.printKeySummary(state, plan); };
    document.getElementById('xKeyCopy').onclick = async () => { const ok = await X.copyKeySummaryTable(state, plan); showToast(ok ? '已复制，⌘V 粘贴即可' : '复制失败'); };
    document.getElementById('xKeyCsv').onclick = () => { X.downloadKeySummaryCsv(state, plan); showToast('已导出关键参数 CSV'); };
    document.getElementById('xFullPdf').onclick = () => {
      closeModal(); const prev = state.activeStep; state.activeStep = 4; renderAll();
      const refsEl = document.getElementById('footerRefs'), supEl = document.getElementById('suppliesDrawer'), supWasOpen = supEl ? supEl.open : false;
      if (refsEl) refsEl.classList.toggle('no-print', !exportModules.refs);
      if (supEl) { supEl.classList.toggle('no-print', !exportModules.supplies); if (exportModules.supplies) supEl.open = true; }
      document.querySelectorAll('[data-exp-sec]').forEach(s => { const k = s.dataset.expSec; if (k === 'supplies') return; const hide = !exportModules[k]; s.classList.toggle('no-print', hide); if (k === 'appendix') { s.classList.toggle('print-hidden', hide); if (!hide) s.open = true; } });
      const cleanup = () => {
        if (refsEl) refsEl.classList.add('no-print');
        if (supEl) { supEl.classList.remove('no-print'); supEl.open = supWasOpen; }
        document.querySelectorAll('[data-exp-sec]').forEach(s => { s.classList.remove('no-print'); if (s.dataset.expSec === 'appendix') s.classList.toggle('print-hidden', !exportModules.appendix); });
        if (prev !== 4) { state.activeStep = prev; renderAll(); }
      };
      window.addEventListener('afterprint', cleanup, { once: true });
      requestAnimationFrame(() => setTimeout(() => window.print(), 200));
    };
    document.getElementById('xMd').onclick = () => { X.downloadMarkdown(store, state, plan, exportModules, buildTimelineItems()); showToast('已导出 Markdown'); };
    document.getElementById('xPng').onclick = () => X.downloadPlatePng(state, plan, () => showToast('已导出 2× PNG'));
    document.getElementById('xSvg').onclick = () => { X.downloadPlateSvg(state, plan); showToast('已导出 SVG'); };
    document.getElementById('xCsv').onclick = () => { X.downloadFullCsv(state, plan); showToast('已导出 CSV'); };
    document.getElementById('xJson').onclick = () => { X.downloadAllStoreJson(store); showToast('已导出全量 .json'); };
  }

  function openModal(title, bodyHtml, footerHtml = '') {
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('modalBody').innerHTML = bodyHtml;
    document.getElementById('modalFooter').innerHTML = footerHtml;
    document.getElementById('modalDialog').onkeydown = e => {
      if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox') { e.preventDefault(); e.target.dispatchEvent(new Event('change', { bubbles: true })); const pb = document.querySelector('#modalFooter .btn-primary'); if (pb) pb.click(); }
      else if (e.key === 'Escape') { closeModal(); }
    };
    document.getElementById('modalBackdrop').classList.remove('hidden');
  }
  function closeModal() { document.getElementById('modalBackdrop').classList.add('hidden'); }

  function init() {
    document.querySelectorAll('.step-tab').forEach(b => { b.onclick = () => goStep(Number(b.dataset.step)); });
    document.getElementById('projectNameInput').oninput = e => { state.projectName = e.target.value; E.saveStore(store); renderProjectSelect(); };
    document.getElementById('projectSelect').onchange = e => { store.activeProjectId = e.target.value; selectedWellKey = null; persist(true); showToast('已切换方案'); };
    document.getElementById('btnProjectMenu').onclick = openProjectModal;
    document.getElementById('btnUndo').onclick = doUndo;
    document.getElementById('btnRedo').onclick = doRedo;
    document.getElementById('btnOpenReagentLib').onclick = () => openReagentModal('sgrnas');
    document.getElementById('btnOpenCellLib').onclick = () => openCellModal(false);
    document.getElementById('btnOpenData').onclick = openDataModal;
    document.getElementById('btnQuickExport').onclick = openExportModal;
    document.getElementById('btnOpenFeedback').onclick = openFeedbackModal;
    const fbFoot = document.getElementById('btnFooterFeedback');
    if (fbFoot) {
      fbFoot.onclick = openFeedbackModal;
      const logBtn = document.createElement('button');
      logBtn.className = 'footer-fb-link';
      logBtn.style.cssText = 'color:var(--text-sub);text-decoration:none;margin-left:10px;';
      logBtn.textContent = `${APP_VERSION} 更新日志`;
      logBtn.onclick = openChangelogModal;
      fbFoot.insertAdjacentElement('afterend', logBtn);
    }
    document.getElementById('btnCloseModal').onclick = closeModal;
    document.getElementById('modalBackdrop').onclick = e => { if (e.target.id === 'modalBackdrop') closeModal(); };
    document.getElementById('btnThemeToggle').onclick = () => { store.theme = store.theme === 'dark' ? 'light' : 'dark'; persist(false); applyTheme(); };
    document.getElementById('tocMobileFab').onclick = () => document.getElementById('protoToc').classList.toggle('open-overlay');
    const backBtn = document.getElementById('btnBackToTop');
    window.addEventListener('scroll', () => { backBtn.classList.toggle('hidden', window.scrollY < 240); updateActiveToc(); }, { passive: true });
    backBtn.onclick = () => window.scrollTo({ top: 0, behavior: 'smooth' });
    document.addEventListener('keydown', e => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) doRedo(); else doUndo(); }
      else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); doRedo(); }
    });
    document.getElementById('btnResetDemo').onclick = () => { if (!confirm('恢复为默认单样本示例？（全局库不会清空）')) return; pushUndo(); const fresh = E.createDefaultProject(state.projectName, store.cells, store.reagents); fresh.id = state.id; const idx = store.projects.findIndex(p => p.id === state.id); if (idx >= 0) store.projects[idx] = fresh; state = fresh; selectedWellKey = null; persist(true); showToast('已恢复默认示例', true); };
    document.getElementById('jsonFileInput').onchange = e => {
      const file = e.target.files[0]; if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const imp = JSON.parse(reader.result); pushUndo();
          if (imp && Array.isArray(imp.projects)) { const cells = (imp.cells && imp.cells.length) ? imp.cells : store.cells, reagents = imp.reagents ? E.normalizeReagents(imp.reagents) : store.reagents; store = { version: 40, theme: imp.theme || store.theme, activeProjectId: imp.activeProjectId, cells, reagents, projects: imp.projects.map(p => E.normalizeProject(p, cells, reagents)) }; }
          else if (imp && imp.singleProject && imp.project) { if (imp.cells && imp.cells.length) store.cells = imp.cells; if (imp.reagents) store.reagents = E.normalizeReagents(imp.reagents); const p = E.normalizeProject(imp.project, store.cells, store.reagents); p.id = E.uid('proj'); store.projects.push(p); store.activeProjectId = p.id; }
          else { const p = E.normalizeProject(imp, store.cells, store.reagents); p.id = E.uid('proj'); store.projects.push(p); store.activeProjectId = p.id; }
          closeModal(); persist(true); showToast('已一键还原 .json 存档！');
        } catch (err) { showToast('JSON 文件格式无效'); }
        e.target.value = '';
      };
      reader.readAsText(file);
    };
    renderAll();
    try { if (localStorage.getItem(SEEN_VER_KEY) !== APP_VERSION) setTimeout(openChangelogModal, 250); } catch (e) {}
  }

  global.NeonApp = { closeModal, goStep };
  document.addEventListener('DOMContentLoaded', init);
})(window);
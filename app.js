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
  const APP_VERSION = 'v3.8';
  const SEEN_VER_KEY = 'neon_nxt_seen_ver';

  const CHANGELOG = [
    {
      ver: 'v3.8', date: '2026-12-19',
      items: [
        '修复 iPhone / 手机端第 ③ 步孔板右侧卡片溢出屏幕的排版问题',
        '摸条件生成器新增「RNP (Cas9+sgRNA) 浓度倍数梯度」并支持全细胞系动态自适应预览',
        'Donor 余量严格与「Mix 多配 +X 份」联动；孔板图例自动区分电转参数/密度/浓度差异',
        '新增版本更新日志（仅首次打开新版本提示，之后自动静默）'
      ]
    },
    {
      ver: 'v3.7', date: '2026-12-18',
      items: [
        '切换细胞系自动按新细胞从 #1 起智能命名（不覆盖手动自定义名）',
        '所有弹窗支持按 Enter 回车直接保存并关闭；表 4 拆开细胞与参数并补全 µL 单位',
        '打印默认隐藏浏览器网址与页眉时间，每页底部固定 Cambridge 页脚，支持物资清单打印',
        '新增匿名「意见反馈」入口'
      ]
    },
    {
      ver: 'v3.6', date: '2026-12-18',
      items: [
        '支持单样本独立配置 KO/KI、重悬 Buffer (R/GE/T)、电转参数与细胞密度',
        '内置 24 种 Neon / Neon™ NxT 细胞参数，跨方案全局永久保存并支持 .json 一键迁移'
      ]
    }
  ];

  let store = E.loadStore();
  let state = E.getActiveProject(store);
  let plan = null;
  let undoStack = [];
  let redoStack = [];
  let selectedWellKey = null;
  let reagentTab = 'sgrnas';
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
    if (u) u.disabled = undoStack.length === 0;
    if (r) r.disabled = redoStack.length === 0;
  }
  function persist(rerender = true) { E.saveStore(store); if (rerender) renderAll(); }
  function applyTheme() {
    const dark = store.theme === 'dark';
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    const tb = document.getElementById('btnThemeToggle');
    if (tb) tb.textContent = dark ? '☀' : '☾';
  }

  function isAutoSampleLabel(label) {
    const txt = (label || '').trim();
    if (!txt) return true;
    return store.cells.some(c => new RegExp(`^${c.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+#\\d+(\\s+副本)*$`).test(txt)) || /^样本\s+#\d+(\s+副本)*$/.test(txt);
  }

  function nextCellSampleLabel(cellId, excludeId = null) {
    const cell = E.findById(store.cells, cellId), base = cell ? cell.name : '样本';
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

  function getPlateKeys(format) {
    const meta = E.PLATE_FORMATS[format] || E.PLATE_FORMATS[12], keys = [];
    for (let r = 0; r < meta.rows; r++) {
      const ch = String.fromCharCode(65 + r);
      for (let c = 1; c <= meta.cols; c++) keys.push(`${ch}${c}`);
    }
    return { meta, keys };
  }

  function syncPlateAssignments(curPlan, forceReset = false) {
    const { keys } = getPlateKeys(state.plate.format);
    const items = curPlan.reactions.map(r => ({
      itemId: r.rxnId, type: 'reaction', rxnId: r.rxnId, sampleId: r.sampleId, label: r.label,
      cellId: r.cellId, cellName: r.cellName, editType: r.editType, buffer: r.buffer,
      sgrnaName: r.sgrnaName, donorName: r.donorName, runOrder: r.runOrder, tubeIndex: r.tubeIndex,
      paramsText: r.paramsText, cellsPer10uL: r.cellsPer10uL, donorFinal_uM: r.donorFinal_uM, comboKey: r.comboKey
    }));
    if (state.plate.includeUntreated) {
      curPlan.uniqueCellIds.forEach(cid => {
        const c = E.findById(store.cells, cid);
        items.push({ itemId: `untreated_${cid}`, type: 'untreated', label: `${c ? c.name : '细胞'} 未电转对照`, cellId: cid, cellName: c ? c.name : '细胞', editType: 'UNTREATED', buffer: '-', sgrnaName: 'Untreated', donorName: '-' });
      });
    }
    const itemMap = new Map(items.map(it => [it.itemId, it])), next = {};
    if (!forceReset && state.plate.customLayout && state.plate.assignments) {
      const placed = new Set();
      Object.entries(state.plate.assignments).forEach(([k, v]) => { if (keys.includes(k) && v && itemMap.has(v.itemId)) { next[k] = itemMap.get(v.itemId); placed.add(v.itemId); } });
      let i = 0;
      items.forEach(it => { if (!placed.has(it.itemId)) { while (i < keys.length && next[keys[i]]) i++; if (i < keys.length) next[keys[i++]] = it; } });
    } else {
      items.forEach((it, idx) => { if (idx < keys.length) next[keys[idx]] = it; });
      state.plate.customLayout = false;
    }
    state.plate.assignments = next;
    const wellByRxn = {};
    Object.entries(next).forEach(([k, v]) => { if (v && v.type === 'reaction') wellByRxn[v.rxnId] = k; });
    curPlan.reactions.forEach(r => { r.wellKey = wellByRxn[r.rxnId] || '-'; });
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
    if (sumEl) sumEl.innerHTML = `<span class="pill pill-blue">${m.totalRxns} 管（KO ${m.koCount} / KI ${m.kiCount}）</span><span class="pill">NxT ${state.config.tipSize} µL × ${m.tipCount}</span><span class="pill">电转管 × ${m.tubeCount}（${plan.eBufferName} ${m.totalEBuffer_mL} mL）</span><span class="pill pill-purple">${esc(plan.usedBuffers.join(' + '))}</span><span class="pill">${state.plate.format} 孔板</span>${plan.culture.additiveEnabled ? `<span class="pill pill-warn">${esc(plan.culture.additiveName)} ${plan.culture.additiveFinal_uM} µM</span>` : ''}`;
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

  const TOC_ITEMS = [{ id: 'sec-summary', label: '总览与物资' }, { id: 'sec-s1', label: '阶段 1 · RNP' }, { id: 'sec-s2', label: '阶段 2 · 细胞' }, { id: 'sec-s3', label: '阶段 3 · 电转' }, { id: 'sec-s4', label: '阶段 4 · 孔板' }, { id: 'sec-s5', label: '阶段 5 · 时间线' }, { id: 'sec-extra', label: '排错与附录' }];
  function renderProtoToc() {
    const toc = document.getElementById('protoToc'), fab = document.getElementById('tocMobileFab');
    if (!toc || !fab) return;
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
// ==================== STEP 1: 全局设定 + 样本矩阵 + 动态摸条件梯度 ====================
  function openBufferGuideModal() {
    const html = Object.values(E.BUFFER_GUIDES).map(g => `<div class="metric-tile" style="margin-bottom:10px;"><div style="font-weight:700;color:var(--primary);margin-bottom:4px;">${esc(g.label)}</div><div style="font-size:13px;">${esc(g.desc)}</div>${g.bullets.length ? `<ul style="margin:5px 0 0 18px;font-size:12.5px;">${g.bullets.map(b => `<li>${esc(b)}</li>`).join('')}</ul>` : ''}</div>`).join('');
    openModal('Neon™ NxT 重悬缓冲液官方选用指南', html, `<button class="btn btn-primary" onclick="NeonApp.closeModal()">知道了</button>`);
  }

  function renderStep1(root) {
    const cfg = state.config;
    root.innerHTML = `
      <div class="card">
        <div class="card-header"><h2 class="card-title">全局实验设定</h2><button class="btn btn-ghost btn-sm" id="btnBufGuide">ⓘ Buffer 选用指南</button></div>
        <div class="global-bar">
          <div class="field"><label>枪头规格</label><select id="cfgTipSize"><option value="10" ${cfg.tipSize == 10 ? 'selected' : ''}>10 µL 枪头 (E10 · 2 mL/管)</option><option value="100" ${cfg.tipSize == 100 ? 'selected' : ''}>100 µL 枪头 (E100 · 2 mL/管)</option></select></div>
          <div class="field"><label>配液离心管</label><select id="cfgMixTube">${['0.6 mL EP 管', '0.2 mL PCR 管', '1.5 mL EP 管'].map(t => `<option value="${t}" ${cfg.mixTubeType === t ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
          <div class="field"><label>电转后小分子添加剂</label><select id="cfgAdditiveId"><option value="none" ${cfg.additiveId === 'none' ? 'selected' : ''}>无（仅完全培养基）</option><option value="m3814" ${cfg.additiveId === 'm3814' ? 'selected' : ''}>M3814 (2 µM)</option><option value="hdr_v2" ${cfg.additiveId === 'hdr_v2' ? 'selected' : ''}>IDT HDR Enhancer V2 (1 µM)</option><option value="custom" ${cfg.additiveId === 'custom' ? 'selected' : ''}>自定义添加剂</option></select></div>
          <div class="field"><label>双抗 (P/S) 添加时机</label><select id="cfgAbTiming"><option value="delayed_4_6h" ${cfg.antibioticTiming === 'delayed_4_6h' ? 'selected' : ''}>0h 无双抗，4–6h 补双抗</option><option value="at_24h" ${cfg.antibioticTiming === 'at_24h' ? 'selected' : ''}>前 24h 无双抗，换液恢复</option><option value="immediate_0h" ${cfg.antibioticTiming === 'immediate_0h' ? 'selected' : ''}>0h 直接含双抗（不推荐）</option></select></div>
        </div>
        ${cfg.additiveId !== 'none' ? `<div class="additive-row">
          <div class="field"><label>添加剂名称</label><input class="input" id="cfgAddName" value="${esc(cfg.additiveName)}" /></div>
          <div class="field"><label>母液浓度 (mM)</label><input type="number" step="0.01" class="input" id="cfgAddStock" value="${cfg.additiveStock_mM}" /></div>
          <div class="field"><label>目标终浓度 (µM)</label><input type="number" step="0.1" class="input" id="cfgAddFinal" value="${cfg.additiveFinal_uM}" /></div>
          <div class="field"><label>撤药换液 (h)</label><input type="number" class="input" id="cfgAddWash" value="${cfg.additiveWashout_h}" /></div>
        </div>` : ''}
      </div>
      <div class="card">
        <div class="card-header">
          <div><h2 class="card-title">① 样本与电转矩阵</h2><div class="card-sub">换细胞系自动按该细胞从 #1 起智能命名；下拉菜单底部可直接新增细胞系 / sgRNA / Donor</div></div>
          <div style="display:flex;gap:7px;flex-wrap:wrap;align-items:center;">
            <div class="seg" style="width:168px;"><button type="button" class="${state.viewMode === 'cards' ? 'active' : ''}" id="btnViewCards">卡片视图</button><button type="button" class="${state.viewMode === 'batch' ? 'active' : ''}" id="btnViewBatch">批量表格</button></div>
            <button class="btn btn-secondary btn-sm" id="btnOpenOptimizer">⚡ 摸条件 / 批量矩阵</button>
            <button class="btn btn-primary btn-sm" id="btnAddSample">+ 添加样本</button>
          </div>
        </div>
        ${state.viewMode === 'batch' ? renderBatchTableHtml() : renderSampleCardsHtml()}
      </div>`;
    bindStep1Events(root);
  }

  function renderSampleCardsHtml() {
    return state.samples.map((s, idx) => {
      const cell = E.findById(store.cells, s.cellId), cas9 = E.findById(store.reagents.cas9, s.cas9Id);
      const sg = E.findById(store.reagents.sgrnas, s.sgrnaId), dn = E.findById(store.reagents.donors, s.donorId), isDs = dn && dn.type === 'dsDNA';
      return `<div class="sample-card" data-smp-id="${s.id}">
        <div class="sample-head">
          <div style="display:flex;align-items:center;gap:8px;"><span class="sample-index">#${String(idx + 1).padStart(2, '0')}</span><input class="sample-name-input" data-field="label" value="${esc(s.label)}" title="${esc(s.label)}" />${Number(s.rnpScale || 1) !== 1 ? `<span class="pill pill-warn">${s.rnpScale}× RNP</span>` : ''}</div>
          <div style="display:flex;gap:6px;"><button class="btn btn-xs" data-act="dup">复制</button>${state.samples.length > 1 ? '<button class="btn btn-xs btn-danger-ghost" data-act="del">删除</button>' : ''}</div>
        </div>
        <div class="smp-row-1">
          <div class="field"><label>策略</label><div class="seg"><button type="button" class="${s.editType === 'KO' ? 'active' : ''}" data-et="KO">KO</button><button type="button" class="${s.editType === 'KI' ? 'active ki' : ''}" data-et="KI">KI</button></div></div>
          <div class="field"><label>细胞系</label><select data-field="cellId" title="${esc(cell ? cell.name : '')}">${store.cells.map(c => `<option value="${c.id}" ${c.id === s.cellId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}<option value="__ADD_CELL__">＋ 新增自定义细胞系...</option></select></div>
          <div class="field"><label>电转条件 (V / ms / p)</label><div class="pulse-group"><div class="pulse-unit"><input type="number" class="input" data-num="voltage" value="${s.voltage}" /><span>V</span></div><div class="pulse-unit"><input type="number" class="input" data-num="width" value="${s.width}" /><span>ms</span></div><div class="pulse-unit"><input type="number" class="input" data-num="pulses" value="${s.pulses}" /><span>p</span></div></div></div>
          <div class="field"><label>重悬 Buffer</label><select data-field="buffer"><option value="Buffer R" ${s.buffer === 'Buffer R' ? 'selected' : ''}>Buffer R</option><option value="GE Buffer" ${s.buffer === 'GE Buffer' ? 'selected' : ''}>GE Buffer</option><option value="Buffer T" ${s.buffer === 'Buffer T' ? 'selected' : ''}>Buffer T</option></select></div>
          <div class="field"><label>细胞数 (×10⁴/10µL)</label><input type="number" step="1" min="1" class="input" style="text-align:center;" data-num="cellsPer10uL" value="${s.cellsPer10uL}" /></div>
        </div>
        <div class="smp-row-2">
          <div class="field"><label>Cas9</label><select data-field="cas9Id" title="${esc(cas9 ? cas9.name : '')}">${store.reagents.cas9.map(c => `<option value="${c.id}" ${c.id === s.cas9Id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
          <div class="field"><label>sgRNA</label><select data-field="sgrnaId" title="${esc(sg ? sg.name : '')}">${store.reagents.sgrnas.map(g => `<option value="${g.id}" ${g.id === s.sgrnaId ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}<option value="__ADD_SG__">＋ 新增 sgRNA...</option></select></div>
          <div class="field"><label>Donor</label>${s.editType === 'KI' ? `<select data-field="donorId" title="${esc(dn ? dn.name : '')}">${store.reagents.donors.map(d => `<option value="${d.id}" ${d.id === s.donorId ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}<option value="__ADD_DN__">＋ 新增 Donor...</option></select>` : '<input class="input" disabled value="- (KO)" />'}</div>
          <div class="field"><label>${isDs && s.editType === 'KI' ? 'dsDNA (ng/10µL)' : 'Donor 终浓度 (µM)'}</label>${s.editType === 'KI' ? (isDs ? `<input type="number" class="input" style="text-align:center;" data-dsng="${dn.id}" value="${dn.dsTargetNg10 || 500}" />` : `<input type="number" step="0.1" class="input" style="text-align:center;" data-numfloat="donorFinal_uM" value="${s.donorFinal_uM}" />`) : '<input class="input" disabled value="-" />'}</div>
          <div class="field"><label>复孔</label><input type="number" min="1" max="24" class="input" style="text-align:center;" data-num="replicates" value="${s.replicates || 1}" /></div>
          <div class="field"><label>备注（选填）</label><input class="input" data-field="note" value="${esc(s.note)}" title="${esc(s.note)}" placeholder="选填..." /></div>
        </div>
      </div>`;
    }).join('');
  }

  function renderBatchTableHtml() {
    return `<div style="display:flex;gap:8px;margin-bottom:10px;"><button class="btn btn-xs" id="btnFillDownCell">↓ 第一行细胞/参数向下填充全部</button></div>
      <div class="table-wrap"><table>
        <thead><tr><th style="width:120px;">样本名</th><th style="width:66px;">策略</th><th style="width:122px;">细胞系</th><th style="width:176px;">电转参数 (V / ms / p)</th><th style="width:108px;">Buffer</th><th style="width:74px;">细胞(×10⁴)</th><th style="width:112px;">sgRNA</th><th style="width:112px;">Donor</th><th style="width:68px;">Donor量</th><th style="width:52px;">复孔</th><th style="width:74px;">操作</th></tr></thead>
        <tbody>${state.samples.map(s => {
          const dn = E.findById(store.reagents.donors, s.donorId), isDs = dn && dn.type === 'dsDNA';
          return `<tr data-smp-id="${s.id}">
            <td><input class="table-input table-input-text" style="width:112px;" data-field="label" value="${esc(s.label)}" title="${esc(s.label)}" /></td>
            <td><select class="table-select" style="width:60px;" data-field="editType"><option value="KO" ${s.editType === 'KO' ? 'selected' : ''}>KO</option><option value="KI" ${s.editType === 'KI' ? 'selected' : ''}>KI</option></select></td>
            <td><select class="table-select" style="width:116px;" data-field="cellId">${store.cells.map(c => `<option value="${c.id}" ${c.id === s.cellId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}<option value="__ADD_CELL__">＋ 新增细胞...</option></select></td>
            <td style="white-space:nowrap;"><input type="number" class="table-input" style="width:62px;" data-num="voltage" value="${s.voltage}" /><input type="number" class="table-input" style="width:46px;" data-num="width" value="${s.width}" /><input type="number" class="table-input" style="width:40px;" data-num="pulses" value="${s.pulses}" /></td>
            <td><select class="table-select" style="width:102px;" data-field="buffer"><option value="Buffer R" ${s.buffer === 'Buffer R' ? 'selected' : ''}>Buffer R</option><option value="GE Buffer" ${s.buffer === 'GE Buffer' ? 'selected' : ''}>GE Buffer</option><option value="Buffer T" ${s.buffer === 'Buffer T' ? 'selected' : ''}>Buffer T</option></select></td>
            <td><input type="number" class="table-input" style="width:56px;" data-num="cellsPer10uL" value="${s.cellsPer10uL}" /></td>
            <td><select class="table-select" style="width:104px;" data-field="sgrnaId">${store.reagents.sgrnas.map(g => `<option value="${g.id}" ${g.id === s.sgrnaId ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}<option value="__ADD_SG__">＋ 新增...</option></select></td>
            <td>${s.editType === 'KI' ? `<select class="table-select" style="width:104px;" data-field="donorId">${store.reagents.donors.map(d => `<option value="${d.id}" ${d.id === s.donorId ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}<option value="__ADD_DN__">＋ 新增...</option></select>` : '<span style="color:var(--text-sub);">-</span>'}</td>
            <td>${s.editType === 'KI' ? (isDs ? `<input type="number" class="table-input" style="width:58px;" data-dsng="${dn.id}" value="${dn.dsTargetNg10 || 500}" />` : `<input type="number" step="0.1" class="table-input" style="width:54px;" data-numfloat="donorFinal_uM" value="${s.donorFinal_uM}" />`) : '<span style="color:var(--text-sub);">-</span>'}</td>
            <td><input type="number" min="1" class="table-input" style="width:44px;" data-num="replicates" value="${s.replicates || 1}" /></td>
            <td style="white-space:nowrap;"><button class="btn btn-xs" data-act="dup">复</button> ${state.samples.length > 1 ? '<button class="btn btn-xs btn-danger-ghost" data-act="del">删</button>' : ''}</td>
          </tr>`;
        }).join('')}</tbody>
      </table></div>`;
  }

  function bindStep1Events(root) {
    const cfg = state.config;
    document.getElementById('btnBufGuide').onclick = openBufferGuideModal;
    document.getElementById('cfgTipSize').onchange = e => { pushUndo(); cfg.tipSize = Number(e.target.value); persist(true); };
    document.getElementById('cfgMixTube').onchange = e => { cfg.mixTubeType = e.target.value; persist(true); };
    document.getElementById('cfgAbTiming').onchange = e => { cfg.antibioticTiming = e.target.value; persist(true); };
    document.getElementById('cfgAdditiveId').onchange = e => {
      cfg.additiveId = e.target.value; const p = E.ADDITIVE_PRESETS[cfg.additiveId];
      if (p && cfg.additiveId !== 'none') { cfg.additiveName = p.name; cfg.additiveStock_mM = p.stock_mM; cfg.additiveFinal_uM = p.final_uM; cfg.additiveWashout_h = p.washout_h; }
      persist(true);
    };
    const bindAdd = (id, key, num) => { const el = document.getElementById(id); if (el) el.onchange = () => { cfg[key] = num ? (Number(el.value) || 0) : el.value; persist(true); }; };
    bindAdd('cfgAddName', 'additiveName', false); bindAdd('cfgAddStock', 'additiveStock_mM', true); bindAdd('cfgAddFinal', 'additiveFinal_uM', true); bindAdd('cfgAddWash', 'additiveWashout_h', true);
    document.getElementById('btnViewCards').onclick = () => { state.viewMode = 'cards'; persist(true); };
    document.getElementById('btnViewBatch').onclick = () => { state.viewMode = 'batch'; persist(true); };
    document.getElementById('btnOpenOptimizer').onclick = openOptimizerModal;
    document.getElementById('btnAddSample').onclick = () => {
      pushUndo(); const b = state.samples[state.samples.length - 1] || {}, c = E.findById(store.cells, b.cellId || 'thp1');
      state.samples.push(E.makeSample({ ...b, id: E.uid('smp'), label: nextCellSampleLabel(c.id), replicates: 1, bufferManual: false }, c, cfg.donorFinal_uM));
      persist(true);
    };
    const fillBtn = document.getElementById('btnFillDownCell');
    if (fillBtn) fillBtn.onclick = () => { pushUndo(); const f = state.samples[0]; state.samples.forEach(s => { s.cellId = f.cellId; s.cas9Id = f.cas9Id; s.voltage = f.voltage; s.width = f.width; s.pulses = f.pulses; s.cellsPer10uL = f.cellsPer10uL; }); persist(true); showToast('已向下填充细胞系与参数', true); };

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
          if (b.dataset.act === 'dup') { pushUndo(); state.samples.push({ ...smp, id: E.uid('smp'), label: nextCellSampleLabel(smp.cellId), bufferManual: false }); persist(true); }
          else if (b.dataset.act === 'del' && state.samples.length > 1) { pushUndo(); state.samples = state.samples.filter(x => x.id !== smp.id); persist(true); showToast('已删除样本', true); }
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
            if (f === 'cellId') { const c = E.findById(store.cells, el.value); if (c) { if (isAutoSampleLabel(smp.label)) smp.label = nextCellSampleLabel(c.id, smp.id); smp.voltage = c.voltage; smp.width = c.width; smp.pulses = c.pulses; smp.cellsPer10uL = c.cellsPer10uL; } }
            persist(true);
          };
        } else { el.oninput = () => { smp[f] = el.value; E.saveStore(store); }; el.onblur = () => renderAll(); }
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
    const initCell = E.findById(store.cells, state.samples[0]?.cellId || 'thp1');
    const defDenStep = initCell.cellsPer10uL >= 20 ? 10 : (initCell.cellsPer10uL >= 10 ? 5 : 4);
    openModal('⚡ 摸条件梯度 & 批量矩阵生成器', `
      <div class="form-grid" style="margin-bottom:12px;">
        <div class="field"><label>目标细胞系（围绕其推荐参数动态生成）</label><select id="optCell">${store.cells.map(c => `<option value="${c.id}" ${c.id === initCell.id ? 'selected' : ''}>${esc(c.name)} (${c.voltage}V/${c.width}ms/${c.pulses}p · ${c.cellsPer10uL}万)</option>`).join('')}</select></div>
        <div class="field"><label>生成方式</label><select id="optMode"><option value="replace">替换当前样本列表</option><option value="append">追加到现有样本之后</option></select></div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px;">
        <div class="metric-tile">
          <div style="font-weight:700;margin-bottom:6px;">1. 电转参数梯度</div>
          <div class="form-grid" style="grid-template-columns:1.2fr 0.8fr 0.9fr;gap:6px;margin-bottom:6px;">
            <div class="field"><label>维度</label><select id="optEpAxis"><option value="voltage">电压 (V)</option><option value="width">脉宽 (ms)</option><option value="pulses">脉冲 (p)</option></select></div>
            <div class="field"><label>管数</label><input type="number" min="2" max="12" class="input" id="optEpCount" value="3" /></div>
            <div class="field"><label>步进</label><input type="number" min="1" class="input" id="optEpStep" value="100" /></div>
          </div>
          <div class="metric-sub" id="optEpPrev" style="margin-bottom:8px;color:var(--primary);font-weight:600;"></div>
          <button class="btn btn-secondary btn-xs" id="optVolt">生成电转梯度</button>
        </div>

        <div class="metric-tile">
          <div style="font-weight:700;margin-bottom:6px;">2. Donor 终浓度梯度 (KI)</div>
          <div class="form-grid" style="grid-template-columns:1fr 1fr 1fr;gap:6px;margin-bottom:6px;">
            <div class="field"><label>KI 管数</label><input type="number" min="2" max="12" class="input" id="optDnCount" value="4" /></div>
            <div class="field"><label>起始(µM)</label><input type="number" min="0.1" step="0.5" class="input" id="optDnStart" value="1" /></div>
            <div class="field"><label>步进(µM)</label><input type="number" min="0.1" step="0.5" class="input" id="optDnStep" value="1" /></div>
          </div>
          <label style="font-size:11.5px;display:inline-flex;align-items:center;gap:5px;margin-bottom:4px;cursor:pointer;"><input type="checkbox" id="optDnWithKo" checked /> 附带 1 管 KO 对照 (Buffer R)</label>
          <div class="metric-sub" id="optDnPrev" style="margin-bottom:8px;color:var(--primary);font-weight:600;"></div>
          <button class="btn btn-secondary btn-xs" id="optDonor">生成浓度梯度</button>
        </div>

        <div class="metric-tile">
          <div style="font-weight:700;margin-bottom:6px;">3. 细胞密度梯度</div>
          <div class="form-grid" style="grid-template-columns:1fr 1fr;gap:6px;margin-bottom:6px;">
            <div class="field"><label>管数</label><input type="number" min="2" max="10" class="input" id="optDenCount" value="3" /></div>
            <div class="field"><label>步进 (×10⁴/10µL)</label><input type="number" min="1" class="input" id="optDenStep" value="${defDenStep}" /></div>
          </div>
          <div class="metric-sub" id="optDenPrev" style="margin-bottom:8px;color:var(--primary);font-weight:600;"></div>
          <button class="btn btn-secondary btn-xs" id="optDens">生成密度梯度</button>
        </div>

        <div class="metric-tile">
          <div style="font-weight:700;margin-bottom:6px;">4. RNP (Cas9 + sgRNA) 浓度梯度</div>
          <div class="form-grid" style="grid-template-columns:1fr 1fr 1fr;gap:6px;margin-bottom:6px;">
            <div class="field"><label>管数</label><input type="number" min="2" max="8" class="input" id="optRnpCount" value="3" /></div>
            <div class="field"><label>起始倍数</label><input type="number" min="0.25" step="0.25" class="input" id="optRnpStart" value="0.5" /></div>
            <div class="field"><label>步进倍数</label><input type="number" min="0.25" step="0.25" class="input" id="optRnpStep" value="0.5" /></div>
          </div>
          <div class="metric-sub" id="optRnpPrev" style="margin-bottom:8px;color:var(--primary);font-weight:600;"></div>
          <button class="btn btn-secondary btn-xs" id="optRnp">生成 RNP 梯度</button>
        </div>
      </div>
      <div class="metric-tile" style="margin-top:10px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
        <div><strong>5. 按全局试剂库批量生成</strong><div class="metric-sub">按现有全部 ${store.reagents.sgrnas.length} 条 sgRNA × Donor 批量建行</div></div>
        <button class="btn btn-secondary btn-sm" id="optMatrix">批量生成</button>
      </div>`, `<button class="btn" onclick="NeonApp.closeModal()">关闭</button>`);

    const gc = () => E.findById(store.cells, document.getElementById('optCell').value);
    const applySamples = arr => { pushUndo(); state.samples = document.getElementById('optMode').value === 'append' ? state.samples.concat(arr) : arr; state.viewMode = 'batch'; closeModal(); persist(true); showToast(`已生成 ${arr.length} 管样本`, true); };
    const getEpArr = () => { const c = gc(), ax = document.getElementById('optEpAxis').value, cnt = Math.max(2, Math.min(12, parseInt(document.getElementById('optEpCount').value, 10) || 3)), step = Math.max(1, Number(document.getElementById('optEpStep').value) || (ax === 'voltage' ? 100 : ax === 'width' ? 5 : 1)); return { c, axis: ax, arr: buildCenteredSeq(ax === 'voltage' ? c.voltage : ax === 'width' ? c.width : c.pulses, cnt, step, ax === 'voltage' ? 200 : 1) }; };
    const getDnArr = () => ({ withKo: document.getElementById('optDnWithKo').checked, arr: Array.from({ length: Math.max(2, Math.min(12, parseInt(document.getElementById('optDnCount').value, 10) || 4)) }, (_, i) => E.round((Math.max(0.1, Number(document.getElementById('optDnStart').value) || 1)) + i * (Math.max(0.1, Number(document.getElementById('optDnStep').value) || 1)), 2)) });
    const getDenArr = () => { const c = gc(); return { c, arr: buildCenteredSeq(c.cellsPer10uL, Math.max(2, Math.min(10, parseInt(document.getElementById('optDenCount').value, 10) || 3)), Math.max(1, Number(document.getElementById('optDenStep').value) || 5), 2) }; };
    const getRnpArr = () => Array.from({ length: Math.max(2, Math.min(8, parseInt(document.getElementById('optRnpCount').value, 10) || 3)) }, (_, i) => E.round((Math.max(0.25, Number(document.getElementById('optRnpStart').value) || 0.5)) + i * (Math.max(0.25, Number(document.getElementById('optRnpStep').value) || 0.5)), 2));

    const refreshPreviews = () => {
      const ep = getEpArr(), u = ep.axis === 'voltage' ? 'V' : ep.axis === 'width' ? 'ms' : 'p';
      document.getElementById('optEpPrev').textContent = `基准 ${ep.c.voltage}V/${ep.c.width}ms/${ep.c.pulses}p → ${ep.arr.map(v => `${v}${u}`).join(' / ')}`;
      const dn = getDnArr();
      document.getElementById('optDnPrev').textContent = `${dn.withKo ? 'KO + ' : ''}KI：${dn.arr.map(v => `${v}µM`).join(' / ')}`;
      const de = getDenArr();
      document.getElementById('optDenPrev').textContent = `推荐 ${de.c.cellsPer10uL}万 → ${de.arr.map(v => `${v}万`).join(' / ')}`;
      const rn = getRnpArr(), bc = Number(state.config.cas9Final_uM) || 1.55;
      document.getElementById('optRnpPrev').textContent = rn.map(s => `${s}× (${E.round(bc * s, 2)}µM)`).join(' / ');
    };

    document.getElementById('optEpAxis').onchange = e => { document.getElementById('optEpStep').value = e.target.value === 'voltage' ? 100 : e.target.value === 'width' ? 5 : 1; refreshPreviews(); };
    document.getElementById('optCell').onchange = () => { const c = gc(); document.getElementById('optDenStep').value = c.cellsPer10uL >= 20 ? 10 : (c.cellsPer10uL >= 10 ? 5 : 4); refreshPreviews(); };
    ['optEpCount', 'optEpStep', 'optDnCount', 'optDnStart', 'optDnStep', 'optDnWithKo', 'optDenCount', 'optDenStep', 'optRnpCount', 'optRnpStart', 'optRnpStep'].forEach(id => { const el = document.getElementById(id); el.oninput = el.onchange = refreshPreviews; });
    refreshPreviews();

    document.getElementById('optVolt').onclick = () => { const { c, axis, arr } = getEpArr(), u = axis === 'voltage' ? 'V' : axis === 'width' ? 'ms' : 'p'; applySamples(arr.map(v => E.makeSample({ label: `${c.name} ${v}${u}`, cellId: c.id, editType: 'KO', [axis]: v }, c))); };
    document.getElementById('optDonor').onclick = () => { const c = gc(), { withKo, arr } = getDnArr(), list = []; if (withKo) list.push(E.makeSample({ label: `${c.name} KO对照`, cellId: c.id, editType: 'KO', buffer: 'Buffer R' }, c)); arr.forEach(u => list.push(E.makeSample({ label: `${c.name} KI ${u}µM`, cellId: c.id, editType: 'KI', buffer: 'GE Buffer', donorFinal_uM: u }, c))); applySamples(list); };
    document.getElementById('optDens').onclick = () => { const { c, arr } = getDenArr(); applySamples(arr.map(d => E.makeSample({ label: `${c.name} ${d}万`, cellId: c.id, editType: 'KO', cellsPer10uL: d }, c))); };
    document.getElementById('optRnp').onclick = () => { const c = gc(), arr = getRnpArr(); applySamples(arr.map(s => E.makeSample({ label: `${c.name} ${s}×RNP`, cellId: c.id, editType: 'KO', rnpScale: s }, c))); };
    document.getElementById('optMatrix').onclick = () => { const c = gc(); applySamples(store.reagents.sgrnas.map((g, i) => { const dn = store.reagents.donors[i] || store.reagents.donors[0]; return E.makeSample({ label: `${c.name} ${g.name}`, cellId: c.id, editType: dn ? 'KI' : 'KO', sgrnaId: g.id, donorId: dn ? dn.id : '' }, c); })); };
  }
// ==================== STEP 2: 表 1 / 表 2A·2B / 表 3 ====================
  function renderTable1Html(interactive) {
    const rows = [];
    store.reagents.cas9.forEach((c, i) => {
      const use = plan.cas9UseMap.get(c.id);
      if (!interactive && !use) return;
      rows.push(`<tr>
        <td>${interactive ? `<input class="table-input table-input-text" style="width:90px;" data-t1="cas9" data-i="${i}" data-k="name" value="${esc(c.name)}" />` : `<strong>${esc(c.name)}</strong>`}</td>
        <td>Cas9</td>
        <td>${interactive ? `<input type="number" step="0.1" class="table-input" data-t1="cas9" data-i="${i}" data-k="concMgMl" value="${c.concMgMl}" /> mg/mL` : `${c.concMgMl} mg/mL`}</td>
        <td class="muted-num">≈ ${E.round(E.cas9MgToUm(c.concMgMl, c.mwKda), 1)} µM</td>
        <td><span class="pill">原液</span></td>
        <td>${use ? `接表 2A（共 ${use} µL）` : '<span class="muted-num">未用</span>'}</td>
        ${interactive ? '<td>-</td>' : ''}
      </tr>`);
    });
    store.reagents.sgrnas.forEach((g, i) => {
      const st = plan.sgStatusMap.get(g.id);
      if (!interactive && !st) return;
      const altC = g.altTarget_uM || 44, altV = E.calcReconstituteVol(g.volFor100uM, altC);
      rows.push(`<tr>
        <td>${interactive ? `<input class="table-input table-input-text" style="width:90px;" data-t1="sgrnas" data-i="${i}" data-k="name" value="${esc(g.name)}" />` : `<strong>${esc(g.name)}</strong>`}</td>
        <td>sgRNA</td>
        <td style="white-space:nowrap;">${interactive ? `加 <input type="number" step="0.1" class="table-input" style="width:52px;" data-t1="sgrnas" data-i="${i}" data-k="volFor100uM" value="${g.volFor100uM}" /> µL 水` : `100 µM 加 ${g.volFor100uM} µL`}</td>
        <td style="white-space:nowrap;">${interactive ? `<input type="number" class="table-input" style="width:46px;" data-t1="sgrnas" data-i="${i}" data-k="altTarget_uM" value="${altC}" /> µM → <strong>${altV} µL</strong> 无菌无酶水` : `${altC} µM → <strong>${altV} µL</strong> 无菌无酶水`}</td>
        <td>${interactive ? `<select class="table-select" data-t1="sgrnas" data-i="${i}" data-k="useStockMode"><option value="100" ${g.useStockMode !== 'alt' ? 'selected' : ''}>100 µM</option><option value="alt" ${g.useStockMode === 'alt' ? 'selected' : ''}>${altC} µM</option></select>` : `<span class="pill pill-blue">${E.getActiveOligoConc(g)} µM</span>`}</td>
        <td>${st ? (st.needDilute ? `先稀 44 µM：<strong>${st.stockTakeUl} + ${st.waterAddUl} µL</strong>` : '<span class="text-ok">免稀释，接表 2B</span>') : '<span class="muted-num">未用</span>'}</td>
        ${interactive ? `<td>${store.reagents.sgrnas.length > 1 ? `<button class="row-del-btn" data-t1del="sgrnas" data-i="${i}" title="删除">×</button>` : ''}</td>` : ''}
      </tr>`);
    });
    store.reagents.donors.forEach((d, i) => {
      const use = plan.donorStatusMap.get(d.id);
      if (!interactive && !use) return;
      const isDs = d.type === 'dsDNA', altC = d.altTarget_uM || 72;
      const altV = !isDs ? E.calcReconstituteVol(d.volFor100uM, altC) : E.calcDsReconstituteVol(d.dsTotalNg, d.stockNgUl);
      const sampleRxn = plan.reactions.find(r => r.editType === 'KI' && r.donorId === d.id);
      const perVol = sampleRxn ? sampleRxn.donorVolUl : null;
      const nextStr = use ? (perVol ? `接表 2B（${perVol} µL/管，含余量共 ${use} µL）` : `接表 2B（共 ${use} µL）`) : '<span class="muted-num">未用</span>';
      rows.push(`<tr>
        <td>${interactive ? `<input class="table-input table-input-text" style="width:90px;" data-t1="donors" data-i="${i}" data-k="name" value="${esc(d.name)}" />` : `<strong>${esc(d.name)}</strong>`}</td>
        <td>${esc(d.type)}</td>
        <td style="white-space:nowrap;">${!isDs ? (interactive ? `加 <input type="number" step="0.1" class="table-input" style="width:52px;" data-t1="donors" data-i="${i}" data-k="volFor100uM" value="${d.volFor100uM}" /> µL 水` : `100 µM 加 ${d.volFor100uM} µL`) : (interactive ? `干粉 <input type="number" step="50" class="table-input" style="width:62px;" data-t1="donors" data-i="${i}" data-k="dsTotalNg" value="${d.dsTotalNg || 1000}" /> ng` : `总 ${d.dsTotalNg || 1000} ng`)}</td>
        <td style="white-space:nowrap;">${!isDs ? (interactive ? `<input type="number" class="table-input" style="width:46px;" data-t1="donors" data-i="${i}" data-k="altTarget_uM" value="${altC}" /> µM → <strong>${altV} µL</strong> 无菌无酶水` : `${altC} µM → <strong>${altV} µL</strong> 无菌无酶水`) : (interactive ? `<input type="number" step="50" class="table-input" style="width:62px;" data-t1="donors" data-i="${i}" data-k="stockNgUl" value="${d.stockNgUl || 1000}" /> ng/µL → <strong>${altV} µL</strong> 无菌无酶水` : `${d.stockNgUl || 1000} ng/µL → <strong>${altV} µL</strong> 无菌无酶水`)}</td>
        <td>${!isDs ? (interactive ? `<select class="table-select" data-t1="donors" data-i="${i}" data-k="useStockMode"><option value="100" ${d.useStockMode !== 'alt' ? 'selected' : ''}>100 µM</option><option value="alt" ${d.useStockMode === 'alt' ? 'selected' : ''}>${altC} µM</option></select>` : `<span class="pill pill-purple">${E.getActiveOligoConc(d)} µM</span>`) : (interactive ? `<input type="number" step="50" class="table-input" style="width:60px;" data-t1="donors" data-i="${i}" data-k="dsTargetNg10" value="${d.dsTargetNg10 || 500}" /> ng/管` : `<span class="pill pill-purple">${d.dsTargetNg10 || 500} ng/管</span>`)}</td>
        <td>${nextStr}</td>
        ${interactive ? `<td>${store.reagents.donors.length > 1 ? `<button class="row-del-btn" data-t1del="donors" data-i="${i}" title="删除">×</button>` : ''}</td>` : ''}
      </tr>`);
    });
    return `<div class="table-caption"><span>表 1 · 干粉溶解与母液设置</span>${interactive ? '<div style="display:flex;gap:6px;"><button class="btn btn-xs btn-secondary" id="t1AddSg">+ sgRNA</button><button class="btn btn-xs btn-secondary" id="t1AddDn">+ Donor</button></div>' : ''}</div>
      <div class="table-wrap"><table><thead><tr><th>试剂</th><th>类型</th><th>100 µM / 干粉量</th><th>目标母液溶法（无菌无酶水）</th><th>当前母液 / 用量</th><th>下一步衔接</th>${interactive ? '<th style="width:34px;"></th>' : ''}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
  }

  function renderTable2Html(simplified = false) {
    const tube = esc(state.config.mixTubeType || '0.6 mL EP 管');
    const wf = simplified ? '' : `<div class="workflow-box"><strong>标准两步法流程（对照下方表 2A / 2B 加液）：</strong><ol>
      <li><strong>Step A</strong>：按<strong>表 2A</strong> 按 Buffer 配好大管 36 µM Cas9 总 Mix。</li>
      <li><strong>Step B</strong>：按<strong>表 2B</strong> 分装 Cas9 悬液至各 sgRNA 管并加 44 µM sgRNA，<strong>室温孵育 10–20 min</strong>（组装后室温可暂存 ≤ 1 h）。</li>
      <li><strong>Step C</strong>：室温瞬离 3–5 s 甩底，分装至 ${tube}，KI 组加入对应 Donor 混匀。</li>
      <li><strong>Step D</strong>：加入表 3 重悬细胞至 ${plan.rxnTotalUl} µL，吸 ${plan.aspirateUl} µL 在 <strong>15 min 内</strong>完成电转（最长 ≤ 30 min）。</li>
    </ol></div>`;
    const t2a = simplified
      ? `<div class="table-caption">表 2A · Cas9 悬液总 Mix（36 µM，按 Buffer 配制）</div><div class="table-wrap" style="margin-bottom:10px;"><table><thead><tr><th>重悬 Buffer</th><th>加 Cas9 原液</th><th>加重悬 Buffer</th></tr></thead><tbody>${plan.cas9MasterMixes.map(p => `<tr><td><span class="pill ${p.buffer === 'GE Buffer' ? 'pill-purple' : 'pill-blue'}">${esc(p.buffer)}</span></td><td class="highlight-val num">${p.stockUl} µL</td><td class="highlight-val num">${p.bufUl} µL</td></tr>`).join('')}</tbody></table></div>`
      : `<div class="table-caption">表 2A · Cas9 悬液总 Mix（36 µM，按重悬 Buffer 合并）</div><div class="table-wrap" style="margin-bottom:14px;"><table><thead><tr><th>Cas9</th><th>Buffer</th><th>涵盖 sgRNA</th><th>管数 (+余量)</th><th>加 Cas9 原液</th><th>加 Buffer</th><th>总体积</th></tr></thead><tbody>${plan.cas9MasterMixes.map(p => `<tr><td><strong>${esc(p.cas9Name)}</strong></td><td><span class="pill ${p.buffer === 'GE Buffer' ? 'pill-purple' : 'pill-blue'}">${esc(p.buffer)}</span></td><td class="ellipsis" title="${esc(p.sgListText)}">${esc(p.sgListText)}</td><td class="muted-num">${p.rxnCount} 管 (+${E.round(p.effRxnCount - p.rxnCount, 2)})</td><td class="highlight-val num">${p.stockUl} µL</td><td class="highlight-val num">${p.bufUl} µL</td><td class="muted-num">${p.totalUl} µL</td></tr>`).join('')}</tbody></table></div>`;
    const t2b = simplified
      ? `<div class="table-caption">表 2B · 各 sgRNA 组装与每管分装加样</div><div class="table-wrap"><table><thead><tr><th>sgRNA</th><th>Buffer</th><th>取表 2A Cas9 悬液</th><th>加 sgRNA</th><th>每管分装与加样 (→${plan.rxnTotalUl} µL)</th></tr></thead><tbody>${plan.rnpMixes.map(m => `<tr><td><strong>${esc(m.sgrnaName)}</strong>${m.rnpScale !== 1 ? ` <span class="pill">${m.rnpScale}×</span>` : ''}</td><td><span class="pill ${m.buffer === 'GE Buffer' ? 'pill-purple' : 'pill-blue'}">${esc(m.buffer)}</span></td><td class="highlight-val num">${m.cas9SubMixUl} µL</td><td class="highlight-val num">${m.sgWorkMixUl} µL</td><td>${m.branches.map(br => `<div><strong>${br.labels.map(esc).join('、')}</strong>：${br.rnpVolUl} µL RNP${br.editType === 'KI' ? ` + <strong>${br.donorVolUl} µL ${esc(br.donorName)}</strong>` : (br.padVolUl > 0 ? ` + ${br.padVolUl} µL 补液` : '')} + ${br.cellVolUl} µL 细胞</div>`).join('')}</td></tr>`).join('')}</tbody></table></div>`
      : `<div class="table-caption">表 2B · 各 sgRNA 组装与 Donor 分装明细</div><div class="table-wrap"><table><thead><tr><th>sgRNA</th><th>Buffer</th><th>管数 (+余量)</th><th>取表 2A Cas9 悬液</th><th>加 sgRNA</th><th>RNP / 摩尔比</th><th>分装与 Donor / 细胞加样</th></tr></thead><tbody>${plan.rnpMixes.map(m => `<tr><td><strong>${esc(m.sgrnaName)}</strong>${m.rnpScale !== 1 ? ` <span class="pill pill-warn">${m.rnpScale}×</span>` : ''}</td><td><span class="pill ${m.buffer === 'GE Buffer' ? 'pill-purple' : 'pill-blue'}">${esc(m.buffer)}</span></td><td class="muted-num">${m.rxnCount} (+${plan.mixExtra})</td><td class="highlight-val num">${m.cas9SubMixUl} µL</td><td class="highlight-val num">${m.sgWorkMixUl} µL <span class="muted-num">(${m.sgWorkConc}µM)</span></td><td class="muted-num">${m.totalRnpMixUl} µL · ${m.molarRatio}:1</td><td style="font-size:12px;">${m.branches.map(br => `<div><strong>${br.labels.map(esc).join('、')}</strong>：${br.rnpVolUl} µL RNP${br.editType === 'KI' ? ` + <strong style="color:var(--purple);">${br.donorVolUl} µL ${esc(br.donorName)}</strong> (${br.donorType === 'ssODN' ? br.donorFinal_uM + 'µM' : br.dsTargetNg + 'ng'})` : (br.padVolUl > 0 ? ` + 补 ${br.padVolUl} µL` : '')} + ${br.cellVolUl} µL 细胞</div>`).join('')}</td></tr>`).join('')}</tbody></table></div>`;
    return `${wf}${t2a}${t2b}`;
  }

  function renderTable3Html(mode = 'edit') {
    if (mode === 'print') {
      return `<div class="table-caption">表 3 · 细胞离心与重悬体积表</div><div class="table-wrap"><table><thead><tr><th>细胞系</th><th>重悬 Buffer</th><th>吸取起始细胞离心</th><th>PBS 洗后加重悬液</th><th>每管加细胞 (→${plan.rxnTotalUl} µL)</th></tr></thead><tbody>${plan.cellGroups.map(cg => `<tr><td><strong>${esc(cg.cellName)}</strong></td><td><span class="pill ${cg.buffer === 'GE Buffer' ? 'pill-purple' : 'pill-blue'}">${esc(cg.buffer)}</span></td><td class="highlight-val num">${esc(cg.harvestText)}</td><td class="highlight-val num">${cg.totalBufUl} µL ${esc(cg.buffer)}</td><td class="num"><strong>${cg.perRxnCellUl} µL</strong></td></tr>`).join('')}</tbody></table></div>`;
    }
    return `<div class="table-caption">表 3 · 细胞计数、离心与重悬计算表（按细胞系 + Buffer + 密度分组）</div><div class="table-wrap"><table><thead><tr><th>细胞系</th><th>Buffer</th><th>计划细胞/10µL (×10⁴)</th><th>管数 (+余量)</th><th>总细胞</th><th>起始浓度 (×10⁶/mL)</th><th>吸取离心</th><th>洗后加重悬液</th><th>每管加细胞</th></tr></thead><tbody>${plan.cellGroups.map(cg => `<tr><td><strong>${esc(cg.cellName)}</strong></td><td><span class="pill ${cg.buffer === 'GE Buffer' ? 'pill-purple' : 'pill-blue'}">${esc(cg.buffer)}</span></td><td><input type="number" step="1" min="1" class="table-input" data-t3-plan="${cg.key}" value="${cg.cellsPer10uL}" /></td><td class="muted-num">${cg.rxnCount} (+${cg.extraRxn})</td><td class="muted-num">${cg.totalCellsText}</td><td><input type="number" step="0.05" min="0.05" class="table-input" data-init-conc="${cg.cellId}" value="${cg.initConcM}" /></td><td class="highlight-val num">${esc(cg.harvestText)}</td><td class="highlight-val num">${cg.totalBufUl} µL ${esc(cg.buffer)}</td><td class="num">${cg.perRxnCellUl} µL</td></tr>`).join('')}</tbody></table></div>`;
  }

  function renderStep2(root) {
    const cfg = state.config;
    root.innerHTML = `<div class="param-bar">
        <span class="param-chip">Cas9 <input type="number" step="0.05" id="pCas9" value="${cfg.cas9Final_uM}" /> µM</span>
        <span class="param-chip">sgRNA <input type="number" step="0.05" id="pSg" value="${cfg.sgFinal_uM}" /> µM</span>
        <span class="param-chip">Donor <input type="number" step="0.1" id="pDn" value="${cfg.donorFinal_uM}" /> µM</span>
        <span class="param-chip">Mix 多配 +<input type="number" step="0.1" min="0" id="pMixEx" value="${cfg.mixExtraRxn}" /> 份</span>
        <span class="param-chip">细胞多配 +<input type="number" step="0.1" min="0" id="pCellEx" value="${cfg.cellExtraRxn}" /> 份</span>
        ${cfg.trackInventory ? '<button class="btn btn-secondary btn-xs" style="margin-left:auto;" id="btnDeductStock">确认扣减库存</button>' : ''}
      </div>
      <div class="card">${renderTable1Html(true)}</div>
      <div class="card">${renderTable2Html(false)}</div>
      <div class="card">${renderTable3Html('edit')}</div>`;
    const bindP = (id, key, min) => { document.getElementById(id).onchange = e => { pushUndo(); cfg[key] = Math.max(min, Number(e.target.value) || 0); persist(true); }; };
    bindP('pCas9', 'cas9Final_uM', 0.1); bindP('pSg', 'sgFinal_uM', 0.1); bindP('pMixEx', 'mixExtraRxn', 0); bindP('pCellEx', 'cellExtraRxn', 0);
    document.getElementById('pDn').onchange = e => { pushUndo(); const oldV = Number(cfg.donorFinal_uM), newV = Math.max(0.1, Number(e.target.value) || 3); cfg.donorFinal_uM = newV; state.samples.forEach(s => { if (Number(s.donorFinal_uM) === oldV) s.donorFinal_uM = newV; }); persist(true); };
    const ded = document.getElementById('btnDeductStock'); if (ded) ded.onclick = openDeductModal;
    root.querySelectorAll('[data-t1]').forEach(el => { el.onchange = () => { pushUndo(); const it = store.reagents[el.dataset.t1][Number(el.dataset.i)]; if (it) it[el.dataset.k] = el.type === 'number' ? Number(el.value) : el.value; persist(true); }; });
    root.querySelectorAll('[data-t1del]').forEach(b => { b.onclick = () => { pushUndo(); store.reagents[b.dataset.t1del].splice(Number(b.dataset.i), 1); repairReferences(); persist(true); showToast('已删除试剂', true); }; });
    document.getElementById('t1AddSg').onclick = () => { pushUndo(); store.reagents.sgrnas.push({ id: E.uid('sg'), name: `sgRNA-${store.reagents.sgrnas.length + 1}`, volFor100uM: 7.5, altTarget_uM: 44, useStockMode: '100', remainingUl: '', targetGene: '', seq: '', primerF: '', primerR: '', ampliconBp: '' }); persist(true); };
    document.getElementById('t1AddDn').onclick = () => { pushUndo(); store.reagents.donors.push({ id: E.uid('dn'), name: `Donor-${store.reagents.donors.length + 1}`, type: 'ssODN', volFor100uM: 9.0, altTarget_uM: 72, useStockMode: '100', dsTotalNg: 1000, stockNgUl: 1000, dsTargetNg10: 500, remainingUl: '', targetGene: '', seq: '' }); persist(true); };
    root.querySelectorAll('[data-init-conc]').forEach(el => { el.onchange = () => { const c = store.cells.find(x => x.id === el.dataset.initConc); if (c) { c.initConcM = Math.max(0.05, Number(el.value) || 1.0); persist(true); } }; });
    root.querySelectorAll('[data-t3-plan]').forEach(el => { el.onchange = () => { const cg = plan.cellGroups.find(x => x.key === el.dataset.t3Plan); if (!cg) return; pushUndo(); const v = Math.max(1, Number(el.value) || 20); cg.sampleIds.forEach(sid => { const s = state.samples.find(x => x.id === sid); if (s) s.cellsPer10uL = v; }); persist(true); }; });
  }

  // ==================== STEP 3: 表 4 + 交互式培养孔板 ====================
  function renderTable4Html() {
    return `<div class="table-caption">表 4 · 单通道防交叉污染上样顺序表（${state.config.tubeBufferVol_mL} mL ${plan.eBufferName}/管）</div>
      <div class="table-wrap"><table><thead><tr><th>顺序</th><th>样本</th><th>细胞系</th><th>电转参数</th><th>策略</th><th>Buffer</th><th>单管体系 (${plan.rxnTotalUl} µL → 吸 ${plan.aspirateUl} µL)</th><th>孔位</th></tr></thead>
      <tbody>${plan.reactions.map(r => {
        const mix = r.editType === 'KI' ? `${r.rnpVolUl} µL RNP + ${r.donorVolUl} µL ${esc(r.donorName)} + ${r.cellVolUl} µL 细胞` : (r.padVolUl > 0 ? `${r.rnpVolUl} µL RNP + ${r.padVolUl} µL 补液 + ${r.cellVolUl} µL 细胞` : `${r.rnpVolUl} µL RNP + ${r.cellVolUl} µL 细胞`);
        return `<tr><td class="num">#${r.runOrder}</td><td title="${esc(r.label)}"><strong>${esc(r.label)}</strong><div style="font-size:11px;color:var(--text-sub);">${esc(r.sgrnaName)}</div></td><td>${esc(r.cellName)}</td><td class="num" style="font-size:12px;">${esc(r.paramsText)}</td><td><span class="pill ${r.editType === 'KI' ? 'pill-purple' : 'pill-blue'}">${r.editType}</span></td><td><span class="pill">${esc(r.buffer)}</span></td><td style="font-size:12px;">${mix}</td><td class="highlight-val num">${esc(r.wellKey)}</td></tr>`;
      }).join('')}</tbody></table></div>`;
  }

  function renderPlateGridHtml(interactive) {
    const pl = state.plate, { meta } = getPlateKeys(pl.format), { getStyle, legend } = X.getPlateColorMap(state);
    let cells = '<div></div>';
    for (let c = 1; c <= meta.cols; c++) cells += `<div class="plate-col-head">${c}</div>`;
    for (let r = 0; r < meta.rows; r++) {
      const ch = String.fromCharCode(65 + r);
      cells += `<div class="plate-row-head">${ch}</div>`;
      for (let c = 1; c <= meta.cols; c++) {
        const k = `${ch}${c}`, it = pl.assignments[k], sel = interactive && selectedWellKey === k;
        if (it) {
          const st = getStyle(it), cls = it.type === 'untreated' ? 'well-untreated' : (it.editType === 'KI' ? 'well-ki' : 'well-ko');
          const tip = it.type === 'untreated' ? `${k}: ${it.label}` : `${k}: ${it.label} | ${it.cellName} | ${it.editType} | ${it.buffer} | ${it.paramsText}（双击编辑）`;
          cells += `<div class="well ${cls} ${sel ? 'selected' : ''}" ${interactive ? `data-well="${k}"` : ''} title="${esc(tip)}" style="background:${st.bg};border-color:${st.border};color:${st.text};"><div class="well-id">${k}</div><div class="well-label">${esc(it.label)}</div><div class="well-sub">${it.type === 'untreated' ? 'Untreated' : `${it.editType} · ${esc(it.editType === 'KI' ? it.donorName : it.sgrnaName)}`}</div></div>`;
        } else { cells += `<div class="well empty ${sel ? 'selected' : ''}" ${interactive ? `data-well="${k}"` : ''}><div class="well-id">${k}</div></div>`; }
      }
    }
    return `<div class="plate-shell ${pl.format == 96 ? 'plate-96' : ''}"><div class="plate-grid" style="grid-template-columns:24px repeat(${meta.cols}, minmax(0,1fr));">${cells}</div><div class="legend-row">${legend.map(l => `<span class="legend-item"><span class="legend-dot" style="background:${l.style.bg};border-color:${l.style.border}"></span>${esc(l.label)}</span>`).join('')}</div></div>`;
  }

  function renderStep3(root) {
    const pl = state.plate, cu = plan.culture, sel = selectedWellKey ? pl.assignments[selectedWellKey] : null;
    root.innerHTML = `<div class="card">${renderTable4Html()}</div>
      <div class="card">
        <div class="card-header">
          <div><h2 class="card-title">交互式培养孔板</h2><div class="card-sub">相同实验配方自动同色（色盲友好），Untreated 为最淡浅灰；单击互换，<strong>双击样本孔直接编辑</strong></div></div>
          <div style="display:flex;gap:7px;flex-wrap:wrap;"><button class="btn btn-sm" id="btnAutoPlate">重新排板</button><button class="btn btn-sm btn-secondary" id="btnExpPng">下载 PNG</button><button class="btn btn-sm btn-secondary" id="btnExpSvg">下载 SVG</button></div>
        </div>
        <div class="plate-toolbar"><div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
          <label style="font-size:12px;font-weight:600;color:var(--text-sub);">规格 <select id="plateFmt" style="width:auto;margin-left:4px;">${[6, 12, 24, 48, 96].map(f => `<option value="${f}" ${pl.format == f ? 'selected' : ''}>${f} 孔板</option>`).join('')}</select></label>
          <label style="font-size:12px;font-weight:600;color:var(--text-sub);">单孔(µL) <input type="number" id="plateVol" class="input" style="width:76px;display:inline-block;margin-left:4px;" value="${pl.wellVol_uL}" /></label>
          <label style="font-size:12px;font-weight:600;color:var(--text-sub);">配色规则 <select id="plateCol" style="width:auto;margin-left:4px;"><option value="combo" ${pl.colorBy === 'combo' ? 'selected' : ''}>同配方同色（默认）</option><option value="editType" ${pl.colorBy === 'editType' ? 'selected' : ''}>按 KO / KI</option><option value="buffer" ${pl.colorBy === 'buffer' ? 'selected' : ''}>按 Buffer</option><option value="cell" ${pl.colorBy === 'cell' ? 'selected' : ''}>按细胞系</option><option value="sgrna" ${pl.colorBy === 'sgrna' ? 'selected' : ''}>按 sgRNA</option></select></label>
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
              ${selectedWellKey && sel ? `<div style="margin-top:6px;font-size:12.5px;"><strong>${esc(sel.label)}</strong><div style="color:var(--text-sub);margin-top:3px;">${esc(sel.cellName)} ｜ ${sel.type === 'untreated' ? 'Untreated' : `${sel.editType} · ${esc(sel.buffer)}`}</div>${sel.type === 'reaction' ? `<div style="color:var(--text-sub);">sgRNA：${esc(sel.sgrnaName)} ｜ Donor：${esc(sel.donorName)}</div><div style="color:var(--text-sub);">参数：${esc(sel.paramsText)} ｜ 顺序 #${sel.runOrder}</div><button class="btn btn-secondary btn-xs" style="margin-top:8px;" id="btnEditSelWell">✎ 编辑此孔样本</button>` : ''}</div>` : `<div style="margin-top:6px;font-size:12px;color:var(--text-sub);">单击两孔互换；双击样本孔直接改名和参数。</div>`}
            </div>
          </div>
        </div>
      </div>`;
    document.getElementById('plateFmt').onchange = e => { pl.format = Number(e.target.value); pl.wellVol_uL = E.PLATE_FORMATS[pl.format]?.defaultVol || 1000; pl.customLayout = false; selectedWellKey = null; persist(true); };
    document.getElementById('plateVol').onchange = e => { pl.wellVol_uL = Math.max(50, Number(e.target.value) || 1000); persist(true); };
    document.getElementById('plateCol').onchange = e => { pl.colorBy = e.target.value; persist(true); };
    document.getElementById('plateUnt').onchange = e => { pl.includeUntreated = e.target.checked; persist(true); };
    document.getElementById('btnAutoPlate').onclick = () => { pushUndo(); selectedWellKey = null; syncPlateAssignments(plan, true); persist(true); showToast('已重新排板', true); };
    document.getElementById('btnExpPng').onclick = () => X.downloadPlatePng(state, plan, () => showToast('已导出 2× 高清孔板 PNG'));
    document.getElementById('btnExpSvg').onclick = () => { X.downloadPlateSvg(state, plan); showToast('已导出矢量孔板 SVG'); };
    const eb = document.getElementById('btnEditSelWell'); if (eb && sel && sel.sampleId) eb.onclick = () => openWellEditModal(sel.sampleId, selectedWellKey);
    root.querySelectorAll('.well[data-well]').forEach(w => {
      const k = w.dataset.well;
      w.ondblclick = e => { e.stopPropagation(); const it = pl.assignments[k]; if (it && it.type === 'reaction' && it.sampleId) openWellEditModal(it.sampleId, k); };
      w.onclick = () => {
        if (!selectedWellKey) { selectedWellKey = k; renderStep3(root); }
        else if (selectedWellKey === k) { selectedWellKey = null; renderStep3(root); }
        else { pushUndo(); const a = pl.assignments[selectedWellKey], b = pl.assignments[k]; if (a) pl.assignments[k] = a; else delete pl.assignments[k]; if (b) pl.assignments[selectedWellKey] = b; else delete pl.assignments[selectedWellKey]; pl.customLayout = true; const from = selectedWellKey; selectedWellKey = null; persist(true); showToast(`已互换 ${from} ↔ ${k}`, true); }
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
      <div class="field"><label>电压 (V)</label><input type="number" class="input" id="weV" value="${s.voltage}" /></div>
      <div class="field"><label>脉宽 (ms)</label><input type="number" class="input" id="weW" value="${s.width}" /></div>
      <div class="field"><label>脉冲数</label><input type="number" class="input" id="weP" value="${s.pulses}" /></div>
      <div class="field"><label>细胞 (×10⁴/10µL)</label><input type="number" class="input" id="weC" value="${s.cellsPer10uL}" /></div>
      <div class="field"><label>sgRNA</label><select id="weSg">${store.reagents.sgrnas.map(g => `<option value="${g.id}" ${g.id === s.sgrnaId ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></div>
      <div class="field"><label>Donor</label><select id="weDn">${store.reagents.donors.map(d => `<option value="${d.id}" ${d.id === s.donorId ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></div>
      <div class="field"><label>Donor 终浓度 (µM)</label><input type="number" step="0.1" class="input" id="weDf" value="${s.donorFinal_uM}" /></div>
    </div>`, `<button class="btn" onclick="NeonApp.closeModal()">取消</button><button class="btn btn-primary" id="btnSaveWell">保存并同步全局</button>`);
    document.getElementById('weType').onchange = e => { const bufEl = document.getElementById('weBuf'); if (bufEl.value !== 'Buffer T') bufEl.value = e.target.value === 'KI' ? 'GE Buffer' : 'Buffer R'; };
    document.getElementById('weCell').onchange = e => { const c = E.findById(store.cells, e.target.value); if (c) { const lbl = document.getElementById('weLabel'); if (isAutoSampleLabel(lbl.value)) lbl.value = nextCellSampleLabel(c.id, s.id); document.getElementById('weV').value = c.voltage; document.getElementById('weW').value = c.width; document.getElementById('weP').value = c.pulses; document.getElementById('weC').value = c.cellsPer10uL; } };
    document.getElementById('btnSaveWell').onclick = () => { pushUndo(); s.label = document.getElementById('weLabel').value.trim() || s.label; s.editType = document.getElementById('weType').value; s.buffer = document.getElementById('weBuf').value; s.cellId = document.getElementById('weCell').value; s.voltage = Number(document.getElementById('weV').value) || s.voltage; s.width = Number(document.getElementById('weW').value) || s.width; s.pulses = Number(document.getElementById('weP').value) || s.pulses; s.cellsPer10uL = Number(document.getElementById('weC').value) || s.cellsPer10uL; s.sgrnaId = document.getElementById('weSg').value; s.donorId = document.getElementById('weDn').value; s.donorFinal_uM = Math.max(0.1, Number(document.getElementById('weDf').value) || 3); closeModal(); persist(true); showToast(`已同步更新 ${wellKey}`, true); };
  }
// ==================== STEP 4: 极简终版 Nature Protocols ====================
  function buildTimelineItems() {
    const cfg = state.config, cu = plan.culture;
    const list = [{ time: '0 h（电转后立刻）', text: `用 Dispense 推杆在液面下轻柔打入预热 ${state.plate.format} 孔板（${cu.wellVol_uL} µL/孔，${cfg.antibioticTiming === 'immediate_0h' ? '含双抗' : '无双抗'}${cu.additiveEnabled ? ` + ${cu.additiveFinal_uM} µM ${cu.additiveName}` : ''}），严禁吹打，十字轻晃混匀。` }];
    if (cfg.antibioticTiming === 'delayed_4_6h') list.push({ time: '4–6 h（细胞膜闭合）', text: `每孔补加 100× 青/链霉素双抗 ${cu.psAdd_uL_perWell} µL，轻晃混匀即可，无需换液。` });
    if (cu.additiveEnabled) list.push({ time: `${cu.additiveWashout_h} h（撤药换液）`, text: `300 × g 离心 5 min 弃去含 ${cu.additiveName} 上清，换回新鲜含双抗完全培养基继续扩增。` });
    else if (cfg.antibioticTiming === 'at_24h') list.push({ time: '24 h（恢复双抗）', text: '观察活率并更换或补加含双抗完全培养基。' });
    list.push({ time: '48–72 h（效率检测）', text: '收一半细胞提基因组 PCR + Sanger 测序（Synthego ICE / TIDE 评估 KO 与 KI 效率），另一半继续扩增或分选单克隆。' });
    (state.protocol.customTimeline || []).forEach((ct, i) => list.push({ time: ct.time, text: ct.text, customIdx: i }));
    return list;
  }

  function chk(id, html) {
    const done = !!state.protocol.checks[id];
    return `<label class="check-item ${done ? 'done' : ''}"><input type="checkbox" data-cid="${id}" ${done ? 'checked' : ''} /><span class="check-text">${html}</span></label>`;
  }

  function timerBtn(key, label) {
    const t = timers[key];
    return `<button type="button" class="inline-timer no-print ${t.running ? 'running' : (t.remain === 0 ? 'done' : '')}" data-timer="${key}" title="单击开始/暂停，双击重置">${t.running ? '⏸' : (t.remain === 0 ? '✓' : '⏱')} ${label} ${fmtClock(t.remain)}</button>`;
  }

  function syncTimerDom(key) {
    const t = timers[key], lbl = key === 'rnp' ? '孵育' : '重悬';
    document.querySelectorAll(`[data-timer="${key}"]`).forEach(el => {
      el.classList.toggle('running', t.running && t.remain > 0);
      el.classList.toggle('done', t.remain === 0);
      el.textContent = `${t.running ? '⏸' : (t.remain === 0 ? '✓' : '⏱')} ${lbl} ${fmtClock(t.remain)}`;
    });
  }

  function toggleTimer(key) {
    const t = timers[key];
    if (t.remain === 0) t.remain = t.total;
    if (t.running) { clearInterval(t.handle); t.running = false; }
    else {
      t.running = true;
      t.handle = setInterval(() => {
        t.remain = Math.max(0, t.remain - 1); syncTimerDom(key);
        if (t.remain === 0) { clearInterval(t.handle); t.running = false; syncTimerDom(key); showToast(key === 'rnp' ? '⏰ RNP 室温孵育 15 min 到时！' : '⏰ 细胞重悬已满 15 min！'); }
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
        <div style="display:flex;gap:7px;flex-wrap:wrap;"><button class="btn btn-sm" id="btnResetChk">重置勾选</button><button class="btn btn-primary btn-sm" id="btnOpenExpC">导出 / 打印中心</button></div>
      </div>
      <div id="printableProtocol" class="proto-doc ${state.benchMode ? 'bench-mode' : ''}">
        <div class="proto-section" id="sec-summary" data-exp-sec="summary">
          <div class="proto-section-head"><div style="display:flex;align-items:center;gap:8px;"><span class="proto-step-badge">OVERVIEW</span><strong>${esc(state.projectName)}</strong></div><span class="np-timing">${new Date().toLocaleDateString('zh-CN')} · Neon™ NxT (${cfg.tipSize} µL)</span></div>
          <div class="hero-summary" style="margin-bottom:8px;"><span class="pill pill-blue">${plan.metrics.totalRxns} 管（KO ${plan.metrics.koCount} / KI ${plan.metrics.kiCount}）</span><span class="pill">Buffer：${esc(plan.usedBuffers.join(' + '))}</span><span class="pill">${plan.eBufferName} × ${plan.metrics.tubeCount} 管 (${cfg.tubeBufferVol_mL} mL/管)</span><span class="pill">${esc(cfg.mixTubeType)}</span><span class="pill">${state.plate.format} 孔板 (${cu.wellVol_uL} µL/孔)</span></div>
          <details class="drawer" id="suppliesDrawer" data-exp-sec="supplies"><summary>🧳 进细胞间前 10 秒物资速备清单（共 ${plan.supplies.length} 项）</summary><div class="drawer-body">${plan.supplies.map((sp, i) => chk(`sup_${i}`, esc(sp))).join('')}</div></details>
        </div>
        <div class="proto-section" id="sec-s1" data-exp-sec="tables">
          <div class="proto-section-head"><div style="display:flex;align-items:center;gap:8px;"><span class="proto-step-badge">阶段 1</span><strong>干粉溶解、Cas9 总 Mix 与 RNP 组装</strong></div><span class="np-timing">● TIMING 15–25 min</span></div>
          ${chk('p1_1', '<span class="np-pause">■ PAUSE POINT</span> 将干粉管 12,000 × g 瞬离 1 min 甩至管底，按<strong>表 1</strong> 加无菌无酶水溶解静置 5 min 混匀（<strong>sgRNA 建议分装冻存 -80°C，Donor 冻存 -20°C</strong>）。')}
          <div style="margin:6px 0 10px;">${renderTable1Html(false)}</div>
          ${chk('p1_2', '按<strong>表 2A</strong>（按重悬 Buffer 分组）先配大管 36 µM Cas9 悬液总 Mix；再按<strong>表 2B</strong> 分装至各 sgRNA 管并加入 44 µM sgRNA 轻柔混匀。')}
          ${chk('p1_3', `${timerBtn('rnp', '孵育')}<span class="np-critical">▲ CRITICAL STEP</span> <strong>室温（20–25°C）孵育 10–20 min</strong> 组装稳定 RNP（组装后室温可暂存 ≤ 1 h）。仅室温瞬离 3–5 秒甩回管底即可。`)}
          ${chk('p1_4', `按<strong>表 2B</strong> 分装至 <strong>${esc(cfg.mixTubeType)}</strong>，KI 组加入对应体积 Donor 混匀。`)}
          <div style="margin:6px 0 8px;">${renderTable2Html(true)}</div>
        </div>
        <div class="proto-section" id="sec-s2" data-exp-sec="protocol">
          <div class="proto-section-head"><div style="display:flex;align-items:center;gap:8px;"><span class="proto-step-badge">阶段 2</span><strong>培养板预热与细胞洗涤重悬</strong></div><span class="np-timing">● TIMING 10–15 min</span></div>
          ${chk('p2_1', `配制 <strong>${cu.prepMedium_mL} mL</strong> 预热【${cfg.antibioticTiming === 'immediate_0h' ? '含双抗' : '无双抗'}培养基${cu.additiveEnabled ? ` + <strong>${cu.additiveAdd_uL} µL</strong> ${esc(cu.additiveName)} (${cu.additiveStock_mM} mM → ${cu.additiveFinal_uM} µM)` : ''}】，按 <strong>${cu.wellVol_uL} µL/孔</strong> 铺入 ${state.plate.format} 孔板放回 37°C 预热。`)}
          ${chk('p2_2', '<span class="np-critical">▲ CRITICAL STEP</span> 按<strong>表 3</strong> 吸取对数生长期（活率 >95%）细胞，300 × g 离心 5 min；用<strong>无钙镁 PBS 洗 1 次</strong>彻底去血清 RNase，吸干上清。')}
          ${chk('p2_3', `${timerBtn('cell', '重悬')}<span class="np-critical">▲ CRITICAL STEP</span> 按<strong>表 3</strong> 加入对应重悬 Buffer 轻柔重悬。重悬后及与 RNP 混匀后应尽量在 <strong>15 min 内</strong>完成电转（最长 ≤ 30 min）；多组建议分批重悬。`)}
          <div style="margin:6px 0 8px;">${renderTable3Html('print')}</div>
        </div>
        <div class="proto-section" id="sec-s3" data-exp-sec="order">
          <div class="proto-section-head"><div style="display:flex;align-items:center;gap:8px;"><span class="proto-step-badge">阶段 3</span><strong>Neon™ NxT 单通道上机与电转</strong></div><span class="np-timing">● TIMING ~${plan.metrics.estTotalMin} min</span></div>
          ${chk('p3_1', `准备 <strong>${plan.metrics.tubeCount} 根 Neon™ NxT 电转管</strong>，每管加足 <strong>${cfg.tubeBufferVol_mL} mL ${plan.eBufferName}</strong>，插到底听到咔哒声且底座就位（同 sgRNA/Donor/Buffer 可共管，上限 12 次；换靶点或 Buffer 须换管）。`)}
          ${chk('p3_2', `按<strong>表 4</strong> 向每管 RNP（±Donor）加入对应体积重悬细胞至 <strong>${plan.rxnTotalUl} µL</strong>，轻柔混匀。`)}
          ${chk('p3_3', `<span class="np-critical">▲ CRITICAL STEP</span> 按紧活塞锁扣装上 ${cfg.tipSize} µL ClipTip 枪头，用 <strong>Aspirate 推杆</strong>缓慢吸取 <strong>${plan.aspirateUl} µL</strong>，对光确认<strong>毛细管绝对无气泡</strong>后按序电转。`)}
          ${chk('p3_4', '<span class="np-critical">▲ CRITICAL STEP</span> 电转后立即伸至预热孔板液面下，按 <strong>Dispense 推杆</strong>轻柔打出，<strong>严禁反复吹打</strong>，轻晃十字混匀。同一样本单枪头上限 2 次。')}
          <div style="margin:6px 0 8px;">${renderTable4Html()}</div>
        </div>
        <div class="proto-section" id="sec-s4" data-exp-sec="plate">
          <div class="proto-section-head"><div style="display:flex;align-items:center;gap:8px;"><span class="proto-step-badge">阶段 4</span><strong>${state.plate.format} 孔板排布图</strong></div><span class="np-timing">${cu.totalWells} 孔 · ${cu.wellVol_uL} µL/孔</span></div>
          ${renderPlateGridHtml(false)}
        </div>
        <div class="proto-section" id="sec-s5" data-exp-sec="timeline">
          <div class="proto-section-head"><div style="display:flex;align-items:center;gap:8px;"><span class="proto-step-badge">阶段 5</span><strong>电转后护理与检测时间线</strong></div><button class="btn btn-xs no-print" id="btnAddTl">+ 添加节点</button></div>
          <div class="timeline-list">${tl.map(t => `<div class="timeline-card"><div style="display:flex;justify-content:space-between;align-items:center;"><div class="timeline-time">${esc(t.time)}</div>${t.customIdx !== undefined ? `<button class="icon-btn no-print" data-dtl="${t.customIdx}">✕</button>` : ''}</div><div style="font-size:12.5px;">${esc(t.text)}</div></div>`).join('')}</div>
        </div>
        <div class="proto-section" id="sec-extra">
          <details class="drawer print-hidden"><summary>? TROUBLESHOOTING — 官方通用异常排查 (MAN0026677)</summary><div class="drawer-body"><div class="table-wrap"><table><thead><tr><th style="width:20%;">异常现象</th><th style="width:36%;">常见原因</th><th>解决措施</th></tr></thead><tbody>${E.OFFICIAL_TROUBLESHOOTING.map(tr => `<tr><td><strong>${esc(tr.issue)}</strong></td><td>${esc(tr.cause)}</td><td>${esc(tr.action)}</td></tr>`).join('')}</tbody></table></div></div></details>
          <details class="drawer no-print"><summary>📊 实验结果回填（逐样本记录活率、KO / KI 效率）</summary><div class="drawer-body"><div class="table-wrap" style="margin-top:6px;"><table><thead><tr><th>孔位</th><th>样本</th><th>条件</th><th>电弧</th><th>24h活率(%)</th><th>KO(%)</th><th>KI(%)</th><th>备注</th></tr></thead><tbody>${plan.reactions.map(r => { const o = (state.outcomes || {})[r.rxnId] || {}; return `<tr data-oc-rxn="${r.rxnId}"><td class="num">${esc(r.wellKey)}</td><td><strong>${esc(r.label)}</strong></td><td class="muted-num">${esc(r.cellName)} · ${esc(r.buffer)} · ${esc(r.paramsText)}</td><td><select class="table-select" data-ock="arcing"><option ${o.arcing !== '有电弧' ? 'selected' : ''}>无</option><option ${o.arcing === '有电弧' ? 'selected' : ''}>有电弧</option></select></td><td><input type="number" class="table-input" style="width:56px;" data-ock="viability24h" value="${esc(o.viability24h || '')}" /></td><td><input type="number" class="table-input" style="width:56px;" data-ock="koPct" value="${esc(o.koPct || '')}" /></td><td><input type="number" class="table-input" style="width:56px;" data-ock="kiPct" value="${esc(o.kiPct || '')}" /></td><td><input class="table-input table-input-text" style="width:130px;" data-ock="note" value="${esc(o.note || '')}" placeholder="结论..." /></td></tr>`; }).join('')}</tbody></table></div></div></details>
          <details class="drawer ${exportModules.appendix ? '' : 'print-hidden'}" data-exp-sec="appendix"><summary>附录：Neon 枪头回收与复用参考</summary><div class="drawer-body" style="font-size:12.5px;"><p style="margin:6px 0;"><span class="np-critical">▲ CRITICAL</span> 原文提醒做 siRNA 或 CRISPR 时原则上建议使用全新枪头；应急复用须<strong>按靶点专头专用（不跨 sgRNA/Donor 混用）、出现电弧立即报废、严禁高压灭菌、单头上限 ≤ 10 次</strong>。</p><ol style="margin:6px 0 8px 18px;padding:0;line-height:1.7;"><li><strong>清除残留 DNA</strong>：吸取 <code>9 µL DNase I Reaction Buffer + 1 µL DNase I</code>，室温孵育 15–20 min；Stop Solution 冲洗 1 次。</li><li><strong>冲洗与消毒</strong>：ddH₂O 吸排冲洗 3 次 → 70% 乙醇吸排冲洗 3 次。</li><li><strong>彻底干燥</strong>：反复空打柱塞 10–15 次，超净台开盖风干 10 min，并<strong>静置 ≥ 12 h</strong> 使乙醇彻底挥发。</li></ol><div style="font-size:11.5px;color:var(--text-sub);">参考来源：<a href="https://wiki.phagocytes.ca/index.php/Neon%C2%AE_Transfection_System" target="_blank" rel="noopener">Heit Lab Wiki ↗</a> ｜ <a href="https://pubmed.ncbi.nlm.nih.gov/25172131/" target="_blank" rel="noopener">Brees &amp; Fransen (2014) PMID: 25172131 ↗</a></div></div></details>
        </div>
      </div>`;
    document.getElementById('btnBenchMode').onclick = () => { state.benchMode = !state.benchMode; persist(true); };
    document.getElementById('btnCopyKeyTbl').onclick = async () => { const ok = await X.copyKeySummaryTable(state, plan); showToast(ok ? '已复制关键参数表，⌘V 粘贴即可' : '复制失败'); };
    document.getElementById('btnPrintKeyTbl').onclick = () => X.printKeySummary(state, plan);
    document.getElementById('btnResetChk').onclick = () => { state.protocol.checks = {}; persist(true); showToast('已重置勾选'); };
    document.getElementById('btnOpenExpC').onclick = openExportModal;
    root.querySelectorAll('[data-timer]').forEach(btn => { const k = btn.dataset.timer; btn.onclick = e => { e.preventDefault(); e.stopPropagation(); toggleTimer(k); }; btn.ondblclick = e => { e.preventDefault(); e.stopPropagation(); clearInterval(timers[k].handle); timers[k].running = false; timers[k].remain = timers[k].total; syncTimerDom(k); showToast('倒计时已重置'); }; });
    root.querySelectorAll('[data-cid]').forEach(cb => { cb.onchange = () => { state.protocol.checks[cb.dataset.cid] = cb.checked; cb.closest('.check-item').classList.toggle('done', cb.checked); E.saveStore(store); }; });
    root.querySelectorAll('[data-oc-rxn]').forEach(tr => { const rid = tr.dataset.ocRxn; tr.querySelectorAll('[data-ock]').forEach(el => { el.oninput = el.onchange = () => { if (!state.outcomes) state.outcomes = {}; if (!state.outcomes[rid]) state.outcomes[rid] = {}; state.outcomes[rid][el.dataset.ock] = el.value; E.saveStore(store); }; }); });
    document.getElementById('btnAddTl').onclick = () => { openModal('添加时间节点', `<div class="field" style="margin-bottom:8px;"><label>时间点</label><input class="input" id="nTlT" placeholder="例如：Day 5 单克隆铺板" /></div><div class="field"><label>操作内容</label><textarea class="input" id="nTlX" rows="3"></textarea></div>`, `<button class="btn" onclick="NeonApp.closeModal()">取消</button><button class="btn btn-primary" id="btnSvTl">添加</button>`); document.getElementById('btnSvTl').onclick = () => { const time = document.getElementById('nTlT').value.trim(), text = document.getElementById('nTlX').value.trim(); if (!time || !text) return showToast('请填写完整'); state.protocol.customTimeline.push({ time, text }); closeModal(); persist(true); }; };
    root.querySelectorAll('[data-dtl]').forEach(b => { b.onclick = () => { state.protocol.customTimeline.splice(Number(b.dataset.dtl), 1); persist(true); }; });
  }
// ==================== 全局试剂库 / 细胞库 / 项目 / 库存 / 备份 / 反馈 / 更新日志 / 导出 / 初始化 ====================
  function openReagentModal(tab = 'sgrnas') { reagentTab = tab; renderReagentModal(); }
  function renderReagentModal(focusLast = false) {
    const showInv = !!state.config.trackInventory;
    const tabs = [{ id: 'sgrnas', label: 'sgRNA 库' }, { id: 'donors', label: 'Donor 库' }, { id: 'cas9', label: 'Cas9 库' }];
    if (showInv) tabs.push({ id: 'history', label: '消耗记录' });
    if (reagentTab === 'history' && !showInv) reagentTab = 'sgrnas';

    let bodyHtml = '';
    if (reagentTab === 'sgrnas') {
      const cs = showInv ? 8 : 7;
      bodyHtml = `<div class="table-wrap" style="margin-bottom:10px;"><table>
        <thead><tr><th>名称</th><th>100µM加水(µL)</th><th>自定义溶法(无酶水)</th><th>选用母液</th><th>目标位点</th>${showInv ? '<th>余量(µL)</th>' : ''}<th>序列/引物</th><th>删</th></tr></thead>
        <tbody>${store.reagents.sgrnas.map((g, i) => {
          const altC = g.altTarget_uM || 44, altV = E.calcReconstituteVol(g.volFor100uM, altC), ek = `sg_${g.id}`, isE = expandedLibRows.has(ek), hasS = !!(g.seq || g.primerF || g.primerR || g.ampliconBp);
          return `<tr>
            <td><input class="table-input table-input-text" style="width:100px;" data-lib="sgrnas" data-i="${i}" data-k="name" value="${esc(g.name)}" /></td>
            <td><input type="number" step="0.1" class="table-input" style="width:56px;" data-lib="sgrnas" data-i="${i}" data-k="volFor100uM" value="${g.volFor100uM}" /></td>
            <td style="white-space:nowrap;"><input type="number" class="table-input" style="width:48px;" data-lib="sgrnas" data-i="${i}" data-k="altTarget_uM" value="${altC}" /> µM → <strong>${altV} µL</strong></td>
            <td><select class="table-select" data-lib="sgrnas" data-i="${i}" data-k="useStockMode"><option value="100" ${g.useStockMode !== 'alt' ? 'selected' : ''}>100 µM</option><option value="alt" ${g.useStockMode === 'alt' ? 'selected' : ''}>${altC} µM</option></select></td>
            <td><input class="table-input table-input-text" style="width:105px;" data-lib="sgrnas" data-i="${i}" data-k="targetGene" value="${esc(g.targetGene || '')}" placeholder="选填" /></td>
            ${showInv ? `<td><input type="number" step="0.1" class="table-input" style="width:56px;" data-lib="sgrnas" data-i="${i}" data-k="remainingUl" value="${g.remainingUl ?? ''}" /></td>` : ''}
            <td><button class="btn btn-xs ${hasS ? 'btn-secondary' : 'btn-ghost'}" data-exprow="${ek}">${isE ? '▾ 收起' : (hasS ? '▸ 已填' : '▸ 序列/引物')}</button></td>
            <td>${store.reagents.sgrnas.length > 1 ? `<button class="row-del-btn" data-ldel="sgrnas" data-i="${i}">×</button>` : ''}</td>
          </tr>${isE ? `<tr class="sub-row"><td colspan="${cs}"><div style="display:grid;grid-template-columns:1.5fr 1.3fr 1.3fr 0.7fr;gap:10px;">
            <div class="field"><label>sgRNA 序列 5'→3'</label><input class="input" data-lib="sgrnas" data-i="${i}" data-k="seq" value="${esc(g.seq || '')}" /></div>
            <div class="field"><label>鉴定引物 F</label><input class="input" data-lib="sgrnas" data-i="${i}" data-k="primerF" value="${esc(g.primerF || '')}" /></div>
            <div class="field"><label>鉴定引物 R</label><input class="input" data-lib="sgrnas" data-i="${i}" data-k="primerR" value="${esc(g.primerR || '')}" /></div>
            <div class="field"><label>产物大小 (bp)</label><input type="number" class="input" data-lib="sgrnas" data-i="${i}" data-k="ampliconBp" value="${esc(g.ampliconBp || '')}" /></div>
          </div></td></tr>` : ''}`;
        }).join('')}</tbody>
      </table></div><button class="btn btn-secondary btn-sm" id="btnLibAdd">+ 新增 sgRNA</button>`;
    } else if (reagentTab === 'donors') {
      const cs = showInv ? 9 : 8;
      bodyHtml = `<div class="table-wrap" style="margin-bottom:10px;"><table>
        <thead><tr><th>名称</th><th>类型</th><th>100µM / 干粉ng</th><th>溶法(无菌无酶水)</th><th>选用 / 用量</th><th>目标位点</th>${showInv ? '<th>余量(µL)</th>' : ''}<th>序列</th><th>删</th></tr></thead>
        <tbody>${store.reagents.donors.map((d, i) => {
          const isDs = d.type === 'dsDNA', altC = d.altTarget_uM || 72, altV = !isDs ? E.calcReconstituteVol(d.volFor100uM, altC) : E.calcDsReconstituteVol(d.dsTotalNg, d.stockNgUl);
          const ek = `dn_${d.id}`, isE = expandedLibRows.has(ek);
          return `<tr>
            <td><input class="table-input table-input-text" style="width:98px;" data-lib="donors" data-i="${i}" data-k="name" value="${esc(d.name)}" /></td>
            <td><select class="table-select" data-lib="donors" data-i="${i}" data-k="type"><option value="ssODN" ${!isDs ? 'selected' : ''}>ssODN</option><option value="dsDNA" ${isDs ? 'selected' : ''}>dsDNA</option></select></td>
            <td>${!isDs ? `<input type="number" step="0.1" class="table-input" style="width:54px;" data-lib="donors" data-i="${i}" data-k="volFor100uM" value="${d.volFor100uM}" /> µL` : `<input type="number" step="50" class="table-input" style="width:62px;" data-lib="donors" data-i="${i}" data-k="dsTotalNg" value="${d.dsTotalNg || 1000}" /> ng`}</td>
            <td style="white-space:nowrap;">${!isDs ? `<input type="number" class="table-input" style="width:46px;" data-lib="donors" data-i="${i}" data-k="altTarget_uM" value="${altC}" /> µM → <strong>${altV} µL</strong>` : `<input type="number" step="50" class="table-input" style="width:60px;" data-lib="donors" data-i="${i}" data-k="stockNgUl" value="${d.stockNgUl || 1000}" /> ng/µL → <strong>${altV} µL</strong>`}</td>
            <td>${!isDs ? `<select class="table-select" data-lib="donors" data-i="${i}" data-k="useStockMode"><option value="100" ${d.useStockMode !== 'alt' ? 'selected' : ''}>100 µM</option><option value="alt" ${d.useStockMode === 'alt' ? 'selected' : ''}>${altC} µM</option></select>` : `<input type="number" step="50" class="table-input" style="width:58px;" data-lib="donors" data-i="${i}" data-k="dsTargetNg10" value="${d.dsTargetNg10 || 500}" /> ng/管`}</td>
            <td><input class="table-input table-input-text" style="width:96px;" data-lib="donors" data-i="${i}" data-k="targetGene" value="${esc(d.targetGene || '')}" placeholder="选填" /></td>
            ${showInv ? `<td><input type="number" step="0.1" class="table-input" style="width:54px;" data-lib="donors" data-i="${i}" data-k="remainingUl" value="${d.remainingUl ?? ''}" /></td>` : ''}
            <td><button class="btn btn-xs ${d.seq ? 'btn-secondary' : 'btn-ghost'}" data-exprow="${ek}">${isE ? '▾ 收起' : (d.seq ? '▸ 已填' : '▸ 序列')}</button></td>
            <td>${store.reagents.donors.length > 1 ? `<button class="row-del-btn" data-ldel="donors" data-i="${i}">×</button>` : ''}</td>
          </tr>${isE ? `<tr class="sub-row"><td colspan="${cs}"><div class="field"><label>Donor 序列 (5'→3')</label><input class="input" data-lib="donors" data-i="${i}" data-k="seq" value="${esc(d.seq || '')}" /></div></td></tr>` : ''}`;
        }).join('')}</tbody>
      </table></div><button class="btn btn-secondary btn-sm" id="btnLibAdd">+ 新增 Donor</button>`;
    } else if (reagentTab === 'cas9') {
      bodyHtml = `<div class="table-wrap" style="margin-bottom:10px;"><table>
        <thead><tr><th>名称</th><th>公司</th><th>货号</th><th>浓度 (mg/mL)</th><th>换算 µM</th><th>甘油 (%)</th>${showInv ? '<th>余量 (µL)</th>' : ''}<th>删</th></tr></thead>
        <tbody>${store.reagents.cas9.map((c, i) => `<tr>
          <td><input class="table-input table-input-text" style="width:96px;" data-lib="cas9" data-i="${i}" data-k="name" value="${esc(c.name)}" /></td>
          <td><input class="table-input table-input-text" style="width:90px;" data-lib="cas9" data-i="${i}" data-k="company" value="${esc(c.company || '')}" /></td>
          <td><input class="table-input table-input-text" style="width:100px;" data-lib="cas9" data-i="${i}" data-k="catalogNo" value="${esc(c.catalogNo || '')}" /></td>
          <td><input type="number" step="0.1" class="table-input" style="width:62px;" data-lib="cas9" data-i="${i}" data-k="concMgMl" value="${c.concMgMl}" /></td>
          <td class="num">${E.round(E.cas9MgToUm(c.concMgMl, c.mwKda), 1)} µM</td>
          <td><input type="number" class="table-input" style="width:52px;" data-lib="cas9" data-i="${i}" data-k="glycerolPct" value="${c.glycerolPct}" /></td>
          ${showInv ? `<td><input type="number" step="0.1" class="table-input" style="width:56px;" data-lib="cas9" data-i="${i}" data-k="remainingUl" value="${c.remainingUl ?? ''}" /></td>` : ''}
          <td>${store.reagents.cas9.length > 1 ? `<button class="row-del-btn" data-ldel="cas9" data-i="${i}">×</button>` : ''}</td>
        </tr>`).join('')}</tbody>
      </table></div><button class="btn btn-secondary btn-sm" id="btnLibAdd">+ 新增 Cas9</button>`;
    } else {
      const h = state.usageHistory || [];
      bodyHtml = h.length ? `<div class="table-wrap"><table><thead><tr><th>时间</th><th>项目</th><th>扣减明细</th></tr></thead><tbody>${h.map(x => `<tr><td>${esc(x.time)}</td><td>${esc(x.project)}</td><td>${esc(x.summary)}</td></tr>`).join('')}</tbody></table></div>` : `<p style="color:var(--text-sub);">暂无扣减记录。</p>`;
    }

    openModal('全局试剂库', `<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px;"><div class="tab-pills">${tabs.map(t => `<button class="tab-pill ${reagentTab === t.id ? 'active' : ''}" data-lt="${t.id}">${t.label}</button>`).join('')}</div><label style="font-size:12px;font-weight:600;color:var(--text-sub);display:inline-flex;align-items:center;gap:5px;cursor:pointer;"><input type="checkbox" id="chkTrackInv" ${showInv ? 'checked' : ''} /> 启用可选库存余量记录</label></div>${bodyHtml}`, `<button class="btn btn-primary" onclick="NeonApp.closeModal()">完成</button>`);
    const b = document.getElementById('modalBody');
    document.getElementById('chkTrackInv').onchange = e => { state.config.trackInventory = e.target.checked; persist(true); renderReagentModal(); };
    b.querySelectorAll('[data-lt]').forEach(x => { x.onclick = () => { reagentTab = x.dataset.lt; renderReagentModal(); }; });
    b.querySelectorAll('[data-exprow]').forEach(x => { x.onclick = () => { const k = x.dataset.exprow; if (expandedLibRows.has(k)) expandedLibRows.delete(k); else expandedLibRows.add(k); renderReagentModal(); }; });
    b.querySelectorAll('[data-lib]').forEach(el => { el.onchange = () => { pushUndo(); const it = store.reagents[el.dataset.lib][Number(el.dataset.i)], k = el.dataset.k; it[k] = el.type === 'number' ? (el.value === '' ? '' : Number(el.value)) : el.value; persist(true); if (['type', 'concMgMl', 'volFor100uM', 'altTarget_uM', 'useStockMode', 'dsTotalNg', 'stockNgUl'].includes(k)) renderReagentModal(); }; });
    b.querySelectorAll('[data-ldel]').forEach(x => { x.onclick = () => { pushUndo(); store.reagents[x.dataset.ldel].splice(Number(x.dataset.i), 1); repairReferences(); persist(true); renderReagentModal(); }; });
    const ab = document.getElementById('btnLibAdd');
    if (ab) ab.onclick = () => {
      pushUndo();
      if (reagentTab === 'sgrnas') store.reagents.sgrnas.push({ id: E.uid('sg'), name: `sgRNA-${store.reagents.sgrnas.length + 1}`, volFor100uM: 7.5, altTarget_uM: 44, useStockMode: '100', remainingUl: '', targetGene: '', seq: '', primerF: '', primerR: '', ampliconBp: '' });
      else if (reagentTab === 'donors') store.reagents.donors.push({ id: E.uid('dn'), name: `Donor-${store.reagents.donors.length + 1}`, type: 'ssODN', volFor100uM: 9.0, altTarget_uM: 72, useStockMode: '100', dsTotalNg: 1000, stockNgUl: 1000, dsTargetNg10: 500, remainingUl: '', targetGene: '', seq: '' });
      else if (reagentTab === 'cas9') store.reagents.cas9.push({ id: E.uid('cas9'), name: `Cas9-${store.reagents.cas9.length + 1}`, company: '', catalogNo: '', concMgMl: 10, mwKda: 161.3, glycerolPct: 50, remainingUl: '' });
      persist(true); renderReagentModal(true);
    };
    if (focusLast) { b.scrollTop = b.scrollHeight; const inp = b.querySelectorAll('input[data-k="name"]'); if (inp.length) { inp[inp.length - 1].focus(); inp[inp.length - 1].select(); } }
  }

  function openCellModal(autoAdd = false) {
    if (autoAdd) { pushUndo(); store.cells.push({ id: E.uid('cell'), name: '新细胞系', cellsPer10uL: 20, voltage: 1400, width: 20, pulses: 2, presetCode: 'Custom', initConcM: 1.0, source: '用户自定义', note: '' }); persist(true); }
    openModal(`全局细胞系参数库（${store.cells.length} 种）`, `
      <div class="table-wrap" style="margin-bottom:10px;"><table>
        <thead><tr><th>细胞系</th><th>电压(V)</th><th>脉宽(ms)</th><th>脉冲</th><th>细胞/10µL(×10⁴)</th><th>程序 / 来源</th><th>删</th></tr></thead>
        <tbody>${store.cells.map((c, i) => `<tr>
          <td><input class="table-input table-input-text" style="width:136px;" data-ci="${i}" data-k="name" value="${esc(c.name)}" /></td>
          <td><input type="number" class="table-input" style="width:64px;" data-ci="${i}" data-k="voltage" value="${c.voltage}" /></td>
          <td><input type="number" class="table-input" style="width:50px;" data-ci="${i}" data-k="width" value="${c.width}" /></td>
          <td><input type="number" class="table-input" style="width:44px;" data-ci="${i}" data-k="pulses" value="${c.pulses}" /></td>
          <td><input type="number" class="table-input" style="width:54px;" data-ci="${i}" data-k="cellsPer10uL" value="${c.cellsPer10uL}" /></td>
          <td style="font-size:11.5px;color:var(--text-sub);"><strong>${esc(c.presetCode || '-')}</strong> · ${esc(c.source || '自定义')}${c.note ? ` · ${esc(c.note)}` : ''}</td>
          <td>${store.cells.length > 1 ? `<button class="row-del-btn" data-cdel="${i}">×</button>` : ''}</td>
        </tr>`).join('')}</tbody>
      </table></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;"><button class="btn btn-secondary btn-sm" id="btnAddCell">+ 新增自定义细胞系</button><button class="btn btn-sm" id="btnResetCells">恢复默认 24 种预设</button></div>`, `<button class="btn btn-primary" onclick="NeonApp.closeModal()">完成</button>`);
    const b = document.getElementById('modalBody');
    b.querySelectorAll('[data-ci]').forEach(el => { el.onchange = () => { pushUndo(); store.cells[Number(el.dataset.ci)][el.dataset.k] = el.type === 'number' ? Number(el.value) : el.value; persist(true); }; });
    b.querySelectorAll('[data-cdel]').forEach(x => { x.onclick = () => { pushUndo(); store.cells.splice(Number(x.dataset.cdel), 1); repairReferences(); persist(true); openCellModal(false); }; });
    document.getElementById('btnAddCell').onclick = () => openCellModal(true);
    document.getElementById('btnResetCells').onclick = () => { if (!confirm('恢复为默认 24 种预设？')) return; pushUndo(); store.cells = JSON.parse(JSON.stringify(E.OFFICIAL_CELL_PRESETS)); repairReferences(); persist(true); openCellModal(false); showToast('已恢复 24 种预设'); };
    if (autoAdd) { b.scrollTop = b.scrollHeight; const inp = b.querySelectorAll('input[data-k="name"]'); if (inp.length) { inp[inp.length - 1].focus(); inp[inp.length - 1].select(); } }
  }

  function openProjectModal() {
    openModal('多方案实验管理', `<div class="table-wrap" style="margin-bottom:10px;"><table><thead><tr><th>方案名称</th><th>样本数</th><th>操作</th></tr></thead><tbody>${store.projects.map(p => `<tr><td><strong>${esc(p.projectName)}</strong> ${p.id === state.id ? '<span class="pill pill-blue">当前</span>' : ''}</td><td class="num">${(p.samples || []).length} 组</td><td style="white-space:nowrap;">${p.id !== state.id ? `<button class="btn btn-xs btn-secondary" data-swp="${p.id}">切换</button>` : ''} ${store.projects.length > 1 ? `<button class="btn btn-xs btn-danger-ghost" data-delp="${p.id}">删</button>` : ''}</td></tr>`).join('')}</tbody></table></div><div style="display:flex;gap:8px;"><button class="btn btn-primary btn-sm" id="btnNewProj">+ 新建方案（继承细胞/试剂库）</button><button class="btn btn-secondary btn-sm" id="btnDupProj">复制当前方案另存</button></div>`, `<button class="btn" onclick="NeonApp.closeModal()">关闭</button>`);
    document.querySelectorAll('[data-swp]').forEach(b => { b.onclick = () => { store.activeProjectId = b.dataset.swp; selectedWellKey = null; closeModal(); persist(true); showToast('已切换方案'); }; });
    document.querySelectorAll('[data-delp]').forEach(b => { b.onclick = () => { if (store.projects.length <= 1 || !confirm('删除此方案？')) return; pushUndo(); store.projects = store.projects.filter(x => x.id !== b.dataset.delp); if (store.activeProjectId === b.dataset.delp) store.activeProjectId = store.projects[0].id; persist(true); openProjectModal(); }; });
    document.getElementById('btnNewProj').onclick = () => { pushUndo(); const p = E.createDefaultProject(`实验方案 ${store.projects.length + 1}`, store.cells, store.reagents); store.projects.push(p); store.activeProjectId = p.id; closeModal(); persist(true); showToast('已新建方案'); };
    document.getElementById('btnDupProj').onclick = () => { pushUndo(); const copy = E.normalizeProject(JSON.parse(JSON.stringify(state)), store.cells, store.reagents); copy.id = E.uid('proj'); copy.projectName = `${state.projectName} 副本`; store.projects.push(copy); store.activeProjectId = copy.id; closeModal(); persist(true); showToast('已另存为新方案'); };
  }

  function openDeductModal() {
    const items = plan.stockDeductions;
    openModal('确认消耗并扣减库存', `<div class="table-wrap"><table><thead><tr><th>试剂</th><th>本次消耗</th><th>当前余量</th><th>扣减后</th></tr></thead><tbody>${items.map(d => { const cur = d.remainingUl !== '' && Number.isFinite(Number(d.remainingUl)) ? Number(d.remainingUl) : null; return `<tr><td><strong>${esc(d.name)}</strong></td><td class="num">-${d.useUl} µL</td><td class="num">${cur !== null ? cur + ' µL' : '未登记'}</td><td class="highlight-val num">${cur !== null ? E.round(Math.max(0, cur - d.useUl), 2) + ' µL' : '未登记'}</td></tr>`; }).join('')}</tbody></table></div>`, `<button class="btn" onclick="NeonApp.closeModal()">取消</button><button class="btn btn-primary" id="btnOkDed">确认扣减</button>`);
    document.getElementById('btnOkDed').onclick = () => {
      pushUndo(); const logs = [];
      items.forEach(d => { const t = (store.reagents[d.category] || []).find(x => x.id === d.id); if (t && t.remainingUl !== '' && Number.isFinite(Number(t.remainingUl))) { t.remainingUl = E.round(Math.max(0, Number(t.remainingUl) - d.useUl), 2); logs.push(`${d.name} -${d.useUl}µL`); } });
      state.usageHistory.unshift({ time: new Date().toLocaleString('zh-CN'), project: state.projectName, summary: logs.join('；') || '无已登记余量' });
      closeModal(); persist(true); showToast('已完成库存扣减');
    };
  }

  function openDataModal() {
    openModal('本地数据备份与跨设备一键迁移 (.json)', `
      <div class="alert alert-ok" style="margin-bottom:12px;"><div><strong>跨设备一键迁移说明：</strong>本工具为纯单机本地缓存运行（非云端同步）。点击「导出全量数据备份」会生成包含全部 <strong>细胞库 (${store.cells.length} 种) + 试剂库 + 全部实验方案 (${store.projects.length} 套)</strong> 的 <code>.json</code> 文件；换新设备后点「一键导入还原」即可 1 秒恢复！</div></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;"><button class="btn btn-primary" id="dExpAll">导出全量数据备份 (.json)</button><button class="btn btn-secondary" id="dExpCur">仅导出当前单个方案 (.json)</button><button class="btn" id="dImp">一键导入还原 (.json)</button></div>`, `<button class="btn" onclick="NeonApp.closeModal()">关闭</button>`);
    document.getElementById('dExpAll').onclick = () => { X.downloadAllStoreJson(store); showToast('已导出全量备份 .json'); };
    document.getElementById('dExpCur').onclick = () => { X.downloadProjectJson(store, state); showToast('已导出当前方案 .json'); };
    document.getElementById('dImp').onclick = () => document.getElementById('jsonFileInput').click();
  }

  function openChangelogModal() {
    try { localStorage.setItem(SEEN_VER_KEY, APP_VERSION); } catch (e) {}
    const html = CHANGELOG.map((c, idx) => `
      <div class="metric-tile" style="margin-bottom:10px;">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">
          <div><span class="pill ${idx === 0 ? 'pill-blue' : ''}">${esc(c.ver)}</span>${idx === 0 ? ' <strong style="font-size:12px;color:var(--primary);">最新版本</strong>' : ''}</div>
          <span class="muted-num">${esc(c.date)}</span>
        </div>
        <ul style="margin:0 0 0 18px;padding:0;font-size:12.5px;line-height:1.7;">${c.items.map(it => `<li>${esc(it)}</li>`).join('')}</ul>
      </div>`).join('');
    openModal(`更新日志 · What's New (${APP_VERSION})`, html, `<button class="btn btn-primary" onclick="NeonApp.closeModal()">知道了</button>`);
  }

  function openFeedbackModal() {
    openModal('💬 意见反馈与问题提交', `
      <p style="margin-top:0;font-size:12.5px;color:var(--text-sub);">遇到计算疑问、界面小 Bug、或希望补充某细胞系参数？提交后将直接转达给作者。</p>
      <div class="form-grid" style="margin-bottom:10px;"><div class="field"><label>反馈类型</label><select id="fbType"><option>功能建议</option><option>计算 / 参数问题</option><option>界面排版优化</option><option>细胞参数补充</option><option>其他反馈</option></select></div><div class="field"><label>您的称呼或联系方式（选填）</label><input class="input" id="fbContact" placeholder="选填，方便作者回复" /></div></div>
      <div class="field"><label>详细说明（必填）</label><textarea class="input" id="fbMsg" rows="4" placeholder="请描述您遇到的问题或改进想法..."></textarea></div>`,
      `<button class="btn" onclick="NeonApp.closeModal()">取消</button><button class="btn btn-primary" id="btnSendFb">发送反馈</button>`);
    document.getElementById('btnSendFb').onclick = async () => {
      const msg = document.getElementById('fbMsg').value.trim(); if (!msg) return showToast('请先填写反馈内容');
      const btn = document.getElementById('btnSendFb'); btn.disabled = true; btn.textContent = '发送中...';
      try {
        const res = await fetch('https://api.web3forms.com/submit', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ access_key: WEB3FORMS_KEY, subject: `[Neon NxT Workbench] ${document.getElementById('fbType').value}`, from_name: document.getElementById('fbContact').value.trim() || 'Workbench User', message: `${msg}\n\n---\n类型: ${document.getElementById('fbType').value}\n联系方式: ${document.getElementById('fbContact').value.trim() || '未填'}\n版本: ${APP_VERSION} | 步骤: Step ${state.activeStep} | 方案: ${state.projectName}` }) });
        const data = await res.json();
        if (data && data.success) { closeModal(); showToast('✓ 感谢反馈！信息已发送给作者'); }
        else { btn.disabled = false; btn.textContent = '发送反馈'; showToast('发送失败，请稍后重试'); }
      } catch (err) { btn.disabled = false; btn.textContent = '发送反馈'; showToast('网络异常，请联网后再试'); }
    };
  }

  function openExportModal() {
    const mods = [['summary', '总览'], ['supplies', '进细胞间 10 秒物资速备清单'], ['tables', '表1 & 表2A/2B (极简版)'], ['protocol', '表3 细胞离心与重悬'], ['order', '表4 上样顺序表'], ['plate', `${state.plate.format} 孔板排布图`], ['timeline', '阶段 5 时间线'], ['appendix', '附录：Neon 枪头回收参考'], ['refs', '底部参考资料链接 (References)']];
    openModal('导出与打印中心（无网址黑白友好 · 每页底部页脚）', `
      <div class="metric-tile" style="margin-bottom:12px;"><div style="font-weight:700;margin-bottom:6px;">⚡ 单页关键参数汇总表</div><div style="display:flex;gap:8px;flex-wrap:wrap;"><button class="btn btn-primary btn-sm" id="xKeyPdf">打印单页参数表 (PDF)</button><button class="btn btn-secondary btn-sm" id="xKeyCopy">📋 复制表格 (Excel/飞书/Notion)</button><button class="btn btn-sm" id="xKeyCsv">下载参数表 (.csv)</button></div></div>
      <div style="margin-bottom:12px;"><div style="font-weight:700;margin-bottom:6px;">完整 Protocol 导出模块（默认打印物资清单，不打印附录与 References）：</div><div class="form-grid" style="grid-template-columns:1fr 1fr;">${mods.map(([k, l]) => `<label style="display:flex;align-items:center;gap:6px;font-size:12.5px;cursor:pointer;"><input type="checkbox" data-em="${k}" ${exportModules[k] ? 'checked' : ''} /> ${l}</label>`).join('')}</div></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;"><button class="btn btn-primary" id="xFullPdf">打印完整 Protocol (黑白友好 A4)</button><button class="btn btn-secondary" id="xMd">Markdown (.md)</button><button class="btn btn-secondary" id="xPng">孔板图 (.png)</button><button class="btn btn-secondary" id="xSvg">孔板图 (.svg)</button><button class="btn btn-secondary" id="xCsv">完整表格 (.csv)</button><button class="btn" id="xJson">全量备份 (.json)</button></div>`, `<button class="btn" onclick="NeonApp.closeModal()">关闭</button>`);
    document.querySelectorAll('[data-em]').forEach(c => { c.onchange = () => { exportModules[c.dataset.em] = c.checked; }; });
    document.getElementById('xKeyPdf').onclick = () => { closeModal(); X.printKeySummary(state, plan); };
    document.getElementById('xKeyCopy').onclick = async () => { const ok = await X.copyKeySummaryTable(state, plan); showToast(ok ? '已复制关键参数表，⌘V 粘贴即可' : '复制失败'); };
    document.getElementById('xKeyCsv').onclick = () => { X.downloadKeySummaryCsv(state, plan); showToast('已导出关键参数 CSV'); };
    document.getElementById('xFullPdf').onclick = () => {
      closeModal(); const prev = state.activeStep; state.activeStep = 4; renderAll();
      const refsEl = document.getElementById('footerRefs'), supEl = document.getElementById('suppliesDrawer'), supWasOpen = supEl ? supEl.open : false;
      if (refsEl) refsEl.classList.toggle('no-print', !exportModules.refs);
      if (supEl) { supEl.classList.toggle('no-print', !exportModules.supplies); if (exportModules.supplies) supEl.open = true; }
      document.querySelectorAll('[data-exp-sec]').forEach(s => { const k = s.dataset.expSec; if (k === 'supplies') return; const hide = !exportModules[k]; s.classList.toggle('no-print', hide); if (k === 'appendix') { s.classList.toggle('print-hidden', hide); if (!hide) s.open = true; } });
      setTimeout(() => { window.print(); if (refsEl) refsEl.classList.add('no-print'); if (supEl) { supEl.classList.remove('no-print'); supEl.open = supWasOpen; } document.querySelectorAll('[data-exp-sec]').forEach(s => { s.classList.remove('no-print'); if (s.dataset.expSec === 'appendix') s.classList.toggle('print-hidden', !exportModules.appendix); }); if (prev !== 4) { state.activeStep = prev; renderAll(); } }, 150);
    };
    document.getElementById('xMd').onclick = () => { X.downloadMarkdown(store, state, plan, exportModules, buildTimelineItems()); showToast('已导出 Markdown'); };
    document.getElementById('xPng').onclick = () => X.downloadPlatePng(state, plan, () => showToast('已导出 2× 高清孔板 PNG'));
    document.getElementById('xSvg').onclick = () => { X.downloadPlateSvg(state, plan); showToast('已导出矢量孔板 SVG'); };
    document.getElementById('xCsv').onclick = () => { X.downloadFullCsv(state, plan); showToast('已导出完整 CSV'); };
    document.getElementById('xJson').onclick = () => { X.downloadAllStoreJson(store); showToast('已导出全量 .json 备份'); };
  }

  function openModal(title, bodyHtml, footerHtml = '') {
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('modalBody').innerHTML = bodyHtml;
    document.getElementById('modalFooter').innerHTML = footerHtml;
    document.getElementById('modalDialog').onkeydown = e => {
      if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox') {
        e.preventDefault(); e.target.dispatchEvent(new Event('change', { bubbles: true }));
        const primaryBtn = document.querySelector('#modalFooter .btn-primary'); if (primaryBtn) primaryBtn.click();
      } else if (e.key === 'Escape') { closeModal(); }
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
    document.getElementById('btnResetDemo').onclick = () => {
      if (!confirm('将当前方案恢复为默认 THP-1 单样本示例？（全局细胞库和试剂库不会清空）')) return;
      pushUndo(); const fresh = E.createDefaultProject(state.projectName, store.cells, store.reagents); fresh.id = state.id;
      const idx = store.projects.findIndex(p => p.id === state.id); if (idx >= 0) store.projects[idx] = fresh;
      state = fresh; selectedWellKey = null; persist(true); showToast('已恢复默认示例', true);
    };
    document.getElementById('jsonFileInput').onchange = e => {
      const file = e.target.files[0]; if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const imp = JSON.parse(reader.result); pushUndo();
          if (imp && Array.isArray(imp.projects)) {
            const cells = (imp.cells && imp.cells.length) ? imp.cells : store.cells;
            const reagents = imp.reagents ? E.normalizeReagents(imp.reagents) : store.reagents;
            store = { version: 37, theme: imp.theme || store.theme, activeProjectId: imp.activeProjectId, cells, reagents, projects: imp.projects.map(p => E.normalizeProject(p, cells, reagents)) };
          } else if (imp && imp.singleProject && imp.project) {
            if (imp.cells && imp.cells.length) store.cells = imp.cells;
            if (imp.reagents) store.reagents = E.normalizeReagents(imp.reagents);
            const p = E.normalizeProject(imp.project, store.cells, store.reagents); p.id = E.uid('proj'); store.projects.push(p); store.activeProjectId = p.id;
          } else {
            const p = E.normalizeProject(imp, store.cells, store.reagents); p.id = E.uid('proj'); store.projects.push(p); store.activeProjectId = p.id;
          }
          closeModal(); persist(true); showToast('已一键还原 .json 存档！');
        } catch (err) { showToast('JSON 文件格式无效'); }
        e.target.value = '';
      };
      reader.readAsText(file);
    };
    renderAll();
    // 仅在首次打开当前新版本时自动弹出一次更新日志
    try { if (localStorage.getItem(SEEN_VER_KEY) !== APP_VERSION) setTimeout(openChangelogModal, 250); } catch (e) {}
  }

  global.NeonApp = { closeModal, goStep };
  document.addEventListener('DOMContentLoaded', init);
})(window);
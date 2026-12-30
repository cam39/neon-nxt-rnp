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
  const APP_VERSION = 'v4.4';
  const SEEN_VER_KEY = 'neon_nxt_seen_ver';
  const COL_WIDTHS_KEY = 'neon_nxt_col_widths_v4';

  const CHANGELOG = [
    {
      ver: 'v4.4', date: '2026-12-30',
      items: [
        '存储架构升级（localStorage + IndexedDB 混合存储）：ICE 4-Tab 详情图谱数据自动转存至 IndexedDB（无 5 MB 上限），彻底解决多项目存档溢出问题，旧版数据启动时自动无感迁移',
        '「数据导入与本地备份」新增本地混合存储占用可视化条与「清理当前方案 ICE 图谱」按钮，随时按方案释放空间',
        '「导出 / 打印中心」升级：支持在 Chrome / Edge 中选择并记住本地归档文件夹（所有导出文件直接写入该目录），新增「导出 ICE 交互报告 (.html)」、「一键导出整套实验归档 (.zip)」以及「JSON 含已存档 ICE 详情」开关',
        'PCR 测序验证引物清单自动同步至完整配方 CSV 与 Markdown 导出文件',
        '修复 ICE 详情弹窗 KPI 卡片标签与数值横向挤压问题，并为 Donor Alignment 新增打印友好的居中对齐窗口'
      ]
    },
    {
      ver: 'v4.3', date: '2026-12-30',
      items: [
        '新增 EditCo ICE 完整结果包（ICE_Results_*.zip）本地导入与永久存档：在步骤 5 一键导入官方 Download Analysis Data 压缩包，自动回填汇总指标并按样本完整存档（支持本地 JSON 备份，不受官网 6 个月过期限制）',
        '1:1 复刻并增强 EditCo View Details 四标签详情弹窗：支持 Contributions（野生型 + / HDR 高亮与剪切位点虚线）、Donor Alignment（全长交互迷你地图拖动导航）、Indel Distribution（Indel 分布柱图 + Discordance 失配度双图，含对齐/推断窗口与剪切线）及 Traces（编辑/对照双峰图比对与 Guide/PAM 标注），顶部支持下拉与 Prev/Next 快速切样本',
        '新增离线交互式 HTML 报告导出（.html）：单文件零依赖可直接双击打开或发送分享，内置顶部目录与点击锚点直达各样本详情、Okabe-Ito 汇总柱状图、每样本四标签交互视图，并支持一键「展开全部视图」与浏览器打印/另存为完整 PDF'
      ]
    },
    {
      ver: 'v4.2', date: '2026-12-30',
      items: [
        '新增「5. 结果与分析」工作流：支持批量拖入 Sanger .ab1 峰图、自动按扩增段分组与按序匹配样本、WT/编辑峰图比对及一键导出 EditCo ICE 批量配置 ZIP（含自动裁切 Donor 5\'/3\' 非同源端）',
        '共享试剂库（sgRNA）新增「扩增段（如 A/B）」、「F引物名」与「R引物名」，同扩增段自动联动同步引物信息；步骤 4 操作单新增「PCR 测序验证引物清单」，步骤 5 引物提示条、跨段提醒及「送测管号助手」全局同步',
        '优化 ICE / TIDE 粘贴回填与汇总展示：切换扩增段自动清空粘贴框、仅向已勾选样本回填防误写、新增跨段合并汇总表与自定义显示列，并与步骤 4 实验结果回填表双向同步',
        '编辑效率柱状图升级为 Okabe-Ito 色盲友好三色方案（Indel 深蓝 / KO-Score 琥珀橙 / KI 蓝绿），亮暗主题下均清晰区分'
      ]
    },
    {
      ver: 'v4.1', date: '2026-12-21',
      items: [
        '表 2B 新增「合并同 RNP+Donor Mix (≥2管)」勾选开关（默认开启，可随时切回逐管加样）：自动区分整管同配方「原管加 Donor」与多分支「RNP+Donor 预混」，并明确标注务必在 RNP 孵育 10–20 min 后再加 Donor',
        '全链路实时联动：开启合并后自动向上补足 RNP、表 2A Cas9 总 Mix 与表 1 sgRNA/Donor 总耗量，试剂库余量校验与扣减、耗材 EP 管数（自动计入预混管）、界面 4 操作清单及 CSV / Markdown 导出同步更新'
      ]
    },
    {
      ver: 'v4.0', date: '2026-12-20',
      items: [
        '全面适配 Apple Liquid Glass（液态玻璃）美学与移动端触感反馈（Haptics），覆盖导航栏、孔板浮层、弹窗、悬浮目录与实验台交互',
        '界面 3 孔板交互升级：桌面端悬停放大并支持直接拖拽跨板互换，手机端微长按浮起拖拽互换；修复「－ 删板」无反应 Bug',
        '共享试剂库全面升级为宽屏 Excel 网格表（手机端冻结首列）：直展 5\'→3\' 序列、合成长度 (nt/bp) 与测序引物；智能余量校验仅勾选时展示，自动联动本次消耗与预计余量并支持一键填入初始体积或手动强制校准',
        '支持全局展示单位切换（Cas9: mg/mL ↔ µM；sgRNA/ssODN: µM ↔ ng/µL，sgRNA 默认 100 nt 可调，ssODN 按序列精确算分子量），试剂库与表 1 同步联动、底层计算比例不变',
        '实验方案管理弹窗新增搜索与操作人/日期列；界面 4 修正 MAN0026677 ClipTip™ 枪头四步操作并补充官方附注、完整 Heit Lab Wiki 回收附录及优化结果回填（含孔位、电转状态与导出联动）；意见反馈支持纯内存草稿保护'
      ]
    },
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
  if (!store.unitPrefs) store.unitPrefs = { cas9: 'mg', oligo: 'uM' };
  let state = E.getActiveProject(store);
  let plan = null;
  let undoStack = [];
  let redoStack = [];
  let selectedWellKey = null;
  let dragWellKey = null;
  let dragRxnId = null;
  let reagentTab = 'sgrnas';
  let showUnusedReagents = false;
  let smpSearchTerm = '';
  let libSearchTerm = '';
  let cellSearchTerm = '';
  let projSearchTerm = '';
  let feedbackDraft = null;
  let activeModalKind = '';
  let genCalc = { concM: 1.0, targetWan: 20, totalVolUl: 1000 };
  const expandedLibRows = new Set();
  let exportModules = {
    summary: true, supplies: true, tables: true, protocol: true,
    order: true, plate: true, timeline: true, appendix: false, refs: false,
    includeIceDetails: true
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

  function snapshotStore() { return JSON.stringify({ activeProjectId: store.activeProjectId, operatorName: store.operatorName || '', unitPrefs: store.unitPrefs, cells: store.cells, reagents: store.reagents, projects: store.projects }); }
  function restoreSnapshot(raw) {
    const snap = JSON.parse(raw);
    store.activeProjectId = snap.activeProjectId; store.operatorName = snap.operatorName || '';
    if (snap.unitPrefs) store.unitPrefs = snap.unitPrefs;
    store.cells = snap.cells; store.reagents = snap.reagents; store.projects = snap.projects;
    state = E.getActiveProject(store); E.saveStore(store); updateHistoryBtns(); renderAll();
  }
  function renderUnitSegHtml(kind, label = '') {
    const up = store.unitPrefs || { cas9: 'mg', oligo: 'uM' };
    if (kind === 'cas9') return `<span class="unit-seg" data-useg="cas9">${label ? `<span class="unit-seg-label">${label}</span>` : ''}<button type="button" class="${up.cas9 !== 'uM' ? 'active' : ''}" data-uval="mg">mg/mL</button><button type="button" class="${up.cas9 === 'uM' ? 'active' : ''}" data-uval="uM">µM</button></span>`;
    return `<span class="unit-seg" data-useg="oligo">${label ? `<span class="unit-seg-label">${label}</span>` : ''}<button type="button" class="${up.oligo !== 'ng' ? 'active' : ''}" data-uval="uM">µM</button><button type="button" class="${up.oligo === 'ng' ? 'active' : ''}" data-uval="ng">ng/µL</button></span>`;
  }
  function fmtSgConcTag(g, um) {
    if ((store.unitPrefs?.oligo || 'uM') !== 'ng') return `${um} µM`;
    const ng = E.oligoUmToNgUl(um, E.calcSgRnaMwKda(g.synthLen || 100));
    return `≈${ng} ng/µL (${um}µM)`;
  }
  function fmtDnConcTag(d, um) {
    if ((store.unitPrefs?.oligo || 'uM') !== 'ng') return `${um} µM`;
    const mw = E.calcSsDnaMwKda(d.seq, d.seqLen);
    if (!mw) return `${um} µM (填序列算ng/µL)`;
    return `${E.oligoUmToNgUl(um, mw)} ng/µL (${um}µM)`;
  }
  function loadColWidths() { try { return JSON.parse(localStorage.getItem(COL_WIDTHS_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function saveColWidths(map) { try { localStorage.setItem(COL_WIDTHS_KEY, JSON.stringify(map)); } catch (e) {} }
  function initExcelColResize(tableEl, tableKey) {
    if (!tableEl || (window.matchMedia && window.matchMedia('(max-width: 640px), (hover: none)').matches)) return;
    const ths = Array.from(tableEl.querySelectorAll('thead th')); if (!ths.length) return;
    const storageKey = `${tableKey}_${ths.length}`;
    ths.forEach(th => { th.dataset.defW = th.style.width || ''; th.dataset.defMinW = th.style.minWidth || ''; });
    const saved = loadColWidths()[storageKey];
    if (Array.isArray(saved) && saved.length === ths.length) {
      tableEl.style.tableLayout = 'fixed';
      ths.forEach((th, idx) => { const w = Math.max(32, Number(saved[idx]) || 80); th.style.width = `${w}px`; th.style.minWidth = `${Math.min(w, 44)}px`; });
    }
    ths.forEach((th, idx) => {
      if (idx === ths.length - 1 && !th.textContent.trim()) return;
      const rz = document.createElement('span');
      rz.className = 'col-resizer'; rz.title = '拖拽调整列宽，双击恢复默认';
      rz.onclick = e => e.stopPropagation();
      rz.ondblclick = e => {
        e.stopPropagation();
        const all = loadColWidths(); delete all[storageKey]; saveColWidths(all);
        tableEl.style.tableLayout = '';
        ths.forEach(t => { t.style.width = t.dataset.defW || ''; t.style.minWidth = t.dataset.defMinW || ''; });
        showToast('已恢复默认列宽');
      };
      rz.onmousedown = e => {
        e.preventDefault(); e.stopPropagation();
        if (tableEl.style.tableLayout !== 'fixed') {
          const widths = ths.map(t => Math.max(32, Math.round(t.getBoundingClientRect().width)));
          tableEl.style.tableLayout = 'fixed';
          ths.forEach((t, i) => { t.style.width = `${widths[i]}px`; t.style.minWidth = `${Math.min(widths[i], 44)}px`; });
        }
        const startX = e.clientX, startW = th.getBoundingClientRect().width;
        let moved = false;
        rz.classList.add('resizing'); document.body.classList.add('col-resizing');
        const onMove = ev => { const nw = Math.max(44, Math.round(startW + (ev.clientX - startX))); th.style.width = `${nw}px`; th.style.minWidth = '44px'; moved = true; };
        const onUp = () => {
          document.removeEventListener('mousemove', onMove); document.removeEventListener('mouseup', onUp);
          rz.classList.remove('resizing'); document.body.classList.remove('col-resizing');
          if (moved) {
            tableEl._justResized = true; setTimeout(() => { tableEl._justResized = false; }, 0);
            const all = loadColWidths(); all[storageKey] = ths.map(t => Math.round(t.getBoundingClientRect().width)); saveColWidths(all);
          }
        };
        document.addEventListener('mousemove', onMove); document.addEventListener('mouseup', onUp);
      };
      th.appendChild(rz);
    });
  }
  async function copyTextToClipboard(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) {}
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }
  function extractCellText(td) {
    if (!td) return '';
    const pulse = td.querySelector('.ex-pulse');
    if (pulse) return Array.from(pulse.querySelectorAll('input')).map(i => i.value.trim()).join('/');
    const pair = td.querySelector('.ex-pair');
    if (pair) return Array.from(pair.querySelectorAll('input')).map(i => i.value.trim()).join(' / ');
    const ord = td.querySelector('.order-cell .num');
    if (ord) return ord.textContent.trim();
    const liveInputs = Array.from(td.querySelectorAll('input'));
    const liveSelects = Array.from(td.querySelectorAll('select'));
    const clone = td.cloneNode(true);
    clone.querySelectorAll('button, .col-resizer, .drag-handle').forEach(el => el.remove());
    Array.from(clone.querySelectorAll('input')).forEach((inp, idx) => {
      const live = liveInputs[idx];
      const val = live ? (live.type === 'checkbox' ? (live.checked ? '✓' : '') : live.value) : inp.value;
      inp.replaceWith(document.createTextNode(val));
    });
    Array.from(clone.querySelectorAll('select')).forEach((sel, idx) => {
      const live = liveSelects[idx];
      const txt = live && live.selectedOptions && live.selectedOptions[0] ? live.selectedOptions[0].textContent.trim() : sel.value;
      sel.replaceWith(document.createTextNode(txt));
    });
    return clone.textContent.replace(/\s+/g, ' ').trim();
  }
  async function copyTableAsTsv(tableEl, title = '表格') {
    if (!tableEl) return;
    const ths = Array.from(tableEl.querySelectorAll('thead th'));
    const keepIdx = [], headers = [];
    ths.forEach((th, idx) => {
      const clone = th.cloneNode(true);
      clone.querySelectorAll('.col-resizer, button').forEach(el => el.remove());
      const txt = clone.textContent.replace(/\s+/g, ' ').trim();
      if (!txt || txt === '操作' || txt === '核对') return;
      keepIdx.push(idx);
      headers.push(txt);
    });
    const cleanCell = s => String(s || '').replace(/\t+/g, ' ').replace(/\r?\n+/g, ' ').trim();
    const lines = [headers.map(cleanCell).join('\t')];
    Array.from(tableEl.querySelectorAll('tbody tr')).forEach(tr => {
      const tds = Array.from(tr.children);
      if (!tds.length || (tds.length === 1 && tds[0].hasAttribute('colspan'))) return;
      lines.push(keepIdx.map(i => cleanCell(extractCellText(tds[i]))).join('\t'));
    });
    const ok = await copyTextToClipboard(lines.join('\n'));
    if (ok) { haptic('success'); showToast(`已复制「${title}」，可直接粘贴到 Excel / Notion`); }
    else { haptic('warn'); showToast('复制失败，请手动选中复制'); }
  }
  function attachCaptionCopyButtons(container) {
    if (!container) return;
    container.querySelectorAll('.table-caption').forEach(cap => {
      if (cap.querySelector('.table-copy-btn')) return;
      const wrap = cap.nextElementSibling;
      const tbl = wrap && wrap.classList.contains('table-wrap') ? wrap.querySelector('table') : null;
      if (!tbl) return;
      const firstSpan = cap.querySelector(':scope > span');
      const rawTitle = (firstSpan ? firstSpan.textContent : cap.textContent).trim();
      const shortTitle = rawTitle.split('（')[0].trim() || '表格';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-xs btn-ghost no-print table-copy-btn';
      btn.title = '复制整表内容，可直接粘贴到 Excel / Notion';
      btn.textContent = '📋 复制表格';
      btn.onclick = () => copyTableAsTsv(tbl, shortTitle);
      const rightBox = Array.from(cap.children).find(el => el.tagName === 'DIV');
      if (rightBox) {
        rightBox.appendChild(btn);
      } else {
        const extraNodes = Array.from(cap.children).filter(el => el !== firstSpan);
        if (!firstSpan) {
          const sp = document.createElement('span');
          sp.textContent = rawTitle;
          cap.textContent = '';
          cap.appendChild(sp);
        }
        const box = document.createElement('div');
        box.style.cssText = 'display:inline-flex;gap:8px;align-items:center;flex-wrap:wrap;';
        extraNodes.forEach(n => box.appendChild(n));
        box.appendChild(btn);
        cap.appendChild(box);
      }
    });
  }
  let _iosHapticLabel = null;
  function haptic(kind = 'light') { try { if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return; const pats = { selection: 8, light: 12, medium: 22, success: [12, 36, 18], warn: [22, 42, 22] }; if (navigator.vibrate) { navigator.vibrate(pats[kind] || 12); return; } if (/iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) { if (!_iosHapticLabel) { const id = '__iosHapticSwitch'; const cb = document.createElement('input'); cb.type = 'checkbox'; cb.id = id; cb.setAttribute('switch', ''); cb.setAttribute('aria-hidden', 'true'); cb.tabIndex = -1; cb.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0.001;margin:0;padding:0;border:0;pointer-events:none;z-index:-1;'; _iosHapticLabel = document.createElement('label'); _iosHapticLabel.htmlFor = id; _iosHapticLabel.setAttribute('aria-hidden', 'true'); _iosHapticLabel.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0.001;overflow:hidden;pointer-events:none;z-index:-1;'; document.body.appendChild(cb); document.body.appendChild(_iosHapticLabel); } _iosHapticLabel.click(); } } catch (e) {} }
  function touchProjectMeta() { if (!state) return; state.updatedAt = new Date().toISOString().slice(0, 10); if (!state.createdAt) state.createdAt = state.updatedAt; const op = (store.operatorName || '').trim(); if (op) state.operatorName = op; }
  function pushUndo() { undoStack.push(snapshotStore()); if (undoStack.length > 30) undoStack.shift(); redoStack = []; updateHistoryBtns(); }
  function doUndo() { if (!undoStack.length) return; haptic('light'); redoStack.push(snapshotStore()); restoreSnapshot(undoStack.pop()); showToast('已撤销上一步'); }
  function doRedo() { if (!redoStack.length) return; haptic('light'); undoStack.push(snapshotStore()); restoreSnapshot(redoStack.pop()); showToast('已前进 / 重做'); }
  function updateHistoryBtns() {
    const u = document.getElementById('btnUndo'), r = document.getElementById('btnRedo');
    if (u) u.disabled = undoStack.length === 0; if (r) r.disabled = redoStack.length === 0;
  }
  function persist(rerender = true) { touchProjectMeta(); E.saveStore(store); if (rerender) renderAll(); }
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

  function updateStepperIndicator() {
    const nav = document.getElementById('stepperNav'), ind = document.getElementById('stepperIndicator');
    if (!nav || !ind) return;
    const active = nav.querySelector('.step-tab.active');
    if (!active) return;
    ind.style.width = `${active.offsetWidth}px`;
    ind.style.transform = `translateX(${active.offsetLeft}px)`;
    nav.classList.add('has-indicator');
  }
  function renderAll() {
    repairReferences(); state = E.getActiveProject(store); plan = E.computePlan(store, state);
    syncPlateAssignments(plan, false); applyTheme(); renderProjectSelect(); updateHistoryBtns();
    document.querySelectorAll('.step-tab').forEach(b => b.classList.toggle('active', Number(b.dataset.step) === state.activeStep));
    requestAnimationFrame(updateStepperIndicator);
    const ni = document.getElementById('projectNameInput'); if (ni && document.activeElement !== ni) ni.value = state.projectName;
    const oi = document.getElementById('operatorInput'); if (oi && document.activeElement !== oi) oi.value = store.operatorName || '';
    const m = plan.metrics, sumEl = document.getElementById('heroSummary');
    if (sumEl) sumEl.innerHTML = `<span class="pill pill-blue">${m.totalRxns} 管（KO ${m.koCount} / KI ${m.kiCount}）</span><span class="pill">NxT ${state.config.tipSize} µL × ${m.tipCount} 根</span><span class="pill">电转管 × ${m.tubeCount} 管（${plan.eBufferName} ${m.totalEBuffer_mL} mL）</span><span class="pill pill-purple">${esc(plan.usedBuffers.join(' + '))}</span><span class="pill">${state.plate.format} 孔板 × ${m.plateCount} 块</span>${plan.culture.additiveEnabled ? `<span class="pill pill-warn">${esc(plan.culture.additiveName)} ${plan.culture.additiveFinal_uM} µM</span>` : ''}`;
    renderWarnings();
    const root = document.getElementById('stepContent');
    if (root) {
      if (state.activeStep === 1) renderStep1(root);
      else if (state.activeStep === 2) renderStep2(root);
      else if (state.activeStep === 3) renderStep3(root);
      else if (state.activeStep === 4) renderStep4(root);
      else if (global.NeonAnalysis) global.NeonAnalysis.renderStep5(root, { store, state, plan, E, esc, haptic, pushUndo, persist, showToast, copyTableAsTsv, initExcelColResize, openModal, closeModal, openReagentModal });
    }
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
    f.innerHTML = `${state.activeStep > 1 ? '<button class="btn" id="btnPrevStep">← 上一步</button>' : '<span></span>'}${state.activeStep < 5 ? '<button class="btn btn-primary" id="btnNextStep">下一步 →</button>' : '<button class="btn btn-primary" id="btnFootExp">导出 / 打印中心</button>'}`;
    const p = document.getElementById('btnPrevStep'), n = document.getElementById('btnNextStep'), e = document.getElementById('btnFootExp');
    if (p) p.onclick = () => goStep(state.activeStep - 1); if (n) n.onclick = () => goStep(state.activeStep + 1); if (e) e.onclick = openExportModal;
  }
  function goStep(s) { haptic('selection'); state.activeStep = Math.min(5, Math.max(1, s)); persist(true); window.scrollTo({ top: 0, behavior: 'smooth' }); }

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
    return `<div style="margin-bottom:8px;display:flex;gap:6px;flex-wrap:wrap;align-items:center;"><button class="btn btn-xs" id="btnFillDownCell">↓ 第一行细胞/参数向下填充</button><button class="btn btn-xs" id="btnCopyBatchTable" title="复制整表内容，可直接粘贴到 Excel / Notion">📋 复制表格</button><button class="btn btn-xs btn-ghost" id="btnBatchColHelp">ⓘ 列说明（手机点击表头也可看）</button></div>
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
    document.getElementById('btnViewCards').onclick = () => { haptic('selection'); state.viewMode = 'cards'; persist(true); };
    document.getElementById('btnViewBatch').onclick = () => { haptic('selection'); state.viewMode = 'batch'; persist(true); };
    document.getElementById('btnOpenOptimizer').onclick = openOptimizerModal;
    document.getElementById('btnAddSample').onclick = () => { haptic('light'); pushUndo(); const b = state.samples[state.samples.length - 1] || {}, c = E.findById(store.cells, b.cellId || 'thp1'); state.samples.push(E.makeSample({ ...b, id: E.uid('smp'), label: nextCellSampleLabel(c.id, b.subline || ''), customLabel: false, replicates: 1, bufferManual: false }, c, cfg.donorFinal_uM)); persist(true); };
    const fillBtn = document.getElementById('btnFillDownCell'); if (fillBtn) fillBtn.onclick = () => { haptic('light'); pushUndo(); const f = state.samples[0]; state.samples.forEach(s => { s.cellId = f.cellId; s.cas9Id = f.cas9Id; s.voltage = f.voltage; s.width = f.width; s.pulses = f.pulses; s.cellsPer10uL = f.cellsPer10uL; }); persist(true); showToast('已向下填充细胞系与参数', true); };
    const copyBatchBtn = document.getElementById('btnCopyBatchTable'); if (copyBatchBtn) copyBatchBtn.onclick = () => copyTableAsTsv(root.querySelector('.batch-excel'), '样本与电转矩阵');
    const colHelpBtn = document.getElementById('btnBatchColHelp');
    if (colHelpBtn) colHelpBtn.onclick = () => { haptic('selection'); const items = Array.from(root.querySelectorAll('.batch-excel th[title]')).map(th => `<tr><td style="white-space:nowrap;"><strong>${esc(th.textContent.trim())}</strong></td><td>${esc(th.getAttribute('title'))}</td></tr>`).join(''); openModal('批量表格列说明速查', `<div class="table-wrap"><table><thead><tr><th>表头</th><th>完整含义</th></tr></thead><tbody>${items}</tbody></table></div>`, `<button class="btn btn-primary" onclick="NeonApp.closeModal()">知道了</button>`); };
    root.querySelectorAll('.batch-excel th[title]').forEach(th => { th.onclick = () => { if (th.closest('table')?._justResized) return; haptic('selection'); showToast(`【${th.textContent.trim()}】${th.getAttribute('title')}`); }; });
    initExcelColResize(root.querySelector('.batch-excel'), 'batch');
    root.querySelectorAll('[data-smp-id]').forEach(container => {
      const smp = state.samples.find(x => x.id === container.dataset.smpId); if (!smp) return;
      const setEditType = t => { haptic('selection'); pushUndo(); smp.editType = t; if (smp.buffer !== 'Buffer T') smp.buffer = t === 'KI' ? 'GE Buffer' : 'Buffer R'; if (t === 'KI' && (!smp.donorFinal_uM || Number(smp.donorFinal_uM) <= 0)) smp.donorFinal_uM = cfg.donorFinal_uM || 3; persist(true); };
      container.querySelectorAll('[data-et]').forEach(b => { b.onclick = () => setEditType(b.dataset.et); });
      container.querySelectorAll('[data-act]').forEach(b => { b.onclick = () => { if (b.dataset.act === 'dup') { haptic('light'); pushUndo(); state.samples.push({ ...smp, id: E.uid('smp'), label: nextCellSampleLabel(smp.cellId, smp.subline || ''), customLabel: false, bufferManual: false }); persist(true); } else if (b.dataset.act === 'del' && state.samples.length > 1) { haptic('warn'); pushUndo(); state.samples = state.samples.filter(x => x.id !== smp.id); persist(true); showToast('已删除样本', true); } }; });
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
    const rows = [], cas9Um = (store.unitPrefs?.cas9 || 'mg') === 'uM', oligoNg = (store.unitPrefs?.oligo || 'uM') === 'ng';
    let unusedCount = 0;
    store.reagents.cas9.forEach((c, i) => {
      const use = plan.cas9UseMap.get(c.id);
      if (!use) { unusedCount++; if (!interactive || !showUnusedReagents) return; }
      const umVal = E.round(E.cas9MgToUm(c.concMgMl, c.mwKda), 1);
      const concCell = cas9Um
        ? (interactive ? `<input type="number" step="0.5" class="table-input" data-t1-cas9um="${i}" value="${umVal}" /> µM` : `${umVal} µM`)
        : (interactive ? `<input type="number" step="0.1" class="table-input" data-t1="cas9" data-i="${i}" data-k="concMgMl" value="${c.concMgMl}" /> mg/mL` : `${c.concMgMl} mg/mL`);
      const altCell = cas9Um ? `≈ ${c.concMgMl} mg/mL` : `≈ ${umVal} µM`;
      rows.push(`<tr><td>${interactive ? `<input class="table-input table-input-text" style="width:136px;" data-t1="cas9" data-i="${i}" data-k="name" value="${esc(c.name)}" />` : `<strong>${esc(c.name)}</strong>`}</td><td>Cas9</td><td style="white-space:nowrap;">${concCell}</td><td class="muted-num">${altCell}</td><td><span class="pill">原液</span></td><td>${use ? `接表 2A（共 ${use} µL）` : '<span class="muted-num">未用</span>'}</td></tr>`);
    });
    store.reagents.sgrnas.forEach((g, i) => {
      const st = plan.sgStatusMap.get(g.id);
      if (!st) { unusedCount++; if (!interactive || !showUnusedReagents) return; }
      const altC = g.altTarget_uM || 44, altV = E.calcReconstituteVol(g.volFor100uM, altC), curC = E.getActiveOligoConc(g);
      const ng100 = oligoNg ? `<div class="muted-num" style="font-size:10.5px;">≈ ${E.oligoUmToNgUl(100, E.calcSgRnaMwKda(g.synthLen || 100))} ng/µL (${g.synthLen || 100}nt)</div>` : '';
      const ngAlt = oligoNg ? `<div class="muted-num" style="font-size:10.5px;">≈ ${E.oligoUmToNgUl(altC, E.calcSgRnaMwKda(g.synthLen || 100))} ng/µL</div>` : '';
      rows.push(`<tr><td>${interactive ? `<input class="table-input table-input-text" style="width:136px;" data-t1="sgrnas" data-i="${i}" data-k="name" value="${esc(g.name)}" />` : `<strong>${esc(g.name)}</strong>`}</td><td>sgRNA</td><td style="white-space:nowrap;">${interactive ? `加 <input type="number" step="0.1" class="table-input" style="width:52px;" data-t1="sgrnas" data-i="${i}" data-k="volFor100uM" value="${g.volFor100uM}" /> µL` : `加 ${g.volFor100uM} µL`}${ng100}</td><td style="white-space:nowrap;">${interactive ? `<input type="number" class="table-input" style="width:46px;" data-t1="sgrnas" data-i="${i}" data-k="altTarget_uM" value="${altC}" /> µM → <strong>${altV} µL</strong>` : `${altC} µM → <strong>${altV} µL</strong>`}${ngAlt}</td><td>${interactive ? `<select class="table-select" data-t1="sgrnas" data-i="${i}" data-k="useStockMode"><option value="100" ${g.useStockMode !== 'alt' ? 'selected' : ''}>${fmtSgConcTag(g, 100)}</option><option value="alt" ${g.useStockMode === 'alt' ? 'selected' : ''}>${fmtSgConcTag(g, altC)}</option></select>` : `<span class="pill pill-blue">${fmtSgConcTag(g, curC)}</span>`}</td><td>${st ? (st.needDilute ? `稀至 44 µM：<strong>${st.stockTakeUl}+${st.waterAddUl} µL</strong>` : '<span class="text-ok">免稀释，接表 2B</span>') : '<span class="muted-num">未用</span>'}</td></tr>`);
    });
    store.reagents.donors.forEach((d, i) => {
      const use = plan.donorStatusMap.get(d.id);
      if (!use) { unusedCount++; if (!interactive || !showUnusedReagents) return; }
      const isDs = d.type === 'dsDNA', altC = d.altTarget_uM || 72, altV = !isDs ? E.calcReconstituteVol(d.volFor100uM, altC) : E.calcDsReconstituteVol(d.dsTotalNg, d.stockNgUl), rx = plan.reactions.find(r => r.editType === 'KI' && r.donorId === d.id), curC = E.getActiveOligoConc(d);
      const dnMw = !isDs ? E.calcSsDnaMwKda(d.seq, d.seqLen) : 0;
      const ng100 = !isDs && oligoNg ? `<div class="muted-num" style="font-size:10.5px;">${dnMw ? `${E.oligoUmToNgUl(100, dnMw)} ng/µL` : '需在试剂库填序列/长度'}</div>` : '';
      const ngAlt = !isDs && oligoNg && dnMw ? `<div class="muted-num" style="font-size:10.5px;">${E.oligoUmToNgUl(altC, dnMw)} ng/µL</div>` : '';
      rows.push(`<tr><td>${interactive ? `<input class="table-input table-input-text" style="width:136px;" data-t1="donors" data-i="${i}" data-k="name" value="${esc(d.name)}" />` : `<strong>${esc(d.name)}</strong>`}</td><td>${esc(d.type)}</td><td style="white-space:nowrap;">${!isDs ? (interactive ? `加 <input type="number" step="0.1" class="table-input" style="width:52px;" data-t1="donors" data-i="${i}" data-k="volFor100uM" value="${d.volFor100uM}" /> µL` : `加 ${d.volFor100uM} µL`) + ng100 : (interactive ? `<input type="number" step="50" class="table-input" style="width:62px;" data-t1="donors" data-i="${i}" data-k="dsTotalNg" value="${d.dsTotalNg || 1000}" /> ng` : `总 ${d.dsTotalNg || 1000} ng`)}</td><td style="white-space:nowrap;">${!isDs ? (interactive ? `<input type="number" class="table-input" style="width:46px;" data-t1="donors" data-i="${i}" data-k="altTarget_uM" value="${altC}" /> µM → <strong>${altV} µL</strong>` : `${altC} µM → <strong>${altV} µL</strong>`) + ngAlt : (interactive ? `<input type="number" step="50" class="table-input" style="width:62px;" data-t1="donors" data-i="${i}" data-k="stockNgUl" value="${d.stockNgUl || 1000}" /> ng/µL → <strong>${altV} µL</strong>` : `${d.stockNgUl || 1000} ng/µL → <strong>${altV} µL</strong>`)}</td><td>${!isDs ? (interactive ? `<select class="table-select" data-t1="donors" data-i="${i}" data-k="useStockMode"><option value="100" ${d.useStockMode !== 'alt' ? 'selected' : ''}>${fmtDnConcTag(d, 100)}</option><option value="alt" ${d.useStockMode === 'alt' ? 'selected' : ''}>${fmtDnConcTag(d, altC)}</option></select>` : `<span class="pill pill-purple">${fmtDnConcTag(d, curC)}</span>`) : (interactive ? `<input type="number" step="50" class="table-input" style="width:58px;" data-t1="donors" data-i="${i}" data-k="dsTargetNg10" value="${d.dsTargetNg10 || 500}" /> ng/管` : `<span class="pill pill-purple">${d.dsTargetNg10 || 500} ng/管</span>`)}</td><td>${use ? (rx ? `接表 2B（${rx.donorVolUl} µL/管，共 ${use} µL）` : `接表 2B（共 ${use} µL）`) : '<span class="muted-num">未用</span>'}</td></tr>`);
    });
    const unusedToggle = interactive && unusedCount > 0 ? `<label class="cap-toggle" title="展开共享试剂库中当前方案未用到的试剂；删除试剂请前往右上角「试剂库」"><input type="checkbox" id="chkShowUnusedT1" ${showUnusedReagents ? 'checked' : ''} /> 显示库中未用 (${unusedCount})</label>` : '';
    return `<div class="table-caption"><span>表 1 · 干粉溶解与母液设置（均用无菌无酶水溶解/稀释）</span>${interactive ? `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">${unusedToggle}${renderUnitSegHtml('cas9', 'Cas9')}${renderUnitSegHtml('oligo', 'Oligo')}<button class="btn btn-xs btn-secondary" id="t1AddSg">+ sgRNA</button><button class="btn btn-xs btn-secondary" id="t1AddDn">+ Donor</button></div>` : ''}</div><div class="table-wrap"><table><thead><tr><th style="min-width:142px;">试剂</th><th>类型</th><th>100 µM 水 / 干粉</th><th>自定义水体积</th><th>当前母液 / 用量</th><th>下一步衔接</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
  }

  function renderBranchHtml(br, simplified) {
    const dnMeta = !simplified && br.editType === 'KI' ? ` <span class="muted-num">(${br.donorType === 'ssODN' ? br.donorFinal_uM + 'µM' : br.dsTargetNg + 'ng'})</span>` : '';
    if (br.mergeMode === 'inTube') {
      return `<div class="mix-branch-row"><span class="mix-tag mix-tag-intube">原管加 Donor</span><strong>${br.labels.map(esc).join('、')}</strong>（${br.rxnCount}管）：孵育完在 RNP 原管加 <strong class="mix-dn-val">${br.mixDonorUl} µL ${esc(br.donorName)}</strong>${dnMeta} 混匀（共 ${br.mixTotalUl} µL）→ 每管分 <strong>${br.perRxnPremixUl} µL</strong> 混合液 + ${br.cellVolUl} µL 细胞</div>`;
    }
    if (br.mergeMode === 'subMix') {
      return `<div class="mix-branch-row"><span class="mix-tag mix-tag-sub">RNP+Donor 预混</span><strong>${br.labels.map(esc).join('、')}</strong>（${br.rxnCount}管）：孵育完另取 1 管混 <strong>${br.mixRnpUl} µL RNP</strong> + <strong class="mix-dn-val">${br.mixDonorUl} µL ${esc(br.donorName)}</strong>${dnMeta}（共 ${br.mixTotalUl} µL）→ 每管分 <strong>${br.perRxnPremixUl} µL</strong> 混合液 + ${br.cellVolUl} µL 细胞</div>`;
    }
    return `<div class="mix-branch-row"><strong>${br.labels.map(esc).join('、')}</strong>：${br.rnpVolUl} µL RNP${br.editType === 'KI' ? ` + <strong class="mix-dn-val">${br.donorVolUl} µL ${esc(br.donorName)}</strong>${dnMeta}` : (br.padVolUl > 0 ? ` + ${br.padVolUl} µL 补液` : '')} + ${br.cellVolUl} µL 细胞</div>`;
  }

  function renderTable2Html(simplified = false) {
    const tube = esc(state.config.mixTubeType || '0.6 mL EP 管');
    const stepCText = plan.hasMergedRnpDonor
      ? `瞬离 3–5 s；按<strong>表 2B</strong> 将已孵育好的 RNP 与对应 Donor 预混（标「原管加 Donor」的直接加入 RNP 原管；标「RNP+Donor 预混」的另取 1 管混匀），再分装至各 ${tube}（单管组直接逐管加）。`
      : `瞬离 3–5 s 分装至 ${tube}，KI 组加对应 Donor 混匀。`;
    const wf = simplified ? '' : `<div class="workflow-box"><strong>标准两步法流程：</strong><ol><li><strong>Step A</strong>：按<strong>表 2A</strong> 按 Buffer 配好大管 36 µM Cas9 总 Mix。</li><li><strong>Step B</strong>：按<strong>表 2B</strong> 分装至各 sgRNA 管加 44 µM sgRNA，<strong>室温孵育 10–20 min</strong>（室温暂存 ≤ 1 h）。</li><li><strong>Step C</strong>：${stepCText}</li><li><strong>Step D</strong>：加表 3 细胞至 ${plan.rxnTotalUl} µL，吸 ${plan.aspirateUl} µL 在 <strong>15 min 内</strong>电完（≤ 30 min）。</li></ol></div>`;
    const t2a = simplified
      ? `<div class="table-caption">表 2A · Cas9 悬液总 Mix（36 µM，按 Buffer）</div><div class="table-wrap" style="margin-bottom:10px;"><table><thead><tr><th>Buffer</th><th>加 Cas9 原液</th><th>加 Buffer</th></tr></thead><tbody>${plan.cas9MasterMixes.map(p => `<tr><td><span class="pill ${p.buffer === 'GE Buffer' ? 'pill-purple' : 'pill-blue'}">${esc(p.buffer)}</span></td><td class="highlight-val num">${p.stockUl} µL</td><td class="highlight-val num">${p.bufUl} µL</td></tr>`).join('')}</tbody></table></div>`
      : `<div class="table-caption">表 2A · Cas9 悬液总 Mix（36 µM，按 Buffer 合并）</div><div class="table-wrap" style="margin-bottom:14px;"><table><thead><tr><th>Cas9</th><th>Buffer</th><th>涵盖 sgRNA</th><th>管数 (+余量)</th><th>加 Cas9 原液</th><th>加 Buffer</th><th>总体积</th></tr></thead><tbody>${plan.cas9MasterMixes.map(p => `<tr><td><strong>${esc(p.cas9Name)}</strong></td><td><span class="pill ${p.buffer === 'GE Buffer' ? 'pill-purple' : 'pill-blue'}">${esc(p.buffer)}</span></td><td class="ellipsis" title="${esc(p.sgListText)}">${esc(p.sgListText)}</td><td class="muted-num">${p.rxnCount} (+${E.round(p.effRxnCount - p.rxnCount, 2)})</td><td class="highlight-val num">${p.stockUl} µL</td><td class="highlight-val num">${p.bufUl} µL</td><td class="muted-num">${p.totalUl} µL</td></tr>`).join('')}</tbody></table></div>`;
    const mergeToggle = simplified ? '' : `<label class="cap-toggle" title="RNP 孵育 10–20 min 完成后，将 ≥2 管同配方 KI 组的 RNP 与 Donor 提前混匀再分装，减少小体积移液误差"><input type="checkbox" id="chkMergeRnpDonor" ${state.config.mergeRnpDonorMix !== false ? 'checked' : ''} /> 合并同 RNP+Donor Mix (≥2管)</label>`;
    const t2b = simplified
      ? `<div class="table-caption"><span>表 2B · 各 sgRNA 组装与分装加样</span>${plan.hasMergedRnpDonor ? '<span class="muted-num" style="font-weight:400;">已开启同 RNP+Donor 预混（务必在 RNP 孵育 10–20 min 后加 Donor）</span>' : ''}</div><div class="table-wrap"><table><thead><tr><th>sgRNA</th><th>Buffer</th><th>取 Cas9 悬液</th><th>加 sgRNA</th><th>孵育后分装与加样 (→${plan.rxnTotalUl} µL)</th></tr></thead><tbody>${plan.rnpMixes.map(m => `<tr><td><strong>${esc(m.sgrnaName)}</strong>${m.rnpScale !== 1 ? ` <span class="pill">${m.rnpScale}×</span>` : ''}</td><td><span class="pill ${m.buffer === 'GE Buffer' ? 'pill-purple' : 'pill-blue'}">${esc(m.buffer)}</span></td><td class="highlight-val num">${m.cas9SubMixUl} µL</td><td class="highlight-val num">${m.sgWorkMixUl} µL</td><td>${m.branches.map(br => renderBranchHtml(br, true)).join('')}</td></tr>`).join('')}</tbody></table></div>`
      : `<div class="table-caption"><span>表 2B · 各 sgRNA 组装与 Donor 分装明细</span>${mergeToggle}</div><div class="table-wrap"><table><thead><tr><th>sgRNA</th><th>Buffer</th><th>管数 (+余量)</th><th>取 Cas9 悬液</th><th>加 sgRNA</th><th>RNP / 摩尔比</th><th>孵育后分装与 Donor / 细胞加样</th></tr></thead><tbody>${plan.rnpMixes.map(m => `<tr><td><strong>${esc(m.sgrnaName)}</strong>${m.rnpScale !== 1 ? ` <span class="pill pill-warn">${m.rnpScale}×</span>` : ''}</td><td><span class="pill ${m.buffer === 'GE Buffer' ? 'pill-purple' : 'pill-blue'}">${esc(m.buffer)}</span></td><td class="muted-num">${m.rxnCount} (+${E.round(m.effRxnCount - m.rxnCount, 2)})</td><td class="highlight-val num">${m.cas9SubMixUl} µL</td><td class="highlight-val num">${m.sgWorkMixUl} µL <span class="muted-num">(${m.sgWorkConc}µM)</span></td><td class="muted-num">${m.totalRnpMixUl} µL · ${m.molarRatio}:1</td><td style="font-size:12px;">${m.branches.map(br => renderBranchHtml(br, false)).join('')}</td></tr>`).join('')}</tbody></table></div>`;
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
    const mrgChk = document.getElementById('chkMergeRnpDonor'); if (mrgChk) mrgChk.onchange = e => { haptic('selection'); pushUndo(); cfg.mergeRnpDonorMix = e.target.checked; persist(true); };
    const ded = document.getElementById('btnDeductStock'); if (ded) ded.onclick = openDeductModal;
    root.querySelectorAll('[data-useg] button').forEach(b => { b.onclick = () => { const k = b.closest('[data-useg]').dataset.useg, v = b.dataset.uval; if (store.unitPrefs[k] === v) return; haptic('selection'); store.unitPrefs[k] = v; E.saveStore(store); renderAll(); if (k === 'oligo' && v === 'ng') showToast('sgRNA 默认按 100 nt 换算（可在试剂库修改全长）；ssODN 按序列换算'); }; });
    root.querySelectorAll('[data-t1-cas9um]').forEach(el => { el.onchange = () => { pushUndo(); const c = store.reagents.cas9[Number(el.dataset.t1Cas9um)]; if (c) c.concMgMl = E.cas9UmToMg(Math.max(0.1, Number(el.value) || 62), c.mwKda); persist(true); }; });
    const unusedChk = document.getElementById('chkShowUnusedT1'); if (unusedChk) unusedChk.onchange = e => { haptic('selection'); showUnusedReagents = e.target.checked; renderStep2(root); };
    root.querySelectorAll('[data-t1]').forEach(el => { el.onchange = () => { pushUndo(); const it = store.reagents[el.dataset.t1][Number(el.dataset.i)]; if (it) it[el.dataset.k] = el.type === 'number' ? Number(el.value) : el.value; persist(true); }; });
    document.getElementById('t1AddSg').onclick = () => { haptic('light'); pushUndo(); showUnusedReagents = true; store.reagents.sgrnas.push({ id: E.uid('sg'), name: `sgRNA-${store.reagents.sgrnas.length + 1}`, volFor100uM: 7.5, altTarget_uM: 44, useStockMode: '100', synthLen: 100, remainingUl: '', targetGene: '', seq: '', ampliconTag: '', primerFName: '', primerF: '', primerRName: '', primerR: '', ampliconBp: '' }); persist(true); showToast('已新增 sgRNA（已展开未用试剂）'); };
    document.getElementById('t1AddDn').onclick = () => { haptic('light'); pushUndo(); showUnusedReagents = true; store.reagents.donors.push({ id: E.uid('dn'), name: `Donor-${store.reagents.donors.length + 1}`, type: 'ssODN', volFor100uM: 9.0, altTarget_uM: 72, useStockMode: '100', dsTotalNg: 1000, stockNgUl: 1000, dsTargetNg10: 500, seqLen: '', remainingUl: '', targetGene: '', seq: '' }); persist(true); showToast('已新增 Donor（已展开未用试剂）'); };
    root.querySelectorAll('[data-sub-conc]').forEach(el => { el.onchange = () => { if (!state.sublineConcs) state.sublineConcs = {}; state.sublineConcs[el.dataset.subConc] = Math.max(0.05, Number(el.value) || 1.0); persist(true); }; });
    root.querySelectorAll('[data-t3-plan]').forEach(el => { el.onchange = () => { const cg = plan.cellGroups.find(x => x.key === el.dataset.t3Plan); if (!cg) return; pushUndo(); const v = Math.max(1, Number(el.value) || 20); cg.sampleIds.forEach(sid => { const s = state.samples.find(x => x.id === sid); if (s) s.cellsPer10uL = v; }); persist(true); }; });
    const syncGc = () => { genCalc.concM = Number(document.getElementById('gcConc').value) || 1; genCalc.targetWan = Number(document.getElementById('gcTarget').value) || 20; genCalc.totalVolUl = Number(document.getElementById('gcVol').value) || 1000; document.getElementById('gcResult').innerHTML = renderGenCalcResultHtml(); };
    ['gcConc', 'gcTarget', 'gcVol'].forEach(id => { const el = document.getElementById(id); if (el) el.oninput = el.onchange = syncGc; });
    attachCaptionCopyButtons(root);
  }
// ==================== STEP 3 ====================
  function renderPlateHtml(interactive = true) {
    const pl = state.plate, meta = E.PLATE_FORMATS[pl.format] || E.PLATE_FORMATS[12];
    const pCount = plan.culture.plateCount || 1, { getStyle, legend } = X.getPlateColorMap(state);
    const isDrag = interactive && (pl.swapMode || 'drag') === 'drag';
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
            cells.push(`<div class="well ${cls}${sel}" ${interactive ? `${isDrag ? 'draggable="true" ' : ''}data-well="${k}"` : ''} style="background:${st.bg};border-color:${st.border};color:${st.text};" title="${esc(k + ' · ' + it.label + (it.paramsText ? ' (' + it.paramsText + ')' : '') + (interactive ? (isDrag ? ' — 拖拽互换' : ' — 单击两孔互换') + (it.type === 'reaction' ? ' / 双击编辑' : '') : ''))}"><div class="well-id">${shortK}</div><div class="well-label">${esc(it.label)}</div><div class="well-sub">${esc(sub)}</div></div>`);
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
    const pl = state.plate, cu = plan.culture, swapMode = pl.swapMode || 'drag';
    root.innerHTML = `<div class="card">
      <div class="card-header">
        <div><h2 class="card-title">培养孔板与排布</h2><div class="card-sub">${swapMode === 'drag' ? '直接拖拽孔位跨板互换（手机端微长按拖动）' : '单击任意两孔跨板互换（适合大批量样本）'}；双击样本孔编辑并全局同步；共 ${cu.totalWells} 孔 / ${cu.plateCount} 块 ${pl.format} 孔板（每孔 ${cu.wellVol_uL} µL，备液 ${cu.prepMedium_mL} mL${cu.additiveEnabled ? ` + ${cu.additiveAdd_uL} µL ${esc(cu.additiveName)}` : ''}）</div></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="btn btn-sm" id="btnPlateSvg">导出 SVG</button>
          <button class="btn btn-primary btn-sm" id="btnPlatePng">导出 PNG</button>
        </div>
      </div>
      <div class="plate-toolbar">
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <select id="plFormat" style="width:auto;">${[6, 12, 24, 48, 96].map(f => `<option value="${f}" ${pl.format == f ? 'selected' : ''}>${f} 孔板</option>`).join('')}</select>
          <label style="font-size:12px;display:inline-flex;align-items:center;gap:4px;">每孔培养基 <input type="number" step="50" min="50" class="table-input" style="width:68px;" id="plVol" value="${pl.wellVol_uL}" /> µL</label>
          <select id="plColorBy" style="width:auto;"><option value="combo" ${pl.colorBy === 'combo' ? 'selected' : ''}>同配方同色</option><option value="cell" ${pl.colorBy === 'cell' ? 'selected' : ''}>按细胞/亚株</option><option value="sgrna" ${pl.colorBy === 'sgrna' ? 'selected' : ''}>按 sgRNA</option><option value="buffer" ${pl.colorBy === 'buffer' ? 'selected' : ''}>按 Buffer</option><option value="editType" ${pl.colorBy === 'editType' ? 'selected' : ''}>按 KO/KI</option></select>
          <select id="plFillDir" style="width:auto;"><option value="row" ${(pl.fillDir || 'row') === 'row' ? 'selected' : ''}>横向排板 (A1→A2)</option><option value="col" ${pl.fillDir === 'col' ? 'selected' : ''}>纵向排板 (A1→B1)</option></select>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <span class="unit-seg" id="plSwapSeg"><span class="unit-seg-label">交换</span><button type="button" class="${swapMode === 'drag' ? 'active' : ''}" data-swap="drag">拖拽</button><button type="button" class="${swapMode === 'click' ? 'active' : ''}" data-swap="click">点按</button></span>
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
          <button class="btn btn-xs" id="btnCopyT4" title="复制表 4 内容，可直接粘贴到 Excel / Notion">📋 复制表格</button>
          <button class="btn btn-xs btn-secondary" id="btnSublineLayout">按亚株分板/分行排板</button>
          <button class="btn btn-xs" id="btnResetOrder">按防污染重排</button>
        </div>
      </div>
      <div class="table-wrap"><table id="t4Table"><thead><tr><th style="width:82px;">顺序</th><th>孔位</th><th>样本</th><th>细胞/亚株</th><th>策略</th><th>Buffer</th><th>sgRNA / Donor</th><th>电转参数</th><th>电转管</th></tr></thead><tbody>
        ${plan.reactions.map((r, i) => `<tr data-rxn-id="${r.rxnId}">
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
    const swapWells = (k1, k2) => {
      if (!k1 || !k2 || k1 === k2) return;
      pushUndo(); const tmp = pl.assignments[k1];
      if (pl.assignments[k2]) pl.assignments[k1] = pl.assignments[k2]; else delete pl.assignments[k1];
      if (tmp) pl.assignments[k2] = tmp; else delete pl.assignments[k2];
      pl.customLayout = true; selectedWellKey = null;
      if (pl.syncWithOrder !== false) syncOrderFromPlate();
      haptic('success'); persist(true); showToast(`已互换 ${k1} ↔ ${k2}`, true);
    };
    document.getElementById('plFormat').onchange = e => { haptic('selection'); pushUndo(); pl.format = Number(e.target.value); pl.wellVol_uL = E.PLATE_FORMATS[pl.format].defaultVol; syncPlateAssignments(plan, true); persist(true); };
    document.getElementById('plVol').onchange = e => { pl.wellVol_uL = Math.max(50, Number(e.target.value) || 500); persist(true); };
    document.getElementById('plColorBy').onchange = e => { haptic('selection'); pl.colorBy = e.target.value; persist(true); };
    document.getElementById('plFillDir').onchange = e => { haptic('selection'); pushUndo(); pl.fillDir = e.target.value; if (!pl.customLayout) syncPlateAssignments(plan, true); persist(true); };
    document.getElementById('plUntreated').onchange = e => { haptic('selection'); pushUndo(); pl.includeUntreated = e.target.checked; persist(true); };
    document.getElementById('plSyncOrder').onchange = e => { haptic('selection'); pl.syncWithOrder = e.target.checked; persist(true); };
    document.getElementById('btnAddPlate').onclick = () => { haptic('light'); pushUndo(); pl.plateCount = (plan.culture.plateCount || 1) + 1; ensurePlateNames(pl.plateCount); persist(true); showToast(`已增加至 ${pl.plateCount} 块孔板`, true); };
    document.getElementById('btnRemPlate').onclick = () => { if ((plan.culture.plateCount || 1) > plan.culture.minPlates) { haptic('light'); pushUndo(); pl.plateCount = plan.culture.plateCount - 1; persist(true); showToast(`已减少至 ${pl.plateCount} 块孔板`, true); } };
    document.getElementById('btnPlateSvg').onclick = () => { haptic('light'); X.downloadPlateSvg(state, plan, store); showToast('已导出孔板 SVG'); };
    document.getElementById('btnPlatePng').onclick = () => { haptic('light'); X.downloadPlatePng(state, plan, () => showToast('已导出 2× 高清 PNG'), store); };
    document.getElementById('btnResetOrder').onclick = () => { haptic('light'); pushUndo(); state.runOrderIds = []; pl.customLayout = false; persist(true); showToast('已按防污染顺序重排并同步孔板', true); };
    document.getElementById('btnSublineLayout').onclick = () => { haptic('light'); pushUndo(); applySublineLayout(); persist(true); showToast('已按亚株分板/分行排板', true); };
    const swapMode = pl.swapMode || 'drag';
    root.querySelectorAll('#plSwapSeg [data-swap]').forEach(b => { b.onclick = () => { if ((pl.swapMode || 'drag') === b.dataset.swap) return; haptic('selection'); pl.swapMode = b.dataset.swap; selectedWellKey = null; persist(true); }; });
    root.querySelectorAll('[data-pname]').forEach(el => { el.onchange = () => { pl.plateNames[Number(el.dataset.pname)] = el.value.trim() || `板 ${Number(el.dataset.pname) + 1}`; E.saveStore(store); }; });
    let touchTimer = null, touchGhost = null, touchFromKey = null, touchHoverKey = null, touchStartX = 0, touchStartY = 0;
    const clearTouchDrag = () => {
      clearTimeout(touchTimer); touchTimer = null;
      if (touchGhost) { touchGhost.remove(); touchGhost = null; }
      root.querySelectorAll('.well-dragging, .well-drag-over').forEach(x => x.classList.remove('well-dragging', 'well-drag-over'));
      touchFromKey = null; touchHoverKey = null;
    };
    root.querySelectorAll('[data-well]').forEach(el => {
      const k = el.dataset.well;
      el.ondblclick = () => { const it = pl.assignments[k]; if (it && it.type === 'reaction') { selectedWellKey = null; openWellEditModal(it.sampleId); } };
      if (swapMode === 'click') {
        el.onclick = () => {
          if (!selectedWellKey) { haptic('selection'); selectedWellKey = k; renderStep3(root); return; }
          if (selectedWellKey === k) { selectedWellKey = null; renderStep3(root); return; }
          swapWells(selectedWellKey, k);
        };
      } else {
        if (pl.assignments[k]) {
          el.ondragstart = e => { dragWellKey = k; el.classList.add('well-dragging'); haptic('light'); if (e.dataTransfer) { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', k); } };
          el.ondragend = () => { dragWellKey = null; root.querySelectorAll('.well-dragging, .well-drag-over').forEach(x => x.classList.remove('well-dragging', 'well-drag-over')); };
          el.addEventListener('touchstart', e => {
            if (e.touches.length !== 1) return;
            const t = e.touches[0]; touchStartX = t.clientX; touchStartY = t.clientY;
            touchTimer = setTimeout(() => {
              touchFromKey = k; el.classList.add('well-dragging'); haptic('medium');
              const g = document.createElement('div'); g.className = 'well-touch-ghost';
              g.style.background = el.style.background; g.style.border = `2px solid ${el.style.borderColor}`; g.style.color = el.style.color;
              g.innerHTML = el.innerHTML; g.style.left = `${touchStartX}px`; g.style.top = `${touchStartY}px`;
              document.body.appendChild(g); touchGhost = g;
            }, 180);
          }, { passive: true });
          el.addEventListener('touchmove', e => {
            const t = e.touches[0]; if (!t) return;
            if (!touchFromKey) { if (Math.hypot(t.clientX - touchStartX, t.clientY - touchStartY) > 8) { clearTimeout(touchTimer); touchTimer = null; } return; }
            e.preventDefault();
            if (touchGhost) { touchGhost.style.left = `${t.clientX}px`; touchGhost.style.top = `${t.clientY}px`; }
            const hit = document.elementFromPoint(t.clientX, t.clientY)?.closest?.('[data-well]');
            const hk = hit ? hit.dataset.well : null;
            if (hk !== touchHoverKey) {
              root.querySelectorAll('.well-drag-over').forEach(x => x.classList.remove('well-drag-over'));
              touchHoverKey = hk;
              if (hit && hk !== touchFromKey) { hit.classList.add('well-drag-over'); haptic('selection'); }
            }
          }, { passive: false });
          el.addEventListener('touchend', () => { const from = touchFromKey, to = touchHoverKey; clearTouchDrag(); if (from && to && from !== to) swapWells(from, to); });
          el.addEventListener('touchcancel', clearTouchDrag);
        }
        el.ondragover = e => { if (!dragWellKey || dragWellKey === k) return; e.preventDefault(); el.classList.add('well-drag-over'); };
        el.ondragleave = () => el.classList.remove('well-drag-over');
        el.ondrop = e => { if (!dragWellKey) return; e.preventDefault(); el.classList.remove('well-drag-over'); const from = dragWellKey; dragWellKey = null; swapWells(from, k); };
      }
    });
    const reorder = (from, to) => {
      const ids = plan.reactions.map(r => r.rxnId); if (from < 0 || to < 0 || from >= ids.length || to >= ids.length || from === to) return;
      pushUndo(); const [m] = ids.splice(from, 1); ids.splice(to, 0, m); state.runOrderIds = ids;
      if (pl.syncWithOrder !== false) pl.customLayout = false;
      persist(true);
    };
    const copyT4Btn = document.getElementById('btnCopyT4'); if (copyT4Btn) copyT4Btn.onclick = () => copyTableAsTsv(root.querySelector('#t4Table'), '表 4 · 电转上样顺序');
    root.querySelectorAll('[data-mv]').forEach(b => { b.onclick = () => reorder(Number(b.dataset.i), Number(b.dataset.i) + Number(b.dataset.mv)); });
    root.querySelectorAll('tr[data-rxn-id]').forEach(tr => {
      const handle = tr.querySelector('.drag-handle');
      if (handle) {
        handle.onmousedown = () => { tr.draggable = true; };
        handle.onmouseup = () => { tr.draggable = false; };
      }
      tr.ondragstart = e => { if (!tr.draggable) { e.preventDefault(); return; } dragRxnId = tr.dataset.rxnId; tr.classList.add('dragging'); };
      tr.ondragend = () => { tr.draggable = false; dragRxnId = null; tr.classList.remove('dragging'); root.querySelectorAll('.drag-over').forEach(x => x.classList.remove('drag-over')); };
      tr.ondragover = e => { if (!dragRxnId) return; e.preventDefault(); tr.classList.add('drag-over'); };
      tr.ondragleave = () => tr.classList.remove('drag-over');
      tr.ondrop = e => { if (!dragRxnId) return; e.preventDefault(); const ids = plan.reactions.map(r => r.rxnId); reorder(ids.indexOf(dragRxnId), ids.indexOf(tr.dataset.rxnId)); };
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
    haptic('light');
    if (t.running) { clearInterval(t.handle); t.running = false; t.handle = null; updateTimerBtns(); return; }
    if (t.remain <= 0) t.remain = t.total;
    t.running = true;
    t.handle = setInterval(() => {
      t.remain = Math.max(0, t.remain - 1);
      if (t.remain === 0) { clearInterval(t.handle); t.running = false; t.handle = null; haptic('success'); showToast(`⏱ ${label} 倒计时结束！`); }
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

  function renderStep4(root, keepOutcomesDrawerOpen = false) {
    const cu = plan.culture, op = (store.operatorName || '').trim(), tl = getActiveTimeline(), isCustomTl = !!state.protocol.timelineCustom;
    const NA = global.NeonAnalysis;
    const outCols = NA && typeof NA.loadOutcomeCols === 'function'
      ? NA.loadOutcomeCols()
      : { sgrna: true, donor: true, status: false, viab: false, koScore: true, r2: true, note: true };
    const colVisBtnHtml = NA && typeof NA.renderColVisHtml === 'function' ? NA.renderColVisHtml(outCols, { isSummary: false }) : '';
    const ampGroups = typeof E.getProjectAmpliconSummary === 'function' ? E.getProjectAmpliconSummary(store, plan) : [];
    const s4PrimersDrawerHtml = `<details class="drawer print-hidden" id="s4PrimersDrawer"><summary>PCR 测序验证引物清单（与试剂库 &amp; 分析页全局同步${ampGroups.length ? ` · ${ampGroups.length} 组` : ''}）</summary><div class="drawer-body"><div style="margin-bottom:6px;display:flex;justify-content:flex-end;gap:6px;flex-wrap:wrap;"><button type="button" class="btn btn-xs" id="btnEditS4Primers">✎ 去试剂库编辑</button>${ampGroups.length ? '<button type="button" class="btn btn-xs" id="btnCopyS4Primers" title="复制引物清单，可直接粘贴到 Excel / Notion">📋 复制表格</button>' : ''}</div>${ampGroups.length ? `<div class="table-wrap"><table id="s4PrimersTable"><thead><tr><th>扩增段</th><th>覆盖 sgRNA</th><th>F 引物名</th><th>F 引物 (5'→3')</th><th>R 引物名</th><th>R 引物 (5'→3')</th><th>产物 (bp)</th></tr></thead><tbody>${ampGroups.map(g => `<tr><td>${g.tag ? `<span class="pill pill-blue">${esc(g.tag)} 段</span>` : '<span class="muted-num">未分段</span>'}</td><td><strong>${esc(g.sgrnaNames.join(' / '))}</strong></td><td>${esc(g.primerFName || '-')}</td><td style="font-family:var(--mono);font-size:11.5px;">${esc(g.primerF || '-')}</td><td>${esc(g.primerRName || '-')}</td><td style="font-family:var(--mono);font-size:11.5px;">${esc(g.primerR || '-')}</td><td class="num">${esc(g.ampliconBp || '-')}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted-num" style="margin:4px 0;">尚未在共享试剂库中为当前方案的 sgRNA 填写扩增段或测序验证引物，点击右上角「去试剂库编辑」补充后将自动同步到此处与步骤 5。</p>'}</div></details>`;
    const t4Simple = `<div class="table-caption">表 4 · 电转上样顺序与参数（电转管 × ${plan.metrics.tubeCount} 管，${plan.eBufferName} ${state.config.tubeBufferVol_mL} mL/管）</div><div class="table-wrap"><table><thead><tr><th>顺序</th><th>孔位</th><th>样本</th><th>细胞/亚株</th><th>Buffer</th><th>sgRNA / Donor</th><th>电转参数</th><th>管号</th><th>核对</th></tr></thead><tbody>${plan.reactions.map(r => `<tr><td class="num">#${r.runOrder}</td><td><strong>${esc(r.wellKey)}</strong></td><td>${esc(r.label)}</td><td>${esc(r.cellDisplay)}</td><td>${esc(r.buffer)}</td><td style="font-size:12px;">${esc(r.sgrnaName)}${r.editType === 'KI' ? ` + ${esc(r.donorName)}` : ''}</td><td class="num">${esc(r.paramsText)}</td><td>管#${r.tubeIndex}</td><td style="width:36px;text-align:center;">☐</td></tr>`).join('')}</tbody></table></div>`;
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
        ${checkRow('s1_c', plan.hasMergedRnpDonor ? `RNP 孵育完成后瞬离 3–5 s；按<strong>表 2B</strong> 加入对应 Donor 轻柔混匀（标「原管加 Donor」的直接加入 RNP 原管；标「RNP+Donor 预混」的另取 1 管混匀），再分装至各 ${esc(state.config.mixTubeType || '0.6 mL EP 管')}（单管组直接逐管加）。` : `瞬离 3–5 s 分装至 ${esc(state.config.mixTubeType || '0.6 mL EP 管')}，KI 组加入对应 Donor 轻柔混匀。`)}
        <div class="proto-note"><strong>Buffer 保存要点（Thermo FAQ）：</strong>Buffer R / Buffer T / GE Buffer 推荐<strong>原装瓶 4°C 保存，不建议分装储存</strong>；反复 4°C↔室温回温易析出沉淀，应现用现无菌吸取当次所需量回温，原瓶立即放回 4°C。</div>
      </div>
      <div class="proto-section" id="sec-s2">
        <div class="proto-section-head"><div><span class="proto-step-badge">阶段 2</span> <strong>细胞计数、洗涤与重悬</strong></div><span class="np-timing">TIMING 10–15 min</span></div>
        ${renderTable3Html('print')}
        ${checkRow('s2_a', '收集对数生长期细胞（活率 > 90%），计数后按 <strong>表 3</strong> 吸取对应体积，300 × g 离心 5 min。')}
        ${checkRow('s2_b', '<span class="np-critical">CRITICAL</span>用无钙镁 PBS 轻柔洗涤 1 次，<strong>尽量吸干残液</strong>（血清 RNase 会降解 sgRNA）。')}
        ${checkRow('s2_c', `按 <strong>表 3</strong> 加入对应 Buffer 轻柔重悬，避免气泡；<strong>随后 15 min 内完成电转</strong>（≤ 30 min）。`)}
        <div class="proto-note"><strong>细胞前处理细节（MAN0026677）：</strong>洗涤须使用<strong>无钙镁 PBS（DPBS without Ca²⁺/Mg²⁺）</strong>——含 Ca²⁺/Mg²⁺ 会促进细胞聚团、升高电导率引发电弧，并在穿孔瞬间诱发 Ca²⁺ 内流导致死细胞增加；重悬后操作间隙轻柔混匀防细胞沉降。</div>
      </div>
      <div class="proto-section" id="sec-s3">
        <div class="proto-section-head"><div><span class="proto-step-badge">阶段 3</span> <strong>Neon™ NxT 电转上样与脉冲</strong></div><span class="np-timing">TIMING ~${plan.metrics.estTotalMin} min</span></div>
        ${t4Simple}
        ${checkRow('s3_a', `<button type="button" class="inline-timer" data-timer="cell" data-label="重悬计时">▶ 重悬计时 ${fmtClock(timers.cell.remain)}</button>在电转管中加入 <strong>${state.config.tubeBufferVol_mL} mL ${plan.eBufferName}</strong>（勿用 PBS），卡紧至底座咔哒就位。`)}
        ${checkRow('s3_b', `<span class="np-critical">CRITICAL</span>将细胞加入 RNP 管至 ${plan.rxnTotalUl} µL，用枪头轻柔混匀，<strong>缓慢吸取 ${plan.aspirateUl} µL</strong>，严禁产生气泡（气泡易致电弧）。`)}
        ${checkRow('s3_c', '按 <strong>表 4</strong> 顺序逐管电转；电完立即轻轻推入对应预热培养基孔内，<strong>严禁吹打</strong>。')}
        <div class="proto-note"><strong>枪头装卸与耗材上限（MAN0026677 &amp; FAQ）：</strong>① <strong>装枪头</strong>：垂直下压套入 ClipTip™ 枪头直至听到咔哒声锁紧；② <strong>咬合活塞</strong>：将柱塞按至<strong>第二档</strong>听到咔哒声以咬合内部活塞；③ <strong>吸液</strong>：按至<strong>第一档</strong>后缓慢松开吸取样品（目检活塞上下无气泡，插管至咔哒声时<strong>切勿按压柱塞</strong>，方波脉冲间隔固定 1 s）；④ <strong>打液</strong>：电转后按至<strong>第一档</strong>轻柔排出（严禁吹打）。官方建议单根枪头最多使用 <strong>2 次</strong>（每次脉冲损耗 24K 镀金电极层改变电导率）、单支电转管最多 <strong>12 次</strong>（换细胞系必换管）；若液体洒入 Pipette Station，严禁烘箱烘干，须断电擦干后倒置室温晾干 24 h。</div>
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
        ${s4PrimersDrawerHtml}
        <details class="drawer print-hidden" id="s4OutcomesDrawer"${keepOutcomesDrawerOpen ? ' open' : ''}><summary>实验结果回填记录（孔位 / 策略 / sgRNA / Donor / 编辑效率 / R² / 备注 · 与分析页同步）</summary><div class="drawer-body"><div style="margin-bottom:6px;display:flex;justify-content:flex-end;gap:6px;flex-wrap:wrap;align-items:center;">${colVisBtnHtml}<button type="button" class="btn btn-xs" id="btnCopyOutcomes" title="复制实验结果回填表，可直接粘贴到 Excel / Notion">📋 复制表格</button></div><div class="table-wrap"><table class="batch-excel sticky-first"><thead><tr><th style="width:58px;">孔位</th><th style="width:130px;">样本</th><th style="width:52px;">策略</th>${outCols.sgrna ? '<th style="width:96px;">sgRNA</th>' : ''}${outCols.donor ? '<th style="width:116px;">Donor</th>' : ''}${outCols.status ? '<th style="width:82px;">电转状态</th>' : ''}${outCols.viab ? '<th style="width:74px;">活率 (%)</th>' : ''}<th style="width:82px;">Indel (%)</th>${outCols.koScore ? '<th style="width:94px;">KO-Score (%)</th>' : ''}<th style="width:88px;">KI / HDR (%)</th>${outCols.r2 ? '<th style="width:66px;" title="ICE / TIDE 模型拟合度 R²；低于 0.8 自动标红">R²</th>' : ''}${outCols.note ? '<th style="min-width:150px;">备注</th>' : ''}</tr></thead><tbody>${plan.reactions.map(r => { const o = state.outcomes[r.rxnId] || {}, st = o.status || '正常'; const r2Num = o.r2 !== '' && o.r2 != null && Number.isFinite(Number(o.r2)) ? Number(o.r2) : null; const r2Cls = r2Num !== null && r2Num < 0.8 ? 'ex-bad' : (r2Num !== null ? 'ex-ok' : ''); return `<tr><td class="ex-calc-cell"><div class="ex-readonly"><strong>${esc(r.wellKey)}</strong></div></td><td style="padding:0 8px !important;white-space:nowrap;"><strong>${esc(r.label)}</strong></td><td class="ex-calc-cell"><div class="ex-readonly"><span class="pill ${r.editType === 'KI' ? 'pill-purple' : 'pill-blue'}">${r.editType}</span></div></td>${outCols.sgrna ? `<td class="ex-calc-cell"><div class="ex-readonly" title="${esc(r.sgrnaName)}"><strong>${esc(r.sgrnaName)}</strong></div></td>` : ''}${outCols.donor ? `<td class="ex-calc-cell"><div class="ex-readonly" title="${esc(r.editType === 'KI' ? r.donorName : '-')}">${r.editType === 'KI' ? `<strong>${esc(r.donorName)}</strong>` : '<span class="ex-dash">-</span>'}</div></td>` : ''}${outCols.status ? `<td><select class="ex-sel" data-out="${r.rxnId}" data-k="status"><option value="正常" ${st === '正常' ? 'selected' : ''}>正常</option><option value="气泡" ${st === '气泡' ? 'selected' : ''}>气泡</option><option value="电弧" ${st === '电弧' ? 'selected' : ''}>电弧</option></select></td>` : ''}${outCols.viab ? `<td><input class="ex-in ex-num" data-out="${r.rxnId}" data-k="viab" value="${esc(o.viab || '')}" placeholder="-" /></td>` : ''}<td><input class="ex-in ex-num" data-out="${r.rxnId}" data-k="ko" value="${esc(o.ko || '')}" placeholder="-" /></td>${outCols.koScore ? `<td><input class="ex-in ex-num" data-out="${r.rxnId}" data-k="koScore" value="${esc(o.koScore || '')}" placeholder="-" /></td>` : ''}<td>${r.editType === 'KI' ? `<input class="ex-in ex-num" data-out="${r.rxnId}" data-k="ki" value="${esc(o.ki || '')}" placeholder="-" />` : '<span class="ex-dash">-</span>'}</td>${outCols.r2 ? `<td class="${r2Cls}"><input class="ex-in ex-num" data-out="${r.rxnId}" data-k="r2" value="${esc(o.r2 || '')}" placeholder="-" /></td>` : ''}${outCols.note ? `<td><input class="ex-in" data-out="${r.rxnId}" data-k="note" value="${esc(o.note || '')}" placeholder="测序方法 / 异常备注..." /></td>` : ''}</tr>`; }).join('')}</tbody></table></div></div></details>
        <details class="drawer print-hidden"><summary>附录：Neon 枪头清洗、回收与复用完整流程（默认不打印）</summary><div class="drawer-body" style="font-size:12.5px;line-height:1.7;"><p style="margin:4px 0 6px;color:var(--warn);"><strong>重要提示：</strong>原文献明确指出 <em>“When working with siRNA or CRISPR, always use a new tip!”</em>（不建议跨细胞系或跨核酸载荷复用；Thermo 官方建议单根枪头最多用 2 次，以下流程仅供常规/非关键质粒实验参考，严禁高压灭菌）。</p><strong>1. 降解残留 DNA（DNase I 处理）</strong><ol style="margin:3px 0 8px 18px;"><li>在离心管中分装 <strong>9 µL 1.1× DNase I Reaction Buffer</strong>（44 mM Tris-HCl pH 8.0 + 2.75 mM MgSO₄ + 1.1 mM CaCl₂）。</li><li>加入 <strong>1 µL DNase I 酶液</strong>（注意酶原液勿离 -20°C 过久升温）。</li><li>用待清洗 Neon 枪头吸取上述反应液，<strong>室温孵育 15–20 min</strong>。</li><li>用 <strong>DNase I Stop Solution（50 mM EDTA in ddH₂O）</strong> 冲洗枪头 1 次终止反应。</li></ol><strong>2. 清洗、登记与风干保存</strong><ol style="margin:3px 0 8px 18px;"><li>用 <strong>ddH₂O 冲洗 3 次</strong>，再用 <strong>70% 乙醇冲洗 3 次</strong>。</li><li>反复空打移液器柱塞 <strong>10–15 次</strong> 吹干内部残液。</li><li>退入专用「Used Neon® Tips Box」：盒盖标注所用细胞系、DNA/RNA/蛋白、操作者姓名缩写及是否经 DNase 清洗；按<strong>行号记录复用次数</strong>，每列仅放 1 根枪头。</li><li>在生物安全柜/超净台内<strong>开盖风干 10 min</strong>。</li><li>乙醇清洗后务必<strong>静置 ≥ 12 h</strong> 确保残余乙醇完全挥发；再次使用前可先用无菌 ddH₂O 润洗 1 次。</li></ol><div style="margin-top:6px;font-size:11.5px;color:var(--text-sub);">原始参考文献：<a href="https://wiki.phagocytes.ca/index.php/Neon%C2%AE_Transfection_System" target="_blank" rel="noopener">Heit Lab Wiki — <em>Neon® Transfection System (Cleaning and Storage of Tips)</em> ↗</a></div></div></details>
      </div>
    </div>`;
    bindStep4Events(root); updateTimerBtns();
  }

  function bindStep4Events(root) {
    document.getElementById('btnBenchMode').onclick = () => { haptic('selection'); state.benchMode = !state.benchMode; persist(true); };
    document.getElementById('btnResetChecks').onclick = () => { haptic('light'); state.protocol.checks = {}; persist(true); };
    document.getElementById('btnPrintProto').onclick = () => window.print();
    document.getElementById('btnProtoExport').onclick = openExportModal;
    root.querySelectorAll('[data-chk]').forEach(cb => { cb.onchange = () => { haptic('selection'); if (!state.protocol.checks) state.protocol.checks = {}; state.protocol.checks[cb.dataset.chk] = cb.checked; cb.closest('.check-item').classList.toggle('done', cb.checked); E.saveStore(store); }; });
    root.querySelectorAll('[data-timer]').forEach(b => { b.onclick = e => { e.preventDefault(); e.stopPropagation(); toggleTimer(b.dataset.timer, b.dataset.label); }; });
    root.querySelectorAll('[data-out]').forEach(el => { el.onchange = () => { const id = el.dataset.out, k = el.dataset.k, vStr = el.value.trim(); if (!state.outcomes[id]) state.outcomes[id] = {}; state.outcomes[id][k] = vStr; if (global.NeonAnalysis && typeof global.NeonAnalysis.syncOutcomeToGroups === 'function') global.NeonAnalysis.syncOutcomeToGroups(state, id, k, vStr); E.saveStore(store); if (k === 'r2') { const td = el.closest('td'), v = vStr !== '' && Number.isFinite(Number(vStr)) ? Number(vStr) : null; td.classList.toggle('ex-bad', v !== null && v < 0.8); td.classList.toggle('ex-ok', v !== null && v >= 0.8); } }; });
    if (global.NeonAnalysis && typeof global.NeonAnalysis.bindColVisMenu === 'function') global.NeonAnalysis.bindColVisMenu(root, () => { haptic('selection'); renderStep4(root, true); });
    const editS4Pr = document.getElementById('btnEditS4Primers'); if (editS4Pr) editS4Pr.onclick = () => { haptic('selection'); openReagentModal('sgrnas'); };
    const copyS4Pr = document.getElementById('btnCopyS4Primers'); if (copyS4Pr) copyS4Pr.onclick = () => copyTableAsTsv(root.querySelector('#s4PrimersTable'), 'PCR 测序验证引物清单');
    const copyOutBtn = document.getElementById('btnCopyOutcomes'); if (copyOutBtn) copyOutBtn.onclick = () => copyTableAsTsv(root.querySelector('#s4OutcomesDrawer .batch-excel'), '实验结果回填表');
    initExcelColResize(root.querySelector('#s4OutcomesDrawer .batch-excel'), 'outcomes');
    attachCaptionCopyButtons(root);
    const tlAdd = document.getElementById('btnTlAdd'); if (tlAdd) tlAdd.onclick = () => openTimelineItemModal(-1);
    const tlRst = document.getElementById('btnTlReset'); if (tlRst) tlRst.onclick = () => { pushUndo(); state.protocol.timelineCustom = false; state.protocol.customTimeline = []; persist(true); showToast('已按当前参数重置时间线', true); };
    root.querySelectorAll('[data-tlmv]').forEach(b => { b.onclick = () => { pushUndo(); ensureCustomTimeline(); const arr = state.protocol.customTimeline, i = Number(b.dataset.i), j = i + Number(b.dataset.tlmv); if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; persist(true); }; });
    root.querySelectorAll('[data-tledit]').forEach(b => { b.onclick = () => openTimelineItemModal(Number(b.dataset.tledit)); });
    root.querySelectorAll('[data-tldel]').forEach(b => { b.onclick = () => { pushUndo(); ensureCustomTimeline(); state.protocol.customTimeline.splice(Number(b.dataset.tldel), 1); persist(true); showToast('已删除时间线节点', true); }; });
  }// ==================== MODALS CORE ====================
  function openModal(title, bodyHtml, footerHtml = '', kind = '', size = false) {
    activeModalKind = kind;
    const dlg = document.querySelector('#modalBackdrop .modal-dialog');
    if (dlg) {
      dlg.classList.toggle('modal-wide', size === true || size === 'wide');
      dlg.classList.toggle('modal-compact', size === 'compact');
    }
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('modalBody').innerHTML = bodyHtml;
    document.getElementById('modalFooter').innerHTML = footerHtml;
    document.getElementById('modalBackdrop').classList.remove('hidden');
  }
  function closeModal(force = false) {
    if (!force && activeModalKind === 'feedback') {
      const msgEl = document.getElementById('fbMsg'), nmEl = document.getElementById('fbName');
      const curMsg = msgEl ? msgEl.value.trim() : '';
      if (curMsg) {
        if (document.getElementById('fbDraftConfirm')) return;
        const bar = document.createElement('div');
        bar.id = 'fbDraftConfirm';
        bar.className = 'draft-confirm-bar';
        bar.innerHTML = '<span>检测到未提交的反馈内容，退出前要保留草稿吗？（刷新页面后自动清空）</span><div class="draft-confirm-actions"><button class="btn btn-primary btn-xs" id="fbKeepDraft">保留草稿并关闭</button><button class="btn btn-xs btn-danger-ghost" id="fbDropDraft">丢弃关闭</button><button class="btn btn-xs" id="fbStayEdit">继续编辑</button></div>';
        document.getElementById('modalBody').prepend(bar);
        haptic('warn');
        document.getElementById('fbKeepDraft').onclick = () => { feedbackDraft = { name: nmEl ? nmEl.value : '', msg: msgEl ? msgEl.value : '' }; closeModal(true); showToast('已暂存反馈草稿（刷新后清空）'); };
        document.getElementById('fbDropDraft').onclick = () => { feedbackDraft = null; closeModal(true); };
        document.getElementById('fbStayEdit').onclick = () => { bar.remove(); if (msgEl) msgEl.focus(); };
        return;
      }
      feedbackDraft = null;
    }
    activeModalKind = '';
    document.getElementById('modalBackdrop').classList.add('hidden');
  }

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
      const after = rem === null ? null : E.round(rem - d.useUl, 2);
      return `<tr><td><strong>${esc(d.name)}</strong></td><td class="num">${d.useUl} µL</td><td class="num" style="${after !== null && after < 0 ? 'color:var(--danger);font-weight:800;' : ''}">${rem === null ? '未填起始库存（跳过）' : `${rem} µL → ${Math.max(0, after)} µL${after < 0 ? ' (不足)' : ''}`}</td></tr>`;
    }).join('');
    const prevTip = state.lastDeductedAt ? `<div class="alert alert-warn" style="margin-bottom:10px;"><div><strong>提示：</strong>本方案已于 ${esc(state.lastDeductedAt)} 执行过一次扣减，请注意避免重复扣减（也可在试剂库直接修改当前库存校准）。</div></div>` : '';
    openModal('确认扣减试剂库存', `${prevTip}<div class="table-wrap"><table><thead><tr><th>试剂</th><th>本次预计消耗</th><th>库存变化</th></tr></thead><tbody>${rows}</tbody></table></div>`, `<button class="btn" onclick="NeonApp.closeModal()">取消</button><button class="btn btn-primary" id="btnDoDeduct">确认扣减</button>`);
    document.getElementById('btnDoDeduct').onclick = () => {
      pushUndo();
      plan.stockDeductions.forEach(d => { const list = store.reagents[d.category]; const it = list && list.find(x => x.id === d.id); if (it && it.remainingUl !== '' && Number.isFinite(Number(it.remainingUl))) it.remainingUl = E.round(Math.max(0, Number(it.remainingUl) - d.useUl), 2); });
      state.lastDeductedAt = new Date().toLocaleString('zh-CN', { hour12: false });
      haptic('success'); closeModal(true); persist(true); showToast('已完成库存扣减', true);
    };
  }

  function openProjectModal() {
    const q = (projSearchTerm || '').trim().toLowerCase();
    const filtered = store.projects.filter(p => !q || `${p.projectName} ${p.operatorName || ''} ${p.updatedAt || p.createdAt || ''}`.toLowerCase().includes(q));
    const rows = filtered.length ? filtered.map(p => `<tr><td><strong>${esc(p.projectName)}</strong>${p.id === state.id ? ' <span class="pill pill-blue">当前</span>' : ''}</td><td>${esc(p.operatorName || '-')}</td><td class="muted-num" style="white-space:nowrap;">${esc(p.updatedAt || p.createdAt || '-')}</td><td class="muted-num" style="white-space:nowrap;">${(p.samples || []).length} 样本</td><td style="text-align:right;white-space:nowrap;"><button class="btn btn-xs" data-psel="${p.id}">切换</button> <button class="btn btn-xs" data-pdup="${p.id}">复制</button>${store.projects.length > 1 ? ` <button class="btn btn-xs btn-danger-ghost" data-pdel="${p.id}">删</button>` : ''}</td></tr>`).join('') : '<tr><td colspan="5" style="text-align:center;color:var(--text-sub);padding:14px 0;">未找到匹配方案</td></tr>';
    openModal(`实验方案管理（共 ${store.projects.length} 个）`, `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;"><input class="search-input" style="flex:1;min-width:160px;" id="projSearch" value="${esc(projSearchTerm)}" placeholder="🔍 搜索方案名 / 操作人 / 日期..." /><input class="input" style="flex:1.2;min-width:170px;" id="newProjName" placeholder="新方案名称，如 Jurkat KO 筛选..." /><button class="btn btn-primary btn-sm" id="btnCreateProj">新建方案</button></div><div class="table-wrap"><table><thead><tr><th>方案名称</th><th>操作人</th><th>日期</th><th>规模</th><th style="text-align:right;">操作</th></tr></thead><tbody>${rows}</tbody></table></div>`, `<button class="btn" onclick="NeonApp.closeModal()">关闭</button>`);
    const ps = document.getElementById('projSearch');
    if (ps) ps.oninput = e => { projSearchTerm = e.target.value; openProjectModal(); const x = document.getElementById('projSearch'); if (x) { x.focus(); x.setSelectionRange(x.value.length, x.value.length); } };
    document.getElementById('btnCreateProj').onclick = () => { haptic('light'); const nm = document.getElementById('newProjName').value.trim() || `新方案 ${store.projects.length + 1}`; pushUndo(); const np = E.createDefaultProject(nm, store.cells, store.reagents, store.operatorName || ''); store.projects.push(np); store.activeProjectId = np.id; closeModal(true); persist(true); };
    const mb = document.getElementById('modalBody');
    mb.querySelectorAll('[data-psel]').forEach(b => { b.onclick = () => { haptic('selection'); store.activeProjectId = b.dataset.psel; closeModal(true); persist(true); }; });
    mb.querySelectorAll('[data-pdup]').forEach(b => { b.onclick = () => { const src = store.projects.find(x => x.id === b.dataset.pdup); if (!src) return; haptic('light'); pushUndo(); const cp = JSON.parse(JSON.stringify(src)); const today = new Date().toISOString().slice(0, 10); cp.id = E.uid('proj'); cp.projectName = `${src.projectName} (副本)`; cp.operatorName = (store.operatorName || src.operatorName || '').trim(); cp.createdAt = today; cp.updatedAt = today; store.projects.push(cp); store.activeProjectId = cp.id; closeModal(true); persist(true); }; });
    mb.querySelectorAll('[data-pdel]').forEach(b => { b.onclick = () => { if (store.projects.length <= 1) return; haptic('warn'); pushUndo(); store.projects = store.projects.filter(x => x.id !== b.dataset.pdel); if (store.activeProjectId === b.dataset.pdel) store.activeProjectId = store.projects[0].id; persist(true); openProjectModal(); }; });
  }

  function notifyExport(res, fallbackMsg) {
    if (res && res.savedToDir) showToast(`已保存 ${res.name || '文件'} 至目录「${res.savedToDir}」`);
    else if (fallbackMsg) showToast(fallbackMsg);
  }

  function openDataModal() {
    const stats = typeof E.getStorageStats === 'function' ? E.getStorageStats(store) : null;
    const curIceInfo = typeof E.countIceDetailsInProject === 'function' ? E.countIceDetailsInProject(state) : { sampleCount: 0, approxBytes: 0 };
    const curIceCnt = curIceInfo.sampleCount || 0;
    const lsKb = stats ? (stats.lsBytes / 1024).toFixed(1) : '—';
    const idbKb = stats ? (stats.idbBytes / 1024).toFixed(1) : '—';
    const lsPct = stats ? Math.min(100, Math.round((stats.lsBytes / (5 * 1024 * 1024)) * 100)) : 0;
    const storageHtml = stats ? `<div class="metric-tile" style="margin-bottom:12px;">
      <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;margin-bottom:6px;">
        <strong>本地混合存储占用</strong>
        <span class="mono" style="color:var(--text-sub);">方案配置 ${lsKb} KB (localStorage) · ICE 图谱 ${idbKb} KB (${stats.totalDetailSamples} 样本, IndexedDB)</span>
      </div>
      <div class="storage-bar-track"><div class="storage-bar-fill" style="width:${Math.max(2, lsPct)}%;"></div></div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;gap:8px;flex-wrap:wrap;">
        <span style="font-size:11.5px;color:var(--text-muted);">ICE 详情图谱已自动转存至 IndexedDB（无 5 MB 上限），不影响方案保存。</span>
        ${curIceCnt > 0 ? `<button class="btn btn-sm" id="btnClearProjIce" style="color:#dc2626;border-color:#fecaca;">🧹 清理当前方案 ICE 图谱 (${curIceCnt})</button>` : ''}
      </div>
    </div>` : '';
    openModal('数据导入与本地备份', `<p style="font-size:13px;color:var(--text-sub);margin-top:0;">所有自定义细胞库、试剂库（含序列/引物）、操作者姓名、实验方案及 ICE 详情图谱均保存在当前浏览器本地。更换设备或清理缓存前请导出 <code>.json</code>。</p>
      ${storageHtml}
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
        <button class="btn btn-primary btn-sm" id="btnExpAllJson">导出全部备份 (.json)</button>
        <button class="btn btn-secondary btn-sm" id="btnExpProjJson">仅导出当前方案 (.json)</button>
        <button class="btn btn-sm" id="btnImpJson">从 .json 文件导入还原</button>
      </div>`, `<button class="btn" onclick="NeonApp.closeModal()">关闭</button>`);
    document.getElementById('btnExpAllJson').onclick = () => Promise.resolve(X.downloadAllStoreJson(store)).then(res => notifyExport(res, '已导出全部备份 JSON（含 ICE 详情）'));
    document.getElementById('btnExpProjJson').onclick = () => Promise.resolve(X.downloadProjectJson(store, state, { includeIceDetails: true })).then(res => notifyExport(res, '已导出当前方案 JSON（含 ICE 详情）'));
    document.getElementById('btnImpJson').onclick = () => document.getElementById('jsonFileInput').click();
    const btnClearIce = document.getElementById('btnClearProjIce');
    if (btnClearIce) btnClearIce.onclick = async () => {
      if (!confirm(`确定清空当前方案中已存档的 ${curIceCnt} 条 ICE 4-Tab 详情图谱吗？（表格中的 Indel% / KI% / R² 数值将保留）`)) return;
      await E.clearProjectIceDetails(store, state.id);
      renderAll();
      openDataModal();
      showToast('已清理当前方案的 ICE 详情图谱缓存');
    };
  }// ==================== CELL & REAGENT LIBRARIES ====================
  function openCellModal(addNow = false) {
    if (addNow) { pushUndo(); store.cells.push({ id: E.uid('cell'), name: `自定义细胞-${store.cells.length + 1}`, cellsPer10uL: 15, voltage: 1400, width: 20, pulses: 2, presetCode: 'Custom', initConcM: 1.0, source: '自定义', note: '' }); }
    const q = (cellSearchTerm || '').trim().toLowerCase();
    const list = store.cells.map((c, i) => ({ c, i })).filter(({ c }) => !q || `${c.name} ${c.presetCode || ''} ${c.source || ''} ${c.note || ''}`.toLowerCase().includes(q));
    openModal(`细胞库管理（共 ${store.cells.length} 种）`,
      `<div style="display:flex;gap:8px;justify-content:space-between;flex-wrap:wrap;margin-bottom:10px;"><input class="search-input" id="cellLibSearch" value="${esc(cellSearchTerm)}" placeholder="🔍 搜细胞系 / 来源..." /><div style="display:flex;gap:6px;flex-wrap:wrap;"><button class="btn btn-xs" id="btnCopyCellTable" title="复制细胞库表格，可直接粘贴到 Excel / Notion">📋 复制表格</button><button class="btn btn-xs" id="btnResetCells">恢复默认 24 种</button><button class="btn btn-primary btn-xs" id="btnAddCellRow">＋ 新增</button></div></div>
      <div class="table-wrap"><table><thead><tr><th>名称</th><th>V</th><th>ms</th><th>p</th><th>×10⁴</th><th>默认浓度(M)</th><th>来源/备注</th><th></th></tr></thead><tbody>
      ${list.map(({ c, i }) => `<tr><td><input class="table-input table-input-text" style="width:124px;" data-ci="${i}" data-k="name" value="${esc(c.name)}" /></td><td><input type="number" class="table-input" style="width:52px;" data-ci="${i}" data-k="voltage" value="${c.voltage}" /></td><td><input type="number" class="table-input" style="width:44px;" data-ci="${i}" data-k="width" value="${c.width}" /></td><td><input type="number" class="table-input" style="width:38px;" data-ci="${i}" data-k="pulses" value="${c.pulses}" /></td><td><input type="number" class="table-input" style="width:48px;" data-ci="${i}" data-k="cellsPer10uL" value="${c.cellsPer10uL}" /></td><td><input type="number" step="0.1" class="table-input" style="width:52px;" data-ci="${i}" data-k="initConcM" value="${c.initConcM || 1}" /></td><td><input class="table-input table-input-text" style="width:130px;" data-ci="${i}" data-k="note" value="${esc(c.note || c.source || '')}" /></td><td>${store.cells.length > 1 ? `<button class="row-del-btn" data-cdel="${i}">×</button>` : ''}</td></tr>`).join('')}
      </tbody></table></div>`, `<button class="btn btn-primary" onclick="NeonApp.closeModal()">完成</button>`);
    const mb = document.getElementById('modalBody'), cs = document.getElementById('cellLibSearch');
    cs.oninput = e => { cellSearchTerm = e.target.value; openCellModal(false); const x = document.getElementById('cellLibSearch'); if (x) { x.focus(); x.setSelectionRange(x.value.length, x.value.length); } };
    const copyCellBtn = document.getElementById('btnCopyCellTable'); if (copyCellBtn) copyCellBtn.onclick = () => copyTableAsTsv(mb.querySelector('table'), '细胞库');
    document.getElementById('btnAddCellRow').onclick = () => { openCellModal(true); persist(true); };
    document.getElementById('btnResetCells').onclick = () => { pushUndo(); store.cells = JSON.parse(JSON.stringify(E.OFFICIAL_CELL_PRESETS)); repairReferences(); persist(true); openCellModal(false); showToast('已恢复默认 24 种细胞', true); };
    mb.querySelectorAll('[data-ci]').forEach(el => { el.onchange = () => { const c = store.cells[Number(el.dataset.ci)]; if (!c) return; pushUndo(); c[el.dataset.k] = el.type === 'number' ? Number(el.value) : el.value; persist(true); }; });
    mb.querySelectorAll('[data-cdel]').forEach(b => { b.onclick = () => { pushUndo(); store.cells.splice(Number(b.dataset.cdel), 1); repairReferences(); persist(true); openCellModal(false); }; });
  }

  function openReagentModal(tab = reagentTab) {
    reagentTab = tab;
    const q = (libSearchTerm || '').trim().toLowerCase(), list = store.reagents[tab] || [];
    const filtered = list.map((it, i) => ({ it, i })).filter(({ it }) => !q || JSON.stringify(it).toLowerCase().includes(q));
    const inv = !!state.config.trackInventory, cas9Um = (store.unitPrefs?.cas9 || 'mg') === 'uM', oligoNg = (store.unitPrefs?.oligo || 'uM') === 'ng';
    const getUseUl = it => tab === 'cas9' ? (plan.cas9UseMap.get(it.id) || 0) : tab === 'sgrnas' ? (plan.sgStatusMap.get(it.id)?.stockTakeUl || 0) : (plan.donorStatusMap.get(it.id) || 0);
    const stockHead = inv ? `<th style="width:92px;" title="当前管内起始/剩余体积 (µL)；可随时手动改写强制校准；点击 ↙ 可一键填入 100µM 溶解体积">当前库存(µL)</th><th style="width:68px;" title="当前实验方案自动计算出的本次预计消耗量 (µL)">本次消耗</th><th style="width:72px;" title="当前库存 − 本次消耗；负值自动标红预警">预计余量</th>` : '';
    const renderStockCells = (it, i) => {
      if (!inv) return '';
      const use = getUseUl(it), hasCur = it.remainingUl !== '' && it.remainingUl != null && Number.isFinite(Number(it.remainingUl)), cur = hasCur ? Number(it.remainingUl) : null, rem = hasCur ? E.round(cur - use, 2) : null;
      const canFill = (tab === 'sgrnas' || (tab === 'donors' && it.type !== 'dsDNA')) && Number(it.volFor100uM) > 0;
      const remCls = rem === null ? 'ex-calc-cell' : (rem < 0 ? 'ex-bad' : 'ex-ok');
      return `<td><div class="ex-stock-cell"><input type="number" step="0.5" class="ex-in ex-num" data-ri="${i}" data-k="remainingUl" value="${esc(it.remainingUl ?? '')}" placeholder="填起始" title="当前库存 (µL)，可随时手动校准" />${canFill ? `<button type="button" class="ex-fill-btn" data-rfill="${i}" title="一键填入 100µM 溶解体积 (${it.volFor100uM} µL)">↙</button>` : ''}</div></td><td class="ex-calc-cell"><div class="ex-readonly">${use > 0 ? use : '-'}</div></td><td class="${remCls}"><div class="ex-readonly">${rem === null ? '-' : rem}</div></td>`;
    };
    const head = tab === 'cas9'
      ? `<th style="width:180px;">名称</th><th style="width:90px;">公司</th><th style="width:108px;">货号</th><th style="width:96px;" title="当前单位：${cas9Um ? 'µM（自动同步 mg/mL）' : 'mg/mL（自动同步 µM）'}">${cas9Um ? '浓度(µM)' : '浓度(mg/mL)'}</th><th style="width:92px;" title="Cas9 蛋白分子量 (kDa)，默认 IDT 161.3 kDa">分子量(kDa)</th><th style="width:76px;" title="储存液甘油占比 (%)，用于体系甘油安全预警">甘油(%)</th>${stockHead}<th style="width:32px;"></th>`
      : tab === 'sgrnas'
      ? `<th style="width:118px;">名称</th><th style="width:82px;">靶基因</th><th style="width:118px;" title="加多少 µL 无酶水可将干粉溶解至 100 µM 母液">溶100µM加水(µL)</th>${oligoNg ? '<th style="width:92px;" title="按合成全长 (nt) 换算的 100 µM 对应 ng/µL">100µM≈ng/µL</th>' : ''}<th style="width:185px;" title="5'→3' 靶向 Spacer 序列（通常 20 nt）">5'→3' 靶向序列</th><th style="width:66px;" title="实际化学合成的 sgRNA 全长 (nt)，默认 100 nt，不影响 20 nt 靶向序列">全长(nt)</th><th style="width:66px;" title="PCR 测序扩增段标记（如 A / B）；同段 sgRNA 自动联动同步 F/R 引物与产物大小，并全局同步至步骤 4 和步骤 5">扩增段</th><th style="width:92px;" title="正向测序引物名称（如 P1-F）">F引物名</th><th style="width:150px;" title="测序验证正向引物 (5'→3')">F引物 (5'→3')</th><th style="width:92px;" title="反向测序引物名称（如 P1-R）">R引物名</th><th style="width:150px;" title="测序验证反向引物 (5'→3')">R引物 (5'→3')</th><th style="width:68px;" title="PCR 扩增产物预期大小 (bp)">产物(bp)</th>${stockHead}<th style="width:32px;"></th>`
      : `<th style="width:136px;">名称</th><th style="width:78px;">类型</th><th style="width:88px;">靶基因</th><th style="width:126px;" title="ssODN 填 100µM 加水量 (µL)；dsDNA 填 总干粉(ng) / 母液(ng/µL)">溶100µM加水(µL)</th>${oligoNg ? '<th style="width:96px;" title="ssODN 按 5\'→3\' 序列精确分子量换算的 100µM ng/µL">100µM≈ng/µL</th>' : ''}<th style="width:280px;" title="5'→3' Donor 序列（粘贴后自动统计长度并用于精确换算）">5'→3' 序列</th><th style="width:76px;" title="单链 ssODN 为 nt，双链 dsDNA 为 bp；填序列自动计算，也可手改">长度(nt/bp)</th>${stockHead}<th style="width:32px;"></th>`;
    const findReagentRefs = (category, rid) => store.projects.filter(p => (p.samples || []).some(s => category === 'cas9' ? s.cas9Id === rid : category === 'sgrnas' ? s.sgrnaId === rid : (s.editType === 'KI' && s.donorId === rid)));
    const rows = filtered.map(({ it, i }) => {
      const refProjs = findReagentRefs(tab, it.id);
      const delTip = refProjs.length ? `正被 ${refProjs.length} 个方案使用，点击查看引用` : '从共享试剂库删除';
      const delTd = `<td><div class="ex-act">${list.length > 1 ? `<button class="row-del-btn" data-rdel="${i}" title="${delTip}">×</button>` : ''}</div></td>`;
      if (tab === 'cas9') {
        const umV = E.round(E.cas9MgToUm(it.concMgMl, it.mwKda), 1);
        const cCell = cas9Um
          ? `<td><input type="number" step="0.5" class="ex-in ex-num" data-rcas9um="${i}" value="${umV}" title="≈ ${it.concMgMl} mg/mL" /></td>`
          : `<td><input type="number" step="0.1" class="ex-in ex-num" data-ri="${i}" data-k="concMgMl" value="${it.concMgMl}" title="≈ ${umV} µM" /></td>`;
        return `<tr><td><input class="ex-in" data-ri="${i}" data-k="name" value="${esc(it.name)}" /></td><td><input class="ex-in ex-num" data-ri="${i}" data-k="company" value="${esc(it.company || '')}" placeholder="IDT" /></td><td><input class="ex-in ex-mono" data-ri="${i}" data-k="catalogNo" value="${esc(it.catalogNo || '')}" placeholder="货号" /></td>${cCell}<td><input type="number" step="0.1" class="ex-in ex-num" data-ri="${i}" data-k="mwKda" value="${it.mwKda || 161.3}" /></td><td><input type="number" class="ex-in ex-num" data-ri="${i}" data-k="glycerolPct" value="${it.glycerolPct ?? 50}" /></td>${renderStockCells(it, i)}${delTd}</tr>`;
      }
      if (tab === 'sgrnas') {
        const sLen = it.synthLen || 100, ngCell = oligoNg ? `<td class="ex-calc-cell"><div class="ex-readonly">≈ ${E.oligoUmToNgUl(100, E.calcSgRnaMwKda(sLen))}</div></td>` : '';
        return `<tr><td><input class="ex-in" data-ri="${i}" data-k="name" value="${esc(it.name)}" /></td><td><input class="ex-in ex-num" data-ri="${i}" data-k="targetGene" value="${esc(it.targetGene || '')}" placeholder="基因" /></td><td><input type="number" step="0.1" class="ex-in ex-num" data-ri="${i}" data-k="volFor100uM" value="${it.volFor100uM}" /></td>${ngCell}<td><input class="ex-in ex-mono" data-ri="${i}" data-k="seq" value="${esc(it.seq || '')}" title="${esc(it.seq || '')}" placeholder="5'→3' 20nt Spacer" /></td><td><input type="number" min="20" max="300" class="ex-in ex-num" data-ri="${i}" data-k="synthLen" value="${sLen}" title="合成全长 (${sLen} nt)" /></td><td><input class="ex-in ex-num" data-ri="${i}" data-k="ampliconTag" value="${esc(it.ampliconTag || '')}" placeholder="A / B" title="扩增段标记，如 A、B（同段自动同步引物）" /></td><td><input class="ex-in" data-ri="${i}" data-k="primerFName" value="${esc(it.primerFName || '')}" title="${esc(it.primerFName || '')}" placeholder="P1-F" /></td><td><input class="ex-in ex-mono" data-ri="${i}" data-k="primerF" value="${esc(it.primerF || '')}" title="${esc(it.primerF || '')}" placeholder="5'→3' F" /></td><td><input class="ex-in" data-ri="${i}" data-k="primerRName" value="${esc(it.primerRName || '')}" title="${esc(it.primerRName || '')}" placeholder="P1-R" /></td><td><input class="ex-in ex-mono" data-ri="${i}" data-k="primerR" value="${esc(it.primerR || '')}" title="${esc(it.primerR || '')}" placeholder="5'→3' R" /></td><td><input type="number" class="ex-in ex-num" data-ri="${i}" data-k="ampliconBp" value="${esc(it.ampliconBp || '')}" placeholder="bp" /></td>${renderStockCells(it, i)}${delTd}</tr>`;
      }
      const isDs = it.type === 'dsDNA', dnMw = !isDs ? E.calcSsDnaMwKda(it.seq, it.seqLen) : 0;
      const dissCell = isDs
        ? `<td><div class="ex-pair"><input type="number" step="50" class="ex-in ex-num" data-ri="${i}" data-k="dsTotalNg" value="${it.dsTotalNg || 1000}" placeholder="总ng" title="总干粉 (ng)" /><input type="number" step="50" class="ex-in ex-num" data-ri="${i}" data-k="stockNgUl" value="${it.stockNgUl || 1000}" placeholder="ng/µL" title="母液 (ng/µL)" /></div></td>`
        : `<td><input type="number" step="0.1" class="ex-in ex-num" data-ri="${i}" data-k="volFor100uM" value="${it.volFor100uM}" title="100µM 加水量 (µL)" /></td>`;
      const ngCell = oligoNg ? `<td class="ex-calc-cell"><div class="ex-readonly">${isDs ? `${it.stockNgUl || 1000} ng/µL` : (dnMw ? E.oligoUmToNgUl(100, dnMw) : '<span class="ex-hint">填序列/长度</span>')}</div></td>` : '';
      const lenUnit = isDs ? 'bp' : 'nt';
      return `<tr><td><input class="ex-in" data-ri="${i}" data-k="name" value="${esc(it.name)}" /></td><td><select class="ex-sel" data-ri="${i}" data-k="type"><option value="ssODN" ${!isDs ? 'selected' : ''}>ssODN</option><option value="dsDNA" ${isDs ? 'selected' : ''}>dsDNA</option></select></td><td><input class="ex-in ex-num" data-ri="${i}" data-k="targetGene" value="${esc(it.targetGene || '')}" placeholder="基因" /></td>${dissCell}${ngCell}<td><input class="ex-in ex-mono" data-ri="${i}" data-k="seq" value="${esc(it.seq || '')}" title="${esc(it.seq || '')}" placeholder="5'→3' ${lenUnit} 序列" /></td><td><input type="number" min="1" class="ex-in ex-num" data-ri="${i}" data-k="seqLen" value="${esc(it.seqLen ?? '')}" placeholder="${lenUnit}" title="长度 (${lenUnit})" /></td>${renderStockCells(it, i)}${delTd}</tr>`;
    }).join('');
    const unitSeg = renderUnitSegHtml(tab === 'cas9' ? 'cas9' : 'oligo', '显示单位');
    const unitHint = (tab === 'sgrnas' && oligoNg) ? '<div class="muted-num" style="margin-top:6px;">提示：sgRNA 的 ng/µL 默认按合成全长 <strong>100 nt</strong>（约 32.4 kDa）换算，可在「全长(nt)」列修改；底层 RNP 配液比例不变。</div>' : ((tab === 'donors' && oligoNg) ? '<div class="muted-num" style="margin-top:6px;">提示：ssODN 粘贴 5\'→3\' 序列后自动按精确碱基分子量换算 ng/µL（未填序列时也可直接填 nt 长度估算）。</div>' : '');
    const footHtml = `${inv ? '<button class="btn btn-secondary" id="btnLibDeduct">确认扣减本次库存</button>' : ''}<button class="btn btn-primary" onclick="NeonApp.closeModal()">完成</button>`;
    openModal('共享试剂库（sgRNA / Donor / Cas9）',
      `<div class="reag-toolbar"><div class="tab-pills">${[['sgrnas', 'sgRNA'], ['donors', 'Donor'], ['cas9', 'Cas9']].map(([k, l]) => `<button class="tab-pill${tab === k ? ' active' : ''}" data-rtab="${k}">${l} (${store.reagents[k].length})</button>`).join('')}</div><div class="reag-toolbar-right">${unitSeg}<label style="font-size:12px;display:inline-flex;align-items:center;gap:4px;cursor:pointer;"><input type="checkbox" id="chkTrackInv" ${inv ? 'checked' : ''} /> 启用余量校验</label><input class="search-input" id="libSearch" value="${esc(libSearchTerm)}" placeholder="🔍 搜名称/基因/序列..." /><button class="btn btn-xs" id="btnCopyReagTable" title="复制当前试剂库表格，可直接粘贴到 Excel / Notion">📋 复制表格</button><button class="btn btn-primary btn-xs" id="btnAddReag">＋ 新增</button></div></div>
      <div class="table-wrap"><table class="batch-excel sticky-first"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>${unitHint}`, footHtml, 'reagent', (tab === 'cas9' && !inv) ? 'compact' : 'wide');
    const mb = document.getElementById('modalBody');
    const copyReagBtn = document.getElementById('btnCopyReagTable'); if (copyReagBtn) copyReagBtn.onclick = () => copyTableAsTsv(mb.querySelector('.batch-excel'), tab === 'sgrnas' ? 'sgRNA 试剂库' : tab === 'donors' ? 'Donor 试剂库' : 'Cas9 试剂库');
    mb.querySelectorAll('[data-rtab]').forEach(b => { b.onclick = () => { haptic('selection'); openReagentModal(b.dataset.rtab); }; });
    mb.querySelectorAll('[data-useg] button').forEach(b => { b.onclick = () => { const k = b.closest('[data-useg]').dataset.useg, v = b.dataset.uval; if (store.unitPrefs[k] === v) return; haptic('selection'); store.unitPrefs[k] = v; E.saveStore(store); renderAll(); openReagentModal(tab); if (k === 'oligo' && v === 'ng') showToast(tab === 'sgrnas' ? 'sgRNA 默认按 100 nt 换算，可在全长列调整' : 'ssODN 填序列后自动精确换算 ng/µL'); }; });
    mb.querySelectorAll('.batch-excel th[title]').forEach(th => { th.onclick = () => { if (th.closest('table')?._justResized) return; haptic('selection'); showToast(`【${th.textContent.trim()}】${th.getAttribute('title')}`); }; });
    initExcelColResize(mb.querySelector('.batch-excel'), 'reag_' + tab);
    document.getElementById('chkTrackInv').onchange = e => { haptic('selection'); state.config.trackInventory = e.target.checked; persist(true); openReagentModal(tab); };
    document.getElementById('libSearch').oninput = e => { libSearchTerm = e.target.value; openReagentModal(tab); const x = document.getElementById('libSearch'); if (x) { x.focus(); x.setSelectionRange(x.value.length, x.value.length); } };
    const ld = document.getElementById('btnLibDeduct'); if (ld) ld.onclick = openDeductModal;
    document.getElementById('btnAddReag').onclick = () => {
      haptic('light'); pushUndo();
      if (tab === 'cas9') store.reagents.cas9.push({ id: E.uid('cas9'), name: `Cas9-${list.length + 1}`, company: '', catalogNo: '', concMgMl: 10, mwKda: 161.3, glycerolPct: 50, remainingUl: '' });
      else if (tab === 'sgrnas') store.reagents.sgrnas.push({ id: E.uid('sg'), name: `sgRNA-${list.length + 1}`, volFor100uM: 7.5, altTarget_uM: 44, useStockMode: '100', synthLen: 100, remainingUl: '', targetGene: '', seq: '', ampliconTag: '', primerFName: '', primerF: '', primerRName: '', primerR: '', ampliconBp: '' });
      else store.reagents.donors.push({ id: E.uid('dn'), name: `Donor-${list.length + 1}`, type: 'ssODN', volFor100uM: 9.0, altTarget_uM: 72, useStockMode: '100', dsTotalNg: 1000, stockNgUl: 1000, dsTargetNg10: 500, seqLen: '', remainingUl: '', targetGene: '', seq: '' });
      persist(true); openReagentModal(tab);
    };
    mb.querySelectorAll('[data-rcas9um]').forEach(el => { el.onchange = () => { const c = list[Number(el.dataset.rcas9um)]; if (!c) return; pushUndo(); c.concMgMl = E.cas9UmToMg(Math.max(0.1, Number(el.value) || 62), c.mwKda); persist(true); openReagentModal(tab); }; });
    mb.querySelectorAll('[data-rfill]').forEach(b => { b.onclick = () => { const it = list[Number(b.dataset.rfill)]; if (!it) return; haptic('light'); pushUndo(); it.remainingUl = Number(it.volFor100uM) || ''; persist(true); openReagentModal(tab); showToast(`已填入起始库存 ${it.remainingUl} µL`); }; });
    mb.querySelectorAll('[data-ri]').forEach(el => {
      el.onchange = () => {
        const it = list[Number(el.dataset.ri)]; if (!it) return;
        const k = el.dataset.k;
        const primerKeys = ['primerFName', 'primerF', 'primerRName', 'primerR', 'ampliconBp'];
        pushUndo();
        let syncedCount = 0;
        if (tab === 'sgrnas' && k === 'ampliconTag') {
          const tag = String(el.value || '').trim().toUpperCase();
          it.ampliconTag = tag;
          if (tag) {
            const peer = list.find(x => x !== it && String(x.ampliconTag || '').trim().toUpperCase() === tag && primerKeys.some(pk => String(x[pk] || '').trim()));
            if (peer) {
              primerKeys.forEach(pk => {
                if (!String(it[pk] || '').trim() && String(peer[pk] || '').trim()) { it[pk] = peer[pk]; syncedCount++; }
              });
            }
          }
        } else {
          it[k] = el.type === 'number' ? (el.value === '' ? '' : Number(el.value)) : el.value;
          if (tab === 'donors' && k === 'seq') { const ln = E.cleanSeqLen(el.value); it.seqLen = ln > 0 ? ln : ''; }
          if (tab === 'sgrnas' && primerKeys.includes(k)) {
            const tag = String(it.ampliconTag || '').trim().toUpperCase();
            if (tag) {
              list.forEach(x => {
                if (x !== it && String(x.ampliconTag || '').trim().toUpperCase() === tag) { x[k] = it[k]; syncedCount++; }
              });
            }
          }
        }
        persist(true);
        if (syncedCount > 0) showToast(k === 'ampliconTag' ? `已自动带入 ${it.ampliconTag} 段引物信息` : `已同步更新同 ${it.ampliconTag} 段其余 ${syncedCount} 条 sgRNA 引物`);
        if (['type', 'remainingUl', 'volFor100uM', 'synthLen', 'seq', 'seqLen', 'mwKda', 'concMgMl', 'stockNgUl', 'ampliconTag'].includes(k) || syncedCount > 0) openReagentModal(tab);
      };
    });
    mb.querySelectorAll('[data-rdel]').forEach(b => {
      b.onclick = () => {
        const idx = Number(b.dataset.rdel), target = list[idx];
        if (!target || list.length <= 1) return;
        const refs = findReagentRefs(tab, target.id);
        if (!refs.length) {
          haptic('warn'); pushUndo(); list.splice(idx, 1); repairReferences(); persist(true); openReagentModal(tab); showToast(`已从试剂库删除 ${target.name}`, true);
          return;
        }
        haptic('warn');
        const refItems = refs.map(p => `<li><strong>${esc(p.projectName)}</strong>${p.id === state.id ? ' <span class="pill pill-blue">当前方案</span>' : ''}</li>`).join('');
        openModal(`试剂正在被使用：${target.name}`,
          `<div class="alert alert-warn" style="margin-bottom:10px;"><div><strong>跨方案防误删保护：</strong>「${esc(target.name)}」正被以下 ${refs.length} 个实验方案使用。若强行删除，这些方案中的对应样本会被自动替换为其他试剂。</div></div><ul style="margin:6px 0 0 18px;font-size:13px;line-height:1.7;">${refItems}</ul>`,
          `<button class="btn btn-danger-ghost" id="btnForceDelReag">仍要强制删除</button><button class="btn btn-primary" id="btnBackReag">返回试剂库</button>`,
          'reagent-guard', 'compact');
        document.getElementById('btnBackReag').onclick = () => openReagentModal(tab);
        document.getElementById('btnForceDelReag').onclick = () => {
          haptic('warn'); pushUndo(); list.splice(idx, 1); repairReferences(); persist(true); openReagentModal(tab); showToast(`已强制删除 ${target.name}（可撤销）`, true);
        };
      };
    });
  }// ==================== EXPORT, FEEDBACK, CHANGELOG & INIT ====================
  function openExportModal() {
    const canPickDir = typeof X.supportsDirPicker === 'function' && X.supportsDirPicker();
    const dirName = typeof X.getArchiveDirName === 'function' ? X.getArchiveDirName() : '';
    const iceCnt = (typeof E.countIceDetailsInProject === 'function' ? E.countIceDetailsInProject(state).sampleCount : 0) || 0;
    const dirBarHtml = canPickDir
      ? `<div class="export-dir-bar">
          <div style="display:flex;align-items:center;gap:6px;min-width:0;">
            <span>📂</span>
            <span style="font-size:12.5px;">归档保存目录：<strong>${esc(dirName || '浏览器默认下载文件夹')}</strong></span>
          </div>
          <div style="display:flex;gap:6px;flex-shrink:0;">
            <button class="btn btn-sm" id="xPickDir">${dirName ? '更换目录' : '选择本地归档文件夹'}</button>
            ${dirName ? '<button class="btn btn-sm" id="xClearDir">恢复默认下载</button>' : ''}
          </div>
        </div>`
      : `<div class="export-dir-bar" style="font-size:12px;color:var(--text-sub);">📂 当前浏览器不支持目录直写，文件将保存至默认下载文件夹（Chrome / Edge 支持指定项目归档目录）。</div>`;
    openModal('导出 / 打印中心',
      `${dirBarHtml}
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;">
        <div class="metric-tile"><div style="font-weight:700;margin-bottom:6px;">打印 / 报告</div><div style="display:flex;flex-direction:column;gap:6px;"><button class="btn btn-primary btn-sm" id="xFullPdf">完整操作单 (A4 打印 / PDF)</button><button class="btn btn-secondary btn-sm" id="xKeyPrint">单页关键参数汇总表 (打印/PDF)</button><button class="btn btn-sm" id="xIceHtml">📄 导出 ICE 交互报告 (.html)${iceCnt > 0 ? ` (${iceCnt})` : ''}</button></div></div>
        <div class="metric-tile"><div style="font-weight:700;margin-bottom:6px;">表格与文本</div><div style="display:flex;flex-direction:column;gap:6px;"><button class="btn btn-sm" id="xCopyKey">复制关键参数表 (贴 Excel/Notion)</button><button class="btn btn-sm" id="xKeyCsv">下载关键参数 CSV</button><button class="btn btn-sm" id="xFullCsv">下载完整配方 CSV</button><button class="btn btn-sm" id="xMd">下载 Markdown (.md)</button></div></div>
        <div class="metric-tile"><div style="font-weight:700;margin-bottom:6px;">孔板图与归档</div><div style="display:flex;flex-direction:column;gap:6px;"><button class="btn btn-primary btn-sm" id="xFullZip">📦 一键导出整套实验归档 (.zip)</button><button class="btn btn-sm" id="xSvg">下载孔板矢量图 (.svg)</button><button class="btn btn-sm" id="xPng">下载孔板高清图 (.png)</button><button class="btn btn-sm" id="xJson">导出当前方案 (.json)</button></div></div>
      </div>
      <div style="margin-top:10px;display:flex;gap:12px;flex-wrap:wrap;font-size:12px;">
        <label><input type="checkbox" id="mApp" ${exportModules.appendix ? 'checked' : ''} /> Markdown 含枪头复用附录</label>
        <label><input type="checkbox" id="mSup" ${exportModules.supplies ? 'checked' : ''} /> Markdown 含物资清单</label>
        <label><input type="checkbox" id="mJsonIce" ${exportModules.includeIceDetails !== false ? 'checked' : ''} /> JSON 含已存档 ICE 详情</label>
      </div>`, `<button class="btn" onclick="NeonApp.closeModal()">关闭</button>`);
    const btnPick = document.getElementById('xPickDir');
    if (btnPick) btnPick.onclick = async () => {
      const name = await X.pickArchiveDir();
      if (name) { openExportModal(); showToast(`已绑定归档目录「${name}」，后续导出将直接写入`); }
    };
    const btnClear = document.getElementById('xClearDir');
    if (btnClear) btnClear.onclick = async () => {
      await X.clearArchiveDir();
      openExportModal();
      showToast('已恢复为浏览器默认下载目录');
    };
    document.getElementById('mApp').onchange = e => { exportModules.appendix = e.target.checked; };
    document.getElementById('mSup').onchange = e => { exportModules.supplies = e.target.checked; };
    document.getElementById('mJsonIce').onchange = e => { exportModules.includeIceDetails = e.target.checked; };
    document.getElementById('xFullPdf').onclick = () => { closeModal(); goStep(4); window.removeEventListener('afterprint', () => {}); requestAnimationFrame(() => setTimeout(() => window.print(), 220)); };
    document.getElementById('xKeyPrint').onclick = () => { closeModal(); X.printKeySummary(state, plan, store); };
    document.getElementById('xIceHtml').onclick = async () => {
      if (!global.NeonIceViewer || typeof global.NeonIceViewer.buildProjectIceReportHtml !== 'function') { showToast('ICE 报告模块未就绪'); return; }
      const html = global.NeonIceViewer.buildProjectIceReportHtml(store, state, plan, E);
      const slug = (state.projectName || 'neon_rnp').replace(/[^\w\u4e00-\u9fa5-]+/g, '_');
      const fname = `${slug}_ice_report.html`;
      const res = await X.triggerDownload(fname, html, 'text/html;charset=utf-8');
      notifyExport(res, `已导出 ICE 交互报告 ${fname}`);
    };
    document.getElementById('xFullZip').onclick = async () => {
      const iceHtml = (global.NeonIceViewer && typeof global.NeonIceViewer.buildProjectIceReportHtml === 'function')
        ? global.NeonIceViewer.buildProjectIceReportHtml(store, state, plan, E) : '';
      const res = await X.downloadFullArchiveZip(store, state, plan, exportModules, getActiveTimeline(), iceHtml);
      notifyExport(res, '已导出整套实验归档 (.zip)');
    };
    document.getElementById('xCopyKey').onclick = async () => { const ok = await X.copyKeySummaryTable(state, plan); showToast(ok ? '已复制关键参数表' : '复制失败，请用 CSV'); };
    document.getElementById('xKeyCsv').onclick = () => Promise.resolve(X.downloadKeySummaryCsv(state, plan)).then(res => notifyExport(res, '已导出关键参数 CSV'));
    document.getElementById('xFullCsv').onclick = () => Promise.resolve(X.downloadFullCsv(state, plan, store)).then(res => notifyExport(res, '已导出完整配方 CSV'));
    document.getElementById('xMd').onclick = () => Promise.resolve(X.downloadMarkdown(store, state, plan, exportModules, getActiveTimeline())).then(res => notifyExport(res, '已导出 Markdown 文档'));
    document.getElementById('xSvg').onclick = () => Promise.resolve(X.downloadPlateSvg(state, plan, store)).then(res => notifyExport(res, '已导出孔板矢量图 SVG'));
    document.getElementById('xPng').onclick = () => X.downloadPlatePng(state, plan, res => notifyExport(res, '已导出 2× 高清孔板图 PNG'), store);
    document.getElementById('xJson').onclick = () => Promise.resolve(X.downloadProjectJson(store, state, { includeIceDetails: exportModules.includeIceDetails !== false })).then(res => notifyExport(res, exportModules.includeIceDetails !== false ? '已导出当前方案 JSON（含 ICE 详情）' : '已导出轻量方案 JSON（不含 ICE 详情）'));
  }

  function openFeedbackModal() {
    const initName = feedbackDraft ? feedbackDraft.name : (store.operatorName || '');
    const initMsg = feedbackDraft ? feedbackDraft.msg : '';
    const draftTip = initMsg ? '<div class="muted-num" style="margin-bottom:8px;color:var(--primary);">已恢复暂存草稿（刷新页面后自动清空）。</div>' : '';
    openModal('意见反馈', `${draftTip}<div class="form-grid" style="grid-template-columns:1fr;"><div class="field"><label>你的称呼（选填）</label><input class="input" id="fbName" value="${esc(initName)}" placeholder="自动带入操作者姓名" /></div><div class="field"><label>反馈 / 建议内容</label><textarea class="input" id="fbMsg" rows="4" placeholder="欢迎反馈 Bug、新细胞参数或功能建议...">${esc(initMsg)}</textarea></div></div><div class="muted-num" style="margin-top:6px;">仅发送上述留言与当前版本号（${APP_VERSION}），不会上传任何实验数据或序列。</div>`, `<button class="btn" onclick="NeonApp.closeModal()">取消</button><button class="btn btn-primary" id="btnSendFb">提交反馈</button>`, 'feedback');
    document.getElementById('btnSendFb').onclick = async () => {
      const msg = document.getElementById('fbMsg').value.trim(), nm = document.getElementById('fbName').value.trim();
      if (!msg) { haptic('warn'); showToast('请输入反馈内容'); return; }
      const btn = document.getElementById('btnSendFb'); btn.disabled = true; btn.textContent = '发送中...';
      try {
        const res = await fetch('https://api.web3forms.com/submit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ access_key: WEB3FORMS_KEY, subject: `Neon NxT ${APP_VERSION} Feedback`, name: nm || 'Anonymous', message: msg }) });
        if (res.ok) { feedbackDraft = null; haptic('success'); closeModal(true); showToast('感谢反馈，已发送！'); } else { throw new Error('fail'); }
      } catch (e) { btn.disabled = false; btn.textContent = '提交反馈'; haptic('warn'); showToast('发送失败，请检查网络'); }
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
    document.getElementById('btnThemeToggle').onclick = () => { haptic('selection'); store.theme = store.theme === 'dark' ? 'light' : 'dark'; applyTheme(); E.saveStore(store); };
    document.getElementById('btnQuickExport').onclick = openExportModal;
    document.getElementById('btnOpenData').onclick = openDataModal;
    document.getElementById('btnOpenFeedback').onclick = openFeedbackModal;
    const ffb = document.getElementById('btnFooterFeedback'); if (ffb) ffb.onclick = openFeedbackModal;
    const fcl = document.getElementById('btnFooterChangelog'); if (fcl) fcl.onclick = openChangelogModal;
    document.getElementById('btnResetDemo').onclick = () => { if (!confirm('确定恢复当前方案为默认 THP-1 示例？')) return; haptic('warn'); pushUndo(); const np = E.createDefaultProject('THP-1 RNP 电转方案', store.cells, store.reagents, store.operatorName || ''); const i = store.projects.findIndex(p => p.id === state.id); if (i >= 0) store.projects[i] = np; store.activeProjectId = np.id; persist(true); showToast('已恢复示例', true); };
    const ni = document.getElementById('projectNameInput'); ni.oninput = () => { state.projectName = ni.value; touchProjectMeta(); E.saveStore(store); renderProjectSelect(); };
    const oi = document.getElementById('operatorInput'); if (oi) oi.oninput = () => { store.operatorName = oi.value; if (state && oi.value.trim()) state.operatorName = oi.value.trim(); E.saveStore(store); };
    document.getElementById('btnCloseModal').onclick = () => closeModal();
    document.getElementById('modalBackdrop').onclick = e => { if (e.target.id === 'modalBackdrop') closeModal(); };
    document.getElementById('tocMobileFab').onclick = () => document.getElementById('protoToc').classList.toggle('open-overlay');
    const btt = document.getElementById('btnBackToTop'); btt.onclick = () => window.scrollTo({ top: 0, behavior: 'smooth' });
    window.addEventListener('scroll', () => { btt.classList.toggle('hidden', window.scrollY < 320); updateActiveToc(); }, { passive: true });
    window.addEventListener('resize', updateStepperIndicator, { passive: true });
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

  // Global Excel-like multi-cell drag-select (Delete/Backspace to clear, Cmd/Ctrl+C to copy) across all .batch-excel tables
  function initGlobalExcelGridSelection() {
    let activeTable = null;
    let dragging = false;
    let anchor = null;
    let focus = null;

    const getCoords = (td) => {
      const tr = td && td.closest('tr');
      const tbody = tr && tr.closest('tbody');
      if (!tbody) return null;
      const rows = Array.from(tbody.rows);
      const r = rows.indexOf(tr);
      const c = Array.from(tr.cells).indexOf(td);
      return (r >= 0 && c >= 0) ? { r, c, table: tbody.closest('table.batch-excel') } : null;
    };

    const clearSelection = () => {
      document.querySelectorAll('table.batch-excel td.ex-cell-sel').forEach(td => td.classList.remove('ex-cell-sel'));
      activeTable = null;
      anchor = null;
      focus = null;
    };

    const getSelectedCells = () => {
      if (!activeTable || !anchor || !focus) return [];
      const tbody = activeTable.querySelector('tbody');
      if (!tbody) return [];
      const r1 = Math.min(anchor.r, focus.r), r2 = Math.max(anchor.r, focus.r);
      const c1 = Math.min(anchor.c, focus.c), c2 = Math.max(anchor.c, focus.c);
      const cells = [];
      for (let r = r1; r <= r2; r++) {
        const row = tbody.rows[r];
        if (!row) continue;
        for (let c = c1; c <= c2; c++) {
          if (row.cells[c]) cells.push({ r, c, td: row.cells[c] });
        }
      }
      return cells;
    };

    const paintSelection = () => {
      document.querySelectorAll('table.batch-excel td.ex-cell-sel').forEach(td => td.classList.remove('ex-cell-sel'));
      getSelectedCells().forEach(x => x.td.classList.add('ex-cell-sel'));
    };

    document.addEventListener('mousedown', e => {
      if (e.button !== 0) return;
      const td = e.target.closest && e.target.closest('table.batch-excel tbody td');
      if (!td) {
        if (!e.target.closest || !e.target.closest('.toast')) clearSelection();
        return;
      }
      if (e.target.closest('button, a, input[type="checkbox"]')) return;
      const pos = getCoords(td);
      if (!pos || !pos.table) return;
      if (e.shiftKey && activeTable === pos.table && anchor) {
        e.preventDefault();
        focus = { r: pos.r, c: pos.c };
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        paintSelection();
        return;
      }
      activeTable = pos.table;
      anchor = { r: pos.r, c: pos.c };
      focus = { r: pos.r, c: pos.c };
      dragging = true;
      document.querySelectorAll('table.batch-excel td.ex-cell-sel').forEach(el => el.classList.remove('ex-cell-sel'));
    });

    document.addEventListener('mousemove', e => {
      if (!dragging || !activeTable || !anchor) return;
      const td = e.target.closest && e.target.closest('table.batch-excel tbody td');
      if (!td) return;
      const pos = getCoords(td);
      if (!pos || pos.table !== activeTable) return;
      if (pos.r !== focus.r || pos.c !== focus.c) {
        focus = { r: pos.r, c: pos.c };
        activeTable.classList.add('ex-dragging');
        if (document.activeElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) {
          document.activeElement.blur();
        }
        try { window.getSelection && window.getSelection().removeAllRanges(); } catch (err) {}
        paintSelection();
      }
    });

    document.addEventListener('mouseup', () => {
      if (!dragging) return;
      dragging = false;
      if (activeTable) activeTable.classList.remove('ex-dragging');
      if (anchor && focus && anchor.r === focus.r && anchor.c === focus.c) {
        clearSelection();
      }
    });

    document.addEventListener('keydown', e => {
      const sel = getSelectedCells();
      if (sel.length < 2) return;
      const ae = document.activeElement;
      if (ae && ['INPUT', 'TEXTAREA'].includes(ae.tagName)) return;

      if (e.key === 'Escape') {
        clearSelection();
        return;
      }

      if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault();
        pushUndo();
        let cleared = 0;
        sel.forEach(({ td }) => {
          const inp = td.querySelector('input:not([type="checkbox"]):not([disabled]):not([readonly])');
          if (inp && inp.value !== '') {
            inp.value = '';
            inp.dispatchEvent(new Event('change', { bubbles: true }));
            cleared++;
            return;
          }
          const selEl = td.querySelector('select:not([disabled])');
          if (selEl && selEl.value !== '') {
            const hasEmpty = Array.from(selEl.options).some(opt => opt.value === '');
            if (hasEmpty) {
              selEl.value = '';
              selEl.dispatchEvent(new Event('change', { bubbles: true }));
              cleared++;
            }
          }
        });
        if (cleared > 0) {
          haptic('warn');
          showToast(`已清空选中的 ${cleared} 个单元格`);
        }
        clearSelection();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        const r1 = Math.min(anchor.r, focus.r), r2 = Math.max(anchor.r, focus.r);
        const c1 = Math.min(anchor.c, focus.c), c2 = Math.max(anchor.c, focus.c);
        const tbody = activeTable.querySelector('tbody');
        const lines = [];
        for (let r = r1; r <= r2; r++) {
          const row = tbody.rows[r];
          if (!row) continue;
          const vals = [];
          for (let c = c1; c <= c2; c++) {
            const td = row.cells[c];
            if (!td) { vals.push(''); continue; }
            const inp = td.querySelector('input:not([type="checkbox"])');
            const selEl = td.querySelector('select');
            if (inp) vals.push(inp.value.trim());
            else if (selEl) vals.push(selEl.options[selEl.selectedIndex]?.textContent?.trim() || '');
            else vals.push(td.textContent.replace(/\s+/g, ' ').trim());
          }
          lines.push(vals.join('\t'));
        }
        const text = lines.join('\n');
        (async () => {
          try { await navigator.clipboard.writeText(text); } catch (err) {
            const ta = document.createElement('textarea');
            ta.value = text; ta.style.cssText = 'position:fixed;top:-9999px;opacity:0;';
            document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
          }
          haptic('success');
          showToast(`已复制选区 (${r2 - r1 + 1} 行 × ${c2 - c1 + 1} 列)`);
        })();
      }
    });
  }

  global.NeonApp = { closeModal, openExportModal, openChangelogModal, openFeedbackModal };
  document.addEventListener('DOMContentLoaded', () => {
    bindGlobalEvents(); initGlobalExcelGridSelection(); renderAll();
    if (typeof E.hydrateIceDetailsFromIdb === 'function') {
      E.hydrateIceDetailsFromIdb(store).then(res => { if (res && (res.hydrated || res.migrated)) renderAll(); });
    }
    if (typeof X.initArchiveDir === 'function') X.initArchiveDir();
    try { if (localStorage.getItem(SEEN_VER_KEY) !== APP_VERSION) { localStorage.setItem(SEEN_VER_KEY, APP_VERSION); openChangelogModal(); } } catch (e) {}
  });
})(window);
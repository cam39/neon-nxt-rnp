(function (global) {
  'use strict';

  const STORE_KEY = 'neon_nxt_crispr_store_v36';

  const BUFFER_GUIDES = {
    'Buffer R': { label: 'Neon™ NxT 重悬 R 缓冲液 (Buffer R)', desc: '推荐作为标准重悬缓冲液，适用于大多数细胞类型和载荷类型的温和电穿孔。', bullets: [] },
    'Buffer T': { label: 'Neon™ NxT 重悬 T 缓冲液 (Buffer T)', desc: '推荐用于以下情况：', bullets: ['1900 V 或以上的高电压方案', '难转染细胞类型，例如初始或静息 T 细胞 (naïve or resting T-cells)', '热敏感细胞类型', '大分子载荷转染'] },
    'GE Buffer': { label: 'Neon™ NxT 基因组编辑重悬缓冲液 (GE Buffer)', desc: '专为基因组编辑中的基因敲入 (knock-in, KI) 应用设计。', bullets: [] }
  };

  const OFFICIAL_CELL_PRESETS = [
    { id: 'thp1',      name: 'THP-1',              cellsPer10uL: 20, voltage: 1600, width: 10, pulses: 3, presetCode: '#24', initConcM: 1.0, source: '官方 RNP (Table 3)', note: '备选 #5 (1700V/20ms/1p)' },
    { id: 'primary_t', name: 'Primary T cells',    cellsPer10uL: 20, voltage: 1600, width: 10, pulses: 3, presetCode: '#24', initConcM: 1.0, source: '官方 RNP (Table 3)', note: '静息 T 细胞推荐 Buffer T' },
    { id: 'jurkat',    name: 'Jurkat',             cellsPer10uL: 20, voltage: 1700, width: 20, pulses: 1, presetCode: '#5',  initConcM: 1.0, source: '官方 RNP (Table 3)', note: '' },
    { id: 'k562',      name: 'K562',               cellsPer10uL: 20, voltage: 1400, width: 10, pulses: 3, presetCode: '#22', initConcM: 1.0, source: '官方 RNP (Table 3)', note: '备选 #5 (1700V/20ms/1p)' },
    { id: 'sc1',       name: 'SC-1',               cellsPer10uL: 20, voltage: 950,  width: 30, pulses: 2, presetCode: '#18', initConcM: 1.0, source: '官方 RNP (Table 3)', note: '' },
    { id: 'raji',      name: 'Raji',               cellsPer10uL: 20, voltage: 1600, width: 10, pulses: 3, presetCode: '#24', initConcM: 1.0, source: '官方 RNP (Table 3)', note: '' },
    { id: 'nk92',      name: 'NK-92',              cellsPer10uL: 20, voltage: 1400, width: 10, pulses: 3, presetCode: '#22', initConcM: 1.0, source: '官方 RNP (Table 3)', note: '' },
    { id: 'cd34',      name: 'CD34+ (脐血)',       cellsPer10uL: 20, voltage: 1100, width: 20, pulses: 2, presetCode: '#13', initConcM: 1.0, source: '官方 RNP (Table 3)', note: '人脐血 CD34+' },
    { id: 'hek293',    name: 'HEK293',             cellsPer10uL: 15, voltage: 1150, width: 20, pulses: 2, presetCode: 'Custom', initConcM: 1.0, source: '官方 RNP Guide', note: '' },
    { id: 'u2os',      name: 'U2OS',               cellsPer10uL: 15, voltage: 1400, width: 15, pulses: 4, presetCode: 'Custom', initConcM: 1.0, source: '官方 RNP Guide', note: '' },
    { id: 'a549',      name: 'A549',               cellsPer10uL: 12, voltage: 1200, width: 20, pulses: 4, presetCode: 'Custom', initConcM: 1.0, source: '官方 RNP Guide', note: '' },
    { id: 'ipsc_e8',   name: 'iPSC (Essential 8)', cellsPer10uL: 8,  voltage: 1200, width: 20, pulses: 2, presetCode: '#14', initConcM: 1.0, source: '官方 RNP Guide', note: '复苏建议加 ROCKi' },
    { id: 'ipsc_sf',   name: 'iPSC (StemFlex)',    cellsPer10uL: 8,  voltage: 1200, width: 30, pulses: 1, presetCode: '#7',  initConcM: 1.0, source: '官方 RNP Guide', note: '' },
    { id: 'hepg2',     name: 'HepG2',              cellsPer10uL: 12, voltage: 1300, width: 30, pulses: 1, presetCode: '#8',  initConcM: 1.0, source: '官方 RNP Guide', note: '' },
    { id: 'n2a',       name: 'N2A',                cellsPer10uL: 10, voltage: 1400, width: 30, pulses: 1, presetCode: '#9',  initConcM: 1.0, source: '官方 RNP Guide', note: '' },
    { id: 'hela',      name: 'HeLa',               cellsPer10uL: 10, voltage: 1005, width: 35, pulses: 2, presetCode: 'Neon', initConcM: 1.0, source: '官方 Neon 通用', note: '高频贴壁细胞' },
    { id: 'hct116',    name: 'HCT116',             cellsPer10uL: 15, voltage: 1130, width: 30, pulses: 2, presetCode: 'Neon', initConcM: 1.0, source: '官方 Neon 通用', note: '' },
    { id: 'mcf7',      name: 'MCF-7',              cellsPer10uL: 10, voltage: 1100, width: 30, pulses: 2, presetCode: 'Neon', initConcM: 1.0, source: '官方 Neon 通用', note: '' },
    { id: 'raw2647',   name: 'RAW 264.7',          cellsPer10uL: 20, voltage: 1680, width: 20, pulses: 1, presetCode: 'Neon', initConcM: 1.0, source: '官方 Neon 通用', note: '小鼠巨噬细胞系' },
    { id: 'bmdm',      name: 'BMDM (小鼠原代)',    cellsPer10uL: 20, voltage: 1680, width: 20, pulses: 1, presetCode: 'Lit',  initConcM: 1.0, source: '文献常用 RNP', note: '备选 1720V/10ms/2p' },
    { id: 'hl60',      name: 'HL-60',              cellsPer10uL: 20, voltage: 1350, width: 35, pulses: 1, presetCode: 'Neon', initConcM: 1.0, source: '官方 Neon 通用', note: '' },
    { id: 'chok1',     name: 'CHO-K1',             cellsPer10uL: 10, voltage: 1700, width: 20, pulses: 1, presetCode: 'Neon', initConcM: 1.0, source: '官方 Neon 通用', note: '' },
    { id: 'nih3t3',    name: 'NIH 3T3',            cellsPer10uL: 10, voltage: 1400, width: 20, pulses: 2, presetCode: 'Neon', initConcM: 1.0, source: '官方 Neon 通用', note: '' },
    { id: 'huvec',     name: 'HUVEC',              cellsPer10uL: 10, voltage: 1350, width: 30, pulses: 1, presetCode: 'Neon', initConcM: 1.0, source: '官方 Neon 通用', note: '人脐静脉内皮细胞' }
  ];

  const OFFICIAL_TROUBLESHOOTING = [
    { issue: '电转时出现电弧 / 冒火花 (Arcing)', cause: '枪头内混入气泡；电压过高或样品含过多盐离子/甘油；使用了磨损或超次复用枪头。', action: '配 12 µL 吸 10 µL 避免气泡；确认 Cas9 为 5–10 mg/mL；立即丢弃电弧枪头；≥1900 V 改用 Buffer T。' },
    { issue: '细胞活率偏低 (Low Viability)', cause: '电压/脉宽过高；细胞密度不当；在重悬液中浸泡 >15–30 min；0h 含双抗；电转后吹打或培养基未预热；支原体污染。', action: '优化电压/脉宽；对数生长期（活率 >90%）；15 min 内完成电转；前 4–6 h 无双抗；电转后严禁吹打。' },
    { issue: '编辑效率低 (Low Efficiency)', cause: '代次过高/状态差；PBS 未洗净血清（RNase 降解 sgRNA）；RNP 比例偏离；参数未优化；缓冲液未匹配（KI 未用 GE / 难转染未试 Buffer T）。', action: '低代次健康细胞；无钙镁 PBS 洗净吸干；确认 sgRNA:Cas9 ≈ 1.2:1 并室温孵育 10–20 min；摸索电压梯度；更换新枪头与 E10/E100。' },
    { issue: '报错「Connection Error」或无脉冲', cause: '电转管内 E10/E100 Buffer 不足 2 mL；管未插到底听到咔哒声；活塞锁扣未咬合枪头；电极接触不良。', action: '加满 2 mL E10/E100 Buffer；重新拔插电转管与枪头直至底座指示灯就位；勿用 PBS/水替代电解液。' },
    { issue: '吸液出现气泡或滴漏', cause: '枪头未锁紧；细胞悬液过于粘稠；Aspirate 吸液过快；复用老化枪头。', action: '更换全新 ClipTip 枪头并按紧活塞锁扣；缓慢吸液；严禁高压灭菌。' },
    { issue: 'KO 高但 KI 效率低', cause: 'NHEJ 占主导；未用 GE Buffer；Donor 未加 PAM 沉默突变或同源臂偏短。', action: 'KI 优先用 GE Buffer；复苏期加 NHEJ 抑制剂（如 2 µM M3814，24 h 后换液）；核对沉默突变并摸 Donor 浓度梯度。' }
  ];

  const ADDITIVE_PRESETS = {
    none:   { name: '无额外添加剂',              stock_mM: 10,   final_uM: 0, washout_h: 24 },
    m3814:  { name: 'M3814 (Nedisertib)',        stock_mM: 10,   final_uM: 2, washout_h: 24 },
    hdr_v2: { name: 'IDT Alt-R HDR Enhancer V2', stock_mM: 0.69, final_uM: 1, washout_h: 24 },
    custom: { name: '自定义小分子添加剂',        stock_mM: 10,   final_uM: 1, washout_h: 24 }
  };

  const PLATE_FORMATS = {
    6:  { rows: 2, cols: 3,  defaultVol: 2000 },
    12: { rows: 3, cols: 4,  defaultVol: 1000 },
    24: { rows: 4, cols: 6,  defaultVol: 500 },
    48: { rows: 6, cols: 8,  defaultVol: 300 },
    96: { rows: 8, cols: 12, defaultVol: 150 }
  };

  const CB_PALETTE = [
    { bg: '#dceeff', border: '#0072b2', text: '#003e63' },
    { bg: '#fde9d4', border: '#e69f00', text: '#6e4700' },
    { bg: '#d6f5ec', border: '#009e73', text: '#004d38' },
    { bg: '#f9dff0', border: '#cc79a7', text: '#6b254d' },
    { bg: '#ede9fe', border: '#7c3aed', text: '#4c1d95' },
    { bg: '#ffe4e6', border: '#e11d48', text: '#881337' },
    { bg: '#fef9c3', border: '#ca8a04', text: '#713f12' },
    { bg: '#e2e8f0', border: '#475569', text: '#1e293b' }
  ];
  const UNTREATED_STYLE = { bg: '#f4f6f9', border: '#cbd5e1', text: '#64748b' };
  const CONC_ANCHORS = [1, 2, 5, 10, 12.5, 15];

  const round = (v, d = 2) => { if (!Number.isFinite(v)) return 0; const f = Math.pow(10, d); return Math.round(v * f) / f; };
  const cas9MgToUm = (mg, mw = 161.3) => (!mg || !mw) ? 0 : (Number(mg) * 1000) / Number(mw);
  const cas9UmToMg = (um, mw = 161.3) => (!um || !mw) ? 0 : round((Number(um) * Number(mw)) / 1000, 3);
  const cleanSeqLen = seq => String(seq || '').replace(/[^ACGTUacgtu]/g, '').length;
  function calcSsDnaMwKda(seq, manualLen) {
    const s = String(seq || '').toUpperCase().replace(/[^ACGTU]/g, '');
    if (s.length > 0) {
      let w = 0;
      for (let i = 0; i < s.length; i++) { const ch = s[i]; w += ch === 'A' ? 313.2 : ch === 'T' ? 304.2 : ch === 'U' ? 290.2 : ch === 'C' ? 289.2 : 329.2; }
      return Math.max(0, (w - 61.96) / 1000);
    }
    const n = Number(manualLen) || 0;
    return n > 0 ? Math.max(0, (n * 308.9 - 61.96) / 1000) : 0;
  }
  const calcSgRnaMwKda = (synthLen = 100) => (Math.max(20, Number(synthLen) || 100) * 324.0) / 1000;
  const oligoUmToNgUl = (um, mwKda) => (!um || !mwKda) ? 0 : round(Number(um) * Number(mwKda), 1);
  const getActiveOligoConc = it => (!it) ? 100 : (it.useStockMode === 'alt' && Number(it.altTarget_uM) > 0 ? Number(it.altTarget_uM) : 100);
  const calcReconstituteVol = (v100, tgt) => { const v = Number(v100) || 0, t = Number(tgt) || 100; return (v > 0 && t > 0) ? round((v * 100) / t, 2) : 0; };
  const calcDsReconstituteVol = (totalNg, concNgUl) => { const n = Number(totalNg) || 0, c = Number(concNgUl) || 0; return (n > 0 && c > 0) ? round(n / c, 2) : 0; };
  const uid = p => `${p}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const findById = (list, id) => (list || []).find(x => x.id === id) || (list && list[0]) || null;

  function buildLookupText(totalM) {
    return CONC_ANCHORS.map(c => {
      const ml = totalM / c;
      return `${c}→${ml >= 1 ? round(ml, 2) + 'mL' : Math.round(ml * 1000) + 'µL'}`;
    }).join(' · ');
  }

  function createDefaultReagents() {
    return {
      cas9: [{ id: 'cas9_1', name: 'Cas9', company: 'IDT', catalogNo: '1081060', concMgMl: 10, mwKda: 161.3, glycerolPct: 50, remainingUl: '' }],
      sgrnas: [{ id: 'sg_1', name: 'sgRNA-1', volFor100uM: 7.5, altTarget_uM: 44, useStockMode: '100', synthLen: 100, remainingUl: '', targetGene: '', seq: '', ampliconTag: '', primerFName: '', primerF: '', primerRName: '', primerR: '', ampliconBp: '' }],
      donors: [{ id: 'dn_1', name: 'Donor-1', type: 'ssODN', volFor100uM: 9.0, altTarget_uM: 72, useStockMode: '100', dsTotalNg: 1000, stockNgUl: 1000, dsTargetNg10: 500, seqLen: '', remainingUl: '', targetGene: '', seq: '' }]
    };
  }

  function makeSample(ov = {}, cell = OFFICIAL_CELL_PRESETS[0], defaultDonorFinal = 3) {
    const et = ov.editType === 'HDR' ? 'KI' : (ov.editType || 'KO');
    return {
      id: ov.id || uid('smp'),
      label: ov.label || `${cell.name}${ov.subline ? ' ' + ov.subline : ''} #1`,
      customLabel: !!ov.customLabel, cellId: ov.cellId || cell.id, subline: (ov.subline || '').trim(),
      editType: et, buffer: ov.buffer || (et === 'KI' ? 'GE Buffer' : 'Buffer R'), bufferManual: !!ov.bufferManual,
      voltage: ov.voltage ?? cell.voltage, width: ov.width ?? cell.width, pulses: ov.pulses ?? cell.pulses,
      cellsPer10uL: ov.cellsPer10uL ?? cell.cellsPer10uL,
      cas9Id: ov.cas9Id || 'cas9_1', sgrnaId: ov.sgrnaId || 'sg_1', donorId: ov.donorId || 'dn_1',
      donorFinal_uM: (ov.donorFinal_uM !== undefined && ov.donorFinal_uM !== '') ? Number(ov.donorFinal_uM) : defaultDonorFinal,
      rnpScale: ov.rnpScale ?? 1, replicates: ov.replicates || 1, note: ov.note || ''
    };
  }

  function createDefaultProject(name = 'THP-1 RNP 电转方案', sharedCells, sharedReagents, operatorName = '') {
    const c0 = (sharedCells && sharedCells[0]) || OFFICIAL_CELL_PRESETS[0], r = sharedReagents || createDefaultReagents();
    const today = new Date().toISOString().slice(0, 10);
    return {
      id: uid('proj'), version: 42, projectName: name, operatorName: operatorName || '', createdAt: today, updatedAt: today, activeStep: 1, viewMode: 'cards', benchMode: false,
      config: {
        tipSize: 10, mixTubeType: '0.6 mL EP 管', tubeSplitMode: 'strict', mergeRnpDonorMix: true,
        cas9Final_uM: 1.55, sgFinal_uM: 1.83, donorFinal_uM: 3.0,
        mixExtraRxn: 0.1, cellExtraRxn: 0.2, tubeBufferVol_mL: 2, tubeMaxUses: 12, minPerRxn: 1.5, trackInventory: false,
        additiveId: 'none', additiveName: 'M3814 (Nedisertib)', additiveStock_mM: 10, additiveFinal_uM: 2, additiveWashout_h: 24, antibioticTiming: 'delayed_4_6h'
      },
      samples: [makeSample({ id: 'smp_1', label: `${c0.name} #1`, editType: 'KO', cas9Id: r.cas9[0]?.id, sgrnaId: r.sgrnas[0]?.id, donorId: r.donors[0]?.id }, c0, 3)],
      runOrderIds: [], sublineConcs: {},
      plate: { format: 12, wellVol_uL: 1000, plateCount: 1, plateNames: ['板 1'], colorBy: 'combo', includeUntreated: true, syncWithOrder: true, fillDir: 'row', printFormulaMode: true, assignments: {}, customLayout: false },
      protocol: { checks: {}, customNotes: {}, customTimeline: [], timelineCustom: false },
      outcomes: {},
      analysis: { defaultCtrlFile: '', fileMap: {}, groupData: {}, groupOutcomes: {}, groupDetails: {}, activeGroup: '', matchMode: 'smart', autoTrimDonor: true, donorTrim5: 0, donorTrim3: 0 },
      lastDeductedAt: '', usageHistory: []
    };
  }

  function normalizeReagents(raw) {
    const def = createDefaultReagents(), r = { ...def, ...(raw || {}) };
    r.cas9 = (r.cas9 || def.cas9).map(c => ({ company: 'IDT', catalogNo: '', remainingUl: '', ...c }));
    r.sgrnas = (r.sgrnas || def.sgrnas).map(g => ({ altTarget_uM: 44, useStockMode: '100', synthLen: 100, remainingUl: '', targetGene: '', seq: '', ampliconTag: '', primerFName: '', primerF: '', primerRName: '', primerR: '', ampliconBp: '', ...g }));
    r.donors = (r.donors || def.donors).map(d => {
      const m = { type: 'ssODN', volFor100uM: 9.0, altTarget_uM: 72, useStockMode: '100', dsTotalNg: 1000, stockNgUl: 1000, dsTargetNg10: 500, seqLen: '', remainingUl: '', targetGene: '', seq: '', ...d };
      if ((m.seqLen === '' || m.seqLen == null) && m.seq) { const ln = cleanSeqLen(m.seq); if (ln > 0) m.seqLen = ln; }
      return m;
    });
    return r;
  }

  function normalizeProject(raw, cells, reagents) {
    const def = createDefaultProject(raw?.projectName || 'THP-1 RNP 电转方案', cells, reagents);
    const p = {
      ...def, ...(raw || {}),
      operatorName: typeof raw?.operatorName === 'string' ? raw.operatorName : '',
      createdAt: raw?.createdAt || '',
      updatedAt: raw?.updatedAt || raw?.createdAt || '',
      lastDeductedAt: raw?.lastDeductedAt || '',
      config: { ...def.config, ...(raw?.config || {}) },
      plate: { ...def.plate, ...(raw?.plate || {}) },
      protocol: { ...def.protocol, ...(raw?.protocol || {}) },
      outcomes: { ...(raw?.outcomes || {}) },
      analysis: { ...def.analysis, ...(raw?.analysis || {}), fileMap: { ...(raw?.analysis?.fileMap || {}) }, groupData: { ...(raw?.analysis?.groupData || {}) }, groupOutcomes: { ...(raw?.analysis?.groupOutcomes || {}) }, groupDetails: { ...(raw?.analysis?.groupDetails || {}) } },
      sublineConcs: { ...(raw?.sublineConcs || {}) },
      runOrderIds: Array.isArray(raw?.runOrderIds) ? raw.runOrderIds : []
    };
    if (p.config.mergeRnpDonorMix === undefined) p.config.mergeRnpDonorMix = true;
    if (!Array.isArray(p.plate.plateNames)) p.plate.plateNames = ['板 1'];
    if (p.plate.printFormulaMode === undefined) p.plate.printFormulaMode = true;
    if (!Array.isArray(p.protocol.customTimeline)) p.protocol.customTimeline = [];
    p.protocol.timelineCustom = !!p.protocol.timelineCustom;
    p.samples = (p.samples || def.samples).map(s => makeSample(s, findById(cells, s.cellId) || cells[0], p.config.donorFinal_uM));
    return p;
  }

  function loadStore() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.projects) && parsed.projects.length) {
          const cells = (parsed.cells && parsed.cells.length) ? parsed.cells : JSON.parse(JSON.stringify(OFFICIAL_CELL_PRESETS));
          const reagents = normalizeReagents(parsed.reagents);
          const projects = parsed.projects.map(p => normalizeProject(p, cells, reagents));
          const activeProjectId = projects.some(x => x.id === parsed.activeProjectId) ? parsed.activeProjectId : projects[0].id;
          const unitPrefs = { cas9: parsed.unitPrefs?.cas9 === 'uM' ? 'uM' : 'mg', oligo: parsed.unitPrefs?.oligo === 'ng' ? 'ng' : 'uM' };
          return { version: 44, theme: parsed.theme || 'light', operatorName: typeof parsed.operatorName === 'string' ? parsed.operatorName : '', unitPrefs, activeProjectId, cells, reagents, projects };
        }
      }
    } catch (e) {}
    const cells = JSON.parse(JSON.stringify(OFFICIAL_CELL_PRESETS)), reagents = createDefaultReagents();
    const first = createDefaultProject('THP-1 RNP 电转方案', cells, reagents);
    return { version: 44, theme: 'light', operatorName: '', unitPrefs: { cas9: 'mg', oligo: 'uM' }, activeProjectId: first.id, cells, reagents, projects: [first] };
  }

  // ==================== HYBRID STORAGE: localStorage (lightweight) + IndexedDB (heavy ICE 4-Tab & dir handles) ====================
  const IDB_NAME = 'neon_nxt_rnp_idb_v1';
  const IDB_VER = 1;
  let _idbPromise = null;

  function openIdb() {
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    if (_idbPromise) return _idbPromise;
    _idbPromise = new Promise(resolve => {
      try {
        const req = indexedDB.open(IDB_NAME, IDB_VER);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('ice_details')) db.createObjectStore('ice_details');
          if (!db.objectStoreNames.contains('handles')) db.createObjectStore('handles');
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch (e) { resolve(null); }
    });
    return _idbPromise;
  }

  async function idbGet(storeName, key) {
    const db = await openIdb(); if (!db) return null;
    return new Promise(resolve => {
      try {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).get(key);
        req.onsuccess = () => resolve(req.result ?? null);
        req.onerror = () => resolve(null);
      } catch (e) { resolve(null); }
    });
  }

  async function idbPut(storeName, key, val) {
    const db = await openIdb(); if (!db) return false;
    return new Promise(resolve => {
      try {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).put(val, key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (e) { resolve(false); }
    });
  }

  async function idbDelete(storeName, key) {
    const db = await openIdb(); if (!db) return false;
    return new Promise(resolve => {
      try {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).delete(key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (e) { resolve(false); }
    });
  }

  function hasNonEmptyGroupDetails(gd) {
    if (!gd || typeof gd !== 'object') return false;
    return Object.values(gd).some(grp => grp && typeof grp === 'object' && Object.keys(grp).length > 0);
  }

  function countIceDetailsInProject(project) {
    const gd = project?.analysis?.groupDetails;
    if (!hasNonEmptyGroupDetails(gd)) return { sampleCount: 0, approxBytes: 0 };
    const seen = new Set();
    Object.values(gd).forEach(grp => {
      if (grp && typeof grp === 'object') Object.keys(grp).forEach(id => { if (grp[id]) seen.add(id); });
    });
    let approxBytes = 0;
    try { approxBytes = new Blob([JSON.stringify(gd)]).size; } catch (e) { approxBytes = JSON.stringify(gd).length; }
    return { sampleCount: seen.size, approxBytes };
  }

  function getStorageStats(store) {
    let lsBytes = 0;
    try { const raw = localStorage.getItem(STORE_KEY) || ''; lsBytes = new Blob([raw]).size; } catch (e) {}
    let idbBytes = 0, totalDetailSamples = 0;
    const perProject = {};
    (store?.projects || []).forEach(p => {
      const c = countIceDetailsInProject(p);
      idbBytes += c.approxBytes;
      totalDetailSamples += c.sampleCount;
      perProject[p.id] = c;
    });
    return { lsBytes, idbBytes, totalDetailSamples, perProject };
  }

  function saveStore(store) {
    const lite = {
      ...store,
      version: 44,
      projects: (store.projects || []).map(p => ({
        ...p,
        analysis: p.analysis ? { ...p.analysis, groupDetails: {} } : p.analysis
      }))
    };
    let ok = true;
    try { localStorage.setItem(STORE_KEY, JSON.stringify(lite)); } catch (e) { ok = false; }
    (store.projects || []).forEach(p => {
      const gd = p.analysis?.groupDetails;
      if (hasNonEmptyGroupDetails(gd)) idbPut('ice_details', p.id, gd);
      else idbDelete('ice_details', p.id);
    });
    return { ok };
  }

  async function hydrateIceDetailsFromIdb(store) {
    let hydrated = false, migrated = false;
    for (const p of (store.projects || [])) {
      if (!p.analysis) p.analysis = {};
      if (hasNonEmptyGroupDetails(p.analysis.groupDetails)) {
        await idbPut('ice_details', p.id, p.analysis.groupDetails);
        migrated = true;
      } else {
        const saved = await idbGet('ice_details', p.id);
        if (hasNonEmptyGroupDetails(saved)) {
          p.analysis.groupDetails = saved;
          hydrated = true;
        }
      }
    }
    if (migrated) saveStore(store);
    return { hydrated, migrated };
  }

  async function clearProjectIceDetails(store, projectId) {
    const p = (store.projects || []).find(x => x.id === projectId);
    if (!p) return false;
    if (p.analysis) p.analysis.groupDetails = {};
    await idbDelete('ice_details', projectId);
    saveStore(store);
    return true;
  }
  function getActiveProject(store) { return store.projects.find(p => p.id === store.activeProjectId) || store.projects[0]; }

  function computePlan(store, project) {
    const cfg = project.config, cells = store.cells, reagents = store.reagents;
    const tipFactor = Number(cfg.tipSize) === 100 ? 10 : 1, rxnTotalUl = 12 * tipFactor, aspirateUl = 10 * tipFactor;
    const eBufferName = tipFactor === 10 ? 'E100 Buffer' : 'E10 Buffer';
    const baseCas9Final = Math.max(0.1, Number(cfg.cas9Final_uM) || 1.55), baseSgFinal = Math.max(0.1, Number(cfg.sgFinal_uM) || 1.83);
    const mixExtra = Math.max(0, Number(cfg.mixExtraRxn) || 0), cellExtra = Math.max(0, Number(cfg.cellExtraRxn) || 0);
    const mergeRnpDonorMix = cfg.mergeRnpDonorMix !== false;

    const bufRank = { 'Buffer R': 0, 'GE Buffer': 1, 'Buffer T': 2 };
    const sgRank = new Map(reagents.sgrnas.map((g, i) => [g.id, i]));
    const dnRank = new Map(reagents.donors.map((d, i) => [d.id, i]));
    const subFirstRank = new Map();

    const rawRxns = [];
    (project.samples || []).forEach((smp, idx) => {
      const reps = Math.max(1, parseInt(smp.replicates, 10) || 1);
      const cell = findById(cells, smp.cellId), cas9 = findById(reagents.cas9, smp.cas9Id);
      const sg = findById(reagents.sgrnas, smp.sgrnaId), donor = smp.editType === 'KI' ? findById(reagents.donors, smp.donorId) : null;
      const subline = (smp.subline || '').trim(), cellId = cell ? cell.id : '';
      const cellSubKey = subline ? `${cellId}__${subline}` : cellId;
      if (!subFirstRank.has(cellSubKey)) subFirstRank.set(cellSubKey, subFirstRank.size);
      const cellDisplay = cell ? (subline ? `${cell.name} ${subline}` : cell.name) : '细胞';
      const voltage = Number(smp.voltage) || (cell ? cell.voltage : 1600), width = Number(smp.width) || (cell ? cell.width : 10), pulses = Number(smp.pulses) || (cell ? cell.pulses : 3);
      const cellsPer10uL = Number(smp.cellsPer10uL) || (cell ? cell.cellsPer10uL : 20), rnpScale = Number(smp.rnpScale) > 0 ? Number(smp.rnpScale) : 1;
      const donorFinal_uM = smp.editType === 'KI' ? (Number(smp.donorFinal_uM) > 0 ? Number(smp.donorFinal_uM) : Number(cfg.donorFinal_uM) || 3) : 0;
      const buffer = smp.buffer || (smp.editType === 'KI' ? 'GE Buffer' : 'Buffer R');
      for (let r = 1; r <= reps; r++) {
        rawRxns.push({
          rxnId: `${smp.id}_r${r}`, sampleId: smp.id, sampleIndex: idx + 1, label: reps > 1 ? `${smp.label} (${r})` : smp.label,
          cellId, subline, cellSubKey, cellName: cell ? cell.name : '细胞', cellDisplay, editType: smp.editType, buffer,
          cas9Id: cas9 ? cas9.id : '', cas9Name: cas9 ? cas9.name : 'Cas9', sgrnaId: sg ? sg.id : '', sgrnaName: sg ? sg.name : 'sgRNA',
          donorId: donor ? donor.id : '', donorName: donor ? donor.name : '-', donorType: donor ? donor.type : 'none',
          dsTargetNg: donor && donor.type === 'dsDNA' ? (Number(donor.dsTargetNg10) || 500) * tipFactor : 0,
          voltage, width, pulses, paramsText: `${voltage}V/${width}ms/${pulses}p`, cellsPer10uL, rnpScale,
          cas9Final_uM: round(baseCas9Final * rnpScale, 2), sgFinal_uM: round(baseSgFinal * rnpScale, 2), donorFinal_uM, note: smp.note || '',
          comboKey: `${cell ? cell.name : ''}|${smp.editType}|${buffer}|${sg ? sg.name : ''}|${donor ? donor.name : ''}|${voltage}-${width}-${pulses}|${cellsPer10uL}|${donorFinal_uM}`
        });
      }
    });

    const defaultSorted = [...rawRxns].sort((a, b) => {
      const br = (bufRank[a.buffer] ?? 9) - (bufRank[b.buffer] ?? 9); if (br !== 0) return br;
      const sr = (sgRank.get(a.sgrnaId) ?? 999) - (sgRank.get(b.sgrnaId) ?? 999); if (sr !== 0) return sr;
      if (a.editType !== b.editType) return a.editType === 'KO' ? -1 : 1;
      const dr = (dnRank.get(a.donorId) ?? 999) - (dnRank.get(b.donorId) ?? 999); if (dr !== 0) return dr;
      const cr = (subFirstRank.get(a.cellSubKey) ?? 999) - (subFirstRank.get(b.cellSubKey) ?? 999); if (cr !== 0) return cr;
      return a.sampleIndex - b.sampleIndex;
    });
    let sortedRxns = defaultSorted;
    if (Array.isArray(project.runOrderIds) && project.runOrderIds.length > 0) {
      const rank = new Map(project.runOrderIds.map((id, i) => [id, i]));
      sortedRxns = [...defaultSorted].sort((a, b) => (rank.has(a.rxnId) ? rank.get(a.rxnId) : 99999) - (rank.has(b.rxnId) ? rank.get(b.rxnId) : 99999));
    }

    const isStrictTube = (cfg.tubeSplitMode || 'strict') !== 'save', tubeMap = new Map();
    sortedRxns.forEach((rxn, i) => {
      rxn.runOrder = i + 1;
      const pKey = `${rxn.buffer}__${rxn.sgrnaId}__${rxn.editType === 'KI' ? rxn.donorId : 'KO'}`;
      const gKey = isStrictTube ? `${rxn.cellSubKey}__${pKey}` : pKey;
      if (!tubeMap.has(gKey)) tubeMap.set(gKey, { key: gKey, tubeIndex: tubeMap.size + 1, cellDisplay: rxn.cellDisplay, buffer: rxn.buffer, sgrnaName: rxn.sgrnaName, donorName: rxn.donorName, editType: rxn.editType, rxns: [] });
      tubeMap.get(gKey).rxns.push(rxn); rxn.tubeIndex = tubeMap.get(gKey).tubeIndex;
    });
    const tubes = Array.from(tubeMap.values()).map(t => ({ ...t, rxnCount: t.rxns.length, eBufferVol_mL: Number(cfg.tubeBufferVol_mL) || 2, exceedsLimit: t.rxns.length > (Number(cfg.tubeMaxUses) || 12) }));

    sortedRxns.forEach(rxn => {
      if (rxn.editType !== 'KI' || !rxn.donorId) { rxn.donorVolUl = 0; return; }
      const dn = findById(reagents.donors, rxn.donorId); if (!dn) { rxn.donorVolUl = 0; return; }
      rxn.donorVolUl = dn.type === 'dsDNA' ? round(rxn.dsTargetNg / (Number(dn.stockNgUl) || 1000), 2) : round((rxn.donorFinal_uM * rxnTotalUl) / getActiveOligoConc(dn), 2);
    });

    const rnpMap = new Map();
    sortedRxns.forEach(rxn => {
      const k = `${rxn.cas9Id}__${rxn.buffer}__${rxn.sgrnaId}__${rxn.rnpScale}`;
      if (!rnpMap.has(k)) rnpMap.set(k, { key: k, cas9Id: rxn.cas9Id, buffer: rxn.buffer, sgrnaId: rxn.sgrnaId, rnpScale: rxn.rnpScale, rxns: [] });
      rnpMap.get(k).rxns.push(rxn);
    });

    const cas9PoolMap = new Map(), sgNeed44Map = new Map(), molarRatios = [];
    let maxGlycerolPct = 0, minBufferPct = 100;
    const rnpMixes = Array.from(rnpMap.values()).map(grp => {
      const cas9 = findById(reagents.cas9, grp.cas9Id), sg = findById(reagents.sgrnas, grp.sgrnaId);
      const n = grp.rxns.length, scale = grp.rnpScale;
      const preBrMap = new Map();
      grp.rxns.forEach(r => { const pk = `${r.editType}__${r.donorId}__${r.donorVolUl}`; if (!preBrMap.has(pk)) preBrMap.set(pk, { editType: r.editType, count: 0 }); preBrMap.get(pk).count += 1; });
      let effN = round(n + mixExtra, 2);
      if (mergeRnpDonorMix && preBrMap.size > 1) {
        let subNeed = 0;
        preBrMap.forEach(pb => { subNeed += (pb.editType === 'KI' && pb.count >= 2) ? (pb.count + mixExtra) : pb.count; });
        effN = round(subNeed + mixExtra, 2);
      }
      const cas9Stock_uM = cas9 ? cas9MgToUm(cas9.concMgMl, cas9.mwKda) : 62.0;
      const cas9Pmol = round(baseCas9Final * scale * rxnTotalUl, 2), sgPmol = round(baseSgFinal * scale * rxnTotalUl, 2);
      const cas9StockPerRxnUl = cas9Stock_uM > 0 ? round(cas9Pmol / cas9Stock_uM, 2) : round(0.3 * scale * tipFactor, 2);
      const cas9BufPerRxnUl = round(Math.max(0, round(0.5 * scale * tipFactor, 2) - cas9StockPerRxnUl), 2);
      const cas9SubPerRxnUl = round(cas9StockPerRxnUl + cas9BufPerRxnUl, 2);
      const sgActive_uM = getActiveOligoConc(sg), sgWorkConc = sgActive_uM < 44 ? sgActive_uM : 44;
      const sgWorkPerRxnUl = sgWorkConc > 0 ? round(sgPmol / sgWorkConc, 2) : round(0.5 * scale * tipFactor, 2);
      const rnpPerRxnUl = round(cas9SubPerRxnUl + sgWorkPerRxnUl, 2);
      grp.rxns.forEach(r => { r.rnpVolUl = rnpPerRxnUl; r.cas9BufPerRxnUl = cas9BufPerRxnUl; });
      const cas9StockMixUl = round(cas9StockPerRxnUl * effN, 2), cas9BufMixUl = round(cas9BufPerRxnUl * effN, 2);
      const cas9SubMixUl = round(cas9StockMixUl + cas9BufMixUl, 2), sgWorkMixUl = round(sgWorkPerRxnUl * effN, 2);
      const poolKey = `${grp.cas9Id}__${grp.buffer}`;
      if (!cas9PoolMap.has(poolKey)) cas9PoolMap.set(poolKey, { key: poolKey, cas9Id: grp.cas9Id, cas9Name: cas9 ? cas9.name : 'Cas9', buffer: grp.buffer, rxnCount: 0, effRxnCount: 0, stockUl: 0, bufUl: 0, totalUl: 0, sgNames: new Set() });
      const pool = cas9PoolMap.get(poolKey);
      pool.rxnCount += n; pool.effRxnCount = round(pool.effRxnCount + effN, 2);
      pool.stockUl = round(pool.stockUl + cas9StockMixUl, 2); pool.bufUl = round(pool.bufUl + cas9BufMixUl, 2); pool.totalUl = round(pool.totalUl + cas9SubMixUl, 2);
      pool.sgNames.add(sg ? sg.name : 'sgRNA');
      sgNeed44Map.set(grp.sgrnaId, round((sgNeed44Map.get(grp.sgrnaId) || 0) + sgWorkMixUl, 2));
      const ratio = cas9Pmol > 0 ? round(sgPmol / cas9Pmol, 2) : 0;
      molarRatios.push({ label: `${sg?.name || 'sgRNA'} (${grp.buffer})`, ratio });
      maxGlycerolPct = Math.max(maxGlycerolPct, (cas9StockPerRxnUl * ((cas9 ? Number(cas9.glycerolPct) : 50) / 100) / rxnTotalUl) * 100);
      return { key: grp.key, cas9Id: grp.cas9Id, buffer: grp.buffer, sgrnaId: grp.sgrnaId, rnpScale: scale, cas9Name: cas9 ? cas9.name : 'Cas9', sgrnaName: sg ? sg.name : 'sgRNA', sgWorkConc, rxnCount: n, effRxnCount: effN, rxns: grp.rxns, cas9SubMixUl, sgWorkMixUl, totalRnpMixUl: round(cas9SubMixUl + sgWorkMixUl, 2), rnpPerRxnUl, molarRatio: ratio, branches: [] };
    });
    const cas9MasterMixes = Array.from(cas9PoolMap.values()).map(p => ({ ...p, sgListText: Array.from(p.sgNames).join('、') }));

    const cellGroupMap = new Map();
    sortedRxns.forEach(rxn => {
      const k = `${rxn.cellSubKey}__${rxn.buffer}__${rxn.cellsPer10uL}`;
      if (!cellGroupMap.has(k)) cellGroupMap.set(k, { key: k, cellId: rxn.cellId, subline: rxn.subline, cellSubKey: rxn.cellSubKey, buffer: rxn.buffer, cellsPer10uL: rxn.cellsPer10uL, rxns: [] });
      cellGroupMap.get(k).rxns.push(rxn);
    });
    const highVoltageAlerts = [], bufTotalMap = new Map(), subConcs = project.sublineConcs || {};
    cas9MasterMixes.forEach(p => bufTotalMap.set(p.buffer, round((bufTotalMap.get(p.buffer) || 0) + p.bufUl, 2)));

    const cellGroups = Array.from(cellGroupMap.values()).map((grp, idx) => {
      const cell = findById(cells, grp.cellId), rxns = grp.rxns, n = rxns.length, effN = round(n + cellExtra, 2);
      const maxNonCellVol = Math.max(...rxns.map(r => r.rnpVolUl + (r.editType === 'KI' ? r.donorVolUl : 0)));
      const cellVolPerRxnUl = round(Math.max(1, rxnTotalUl - maxNonCellVol), 2);
      rxns.forEach(r => {
        r.cellVolUl = cellVolPerRxnUl;
        r.padVolUl = round(Math.max(0, rxnTotalUl - r.rnpVolUl - (r.editType === 'KI' ? r.donorVolUl : 0) - cellVolPerRxnUl), 2);
        minBufferPct = Math.min(minBufferPct, ((cellVolPerRxnUl + r.padVolUl + (r.cas9BufPerRxnUl || 0)) / rxnTotalUl) * 100);
        if (r.voltage >= 1900 && r.buffer !== 'Buffer T') highVoltageAlerts.push(`${r.label} (${r.voltage}V)`);
      });
      const cellsPer12uLWan = round(grp.cellsPer10uL * tipFactor * 1.2, 1);
      const totalCellsWan = round(cellsPer12uLWan * effN, 2);
      const totalCellsM = totalCellsWan / 100;
      const customConc = Number(subConcs[grp.cellSubKey]);
      const initConcM = customConc > 0 ? customConc : (cell && Number(cell.initConcM) > 0 ? Number(cell.initConcM) : 1.0);
      const harvestVol_mL = totalCellsM / initConcM, harvestVol_uL = round(harvestVol_mL * 1000, 1);
      const totalBufUl = round(cellVolPerRxnUl * effN, 2);
      bufTotalMap.set(grp.buffer, round((bufTotalMap.get(grp.buffer) || 0) + totalBufUl, 2));
      return {
        key: grp.key, cellId: grp.cellId, subline: grp.subline, cellSubKey: grp.cellSubKey,
        cellName: cell ? (grp.subline ? `${cell.name} (${grp.subline})` : cell.name) : '细胞',
        buffer: grp.buffer, cellsPer10uL: grp.cellsPer10uL, cellsPer12uLWan, rxnCount: n, effRxnCount: effN, extraRxn: cellExtra,
        sampleIds: Array.from(new Set(rxns.map(r => r.sampleId))),
        totalCellsWan, totalCellsM: round(totalCellsM, 2),
        totalCellsText: totalCellsWan >= 100 ? `${round(totalCellsM, 2)} × 10⁶` : `${round(totalCellsWan, 1)} × 10⁴`,
        lookupText: buildLookupText(totalCellsM),
        initConcM, harvestText: harvestVol_uL >= 1000 ? `${round(harvestVol_mL, 2)} mL` : `${harvestVol_uL} µL`,
        totalBufUl, perRxnCellUl: cellVolPerRxnUl, groupCode: String.fromCharCode(65 + (idx % 26))
      };
    });

    let subMixTubeCount = 0, hasMergedRnpDonor = false;
    rnpMixes.forEach(mx => {
      const bMap = new Map();
      mx.rxns.forEach(r => {
        const bk = `${r.editType}__${r.donorId}__${r.donorVolUl}__${r.padVolUl}__${r.cellVolUl}`;
        if (!bMap.has(bk)) bMap.set(bk, { editType: r.editType, donorId: r.donorId, donorName: r.donorName, donorType: r.donorType, donorFinal_uM: r.donorFinal_uM, dsTargetNg: r.dsTargetNg, donorVolUl: r.donorVolUl, padVolUl: r.padVolUl, cellVolUl: r.cellVolUl, rnpVolUl: r.rnpVolUl, labels: [] });
        bMap.get(bk).labels.push(r.label);
      });
      mx.branches = Array.from(bMap.values());
      const singleBranch = mx.branches.length === 1;
      mx.branches.forEach(br => {
        br.rxnCount = br.labels.length;
        if (mergeRnpDonorMix && br.editType === 'KI' && br.rxnCount >= 2) {
          br.mergeMode = singleBranch ? 'inTube' : 'subMix';
          br.effRxnCount = round(br.rxnCount + mixExtra, 2);
          br.mixRnpUl = singleBranch ? mx.totalRnpMixUl : round(br.rnpVolUl * br.effRxnCount, 2);
          br.mixDonorUl = round(br.donorVolUl * br.effRxnCount, 2);
          br.mixTotalUl = round(br.mixRnpUl + br.mixDonorUl, 2);
          br.perRxnPremixUl = round(br.rnpVolUl + br.donorVolUl, 2);
          hasMergedRnpDonor = true;
          if (br.mergeMode === 'subMix') subMixTubeCount += 1;
        } else {
          br.mergeMode = 'none';
          br.effRxnCount = br.rxnCount;
        }
      });
    });

    const stockDeductions = [], cas9UseMap = new Map(), sgStatusMap = new Map(), donorStatusMap = new Map(), donorMergedUse = new Map(), donorSingleAgg = new Map();
    cas9MasterMixes.forEach(p => cas9UseMap.set(p.cas9Id, round((cas9UseMap.get(p.cas9Id) || 0) + p.stockUl, 2)));
    cas9UseMap.forEach((useUl, id) => { const c = findById(reagents.cas9, id); if (c) stockDeductions.push({ category: 'cas9', id, name: c.name, useUl, remainingUl: c.remainingUl }); });
    sgNeed44Map.forEach((needUl, sgId) => {
      const g = findById(reagents.sgrnas, sgId); if (!g) return;
      const activeConc = getActiveOligoConc(g), needDilute = activeConc > 44.5, stockTakeUl = needDilute ? round((needUl * 44) / activeConc, 2) : needUl;
      sgStatusMap.set(sgId, { activeConc, needDilute, needUl, stockTakeUl, waterAddUl: needDilute ? round(needUl - stockTakeUl, 2) : 0 });
      stockDeductions.push({ category: 'sgrnas', id: sgId, name: g.name, useUl: stockTakeUl, remainingUl: g.remainingUl });
    });
    rnpMixes.forEach(mx => mx.branches.forEach(br => {
      if (br.editType !== 'KI' || !br.donorId) return;
      if (br.mergeMode !== 'none') {
        donorMergedUse.set(br.donorId, round((donorMergedUse.get(br.donorId) || 0) + br.mixDonorUl, 2));
      } else {
        const cur = donorSingleAgg.get(br.donorId) || { rawUse: 0, count: 0 };
        cur.rawUse = round(cur.rawUse + br.donorVolUl * br.rxnCount, 2); cur.count += br.rxnCount;
        donorSingleAgg.set(br.donorId, cur);
      }
    }));
    const allDonorIds = new Set([...donorMergedUse.keys(), ...donorSingleAgg.keys()]);
    allDonorIds.forEach(id => {
      const d = findById(reagents.donors, id);
      const mergedU = donorMergedUse.get(id) || 0;
      const sAgg = donorSingleAgg.get(id);
      const singleU = sAgg ? round(sAgg.rawUse + (sAgg.count > 0 ? (sAgg.rawUse / sAgg.count) * mixExtra : 0), 2) : 0;
      const useUl = round(mergedU + singleU, 2);
      donorStatusMap.set(id, useUl);
      if (d) stockDeductions.push({ category: 'donors', id, name: d.name, useUl, remainingUl: d.remainingUl });
    });

    const fmtMeta = PLATE_FORMATS[project.plate.format] || PLATE_FORMATS[12];
    const plateCap = fmtMeta.rows * fmtMeta.cols;
    const wellVol_uL = Number(project.plate.wellVol_uL) || fmtMeta.defaultVol || 1000;
    const uniqueCellSubKeys = Array.from(new Set(sortedRxns.map(r => r.cellSubKey)));
    const uniqueCellMeta = uniqueCellSubKeys.map(k => {
      const rx = sortedRxns.find(r => r.cellSubKey === k), cell = findById(cells, rx.cellId);
      const customConc = Number(subConcs[k]);
      const initConcM = customConc > 0 ? customConc : (cell && Number(cell.initConcM) > 0 ? Number(cell.initConcM) : 1.0);
      const cellsWan = rx.cellsPer10uL * tipFactor, cellsM = cellsWan / 100;
      const takeUl = round((cellsM / initConcM) * 1000, 1);
      return { key: k, cellId: rx.cellId, subline: rx.subline, cellName: rx.cellName, display: rx.cellDisplay, cellsWan, cellsM: round(cellsM, 2), lookupText: buildLookupText(cellsM), initConcM, takeUl, addMedUl: round(Math.max(0, wellVol_uL - takeUl), 1) };
    });

    const totalWells = sortedRxns.length + (project.plate.includeUntreated ? uniqueCellMeta.length : 0);
    const minPlates = Math.max(1, Math.ceil(totalWells / plateCap));
    const plateCount = Math.max(minPlates, parseInt(project.plate.plateCount, 10) || 1);
    const totalMedium_mL = round((totalWells * wellVol_uL) / 1000, 2), prepMedium_mL = round(Math.max(totalMedium_mL * 1.2, totalMedium_mL + 0.5), 2);
    const additiveEnabled = cfg.additiveId && cfg.additiveId !== 'none';
    const additiveAdd_uL = additiveEnabled && Number(cfg.additiveStock_mM) > 0 ? round((Number(cfg.additiveFinal_uM) * prepMedium_mL) / Number(cfg.additiveStock_mM), 2) : 0;

    const warnings = [], totalRxns = sortedRxns.length, estTotalMin = round(totalRxns * (Number(cfg.minPerRxn) || 1.5), 1);
    molarRatios.forEach(m => { if (m.ratio < 1.0 || m.ratio > 3.0) warnings.push({ level: m.ratio < 0.8 || m.ratio > 5 ? 'danger' : 'warn', title: `sgRNA:Cas9 摩尔比偏离 (${m.label} = ${m.ratio}:1)`, detail: '建议保持 1.0:1 ~ 2.0:1（IDT 标准 1.2:1）。', source: 'IDT Neon RNP Protocol (2019)。' }); });
    if (maxGlycerolPct > 10) warnings.push({ level: 'danger', title: `体系甘油占比过高 (${round(maxGlycerolPct, 1)}% > 10%)`, detail: 'Cas9 浓度偏低导致甘油占比过高，易拉弧或毒杀细胞。', source: '商业 Cas9 储存液含 50% 甘油。' });
    else if (maxGlycerolPct > 5) warnings.push({ level: 'warn', title: `体系甘油占比偏高 (${round(maxGlycerolPct, 1)}% > 5%)`, detail: '请注意防气泡与电弧。', source: '商业 Cas9 储存液含 50% 甘油。' });
    if (totalRxns > 0 && minBufferPct < 70) warnings.push({ level: 'warn', title: `重悬缓冲液占比偏低 (${round(minBufferPct, 1)}% < 70%)`, detail: '水相体积偏大可能影响电导率。', source: 'IDT 2019 & MAN0026677。' });
    if (highVoltageAlerts.length) warnings.push({ level: 'warn', title: `≥ 1900 V 样本未使用 Buffer T (${highVoltageAlerts.slice(0, 3).join('、')})`, detail: '官方推荐 ≥1900 V 方案选用 Buffer T。', source: 'MAN0026677。' });
    if (estTotalMin > 15) warnings.push({ level: 'warn', title: `预计电转耗时约 ${estTotalMin} min（> 15 min）`, detail: '建议按细胞/亚株或 Buffer 分批重悬，控制浸泡 ≤ 15 min。', source: 'MAN0026677。' });
    if (cfg.antibioticTiming === 'immediate_0h') warnings.push({ level: 'danger', title: '0 小时直接含双抗会显著毒杀刚穿孔细胞', detail: '建议改选「0h 无双抗，4–6h 补双抗」。', source: 'MAN0026677 & Official FAQ。' });
    tubes.forEach(t => { if (t.exceedsLimit) warnings.push({ level: 'warn', title: `电转管 #${t.tubeIndex} 使用 ${t.rxnCount} 次超 12 次上限`, detail: '建议拆分为 2 管。', source: 'MAN0026677。' }); });
    if (cfg.trackInventory) stockDeductions.forEach(d => { if (d.remainingUl !== '' && Number.isFinite(Number(d.remainingUl)) && d.useUl > Number(d.remainingUl)) warnings.push({ level: 'danger', title: `试剂余量不足：${d.name}`, detail: `本次需 ${d.useUl} µL，当前登记仅 ${d.remainingUl} µL。`, source: '本地可选余量校验。' }); });

    const supplies = [
      `Neon™ NxT ${cfg.tipSize} µL 枪头 × ${totalRxns} 根`,
      `Neon™ NxT 电转管 × ${tubes.length} 管（${eBufferName} 共 ${round(tubes.length * (Number(cfg.tubeBufferVol_mL) || 2), 1)} mL，${cfg.tubeBufferVol_mL} mL/管）`,
      `重悬缓冲液：${Array.from(bufTotalMap.entries()).map(([b, v]) => `${b} ≥ ${Math.ceil(v)} µL`).join('；')}`,
      `无菌无酶水 (Nuclease-free water)：用于干粉溶解、稀释及补液`,
      `${cfg.mixTubeType || '0.6 mL EP 管'}：${totalRxns + rnpMixes.length + cas9MasterMixes.length + subMixTubeCount} 个${subMixTubeCount > 0 ? `（含 ${subMixTubeCount} 个 RNP+Donor 预混管）` : ''}`,
      `无钙镁 PBS（洗涤细胞去除血清 RNase）`,
      `${project.plate.format} 孔板 × ${plateCount} 块，预热${cfg.antibioticTiming === 'immediate_0h' ? '含双抗' : '无双抗'}培养基 ${prepMedium_mL} mL${additiveEnabled ? ` + ${cfg.additiveName} ${additiveAdd_uL} µL` : ''}`
    ];

    return {
      tipFactor, rxnTotalUl, aspirateUl, eBufferName, mixExtra, cellExtra, mergeRnpDonorMix, hasMergedRnpDonor, subMixTubeCount,
      reactions: sortedRxns, tubes, cas9MasterMixes, rnpMixes, cellGroups, uniqueCellMeta,
      cas9UseMap, sgStatusMap, donorStatusMap, usedBuffers: Array.from(bufTotalMap.keys()),
      culture: { totalWells, plateCap, minPlates, plateCount, wellVol_uL, totalMedium_mL, prepMedium_mL, additiveEnabled, additiveName: cfg.additiveName, additiveStock_mM: cfg.additiveStock_mM, additiveFinal_uM: cfg.additiveFinal_uM, additiveAdd_uL, additiveWashout_h: cfg.additiveWashout_h, psAdd_uL_perWell: round(wellVol_uL / 100, 1) },
      supplies, stockDeductions, warnings,
      metrics: { totalRxns, koCount: sortedRxns.filter(r => r.editType === 'KO').length, kiCount: sortedRxns.filter(r => r.editType === 'KI').length, tipCount: totalRxns, tubeCount: tubes.length, plateCount, totalEBuffer_mL: round(tubes.length * (Number(cfg.tubeBufferVol_mL) || 2), 1), estTotalMin }
    };
  }

  function getProjectAmpliconSummary(store, plan) {
    const sgrnas = (store && store.reagents && store.reagents.sgrnas) || [];
    const seen = new Set();
    const map = new Map();
    const rxns = (plan && plan.reactions) || [];
    rxns.forEach(r => {
      if (!r.sgrnaId || seen.has(r.sgrnaId)) return;
      seen.add(r.sgrnaId);
      const sg = findById(sgrnas, r.sgrnaId);
      if (!sg) return;
      const tag = String(sg.ampliconTag || '').trim().toUpperCase();
      const key = tag || '__untagged__';
      if (!map.has(key)) {
        map.set(key, {
          tag,
          sgrnaIds: [],
          sgrnaNames: [],
          primerFName: '',
          primerF: '',
          primerRName: '',
          primerR: '',
          ampliconBp: '',
          hasPrimer: false
        });
      }
      const g = map.get(key);
      g.sgrnaIds.push(sg.id);
      g.sgrnaNames.push(sg.name);
      if (!g.primerFName && sg.primerFName) g.primerFName = String(sg.primerFName).trim();
      if (!g.primerF && sg.primerF) g.primerF = String(sg.primerF).trim();
      if (!g.primerRName && sg.primerRName) g.primerRName = String(sg.primerRName).trim();
      if (!g.primerR && sg.primerR) g.primerR = String(sg.primerR).trim();
      if (!g.ampliconBp && sg.ampliconBp !== '' && sg.ampliconBp != null) g.ampliconBp = String(sg.ampliconBp).trim();
      g.hasPrimer = !!(g.primerFName || g.primerF || g.primerRName || g.primerR || g.ampliconBp);
    });
    const list = Array.from(map.values()).filter(g => g.tag || g.hasPrimer);
    list.sort((a, b) => {
      if (!a.tag && b.tag) return 1;
      if (a.tag && !b.tag) return -1;
      return a.tag.localeCompare(b.tag);
    });
    return list;
  }

  global.NeonEngine = {
    STORE_KEY, BUFFER_GUIDES, OFFICIAL_CELL_PRESETS, OFFICIAL_TROUBLESHOOTING, ADDITIVE_PRESETS, PLATE_FORMATS, CB_PALETTE, UNTREATED_STYLE, CONC_ANCHORS,
    round, cas9MgToUm, cas9UmToMg, cleanSeqLen, calcSsDnaMwKda, calcSgRnaMwKda, oligoUmToNgUl, getActiveOligoConc, calcReconstituteVol, calcDsReconstituteVol, buildLookupText, uid, findById,
    createDefaultReagents, makeSample, createDefaultProject, normalizeReagents, normalizeProject, loadStore, saveStore, getActiveProject, computePlan, getProjectAmpliconSummary,
    idbGet, idbPut, idbDelete, hydrateIceDetailsFromIdb, countIceDetailsInProject, getStorageStats, clearProjectIceDetails
  };
})(window);
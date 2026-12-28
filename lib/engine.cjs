'use strict';
module.exports=function compile(config,RULES){
 const {channels,caps:CAPS,threshold:THRESHOLD,combination:COMBINATION,v2:V2}=config;
 const SAFETY_IDS=RULES.filter(r=>r.protect).map(r=>r.id),patternOf=id=>RULES.find(x=>x.id===id)?.pattern||'(?!)';
  var PARTICIPATION = '民間參與|促參|(?:^|[^A-Za-z])(?:BOT|ROT|BTO)(?![A-Za-z])|興建移轉營運|興建營運移轉';
  var PROPERTY_REQUIRED = ['rights_finance', 'asset_advisory', 'land_planning'];
  var PROPERTY_ONLY = ['land_yield_activation', 'land_statutory_service', 'facility_feasibility', 'property_lease_sale', 'development_environment_information'];

  function t(p, s) { return new RegExp(p, 'i').test(s); }
  // Extra context each specific rule needs; returns false to skip the rule.
  function contextOk(id, title, property, regional, participation, matched) {
    switch (id) {
      case 'regional_strategy': return regional;
      case 'participation': return property || t('規劃|研究|可行性|財務|投資|履約|前置作業', title);
      case 'specific_industry_space_supply': return t('(?:生技|生醫|生物醫學|產業|工業|商業|物流).{0,16}(?:大樓|廠房|辦公|商場|商店|倉儲|物流中心)|(?:廠房|辦公大樓|商業大樓|商場|倉儲中心).{0,16}(?:生技|生醫|生物醫學|產業|工業|商業|物流)', title);
      case 'specific_asset_permission_trade': return (t('露營場', title) && t('合法化.*申請', title)) || t('(?:店鋪|店舖|販賣店).*招標', title) || (t('空間|場地|廠房|房地|土地|店鋪|店舖|販賣店', title) && t('合作經營', title));
      case 'general_feasibility_early_study': return !matched.some(function (m) { return m.id === 'facility_feasibility'; });
      case 'participation_project_management': return participation;
      case 'specific_spatial_overall_plan': return (t('鄉村地區|遊憩區|土地|基地|空間|場地', title) && t('整體規劃', title)) || (t('新市鎮|特定區', title) && t('都市設計綱要', title)) || (t('停車', title) && t('發展策略', title));
      case 'station_contract_operation': return t('轉運站|客運站|場站|航廈', title);
      case 'production_land_adjustment': return (t('生產區|養殖區|養殖場|魚塭|漁業區', title) && t('調整|土地配置|開發|規劃', title)) || (t('特定工廠|工廠', title) && t('用地變更|合法化|輔導', title));
      case 'venue_operation_management': return t('泳池|游泳池|歷史建築|場館|場域|空間|場地|館舍|運動|公園|遊客中心|活動中心|驛站|[一-龥ぁ-ゖァ-ヺA-Za-z0-9]{1,12}[之の]驛', title);
      case 'housing_park_asset_management': return (t('社會住宅|社宅', title) && t('管理維護|事務管理|物業管理', title)) || (t('園區', title) && t('租賃業務|開發專案|專業諮詢|開發計畫.*(?:專管|專案管理)', title));
      case 'land_inventory_value': return t('土地|用地', title) && t('調查|清查|整理', title);
      case 'asset_supply_expansion': return (t('商業空間|商場|停車場|納骨塔', title) && t('增設|新建|興建', title)) || (t('工業.*園區|產業.*園區', title) && !t('科學工業園區', title) && t('開發|擴建', title)) ||
        (t('科學園區|科學工業園區|南科|竹科|中科', title) && t('土地開發|園區[（(]?含?擴建|園區(?:開發|擴建)|(?:南科|竹科|中科)(?:園區)?(?:開發|擴建)|擴建.*(?:科學園區|科學工業園區)', title));
      case 'finance_operation_research': return (t('財源籌措|籌措財源|永續債', title) && t('研究|評估', title)) || (t('儲槽|冷凍槽|球槽|地熱', title) && t('可行性(?:研究|評估)|投資.*(?:研究|評估)|(?:研究|評估).*投資', title)) || (t('資產|生產|場域|園區', title) && t('試運行|營運模式', title));
      // Only a sellable property target counts (not broad context such as 園區/公園/市場/場地), and movable goods never do.
      case 'property_commissioned_sale': return t('住宅|社宅|房地|房屋|土地|建物|廠房|不動產|地號|店鋪|店舖|辦公大樓|商業大樓|公寓', title) &&
        !t('車輛|車|設備|器材|機具|物品|物資|報廢|廢料|廢鐵|廢棄', title);
      case 'regional_asset_linkage': return (t('糖業.*鐵道|糖.*鐵道', title) && t('盤點|資源串聯', title)) || (t('場域', title) && t('營運管理', title));
    }
    if (PROPERTY_REQUIRED.indexOf(id) >= 0) return property || participation;
    if (PROPERTY_ONLY.indexOf(id) >= 0) return property;
    return true;
  }

  function weighted(titleRaw, agencyRaw) {
    var norm = function (v) { return String(v == null ? '' : v).normalize('NFKC').replace(/\s+/g, '').replace(/臺/g, '台'); };
    var title = norm(titleRaw), agency = norm(agencyRaw), matched = [];
    var property = t(patternOf('property_context'), title), regional = t(patternOf('regional_context'), title), participation = t(PARTICIPATION, title);
    RULES.forEach(function (r) {
      var target = r.group === 'agency' ? agency : title;
      if (!t(r.pattern,target) || (r.requireAny.length&&!r.requireAny.some(w=>target.toLowerCase().includes(w))) || r.unless.some(w=>target.toLowerCase().includes(w))) return;
      if (r.group === 'specific' && !contextOk(r.id, title, property, regional, participation, matched)) return;
      var hits = target.match(new RegExp(r.pattern, 'gi')) || [], uniq = [];
      hits.forEach(function (h) { if (uniq.indexOf(h) < 0) uniq.push(h); });
      matched.push({ id: r.id, group: r.group, points: r.points, hits: uniq });
    });
    var high = matched.some(function (m) { return m.group === 'high'; }), specific = matched.some(function (m) { return m.group === 'specific'; });
    var broadFeasibility = matched.some(function (m) { return m.id === 'general_feasibility_early_study'; });
    // Negatives never erase valuation/solicitation; civil negatives yield to context-bound specific services.
    matched.forEach(function (m) { m.suppressed = m.group === 'negative' && (high || (specific && m.id === 'civil_technical') || (broadFeasibility && m.id === 'equipment')); });
    var groups = {}, sum = 0;
    Object.keys(CAPS).forEach(function (g) {
      var rows = matched.filter(function (m) { return m.group === g && !m.suppressed; });
      var total = ['domain', 'professional', 'generic', 'agency'].indexOf(g) >= 0
        ? rows.reduce(function (n, m) { return Math.max(n, Math.abs(m.points)); }, 0)
        : rows.reduce(function (n, m) { return n + Math.abs(m.points); }, 0);
      groups[g] = (g === 'negative' ? -1 : 1) * Math.min(CAPS[g], total); sum += groups[g];
    });
    var combo = (high || specific) && (property || regional || participation) ? COMBINATION : 0;
    var score = Math.min(100, Math.max(0, sum + combo));
    var safety = matched.filter(function (m) { return SAFETY_IDS.indexOf(m.id) >= 0; }).map(function (m) { return m.id; });
    return { score: score, high: high, safety: safety, matched: matched, groups: groups, combination: combo };
  }

  // ---- V2 admission (protection path) ---------------------------------------------------------------------------
  var V2_INFRA = /(下水道|污水|雨水|海放|水質水量|自動連續監測|橋梁防落|景觀工程|道路工程)/;
  var V2_CORE_SERVICE = /(不動產估價|查估|權利變換|招商顧問|招商作業|招商規劃|招商策略|委外招商|招商輔導|營運規劃|营運規劃|資產活化|市場研究|財務可行性|租賃策略|地上權|收益評估)/;
  var V2_PPP = function (n) { return /(民間參與|BOT|ROT)/i.test(n) && /(規劃|研究|可行性|財務|投資|履約)/.test(n) && !/(工程施工|施工承攬|設備設置|設備採購|設備裝設|設備租賃|水質水量|自動連續監測)/.test(n); };
  function v2Paths(raw) {
    var n = String(raw).replace(/\s+/g, ''), s = {
      regionalStrategy: /(產業|經濟|區域|城市|市港|港區|廊帶|地方創生)/.test(n) && /(策略研究|戰略規劃|發展策略規劃|轉型.*研究|經濟發展.*研究|市港再生|港區再生)/.test(n),
      facilityCommercial: /(運動館|運動中心|體育館|場館|園區|基地|館舍|會館|市場|商店|商場|文化.*空間)/.test(n) && /(營運規劃|委外招商|招商輔導|營運模式|招商策略|營運建置|經營主體型態評估|ROT|BOT)/i.test(n),
      housingPolicy: /(住宅計畫|住宅政策|居住水準)/.test(n) && /(財務計畫|政策研擬|政策.*研究|家戶清查)/.test(n),
      propertyLease: /(店鋪|店舖|房地|土地|不動產|商業空間|社會住宅)/.test(n) && /(招租|標租|公開出租)/.test(n),
      publicInvestor: /(都市更新|都更|土地|基地)/.test(n) && /公開徵求.*(出資人|投資人|實施者)/.test(n),
      valuationPolicy: /都市更新/.test(n) && /工程造價.*(要項|修訂)/.test(n),
      assetOperations: /(運動館|運動中心|運動場館|體育館|網球場|停車場|會館|物產館|公有.*市場)/.test(n) && /(營運|經營|物業管理)/.test(n) && !/(設施設備|電力系統|設備設置|設計監造|建置可行性)/.test(n),
      landUseStudy: /(糖廠|文化園區|歷史場域)/.test(n) && /土地利用/.test(n) && /(研究|規劃|發展)/.test(n),
      spatialDevelopment: /(市地重劃|國土規劃|閒置空地|公園用地|觀光廊帶|鐵路地下化)/.test(n) && /(重劃作業|應用分析|發展定位|多目標申請|先期評估規劃|發展推動指引)/.test(n),
      assetContractAdvisory: /(醫院|航空貨運|貨運站|運動場館)/.test(n) && /履約管理/.test(n) && /(顧問|委託專業|委託營運)/.test(n),
      retailPositioning: /公有.*零售/.test(n) && /(特色定位|定位分類|經營主體)/.test(n),
      statutoryPlanning: ((/(國土(?:計畫|規劃)|都市計畫|(?:國家公園|農村再生|漁港(?:區域)?|特定區).{0,8}計畫)/.test(n) && /(通盤檢討|主要計畫|細部計畫|總體計畫|計畫.*修訂|區域修訂|(?:變更|修訂).*計畫)/.test(n)) || (/(用地|土地|地號)/.test(n) && /(變更為|變更編定|用途變更)/.test(n))) && !/(工程施工|工程委託設計|工程委託規劃設計|設備設置|設備採購|檢測|維護|清潔|系統建置|土地重劃區環境監測)/.test(n),
      landAcquisitionAdvisory: /用地取得/.test(n) && /(委託.*(?:服務|作業)|取得.*(?:作業|服務))/.test(n) && !/(工程施工|施工承攬|設備採購)/.test(n),
      parcelBotAdvisory: /(地號|用地|停\d+|停車場|房地|土地|基地|建物|地塊)/.test(n) && /BOT/i.test(n) && /(前置作業|履約管理|先期規劃|可行性|顧問|專業服務)/.test(n) && !/(工程施工|施工承攬|設備採購|設備裝設|設備租賃)/.test(n),
      regionalEconomyAnalysis: /(區域|產經|產業|經濟發展|經濟情勢|產業經濟)/.test(n) && /(情勢分析|分析(?:季報|年報|報告)|(?:區域|產業|經濟).*分析.*報告|經濟發展.*分析)/.test(n) && !/(設備|培訓|教育訓練|考察|行銷活動|系統建置)/.test(n),
      publicInfrastructureParticipationStudy: V2_PPP(n)
    };
    var pureInfrastructure = V2_INFRA.test(n) && !V2_CORE_SERVICE.test(n) && !V2_PPP(n);
    return { excluded: pureInfrastructure, paths: Object.keys(s).filter(function (k) { return s[k]; }) };
  }
  function hits(text, words) { var h = String(text || '').toLowerCase(), out = []; words.forEach(function (w) { if (h.indexOf(w.toLowerCase()) >= 0 && out.indexOf(w) < 0) out.push(w); }); return out; }
  function frozenV2(title, agency, budget) {
    var d = hits(title, V2.DIRECT), c = hits(title, V2.CORE), a = hits(title, V2.ACTION), g = hits(agency, V2.AGENCIES), x = hits(title, V2.EXCLUDES), score = 0;
    if (d.length) score += V2.points.DIRECT; if (c.length) score += V2.points.CORE; if (a.length) score += V2.points.ACTION; if (g.length) score += V2.points.AGENCIES;
    if (Number(budget || 0) >= V2.BUDGET_MIN) score += V2.points.budget; if (x.length) score += V2.points.EXCLUDES;
    var gate = d.length > 0 || (c.length > 0 && a.length > 0) || (g.length > 0 && a.length > 0);
    var eligible = gate && !x.length && score >= V2.SCORE_MIN, p = v2Paths(title);
    if (p.excluded) eligible = false; else if (V2.pathsEnabled && p.paths.length) eligible = true;
    return { eligible: eligible, score: score, paths: p.paths, excludedInfrastructure: p.excluded, excludeHits: x };
  }

const normWord=s=>String(s).normalize('NFKC').replace(/\s+/g,'').replace(/臺/g,'台').toLowerCase();
  return function score(row) {
    const title=String(row.title||'').slice(0,500),agency=String(row.agency||'').slice(0,250);
    const w=weighted(title,agency),v=frozenV2(title,agency,row.budget),entries=[];
    if(channels.weighted&&w.score>=THRESHOLD)entries.push('達標');
    if(channels.high&&w.high)entries.push('高訊號');
    if(channels.protect&&w.safety.length)entries.push('保護 '+w.safety.join('/'));
    if(channels.v2&&v.eligible)entries.push('V2 '+v.score+(V2.pathsEnabled&&v.paths.length?' '+v.paths.join('/'):''));
    const has=list=>list.find(k=>normWord(title).includes(normWord(k)));
    const veto=has(config.hardExclude),force=has(config.hardInclude);
    if(force)entries.push('指定納入 '+force);
    const pass=!!title.trim()&&!veto&&entries.length>0;
    const reason=(veto?'指定排除 '+veto:entries.join('、')||'未達標')+' ｜ '+w.matched.map(m=>m.hits.join('/')+(m.suppressed?'（免扣）':'')).join('、');
    return {score:w.score,pass,reason,breakdown:{...w.groups,combo:w.combination},v2:v.score};
  }
};

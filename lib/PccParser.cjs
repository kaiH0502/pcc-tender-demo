// Official PCC parsing functions copied from the verified release; pure, isolated.
const PCCParser=(function(){const CONFIG={TZ:"Asia/Taipei",PAGE_SIZE:50,MAX_PAGES:60};
function getAgencyTag_(){return "";} function getKeywordTag_(){return "";}
function buildTenderSearchUrl_(startDateText, endDateText) {
  return 'https://web.pcc.gov.tw/prkms/tender/common/basic/readTenderBasic' +
    '?firstSearch=true&searchType=basic&isBinding=N&isLogIn=N' +
    '&orgName=&orgId=&tenderName=&tenderId=' +
    '&tenderType=TENDER_DECLARATION&tenderWay=TENDER_WAY_ALL_DECLARATION' +
    '&dateType=isDate&radProctrgCate=RAD_PROCTRG_CATE_3' +
    '&tenderStartDate=' + encodeURIComponent(startDateText) +
    '&tenderEndDate=' + encodeURIComponent(endDateText) +
    '&pageSize=' + CONFIG.PAGE_SIZE;
}
function parseTenderRowsFromHtml_(html) {
  const output = [];
  const rows = String(html || '').match(/<tr[\s\S]*?<\/tr>/gi) || [];
  rows.forEach(function (rowHtml) {
    if (rowHtml.indexOf('urlSelector/common/tpam?pk=') < 0) return;
    const cells = rowHtml.match(/<td[\s\S]*?<\/td>/gi);
    if (!cells || cells.length < 9) return;
    const link = extractLink_(rowHtml);
    if (!link) return;

    const orgName = cleanText_(cells[1]);
    const tenderNo = extractTenderNo_(cells[2]);
    const tenderName = extractTenderName_(cells[2]);
    const budgetText = cleanText_(cells[8]).replace(/,/g, '');
    const budget = budgetText && !isNaN(Number(budgetText)) ? Number(budgetText) : '';

    output.push([
      getAgencyTag_(orgName),
      getKeywordTag_(tenderName),
      '',
      orgName,
      tenderNo,
      tenderName,
      cleanText_(cells[3]),
      cleanText_(cells[4]),
      cleanText_(cells[5]),
      normalizeDateText_(cells[6]),
      normalizeDateText_(cells[7]),
      budget,
      link
    ]);
  });
  return output;
}
function extractNextPageUrl_(html) {
  const match = String(html || '').match(/<a[^>]+href=["']([^"']+)["'][^>]*>\s*下一頁\s*<\/a>/i);
  if (!match) return '';
  const href = decodeHtmlEntities_(match[1]);
  if (/^https?:/i.test(href)) return href;
  if (href.indexOf('/') === 0) return 'https://web.pcc.gov.tw' + href;
  return 'https://web.pcc.gov.tw/prkms/tender/common/basic/' +
    href.replace(/^\?/, 'readTenderBasic?');
}
function extractLink_(rowHtml) {
  const match = String(rowHtml || '').match(
    /href=["']([^"']*urlSelector\/common\/tpam\?pk=[^"']+)["']/i);
  if (!match) return '';
  const link = decodeHtmlEntities_(match[1]);
  if (/^https?:/i.test(link)) return link;
  return 'https://web.pcc.gov.tw' + (link.indexOf('/') === 0 ? link : '/' + link);
}
function extractTenderNo_(cellHtml) {
  const lines = cleanTextPreserveBreaks_(cellHtml).split('\n')
    .map(function (text) { return text.trim(); }).filter(Boolean);
  return lines[0] || '';
}
function extractTenderName_(cellHtml) {
  const match = String(cellHtml || '').match(/pageCode2Img\(["']([\s\S]*?)["']\)/i);
  if (match) return cleanText_(match[1]);
  const lines = cleanTextPreserveBreaks_(cellHtml).split('\n')
    .map(function (text) { return text.trim(); }).filter(Boolean);
  return lines.length > 1 ? lines.slice(1).join(' ') : '';
}
function cleanText_(value) {
  return cleanTextPreserveBreaks_(value).replace(/\s+/g, ' ').trim();
}
function cleanTextPreserveBreaks_(value) {
  return decodeHtmlEntities_(String(value || '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(div|p)>/gi, '\n')
    .replace(/<[^>]*>/g, ''))
    .replace(/[ \t]+/g, ' ').replace(/\n+/g, '\n').trim();
}
function decodeHtmlEntities_(value) {
  return String(value || '')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#x([0-9a-f]+);/gi, function (_all, hex) {
      return String.fromCodePoint(parseInt(hex, 16));
    })
    .replace(/&#(\d+);/g, function (_all, decimal) {
      return String.fromCodePoint(Number(decimal));
    });
}
function normalizeDateText_(value) {
  const text = cleanText_(value).replace(/^'/, '');
  const match = text.match(/(\d{2,4})[\/.-](\d{1,2})[\/.-](\d{1,2})/);
  if (!match) return text ? "'" + text : '';
  // 所有來源統一存成民國年，與既有 Database 相容。
  const rawYear = Number(match[1]);
  const rocYear = rawYear >= 1911 ? rawYear - 1911 : rawYear;
  return "'" + String(rocYear) + '/' + pad2_(match[2]) + '/' + pad2_(match[3]);
}
function parseTenderDateParts_(value, defaultGregorianYear) {
  if (value instanceof Date && !isNaN(value.getTime())) {
    return parseTenderDateParts_(Utilities.formatDate(value, CONFIG.TZ, 'yyyy/MM/dd'), defaultGregorianYear);
  }
  const text = String(value == null ? '' : value).trim().replace(/^'/, '');
  let year;
  let month;
  let day;
  let match = text.match(/^(\d{2,4})[\/.\-](\d{1,2})[\/.\-](\d{1,2})$/);
  if (match) {
    year = Number(match[1]);
    month = Number(match[2]);
    day = Number(match[3]);
    if (year < 1911) year += 1911;
  } else {
    match = text.match(/^(\d{1,2})[\/.\-](\d{1,2})$/);
    if (!match || !defaultGregorianYear) return null;
    year = Number(defaultGregorianYear);
    month = Number(match[1]);
    day = Number(match[2]);
  }
  const verified = new Date(Date.UTC(year, month - 1, day));
  if (verified.getUTCFullYear() !== year || verified.getUTCMonth() !== month - 1 ||
      verified.getUTCDate() !== day) return null;
  return {
    key: year * 10000 + month * 100 + day,
    year: year,
    rocYear: year - 1911,
    month: month,
    day: day,
    rocText: String(year - 1911) + '/' + pad2_(month) + '/' + pad2_(day)
  };
}
function pad2_(value) {
  return ('0' + Number(value)).slice(-2);
}
return {url:buildTenderSearchUrl_,rows:parseTenderRowsFromHtml_,next:extractNextPageUrl_,date:parseTenderDateParts_,text:cleanText_};})();

module.exports=PCCParser;

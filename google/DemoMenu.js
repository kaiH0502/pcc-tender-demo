function onOpen(){
  SpreadsheetApp.getUi().createMenu('PCC Demo')
    .addItem('查看通過案件','passedDemo').addItem('查看來源狀態','sourceDemo')
    .addItem('抓取及修改規則','explainDemo').addToUi();
}
function passedDemo(){const b=SpreadsheetApp.getActive();b.setActiveSheet(b.getSheetByName('初篩通過'));}
function sourceDemo(){const b=SpreadsheetApp.getActive();b.setActiveSheet(b.getSheetByName('來源狀態'));}
function explainDemo(){SpreadsheetApp.getUi().alert('從桌面開啟 PCC Tender Demo，選擇日期後按「抓取公告」。修改規則後可預覽並儲存，再按「同步報表」。');}
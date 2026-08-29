/**
 * Приём заказов складчины и запись в таблицу.
 * Скрипт живёт внутри самой таблицы: Расширения → Apps Script.
 * Инструкция по публикации — в apps-script/README.md.
 */

var SHEET_ORDERS = 'Заказы';
var SHEET_ITEMS  = 'Позиции';

var HEADERS_ORDERS = ['Дата', 'Номер заказа', 'ФИО', 'Почта', 'Телефон', 'Телеграм',
                      'Адрес доставки', 'Пункт СДЭК', 'Комментарий', 'Позиций', 'Сумма', 'Состав заказа'];
var HEADERS_ITEMS  = ['Дата', 'Номер заказа', 'ФИО', 'Телеграм', 'Товар', 'Цена', 'Количество', 'Сумма'];

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);                       // заказы пишутся по одному, без гонок
  try {
    var order = JSON.parse(e.postData.contents);
    var c = order.customer || {};
    var items = order.items || [];

    if (!c.name || !items.length) {
      return json({ ok: false, error: 'Пустой заказ' });
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var orders = sheet(ss, SHEET_ORDERS, HEADERS_ORDERS);
    var itemsSheet = sheet(ss, SHEET_ITEMS, HEADERS_ITEMS);

    var now = new Date();
    var orderId = 'ЗК-' + pad(orders.getLastRow());   // строка заголовков = заказ №1

    var summary = items.map(function (i) {
      return i.name + ' × ' + i.qty;
    }).join('; ');

    orders.appendRow([
      now, orderId, c.name, c.email, c.phone, c.telegram,
      c.address, c.cdek, c.comment,
      order.count || items.length, order.total || 0, summary
    ]);

    items.forEach(function (i) {
      itemsSheet.appendRow([now, orderId, c.name, c.telegram, i.name, i.price, i.qty, i.sum]);
    });

    return json({ ok: true, orderId: orderId });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

/** Открыть URL в браузере, чтобы проверить, что скрипт опубликован. */
function doGet() {
  return json({ ok: true, message: 'Приём заказов работает' });
}

function sheet(ss, name, headers) {
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
  }
  if (sh.getLastRow() === 0) {
    sh.appendRow(headers);
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function pad(n) {
  return ('000' + n).slice(-3);
}

function json(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

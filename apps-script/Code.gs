/**
 * Приём заказов складчины и запись в таблицу.
 * Скрипт живёт внутри самой таблицы: Расширения → Apps Script.
 * Инструкция по публикации — в apps-script/README.md.
 */

/** Меняется при каждой правке скрипта. Видно по адресу /exec — так проверяется,
 *  что развёрнута свежая версия, а не предыдущая. */
var SCRIPT_VERSION = 15;

/** Имя отправителя в письме с подтверждением. Адрес — тот аккаунт Google,
 *  из-под которого развёрнут скрипт: на него же придут ответы покупателей. */
var MAIL_FROM_NAME = 'Совместный заказ dōTERRA';
var MAIL_CONTACT   = '@Dr_Vilitkevich';

/** Номер первого заказа. Дальше нумерация идёт от самого большого номера в таблице. */
var FIRST_ORDER_NUMBER = 378;

var SHEET_ORDERS = 'Заказы';
var SHEET_ITEMS  = 'Позиции';
var SHEET_PRICES = 'Прайс';

var HEADERS_ORDERS = ['Дата', 'Номер заказа', 'ФИО', 'Почта', 'Телефон', 'Телеграм',
                      'Адрес доставки', 'Пункт СДЭК', 'Комментарий', 'Позиций', 'Сумма', 'Состав заказа',
                      'Согласие на обработку данных'];
var HEADERS_ACCOUNT = ['ID личного кабинета doTerra', 'Дата рождения'];
var HEADERS_ITEMS  = ['Дата', 'Номер заказа', 'ФИО', 'Телеграм', 'Код товара', 'Товар',
                      'Цена', 'Количество', 'Сумма', 'Адрес доставки'];
var COL_ITEM_ORDER    = 2;   // «Номер заказа» — по нему подтягивается всё из заказа
var COL_ITEM_CUSTOMER = 3;   // «ФИО»            — формулой с листа «Заказы»
var COL_ITEM_TELEGRAM = 4;   // «Телеграм»       — формулой с листа «Заказы»
var COL_ITEM_ID       = 5;   // «Код товара»     — по нему всё и считается
var COL_ITEM_NAME     = 6;   // «Товар»          — формулой с листа «Прайс»
var COL_ITEM_ADDRESS  = 10;  // «Адрес доставки» — формулой с листа «Заказы»

var COL_ORDER_ID       = 2;  // «Номер заказа»    на листе «Заказы»
var COL_ORDER_CUSTOMER = 3;  // «ФИО»             на листе «Заказы»
var COL_ORDER_TELEGRAM = 6;  // «Телеграм»        на листе «Заказы»
var COL_ORDER_ADDRESS  = 7;  // «Адрес доставки»  на листе «Заказы»
var HEADERS_PRICES = ['Код товара (не менять)', 'Товар', 'Цена', 'Склад'];

/**
 * Чем заполняется лист «Прайс», когда его ещё нет.
 * Дальше цены живут в таблице: правки здесь на сайт уже не влияют.
 */
var DEFAULT_PRICES = [
  ["deep-blue-rub", "Deep Blue™ Rub, крем 80 г", 2850],
  ["mask-magnolia", "Маски с маслом магнолии, 6 × 25 г", 2250],
  ["mask-ylang-ylang", "Маски с маслом иланг-иланг, 6 × 25 г", 2250],
  ["salubelle-essence", "Salubelle Rejuvenating, эссенция 100 мл", 4500],
  ["salubelle-cream", "Salubelle Radiant Cream, 50 мл / 80 г", 5800],
  ["salubelle-cleanser", "Salubelle™ для умывания, 80 г", 3800],
  ["salubelle-set", "Набор Salubelle", 11000],
  ["salubelle-mask", "Salubelle Revitalizing Mask, 5 × 35 г", 5550],
  ["hydrating-cream", "Hydrating Cream, 48 г", 4100],
  ["facial-cleanser", "Facial Cleanser, умывалка 118 мл", 2100],
  ["makeup-remover", "Makeup Remover, 100 мл", 2900],
  ["rose-hydrosol", "Обогащённый гидролат розы", 4150],
  ["night-cream-mask", "Крем-маска ночная, 50 мл / 80 г", 7000],
  ["coconut-oil", "Fractionated Coconut Oil, 115 мл", 1600],
  ["oil-schisandra", "Эфирное масло лимонника (Schisandra), 5 мл", 15400],
  ["oil-mugwort", "Эфирное масло полыни, 15 мл", 8500],
  ["oil-manuka", "Эфирное масло мануки, 5 мл", 5800],
  ["terravitality-drink", "TerraVitality Drink, 30 мл × 30", 10000],
  ["terragummy", "TerraGummy, 60 мармеладок", 3000],
  ["shampoo-conditioner", "Шампунь и кондиционер, 2 × 480 мл", 5100]
];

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
    var doterraId = String(c.doterraId || '').trim();
    var birthDate = String(c.birthDate || '').trim();
    var now = new Date();
    if (doterraId && !/^\d+$/.test(doterraId)) {
      return json({ ok: false, error: 'Укажите ID личного кабинета цифрами' });
    }
    if (birthDate && !validBirthDate(birthDate, Utilities.formatDate(now, ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd'))) {
      return json({ ok: false, error: 'Укажите корректную дату рождения' });
    }

    var orders = ordersSheet(ss);
    var items_ = itemsSheet(ss);

    var orderId = nextOrderNumber(orders);

    var summary = items.map(function (i) {
      return i.name + ' × ' + i.qty;
    }).join('; ');

    var orderRow = [
      now, orderId, asText(c.name), asText(c.email), asText(c.phone), asText(c.telegram),
      asText(c.address), asText(c.cdek), asText(c.comment),
      order.count || items.length, order.total || 0, summary,
      c.consent ? now : 'НЕ ДАНО'
    ];
    if (doterraId || birthDate) {
      var accountColumns = accountOrderColumns(orders);
      // Текст сохраняет ведущие нули ID и календарную дату без преобразования часового пояса.
      while (orderRow.length <= Math.max.apply(null, accountColumns)) orderRow.push('');
      if (doterraId) orderRow[accountColumns[0]] = "'" + doterraId;
      if (birthDate) orderRow[accountColumns[1]] = "'" + birthDate;
    }
    orders.appendRow(orderRow);

    items.forEach(function (i) {
      var row = items_.getLastRow() + 1;
      items_.getRange(row, 1, 1, HEADERS_ITEMS.length).setValues([[
        now, orderId, '', '', i.id, '', i.price, i.qty, i.sum, ''
      ]]);
      items_.getRange(row, COL_ITEM_NAME).setFormula(nameFormula(row));
      items_.getRange(row, COL_ITEM_CUSTOMER).setFormula(orderLookup(row, COL_ORDER_CUSTOMER));
      items_.getRange(row, COL_ITEM_TELEGRAM).setFormula(orderLookup(row, COL_ORDER_TELEGRAM));
      items_.getRange(row, COL_ITEM_ADDRESS).setFormula(orderLookup(row, COL_ORDER_ADDRESS));
    });

    // Письмо — дело десятое: если почта откажет, заказ всё равно уже записан.
    var mail = 'ok';
    try {
      sendConfirmation(orderId, c, items, order.total || 0);
    } catch (mailErr) {
      mail = String(mailErr);
      console.error('Письмо не ушло: ' + mail);
    }

    return json({ ok: true, orderId: orderId, mail: mail });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function validBirthDate(value, today) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.slice(0, 4) === '0000' || value > today) return false;
  var date = new Date(value + 'T00:00:00Z');
  return !isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/**
 * Выдать скрипту разрешение на почту.
 *
 * Запустите эту функцию в редакторе (кнопка «Выполнить») — Google спросит доступ
 * к отправке писем от вашего имени. Согласитесь, и на ваш же адрес придёт письмо.
 * После этого разверните новую версию, и подтверждения пойдут покупателям.
 */
function testMail() {
  var me = Session.getEffectiveUser().getEmail();

  MailApp.sendEmail({
    to: me,
    name: MAIL_FROM_NAME,
    subject: 'Проверка отправки писем',
    body: 'Если вы это читаете, скрипт умеет отправлять почту.\n' +
          'Осталось писем на сегодня: ' + MailApp.getRemainingDailyQuota()
  });

  console.log('Письмо отправлено на ' + me +
              '. Осталось писем сегодня: ' + MailApp.getRemainingDailyQuota());
}

/** Письмо покупателю: что заказано, на какую сумму и куда везём. */
function sendConfirmation(orderId, c, items, total) {
  if (!c.email) return;

  var rows = items.map(function (i) {
    return '<tr>' +
      '<td style="padding:8px 0;border-bottom:1px solid #e7e1d8">' + esc(i.name) + '</td>' +
      '<td style="padding:8px 12px;border-bottom:1px solid #e7e1d8;text-align:center;white-space:nowrap">' + i.qty + ' шт.</td>' +
      '<td style="padding:8px 0;border-bottom:1px solid #e7e1d8;text-align:right;white-space:nowrap">' + money(i.sum) + '</td>' +
      '</tr>';
  }).join('');

  // Всё, что человек заполнил в корзине, — чтобы он мог проверить.
  var details = [
    ['ФИО', c.name],
    ['Почта', c.email],
    ['Телефон', c.phone],
    ['Телеграм', c.telegram],
    ['Адрес доставки', c.address],
    ['Пункт СДЭК', c.cdek],
    ['Комментарий', c.comment]
  ].filter(function (p) {
    return p[1];
  }).map(function (p) {
    return '<tr>' +
      '<td style="padding:3px 16px 3px 0;color:#6f6a61;vertical-align:top">' + p[0] + '</td>' +
      '<td style="padding:3px 0">' + esc(p[1]) + '</td>' +
      '</tr>';
  }).join('');

  var html =
    '<div style="font:15px/1.5 -apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#2c2a26;max-width:560px">' +
      '<p>' + esc(c.name) + ', здравствуйте!</p>' +
      '<p>Ваш заказ <b>№' + orderId + '</b> в совместном заказе dōTERRA принят. ' +
        'Я свяжусь с вами для уточнения способа оплаты.</p>' +
      '<table style="border-collapse:collapse;width:100%;margin:20px 0">' + rows +
        '<tr>' +
          '<td style="padding:12px 0;font-weight:700">Итого</td>' +
          '<td></td>' +
          '<td style="padding:12px 0;text-align:right;font-weight:700;white-space:nowrap">' + money(total) + '</td>' +
        '</tr>' +
      '</table>' +
      '<p style="color:#6f6a61;font-size:14px">Сумма указана без учёта отправки в ваш город.</p>' +
      '<table style="border-collapse:collapse;font-size:14px;margin:20px 0">' + details + '</table>' +
      '<p style="color:#6f6a61;font-size:14px">' +
        'Если что-то указано неверно, напишите в телеграм ' + esc(MAIL_CONTACT) + ' — поправим.' +
      '</p>' +
    '</div>';

  MailApp.sendEmail({
    to: c.email,
    name: MAIL_FROM_NAME,
    subject: 'Заказ №' + orderId + ' принят — совместный заказ dōTERRA',
    htmlBody: html,
    body: 'Ваш заказ №' + orderId + ' на сумму ' + money(total) + ' принят. ' +
          'Я свяжусь с вами для уточнения способа оплаты.'
  });
}

/**
 * Всё, что человек ввёл руками, кладём в таблицу как текст.
 * Иначе телефон «+7 999…» Sheets примет за формулу и покажет ошибку —
 * то же самое с любой строкой, начинающейся с =, + или −.
 */
function asText(v) {
  var s = String(v == null ? '' : v);
  return /^[=+\-]/.test(s) ? "'" + s : s;
}

function esc(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function money(n) {
  return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' \u20BD';
}

/**
 * Следующий номер заказа: на единицу больше самого большого в таблице.
 * Нечисловые номера прежних заказов не мешают, они просто не участвуют.
 */
function nextOrderNumber(orders) {
  var last = orders.getLastRow();
  if (last < 2) return FIRST_ORDER_NUMBER;

  var values = orders.getRange(2, COL_ORDER_ID, last - 1, 1).getValues();
  var max = 0;

  values.forEach(function (r) {
    var n = Number(r[0]);
    if (isFinite(n) && n > max) max = n;
  });

  return max ? max + 1 : FIRST_ORDER_NUMBER;
}

/**
 * Отдаёт сайту цены, склады, описания и порядок товаров с листа «Прайс».
 * Этот же адрес можно открыть в браузере, чтобы проверить, что скрипт опубликован.
 */
function doGet() {
  try {
    var catalog = readCatalog();
    return json({
      ok: true,
      version: SCRIPT_VERSION,
      message: 'Приём заказов работает',
      accountFields: true,
      prices: catalog.prices,
      warehouses: catalog.warehouses,
      descriptions: catalog.descriptions,
      productOrder: catalog.productOrder
    });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  }
}

/** Читает каталог. Описания привязаны к коду из того же снимка ячеек. */
function readCatalog() {
  var sh = priceSheet(SpreadsheetApp.getActiveSpreadsheet());
  var range = sh.getDataRange();
  var rows = range.getValues();
  var prices = Object.create(null);
  var warehouses = Object.create(null);
  var productOrder = new Set();
  var headers = rows[0].map(function (header) { return String(header).trim(); });
  var warehouseColumn = headers.indexOf('Склад');

  for (var i = 1; i < rows.length; i++) {          // первая строка — заголовки
    var id = String(rows[i][0]).trim();
    if (!id) continue;
    productOrder.add(id);
    var price = Number(rows[i][2]);
    if (isFinite(price) && price > 0) prices[id] = price;
    if (warehouseColumn !== -1) {
      var warehouse = String(rows[i][warehouseColumn]).trim();
      if (warehouse) warehouses[id] = warehouse;
    }
  }
  var hasDescriptions = headers.indexOf('Краткое описание') !== -1 || headers.indexOf('Полное описание') !== -1;
  return {
    prices: prices,
    warehouses: warehouses,
    descriptions: hasDescriptions ? readDescriptions(range.getRichTextValues()) : {},
    productOrder: Array.from(productOrder)
  };
}

function readDescriptions(rows) {
  var headers = rows[0].map(function (cell) { return cell ? cell.getText().trim() : ''; });
  var shortColumn = headers.indexOf('Краткое описание');
  var fullColumn = headers.indexOf('Полное описание');
  var descriptions = Object.create(null);
  for (var i = 1; i < rows.length; i++) {
    var row = rows[i];
    var id = row[0] && row[0].getText().trim();
    if (!id) continue;
    var short = descriptionCell(row[shortColumn]);
    var full = descriptionCell(row[fullColumn]);
    if (short || full) descriptions[id] = { short: short, full: full };
  }
  return descriptions;
}

function descriptionCell(cell) {
  if (!cell) return '';
  var text = cell.getText();
  if (!text.trim()) return '';

  var formats = [];
  cell.getRuns().forEach(function (run) {
    var style = run.getTextStyle();
    var bold = style.isBold();
    var italic = style.isItalic();
    var url = run.getLinkUrl();
    if (bold || italic || url) {
      formats.push({ start: run.getStartIndex(), end: run.getEndIndex(), bold: bold, italic: italic, url: url });
    }
  });
  return formats.length ? { text: text, formats: formats } : text;
}

/** Лист «Прайс»: при первом обращении создаётся и заполняется текущими ценами. */
function priceSheet(ss) {
  var sh = ss.getSheetByName(SHEET_PRICES);
  if (sh) return sh;

  sh = ss.insertSheet(SHEET_PRICES);
  sh.appendRow(HEADERS_PRICES);
  sh.getRange(1, 1, 1, HEADERS_PRICES.length).setFontWeight('bold');
  sh.setFrozenRows(1);
  sh.getRange(2, 1, DEFAULT_PRICES.length, 3).setValues(DEFAULT_PRICES);
  sh.setColumnWidth(1, 190);
  sh.setColumnWidth(2, 320);
  sh.getRange(2, 1, DEFAULT_PRICES.length, 1).setFontColor('#999999');
  return sh;
}

/**
 * Название товара не записывается, а подтягивается с листа «Прайс» по коду.
 * Кода нет в прайсе — будет #Н/Д, и это видно сразу, а не теряется молча.
 */
function nameFormula(row) {
  return "=VLOOKUP(" + columnLetter(COL_ITEM_ID) + row +
         ";'" + SHEET_PRICES + "'!A:B;2;FALSE)";
}

/**
 * Данные покупателя не дублируются в строку, а подтягиваются с листа «Заказы»
 * по номеру заказа: поправили что-то в заказе — поменялось во всех его позициях.
 * targetColumn — номер нужной колонки на листе «Заказы».
 */
function orderLookup(row, targetColumn) {
  var span = targetColumn - COL_ORDER_ID + 1;
  return "=VLOOKUP(" + columnLetter(COL_ITEM_ORDER) + row +
         ";'" + SHEET_ORDERS + "'!" + columnLetter(COL_ORDER_ID) + ':' +
         columnLetter(targetColumn) + ';' + span + ';FALSE)';
}

function columnLetter(index) {
  return String.fromCharCode('A'.charCodeAt(0) + index - 1);
}

/**
 * Лист «Заказы». Колонка согласия появилась позже остальных,
 * поэтому у давно созданного листа заголовок дописывается.
 */
function ordersSheet(ss) {
  var sh = sheet(ss, SHEET_ORDERS, HEADERS_ORDERS);
  if (sh.getLastColumn() < HEADERS_ORDERS.length) {
    sh.getRange(1, 1, 1, HEADERS_ORDERS.length)
      .setValues([HEADERS_ORDERS])
      .setFontWeight('bold');
  }
  return sh;
}

/** Находит или дописывает столбцы после существующих данных, сохраняя их порядок. */
function accountOrderColumns(sh) {
  var headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  return HEADERS_ACCOUNT.map(function (header) {
    var index = headers.indexOf(header, HEADERS_ORDERS.length);
    if (index !== -1) return index;

    var column = headers.length + 1;
    if (column > sh.getMaxColumns()) sh.insertColumnAfter(sh.getMaxColumns());
    sh.getRange(1, column).setValue(header).setFontWeight('bold');
    headers.push(header);
    return column - 1;
  });
}

/**
 * Лист «Позиции». Если он остался с прежней разметкой, без кода товара,
 * колонка добавляется на место, а старые строки просто сдвигаются вправо.
 */
function itemsSheet(ss) {
  var sh = sheet(ss, SHEET_ITEMS, HEADERS_ITEMS);
  var head = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0];

  if (head[COL_ITEM_ID - 1] === 'Товар') {
    sh.insertColumnBefore(COL_ITEM_ID);
  }
  if (sh.getLastColumn() < HEADERS_ITEMS.length || head[COL_ITEM_ID - 1] === 'Товар') {
    sh.getRange(1, 1, 1, HEADERS_ITEMS.length)
      .setValues([HEADERS_ITEMS])
      .setFontWeight('bold');
  }
  return sh;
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

function json(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

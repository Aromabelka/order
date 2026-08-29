/**
 * Приём заказов складчины и запись в таблицу.
 * Скрипт живёт внутри самой таблицы: Расширения → Apps Script.
 * Инструкция по публикации — в apps-script/README.md.
 */

/** Меняется при каждой правке скрипта. Видно по адресу /exec — так проверяется,
 *  что развёрнута свежая версия, а не предыдущая. */
var SCRIPT_VERSION = 8;

/** Номер первого заказа. Дальше нумерация идёт от самого большого номера в таблице. */
var FIRST_ORDER_NUMBER = 378;

var SHEET_ORDERS = 'Заказы';
var SHEET_ITEMS  = 'Позиции';
var SHEET_PRICES = 'Прайс';

var HEADERS_ORDERS = ['Дата', 'Номер заказа', 'ФИО', 'Почта', 'Телефон', 'Телеграм',
                      'Адрес доставки', 'Пункт СДЭК', 'Комментарий', 'Позиций', 'Сумма', 'Состав заказа',
                      'Согласие на обработку данных'];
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
var HEADERS_PRICES = ['Код товара (не менять)', 'Товар', 'Цена'];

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
    var orders = ordersSheet(ss);
    var items_ = itemsSheet(ss);

    var now = new Date();
    var orderId = nextOrderNumber(orders);

    var summary = items.map(function (i) {
      return i.name + ' × ' + i.qty;
    }).join('; ');

    orders.appendRow([
      now, orderId, c.name, c.email, c.phone, c.telegram,
      c.address, c.cdek, c.comment,
      order.count || items.length, order.total || 0, summary,
      c.consent ? now : 'НЕ ДАНО'
    ]);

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

    return json({ ok: true, orderId: orderId });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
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
 * Отдаёт сайту актуальные цены с листа «Прайс».
 * Этот же адрес можно открыть в браузере, чтобы проверить, что скрипт опубликован.
 */
function doGet() {
  try {
    return json({
      ok: true,
      version: SCRIPT_VERSION,
      message: 'Приём заказов работает',
      prices: readPrices()
    });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  }
}

/** Читает лист «Прайс» и возвращает { код товара: цена }. */
function readPrices() {
  var sh = priceSheet(SpreadsheetApp.getActiveSpreadsheet());
  var rows = sh.getDataRange().getValues();
  var prices = {};

  for (var i = 1; i < rows.length; i++) {          // первая строка — заголовки
    var id = String(rows[i][0]).trim();
    var price = Number(rows[i][2]);
    if (id && isFinite(price) && price > 0) prices[id] = price;
  }
  return prices;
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

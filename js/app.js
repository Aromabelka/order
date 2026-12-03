(function () {
  "use strict";

  var CART_KEY = "skladchina.cart.v1";
  var FORM_KEY = "skladchina.customer.v1";
  var CURRENCY = (window.CONFIG && window.CONFIG.CURRENCY) || "₽";
  var accountFieldsSupported = false;
  var PRODUCTS = window.PRODUCTS || [];
  var byId = {};
  PRODUCTS.forEach(function (p) { byId[p.id] = p; });

  /* ---------------- корзина ---------------- */

  var cart = load();

  function load() {
    try {
      var raw = JSON.parse(localStorage.getItem(CART_KEY) || "{}");
      var clean = {};
      Object.keys(raw).forEach(function (id) {
        var qty = parseInt(raw[id], 10);
        if (byId[id] && qty > 0) clean[id] = qty;   // товары, которых больше нет, отсеиваем
      });
      return clean;
    } catch (e) {
      return {};
    }
  }

  function save() {
    try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch (e) {}
  }

  function setQty(id, qty) {
    qty = Math.max(0, Math.floor(qty) || 0);
    if (qty) cart[id] = qty; else delete cart[id];
    save();
    render();
  }

  function lines() {
    return Object.keys(cart).map(function (id) {
      var p = byId[id];
      return { id: id, name: p.name, price: p.price, image: p.image, qty: cart[id], sum: p.price * cart[id] };
    });
  }

  function total() {
    return lines().reduce(function (s, l) { return s + l.sum; }, 0);
  }

  function count() {
    return lines().reduce(function (s, l) { return s + l.qty; }, 0);
  }

  /* ---------------- утилиты ---------------- */

  function money(n) {
    return new Intl.NumberFormat("ru-RU").format(n) + " " + CURRENCY;
  }

  function plural(n, one, few, many) {
    var n10 = n % 10, n100 = n % 100;
    if (n10 === 1 && n100 !== 11) return one;
    if (n10 >= 2 && n10 <= 4 && (n100 < 10 || n100 >= 20)) return few;
    return many;
  }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  /* ---------------- степпер ---------------- */

  function stepper(id) {
    var box = el("div", "stepper");
    var minus = el("button", null, "−");
    var input = document.createElement("input");
    var plus = el("button", null, "+");

    minus.type = plus.type = "button";
    minus.setAttribute("aria-label", "Убрать одну штуку");
    plus.setAttribute("aria-label", "Добавить одну штуку");
    input.type = "number";
    input.min = "0";
    input.inputMode = "numeric";
    input.value = cart[id] || 0;
    input.setAttribute("aria-label", "Количество");

    minus.addEventListener("click", function () { setQty(id, (cart[id] || 0) - 1); });
    plus.addEventListener("click", function () { setQty(id, (cart[id] || 0) + 1); });
    input.addEventListener("change", function () { setQty(id, parseInt(input.value, 10)); });

    box.appendChild(minus);
    box.appendChild(input);
    box.appendChild(plus);
    return box;
  }

  /* ---------------- каталог ---------------- */

  function placeholder(box) {
    box.classList.add("card__media--empty");
    box.insertBefore(el("span", "card__media-stub", "фото скоро"), box.firstChild);
  }

  function media(p) {
    var box = el("div", "card__media");
    if (p.image) {
      var img = document.createElement("img");
      img.src = p.image;
      img.alt = p.name;
      img.loading = "lazy";
      img.addEventListener("error", function () {   // файла ещё нет — не показываем битую картинку
        img.remove();
        placeholder(box);
      });
      box.appendChild(img);
    } else {
      placeholder(box);
    }
    if (p.warehouse) {
      var badge = el("span", "badge", p.warehouse);
      badge.setAttribute("data-warehouse", p.warehouse);
      box.appendChild(badge);
    }
    return box;
  }

  function renderCatalog() {
    var grid = $("[data-products]");
    grid.textContent = "";

    if (!PRODUCTS.length) {
      grid.appendChild(el("p", "empty", "Товары ещё не добавлены."));
      return;
    }

    PRODUCTS.forEach(function (p) {
      var qty = cart[p.id] || 0;
      var card = el("article", "card" + (qty ? " card--picked" : ""));

      var body = el("div", "card__body");
      body.appendChild(el("h3", "card__name", p.name));
      var short = (p.sheetDescription && p.sheetDescription.short) || p.desc;
      if (short) {
        var desc = el("p", "card__desc");
        appendDescription(desc, short);
        body.appendChild(desc);
      }

      if ((p.sheetDescription && p.sheetDescription.full) || (p.details && p.details.length) || p.link) {
        var more = el("button", "link card__more", "Подробнее");
        more.type = "button";
        more.addEventListener("click", function () { openDetails(p.id); });
        body.appendChild(more);
      }

      body.appendChild(el("div", "card__price", money(p.price)));

      var foot = el("div", "card__foot");
      if (qty) {
        foot.appendChild(stepper(p.id));
        foot.appendChild(el("div", "card__sum muted", money(p.price * qty)));
      } else {
        var add = el("button", "btn btn--ghost", "В корзину");
        add.type = "button";
        add.addEventListener("click", function () { setQty(p.id, 1); });
        foot.appendChild(add);
      }

      card.appendChild(media(p));
      card.appendChild(body);
      card.appendChild(foot);
      grid.appendChild(card);
    });
  }

  /* ---------------- окно «Подробнее» ---------------- */

  var openId = null;
  var modal = buildModal();

  function buildModal() {
    var back = el("div", "modal");
    back.hidden = true;
    var win = el("div", "modal__win");
    var close = el("button", "modal__close", "×");
    close.type = "button";
    close.setAttribute("aria-label", "Закрыть");
    close.addEventListener("click", closeDetails);
    var body = el("div", "modal__body");
    win.appendChild(close);
    win.appendChild(body);
    back.appendChild(win);
    back.addEventListener("click", function (e) { if (e.target === back) closeDetails(); });
    document.body.appendChild(back);
    return { root: back, body: body };
  }

  function openDetails(id) {
    openId = id;
    renderModal();
  }

  function closeDetails() {
    openId = null;
    renderModal();
  }

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && openId) closeDetails();
  });

  function descriptionText(description) {
    return typeof description === "string" ? description : description.text;
  }

  function appendDescription(box, description, start, end) {
    var text = descriptionText(description);
    var offset = start === undefined ? 0 : start;
    var limit = end === undefined ? text.length : end;

    (description.formats || []).forEach(function (format) {
      var from = Math.max(offset, format.start);
      var to = Math.min(limit, format.end);
      if (from >= to) return;
      box.appendChild(document.createTextNode(text.slice(offset, from)));
      var node = document.createTextNode(text.slice(from, to));
      if (format.bold) {
        var strong = el("strong");
        strong.appendChild(node);
        node = strong;
      }
      if (format.italic) {
        var emphasis = el("em");
        emphasis.appendChild(node);
        node = emphasis;
      }
      if (/^https?:\/\//i.test(format.url || "")) {
        var link = el("a");
        link.appendChild(node);
        link.href = format.url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        node = link;
      }
      box.appendChild(node);
      offset = to;
    });
    box.appendChild(document.createTextNode(text.slice(offset, limit)));
  }

  /** Строки с «• » образуют список, остальные — абзацы. */
  function renderText(box, description) {
    var ul = null;
    var offset = 0;
    descriptionText(description).split("\n").forEach(function (rawLine) {
      var line = rawLine.replace(/\r$/, "");
      var start = offset;
      var end = offset + line.length;
      offset += rawLine.length + 1;
      if (line.indexOf("• ") === 0) {
        if (!ul) { ul = el("ul", "modal__list"); box.appendChild(ul); }
        var li = el("li");
        appendDescription(li, description, start + 2, end);
        ul.appendChild(li);
      } else {
        ul = null;
        if (!line.trim()) return;
        var paragraph = el("p");
        appendDescription(paragraph, description, start, end);
        box.appendChild(paragraph);
      }
    });
  }

  function renderModal() {
    modal.root.hidden = !openId;
    document.body.classList.toggle("is-locked", !!openId);
    if (!openId) return;

    var p = byId[openId];
    var qty = cart[p.id] || 0;
    var box = modal.body;
    box.textContent = "";

    box.appendChild(media(p));
    box.appendChild(el("h2", "modal__name", p.name));
    box.appendChild(el("div", "card__price", money(p.price)));

    var text = el("div", "modal__text");
    var full = (p.sheetDescription && p.sheetDescription.full) || (p.details || []).join("\n");
    renderText(text, full);
    box.appendChild(text);

    if (p.link) {
      var a = document.createElement("a");
      a.className = "modal__link";
      a.href = p.link;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = "Страница товара ↗";
      box.appendChild(a);
    }

    var foot = el("div", "modal__foot");
    if (qty) {
      foot.appendChild(stepper(p.id));
      foot.appendChild(el("div", "muted", "в корзине на " + money(p.price * qty)));
    } else {
      var add = el("button", "btn btn--primary btn--wide", "В корзину");
      add.type = "button";
      add.addEventListener("click", function () { setQty(p.id, 1); });
      foot.appendChild(add);
    }
    box.appendChild(foot);
  }

  /* ---------------- корзина: вид ---------------- */

  function renderCart() {
    var items = lines();
    $("[data-cart-empty]").hidden = items.length > 0;
    $("[data-cart-filled]").hidden = items.length === 0;

    var list = $("[data-cart-list]");
    list.textContent = "";

    items.forEach(function (l) {
      var li = el("li", "cart-item");

      var img = document.createElement("img");
      img.className = "cart-item__img";
      img.src = l.image || "";
      img.alt = "";
      img.addEventListener("error", function () { img.style.visibility = "hidden"; });
      li.appendChild(img);

      var main = el("div", "cart-item__main");
      main.appendChild(el("div", "cart-item__name", l.name));
      var warehouse = byId[l.id].warehouse;
      if (warehouse) main.appendChild(el("div", "cart-item__price", "Склад: " + warehouse));
      main.appendChild(el("div", "cart-item__price", money(l.price) + " за штуку"));
      li.appendChild(main);

      li.appendChild(stepper(l.id));
      li.appendChild(el("div", "cart-item__sum", money(l.sum)));

      var del = el("button", "cart-item__del", "×");
      del.type = "button";
      del.title = "Убрать";
      del.setAttribute("aria-label", "Убрать " + l.name);
      del.addEventListener("click", function () { setQty(l.id, 0); });
      li.appendChild(del);

      list.appendChild(li);
    });
  }

  /* ---------------- общий рендер ---------------- */

  function render() {
    var n = count(), sum = total();

    $$("[data-cart-total]").forEach(function (node) { node.textContent = money(sum); });
    $("[data-cart-count]").textContent = n;
    $("[data-cart-count-text]").textContent = n + " " + plural(n, "товар", "товара", "товаров");
    $("[data-totalbar]").hidden = !(n > 0 && currentView === "catalog");

    renderCatalog();
    renderCart();
    renderModal();
  }

  /* ---------------- навигация ---------------- */

  var currentView = "catalog";

  function show(view) {
    currentView = view;
    openId = null;
    modal.root.hidden = true;
    document.body.classList.remove("is-locked");
    $$("[data-view]").forEach(function (node) { node.hidden = node.getAttribute("data-view") !== view; });
    $("[data-totalbar]").hidden = !(count() > 0 && view === "catalog");
    window.scrollTo(0, 0);
  }

  document.addEventListener("click", function (e) {
    var trigger = e.target.closest("[data-nav]");
    if (!trigger) return;
    e.preventDefault();
    show(trigger.getAttribute("data-nav"));
  });

  /* ---------------- валидация формы ---------------- */

  var RULES = {
    name: function (v) {
      if (!v) return "Укажите ФИО";
      if (v.length < 3) return "Слишком коротко";
      return "";
    },
    email: function (v) {
      if (!v) return "Укажите почту";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return "Похоже на опечатку в адресе";
      return "";
    },
    phone: function (v) {
      if (!v) return "Укажите телефон";
      if ((v.match(/\d/g) || []).length < 10) return "Нужен номер целиком, с кодом";
      return "";
    },
    telegram: function (v) {
      if (!v) return "Укажите ник в телеграме";
      if (!/^@?[a-zA-Z0-9_]{4,}$/.test(v.replace(/^https?:\/\/t\.me\//, ""))) return "Например: @username";
      return "";
    },
    doterraId: function (v) {
      return v && !/^\d+$/.test(v) ? "Укажите ID цифрами" : "";
    },
    birthDate: function (v, input) {
      if (input.validity.badInput || (v && !/^\d{4}-\d{2}-\d{2}$/.test(v))) return "Укажите дату рождения";
      if (v && v > localToday()) return "Дата рождения не может быть в будущем";
      return "";
    },
    address: function (v) {
      if (!v) return "Укажите адрес доставки";
      return "";
    },
    consent: function (v, input) {
      return input.checked ? "" : "Без согласия заказ оформить нельзя";
    }
  };

  function fieldOf(input) { return input.closest(".field"); }

  function validateField(input) {
    var rule = RULES[input.name];
    if (!rule) return true;
    var msg = rule(input.value.trim(), input);
    var field = fieldOf(input);
    field.classList.toggle("field--invalid", !!msg);
    var slot = $("[data-error]", field);
    if (slot) slot.textContent = msg;
    return !msg;
  }

  var form = $("[data-order-form]");

  function localToday() {
    var now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }

  /* ---------------- данные покупателя ---------------- */

  function formFields() {
    return $$("input, textarea", form).filter(function (node) {
      return node.name && node.type !== "checkbox" && node.name !== "doterraId" && node.name !== "birthDate";
    });
  }

  function saveCustomer() {
    var data = {};
    formFields().forEach(function (node) {
      data[node.name] = node.value;
    });
    try { localStorage.setItem(FORM_KEY, JSON.stringify(data)); } catch (e) {}
  }

  function loadCustomer() {
    var data;
    try { data = JSON.parse(localStorage.getItem(FORM_KEY) || "{}"); } catch (e) { return; }
    formFields().forEach(function (node) {
      if (typeof data[node.name] === "string") node.value = data[node.name];
    });
  }

  function forgetCustomer() {
    try { localStorage.removeItem(FORM_KEY); } catch (e) {}
  }

  form.addEventListener("input", saveCustomer);
  form.addEventListener("change", saveCustomer);

  form.addEventListener("input", function (e) {
    if (fieldOf(e.target) && fieldOf(e.target).classList.contains("field--invalid")) validateField(e.target);
  });
  form.addEventListener("blur", function (e) {
    if (e.target.name && RULES[e.target.name]) validateField(e.target);
  }, true);

  /* ---------------- отправка ---------------- */

  function normTelegram(v) {
    v = v.trim().replace(/^https?:\/\/t\.me\//, "");
    return v && v[0] !== "@" ? "@" + v : v;
  }

  function payload() {
    var data = new FormData(form);
    return {
      customer: {
        name: (data.get("name") || "").trim(),
        email: (data.get("email") || "").trim(),
        phone: (data.get("phone") || "").trim(),
        telegram: normTelegram(data.get("telegram") || ""),
        doterraId: (data.get("doterraId") || "").trim(),
        birthDate: data.get("birthDate") || "",
        address: (data.get("address") || "").trim(),
        cdek: (data.get("cdek") || "").trim(),
        comment: (data.get("comment") || "").trim(),
        consent: form.elements.consent.checked
      },
      items: lines().map(function (l) {
        return { id: l.id, name: l.name, price: l.price, qty: l.qty, sum: l.sum };
      }),
      total: total(),
      count: count(),
      page: location.href
    };
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();

    var ok = true;
    $$("input, textarea", form).forEach(function (input) {
      if (RULES[input.name] && !validateField(input)) ok = false;
    });

    var formError = $("[data-form-error]");
    formError.hidden = true;

    if (!ok) {
      var first = $(".field--invalid input, .field--invalid textarea", form);
      if (first) {
        first.focus();
        if (first.type === "checkbox") first.scrollIntoView({ block: "center" });
      }
      return;
    }
    if (!count()) return;

    var order = payload();
    if (window.CONFIG && window.CONFIG.ORDER_ENDPOINT && !accountFieldsSupported &&
        (order.customer.doterraId || order.customer.birthDate)) {
      formError.textContent = "Сохранение ID doTerra и даты рождения пока недоступно. Попробуйте обновить страницу.";
      formError.hidden = false;
      return;
    }

    var btn = $("[data-submit]", form);
    var label = btn.innerHTML;
    btn.disabled = true;
    btn.textContent = "Отправляем…";

    send(order).then(function (res) {
      cart = {};
      save();
      form.reset();
      forgetCustomer();
      var id = res.orderId;
      $("[data-order-id]").textContent = /^\d+$/.test(String(id)) ? "№" + id : (id || "принят");
      render();
      show("done");
    }).catch(function (err) {
      console.error(err);
      formError.textContent = "Не получилось отправить заказ. Проверьте интернет и попробуйте ещё раз — корзина сохранена.";
      formError.hidden = false;
    }).then(function () {
      btn.disabled = false;
      btn.innerHTML = label;
      $$("[data-cart-total]").forEach(function (node) { node.textContent = money(total()); });
    });
  });

  function send(order) {
    var url = (window.CONFIG && window.CONFIG.ORDER_ENDPOINT) || "";

    if (!url) {                         // адрес ещё не прописан — работаем вхолостую
      console.warn("CONFIG.ORDER_ENDPOINT пуст, заказ никуда не отправлен");
      return Promise.resolve({ orderId: "без номера (тестовый режим)" });
    }

    return fetch(url, {
      method: "POST",
      // text/plain — чтобы браузер не слал preflight-запрос, который Apps Script не умеет
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(order)
    }).then(function (r) {
      return r.text().then(function (text) {
        var data;
        try { data = JSON.parse(text); } catch (e) { throw new Error("Непонятный ответ сервера: " + text.slice(0, 200)); }
        if (!r.ok || !data.ok) throw new Error(data.error || ("HTTP " + r.status));
        return data;
      });
    });
  }

  /* ---------------- каталог из таблицы ---------------- */

  /**
   * Актуальные цены, склады, описания и порядок берём из «Прайса». Пока ответ
   * не получен, используем данные из products.js.
   */
  function refreshCatalog() {
    var url = (window.CONFIG && window.CONFIG.ORDER_ENDPOINT) || "";
    if (!url) return;

    fetch(url, { cache: "no-store" }).then(function (r) {
      return r.json();
    }).then(function (data) {
      if (!data || !data.ok) return;
      accountFieldsSupported = data.accountFields === true;

      var changed = false;
      PRODUCTS.forEach(function (p) {
        var price = Number(data.prices && data.prices[p.id]);
        if (isFinite(price) && price > 0 && price !== p.price) {
          p.price = price;
          changed = true;
        }
        if (data.warehouses) {
          var warehouse = data.warehouses[p.id] || "";
          if (warehouse !== p.warehouse) {
            p.warehouse = warehouse;
            changed = true;
          }
        }
        if (data.descriptions && data.descriptions[p.id]) {
          p.sheetDescription = data.descriptions[p.id];
          changed = true;
        }
      });
      if (Array.isArray(data.productOrder)) {
        var ranks = new Map(data.productOrder.map(function (id, index) { return [id, index]; }));
        var fallbackRank = data.productOrder.length;
        var sorted = PRODUCTS.slice().sort(function (a, b) {
          var first = ranks.has(a.id) ? ranks.get(a.id) : fallbackRank;
          var second = ranks.has(b.id) ? ranks.get(b.id) : fallbackRank;
          return first - second;
        });
        if (sorted.some(function (p, index) { return p !== PRODUCTS[index]; })) {
          PRODUCTS = sorted;
          changed = true;
        }
      }
      if (changed) render();
    }).catch(function (err) {
      console.warn("Не удалось обновить каталог из таблицы:", err);
    });
  }

  /* ---------------- старт ---------------- */

  loadCustomer();
  render();
  refreshCatalog();
})();

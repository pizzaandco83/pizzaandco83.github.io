/* Éditeur de carte Dex Studio.
   Modifie le fichier carte.txt du site par l'API GitHub, avec un code d'accès
   limité à ce seul site. Aucun script tiers, aucune donnée envoyée ailleurs. */
(function (root) {
  'use strict';

  /* ================================================================
     1. Lecture et écriture du format carte.txt
     ================================================================ */

  function trim(x) { return String(x).trim(); }

  // Une valeur sur une seule ligne, sans « | » (qui sépare les champs).
  function clean(s) {
    return String(s == null ? '' : s).replace(/[\r\n\t]+/g, ' ').replace(/\|/g, '/').replace(/\s{2,}/g, ' ').trim();
  }
  // Un nom ne doit pas être pris pour un commentaire, un onglet, une rubrique ou une note.
  function cleanName(s) {
    var v = clean(s);
    while (/^(#|=|--)/.test(v)) v = v.replace(/^(#+|=+|-{2,})\s*/, '');
    if (/^(note|tags)\s*:/i.test(v)) v = v.replace(/:/, ' -');
    return v;
  }
  function cleanKey(s) { return clean(s).replace(/:/g, ''); }

  function parse(text) {
    var m = { infos: null, tabs: [], hours: null };
    var tab = null, card = null, sec = '';
    String(text).replace(/^﻿/, '').replace(/\r/g, '').split('\n').forEach(function (raw) {
      var line = raw.trim();
      if (!line || line.charAt(0) === '#') return;
      if (line.indexOf('==') === 0) {
        var name = line.replace(/^=+/, '').trim();
        if (/^horaires$/i.test(name)) { sec = 'hours'; m.hours = m.hours || []; return; }
        if (/^infos$/i.test(name)) { sec = 'infos'; m.infos = m.infos || []; return; }
        sec = 'tab'; tab = { name: name, cards: [] }; m.tabs.push(tab); card = null;
        return;
      }
      if (sec === 'infos') {
        var k = line.indexOf(':');
        if (k > 0) m.infos.push({ key: line.slice(0, k).trim(), value: line.slice(k + 1).trim() });
        return;
      }
      if (sec === 'hours') {
        var h = line.split('|');
        m.hours.push({ label: h[0].trim(), text: h.slice(1).join('|').trim() });
        return;
      }
      if (!tab) { tab = { name: 'La carte', cards: [] }; m.tabs.push(tab); sec = 'tab'; }
      if (line.indexOf('--') === 0) {
        var c = line.replace(/^-+/, '').split('|').map(trim);
        card = { title: c[0], sub: '', photo: '', items: [] };
        c.slice(1).forEach(function (x) {
          if (/^photo\s*=/i.test(x)) card.photo = x.replace(/^photo\s*=\s*/i, '');
          else if (x && !card.sub) card.sub = x;
        });
        tab.cards.push(card);
        return;
      }
      if (!card) { card = { title: '', sub: '', photo: '', items: [] }; tab.cards.push(card); }
      var mm;
      if ((mm = line.match(/^note\s*:\s*(.*)$/i))) { card.items.push({ type: 'note', text: mm[1] }); return; }
      if ((mm = line.match(/^tags\s*:\s*(.*)$/i))) { card.items.push({ type: 'tags', text: mm[1] }); return; }
      var f = line.split('|').map(trim);
      var isNew = f.slice(1).some(function (x) { return /^nouveau$/i.test(x); });
      f = f.map(function (x) { return /^nouveau$/i.test(x) ? '' : x; });
      card.items.push({ type: 'dish', name: f[0], price: f[1] || '', desc: f[2] || '', isNew: isNew });
    });
    return m;
  }

  function serialize(m, siteName) {
    var o = [];
    o.push('#  ================================================================');
    o.push('#   CONTENU MODIFIABLE DU SITE' + (siteName ? ' : ' + clean(siteName).toUpperCase() : ''));
    o.push('#  ================================================================');
    o.push('#');
    o.push('#   Le plus simple : la page « Modifier la carte » du site (adresse du site + /modifier).');
    o.push('#   Sinon, modifiez ce fichier puis cliquez sur « Commit changes ».');
    o.push('#   Un plat par ligne : Nom | prix | description | nouveau');
    o.push('');
    if (m.infos) {
      o.push('== INFOS');
      m.infos.forEach(function (i) { if (cleanKey(i.key)) o.push(cleanKey(i.key) + ': ' + clean(i.value)); });
      o.push('');
    }
    m.tabs.forEach(function (tab) {
      o.push('== ' + (cleanName(tab.name) || 'La carte'));
      tab.cards.forEach(function (card, ci) {
        var title = cleanName(card.title), sub = clean(card.sub), photo = clean(card.photo);
        if (title || sub || photo || ci > 0) {
          var parts = [title];
          if (sub) parts.push(sub);
          if (photo) parts.push('photo=' + photo);
          o.push(('-- ' + parts.join(' | ')).replace(/\s+$/, ''));
        }
        card.items.forEach(function (it) {
          if (it.type === 'note') { if (clean(it.text)) o.push('note: ' + clean(it.text)); return; }
          if (it.type === 'tags') { if (clean(it.text)) o.push('tags: ' + clean(it.text)); return; }
          var name = cleanName(it.name);
          if (!name) return;
          var f = [name, clean(it.price), clean(it.desc)];
          if (it.isNew) f.push('nouveau');
          else while (f.length > 1 && !f[f.length - 1]) f.pop();
          o.push(f.join(' | '));
        });
      });
      o.push('');
    });
    if (m.hours) {
      o.push('#  ================================================================');
      o.push('#   HORAIRES  (jour | horaires)   écrivez « Fermé » pour un jour fermé');
      o.push('#  ================================================================');
      o.push('');
      o.push('== HORAIRES');
      m.hours.forEach(function (h) { o.push(clean(h.label) + ' | ' + (clean(h.text) || 'Fermé')); });
      o.push('');
    }
    return o.join('\n');
  }

  // « 12 » → « 12,00 € », « 9.5 » → « 9,50 € » ; le reste ne change pas.
  function formatPrice(v) {
    var s = clean(v);
    var m = s.match(/^(\d{1,4})(?:[.,](\d{1,2}))?\s*(?:€|eur|euros?)?$/i);
    if (!m) return s;
    var cents = (m[2] || '').padEnd(2, '0');
    return m[1] + ',' + cents + ' €';
  }

  // Même lecture des heures que le site (« 17h30 – 21h30, 23h – 2h »).
  function slots(text) {
    var out = [], re = /(\d{1,2})\s*h\s*(\d{2})?\s*[–—-]\s*(\d{1,2})\s*h\s*(\d{2})?/gi, m;
    while ((m = re.exec(text))) out.push([m[1], m[2], m[3], m[4]]);
    return out;
  }

  var api = { parse: parse, serialize: serialize, formatPrice: formatPrice, slots: slots, clean: clean, cleanName: cleanName };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  root.DexEditeur = api;

  /* ================================================================
     2. Configuration et accès à GitHub
     ================================================================ */

  function meta(n) { var e = document.querySelector('meta[name="' + n + '"]'); return e ? e.getAttribute('content') : ''; }
  var host = location.hostname;
  var CFG = {
    site: meta('dex-site') || 'votre site',
    repo: meta('dex-repo') || (/\.github\.io$/.test(host) ? host.split('.')[0] + '/' + host : ''),
    file: meta('dex-file') || 'carte.txt',
    branch: meta('dex-branch') || 'main',
    url: meta('dex-url') || (location.origin + '/'),
    contact: meta('dex-contact') || 'Titouan (Dex Studio)'
  };
  var API = 'https://api.github.com/repos/' + CFG.repo + '/contents/' + CFG.file;
  var KEY = 'dex-editeur:' + CFG.repo;

  function store(kind) { try { return window[kind]; } catch (e) { return null; } }
  function getSaved() {
    var v = null;
    ['localStorage', 'sessionStorage'].forEach(function (k) { var s = store(k); try { if (!v && s) v = s.getItem(KEY); } catch (e) { } });
    return v;
  }
  function save(token, remember) {
    forget();
    var s = store(remember ? 'localStorage' : 'sessionStorage');
    try { if (s) s.setItem(KEY, token); } catch (e) { }
  }
  function forget() {
    ['localStorage', 'sessionStorage'].forEach(function (k) { var s = store(k); try { if (s) s.removeItem(KEY); } catch (e) { } });
  }

  function b64decode(b) {
    var bin = atob(String(b).replace(/\s/g, '')), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8').decode(bytes);
  }
  function b64encode(t) {
    var bytes = new TextEncoder().encode(t), bin = '';
    for (var i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }

  function gh(method, token, body) {
    var opt = {
      method: method,
      cache: 'no-store',
      headers: { 'Accept': 'application/vnd.github+json', 'Authorization': 'Bearer ' + token, 'X-GitHub-Api-Version': '2022-11-28' }
    };
    if (body) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
    var url = API + (method === 'GET' ? '?ref=' + encodeURIComponent(CFG.branch) + '&t=' + Date.now() : '');
    return fetch(url, opt).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, json: j }; });
    }, function () { return { status: 0, json: {} }; });
  }

  /* ================================================================
     3. Petits outils d'interface
     ================================================================ */

  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'text') e.textContent = v;
      else if (k === 'class') e.className = v;
      else if (k.indexOf('on') === 0) e.addEventListener(k.slice(2), v);
      else if (v === true) e.setAttribute(k, '');
      else e.setAttribute(k, v);
    });
    (kids || []).forEach(function (c) { if (c != null) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  var uid = 0;
  function nextId(p) { uid += 1; return (p || 'f') + uid; }

  // Un champ avec son étiquette (et une aide facultative).
  function field(label, value, onInput, o) {
    o = o || {};
    var id = nextId('c');
    var input = o.multi
      ? el('textarea', { id: id, rows: o.rows || 2, placeholder: o.placeholder || null })
      : el('input', { id: id, type: o.type || 'text', inputmode: o.inputmode || null, placeholder: o.placeholder || null, autocomplete: 'off' });
    input.value = value || '';
    input.addEventListener('input', function () { onInput(input.value, input); if (o.multi) grow(input); });
    if (o.onBlur) input.addEventListener('blur', function () { o.onBlur(input); });
    var kids = [el('label', { for: id, text: label }), input];
    if (o.help) { var hid = nextId('h'); input.setAttribute('aria-describedby', hid); kids.push(el('p', { class: 'aide', id: hid, text: o.help })); }
    return el('div', { class: 'champ' + (o.cls ? ' ' + o.cls : '') }, kids);
  }

  function copy(o) { return JSON.parse(JSON.stringify(o)); }

  // Les zones de texte s'agrandissent pour montrer tout le texte.
  function grow(t) {
    if (!t.offsetParent) return;
    t.style.height = 'auto';
    t.style.height = (t.scrollHeight + 3) + 'px';
  }
  function growAll(scope) { [].forEach.call(scope.querySelectorAll('textarea'), grow); }
  document.addEventListener('toggle', function (e) { if (e.target.tagName === 'DETAILS' && e.target.open) growAll(e.target); }, true);

  /* ================================================================
     4. L'application
     ================================================================ */

  var S = { token: null, sha: null, model: null, saved: '', view: 0, busy: false };
  var open = typeof WeakSet !== 'undefined' ? new WeakSet() : null;
  var app = document.getElementById('app');
  var toastTimer = null;

  function current() { return serialize(S.model, CFG.site); }
  function dirty() { return !!S.model && current() !== S.saved; }

  document.title = 'Modifier la carte · ' + CFG.site;
  [].forEach.call(document.querySelectorAll('[data-site]'), function (e) { e.textContent = CFG.site; });
  [].forEach.call(document.querySelectorAll('[data-site-url]'), function (e) { e.setAttribute('href', CFG.url); });

  window.addEventListener('beforeunload', function (e) { if (dirty()) { e.preventDefault(); e.returnValue = ''; } });

  function toast(msg, action) {
    var t = document.getElementById('toast');
    t.replaceChildren(el('span', { text: msg }));
    if (action && action.href) t.appendChild(el('a', { class: 'toast-btn', href: action.href, target: '_blank', rel: 'noopener noreferrer', text: action.label }));
    else if (action) t.appendChild(el('button', { type: 'button', class: 'toast-btn', text: action.label, onclick: function () { action.run(); hideToast(); } }));
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, action ? 8000 : 4000);
  }
  function hideToast() { var t = document.getElementById('toast'); t.hidden = true; }

  /* ----- Connexion ----- */

  function showLogin(msg) {
    S.token = null;
    document.body.classList.remove('connecte');
    var input = el('input', { id: 'code', type: 'password', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', required: true });
    var keep = el('input', { id: 'garder', type: 'checkbox', checked: true });
    var err = el('p', { class: 'erreur', role: 'alert', text: msg || '' });
    if (!msg) err.hidden = true;
    var btn = el('button', { type: 'submit', class: 'btn btn-plein', text: 'Se connecter' });
    var form = el('form', { class: 'connexion', novalidate: true }, [
      el('h1', { text: 'Modifier la carte' }),
      el('p', { class: 'chapo' }, ['Changez vos prix, vos plats et vos horaires. Le site de ', el('strong', { text: CFG.site }), ' se met à jour tout seul.']),
      el('div', { class: 'champ' }, [el('label', { for: 'code', text: 'Code d’accès' }), input,
        el('p', { class: 'aide', text: 'Le code vous a été donné par ' + CFG.contact + '.' })]),
      el('div', { class: 'case' }, [keep, el('label', { for: 'garder', text: 'Rester connecté sur ce téléphone' })]),
      err, btn
    ]);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var code = input.value.trim();
      if (!code) { err.textContent = 'Tapez votre code d’accès.'; err.hidden = false; input.focus(); return; }
      btn.disabled = true; btn.textContent = 'Connexion…'; err.hidden = true;
      load(code).then(function (r) {
        btn.disabled = false; btn.textContent = 'Se connecter';
        if (r === true) { save(code, keep.checked); return; }
        err.textContent = r; err.hidden = false; input.select();
      });
    });
    app.replaceChildren(form);
    input.focus();
  }

  function errorText(status) {
    if (status === 0) return 'Pas de connexion à internet. Vérifiez le réseau et réessayez.';
    if (status === 401) return 'Ce code ne marche pas ou n’est plus valable. Demandez un nouveau code à ' + CFG.contact + '.';
    if (status === 403 || status === 404) return 'Ce code ne permet pas de modifier ce site. Demandez le bon code à ' + CFG.contact + '.';
    return 'GitHub ne répond pas pour l’instant (erreur ' + status + '). Réessayez dans une minute.';
  }

  // Charge carte.txt ; renvoie true, ou un message d'erreur.
  function load(token) {
    return gh('GET', token).then(function (r) {
      if (r.status !== 200 || !r.json || !r.json.content) return errorText(r.status);
      S.token = token;
      S.sha = r.json.sha;
      S.model = parse(b64decode(r.json.content));
      S.saved = current();
      showApp();
      return true;
    });
  }

  /* ----- Écran principal ----- */

  function sections() {
    var list = S.model.tabs.map(function (t, i) { return { kind: 'tab', index: i, name: t.name || 'La carte' }; });
    if (S.model.hours) list.push({ kind: 'hours', name: 'Horaires' });
    if (S.model.infos) list.push({ kind: 'infos', name: 'Infos du site' });
    return list;
  }

  function showApp() {
    document.body.classList.add('connecte');
    var secs = sections();
    if (S.view >= secs.length) S.view = 0;
    var nav = el('nav', { class: 'onglets', 'aria-label': 'Parties de la carte' });
    secs.forEach(function (s, i) {
      nav.appendChild(el('button', {
        type: 'button', class: 'onglet', 'aria-current': i === S.view ? 'true' : null, text: s.name,
        onclick: function () { S.view = i; hideToast(); showApp(); window.scrollTo(0, 0); }
      }));
    });
    var s = secs[S.view], body;
    if (s.kind === 'tab') body = viewTab(S.model.tabs[s.index]);
    else if (s.kind === 'hours') body = viewHours();
    else body = viewInfos();
    app.replaceChildren(nav, body, viewFooter());
    growAll(app);
    var cur = nav.querySelector('[aria-current]');
    if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest', inline: 'center' });
    refreshBar();
  }

  function refreshBar() {
    var bar = document.getElementById('barre');
    var d = dirty();
    bar.hidden = !S.model;
    bar.classList.toggle('a-enregistrer', d);
    document.getElementById('etat').textContent = d ? 'Pas encore enregistré' : 'Tout est enregistré';
    document.getElementById('enregistrer').disabled = !d || S.busy;
    document.getElementById('annuler').hidden = !d;
  }

  // Les changements de structure (ajout, suppression, déplacement) peuvent être annulés.
  function change(label, fn) {
    var before = copy(S.model);
    fn();
    showApp();
    if (label) toast(label, { label: 'Annuler', run: function () { S.model = before; showApp(); } });
  }

  function move(arr, i, d) {
    var j = i + d;
    if (j < 0 || j >= arr.length) return false;
    var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    return true;
  }

  function isPizzaTab(tab) {
    if (/pizz/i.test(tab.name)) return true;
    return /pizz/i.test(CFG.site) && S.model.tabs.indexOf(tab) === 0 && !/dessert|boisson|gnocchi/i.test(tab.name);
  }

  function viewTab(tab) {
    var wrap = el('section', { class: 'partie' });
    wrap.appendChild(el('h2', { text: tab.name || 'La carte' }));
    if (!tab.cards.length) wrap.appendChild(el('p', { class: 'vide', text: 'Cette partie est vide. Ajoutez une rubrique pour commencer.' }));
    tab.cards.forEach(function (card, ci) { wrap.appendChild(viewCard(tab, card, ci)); });
    wrap.appendChild(el('button', {
      type: 'button', class: 'btn btn-trait btn-large', text: '+ Ajouter une rubrique',
      onclick: function () {
        var c = { title: 'Nouvelle rubrique', sub: '', photo: '', items: [] };
        change(null, function () { tab.cards.push(c); if (open) open.add(c); });
        var all = app.querySelectorAll('.rubrique');
        var last = all[all.length - 1];
        if (last) { last.scrollIntoView({ block: 'start' }); var t = last.querySelector('.options input'); if (t) { t.focus(); t.select(); } }
      }
    }));
    return wrap;
  }

  function viewCard(tab, card, ci) {
    var box = el('div', { class: 'rubrique' });
    var h3 = el('h3', { class: 'rubrique-titre' });
    var sub = el('p', { class: 'rubrique-sous' });
    function syncHead() {
      h3.textContent = card.title || 'Rubrique sans titre';
      h3.classList.toggle('vide', !card.title);
      sub.textContent = card.sub || '';
      sub.hidden = !card.sub;
    }
    syncHead();
    box.appendChild(el('div', { class: 'rubrique-tete' }, [h3, sub]));

    var list = el('ul', { class: 'plats', role: 'list' });
    var dishes = card.items.filter(function (it) { return it.type === 'dish'; });
    card.items.forEach(function (it, ii) {
      if (it.type === 'dish') list.appendChild(viewDish(tab, card, it, dishes.indexOf(it), dishes.length));
      else if (it.type === 'note') list.appendChild(el('li', { class: 'note' }, [
        field('Petit texte sous la rubrique', it.text, function (v) { it.text = v; refreshBar(); }, { multi: true, rows: 3 }),
        el('button', { type: 'button', class: 'lien', text: 'Retirer ce texte', onclick: function () { change('Texte retiré.', function () { card.items.splice(ii, 1); }); } })
      ]));
      else list.appendChild(el('li', { class: 'note' }, [
        field('Étiquettes (séparées par des virgules)', it.text, function (v) { it.text = v; refreshBar(); })
      ]));
    });
    box.appendChild(list);

    var word = isPizzaTab(tab) ? 'une pizza' : 'un plat';
    box.appendChild(el('button', {
      type: 'button', class: 'btn btn-trait', text: '+ Ajouter ' + word,
      onclick: function () {
        var d = { type: 'dish', name: '', price: '', desc: '', isNew: false };
        var last = -1;
        card.items.forEach(function (x, k) { if (x.type === 'dish') last = k; });
        change(null, function () { card.items.splice(last + 1, 0, d); if (open) open.add(d); });
        var f = app.querySelector('[data-new="1"] input');
        if (f) { f.focus(); f.closest('details').scrollIntoView({ block: 'center' }); }
      }
    }));

    var hasNote = card.items.some(function (it) { return it.type === 'note'; });
    var opts = el('details', { class: 'options' }, [el('summary', { text: 'Titre et options de la rubrique' })]);
    if (open && open.has(card)) opts.open = true;
    opts.addEventListener('toggle', function () { if (!open) return; if (opts.open) open.add(card); else open.delete(card); });
    opts.appendChild(field('Titre de la rubrique', card.title, function (v) { card.title = v; syncHead(); refreshBar(); }, { cls: 'champ-titre' }));
    opts.appendChild(field('Sous-titre (facultatif)', card.sub, function (v) { card.sub = v; syncHead(); refreshBar(); }));
    var row = el('div', { class: 'actions' });
    if (!hasNote) row.appendChild(el('button', { type: 'button', class: 'btn btn-discret', text: 'Ajouter un petit texte', onclick: function () { change(null, function () { card.items.push({ type: 'note', text: '' }); }); } }));
    row.appendChild(el('button', { type: 'button', class: 'btn btn-discret', text: 'Monter la rubrique', disabled: ci === 0, onclick: function () { change(null, function () { move(tab.cards, ci, -1); }); } }));
    row.appendChild(el('button', { type: 'button', class: 'btn btn-discret', text: 'Descendre la rubrique', disabled: ci === tab.cards.length - 1, onclick: function () { change(null, function () { move(tab.cards, ci, 1); }); } }));
    row.appendChild(el('button', {
      type: 'button', class: 'btn btn-danger', text: 'Supprimer la rubrique',
      onclick: function () { change('Rubrique « ' + (card.title || 'sans titre') + ' » supprimée.', function () { tab.cards.splice(ci, 1); }); }
    }));
    opts.appendChild(row);
    box.appendChild(opts);
    return box;
  }

  function viewDish(tab, card, d, di, count) {
    var name = el('span', { class: 'plat-nom' });
    var price = el('span', { class: 'plat-prix' });
    var badge = el('span', { class: 'badge', text: 'Nouveau' });
    function sync() {
      name.textContent = d.name || (isPizzaTab(tab) ? 'Nouvelle pizza' : 'Nouveau plat');
      name.classList.toggle('vide', !d.name);
      price.textContent = d.price || '';
      badge.hidden = !d.isNew;
    }
    sync();
    var det = el('details', { class: 'plat', 'data-new': (open && open.has(d) && !d.name) ? '1' : null }, [
      el('summary', null, [el('span', { class: 'plat-ligne' }, [name, badge]), price])
    ]);
    if (open && open.has(d)) det.open = true;
    det.addEventListener('toggle', function () { if (!open) return; if (det.open) open.add(d); else open.delete(d); });

    var isNewBox = el('input', { type: 'checkbox', id: nextId('n'), checked: !!d.isNew });
    isNewBox.addEventListener('change', function () { d.isNew = isNewBox.checked; sync(); refreshBar(); });

    var idx = card.items.indexOf(d);
    var form = el('div', { class: 'plat-form' }, [
      field('Nom', d.name, function (v) { d.name = v; sync(); refreshBar(); }),
      field('Prix', d.price, function (v) { d.price = v; sync(); refreshBar(); }, {
        inputmode: 'decimal', placeholder: '12,50 €', help: 'Tapez juste le nombre : 12,5 devient 12,50 €.',
        onBlur: function (inp) { var f = formatPrice(inp.value); if (f !== inp.value) { inp.value = f; d.price = f; sync(); refreshBar(); } }
      }),
      field('Ingrédients ou description', d.desc, function (v) { d.desc = v; refreshBar(); }, { multi: true, rows: 3 }),
      el('div', { class: 'case' }, [isNewBox, el('label', { for: isNewBox.id, text: 'Afficher l’étiquette « Nouveau »' })]),
      el('div', { class: 'actions' }, [
        el('button', { type: 'button', class: 'btn btn-discret', text: 'Monter', disabled: di === 0, 'aria-label': 'Monter ' + (d.name || 'ce plat'),
          onclick: function () { change(null, function () { swapDish(card, d, -1); }); } }),
        el('button', { type: 'button', class: 'btn btn-discret', text: 'Descendre', disabled: di === count - 1, 'aria-label': 'Descendre ' + (d.name || 'ce plat'),
          onclick: function () { change(null, function () { swapDish(card, d, 1); }); } }),
        el('button', { type: 'button', class: 'btn btn-danger', text: 'Supprimer', 'aria-label': 'Supprimer ' + (d.name || 'ce plat'),
          onclick: function () { change('« ' + (d.name || 'Plat sans nom') + ' » supprimé.', function () { card.items.splice(idx, 1); }); } })
      ])
    ]);
    det.appendChild(form);
    return el('li', null, [det]);
  }

  // Échange un plat avec le plat voisin (les petits textes restent à leur place).
  function swapDish(card, d, dir) {
    var pos = [];
    card.items.forEach(function (x, k) { if (x.type === 'dish') pos.push(k); });
    var i = pos.indexOf(card.items.indexOf(d)), j = i + dir;
    if (j < 0 || j >= pos.length) return;
    var a = pos[i], b = pos[j], t = card.items[a];
    card.items[a] = card.items[b]; card.items[b] = t;
  }

  function viewHours() {
    var wrap = el('section', { class: 'partie' });
    wrap.appendChild(el('h2', { text: 'Horaires' }));
    wrap.appendChild(el('p', { class: 'chapo', text: 'Le site calcule tout seul « Ouvert » ou « Fermé » avec ces horaires. Pour deux services : 11h30 – 14h, 18h – 22h.' }));
    var list = el('div', { class: 'jours' });
    S.model.hours.forEach(function (h) {
      var closed = /^ferm/i.test(h.text.trim());
      var keep = closed ? '' : h.text;
      var id = nextId('j'), cid = nextId('f');
      var input = el('input', { id: id, type: 'text', autocomplete: 'off', placeholder: closed ? 'Fermé' : '17h30 – 21h30', disabled: closed });
      input.value = closed ? '' : h.text;
      var warn = el('p', { class: 'avert', role: 'status' });
      function check() {
        var bad = !/^ferm/i.test(h.text) && !slots(h.text).length;
        warn.textContent = bad ? 'Écrivez les heures comme ceci : 17h30 – 21h30.' : '';
        warn.hidden = !bad;
      }
      input.addEventListener('input', function () { h.text = input.value; keep = input.value; check(); refreshBar(); });
      var box = el('input', { type: 'checkbox', id: cid, checked: closed });
      box.addEventListener('change', function () {
        input.disabled = box.checked;
        input.placeholder = box.checked ? 'Fermé' : '17h30 – 21h30';
        h.text = box.checked ? 'Fermé' : (keep || '');
        input.value = box.checked ? '' : h.text;
        check(); refreshBar();
        if (!box.checked) input.focus();
      });
      check();
      list.appendChild(el('div', { class: 'jour' }, [
        el('label', { for: id, class: 'jour-nom', text: h.label }),
        el('div', { class: 'jour-champs' }, [input, el('div', { class: 'case case-petite' }, [box, el('label', { for: cid, text: 'Fermé' })])]),
        warn
      ]));
    });
    wrap.appendChild(list);
    return wrap;
  }

  var INFOS = {
    annonce: ['Annonce en haut du site', 'Par exemple : « Fermé exceptionnellement ce soir ». Laissez vide pour ne rien afficher.', true],
    telephone: ['Téléphone', 'Change le numéro partout sur le site, et le bouton Appeler.', false, 'tel'],
    accroche: ['Phrase d’accueil', '', true],
    note_google: ['Note Google', 'Par exemple : 4,9'],
    avis_google: ['Nombre d’avis Google', ''],
    bandeau: ['Bandeau qui défile', 'Séparez les phrases par des virgules.', true],
    abonnes_instagram: ['Abonnés Instagram', ''],
    livraison: ['Livraison', '', true],
    paiement: ['Moyens de paiement', '', true]
  };
  function keyOf(s) { return String(s).trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''); }

  function viewInfos() {
    var wrap = el('section', { class: 'partie' });
    wrap.appendChild(el('h2', { text: 'Infos du site' }));
    var items = S.model.infos.slice().sort(function (a, b) { return (keyOf(a.key) === 'annonce' ? -1 : 0) - (keyOf(b.key) === 'annonce' ? -1 : 0); });
    items.forEach(function (i) {
      var k = keyOf(i.key), def = INFOS[k] || [i.key.replace(/_/g, ' ').replace(/^./, function (c) { return c.toUpperCase(); }), ''];
      wrap.appendChild(field(def[0], i.value, function (v) { i.value = v; refreshBar(); },
        { help: def[1] || null, multi: !!def[2], rows: 2, type: def[3] || 'text', inputmode: def[3] === 'tel' ? 'tel' : null, cls: k === 'annonce' ? 'champ-annonce' : null }));
    });
    return wrap;
  }

  function viewFooter() {
    return el('footer', { class: 'pied' }, [
      el('p', { text: 'Les changements apparaissent sur le site quelques minutes après l’enregistrement. Pour les photos ou la mise en page, écrivez à ' + CFG.contact + '.' }),
      el('div', { class: 'actions' }, [
        el('a', { class: 'btn btn-discret', href: CFG.url, target: '_blank', rel: 'noopener noreferrer', text: 'Voir le site' }),
        el('button', { type: 'button', class: 'btn btn-discret', text: 'Se déconnecter', onclick: function () {
          if (dirty()) { toast('Enregistrez ou annulez vos changements avant de vous déconnecter.'); return; }
          forget(); S.model = null; refreshBar(); showLogin();
        } })
      ])
    ]);
  }

  /* ----- Enregistrer ----- */

  function check() {
    var bad = null;
    S.model.tabs.forEach(function (tab, ti) {
      tab.cards.forEach(function (card) {
        card.items.forEach(function (it) {
          if (!bad && it.type === 'dish' && !clean(it.name) && (clean(it.price) || clean(it.desc))) bad = { tab: ti, item: it };
        });
      });
    });
    return bad;
  }

  function doSave() {
    if (S.busy || !dirty()) return;
    var bad = check();
    if (bad) {
      var secs = sections();
      S.view = secs.findIndex(function (s) { return s.kind === 'tab' && s.index === bad.tab; });
      if (open) open.add(bad.item);
      showApp();
      toast('Un plat n’a pas de nom. Donnez-lui un nom ou supprimez-le.');
      var f = app.querySelector('details.plat[open] input');
      if (f) f.focus();
      return;
    }
    var text = current();
    S.busy = true;
    var btn = document.getElementById('enregistrer');
    btn.textContent = 'Enregistrement…';
    refreshBar();
    gh('PUT', S.token, { message: 'Carte modifiée depuis la page Modifier la carte', content: b64encode(text), sha: S.sha, branch: CFG.branch }).then(function (r) {
      S.busy = false;
      btn.textContent = 'Enregistrer';
      if (r.status === 200 || r.status === 201) {
        S.sha = r.json && r.json.content ? r.json.content.sha : S.sha;
        S.saved = text;
        refreshBar();
        toast('Enregistré. Le site sera à jour d’ici quelques minutes.', { label: 'Voir le site', href: CFG.url });
        return;
      }
      refreshBar();
      if (r.status === 409 || r.status === 422) {
        conflict();
        return;
      }
      if (r.status === 401) { S.model = null; forget(); refreshBar(); showLogin(errorText(401)); return; }
      toast(errorText(r.status));
    });
  }

  function conflict() {
    var box = el('div', { class: 'conflit', role: 'alert' }, [
      el('p', { text: 'La carte a été modifiée ailleurs entre-temps (sur un autre téléphone, ou par ' + CFG.contact + '). Rechargez pour repartir de la dernière version. Vos derniers changements seront perdus.' }),
      el('button', { type: 'button', class: 'btn btn-plein', text: 'Recharger la carte', onclick: function () {
        load(S.token).then(function (r) { if (r !== true) toast(r); });
      } })
    ]);
    app.insertBefore(box, app.firstChild);
    window.scrollTo(0, 0);
  }

  document.getElementById('enregistrer').addEventListener('click', doSave);
  document.getElementById('annuler').addEventListener('click', function () {
    var before = S.model;
    S.model = parse(S.saved);
    showApp();
    toast('Changements annulés.', { label: 'Rétablir', run: function () { S.model = before; showApp(); } });
  });

  /* ----- Démarrage ----- */

  if (!CFG.repo) { app.replaceChildren(el('p', { class: 'erreur', text: 'Cette page ne sait pas quel site modifier.' })); return; }
  var saved = getSaved();
  if (saved) {
    app.replaceChildren(el('p', { class: 'chargement', text: 'Chargement de la carte…' }));
    load(saved).then(function (r) { if (r !== true) { if (/code/.test(r)) forget(); showLogin(r); } });
  } else showLogin();
})(this);

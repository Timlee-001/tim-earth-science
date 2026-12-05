/* dc-lite.js — Tim地科教具 用的小型樣板執行器
   讓教具頁面在一般瀏覽器中執行：{{ }} 填值、sc-for 重複、sc-if 條件、事件、ref、
   以及 class Component extends DCLogic 的狀態更新。 */
(function () {
  'use strict';
  var HOLE = /\{\{\s*([^}]+?)\s*\}\}/g;
  var WHOLE = /^\s*\{\{\s*([^}]+?)\s*\}\}\s*$/;

  // ---------- 取值 ----------
  function literal(p) {
    if (p === 'true') return { v: true };
    if (p === 'false') return { v: false };
    if (p === 'null') return { v: null };
    if (p === 'undefined') return { v: undefined };
    if (/^-?\d+(\.\d+)?$/.test(p)) return { v: parseFloat(p) };
    if (/^(['"]).*\1$/.test(p)) return { v: p.slice(1, -1) };
    return null;
  }
  function lookup(path, scope) {
    var lit = literal(path);
    if (lit) return lit.v;
    var parts = path.split('.');
    var cur = scope.get(parts[0]);
    for (var i = 1; i < parts.length; i++) {
      if (cur == null) return undefined;
      cur = cur[parts[i]];
    }
    return cur;
  }
  function Scope(vars, parent) { this.vars = vars; this.parent = parent; }
  Scope.prototype.get = function (k) {
    var s = this;
    while (s) { if (Object.prototype.hasOwnProperty.call(s.vars, k)) return s.vars[k]; s = s.parent; }
    return undefined;
  };
  function str(v) { return v == null || v === false && false ? '' : String(v); }
  function interp(text, scope) {
    return text.replace(HOLE, function (_, p) { var v = lookup(p, scope); return v == null ? '' : String(v); });
  }
  function value(text, scope) {
    var m = WHOLE.exec(text);
    if (m) return lookup(m[1], scope);
    return text.indexOf('{{') >= 0 ? interp(text, scope) : text;
  }

  // ---------- 編譯樣板 ----------
  function compile(node) {
    var out = [];
    for (var c = node.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 3) { out.push({ k: 'text', text: c.nodeValue }); continue; }
      if (c.nodeType !== 1) continue;
      var tag = c.localName;
      if (tag === 'helmet') continue;
      var attrs = [];
      for (var i = 0; i < c.attributes.length; i++) {
        var a = c.attributes[i];
        if (a.name.indexOf('hint-') === 0 || a.name === 'key') continue;
        attrs.push([a.name, a.value]);
      }
      var kidsSrc = tag === 'template' ? c.content : c;
      var n = { k: 'el', tag: tag, ns: c.namespaceURI, attrs: attrs, kids: compile(kidsSrc) };
      if (tag === 'sc-for') n.k = 'for';
      else if (tag === 'sc-if') n.k = 'if';
      out.push(n);
    }
    return out;
  }
  function attrOf(n, name) { for (var i = 0; i < n.attrs.length; i++) if (n.attrs[i][0] === name) return n.attrs[i][1]; return null; }

  // ---------- 產生虛擬節點 ----------
  var EVMAP = { doubleclick: 'dblclick' };
  function build(nodes, scope, out) {
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (n.k === 'text') { out.push({ text: n.text.indexOf('{{') >= 0 ? interp(n.text, scope) : n.text }); continue; }
      if (n.k === 'if') { if (value(attrOf(n, 'value') || '', scope)) build(n.kids, scope, out); continue; }
      if (n.k === 'for') {
        var list = value(attrOf(n, 'list') || '', scope) || [];
        var as = attrOf(n, 'as') || 'item';
        for (var j = 0; j < list.length; j++) {
          var vars = { $index: j }; vars[as] = list[j];
          build(n.kids, new Scope(vars, scope), out);
        }
        continue;
      }
      var v = { tag: n.tag, ns: n.ns, attrs: {}, ev: {}, ref: null, kids: [] };
      for (var k = 0; k < n.attrs.length; k++) {
        var name = n.attrs[k][0], raw = n.attrs[k][1];
        var val = value(raw, scope);
        var lname = name.toLowerCase();
        if (lname === 'ref') { v.ref = val; continue; }
        if (lname.length > 2 && lname.indexOf('on') === 0 && typeof val === 'function') {
          var type = lname.slice(2);
          type = EVMAP[type] || type;
          if (type === 'change' && (n.tag === 'input' || n.tag === 'textarea')) {
            var it = (attrOf(n, 'type') || '').toLowerCase();
            if (it !== 'checkbox' && it !== 'radio') type = 'input';
          }
          v.ev[type] = val;
          continue;
        }
        if (lname === 'classname') name = 'class';
        else if (lname === 'htmlfor') name = 'for';
        v.attrs[name] = val;
      }
      build(n.kids, scope, v.kids);
      out.push(v);
    }
    return out;
  }

  // ---------- 對照更新真實 DOM ----------
  var PROPS = { value: 1, checked: 1 };
  function setAttr(el, name, val, isNew) {
    if (name === 'value' && 'value' in el && el.namespaceURI === 'http://www.w3.org/1999/xhtml') {
      var s = val == null ? '' : String(val);
      if (el.value !== s) el.value = s;
      return;
    }
    if (name === 'checked' && el.tagName === 'INPUT') { el.checked = !!val; return; }
    if (val == null || val === false && name !== 'aria-pressed' && name.indexOf('aria-') !== 0 && name.indexOf('data-') !== 0) {
      if (el.hasAttribute(name)) el.removeAttribute(name);
      return;
    }
    var sv = val === true && (name === 'disabled' || name === 'hidden' || name === 'selected' || name === 'readonly' || name === 'multiple') ? '' : String(val);
    if (el.getAttribute(name) !== sv) el.setAttribute(name, sv);
  }
  function listen(el, ev) {
    var h = el.__dch || (el.__dch = {});
    for (var t in ev) {
      if (!h[t]) {
        (function (type) {
          el.addEventListener(type, function (e) { var f = el.__dch[type]; if (f) f(e); });
        })(t);
      }
      h[t] = ev[t];
    }
    for (var t2 in h) if (!ev[t2]) h[t2] = null;
  }
  function applyRef(el, ref) {
    if (!ref) return;
    if (typeof ref === 'function') ref(el);
    else if (typeof ref === 'object') ref.current = el;
  }
  function create(v) {
    if (v.text !== undefined) return document.createTextNode(v.text);
    var el = v.ns && v.ns !== 'http://www.w3.org/1999/xhtml' ? document.createElementNS(v.ns, v.tag) : document.createElement(v.tag);
    var late = null;
    for (var a in v.attrs) { if (a === 'value') { late = v.attrs[a]; continue; } setAttr(el, a, v.attrs[a], true); }
    listen(el, v.ev);
    for (var i = 0; i < v.kids.length; i++) el.appendChild(create(v.kids[i]));
    if (late !== null) setAttr(el, 'value', late, true);
    el.__dcv = v;
    el.__dcref = v.ref;
    return el;
  }
  function same(a, b) {
    if (a.text !== undefined || b.text !== undefined) return a.text !== undefined && b.text !== undefined;
    return a.tag === b.tag && a.ns === b.ns;
  }
  var pendingRefs = [];
  function patchKids(parent, olds, news) {
    var nodes = parent.childNodes, i;
    for (i = 0; i < news.length; i++) {
      var o = olds[i], n = news[i], dom = nodes[i];
      if (!o || !dom) { var c = create(n); parent.appendChild(c); if (n.ref) pendingRefs.push([c, n.ref]); continue; }
      if (!same(o, n)) { var c2 = create(n); parent.replaceChild(c2, dom); if (n.ref) pendingRefs.push([c2, n.ref]); continue; }
      if (n.text !== undefined) { if (o.text !== n.text) dom.nodeValue = n.text; continue; }
      var late = null;
      for (var a in n.attrs) {
        if (a === 'value') { late = n.attrs[a]; continue; }
        if (o.attrs[a] !== n.attrs[a] || PROPS[a]) setAttr(dom, a, n.attrs[a], false);
      }
      for (var b in o.attrs) if (!(b in n.attrs)) { if (b === 'value') { if ('value' in dom) dom.value = ''; } else dom.removeAttribute(b); }
      listen(dom, n.ev);
      patchKids(dom, o.kids, n.kids);
      if (late !== null || 'value' in n.attrs) setAttr(dom, 'value', late, false);
      if (n.ref && n.ref !== dom.__dcref) { pendingRefs.push([dom, n.ref]); dom.__dcref = n.ref; }
    }
    while (nodes.length > news.length) parent.removeChild(parent.lastChild);
  }

  // ---------- 元件 ----------
  function DCLogic(props) { this.props = props || {}; this.state = {}; }
  DCLogic.prototype.setState = function (u, cb) {
    var upd = typeof u === 'function' ? u.call(this, this.state, this.props) : u;
    if (upd) {
      var ns = {};
      for (var k in this.state) ns[k] = this.state[k];
      for (var k2 in upd) ns[k2] = upd[k2];
      this.state = ns;
    }
    if (cb) (this.__cbs || (this.__cbs = [])).push(cb);
    if (this.__schedule) this.__schedule();
  };
  DCLogic.prototype.forceUpdate = function (cb) { this.setState(null, cb); };
  DCLogic.prototype.renderVals = function () { return {}; };
  window.DCLogic = DCLogic;

  function boot() {
    var tpl = document.getElementById('dc-tpl');
    var logic = document.getElementById('dc-logic');
    var mount = document.getElementById('dc-root');
    var props = {};
    try {
      var dp = JSON.parse(logic.getAttribute('data-props') || '{}');
      for (var p in dp) if (p.charAt(0) !== '$' && dp[p] && 'default' in dp[p]) props[p] = dp[p]['default'];
    } catch (e) {}
    var Component = new Function('DCLogic', logic.textContent + '\n;return typeof Component!=="undefined"?Component:null;')(DCLogic);
    var tree = compile(tpl.content);
    var inst = Component ? new Component(props) : new DCLogic(props);
    if (!inst.props) inst.props = props;
    if (!inst.state) inst.state = {};
    var old = [], queued = false, mounted = false, prevState = null;
    function render() {
      queued = false;
      var vals = inst.renderVals() || {};
      var news = build(tree, new Scope(vals, null), []);
      pendingRefs = [];
      patchKids(mount, old, news);
      old = news;
      var refs = pendingRefs; pendingRefs = [];
      for (var i = 0; i < refs.length; i++) applyRef(refs[i][0], refs[i][1]);
      var cbs = inst.__cbs; inst.__cbs = null;
      if (!mounted) { mounted = true; if (inst.componentDidMount) inst.componentDidMount(); }
      else if (inst.componentDidUpdate) inst.componentDidUpdate(inst.props, prevState);
      prevState = inst.state;
      if (cbs) cbs.forEach(function (f) { f(); });
    }
    inst.__schedule = function () { if (!queued) { queued = true; Promise.resolve().then(render); } };
    window.addEventListener('pagehide', function () { if (inst.componentWillUnmount) inst.componentWillUnmount(); });
    prevState = inst.state;
    render();
    fit();
  }

  // ---------- 縮放到視窗大小 ----------
  function fit() {
    var mount = document.getElementById('dc-root');
    var stage = document.getElementById('dc-stage');
    var w = +mount.getAttribute('data-w'), h = +mount.getAttribute('data-h');
    var top = document.querySelector('.dc-top');
    function go() {
      var fs = document.fullscreenElement || document.webkitFullscreenElement;
      if (fs) {
        // 全螢幕時交給教具自己縮放，外層不再縮放、也不留上方的返回列
        stage.style.top = '0px';
        if (top) top.style.display = 'none';
        mount.style.transform = 'none';
        mount.style.left = '0px';
        mount.style.top = '0px';
        return;
      }
      stage.style.top = '';
      if (top) top.style.display = '';
      var sw = stage.clientWidth, sh = stage.clientHeight;
      var s = Math.min(sw / w, sh / h);
      mount.style.transform = 'scale(' + s + ')';
      mount.style.left = Math.max(0, (sw - w * s) / 2) + 'px';
      mount.style.top = Math.max(0, (sh - h * s) / 2) + 'px';
    }
    window.addEventListener('resize', go);
    document.addEventListener('fullscreenchange', go);
    document.addEventListener('webkitfullscreenchange', go);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', go);
    go();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();

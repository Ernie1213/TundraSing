// Shared helpers for the TV page and the phone page.
var $ = function (id) { return document.getElementById(id); };

function el(tag, cls, text) {
  var e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;   // textContent keeps names and titles safe
  return e;
}

var store = {
  get: function (k, d) {
    try { var v = localStorage.getItem('videoke.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; }
  },
  set: function (k, v) { try { localStorage.setItem('videoke.' + k, JSON.stringify(v)); } catch (e) {} }
};

function randomCode(n, chars) {
  var a = new Uint32Array(n), s = '';
  crypto.getRandomValues(a);
  for (var i = 0; i < n; i++) s += chars[a[i] % chars.length];
  return s;
}

function clean(s, n) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n); }

function videoId(s) {
  s = String(s || '').trim();
  var m = s.match(/(?:youtu\.be\/|[?&]v=|\/(?:shorts|embed|live)\/)([\w-]{11})(?![\w-])/);
  return m ? m[1] : null;
}

var toastTimer;
function toast(msg) {
  $('toast').textContent = msg;
  $('toast').classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { $('toast').classList.remove('on'); }, 4000);
}

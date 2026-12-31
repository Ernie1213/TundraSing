(function () {
  var CODE = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  var room = store.get('room') || randomCode(6, CODE);
  var pin = store.get('pin') || randomCode(4, '0123456789');
  var key = store.get('key', '');
  var book = store.get('book', []);       // {no,id,title,len,count,bad}
  var queue = store.get('queue', []);     // {q,id,title,len,who,cid}
  var now = null, paused = false, scoring = null, volume = store.get('vol', 80);
  var conns = [], player = null, playerReady = false, started = false, audio = null, peer = null;
  store.set('room', room); store.set('pin', pin);

  /* ---------- drawing ---------- */
  function joinLink() { return new URL('remote.html', location.href).href.split(/[?#]/)[0]; }
  function drawQr() {
    var qr = qrcode(0, 'M');
    qr.addData(joinLink() + '#' + room); qr.make();
    var svg = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
    $('idleQr').innerHTML = svg; $('sideQr').innerHTML = svg;
    $('joinUrl').textContent = joinLink().replace(/^https?:\/\//, '');
    $('roomBig').textContent = room;
    $('roomSmall').textContent = room;
  }
  function entry(id) { return book.filter(function (b) { return b.id === id; })[0]; }
  function draw() {
    var list = $('nextList'); list.textContent = '';
    queue.slice(0, 4).forEach(function (s) {
      var d = el('div', 'item'), b = entry(s.id);
      d.appendChild(el('b', '', s.who));
      d.appendChild(el('span', '', (b ? b.no + ' ' : '') + s.title));
      list.appendChild(d);
    });
    if (!queue.length) list.appendChild(el('p', 'empty', 'No one yet. Reserve a song!'));
    var ns = $('nowSong'); ns.textContent = '';
    $('nowWho').textContent = '';
    if (now) {
      var e = entry(now.id);
      if (e) ns.appendChild(el('span', 'num', e.no));
      ns.appendChild(el('span', 't', now.title));
      $('nowWho').appendChild(document.createTextNode(paused ? 'Paused: ' : 'Now singing: '));
      $('nowWho').appendChild(el('b', '', now.who));
    } else ns.appendChild(el('span', 't', 'Ready for the next singer'));
    $('nextHead').textContent = 'Next singers' + (queue.length ? ' (' + queue.length + ')' : '');
    var up = $('nextUp'); up.textContent = '';
    if (queue.length) { up.appendChild(document.createTextNode('Next: ')); up.appendChild(el('b', '', queue[0].who)); up.appendChild(document.createTextNode(', ' + queue[0].title)); }
    else up.textContent = 'Room ' + room + ': reserve the next song';
    $('stopBtn').hidden = !now;
    $('idle').hidden = !!now;
    if (scoring) $('scoreNext').textContent = queue.length ? queue[0].who + ': ' + queue[0].title : 'Reserve a song with your phone';
  }
  function changed() {
    // A song interrupted by a refresh goes back to the front of the queue.
    store.set('queue', now ? [now].concat(queue) : queue);
    draw();
    conns.forEach(sendState);
  }
  function saveBook() { store.set('book', book); conns.forEach(sendBook); }

  /* ---------- phones ---------- */
  function send(c, m) { try { if (c.open) c.send(m); } catch (e) {} }
  function pub(s) { return { q: s.q, id: s.id, title: s.title, who: s.who, cid: s.cid }; }
  function sendState(c) {
    send(c, { t: 'state', now: now && Object.assign(pub(now), { no: (entry(now.id) || {}).no }), queue: queue.map(pub), paused: paused, vol: volume, search: !!key });
  }
  function sendBook(c) {
    send(c, { t: 'book', book: book.filter(function (b) { return !b.bad; }) });
  }
  function connect() {
    peer = new Peer(VIDEOKE.prefix + room, VIDEOKE.peer);
    var mine = peer;
    peer.on('connection', function (c) {
      c.on('open', function () { conns.push(c); });
      c.on('data', function (m) { if (m && typeof m === 'object') onPhone(c, m); });
      var bye = function () { conns = conns.filter(function (x) { return x !== c; }); };
      c.on('close', bye); c.on('error', bye);
    });
    peer.on('disconnected', function () {
      setTimeout(function () { if (peer === mine && !mine.destroyed && mine.disconnected) mine.reconnect(); }, 3000);
    });
    peer.on('error', function (e) {
      if (peer !== mine) return;
      if (e.type === 'unavailable-id') toast('Room code in use. Close other TV screens. Retrying...');
      else if (e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error') toast('No connection for phones. Retrying...');
      else return;
      setTimeout(function () { if (peer === mine) { mine.destroy(); connect(); } }, 5000);
    });
  }
  window.addEventListener('pagehide', function () { if (peer) peer.destroy(); });

  function onPhone(c, m) {
    var s, i;
    if (m.t === 'ping') return send(c, { t: 'pong' });
    if (m.t === 'hello') { c.cid = clean(m.cid, 40); c.who = clean(m.name, 24) || 'Guest'; sendState(c); sendBook(c); return; }
    if (!c.cid) return;
    if (m.t === 'search') return search(clean(m.q, 80), function (r) { r.t = 'results'; r.rid = m.rid; send(c, r); });
    if (m.t === 'reserve') return reserve(c, m.id, m.title, m.len);
    if (m.t === 'link') {
      var id = videoId(m.url);
      if (!id) return send(c, { t: 'toast', msg: 'That is not a YouTube video link' });
      return details([id], function (d) { var x = d && d[id]; reserve(c, id, (x && x.title) || 'YouTube song', x && x.len); });
    }
    if (m.t === 'remove') {
      s = queue.filter(function (x) { return x.q === m.q; })[0];
      if (s && (c.host || s.cid === c.cid)) { queue.splice(queue.indexOf(s), 1); changed(); }
      return;
    }
    if (m.t === 'pin') {
      c.tries = (c.tries || 0) + 1;
      if (c.tries > 5) return c.close();
      c.host = clean(m.pin, 8) === pin;
      if (c.host) c.tries = 0;
      return send(c, { t: 'host', ok: c.host });
    }
    // Singers can stop their own song. The host can stop any song.
    if (m.t === 'stop') { if (now && now.q === m.q && (c.host || now.cid === c.cid)) skip(); return; }
    if (!c.host) return send(c, { t: 'host', ok: false });
    if (m.t === 'up') {
      i = queue.findIndex(function (x) { return x.q === m.q; });
      if (i > 0) { s = queue.splice(i, 1)[0]; queue.splice(i - 1, 0, s); changed(); }
    }
    if (m.t === 'key') { key = clean(m.key, 100); store.set('key', key); changed(); send(c, { t: 'toast', msg: 'YouTube key saved on the TV' }); }
    if (m.t === 'skip') skip();
    if (m.t === 'pause' && now && playerReady) { if (paused) player.playVideo(); else player.pauseVideo(); }
    if (m.t === 'restart' && now && playerReady) { player.seekTo(0, true); player.playVideo(); }
    if (m.t === 'vol') {
      volume = Math.max(0, Math.min(100, +m.v || 0)); store.set('vol', volume);
      if (playerReady) player.setVolume(volume);
      conns.forEach(sendState);
    }
  }
  function reserve(c, id, title, len) {
    if (!/^[\w-]{11}$/.test(id || '')) return;
    if (queue.length >= 100) return send(c, { t: 'toast', msg: 'The queue is full' });
    var b = entry(id);
    queue.push({ q: randomCode(8, CODE), id: id, title: b ? b.title : clean(title, 120) || 'YouTube song', len: clean(len, 10), who: c.who, cid: c.cid });
    send(c, { t: 'toast', msg: 'Reserved! You are number ' + queue.length + ' in line' });
    changed();
    if (started && !now && !scoring) playNext();
  }

  /* ---------- YouTube search ---------- */
  function api(path, params, cb) {
    params.key = key;
    fetch('https://www.googleapis.com/youtube/v3/' + path + '?' + new URLSearchParams(params))
      .then(function (r) { return r.json(); })
      .then(function (j) { cb(j.error ? null : j, j.error); })
      .catch(function () { cb(null, { code: 0 }); });
  }
  function length(iso) {
    var m = /^P(?:\d+D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso || ''); if (!m) return '';
    var h = +m[1] || 0, n = +m[2] || 0, s = ('0' + (+m[3] || 0)).slice(-2);
    return h ? h + ':' + ('0' + n).slice(-2) + ':' + s : n + ':' + s;
  }
  function details(ids, cb) {
    if (!key) return cb(null);
    api('videos', { part: 'snippet,contentDetails', id: ids.join(',') }, function (j) {
      var d = {};
      ((j && j.items) || []).forEach(function (v) { d[v.id] = { title: v.snippet.title, len: length(v.contentDetails.duration) }; });
      cb(d);
    });
  }
  var cache = {};
  function search(q, cb) {
    var k = q.toLowerCase();
    if (!q) return cb({ items: [] });
    if (!key) return cb({ items: [], err: 'nokey' });
    if (cache[k]) return cb({ items: cache[k] });
    api('search', { part: 'snippet', type: 'video', videoEmbeddable: 'true', maxResults: 12, q: /karaoke|videoke|minus one/i.test(q) ? q : q + ' karaoke' }, function (j, err) {
      if (!j) return cb({ items: [], err: !err.code ? 'offline' : (err.code === 429 || /quota/i.test(JSON.stringify(err)) ? 'quota' : 'key') });
      var ids = (j.items || []).map(function (x) { return x.id.videoId; }).filter(Boolean);
      if (!ids.length) return cb({ items: [] });
      details(ids, function (d) {
        cache[k] = ids.filter(function (i) { return d[i]; }).map(function (i) { return { id: i, title: d[i].title, len: d[i].len }; });
        cb({ items: cache[k] });
      });
    });
  }

  /* ---------- playing ---------- */
  function loadYouTube() {
    window.onYouTubeIframeAPIReady = function () {
      player = new YT.Player('player', {
        width: '100%', height: '100%',
        playerVars: { rel: 0, fs: 0, playsinline: 1, origin: location.origin },
        events: { onReady: function () { playerReady = true; player.setVolume(volume); if (!now && !scoring) playNext(); }, onStateChange: onState, onError: onError }
      });
    };
    var s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = function () { s.remove(); toast('YouTube did not load. Check the internet.'); setTimeout(loadYouTube, 8000); };
    document.head.appendChild(s);
  }
  function playNext() {
    if (scoring) { clearInterval(scoring); scoring = null; }
    $('score').hidden = true;
    if (!playerReady) return draw();
    now = queue.shift() || null; paused = false;
    changed();
    if (now) player.loadVideoById(now.id); else player.stopVideo();
  }
  function skip() { if (now || scoring) { now = null; playNext(); } }
  function onState(e) {
    if (!now) return;
    if (e.data === 1) {
      paused = false;
      if (!now.sung) {
        now.sung = true;
        var b = entry(now.id);
        if (!b) {
          var v = player.getVideoData ? player.getVideoData() : {};
          if (now.title === 'YouTube song' && v && v.title) now.title = clean(v.title, 120);
          var top = book.reduce(function (n, x) { return Math.max(n, x.no); }, VIDEOKE.firstNumber - 1);
          b = { no: top + 1, id: now.id, title: now.title, len: now.len, count: 0 };
          book.push(b);
        }
        b.count++; b.bad = false; saveBook();
      }
      changed();
    } else if (e.data === 2) { paused = true; changed(); }
    else if (e.data === 0) finish();
  }
  function onError(e) {
    if (!now) return;
    var b = entry(now.id), msg = '"' + now.title + '" cannot play here. Pick another version.';
    if (b && [100, 101, 150].indexOf(e.data) > -1) { b.bad = true; saveBook(); }
    toast(msg);
    conns.forEach(function (c) { send(c, { t: 'toast', msg: msg }); });
    now = null; playNext();
  }

  /* ---------- score ---------- */
  function finish() {
    var s = now, b = entry(s.id), points = 80 + Math.floor(Math.random() * 21), left = 10, tick = 0;
    now = null; paused = false;
    $('scoreMsg').textContent = (points >= 95 ? 'Ang galing mo, ' : points >= 88 ? 'Ang husay, ' : 'Nice one, ') + s.who + '!';
    $('scoreSong').textContent = (b ? b.no + ' ' : '') + s.title;
    $('score').hidden = false;
    fanfare();
    scoring = setInterval(function () {
      tick++;
      $('scoreNum').textContent = tick < 12 ? 60 + Math.floor(Math.random() * 40) : points;
      if (tick % 10 === 0) left--;
      $('scoreCount').textContent = '';
      if (queue.length) { $('scoreCount').appendChild(document.createTextNode('Starts in ')); $('scoreCount').appendChild(el('b', '', left)); }
      if (left <= 0) playNext();
    }, 100);
    changed();
  }
  function fanfare() {
    if (!audio) return;
    [[523, 0, .15], [523, .17, .15], [523, .34, .15], [659, .51, .3], [523, .85, .15], [659, 1.02, .15], [784, 1.2, .9]].forEach(function (n) {
      [1, 1.5].forEach(function (m) {
        var o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + n[1];
        o.type = 'triangle'; o.frequency.value = n[0] * m;
        g.gain.setValueAtTime(.18 * volume / 100, t); g.gain.linearRampToValueAtTime(0, t + n[2]);
        o.connect(g); g.connect(audio.destination); o.start(t); o.stop(t + n[2]);
      });
    });
  }

  /* ---------- full screen with the next singer showing ---------- */
  function browserFull() {
    var d = document.documentElement;
    try { var f = d.requestFullscreen && d.requestFullscreen(); if (f && f.catch) f.catch(function () {}); } catch (e) {}
  }
  function big(on) {
    $('stage').classList.toggle('big', on); store.set('big', on);
    $('bigBtn').textContent = on ? 'Exit full screen' : 'Full screen';
    if (on && !document.fullscreenElement) browserFull();
    if (!on && document.fullscreenElement) document.exitFullscreen().catch(function () {});
  }
  document.addEventListener('fullscreenchange', function () {
    if (!document.fullscreenElement && $('stage').classList.contains('big')) big(false);
  });
  $('bigBtn').onclick = function () { this.blur(); big(!$('stage').classList.contains('big')); };
  $('stopBtn').onclick = function () { this.blur(); skip(); };

  /* ---------- number pad, like a real videoke: type a song number, press Enter ---------- */
  var typed = '';
  document.addEventListener('keydown', function (e) {
    if (!started || !$('settings').hidden || e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^\d$/.test(e.key) && typed.length < 6) typed += e.key;
    else if (e.key === 'Backspace') typed = typed.slice(0, -1);
    else if (e.key === 'Escape') typed = '';
    else if (e.key === 'Enter' && typed) {
      e.preventDefault();
      var b = book.filter(function (x) { return x.no === +typed && !x.bad; })[0];
      if (b) { reserve({ who: 'Singer', cid: 'tv' }, b.id, b.title, b.len); toast('Reserved: ' + b.title); } else toast('No song number ' + typed);
      typed = '';
    } else return;
    $('numpad').hidden = !typed; $('numpad').textContent = 'Song ' + typed + '  (press Enter)';
  });

  /* ---------- settings ---------- */
  $('setBtn').onclick = function () { $('sKey').value = key; $('sPin').value = pin; $('settings').hidden = false; };
  $('sClose').onclick = function () { $('settings').hidden = true; };
  $('settings').querySelector('form').onsubmit = function (e) {
    e.preventDefault();
    var p = clean($('sPin').value, 8);
    if (p.length < 4) return toast('The PIN needs at least 4 characters');
    key = clean($('sKey').value, 100); cache = {};
    if (p !== pin) { pin = p; conns.forEach(function (c) { c.host = false; send(c, { t: 'host', ok: false }); }); }
    store.set('key', key); store.set('pin', pin);
    $('settings').hidden = true; toast('Saved'); changed();
  };
  $('sClear').onclick = function () { queue = []; changed(); toast('Queue cleared'); };
  $('sRoom').onclick = function () {
    room = randomCode(6, CODE); store.set('room', room);
    var old = peer; peer = null; conns = []; old.destroy(); connect(); drawQr(); toast('New room code: ' + room);
  };
  $('sBackup').onclick = function () {
    var a = el('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ videoke: 1, book: book })], { type: 'application/json' }));
    a.download = 'tundrasing-songbook.json'; a.click();
  };
  $('sRestore').onclick = function () { $('sFile').click(); };
  $('sFile').onchange = function () {
    var f = this.files[0]; this.value = ''; if (!f) return;
    var r = new FileReader();
    r.onload = function () {
      try {
        var add = JSON.parse(r.result).book, n = 0;
        add.forEach(function (x) {
          if (!/^[\w-]{11}$/.test(x.id) || !(x.no > 0) || entry(x.id)) return;
          var no = Math.floor(x.no);
          if (book.some(function (y) { return y.no === no; })) no = Math.max.apply(null, book.map(function (y) { return y.no; })) + 1;
          book.push({ no: no, id: x.id, title: clean(x.title, 120), len: clean(x.len, 10), count: +x.count || 0, bad: !!x.bad }); n++;
        });
        saveBook(); changed(); toast(n + ' songs restored');
      } catch (e) { toast('That is not a songbook backup'); }
    };
    r.readAsText(f);
  };

  /* ---------- private setup link: carries the key and PIN to another TV screen ----------
     They sit after the # in the link, which browsers never send to the website. */
  $('sLink').onclick = function () {
    var k = clean($('sKey').value, 100), p = clean($('sPin').value, 8);
    if (!k) return toast('Add the YouTube API key first');
    if (p.length < 4) return toast('The PIN needs at least 4 characters');
    var link = location.href.split(/[?#]/)[0] + '#setup=' + encodeURIComponent(JSON.stringify({ k: k, p: p }));
    var ok = function () { toast('Setup link copied. Keep it private.'); };
    var no = function () { prompt('Copy this link and keep it private:', link); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(link).then(ok, no); else no();
  };
  function readSetup() {
    var m = /^#setup=(.+)$/.exec(location.hash); if (!m) return;
    history.replaceState(null, '', location.pathname);   // take the key out of the address bar
    try {
      var d = JSON.parse(decodeURIComponent(m[1])), k = clean(d.k, 100), p = clean(d.p, 8);
      if (!/^[\w-]{20,100}$/.test(k) || p.length < 4) throw 0;
      if (key && (key !== k || pin !== p) && !confirm('Replace the YouTube key and PIN saved on this screen?')) return;
      key = k; pin = p; cache = {};
      store.set('key', key); store.set('pin', pin); store.set('seen', 1);
      toast('Setup done. Press Start singing.');
      if (started) changed();
    } catch (e) { toast('That setup link is not complete. Copy it again.'); }
  }
  readSetup();
  window.addEventListener('hashchange', readSetup);

  /* ---------- start ---------- */
  $('startBtn').onclick = function () {
    // The click is what lets the browser play sound.
    try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {}
    browserFull();
    if (store.get('big')) big(true);
    $('start').hidden = true; $('stage').hidden = false; started = true;
    if (navigator.wakeLock) {
      var awake = function () { if (!document.hidden) navigator.wakeLock.request('screen').catch(function () {}); };
      awake(); document.addEventListener('visibilitychange', awake);
    }
    $('startBtn').blur();
    drawQr(); draw(); connect(); loadYouTube();
    if (!store.get('seen')) { store.set('seen', 1); $('setBtn').click(); }
  };
  function clock() { $('clock').textContent = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
  clock(); setInterval(clock, 10000);
})();

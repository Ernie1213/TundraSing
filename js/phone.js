(function () {
  var cid = store.get('cid') || randomCode(20, 'abcdefghijklmnopqrstuvwxyz0123456789');
  store.set('cid', cid);
  var name = store.get('name', ''), room = '', pin = '';
  var peer = null, conn = null, timer = null, lastSeen = 0, tryId = 0;
  var st = { queue: [], now: null, search: true }, book = [], host = false, rid = 0, volBusy = 0;

  /* ---------- join ---------- */
  function hashRoom() { return location.hash.slice(1).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); }
  $('name').value = name;
  $('room').value = hashRoom() || store.get('lastRoom', '');
  function enter() {
    $('join').hidden = true; $('app').hidden = false;
    $('me').textContent = name;
    drawBook(); drawQueue(); connect();
  }
  $('join').onsubmit = function (e) {
    e.preventDefault();
    name = clean($('name').value, 24); room = clean($('room').value, 6).toUpperCase();
    if (!name || room.length !== 6) return toast('Enter your name and the 6-letter room code');
    store.set('name', name); store.set('lastRoom', room);
    enter();
  };
  $('me').onclick = function () { stop(); host = false; $('app').hidden = true; $('join').hidden = false; $('name').focus(); };
  window.addEventListener('hashchange', function () { location.reload(); });
  if (name && hashRoom()) { room = hashRoom(); store.set('lastRoom', room); enter(); }

  /* ---------- connection ---------- */
  function status(msg) { $('status').hidden = !msg; if (msg) $('status').textContent = msg; }
  function stop() { tryId++; clearTimeout(timer); if (peer) peer.destroy(); peer = conn = null; }
  function again(msg) { stop(); status(msg); timer = setTimeout(connect, 3000); }
  function connect() {
    stop();
    var my = tryId, live = function () { return my === tryId; };
    status('Connecting to the TV...');
    timer = setTimeout(function () { if (live()) again('Cannot reach the TV. Trying again...'); }, 15000);
    peer = new Peer(VIDEOKE.peer);
    peer.on('open', function () {
      if (!live()) return;
      conn = peer.connect(VIDEOKE.prefix + room, { reliable: true });
      conn.on('open', function () {
        if (!live()) return;
        clearTimeout(timer); lastSeen = Date.now(); status('');
        send({ t: 'hello', name: name, cid: cid });
        if (pin) send({ t: 'pin', pin: pin });
      });
      conn.on('data', function (m) { if (live() && m) { lastSeen = Date.now(); onTv(m); } });
      conn.on('close', function () { if (live()) again('Lost the TV. Reconnecting...'); });
    });
    peer.on('error', function (e) {
      if (!live() || (conn && conn.open)) return;
      again(e.type === 'peer-unavailable' ? 'Room ' + room + ' is not open. Is the TV on?' : 'No connection. Trying again...');
    });
  }
  function send(m) {
    if (conn && conn.open) { conn.send(m); return true; }
    toast('Not connected to the TV yet'); return false;
  }
  setInterval(function () {
    if (!conn || !conn.open) return;
    if (Date.now() - lastSeen > 16000) return again('Lost the TV. Reconnecting...');
    conn.send({ t: 'ping' });
  }, 5000);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && room && !$('app').hidden) {
      if (conn && conn.open) { lastSeen = Date.now(); conn.send({ t: 'ping' }); } else connect();
    }
  });

  function onTv(m) {
    if (m.t === 'state') { st = m; drawQueue(); $('keyForm').hidden = !host || st.search; }
    if (m.t === 'book') { book = m.book; drawBook(); }
    if (m.t === 'toast') toast(m.msg);
    if (m.t === 'results' && m.rid === rid) results(m);
    if (m.t === 'host') {
      if (!m.ok && pin) { toast('Wrong PIN'); pin = ''; }
      host = m.ok; $('controls').hidden = !host; $('hostBtn').hidden = host; $('keyForm').hidden = !host || st.search; drawQueue();
    }
  }

  /* ---------- songs ---------- */
  function row(title, sub, id, cls) {
    var d = el('div', 'song');
    if (cls) { var i = el('img'); i.alt = ''; i.loading = 'lazy'; i.src = 'https://i.ytimg.com/vi/' + encodeURIComponent(id) + '/mqdefault.jpg'; d.appendChild(i); }
    var t = el('div'); t.appendChild(el('b', '', title)); t.appendChild(el('span', '', sub)); d.appendChild(t);
    var b = el('button', 'btn ' + (cls || ''), 'Reserve');
    b.onclick = function () {
      if (!send({ t: 'reserve', id: id, title: title })) return;
      b.disabled = true; setTimeout(function () { b.disabled = false; }, 2500);
    };
    d.appendChild(b); return d;
  }
  function drawBook() {
    var words = $('q').value.toLowerCase().split(/\s+/).filter(Boolean);
    var hit = book.filter(function (b) { var s = (b.no + ' ' + b.title).toLowerCase(); return words.every(function (w) { return s.indexOf(w) > -1; }); })
      .sort(function (a, b) { return b.count - a.count || a.no - b.no; });
    var list = $('bookList'); list.textContent = '';
    hit.slice(0, 60).forEach(function (b) {
      list.appendChild(row(b.title, 'No. ' + b.no + ', sung ' + b.count + (b.count === 1 ? ' time' : ' times'), b.id));
    });
    if (!hit.length) list.appendChild(el('p', 'note', book.length ? 'Not in the songbook yet.' : 'Songs you sing are saved here with a number.'));
    $('ytOpen').href = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(($('q').value.trim() + ' karaoke').trim());
  }
  $('q').oninput = drawBook;
  $('searchForm').onsubmit = function (e) {
    e.preventDefault();
    var q = clean($('q').value, 80); if (!q) return;
    $('q').blur(); drawBook();
    if (/^\d+$/.test(q) && book.some(function (b) { return b.no === +q; })) return;
    if (!send({ t: 'search', q: q, rid: ++rid })) return;
    $('ytHead').hidden = false; $('ytList').textContent = ''; $('ytMsg').hidden = false; $('ytMsg').textContent = 'Searching...';
  };
  function results(m) {
    var text = { nokey: 'Search is not set up yet. Paste a YouTube link below instead.', quota: 'The free searches for today are used up. Use the songbook or paste a link below.', key: 'YouTube did not accept the search key. The host should check it.', offline: 'The TV has no internet right now.' };
    $('ytMsg').textContent = m.err ? text[m.err] || 'Search failed' : m.items.length ? '' : 'No songs found. Try other words.';
    $('ytMsg').hidden = !$('ytMsg').textContent;
    $('ytList').textContent = '';
    m.items.forEach(function (s) { $('ytList').appendChild(row(s.title, s.len, s.id, 'line2')); });
  }
  $('linkForm').onsubmit = function (e) {
    e.preventDefault();
    if (!videoId($('link').value)) return toast('Paste a YouTube video link');
    if (send({ t: 'link', url: $('link').value })) $('link').value = '';
  };

  /* ---------- queue ---------- */
  function icon(label, path, color, fn) {
    var b = el('button', 'icon'); b.setAttribute('aria-label', label);
    b.innerHTML = '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="' + path + '" fill="none" stroke="' + color + '" stroke-width="2.5"/></svg>';
    b.onclick = fn; return b;
  }
  function drawQueue() {
    $('tabQueue').textContent = 'Queue (' + st.queue.length + ')';
    $('nowTitle').textContent = st.now ? st.now.title : 'No song playing';
    $('nowWho').textContent = st.now ? st.now.who + (st.now.no ? ', No. ' + st.now.no : '') : '';
    $('stopMine').hidden = host || !st.now || st.now.cid !== cid;
    $('pause').textContent = st.paused ? 'Play' : 'Pause';
    if (Date.now() > volBusy && st.vol != null) $('vol').value = st.vol;
    var list = $('queueList'); list.textContent = '';
    st.queue.forEach(function (s, i) {
      var d = el('div', 'song'), t = el('div');
      t.appendChild(el('b', '', (i + 1) + '. ' + s.who)); t.appendChild(el('span', '', s.title)); d.appendChild(t);
      if (host && i) d.appendChild(icon('Move up', 'M10 16V4M4 10l6-6 6 6', '#12183A', function () { send({ t: 'up', q: s.q }); }));
      if (host || s.cid === cid) d.appendChild(icon('Remove', 'M4 4l12 12M16 4L4 16', '#B3261E', function () { send({ t: 'remove', q: s.q }); }));
      list.appendChild(d);
    });
    if (!st.queue.length) list.appendChild(el('p', 'note', 'The queue is empty. Reserve a song!'));
  }
  ['restart', 'pause', 'skip'].forEach(function (a) { $(a).onclick = function () { send({ t: a }); }; });
  $('stopMine').onclick = function () { if (st.now) send({ t: 'stop', q: st.now.q }); };
  var volTimer;
  $('vol').oninput = function () {
    volBusy = Date.now() + 1500; var v = +this.value;
    clearTimeout(volTimer); volTimer = setTimeout(function () { send({ t: 'vol', v: v }); }, 120);
  };
  $('hostBtn').onclick = function () {
    var p = prompt('Host PIN (see Settings on the TV)');
    if (p) { pin = p.trim(); if (!send({ t: 'pin', pin: pin })) pin = ''; }
  };
  $('keyForm').onsubmit = function (e) {
    e.preventDefault();
    if ($('key').value.trim() && send({ t: 'key', key: $('key').value.trim() })) $('key').value = '';
  };

  /* ---------- tabs ---------- */
  function tab(q) {
    $('songs').hidden = q; $('queue').hidden = !q;
    $('tabSongs').classList.toggle('on', !q); $('tabQueue').classList.toggle('on', q); scrollTo(0, 0);
  }
  $('tabSongs').onclick = function () { tab(false); };
  $('tabQueue').onclick = function () { tab(true); };
})();

/* Rommé – Oberfläche */
(function () {
  'use strict';
  const R = window.Romme;
  const $ = id => document.getElementById(id);
  const ME = 0;
  const SHORT = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'B', 'D', 'K'];

  /* ---------- Speicher ---------- */
  const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem('romme.' + k)) ?? d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem('romme.' + k, JSON.stringify(v)); } catch { /* voll oder gesperrt */ } },
  };
  const settings = {
    level: 'leicht', opponents: 1, minFirst: 30, rounds: 3, takeDiscard: 'immer',
    speed: 'langsam', help: true, four: false, sort: 'farbe', ...store.get('settings', {}),
  };
  const saveSettings = () => store.set('settings', settings);

  let g = null;          // Spielstand
  let sel = new Set();   // ausgewählte Handkarten
  let undo = [];         // Spielstände innerhalb des eigenen Zugs
  let msg = null;        // vorübergehende Meldung { text, kind }
  let last = '';         // was zuletzt am Tisch geschah
  let fresh = new Set(); // zuletzt veränderte Kombinationen
  let glow = null;       // vom Tipp empfohlener Stapel
  let tipMeld = null;    // vom Tipp empfohlene Kombination
  let timer = null;

  const save = () => store.set('game', { g, undo, last });
  const me = () => g.players[ME];
  const myTurn = () => g && g.phase !== 'over' && g.turn === ME;
  const selected = () => me().hand.filter(c => sel.has(c.id));

  /* ---------- Karten zeichnen ---------- */
  const svg = (id, cls) => `<svg class="${cls || ''}" viewBox="0 0 32 32" aria-hidden="true"><use href="#${id}"/></svg>`;
  function cardHTML(c, o = {}) {
    const st = `--w:${o.w}px;${o.ml ? `margin-left:${o.ml}px;` : ''}`;
    const tag = o.button ? 'button' : 'span';
    const attr = o.button ? ` data-id="${c.id}" aria-pressed="${!!o.sel}" aria-label="${R.cardName(c)}"` : '';
    const cls = `${o.sel ? ' sel' : ''}${o.ready ? ' ready' : ''}`;
    const extra = o.isNew ? '<span class="new">NEU</span>' : '';
    if (c.joker) {
      const f = o.as;
      const as = f ? `<span class="as">${SHORT[f.r]}${f.s === null ? '' : svg('s' + f.s)}</span>` : '';
      return `<${tag} class="card joker${cls}" style="${st}"${attr}><span class="ix"><b>J</b>${svg('star')}</span>${as ? '' : svg('star', 'big')}${as}${extra}</${tag}>`;
    }
    return `<${tag} class="card f${c.s}${c.s > 1 ? ' red' : ''}${cls}" style="${st}"${attr}><span class="ix"><b>${SHORT[c.r]}</b>${svg('s' + c.s)}</span>${svg('s' + c.s, 'big')}${extra}</${tag}>`;
  }

  function sortHand(hand) {
    const aceHigh = c => (c.r === 1 ? 14 : c.r);
    return [...hand].sort((a, b) => {
      if (!!a.joker !== !!b.joker) return a.joker ? 1 : -1;
      if (a.joker) return a.id - b.id;
      return settings.sort === 'farbe' ? a.s - b.s || a.r - b.r || a.id - b.id : aceHigh(a) - aceHigh(b) || a.s - b.s || a.id - b.id;
    });
  }

  /* ---------- Anzeige ---------- */
  function fitting(cards) {
    if (!cards.length || !me().opened || !myTurn() || g.phase !== 'play') return [];
    return g.melds.map((m, i) => (R.addAll(m, cards) ? i : -1)).filter(i => i >= 0);
  }

  function statusText() {
    if (g.phase === 'over') return ['Die Runde ist zu Ende.', ''];
    if (!myTurn()) return [`${last ? last + ' ' : ''}${g.players[g.turn].name} ist dran …`, ''];
    if (g.phase === 'draw') return [`${last ? last + ' ' : ''}Du bist dran: Nimm eine Karte.`, 'mine'];
    const s = selected();
    if (g.staged && !me().opened) return [`${g.staged} Punkte liegen, du brauchst ${g.rules.minFirst}. Lege noch mehr aus oder drücke „Zurück“.`, 'mine'];
    if (!s.length) return ['Tippe Karten an. Zum Schluss legst du eine Karte ab.', 'mine'];
    if (s.length >= 3) {
      const ms = R.splitSelection(s);
      if (ms) {
        const v = ms.reduce((n, m) => n + R.meldValue(m), 0);
        return [me().opened ? 'Das passt! Drücke „Auslegen“.' : `Das passt! Es zählt ${v} Punkte${g.rules.minFirst ? ` (nötig: ${g.rules.minFirst})` : ''}. Drücke „Auslegen“.`, 'mine'];
      }
    }
    if (fitting(s).length) return ['Diese Auswahl kannst du anlegen. Tippe auf die gelb umrandeten Karten.', 'mine'];
    if (s.length === 1) return [`${R.cardName(s[0])} ausgewählt. Drücke „Ablegen“, um deinen Zug zu beenden.`, 'mine'];
    return [`${s.length} Karten ausgewählt. Sie passen noch nicht zusammen.`, 'mine'];
  }

  function render() {
    if (!g) return;
    document.body.classList.toggle('four', settings.four);
    const W = document.body.clientWidth - 20, H = window.innerHeight;
    const narrow = W < 560;

    $('opponents').innerHTML = g.players.slice(1).map((p, i) =>
      `<div class="opp${g.turn === i + 1 && g.phase !== 'over' ? ' turn' : ''}"><b>${p.name}</b><span>${p.hand.length} ${p.hand.length === 1 ? 'Karte' : 'Karten'}</span></div>`).join('');
    $('score').innerHTML = `Runde ${g.round} von ${g.rules.rounds}<br><b>Deine Punkte: ${me().total}</b>`;

    const [text, kind] = msg ? [msg.text, msg.kind] : statusText();
    $('message').textContent = text;
    $('message').className = kind;

    // Tisch
    const s = selected();
    const fits = fitting(s);
    const tw = narrow ? 46 : (H < 720 ? 58 : 66) + (g.melds.length <= 6 ? 14 : 0);
    $('table').innerHTML = g.melds.length ? g.melds.map((m, i) =>
      `<button class="meld${fits.includes(i) || tipMeld === i ? ' fits' : ''}${fresh.has(i) ? ' fresh' : ''}" data-meld="${i}" aria-label="${m.cards.map(R.cardName).join(', ')}">${
        m.cards.map((c, k) => cardHTML(c, { w: tw, ml: k ? -Math.round(tw * 0.42) : 0, as: c.joker ? R.jokerStandsFor(m, k) : null })).join('')}</button>`).join('')
      : `<div class="empty">Hier liegen später die ausgelegten Karten.${g.rules.minFirst ? `<br>Zum ersten Auslegen brauchst du ${g.rules.minFirst} Punkte.` : ''}</div>`;

    // Stapel
    const pw = narrow ? 62 : H < 720 ? 92 : 108;
    const draw = myTurn() && g.phase === 'draw';
    $('stock').innerHTML = `<span class="card back" style="--w:${pw}px"></span><span class="label">Stapel</span>`;
    const top = g.discard[g.discard.length - 1];
    $('discard').innerHTML = (top ? cardHTML(top, { w: pw }) : `<span class="card slot" style="--w:${pw}px"></span>`) + '<span class="label">Ablage</span>';
    $('discard').setAttribute('aria-label', 'Ablagestapel' + (top ? ': ' + R.cardName(top) : ''));
    $('stock').classList.toggle('glow', draw && glow !== 'discard');
    $('discard').classList.toggle('glow', draw && glow !== 'stock' && R.canTakeDiscard(g));

    // Hand
    const hand = sortHand(me().hand);
    const ready = new Set(settings.help && g.phase !== 'over' ? R.bestMelds(hand).groups.flat().map(c => c.id) : []);
    let cw = narrow ? 78 : Math.min(124, Math.round(H * 0.155));
    const n = hand.length;
    const minStep = cw * 0.56; // so viel muss von jeder Karte sichtbar bleiben
    const rows = n > 1 && (W - cw) / (n - 1) < minStep ? 2 : 1;
    if (rows === 2 && !narrow) cw = Math.min(cw, Math.round(H * 0.11));
    const per = Math.ceil(n / rows);
    const step = per > 1 ? Math.min(cw + 6, (W - cw) / (per - 1)) : cw;
    let html = '';
    for (let r = 0; r < rows; r++)
      html += `<div class="row">${hand.slice(r * per, (r + 1) * per).map((c, i) =>
        cardHTML(c, { w: cw, ml: i ? Math.round((step - cw) * 10) / 10 : 0, button: true, sel: sel.has(c.id), ready: ready.has(c.id), isNew: myTurn() && c.id === g.drawnId })).join('')}</div>`;
    $('hand').innerHTML = html;

    // Knöpfe
    const play = myTurn() && g.phase === 'play';
    const set = (id, on, go) => { $(id).classList.toggle('off', !on); $(id).classList.toggle('go', !!(on && go)); $(id).setAttribute('aria-disabled', !on); };
    set('btnMeld', play && s.length >= 3 && !!R.splitSelection(s), true);
    set('btnAdd', play && fits.length > 0, true);
    set('btnDiscard', play && s.length === 1, true);
    set('btnUndo', play && undo.length > 0);
    set('btnTip', myTurn());
    $('btnSort').textContent = settings.sort === 'farbe' ? 'Nach Zahlen' : 'Nach Farben';
  }

  function say(text, kind) { msg = text ? { text, kind: kind || 'warn' } : null; render(); }

  /* ---------- Eigene Züge ---------- */
  function mine(action) {
    const before = JSON.stringify(g);
    const res = R.act(g, action);
    if (!res.ok) { say(res.why); return null; }
    if (action.t === 'meld' || action.t === 'add') undo.push(before); else undo = [];
    sel.clear(); msg = null; glow = null; tipMeld = null; last = ''; fresh.clear();
    return res;
  }

  function drawFrom(from) {
    if (!myTurn()) return say('Bitte warte kurz, du bist gleich dran.');
    if (g.phase !== 'draw') {
      if (from === 'discard' && sel.size === 1) return discard();
      return say(from === 'discard' ? 'Wähle eine Karte aus deiner Hand und drücke „Ablegen“.' : 'Du hast schon eine Karte genommen. Jetzt lege eine Karte ab.');
    }
    const res = mine({ t: 'draw', from });
    if (!res) return;
    if (res.over) return after();
    msg = { text: `Du hast ${R.cardName(res.card)} genommen.`, kind: 'mine' };
    after();
  }

  function needPlay() {
    if (!myTurn()) { say('Bitte warte kurz, du bist gleich dran.'); return false; }
    if (g.phase === 'draw') { say('Nimm zuerst eine Karte: vom Stapel oder von der Ablage.'); return false; }
    return true;
  }

  function meld() {
    if (!needPlay()) return;
    const ids = [...sel];
    if (ids.length < 3) return say('Wähle mindestens 3 Karten: gleiche Zahlen oder eine Reihe in einer Farbe.');
    if (mine({ t: 'meld', ids })) after();
  }

  function addTo(i) {
    if (!needPlay()) return;
    if (!sel.size) return say('Wähle zuerst eine Karte aus deiner Hand aus.');
    const res = mine({ t: 'add', ids: [...sel], meld: i });
    if (!res) return;
    fresh.add(i);
    if (res.jokers.length) msg = { text: 'Schön! Du hast einen Joker eingetauscht.', kind: 'mine' };
    after();
  }

  function addAny() {
    if (!needPlay()) return;
    if (!sel.size) return say('Wähle zuerst eine Karte aus deiner Hand aus.');
    if (!me().opened) return say('Anlegen darfst du erst, wenn du selbst ausgelegt hast.');
    const f = fitting(selected());
    if (!f.length) return say('Diese Auswahl passt an keine ausgelegten Karten.');
    if (f.length > 1) return say('Das passt an mehreren Stellen. Tippe auf die gelb umrandeten Karten, die du möchtest.', 'mine');
    addTo(f[0]);
  }

  function discard() {
    if (!needPlay()) return;
    if (sel.size !== 1) return say(sel.size ? 'Du kannst nur eine Karte ablegen. Wähle genau eine aus.' : 'Wähle zuerst die Karte aus, die du ablegen möchtest.');
    const c = selected()[0];
    const go = () => { if (mine({ t: 'discard', id: c.id })) after(); };
    if (c.joker && me().hand.length > 1)
      return dialog(`<h1>Joker wirklich ablegen?</h1><p>Der Joker ist sehr wertvoll: Er ersetzt jede andere Karte.</p>
        <div class="stack"><button class="btn go" data-do="close">Joker behalten</button><button class="btn" data-do="yes">Trotzdem ablegen</button></div>`, { yes: go });
    go();
  }

  function takeBack() {
    if (!undo.length) return say('Es gibt nichts zurückzunehmen.');
    g = JSON.parse(undo.pop());
    sel.clear(); fresh.clear(); tipMeld = null;
    msg = { text: 'Zurückgenommen. Die Karten sind wieder in deiner Hand.', kind: 'mine' };
    after();
  }

  function tip() {
    if (!myTurn()) return say('Bitte warte kurz, du bist gleich dran.');
    sel.clear(); glow = null; tipMeld = null;
    if (g.staged && !me().opened) {
      const b = R.chooseAction(g, 'mittel');
      if (b.t !== 'meld') return say('Die ausgelegten Karten reichen noch nicht. Drücke „Zurück“ und sammle weiter.', 'tip');
    }
    const a = R.chooseAction(g, 'mittel');
    const name = id => R.cardName(me().hand.find(c => c.id === id));
    if (a.t === 'draw') {
      glow = a.from;
      const top = g.discard[g.discard.length - 1];
      return say(a.from === 'discard'
        ? `Tipp: Nimm ${R.cardName(top)} von der Ablage. ${a.why === 'joker' ? 'Ein Joker ersetzt jede Karte.' : 'Die Karte passt gut zu deinen Karten.'}`
        : top ? `Tipp: Nimm eine Karte vom Stapel. ${R.cardName(top)} hilft dir gerade nicht.` : 'Tipp: Nimm eine Karte vom Stapel.', 'tip');
    }
    if (a.t === 'meld') {
      a.ids.forEach(id => sel.add(id));
      return say('Tipp: Diese Karten kannst du auslegen. Drücke „Auslegen“.', 'tip');
    }
    if (a.t === 'add') {
      sel.add(a.ids[0]); tipMeld = a.meld;
      return say(a.swap ? `Tipp: Tausche ${name(a.ids[0])} gegen den Joker. Tippe auf die gelb umrandeten Karten.`
        : `Tipp: ${name(a.ids[0])} kannst du anlegen. Tippe auf die gelb umrandeten Karten.`, 'tip');
    }
    sel.add(a.id);
    say(me().hand.length === 1 ? 'Tipp: Lege deine letzte Karte ab. Damit gewinnst du die Runde!'
      : `Tipp: Lege ${name(a.id)} ab. Diese Karte brauchst du am wenigsten.`, 'tip');
  }

  /* ---------- Ablauf ---------- */
  function after() {
    save(); render();
    clearTimeout(timer);
    if (g.phase === 'over') { timer = setTimeout(showResult, 900); return; }
    if (!myTurn()) timer = setTimeout(computerStep, delay());
  }
  const delay = () => (settings.speed === 'langsam' ? 1900 : settings.speed === 'schnell' ? 500 : 1100);

  function computerStep() {
    if ($('dlg').open) { timer = setTimeout(computerStep, 400); return; } // Menü offen: warten
    if (!g || g.phase === 'over' || myTurn()) return;
    const p = g.players[g.turn];
    const a = R.chooseAction(g, settings.level);
    const res = R.act(g, a);
    msg = null;
    if (a.t === 'draw') {
      fresh.clear();
      last = a.from === 'discard' ? `${p.name} nimmt ${R.cardName(res.card)} von der Ablage.` : `${p.name} nimmt eine Karte vom Stapel.`;
    } else if (a.t === 'meld') {
      res.melds.forEach((_, k) => fresh.add(g.melds.length - 1 - k));
      last = `${p.name} legt Karten aus.`;
    } else if (a.t === 'add') {
      fresh.add(a.meld);
      last = res.jokers.length ? `${p.name} tauscht einen Joker ein.` : `${p.name} legt eine Karte an.`;
    } else last = `${p.name} legt ${R.cardName(res.card)} ab.`;
    after();
  }

  function newGame() {
    clearTimeout(timer);
    const { opponents, minFirst, rounds, takeDiscard } = settings;
    g = R.newGame({ opponents, minFirst, rounds, takeDiscard });
    resetView(); after();
  }
  function nextRound() { R.startRound(g); resetView(); after(); }
  function resetView() { sel.clear(); undo = []; msg = null; last = ''; fresh.clear(); glow = null; tipMeld = null; }

  /* ---------- Fenster ---------- */
  let handlers = {}, locked = false;
  function dialog(html, on, lock) {
    handlers = on || {}; locked = !!lock;
    $('dlg').innerHTML = html;
    if (!$('dlg').open) $('dlg').showModal();
    $('dlg').scrollTop = 0;
  }
  $('dlg').addEventListener('cancel', e => { if (locked) e.preventDefault(); });
  $('dlg').addEventListener('click', e => {
    const b = e.target.closest('[data-do]');
    if (!b) return;
    const f = handlers[b.dataset.do];
    if (b.dataset.keep === undefined) $('dlg').close();
    if (f) f(b);
  });

  function showResult() {
    const r = g.result, pl = g.players;
    const best = Math.min(...pl.map(p => p.total));
    const winners = pl.filter(p => p.total === best);
    let title;
    if (r.final) title = winners.includes(me()) ? (winners.length > 1 ? 'Unentschieden!' : 'Du hast das Spiel gewonnen!') : `${winners.map(p => p.name).join(' und ')} ${winners.length > 1 ? 'gewinnen' : 'gewinnt'} das Spiel.`;
    else title = r.winner === ME ? 'Du hast die Runde gewonnen!' : r.winner === null ? 'Die Karten sind aufgebraucht.' : `${pl[r.winner].name} gewinnt die Runde.`;
    dialog(`<h1>${title}</h1>
      ${r.hand ? `<p><b>Hand-Rommé!</b> ${r.winner === ME ? 'Du hast' : pl[r.winner].name + ' hat'} alles auf einmal ausgelegt. Die Punkte zählen doppelt.</p>` : ''}
      <p>Wer Karten übrig hat, bekommt Strafpunkte. Die wenigsten Punkte gewinnen.</p>
      <table><tr><th></th>${pl.map(p => `<th>${p.name}</th>`).join('')}</tr>
      ${g.history.map((h, i) => `<tr><td>Runde ${i + 1}</td>${h.map(x => `<td>${x}</td>`).join('')}</tr>`).join('')}
      <tr class="sum"><td>Zusammen</td>${pl.map(p => `<td>${p.total}</td>`).join('')}</tr></table>
      <div class="stack"><button class="btn go" data-do="next">${r.final ? 'Neues Spiel' : 'Nächste Runde'}</button>
      ${r.final ? '<button class="btn" data-do="set">Einstellungen</button>' : ''}</div>`,
    { next: r.final ? newGame : nextRound, set: () => showSettings(showResult) }, true);
  }

  function showMenu() {
    dialog(`<h1>Menü</h1><div class="stack">
      <button class="btn go" data-do="close">Weiterspielen</button>
      <button class="btn" data-do="rules">So geht Rommé</button>
      <button class="btn" data-do="set">Einstellungen</button>
      <button class="btn" data-do="new">Neues Spiel anfangen</button></div>`,
    {
      rules: () => showRules(), set: () => showSettings(),
      new: () => dialog(`<h1>Neues Spiel anfangen?</h1><p>Das jetzige Spiel ist dann beendet.</p><div class="stack">
        <button class="btn go" data-do="close">Nein, weiterspielen</button><button class="btn" data-do="yes">Ja, neues Spiel</button></div>`, { yes: newGame }),
    });
  }

  const OPTIONS = [
    ['level', 'Wie stark spielt der Computer?', [['leicht', 'Leicht'], ['mittel', 'Mittel'], ['schwer', 'Schwer']], 'Gilt sofort.'],
    ['help', 'Fertige Kombinationen in der Hand grün markieren', [[true, 'Ja'], [false, 'Nein']]],
    ['speed', 'Wie schnell spielt der Computer?', [['langsam', 'Langsam'], ['normal', 'Normal'], ['schnell', 'Schnell']]],
    ['four', 'Farben der Karten', [[false, 'Rot und Schwarz'], [true, 'Vier Farben']], 'Vier Farben: Kreuz grün, Karo blau. So verwechselt man sie nicht so leicht.'],
    ['opponents', 'Anzahl der Gegner', [[1, '1'], [2, '2'], [3, '3']], 'Gilt ab dem nächsten Spiel.'],
    ['rounds', 'Runden pro Spiel', [[1, '1'], [3, '3'], [5, '5']], 'Gilt ab dem nächsten Spiel.'],
    ['minFirst', 'Punkte für das erste Auslegen', [[0, 'Keine'], [30, '30'], [40, '40']], 'Gilt ab dem nächsten Spiel. „Keine“ ist am einfachsten.'],
    ['takeDiscard', 'Von der Ablage nehmen', [['immer', 'Immer erlaubt'], ['nachAuslegen', 'Erst nach dem Auslegen']], 'Gilt ab dem nächsten Spiel.'],
  ];
  function showSettings(back) {
    const draw = () => {
      const y = $('dlg').scrollTop;
      dialog(`<h1>Einstellungen</h1>${OPTIONS.map(([k, label, ch, note], i) =>
        `<div class="opt"><span>${label}</span><div class="choices">${ch.map(([v, t], j) =>
          `<button class="btn" data-do="pick" data-keep data-i="${i}" data-j="${j}" aria-pressed="${settings[k] === v}">${t}</button>`).join('')}</div>${note ? `<small>${note}</small>` : ''}</div>`).join('')}
        <div class="stack"><button class="btn go" data-do="done">Fertig</button></div>`,
      {
        pick: b => { const o = OPTIONS[b.dataset.i]; settings[o[0]] = o[2][b.dataset.j][0]; saveSettings(); render(); draw(); },
        done: () => { if (back) back(); },
      }, !!back);
      $('dlg').scrollTop = y;
    };
    draw();
  }

  function showRules(first) {
    const ex = t => `<div class="ex">${t.map((x, i) => cardHTML(x, { w: 72, ml: i ? 5 : 0 })).join('')}</div>`;
    const c = (s, r) => ({ s, r }), J = { joker: true };
    dialog(`<h1>So geht Rommé</h1>
      <p>Werde als Erster alle Karten los. Dafür legst du passende Karten auf den Tisch.</p>
      <h2>Was passt zusammen?</h2>
      <p>Drei oder vier <b>gleiche Zahlen oder Bilder</b> in verschiedenen Farben:</p>${ex([c(2, 7), c(1, 7), c(0, 7)])}
      <p>Eine <b>Reihe</b> von mindestens drei Karten in derselben Farbe:</p>${ex([c(2, 5), c(2, 6), c(2, 7)])}
      <p>Ein <b>Joker</b> ersetzt jede Karte. Hier steht er für die Dame:</p>${ex([c(1, 11), J, c(1, 13)])}
      <h2>So läuft dein Zug</h2>
      <p><b>1.</b> Nimm eine Karte vom Stapel oder von der Ablage.</p>
      <p><b>2.</b> Wenn etwas passt: Karten antippen und „Auslegen“ drücken.${settings.minFirst ? ` Beim ersten Mal müssen es zusammen mindestens ${settings.minFirst} Punkte sein.` : ''}</p>
      <p><b>3.</b> Hast du schon ausgelegt, darfst du auch einzelne Karten an alle ausgelegten Karten anlegen.</p>
      <p><b>4.</b> Lege zum Schluss eine Karte ab. Auch deine allerletzte Karte legst du ab. Dann hast du gewonnen.</p>
      <h2>Punkte</h2>
      <p>Die Zahlen zählen ihren Wert. Bube, Dame und König zählen 10, das Ass 11 und der Joker auf der Hand 20. Liegt das Ass vor der Zwei, zählt es 1.</p>
      <h2>Wenn du nicht weiterweißt</h2>
      <p>Drücke den blauen Knopf „Tipp“. Das kostet nichts und du kannst ihn immer benutzen.</p>
      <div class="stack"><button class="btn go" data-do="ok">${first ? 'Los geht’s' : 'Weiterspielen'}</button></div>`,
    { ok: () => { store.set('seenRules', true); if (first) newGame(); } }, first);
  }

  /* ---------- Bedienung ---------- */
  $('hand').addEventListener('click', e => {
    const b = e.target.closest('[data-id]');
    if (!b) return;
    const id = +b.dataset.id;
    sel.has(id) ? sel.delete(id) : sel.add(id);
    msg = null; tipMeld = null;
    render();
  });
  $('table').addEventListener('click', e => { const b = e.target.closest('[data-meld]'); if (b) addTo(+b.dataset.meld); });
  $('stock').onclick = () => drawFrom('stock');
  $('discard').onclick = () => drawFrom('discard');
  $('btnMeld').onclick = meld;
  $('btnAdd').onclick = addAny;
  $('btnDiscard').onclick = discard;
  $('btnUndo').onclick = takeBack;
  $('btnTip').onclick = tip;
  $('btnMenu').onclick = showMenu;
  $('btnSort').onclick = () => { settings.sort = settings.sort === 'farbe' ? 'zahl' : 'farbe'; saveSettings(); render(); };
  window.addEventListener('resize', render);

  // Bildschirm beim Spielen anlassen
  const stayAwake = () => { if (document.visibilityState === 'visible' && navigator.wakeLock) navigator.wakeLock.request('screen').catch(() => {}); };
  document.addEventListener('visibilitychange', stayAwake);
  stayAwake();

  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');

  /* ---------- Start ---------- */
  const old = store.get('game', null);
  if (old && old.g) { g = old.g; undo = old.undo || []; last = old.last || ''; after(); }
  else if (!store.get('seenRules', false)) {
    g = R.newGame({ ...settings }); render(); showRules(true);
  } else newGame();
})();

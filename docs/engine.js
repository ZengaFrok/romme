/* Rommé – Spielregeln und Computergegner (ohne Oberfläche, läuft auch in Node). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Romme = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Karte: { id, s: Farbe 0-3 (Kreuz, Pik, Herz, Karo), r: Rang 1-13 (1 = Ass) }, Joker: { id, joker: true }
  const SUITS = ['Kreuz', 'Pik', 'Herz', 'Karo'];
  const RANKS = ['', 'Ass', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'Bube', 'Dame', 'König'];
  const HAND_SIZE = 13;

  const cardName = c => (c.joker ? 'Joker' : SUITS[c.s] + ' ' + RANKS[c.r]);
  const rankPoints = r => (r === 1 ? 11 : r >= 10 ? 10 : r);
  const cardPoints = c => (c.joker ? 20 : rankPoints(c.r));
  const handPoints = cards => cards.reduce((n, c) => n + cardPoints(c), 0);
  // Position in einer Reihe: 1 = Ass unten, 14 = Ass oben
  const posRank = p => (p === 14 ? 1 : p);
  const posPoints = p => (p === 1 ? 1 : rankPoints(posRank(p)));

  function newDeck() {
    const d = [];
    let id = 0;
    for (let k = 0; k < 2; k++)
      for (let s = 0; s < 4; s++) for (let r = 1; r <= 13; r++) d.push({ id: id++, s, r });
    for (let j = 0; j < 6; j++) d.push({ id: id++, joker: true });
    return d;
  }

  function shuffle(a, rng) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /* ---------- Kombinationen ---------- */
  // Kombination: { type:'set', r, cards } oder { type:'run', s, start, cards } (cards[i] liegt auf start+i)

  function meldValue(m) {
    if (m.type === 'set') return m.cards.length * rankPoints(m.r);
    return m.cards.reduce((n, _, i) => n + posPoints(m.start + i), 0);
  }

  // Bildet aus Karten genau eine Kombination oder liefert null.
  function makeMeld(cards) {
    const nat = cards.filter(c => !c.joker);
    const jok = cards.filter(c => c.joker);
    if (cards.length < 3 || jok.length >= nat.length) return null;

    if (cards.length <= 4 && nat.every(c => c.r === nat[0].r) && new Set(nat.map(c => c.s)).size === nat.length)
      return { type: 'set', r: nat[0].r, cards: [...nat.sort((a, b) => a.s - b.s), ...jok] };

    if (!nat.every(c => c.s === nat[0].s) || cards.length > 14) return null;
    for (const high of [true, false]) {
      const byPos = new Map();
      for (const c of nat) byPos.set(c.r === 1 && high ? 14 : c.r, c);
      // Beide Asse einer Farbe: eins unten, eins oben
      if (byPos.size < nat.length && nat.length - byPos.size === 1 && nat.filter(c => c.r === 1).length === 2)
        byPos.set(1, nat.find(c => c.r === 1 && c !== byPos.get(14)));
      if (byPos.size !== nat.length) continue;
      const ps = [...byPos.keys()];
      let lo = Math.min(...ps), hi = Math.max(...ps);
      let spare = cards.length - (hi - lo + 1);
      if (spare < 0) continue;
      while (spare && hi < 14) { hi++; spare--; }
      while (spare && lo > 1) { lo--; spare--; }
      if (spare) continue;
      const pool = [...jok], out = [];
      for (let p = lo; p <= hi; p++) out.push(byPos.get(p) || pool.pop());
      return { type: 'run', s: nat[0].s, start: lo, cards: out };
    }
    return null;
  }

  // Welche Karte vertritt der Joker an Stelle i? (Text)
  function jokerStandsFor(m, i) {
    if (m.type === 'run') return { s: m.s, r: posRank(m.start + i) };
    const missing = [0, 1, 2, 3].filter(s => !m.cards.some(c => !c.joker && c.s === s));
    return { r: m.r, s: missing.length === 1 ? missing[0] : null };
  }

  // Legt eine Karte an. Liefert { meld, joker? } (joker = eingetauschter Joker) oder null.
  function addToMeld(m, c) {
    const cards = m.cards;
    const jokers = cards.filter(x => x.joker).length;
    if (c.joker) {
      if (jokers + 1 >= cards.length - jokers) return null;
      if (m.type === 'set') return cards.length < 4 ? { meld: { ...m, cards: [...cards, c] } } : null;
      if (m.start + cards.length - 1 < 14) return { meld: { ...m, cards: [...cards, c] } };
      if (m.start > 1) return { meld: { ...m, start: m.start - 1, cards: [c, ...cards] } };
      return null;
    }
    if (m.type === 'set') {
      if (c.r !== m.r || cards.some(x => !x.joker && x.s === c.s)) return null;
      const j = cards.findIndex(x => x.joker);
      if (j >= 0) return { meld: { ...m, cards: cards.map((x, i) => (i === j ? c : x)) }, joker: cards[j] };
      return { meld: { ...m, cards: [...cards, c] } };
    }
    if (c.s !== m.s) return null;
    const poss = c.r === 1 ? [14, 1] : [c.r];
    for (const p of poss) {
      const i = p - m.start;
      if (i >= 0 && i < cards.length && cards[i].joker)
        return { meld: { ...m, cards: cards.map((x, k) => (k === i ? c : x)) }, joker: cards[i] };
    }
    for (const p of poss) {
      if (p === m.start + cards.length) return { meld: { ...m, cards: [...cards, c] } };
      if (p === m.start - 1) return { meld: { ...m, start: p, cards: [c, ...cards] } };
    }
    return null;
  }

  // Mehrere Karten an dieselbe Kombination, Reihenfolge egal.
  function addAll(m, cards) {
    let rest = [...cards], meld = m;
    const jokers = [];
    while (rest.length) {
      let hit = -1;
      // echte Karten zuerst, Joker zuletzt
      const order = rest.map((c, i) => i).sort((a, b) => !!rest[a].joker - !!rest[b].joker);
      for (const i of order) {
        const res = addToMeld(meld, rest[i]);
        if (res) { meld = res.meld; if (res.joker) jokers.push(res.joker); hit = i; break; }
      }
      if (hit < 0) return null;
      rest.splice(hit, 1);
    }
    return { meld, jokers };
  }

  /* ---------- Beste Aufteilung einer Hand ---------- */
  // Liefert { groups: [[Karten]…], value, removed, rest }
  function bestMelds(hand) {
    const cnt = new Array(52).fill(0);
    let J = 0;
    for (const c of hand) c.joker ? J++ : cnt[c.s * 13 + c.r - 1]++;

    const byLow = new Map(); // kleinster Kartentyp -> Kandidaten
    const seen = new Set();
    const addCand = (types, jokers, value) => {
      const key = types.join() + '|' + jokers + '|' + value;
      if (seen.has(key)) return;
      seen.add(key);
      const low = Math.min(...types);
      if (!byLow.has(low)) byLow.set(low, []);
      byLow.get(low).push({ types, jokers, value, pen: types.reduce((n, t) => n + rankPoints((t % 13) + 1), 0) + jokers * 20 });
    };
    // Plätze (Typen) mit Jokern an beliebigen Stellen
    const expand = (slots, value) => {
      for (let mask = 0; mask < 1 << slots.length; mask++) {
        const types = slots.filter((_, i) => !(mask >> i & 1));
        const jk = slots.length - types.length;
        if (jk > J || jk >= types.length || types.some(t => !cnt[t])) continue;
        addCand(types, jk, value);
      }
    };
    for (let s = 0; s < 4; s++)
      for (let L = 3; L <= 5; L++)
        for (let p = 1; p + L - 1 <= 14; p++) {
          const slots = [];
          let v = 0;
          for (let q = p; q < p + L; q++) { slots.push(s * 13 + posRank(q) - 1); v += posPoints(q); }
          expand(slots, v);
        }
    for (let r = 1; r <= 13; r++)
      for (const ss of [[0, 1, 2, 3], [0, 1, 2], [0, 1, 3], [0, 2, 3], [1, 2, 3]])
        expand(ss.map(s => s * 13 + r - 1), ss.length * rankPoints(r));

    const memo = new Map();
    const rec = (from, jk) => {
      let t = from;
      while (t < 52 && !cnt[t]) t++;
      if (t === 52) return { score: 0, next: null };
      const key = t + ':' + jk + ':' + cnt.slice(t).join('');
      const m = memo.get(key);
      if (m) return m;
      cnt[t]--;
      let best = { score: rec(t, jk).score, skip: t, jk };
      cnt[t]++;
      for (const c of byLow.get(t) || []) {
        if (c.jokers > jk || c.types.some(x => !cnt[x])) continue;
        c.types.forEach(x => cnt[x]--);
        const sc = rec(t, jk - c.jokers).score + c.pen * 1000 + c.value;
        c.types.forEach(x => cnt[x]++);
        if (sc > best.score) best = { score: sc, cand: c };
      }
      memo.set(key, best);
      return best;
    };

    // Lösung zurückverfolgen und echte Karten zuordnen
    const pool = [...hand];
    const take = f => pool.splice(pool.findIndex(f), 1)[0];
    const groups = [];
    let jk = J, t = 0;
    for (;;) {
      while (t < 52 && !cnt[t]) t++;
      if (t === 52) break;
      const b = rec(t, jk);
      if (b.cand) {
        const g = b.cand.types.map(x => take(c => !c.joker && c.s * 13 + c.r - 1 === x));
        for (let k = 0; k < b.cand.jokers; k++) g.push(take(c => c.joker));
        b.cand.types.forEach(x => cnt[x]--);
        jk -= b.cand.jokers;
        groups.push(g);
      } else cnt[t]--;
    }
    return {
      groups,
      value: groups.reduce((n, g) => n + meldValue(makeMeld(g)), 0),
      removed: handPoints(hand) - handPoints(pool),
      rest: pool,
    };
  }

  // Teilt eine Auswahl restlos in Kombinationen auf (oder null).
  function splitSelection(cards) {
    const one = makeMeld(cards);
    if (one) return [one];
    if (cards.length < 6) return null;
    const b = bestMelds(cards);
    return b.rest.length ? null : b.groups.map(makeMeld);
  }

  // Wie bestMelds, behält aber immer eine Karte zum Ablegen übrig.
  function planMelds(hand, forbiddenId) {
    const b = bestMelds(hand);
    if (b.rest.some(c => c.id !== forbiddenId)) return b;
    let best = null;
    for (const c of hand) {
      if (c.id === forbiddenId) continue;
      const p = bestMelds(hand.filter(x => x !== c));
      p.rest = [...p.rest, c];
      if (!best || p.removed > best.removed) best = p;
    }
    return best || { groups: [], value: 0, removed: 0, rest: [...hand] };
  }

  /* ---------- Spielablauf ---------- */

  const DEFAULT_RULES = { opponents: 1, minFirst: 30, rounds: 3, takeDiscard: 'immer' };
  const NAMES = { 1: ['Anna'], 2: ['Anna', 'Karl'], 3: ['Anna', 'Karl', 'Rosi'] };

  function newGame(rules, rng) {
    rules = { ...DEFAULT_RULES, ...rules };
    const names = ['Du', ...NAMES[rules.opponents]];
    const g = {
      rules, round: 0, starter: Math.floor((rng || Math.random)() * names.length),
      players: names.map(name => ({ name, total: 0, hand: [], opened: false, picked: [] })),
      history: [],
    };
    startRound(g, rng);
    return g;
  }

  function startRound(g, rng) {
    const deck = shuffle(newDeck(), rng || Math.random);
    g.round++;
    g.players.forEach(p => { p.hand = deck.splice(0, HAND_SIZE); p.opened = false; p.picked = []; });
    g.discard = [deck.pop()];
    g.stock = deck;
    g.melds = [];
    g.turn = (g.starter + g.round - 1) % g.players.length;
    g.turnNo = 0;
    g.result = null;
    beginTurn(g);
  }

  function beginTurn(g) {
    g.phase = 'draw';
    g.turnNo++;
    g.drawnId = null;     // gerade gezogene Karte
    g.forbiddenId = null; // vom Ablagestapel genommen: darf nicht gleich zurück
    g.staged = 0;         // Punkte der Erstauslage in diesem Zug
    const p = g.players[g.turn];
    g.wasOpened = p.opened;
  }

  const cur = g => g.players[g.turn];
  const canUseTable = g => cur(g).opened; // anlegen/tauschen erst nach gültiger Erstauslage
  const canTakeDiscard = g => g.discard.length > 0 && (g.rules.takeDiscard === 'immer' || cur(g).opened);

  // Führt einen Zug aus. Liefert { ok:true, … } oder { ok:false, why }.
  function act(g, a) {
    const p = cur(g);
    const no = why => ({ ok: false, why });
    if (g.phase === 'over') return no('Die Runde ist zu Ende.');

    if (a.t === 'draw') {
      if (g.phase !== 'draw') return no('Du hast schon eine Karte gezogen.');
      let c;
      if (a.from === 'discard') {
        if (!g.discard.length) return no('Der Ablagestapel ist leer.');
        if (!canTakeDiscard(g)) return no('Vom Ablagestapel darfst du erst nehmen, wenn du ausgelegt hast.');
        c = g.discard.pop();
        g.forbiddenId = c.id;
        p.picked.push(c);
      } else {
        if (!g.stock.length) {
          if (g.discard.length < 2) { endRound(g, null); return { ok: true, over: true }; }
          const top = g.discard.pop();
          g.stock = shuffle(g.discard, a.rng || Math.random);
          g.discard = [top];
        }
        c = g.stock.pop();
      }
      p.hand.push(c);
      g.drawnId = c.id;
      g.phase = 'play';
      return { ok: true, card: c };
    }

    if (g.phase !== 'play') return no('Ziehe zuerst eine Karte.');

    if (a.t === 'meld') {
      const cards = a.ids.map(id => p.hand.find(c => c.id === id));
      if (cards.length < 3 || cards.some(c => !c)) return no('Zum Auslegen brauchst du mindestens 3 passende Karten.');
      const melds = a.groups ? a.groups.map(ids => makeMeld(ids.map(id => p.hand.find(c => c.id === id)))) : splitSelection(cards);
      if (!melds || melds.some(m => !m)) return no('Diese Karten passen nicht zusammen.');
      if (p.hand.length - cards.length < 1) return no('Eine Karte musst du behalten: Die letzte Karte wird abgelegt.');
      const value = melds.reduce((n, m) => n + meldValue(m), 0);
      p.hand = p.hand.filter(c => !a.ids.includes(c.id));
      melds.forEach(m => { m.by = g.turn; g.melds.push(m); });
      if (!p.opened) {
        g.staged += value;
        if (g.staged >= g.rules.minFirst) p.opened = true;
      }
      return { ok: true, melds, value, missing: p.opened ? 0 : g.rules.minFirst - g.staged };
    }

    if (a.t === 'add') {
      if (!canUseTable(g)) return no('Anlegen darfst du erst, wenn du selbst ausgelegt hast.');
      const m = g.melds[a.meld];
      const cards = a.ids.map(id => p.hand.find(c => c.id === id));
      if (!m || !cards.length || cards.some(c => !c)) return no('Wähle zuerst eine Karte aus.');
      const res = addAll(m, cards);
      if (!res) return no(cards.length > 1 ? 'Diese Karten passen dort nicht.' : 'Diese Karte passt dort nicht.');
      if (p.hand.length - cards.length + res.jokers.length < 1) return no('Deine letzte Karte legst du auf den Ablagestapel. Damit gewinnst du!');
      g.melds[a.meld] = res.meld;
      p.hand = p.hand.filter(c => !a.ids.includes(c.id)).concat(res.jokers);
      return { ok: true, jokers: res.jokers };
    }

    if (a.t === 'discard') {
      const c = p.hand.find(x => x.id === a.id);
      if (!c) return no('Wähle zuerst eine Karte aus.');
      if (!p.opened && g.staged > 0)
        return no(`Beim ersten Auslegen brauchst du ${g.rules.minFirst} Punkte, du hast erst ${g.staged}. Lege noch mehr aus oder drücke „Zurück“.`);
      if (c.id === g.forbiddenId && p.hand.length > 1) return no('Diese Karte hast du gerade vom Ablagestapel genommen. Lege eine andere ab.');
      p.hand = p.hand.filter(x => x !== c);
      g.discard.push(c);
      if (!p.hand.length) { endRound(g, g.turn); return { ok: true, card: c, over: true }; }
      g.turn = (g.turn + 1) % g.players.length;
      beginTurn(g);
      return { ok: true, card: c };
    }
    return no('Unbekannter Zug.');
  }

  function endRound(g, winner) {
    // Hand-Rommé: Gewinner hatte vor diesem Zug noch nichts ausgelegt -> doppelte Punkte
    const hand = winner !== null && !g.wasOpened;
    const points = g.players.map((p, i) => (i === winner ? 0 : handPoints(p.hand) * (hand ? 2 : 1)));
    g.players.forEach((p, i) => { p.total += points[i]; });
    g.history.push(points);
    g.phase = 'over';
    g.result = { winner, hand, points, final: g.round >= g.rules.rounds };
  }

  /* ---------- Computergegner ---------- */

  // Wie wertvoll ist es, die Karte zu behalten?
  function keepScore(g, hand, c, level) {
    if (c.joker) return 1000;
    const hard = level === 'schwer';
    let gone = null;
    if (hard) { // sichtbare Karten zählen
      gone = new Array(52).fill(0);
      for (const x of [...g.discard, ...g.melds.flatMap(m => m.cards), ...hand]) if (!x.joker) gone[x.s * 13 + x.r - 1]++;
    }
    const left = (s, r) => (r < 1 || r > 14 ? 0 : gone ? 2 - gone[s * 13 + posRank(r) - 1] : 1);
    let v = 0;
    for (const o of hand) {
      if (o === c || o.joker) continue;
      if (o.r === c.r && o.s !== c.s) {
        const outs = [0, 1, 2, 3].filter(s => s !== c.s && s !== o.s).reduce((n, s) => n + left(s, c.r), 0);
        v += 3 * outs;
      } else if (o.s === c.s && o.r !== c.r) {
        const ps = x => (x.r === 1 ? [1, 14] : [x.r]);
        let best = 0;
        for (const a of ps(c)) for (const b of ps(o)) {
          const lo = Math.min(a, b), d = Math.abs(a - b);
          if (d === 1) best = Math.max(best, 3 * (left(c.s, lo - 1) + left(c.s, lo + 2)));
          if (d === 2) best = Math.max(best, 3 * left(c.s, lo + 1));
        }
        v += best;
      }
    }
    const minOther = Math.min(...g.players.filter((_, i) => i !== g.turn).map(p => p.hand.length));
    v -= cardPoints(c) * (cur(g).opened || minOther < 6 ? 0.8 : 0.25);
    if (hard) {
      const next = g.players[(g.turn + 1) % g.players.length];
      if (next.opened && g.melds.some(m => addToMeld(m, c))) v += 6;
      for (const x of next.picked) // sammelt der Nächste so etwas?
        if (x.r === c.r || (x.s === c.s && Math.abs(x.r - c.r) <= 2)) v += 3;
    }
    return v;
  }

  // Der nächste einzelne Schritt für den Spieler am Zug. Wird auch für „Tipp“ benutzt.
  function chooseAction(g, level, rng) {
    rng = rng || Math.random;
    const p = cur(g);
    const easy = level === 'leicht';

    if (g.phase === 'draw') {
      const top = g.discard[g.discard.length - 1];
      if (top && !top.joker && canTakeDiscard(g) || top && top.joker && canTakeDiscard(g)) {
        let why = null;
        if (top.joker) why = 'joker';
        else if (p.opened && g.melds.some(m => (addToMeld(m, top) || {}).joker)) why = 'tausch';
        else {
          const before = bestMelds(p.hand), after = bestMelds([...p.hand, top]);
          if (after.removed > before.removed && !after.rest.includes(top)) why = 'kombi';
        }
        if (why && !(easy && rng() < 0.6)) return { t: 'draw', from: 'discard', why };
      }
      return { t: 'draw', from: 'stock' };
    }

    const plan = planMelds(p.hand, g.forbiddenId);
    const enough = p.opened || g.staged + plan.value >= g.rules.minFirst;
    if (plan.groups.length && enough && !(easy && !p.opened && g.turnNo <= g.players.length * 4)) {
      const groups = plan.groups.map(x => x.map(c => c.id));
      return { t: 'meld', ids: groups.flat(), groups };
    }

    if (p.opened) {
      // Joker eintauschen, dann einzelne Karten anlegen
      const nat = p.hand.filter(c => !c.joker);
      if (!easy)
        for (const c of nat)
          for (let i = 0; i < g.melds.length; i++)
            if ((addToMeld(g.melds[i], c) || {}).joker) return { t: 'add', ids: [c.id], meld: i, swap: true };
      if (p.hand.length > 1 && !(easy && rng() < 0.35)) {
        for (const c of nat) {
          if (p.hand.length === 2 && p.hand.find(x => x !== c).id === g.forbiddenId) continue;
          for (let i = 0; i < g.melds.length; i++) {
            const res = addToMeld(g.melds[i], c);
            if (res) return { t: 'add', ids: [c.id], meld: i, swap: !!res.joker };
          }
        }
        // Joker nur anlegen, wenn man damit Schluss machen kann
        const jk = p.hand.filter(c => c.joker);
        if (jk.length && nat.length <= 1 && p.hand.length > 1)
          for (let i = 0; i < g.melds.length; i++)
            if (addToMeld(g.melds[i], jk[0])) return { t: 'add', ids: [jk[0].id], meld: i };
      }
    }

    const can = p.hand.filter(c => c.id !== g.forbiddenId || p.hand.length === 1);
    let pool = can.filter(c => plan.rest.includes(c) && !c.joker);
    if (!pool.length) pool = can.filter(c => !c.joker);
    if (!pool.length) pool = can;
    if (easy && rng() < 0.4) return { t: 'discard', id: pool[Math.floor(rng() * pool.length)].id };
    let best = null, bv = Infinity;
    for (const c of pool) {
      const v = keepScore(g, p.hand, c, level);
      if (v < bv) { bv = v; best = c; }
    }
    return { t: 'discard', id: best.id };
  }

  return {
    SUITS, RANKS, cardName, cardPoints, handPoints, newDeck, makeMeld, meldValue, jokerStandsFor,
    addToMeld, addAll, bestMelds, splitSelection, newGame, startRound, act, chooseAction, canTakeDiscard,
  };
});

// Aufruf: node --test test/
const test = require('node:test');
const assert = require('node:assert');
const R = require('../docs/engine.js');

let nid = 1000;
const S = { K: 0, P: 1, H: 2, C: 3 }; // Kreuz, Pik, Herz, Caro
const c = t => (t === 'J' ? { id: nid++, joker: true } : { id: nid++, s: S[t[0]], r: +t.slice(1) });
const cs = s => s.split(' ').map(c);
const rng = seed => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

test('gültige und ungültige Kombinationen', () => {
  const val = s => { const m = R.makeMeld(cs(s)); return m && R.meldValue(m); };
  assert.equal(val('H7 P7 K7'), 21);
  assert.equal(val('H7 P7 K7 C7'), 28);
  assert.equal(val('H7 H7 K7'), null);       // gleiche Farbe doppelt
  assert.equal(val('H1 H2 H3'), 6);          // Ass unten = 1
  assert.equal(val('H12 H13 H1'), 31);       // Ass oben = 11
  assert.equal(val('H13 H1 H2'), null);      // nicht über Eck
  assert.equal(val('H5 J H7'), 18);
  assert.equal(val('H12 H13 J'), 31);
  assert.equal(val('H13 H1 J'), 31);
  assert.equal(val('H1 H2 J'), 6);
  assert.equal(val('H5 J J'), null);
  assert.equal(val('H5 H6'), null);
  assert.equal(val('H5 H6 P7'), null);
  assert.equal(val('P1 K1 J'), 33);
  assert.equal(R.makeMeld(cs('H1 H2 H3 H4 H5 H6 H7 H8 H9 H10 H11 H12 H13 H1')).cards.length, 14);
});

test('Anlegen und Joker tauschen', () => {
  const run = R.makeMeld(cs('H5 J H7'));
  assert.ok(R.addToMeld(run, c('H6')).joker);
  assert.ok(R.addToMeld(run, c('H8')));
  assert.ok(R.addToMeld(run, c('H4')));
  assert.equal(R.addToMeld(run, c('H9')), null);
  assert.equal(R.addToMeld(run, c('P8')), null);
  assert.equal(R.addToMeld(run, c('J')), null); // zu viele Joker
  assert.ok(R.addAll(run, cs('H9 H8')));
  const set = R.makeMeld(cs('H7 P7 J'));
  assert.ok(R.addToMeld(set, c('K7')).joker);
  assert.equal(R.addToMeld(set, c('H7')), null);
  assert.equal(R.addToMeld(R.makeMeld(cs('H12 H13 H1')), c('H2')), null);
});

test('beste Aufteilung und Auswahl zerlegen', () => {
  assert.equal(R.bestMelds(cs('H5 H6 H7 P7 K7 H7 C2')).rest.length, 1);
  assert.equal(R.splitSelection(cs('H5 H6 H7 P9 K9 J')).length, 2);
  assert.equal(R.splitSelection(cs('H5 H6 H7 P9 K9 C2')), null);
});

test('Zugregeln', () => {
  const g = R.newGame({ opponents: 1, minFirst: 30 }, rng(1));
  g.turn = 0;
  const p = g.players[0];
  p.hand = cs('H2 H3 H4 P10 K10 C10 C5');
  assert.equal(R.act(g, { t: 'discard', id: p.hand[0].id }).ok, false); // erst ziehen
  g.discard = [c('C9')];
  const top = R.act(g, { t: 'draw', from: 'discard' }).card;
  assert.equal(R.act(g, { t: 'discard', id: top.id }).ok, false);       // nicht gleich zurück
  const ids = p.hand.slice(0, 3).map(x => x.id);
  assert.equal(R.act(g, { t: 'meld', ids }).missing, 21);               // 9 von 30
  assert.equal(R.act(g, { t: 'discard', id: p.hand.find(x => x.r === 5).id }).ok, false);
  assert.equal(R.act(g, { t: 'add', ids: [p.hand.find(x => x.r === 5).id], meld: 0 }).ok, false);
  assert.equal(R.act(g, { t: 'meld', ids: p.hand.slice(0, 3).map(x => x.id) }).missing, 0);
  assert.ok(R.act(g, { t: 'discard', id: p.hand.find(x => x.r === 5).id }).ok);
  assert.equal(g.turn, 1);
});

test('Hand-Rommé zählt doppelt', () => {
  const g = R.newGame({ opponents: 1 }, rng(2));
  g.turn = 0; g.wasOpened = false; g.phase = 'play';
  g.players[0].hand = cs('P10 K10 C10 C5');
  g.players[1].hand = cs('J H1');
  R.act(g, { t: 'meld', ids: g.players[0].hand.slice(0, 3).map(x => x.id) });
  assert.ok(R.act(g, { t: 'discard', id: g.players[0].hand[0].id }).over);
  assert.deepEqual(g.result.points, [0, 62]);
});

function play(levels, seed, rules) {
  const r = rng(seed);
  const g = R.newGame({ opponents: levels.length - 1, rounds: 1, ...rules }, r);
  let steps = 0;
  while (g.phase !== 'over' && g.turnNo < 600) {
    const a = R.chooseAction(g, levels[g.turn], r);
    const res = R.act(g, { ...a, rng: r });
    assert.ok(res.ok, JSON.stringify(a) + ' ' + res.why);
    const all = [...g.stock, ...g.discard, ...g.melds.flatMap(m => m.cards), ...g.players.flatMap(p => p.hand)];
    assert.equal(all.length, 110);
    assert.equal(new Set(all.map(x => x.id)).size, 110);
    for (const m of g.melds) assert.ok(R.makeMeld([...m.cards]), 'ungültige Kombination auf dem Tisch');
    assert.ok(++steps < 10000);
  }
  return g;
}

test('Computer spielen vollständige Runden regelkonform', () => {
  const stat = {};
  for (const [name, lv] of Object.entries({
    'leicht-mittel': ['leicht', 'mittel'], 'mittel-schwer': ['mittel', 'schwer'], 'leicht-schwer': ['leicht', 'schwer'],
    vier: ['leicht', 'mittel', 'schwer', 'mittel'],
  })) {
    const w = lv.map(() => 0); let turns = 0, open = 0;
    const N = 200;
    for (let i = 0; i < N; i++) {
      const g = play(lv, i + 1, { minFirst: [0, 30, 40][i % 3], takeDiscard: i % 2 ? 'immer' : 'nachAuslegen' });
      turns += g.turnNo / lv.length;
      if (g.result && g.result.winner !== null) w[g.result.winner]++; else open++;
    }
    stat[name] = { siege: w.join('/'), offen: open, zuegeJeSpieler: +(turns / N).toFixed(1) };
  }
  console.table(stat);
  const [a, b] = stat['leicht-mittel'].siege.split('/').map(Number);
  assert.ok(b > a * 1.5, 'mittel muss klar stärker als leicht sein');
  const [d, e] = stat['leicht-schwer'].siege.split('/').map(Number);
  assert.ok(e > d * 1.5);
});

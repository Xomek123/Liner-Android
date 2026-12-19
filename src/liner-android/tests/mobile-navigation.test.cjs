const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');

const source = readFileSync(join(__dirname, '../app/src/main/assets/www/mobile.js'), 'utf8');
function section(start, end) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, `Mobile navigation section missing: ${start}`);
  return source.slice(from, to);
}

function fixture({ hash = '#/', idx = 0, fullscreen = false, lyrics = false, reduced = false, queue = false } = {}) {
  const actions = [];
  const timers = [];
  const attrs = new Set(lyrics ? ['data-liner-lyrics-on'] : []);
  const closeButton = { click: () => actions.push('player close') };
  const overlay = {
    hasAttribute: name => attrs.has(name),
    setAttribute: name => attrs.add(name),
    removeAttribute: name => attrs.delete(name),
    querySelector: selector => selector.includes('data-liner-fs-close') ? closeButton : null,
  };
  const window = {};
  runInNewContext([
    section('  var lyricsClosingTimers', '  function syncLyricsToggle'),
    section('  var lastBackAt', '  var navClickLock'),
  ].join('\n'), {
    window,
    document: { querySelector: selector => queue && selector === '[data-liner-queue-open="true"]' ? {} : null },
    location: { hash, replace: value => actions.push(value) },
    history: { state: { idx }, length: 2, back: () => actions.push('history back') },
    findFullscreen: () => fullscreen ? overlay : null,
    closeQueue: () => actions.push('queue close'),
    pressEscape: () => actions.push('escape'),
    reducedPlayerMotion: { matches: reduced },
    syncLyricsToggle() {},
    setTimeout: callback => timers.push(callback),
  });
  return { back: window.__linerBack, actions, attrs, timers };
}

test('Back leaves Home to Android but returns from an artist via app history', () => {
  assert.equal(fixture({ idx: 2 }).back(), false);
  const artist = fixture({ hash: '#/artist?id=sample', idx: 1 });
  assert.equal(artist.back(), true);
  assert.deepEqual(artist.actions, ['history back']);
});

test('Back on the Library tab or any of its pages goes straight to Home', () => {
  for (const hash of ['#/library', '#/library?tab=playlists', '#/library/cached', '#/library/playlist?id=likes']) {
    for (const idx of [0, 3]) {
      const library = fixture({ hash, idx });
      assert.equal(library.back(), true, hash);
      assert.deepEqual(library.actions, ['#/'], hash);
    }
  }
  const unrelated = fixture({ hash: '#/library-other', idx: 2 });
  assert.equal(unrelated.back(), true);
  assert.deepEqual(unrelated.actions, ['history back']);
});

test('an artist opened directly returns to Home without leaving the app', () => {
  const artist = fixture({ hash: '#/artist?id=sample', idx: 0 });
  assert.equal(artist.back(), true);
  assert.deepEqual(artist.actions, ['#/']);
});

test('Back invokes the hidden fullscreen close control and prioritizes the queue', () => {
  const player = fixture({ fullscreen: true });
  assert.equal(player.back(), true);
  assert.deepEqual(player.actions, ['player close']);
  const queue = fixture({ fullscreen: true, queue: true });
  assert.equal(queue.back(), true);
  assert.deepEqual(queue.actions, ['queue close']);
});

test('lyrics close with a short exit phase unless motion is reduced', () => {
  const player = fixture({ fullscreen: true, lyrics: true });
  assert.equal(player.back(), true);
  assert.deepEqual(player.actions, []);
  assert.deepEqual([...player.attrs], ['data-liner-lyrics-closing']);
  assert.equal(player.timers.length, 1);
  player.timers[0]();
  assert.equal(player.attrs.size, 0);
  const reduced = fixture({ fullscreen: true, lyrics: true, reduced: true });
  assert.equal(reduced.back(), true);
  assert.equal(reduced.attrs.size, 0);
  assert.equal(reduced.timers.length, 0);
});

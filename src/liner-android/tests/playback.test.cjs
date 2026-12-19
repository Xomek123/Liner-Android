const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');

const source = readFileSync(join(__dirname, '../app/src/main/assets/www/mobile.js'), 'utf8');
function section(start, end) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, `Playback section missing: ${start}`);
  return source.slice(from, to);
}

async function playerFixture(initial = {}) {
  const code = [
    section('  var userPaused = false;', '  function pressEscape()'),
    section('  function domCoverSrc()', '  // the desktop build opens the song\'s menu')
  ].join('\n');
  const reports = [];
  const calls = [];
  const listeners = new Map();
  let change;
  let state = {
    status: 'playing', currentTrack: { id: 'one', title: 'Same title', artists: 'Performer one', coverUrl: 'one.jpg' },
    positionMs: 59_100, durationMs: 60_000, ...initial
  };
  function setState(patch) {
    const previous = state;
    state = { ...state, ...patch };
    if (change) change(state, previous);
  }
  let position = 59.1;
  let writes = 0;
  const audio = {
    paused: false, ended: false, readyState: 4, duration: 60, seeking: false, isConnected: true,
    get currentTime() { return position; },
    set currentTime(value) { position = value; writes++; },
    play() { calls.push('audio.play'); this.paused = false; return Promise.resolve(); },
    pause() { calls.push('audio.pause'); this.paused = true; },
    addEventListener(type, callback) { listeners.set(type, callback); }
  };
  const controls = {
    pause() { calls.push('pause'); audio.paused = true; setState({ status: 'paused' }); },
    resume() { calls.push('resume'); audio.paused = false; setState({ status: 'playing' }); },
    playTrack() { calls.push('playTrack'); setState({ status: 'loading' }); },
    skipNext(automatic) { calls.push(automatic ? 'autoNext' : 'next'); },
    skipPrevious() { calls.push('previous'); },
    seek(target) { calls.push(['seek', target]); }
  };
  const session = { metadata: { title: 'Same title', artist: 'Stale performer', artwork: [{ src: 'stale.jpg' }] }, setActionHandler() {} };
  const context = {
    document: {
      addEventListener() {},
      getElementById: () => audio,
      querySelectorAll: () => []
    },
    navigator: { mediaSession: session },
    location: { hostname: '127.0.0.1' },
    performance: { timeOrigin: 50 },
    localStorage: { getItem: () => null },
    LinerAndroid: { media: value => reports.push(JSON.parse(value)) },
    fullscreenTrackTexts: () => ({ title: 'Same title', artist: 'Old fullscreen performer' }),
    miniTrackTexts: () => ({ title: 'Same title', artist: 'Old mini performer' }),
    findButton: () => null,
    simulateTap() {}, noteSkip() {},
    setTimeout() { throw new Error('Unexpected JavaScript playback retry timer'); }
  };
  context.window = context;
  runInNewContext(code, context);
  const snapshot = () => JSON.parse(context.__linerMediaSnapshot());
  context.__linerBindPlayer({ getState: () => state, subscribe: listener => { change = listener; } }, controls);
  snapshot(); // establish audio listeners
  await Promise.resolve();
  await Promise.resolve();
  return {
    audio, calls, controls, reports, setState, snapshot, writes: () => writes,
    emit: type => listeners.get(type)?.call(audio, { type }),
    action: context.__linerNativeMedia,
    trackAction: context.__linerNativeTrackAction,
    setLikes: (likes) => { context.__linerTrackLikes = likes; }
  };
}

test('an explicit app pause near the end blocks late recovery and automatic Next', async () => {
  const p = await playerFixture();
  p.emit('playing');
  p.controls.pause();
  assert.equal(p.snapshot().userPause, true);
  assert.equal(p.snapshot().playing, false);
  assert.ok(p.snapshot().pos > 59_000);
  const before = p.calls.length;
  p.action('play', 1, true);
  p.action('autoNext', 1, false);
  await p.controls.skipNext(true); // A native audio ended event during the fade.
  await p.controls.skipNext(false); // A delayed continuation of an earlier Next.
  assert.equal(p.calls.length, before);
  p.action('play', 1, false);
  assert.equal(p.calls.at(-1), 'resume');
  assert.equal(p.snapshot().userPause, false);
});

test('a natural end still advances once; a pending new stream does not advance again', async () => {
  const p = await playerFixture();
  p.audio.ended = true;
  p.audio.paused = true;
  p.action('autoNext', 1, false);
  assert.deepEqual(p.calls, ['autoNext']);
  p.setState({ status: 'loading' });
  p.action('autoNext', 1, false);
  assert.deepEqual(p.calls, ['autoNext']);
});

test('Previous is dispatched once and never seeks the audio to the end', async () => {
  const p = await playerFixture();
  p.action('previous', 1);
  p.action('previous', 2);
  p.action('previous', 5);
  assert.deepEqual(p.calls, ['previous']);
  assert.equal(p.writes(), 0);
});

test('loading and buffering are not reported as playing', async () => {
  const p = await playerFixture({ status: 'loading' });
  assert.equal(p.snapshot().loading, true);
  assert.equal(p.snapshot().playing, false);
  p.setState({ status: 'playing' });
  p.emit('waiting');
  assert.equal(p.snapshot().loading, true);
  assert.equal(p.snapshot().playing, false);
  p.emit('playing');
  assert.equal(p.snapshot().playing, true);
  assert.equal(p.snapshot().loading, false);
});

test('metadata follows track ID even for consecutive tracks with the same title', async () => {
  const p = await playerFixture();
  assert.equal(p.snapshot().id, 'one');
  p.setState({ currentTrack: { id: 'two', title: 'Same title' }, status: 'loading', positionMs: 0, durationMs: 0 });
  const snapshot = p.snapshot();
  assert.equal(snapshot.id, 'two');
  assert.equal(snapshot.title, 'Same title');
  assert.equal(snapshot.artist, '');
  assert.equal(snapshot.cover, '');
  assert.equal(snapshot.pos, 0);
  assert.equal(snapshot.dur, 0);
});

test('media reports coalesce while direct snapshots remain available and ordered', async () => {
  const p = await playerFixture();
  await Promise.resolve();
  const count = p.reports.length;
  const a = p.snapshot();
  p.emit('waiting');
  p.emit('playing');
  p.emit('seeked');
  assert.equal(p.reports.length, count);
  await Promise.resolve();
  assert.equal(p.reports.length, count + 1);
  assert.ok(p.snapshot().sequence > a.sequence);
});

test('native seek validates the track and clamps the position without resuming', async () => {
  const p = await playerFixture();
  p.controls.pause();
  assert.equal(p.trackAction('seek', 'old', 12000), false);
  assert.equal(p.trackAction('seek', 'one', Infinity), false);
  assert.equal(p.trackAction('seek', 'one', 60001), true);
  assert.equal(p.trackAction('seek', 'one', -5), true);
  assert.deepEqual(p.calls, ['pause', ['seek', 60000], ['seek', 0]]);
  assert.equal(p.snapshot().userPause, true);
});

test('native heart updates the current eligible track and never a stale or local track', async () => {
  const p = await playerFixture();
  const toggled = [];
  p.setLikes({ read: id => id === 'one' ? toggled.length > 0 : null, toggle: id => toggled.push(id) });
  assert.equal(p.snapshot().canLike, true);
  assert.equal(p.snapshot().liked, false);
  assert.equal(p.trackAction('like', 'different'), false);
  assert.equal(p.trackAction('like', 'one'), true);
  assert.equal(p.snapshot().liked, true);
  p.setState({ currentTrack: { id: 'local:track', title: 'Local' } });
  assert.equal(p.trackAction('like', 'local:track'), false);
  assert.equal(p.snapshot().canLike, false);
  assert.deepEqual(toggled, ['one']);
});

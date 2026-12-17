// SPDX-License-Identifier: GPL-3.0-or-later
/*
 * Browser tests: open tests/index.html (nothing to install).
 * The page title ends in PASS or FAIL so a script can read the result.
 */
(function () {
  'use strict';

  const tests = [];
  const test = (name, fn) => tests.push({ name, fn });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  function assert(cond, msg) { if (!cond) throw new Error(msg || 'assertion failed'); }
  function throws(fn, re) {
    try { fn(); } catch (e) { assert(!re || re.test(e.message), `wrong error: ${e.message}`); return; }
    throw new Error('expected an error');
  }
  const sandbox = document.getElementById('sandbox');

  /* ---------- registry ---------- */

  test('every configured module is registered', () => {
    for (const id of window.SAVER_CONFIG.modules) assert(Saver.get(id), `missing ${id}`);
  });

  test('modules have a name and blurb', () => {
    for (const m of Saver.list()) {
      assert(typeof m.name === 'string' && m.name, `${m.id} has no name`);
      assert(typeof m.blurb === 'string' && m.blurb, `${m.id} has no blurb`);
    }
  });

  test('register rejects bad definitions', () => {
    throws(() => Saver.register(null), /expected an object/);
    throws(() => Saver.register({ id: 'x', name: 'X' }), /missing "start"/);
    throws(() => Saver.register({ id: 'Bad Id', name: 'X', start() {} }), /bad id/);
    throws(() => Saver.register({ id: 'aurora', name: 'Dup', start() {} }), /duplicate/);
    throws(() => Saver.register({ id: 'y', name: 'Y', start: 1 }), /not a function/);
  });

  test('step wraps both ways', () => {
    assert(Saver.step(2, 3, 1) === 0);
    assert(Saver.step(0, 3, -1) === 2);
    assert(Saver.step(1, 3, 0) === 1);
    assert(Saver.step(0, 0, 1) === -1);
  });

  /* ---------- context cleanup ---------- */

  test('context clears timers, frames and listeners on dispose', async () => {
    const el = document.createElement('div');
    const { ctx, dispose, live } = Saver.createContext(el);
    let ticks = 0;
    let frames = 0;
    let events = 0;
    ctx.every(10, () => ticks++);
    ctx.after(10000, () => ticks++);
    ctx.frame(() => frames++);
    ctx.on(window, 'saver-test', () => events++);
    await wait(60);
    assert(ticks > 0 && frames > 0, 'callbacks should have run');
    dispose();
    assert(live() === 0, `live handles after dispose: ${live()}`);
    const t = ticks; const f = frames;
    window.dispatchEvent(new Event('saver-test'));
    await wait(60);
    assert(ticks === t && frames === f && events === 0, 'callbacks ran after dispose');
  });

  /* ---------- each module ---------- */

  for (const id of window.SAVER_CONFIG.modules) {
    test(`${id}: starts, draws, and stops cleanly`, async () => {
      const el = document.createElement('div');
      el.style.cssText = 'position:absolute;inset:0';
      sandbox.appendChild(el);
      const { ctx, dispose, live } = Saver.createContext(el);
      Saver.get(id).start(el, ctx);
      assert(el.children.length > 0, 'nothing drawn');
      await wait(300);
      const animated = el.getAnimations ? el.getAnimations({ subtree: true }).length : 1;
      assert(animated > 0, 'no running animations');
      dispose();
      assert(live() === 0, `live handles after dispose: ${live()}`);
      const html = el.innerHTML;
      await wait(1200);
      assert(el.innerHTML === html, 'DOM changed after stop');
      el.remove();
    });
  }

  /* ---------- player ---------- */

  test('player cross-fades and leaves one module behind', async () => {
    const stage = document.createElement('div');
    stage.style.cssText = 'position:absolute;inset:0';
    sandbox.appendChild(stage);
    const changes = [];
    const p = Saver.createPlayer(stage, { fadeMs: 50, onChange: (id) => changes.push(id) });
    p.show('aurora');
    p.next();
    assert(p.current === 'orbits', `current is ${p.current}`);
    assert(stage.children.length === 2, 'outgoing module should still be fading');
    await wait(120);
    assert(stage.children.length === 1, `children after fade: ${stage.children.length}`);
    p.prev(); p.prev();
    assert(p.current === Saver.list()[Saver.list().length - 1].id, 'prev should wrap');
    assert(changes.length === 4, `onChange calls: ${changes.length}`);
    p.destroy();
    assert(stage.children.length === 0, 'destroy should clear the stage');
    stage.remove();
  });

  test('player cycles on a timer and pauses', async () => {
    const stage = document.createElement('div');
    sandbox.appendChild(stage);
    const p = Saver.createPlayer(stage, { fadeMs: 10 });
    p.setCycle(0.1);
    p.show('aurora');
    await wait(160);
    assert(p.current === 'orbits', `should have advanced, is ${p.current}`);
    p.pause();
    const held = p.current;
    await wait(200);
    assert(p.current === held, 'should not advance while paused');
    p.resume();
    await wait(160);
    assert(p.current !== held, 'should advance after resume');
    p.setCycle(0);
    const fixed = p.current;
    await wait(200);
    assert(p.current === fixed, 'cycle 0 should stay put');
    p.destroy();
    stage.remove();
  });

  test('a module that throws on start is skipped, not shown', () => {
    Saver.register({ id: 'broken-test', name: 'Broken', start() { throw new Error('boom'); } });
    const stage = document.createElement('div');
    sandbox.appendChild(stage);
    let failed = null;
    const p = Saver.createPlayer(stage, { ids: ['aurora', 'broken-test'], fadeMs: 10, onError: (id) => { failed = id; } });
    p.show('aurora');
    const ok = p.show('broken-test');
    assert(!ok && failed === 'broken-test', 'error not reported');
    assert(p.current === 'aurora', 'previous module should stay');
    p.destroy();
    stage.remove();
    Saver.unregister('broken-test');
  });

  /* ---------- run ---------- */

  (async function run() {
    const list = document.getElementById('results');
    let failed = 0;
    for (const t of tests) {
      const li = document.createElement('li');
      try {
        await t.fn();
        li.className = 'pass';
        li.textContent = t.name;
      } catch (e) {
        failed++;
        li.className = 'fail';
        li.textContent = `${t.name}: ${e.message}`;
        console.error(t.name, e);
      }
      list.appendChild(li);
    }
    const summary = `${tests.length - failed} of ${tests.length} passed`;
    document.getElementById('summary').textContent = summary;
    document.title = `Screensaver tests: ${failed ? 'FAIL' : 'PASS'}`;
    window.SAVER_TEST_RESULT = { total: tests.length, failed };
  })();
})();

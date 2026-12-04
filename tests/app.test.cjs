const { test } = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM, VirtualConsole } = require('jsdom');
const fs = require('node:fs');
const html = fs.readFileSync('index.html', 'utf8');
function app(storage) {
  const errors = [];
  const console = new VirtualConsole();
  console.on('jsdomError', error => errors.push(error));
  const dom = new JSDOM(html, { url: 'https://example.org/', runScripts: 'dangerously', virtualConsole: console,
    beforeParse(w) { w.HTMLElement.prototype.scrollIntoView = () => {}; if (storage) w.localStorage.setItem('vowelProgress', storage); } });
  return { w: dom.window, d: dom.window.document, errors };
}
function click(d, selector) { const el = d.querySelector(selector); assert.ok(el, selector); el.click(); }
function answerCase(w, d) {
  const task = w.eval('caseItems[caseIndex]');
  click(d, `#caseOptions button[data-value="${task.check}"]`);
  const i = w.eval("Array.from(caseItems[caseIndex].check.normalize('NFD')).filter(ch=>/[аеёиоуыэюя]/i.test(ch)).indexOf(stressedVowel(caseItems[caseIndex].check))");
  click(d, `#caseOptions button[data-value="${i}"]`);
  click(d, `#caseOptions button[data-value="${task.letter}"]`);
  assert.equal(d.querySelector('#caseNext').hidden, false);
  click(d, '#caseNext');
}
test('case tracks mistakes and hints, persists and clears review after independent success', () => {
  const { w, d, errors } = app();
  click(d, '#caseStart');
  click(d, '#caseOptions button:not([data-value="во́ды"])');
  answerCase(w, d);
  click(d, '#caseHint');
  answerCase(w, d);
  for (let i = 0; i < 3; i++) answerCase(w, d);
  assert.match(d.querySelector('#reviewCount').textContent, /3 из 5/);
  assert.deepEqual(JSON.parse(w.localStorage.getItem('vowelProgress')).review, ['voda','les']);
  const reload = app(w.localStorage.getItem('vowelProgress'));
  assert.equal(reload.d.querySelector('#reviewStart').hidden, false);
  click(reload.d, '#reviewStart');
  answerCase(reload.w, reload.d); answerCase(reload.w, reload.d);
  assert.deepEqual(JSON.parse(reload.w.localStorage.getItem('vowelProgress')).review, []);
  assert.equal(reload.d.querySelector('#reviewStart').hidden, true);
  assert.equal(errors.length, 0); assert.equal(reload.errors.length, 0);
});
test('third island accepts method answers and scores only first attempts', () => {
  const { w, d, errors } = app();
  w.startGame(3);
  const answer = w.eval('game.tasks[game.index].answer');
  click(d, `#gameBody button[data-value="${answer === 'form' ? 'root' : 'form'}"]`);
  click(d, `#gameBody button[data-value="${answer}"]`);
  assert.equal(w.eval('game.correct'), 0);
  assert.ok(d.querySelector('#nextTask').classList.contains('show'));
  for (let i=1;i<8;i++) { click(d, '#nextTask'); const a = w.eval('game.tasks[game.index].answer'); click(d, `#gameBody button[data-value="${a}"]`); }
  click(d, '#nextTask');
  assert.match(d.querySelector('#gameBody').textContent, /С первой попытки: 7 из 8/);
  assert.equal(errors.length, 0);
});
test('laboratory final does not count corrected errors as independent', () => {
  const { w, d, errors } = app();
  const task = w.eval('fin[fi]');
  const wrong = [...d.querySelectorAll('#finalOpts button')].find(b => b.dataset.v !== task.check);
  wrong.click(); click(d, `#finalOpts button[data-v="${task.check}"]`);
  click(d, `#finalOpts button[data-l="${task.letter}"]`);
  assert.equal(w.eval('fCorrect'), 0);
  assert.equal(errors.length, 0);
});
test('release check distinguishes current, newer and unavailable versions', async () => {
  const { w, d } = app();
  assert.equal(d.querySelector('#releaseVersion').textContent, '1.1.0');
  let url;
  w.fetch = async (input, options) => {
    url = input;
    assert.equal(options.cache, 'no-store');
    return { ok: true, json: async () => ({ version: '1.1.0' }) };
  };
  await w.checkRelease();
  assert.match(d.querySelector('#releaseStatus').textContent, /актуальная/);
  assert.equal(url.pathname, '/version.json');
  assert.ok(url.searchParams.has('check'));
  w.fetch = async () => ({ ok: true, json: async () => ({ version: '1.1.1' }) });
  await w.checkRelease();
  assert.match(d.querySelector('#releaseStatus').textContent, /Доступен релиз 1\.1\.1/);
  w.fetch = async () => { throw Error('offline'); };
  await w.checkRelease();
  assert.match(d.querySelector('#releaseStatus').textContent, /Не удалось проверить/);
});
test('new practice words have consistent answers in each activity', () => {
  const { w, errors } = app();
  const extra = w.eval('EXTRA_PRACTICE');
  assert.equal(extra.length, 12);
  assert.equal(new Set(extra.map(t => t.word)).size, extra.length);
  for (const t of extra) {
    assert.equal(t.word.split('_').length, 2);
    assert.equal(t.word.replace('_', t.letter), t.full);
    assert.equal(w.stressedVowel(t.check), t.letter);
    assert.equal(new Set([t.check,t.other,t.distractor]).size, 3);
    for (const name of ['clueTasks', 'letterTasks']) {
      assert.equal(w.eval(`${name}.filter(t=>t.word===${JSON.stringify(t.word)}).length`), 1);
    }
    assert.equal(w.eval(`CHAIN.filter(t=>t.w===${JSON.stringify(t.word)}).length`), 1);
    assert.equal(w.eval(`methodTasks.filter(t=>t.pair===${JSON.stringify(t.full+' → '+t.check)}).length`), 1);
  }
  assert.equal(errors.length, 0);
});
test('one new word can be solved in the laboratory chain', () => {
  const { w, d, errors } = app();
  w.eval('ci=chain.findIndex(t=>t.w==="тр_ва́"); chainRender()');
  click(d, '#chainOpts button[data-v="тра́вы"]');
  click(d, '#chainOpts button[data-l="а"]');
  assert.match(d.querySelector('#chainFb').textContent, /Доказательство собрано/);
  assert.ok(d.querySelector('#chainNext').classList.contains('show'));
  assert.equal(errors.length, 0);
});

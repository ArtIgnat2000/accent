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
test('step 3 accepts method answers and scores only first attempts', () => {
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
test('final does not count corrected errors as independent', () => {
  const { w, d, errors } = app();
  w.startFinal();
  const task = w.eval('fin[fi]');
  const wrong = [...d.querySelectorAll('#finalOpts button')].find(b => b.dataset.v !== task.check);
  wrong.click(); click(d, `#finalOpts button[data-v="${task.check}"]`);
  click(d, `#finalOpts button[data-l="${task.letter}"]`);
  assert.equal(w.eval('fCorrect'), 0);
  assert.equal(errors.length, 0);
});
test('release check distinguishes current, newer and unavailable versions', async () => {
  const { w, d } = app();
  assert.equal(d.querySelector('#releaseVersion').textContent, '1.14.0');
  let url;
  w.fetch = async (input, options) => {
    url = input;
    assert.equal(options.cache, 'no-store');
    return { ok: true, json: async () => ({ version: '1.14.0' }) };
  };
  await w.checkRelease();
  assert.match(d.querySelector('#releaseStatus').textContent, /актуальная/);
  assert.match(d.querySelector('#releaseStatusMini').textContent, /Актуально/);
  assert.ok(d.querySelector('#releaseStatusMini').className.includes('ok'));
  assert.equal(url.pathname, '/version.json');
  assert.ok(url.searchParams.has('check'));
  w.fetch = async () => ({ ok: true, json: async () => ({ version: '1.14.1' }) });
  await w.checkRelease();
  assert.match(d.querySelector('#releaseStatus').textContent, /Доступен релиз 1\.14\.1/);
  assert.match(d.querySelector('#releaseStatusMini').textContent, /1\.14\.1/);
  assert.ok(d.querySelector('#releaseStatusMini').className.includes('stale'));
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
test('one new word can be solved as a final chain', () => {
  const { w, d, errors } = app();
  w.startFinal();
  w.eval('fi=fin.findIndex(t=>t.w==="с_ды́"); finRender()');
  click(d, '#finalOpts button[data-v="са́д"]');
  click(d, '#finalOpts button[data-l="а"]');
  assert.match(d.querySelector('#finalFb').textContent, /форма|слышим/);
  assert.ok(d.querySelector('#finalNext').classList.contains('show'));
  assert.equal(errors.length, 0);
});
test('illustrated step shows eight local images and advances the path', () => {
  const { w, d, errors } = app();
  w.startGame(5);
  const words = [];
  for (let i = 0; i < 8; i++) {
    const task = w.eval('game.tasks[game.index]');
    words.push(task.word);
    const img = d.querySelector('#gameBody img.word-picture');
    assert.ok(img && img.getAttribute('alt'));
    assert.ok(fs.existsSync(img.getAttribute('src')));
    click(d, `#gameBody button[data-value="${task.answer}"]`);
    click(d, '#nextTask');
  }
  assert.equal(new Set(words).size, 8);
  assert.match(d.querySelector('#gameBody').textContent, /С первой попытки: 8 из 8/);
  assert.equal(w.eval('progress.completed.join()'), '5');
  click(d, '#replayGame');
  assert.equal(d.querySelector('#gameCount').textContent, '1 / 8');
  assert.equal(errors.length, 0);
});
test('pictures are shown in regular and laboratory tasks only when relevant', () => {
  const { w, d, errors } = app();
  w.eval('startGame(1); game.tasks[0]=clueTasks.find(t=>t.word==="г_ра́"); renderTask()');
  assert.match(d.querySelector('#gameBody img').getAttribute('src'), /gora\.png$/);
  w.eval('delete WORD_PICTURES["б_ка́"]; game.tasks[0]=clueTasks.find(t=>t.word==="б_ка́"); renderTask()');
  // options may still carry check-word pictures; the main word slot itself has no source
  assert.equal(d.querySelector('#gameBody .word-picture'), null);
  w.eval('fi=fin.findIndex(t=>t.w==="с_ды́"); finRender()');
  assert.match(d.querySelector('#finalPicture img').getAttribute('src'), /garden\.png$/);
  w.eval('fi=fin.findIndex(t=>t.w==="м_сты́"); delete WORD_PICTURES["м_сты́"]; finRender()');
  assert.equal(d.querySelector('#finalPicture img'), null);
  assert.equal(errors.length, 0);
});
test('all five detective case words display the right picture and no answer text', () => {
  const { w, d, errors } = app();
  click(d, '#caseStart');
  for (let i = 0; i < 5; i++) {
    const task = w.eval('caseItems[caseIndex]');
    const img = d.querySelector('#casePicture img');
    assert.ok(img && fs.existsSync(img.getAttribute('src')));
    assert.notEqual(img.alt.toLowerCase(), task.word.replace('_',task.letter).replaceAll('́',''));
    answerCase(w, d);
  }
  assert.equal(errors.length, 0);
});
test('method and final tasks show matching images, with no stale image', () => {
  const { w, d, errors } = app();
  w.eval('startGame(3); game.tasks[0]=methodTasks.find(t=>t.pair.startsWith("зима́")); renderTask()');
  assert.match(d.querySelector('#gameBody img').getAttribute('src'), /winter\.png$/);
  w.eval('startGame(3); game.tasks[0]=methodTasks.find(t=>t.pair.startsWith("столы́")); renderTask()');
  assert.match(d.querySelector('#gameBody img').getAttribute('src'), /table\.png$/);
  w.eval('delete WORD_PICTURES["ст_лы́"]; game.tasks[0]=methodTasks.find(t=>t.pair.startsWith("столы́")); renderTask()');
  // both sides of the pair still resolve via CHECK_SOURCES
  assert.ok(d.querySelectorAll('.pair-show img').length >= 1);
  w.eval('fi=fin.findIndex(t=>t.w==="гр_бы́"); finRender()');
  assert.match(d.querySelector('#finalPicture img').getAttribute('src'), /mushroom\.png$/);
  w.eval('delete WORD_PICTURES["р_ды́"]; fi=fin.findIndex(t=>t.w==="р_ды́"); finRender()');
  assert.equal(d.querySelector('#finalPicture img'), null);
  assert.equal(errors.length, 0);
});
test('new illustrations are connected to each relevant task and existing files', () => {
  const { w, d, errors } = app();
  const words = ['_кно́','д_ждли́вый','с_до́вник','с_ды́','м_сты́','сл_ды́','з_нты́','сл_ны́','кр_ты́','х_лми́стый','ст_на́','р_са́','тр_па́','н_га́','р_га́','цв_тно́й','р_ды́','з_мляно́й','ст_лы́','н_чно́й','б_ка́','ст_ло́вая'];
  for (const word of words) {
    const picture = w.eval(`WORD_PICTURES[${JSON.stringify(word)}]`);
    assert.ok(picture && picture.alt && fs.existsSync(picture.src), word);
  }
  w.eval('startGame(1); game.tasks[0]=clueTasks.find(t=>t.word==="_кно́"); renderTask()');
  assert.match(d.querySelector('#gameBody img').getAttribute('src'), /window\.png$/);
  w.eval('startGame(3); game.tasks[0]=methodTasks.find(t=>t.pair.startsWith("садо́вник")); renderTask()');
  assert.match(d.querySelector('#gameBody img').getAttribute('src'), /gardener\.png$/);
  w.eval('fi=fin.findIndex(t=>t.w==="с_ды́"); finRender()');
  assert.match(d.querySelector('#finalPicture img').getAttribute('src'), /garden\.png$/);
  assert.ok(d.querySelector('#exampleGrid img[src="assets/footprints.png"]'));
  assert.equal(errors.length, 0);
});
test('check words and options show matching pictures everywhere possible', () => {
  const { w, d, errors } = app();
  // clue options carry pictures when a source exists
  w.eval('startGame(1); game.tasks[0]=clueTasks.find(t=>t.word==="в_да́"); game.tasks[0].options=shuffle([...game.tasks[0].options]); renderTask()');
  const optImgs = [...d.querySelectorAll('#gameBody .game-option img')];
  assert.ok(optImgs.length >= 1, 'clue options should include pictures');
  assert.ok(optImgs.every(img => fs.existsSync(img.getAttribute('src'))));
  // letter prompt shows the checking word picture
  w.eval('startGame(2); game.tasks[0]=letterTasks.find(t=>t.check==="во́ды"); renderTask()');
  assert.match(d.querySelector('.check-pic').getAttribute('src'), /water\.png$/);
  // method pair shows both sides
  w.eval('startGame(3); game.tasks[0]=methodTasks.find(t=>t.pair==="вода́ → во́ды"); renderTask()');
  const pairImgs = [...d.querySelectorAll('.pair-show img')];
  assert.equal(pairImgs.length, 2);
  assert.match(pairImgs[0].getAttribute('src'), /water\.png$/);
  assert.match(pairImgs[1].getAttribute('src'), /water\.png$/);
  // final option buttons include pictures
  w.eval('fi=0; finRender()');
  assert.ok(d.querySelectorAll('#finalOpts .game-option img').length >= 1);
  // case stage 0 options include pictures
  click(d, '#caseStart');
  assert.ok(d.querySelectorAll('#caseOptions .game-option img').length >= 1);
  // example answer reveals check word picture on flip
  w.eval("renderExamples()");
  const card = d.querySelector('.example-card');
  card.querySelector('.flip-btn').click();
  assert.ok(card.querySelector('.example-answer img'));
  // collection card includes picture after collecting
  w.eval('collectWord("вода́","во́ды","тест"); renderCollection()');
  const coll = d.querySelector('.coll-card');
  assert.ok(coll && coll.querySelector('img'));
  assert.equal(coll.querySelectorAll('img').length, 1);
  assert.equal(errors.length, 0);
});
test('header names the project, hero shows pictures, tasks explain form vs root', () => {
  const { w, d, errors } = app();
  // topbar is the project credit, not the routes blurb
  assert.match(d.querySelector('.topbar').textContent, /Проект Виктора и Николая Игнатьевых/);
  assert.ok(!d.querySelector('.topbar').textContent.includes('Два маршрута'));
  // hero detective card has both pictures
  const heroImgs = [...d.querySelectorAll('.hero-pics img')];
  assert.equal(heroImgs.length, 2);
  assert.ok(heroImgs.every(img => fs.existsSync(img.getAttribute('src'))));
  // case intro explains form vs root before start
  assert.match(d.querySelector('#caseIntro').textContent, /форм/i);
  assert.match(d.querySelector('#caseIntro').textContent, /однокорен/i);
  // case play shows method tip for the current word
  click(d, '#caseStart');
  const tip = d.querySelector('#caseMethod');
  assert.ok(tip && tip.innerHTML.includes('форм'));
  // clue task shows method tip too
  w.eval('startGame(1); game.tasks[0]=clueTasks.find(t=>t.how==="form"); renderTask()');
  assert.ok(d.querySelector('#gameBody .method-tip').innerHTML.includes('форм'));
  w.eval('game.tasks[0]=clueTasks.find(t=>t.how==="root"); renderTask()');
  assert.ok(d.querySelector('#gameBody .method-tip').innerHTML.includes('однокорен'));
  // final shows method tips
  w.eval('fi=fin.findIndex(t=>t.how==="form"); finRender()');
  assert.ok(d.querySelector('#finalMethod').innerHTML.includes('форм'));
  assert.equal(errors.length, 0);
});
test('warmup has pictures and explains the verification method', () => {
  const { w, d, errors } = app();
  // warmup: clear task, chain, pictures, per-option explanations
  const warm = d.querySelector('#warmup .quiz-card');
  assert.ok(warm.querySelector('img.warmup-pic'));
  assert.equal(d.querySelectorAll('#warmOptions .option img').length, 3);
  assert.match(d.querySelector('#warmup h2').textContent, /проверит букву/);
  assert.ok(d.querySelector('.warm-chain'));
  assert.equal(d.querySelectorAll('.warm-step').length, 3);
  // wrong option teaches why, then correct closes the chain
  const fox = [...d.querySelectorAll('#warmOptions .option')].find(b => b.textContent.includes('лиса'));
  fox.click();
  assert.match(d.querySelector('#warmFeedback').textContent, /родственник|корень/);
  const les = d.querySelector('#warmOptions .option[data-correct]');
  les.click();
  assert.match(d.querySelector('#warmFeedback').textContent, /л_сно́й → ле́с → Е/);
  assert.ok(d.querySelector('#warmFeedback').className.includes('good'));
  // no leftover "рычаг" copy in live UI strings
  assert.equal(d.body.innerHTML.includes('рычаг'), false);
  // robot station shows a picture
  assert.ok(d.querySelector('#robotSay img'));
  assert.equal(errors.length, 0);
});

test('single linear path unlocks next step only after finishing previous', () => {
  const { w, d, errors } = app();
  const cards = () => [...d.querySelectorAll('.route-card')];
  const unlocked = () => cards().map(c => !c.classList.contains('locked'));
  // only the first step is open; no competing route choice exists
  assert.deepEqual(unlocked(), [true,false,false,false,false,false]);
  assert.equal(d.querySelectorAll('#routes, .routes-sec, .route-choice').length, 0);
  assert.equal(d.body.textContent.includes('Выбери, как учиться'), false);
  // finishing step 1 opens step 2 and moves the progress counter
  w.startGame(1);
  for (let i = 0; i < 8; i++) {
    const task = w.eval('game.tasks[game.index]');
    click(d, `#gameBody button[data-value="${task.answer}"]`);
    click(d, '#nextTask');
  }
  assert.equal(w.eval('progress.completed.join()'), '1');
  assert.match(d.querySelector('#miniProgressText').textContent, /1 из 6/);
  assert.deepEqual(unlocked(), [true,true,false,false,false,false]);
  assert.ok(cards()[1].classList.contains('next'));
  // the victory screen offers the next step directly
  click(d, '#continueGame');
  assert.equal(w.eval('game.level'), 2);
  // the locked step cannot be started by clicking its button
  const lockedBtn = d.querySelector('.route-start[data-start="4"]');
  lockedBtn.click();
  assert.equal(w.eval('game.level'), 2);
  assert.equal(errors.length, 0);
});
test('robot, pictures and final steps close the path', () => {
  const { w, d, errors } = app();
  w.eval("progress.completed=[1,2,3]; updateProgress()");
  // robot step: answer all three cases and continue to pictures
  w.eval('startRobot()');
  for (let i = 0; i < 3; i++) {
    click(d, `#errOpts button[data-i="0"]`);
    click(d, '#errNext');
  }
  assert.equal(w.eval('progress.completed.join()'), '1,2,3,4');
  click(d, '#errContinue');
  assert.equal(w.eval('game.level'), 5);
  // pictures step completes and opens the final
  for (let i = 0; i < 8; i++) {
    const task = w.eval('game.tasks[game.index]');
    click(d, `#gameBody button[data-value="${task.answer}"]`);
    click(d, '#nextTask');
  }
  assert.equal(w.eval('progress.completed.join()'), '1,2,3,4,5');
  click(d, '#continueGame');
  assert.equal(d.querySelector('#finalCard').hidden, false);
  // final run ends with a diploma and the whole-path achievement
  for (let i = 0; i < 8; i++) {
    const task = w.eval('fin[fi]');
    click(d, `#finalOpts button[data-v="${task.check}"]`);
    click(d, `#finalOpts button[data-l="${task.letter}"]`);
    click(d, '#finalNext');
  }
  assert.equal(w.eval('progress.completed.join()'), '1,2,3,4,5,6');
  assert.ok(w.eval('progress.ach').includes('route'));
  assert.equal(d.querySelector('#certCard').hidden, false);
  assert.equal(errors.length, 0);
});
test('old route progress is migrated to the single path', () => {
  const { w, d } = app(JSON.stringify({ completed: [1,2,3,4], stars: 9, collected: {}, ach: [], review: [] }));
  assert.equal(w.eval('progress.completed.join()'), '1,2,3,6');
  assert.equal(d.querySelectorAll('.progress-dots i').length, 6);
  assert.match(d.querySelector('#miniProgressText').textContent, /4 из 6/);
  const reload = app(JSON.stringify({ completed: [5], stars: 2 }));
  assert.equal(reload.w.eval('progress.completed.join()'), '5');
  assert.equal(reload.d.querySelector('.route-card[data-level="5"]').classList.contains('locked'), true);
});

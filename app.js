const $ = (id) => document.getElementById(id), L = Lotto;
let all = [], base = []; // base: 페이지에 실린 회차, all: 여기에 새로 받은 회차까지 더한 것

// 데이터 파일(data.json)은 AES-256-GCM 암호문이다.
const DATA_KEY = '559d741eda4f0afb75a8abfd5d36341317c58978af0e2b09f50e8358355f0059';
const sealKey = async () => crypto.subtle.importKey('raw', Uint8Array.from(DATA_KEY.match(/../g), (h) => parseInt(h, 16)), 'AES-GCM', false, ['decrypt']);
const dateOf = (no) => new Date(Date.UTC(2002, 11, 7) + (no - 1) * 7 * 864e5).toISOString().slice(0, 10);
async function unseal(text, first) { // 회차당 7바이트: 번호 6개 + 보너스
  const raw = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  const bytes = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, await sealKey(), raw.slice(12)));
  return Array.from({ length: bytes.length / 7 }, (_, i) => {
    const d = [...bytes.slice(i * 7, i * 7 + 7)];
    return [first + i, dateOf(first + i), d.slice(0, 6), d[6]];
  });
}
async function loadData() {
  const r = await fetch('data.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error(r.status);
  base = await unseal((await r.json()).sealed, 1);
  if (base.length < 100 || !base.every(valid)) throw new Error('데이터 오류');
  all = base;
}
const VISIT = crypto.getRandomValues(new Uint32Array(1))[0]; // 방문마다 다른 번호
const S = { win: 50, strategy: 'mix', shape: 'auto', due: true, minlen: 3, roll: 0, tab: 'runs', num: 0 };
const KEEP = ['win', 'strategy', 'shape', 'due', 'minlen'];
const OPTIONS = {
  win: [[50, '최근 50회'], [100, '최근 100회']],
  strategy: [['hot', '많이 나온'], ['cold', '덜 나온'], ['mix', '반반 섞기']],
  shape: [['auto', '자동'], ['none', '없음'], ['two', '2연번'], ['three', '3연번']],
  due: [[true, '1개 넣기'], [false, '상관없이']],
  minlen: [[2, '2회 이상'], [3, '3회 이상'], [4, '4회 이상']],
};
try { // 지난번 선택을 기억한다. 목록에 있는 값만 받는다.
  const old = JSON.parse(localStorage.getItem('lotto645-options') || '{}');
  for (const k of KEEP) if (OPTIONS[k].some(([v]) => v === old[k])) S[k] = old[k];
} catch { /* 기본값 사용 */ }
const remember = () => { try { localStorage.setItem('lotto645-options', JSON.stringify(Object.fromEntries(KEEP.map((k) => [k, S[k]])))); } catch { /* 저장 안 함 */ } };

const valid = (d) => Array.isArray(d) && Number.isInteger(d[0]) && /^\d{4}-\d\d-\d\d$/.test(d[1]) && d[2].length === 6 &&
  new Set([...d[2], d[3]]).size === 7 && [...d[2], d[3]].every((n) => Number.isInteger(n) && n >= 1 && n <= 45);
const tone = (n) => `b${Math.min(5, Math.ceil(n / 10))}`;
const ball = (n) => `<span class="ball ${tone(n)}">${n}</span>`;
const pct = (x) => (x * 100).toFixed(1) + '%';
const table = (heads, rows, empty) => rows.length
  ? `<table><thead><tr>${heads.map((h) => `<th class="${h[1] || ''}">${h[0]}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td class="${heads[i][1] || ''}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`
  : `<p class="sub">${empty}</p>`;

function seg(id, onChange) {
  const options = OPTIONS[id];
  $(id).innerHTML = options.map(([v, t]) => `<button data-v="${v}">${t}</button>`).join('');
  const mark = () => { for (const b of $(id).children) b.setAttribute('aria-pressed', b.dataset.v === String(S[id])); };
  $(id).onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    S[id] = options.find(([v]) => String(v) === b.dataset.v)[0];
    mark(); remember(); onChange();
  };
  mark();
}

// 탭. 좁은 화면에서는 추천(gen)도 탭이 된다.
const TABS = [['gen', '추천'], ['runs', '연번'], ['streak', '연속 출현'], ['late', '안 나온 번호'], ['nums', '번호별'], ['test', '검증']];
const wide = matchMedia('(min-width:900px)');
function showTab(tab) {
  if (wide.matches && tab === 'gen') tab = 'runs';
  S.tab = tab;
  document.body.dataset.tab = tab;
  for (const b of $('tabs').children) {
    const on = b.dataset.t === tab;
    b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1;
    if (on && !wide.matches) b.scrollIntoView({ block: 'nearest', inline: 'center' });
  }
  for (const [t] of TABS.slice(1)) $('p-' + t).hidden = t !== tab;
  if (tab === 'test') renderTest();
}
$('tabs').innerHTML = TABS.map(([t, name]) => `<button role="tab" data-t="${t}" class="${t === 'gen' ? 'only' : ''}">${name}</button>`).join('');
$('tabs').onclick = (e) => { const b = e.target.closest('button'); if (b) showTab(b.dataset.t); };
$('tabs').onkeydown = (e) => {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (!step) return;
  const list = [...$('tabs').children].filter((b) => b.offsetParent);
  const next = list[(list.findIndex((b) => b.dataset.t === S.tab) + step + list.length) % list.length];
  showTab(next.dataset.t); next.focus();
};
wide.addEventListener('change', () => showTab(S.tab));

// 공이 돌다가 왼쪽부터 차례로 멈춘다. 결과는 이미 정해져 있고 화면 표시만 움직인다.
let spin = 0, shown = '';
function animate() {
  cancelAnimationFrame(spin);
  const balls = [...$('games').querySelectorAll('.ball')].map((el, i) => ({ el, n: +el.dataset.n, stop: 260 + Math.floor(i / 6) * 90 + (i % 6) * 70 }));
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  const start = performance.now();
  let last = 0;
  const paint = (el, n) => { el.textContent = n; el.className = el.className.replace(/\bb\d\b/, tone(n)); };
  const tick = (now) => {
    const roll = now - last > 55;
    if (roll) last = now;
    let left = 0;
    for (const b of balls) {
      if (b.done) continue;
      if (now - start >= b.stop) { paint(b.el, b.n); b.el.classList.add('pop'); b.done = true; }
      else { left++; if (roll) paint(b.el, 1 + Math.floor(Math.random() * 45)); }
    }
    if (left) spin = requestAnimationFrame(tick);
  };
  spin = requestAnimationFrame(tick);
}

function renderGames() {
  const ds = all.slice(-S.win), st = L.numberStats(ds), c = L.classify(ds), last = all[all.length - 1][0];
  const late = new Set(L.overdue(ds).map((s) => s.n));
  const recs = L.recommend(ds, { strategy: S.strategy, shape: S.shape, due: S.due, games: 5, seed: VISIT + last * 1000 + S.win + S.roll * 7 });
  $('again').textContent = `${last + 1}회 번호 다시 뽑기`;
  const html = recs.map(({ nums }, i) => {
    const why = L.runs(nums).filter((r) => r.length > 1).map((r) => {
      const f = (r.length === 2 ? c.two : c.three).find((x) => x.nums[0] === r[0]);
      return `${r.join('·')} ${r.length}연번${f ? ` (${f.hits.length}번 나옴)` : ''}`;
    });
    const old = nums.filter((n) => late.has(n)), live = nums.filter((n) => st[n - 1].streak >= 2);
    const hot = nums.filter((n) => st[n - 1].total >= S.win * L.P_HIT * 1.25);
    if (old.length) why.push(old.map((n) => `${n}번 ${st[n - 1].gap}회째 안 나옴`).join(', '));
    if (live.length) why.push(`${live.join('·')}번 연속 출현 중`);
    if (hot.length) why.push(`${hot.join('·')}번 많이 나옴`);
    const text = why.join(' / ') || '평균 수준 번호 위주';
    return `<div class="game"><b>${'ABCDE'[i]}</b><div class="set">${nums.map((n) => `<button class="ball ${tone(n)}${late.has(n) ? ' due' : ''}" data-n="${n}" aria-label="${n}번 기록 보기">${n}</button>`).join('')}</div><div class="why" data-tip="${text}">${text}</div></div>`;
  }).join('');
  if (html === shown) return;
  shown = html;
  $('games').innerHTML = html;
  animate();
}

function renderStreaks() {
  const list = L.streaks(all.slice(-S.win)).filter((s) => s.len >= S.minlen);
  $('streaks').innerHTML = table([['번호'], ['연속', 'r'], ['회차', 'r'], ['보너스', 'r']],
    list.map((s) => [ball(s.n), `${s.len}회${s.cut ? ' 이상' : ''}`, `${s.from}~${s.open ? '진행 중' : s.to}`, s.bonusAt.join(', ') || '없음']),
    '이 구간에는 해당 기록이 없습니다.');
}

// 번호 하나의 구간 기록
function renderPick() {
  const ds = all.slice(-S.win), st = L.numberStats(ds);
  if (!S.num) S.num = st.reduce((a, b) => (b.total > a.total ? b : a)).n;
  const s = st[S.num - 1];
  for (const b of $('heat').children) b.setAttribute('aria-pressed', +b.dataset.n === S.num);
  $('pick').innerHTML = `<div class="row">${ball(s.n)}<b>${S.win}회 중 ${s.total}번</b><span>당첨 ${s.main}번, 보너스 ${s.bonus}번</span><span>${s.gap === 0 ? `최신 회차에 나옴${s.streak > 1 ? ` (${s.streak}회 연속)` : ''}` : `${s.gap}회째 안 나옴`}</span></div>
    <div class="strip w${S.win}">${ds.map(([no, date, nums, bonus]) => { const m = nums.includes(s.n), b = bonus === s.n; return `<i class="${m ? 'k2' : b ? 'k3' : ''}" data-tip="${no}회 (${date})\n${m ? '당첨번호로 나옴' : b ? '보너스로 나옴' : '안 나옴'}"></i>`; }).join('')}</div>
    <div class="keys"><span><i style="background:var(--blue)"></i>당첨번호</span><span><i style="background:var(--orange)"></i>보너스</span><span><i></i>안 나옴</span></div>`;
}
function pickNumber(n) { S.num = n; renderPick(); showTab('nums'); }

let tested = '';
function renderTest() {
  const key = [S.win, S.due, all.length].join();
  if (key === tested) return;
  tested = key;
  $('bt').innerHTML = '<p class="sub">계산 중</p>';
  setTimeout(() => {
    if (key !== tested) return;
    const rows = OPTIONS.strategy.map(([k, name]) => {
      const r = L.backtest(all, { window: S.win, strategy: k, due: S.due });
      const verdict = r.mean - r.margin > r.expected ? '무작위보다 높음' : r.mean + r.margin < r.expected ? '무작위보다 낮음' : '차이 없음';
      return [name, `<b>${r.mean.toFixed(2)}개</b> <span class="sub">±${r.margin.toFixed(2)}</span>`, pct((r.dist[3] + r.dist[4] + r.dist[5] + r.dist[6]) / r.total), verdict];
    });
    const p3 = [3, 4, 5, 6].reduce((s, k) => s + (L.choose(6, k) * L.choose(39, 6 - k)) / L.choose(45, 6), 0);
    $('bt').innerHTML = table([['방식'], ['평균 일치', 'r'], ['3개 이상', 'r'], ['무작위와 비교', 'r']], [...rows, ['무작위', '<b>0.80개</b>', pct(p3), '기준']]);
  }, 30);
}

function render() {
  const ds = all.slice(-S.win), last = all[all.length - 1], c = L.classify(ds), th = L.theory();
  $('latest').innerHTML = `<b>${last[0]}회</b>${last[2].map(ball).join('')}<span>+</span>${ball(last[3])}`;
  $('latest').title = `추첨일 ${last[1]}`;
  $('range').textContent = `${ds[0][0]}회부터 ${last[0]}회까지`;

  $('tiles').innerHTML = [['연번 없음', 'none'], ['2연번', 'has2'], ['3연번', 'has3'], ['4연번 이상', 'has4']].map(([t, k]) =>
    `<div class="tile"><span>${t}</span><b>${c.count[k]}회</b><div class="bar"><i style="width:${(c.count[k] / S.win) * 100}%"></i><u style="left:${th[k] * 100}%"></u></div><span class="sub">${pct(c.count[k] / S.win)}, 이론 ${pct(th[k])}</span></div>`).join('');
  $('strip').className = `strip w${S.win}`;
  $('strip').innerHTML = ds.map(([no, date, nums]) => {
    const m = L.maxRun(nums), r = L.runs(nums).filter((x) => x.length > 1).map((x) => x.join('·')).join(', ');
    const t = `${no}회 (${date})\n${nums.join(', ')}\n${r ? '연번 ' + r : '연번 없음'}`;
    return `<i class="${m === 1 ? '' : m === 2 ? 'k2' : 'k3'}" data-tip="${t}" role="img" aria-label="${t}"></i>`;
  }).join('');
  const four = all.filter((d) => L.maxRun(d[2]) === 4), five = all.filter((d) => L.maxRun(d[2]) >= 5);
  $('ever').textContent = `역대 4연번 ${four.length}번(마지막 ${four[four.length - 1][0]}회), 5연번 이상 ${five.length}번`;
  const heads = [['번호'], ['횟수', 'r'], ['나온 회차', 'r']];
  const runRows = (list) => list.map((x) => [x.nums.map(ball).join(''), `${x.hits.length}번`, x.hits.map((h) => h.no).reverse().join(', ')]);
  $('twoN').textContent = `${c.two.length}종`;
  $('threeN').textContent = `${c.three.length + c.four.length}종`;
  $('two').innerHTML = table(heads, runRows(c.two), '이 구간에는 없습니다.');
  $('three').innerHTML = table(heads, runRows([...c.four, ...c.three]), '이 구간에는 없습니다.');

  const open = L.streaks(ds).filter((s) => s.open);
  $('open').innerHTML = open.length
    ? `지금 이어지는 번호: ${open.map((s) => `${ball(s.n)} <b>${s.len}회 연속</b>`).join(', ')}`
    : '지금 2회 이상 연속으로 나오고 있는 번호는 없습니다.';
  renderStreaks();
  const a = L.continuation(ds), b = L.continuation(all);
  const cell = (r) => (r.tries ? `${pct(r.hits / r.tries)} <span class="sub">(${r.hits}/${r.tries})</span>` : '없음');
  $('cont').innerHTML = table([['직전까지'], [`최근 ${S.win}회`, 'r'], ['전체 회차', 'r']], a.map((r, i) => [`${r.len}회 연속`, cell(r), cell(b[i])])) +
    `<p class="sub" style="margin-top:8px">보너스로 나온 것도 포함합니다. 무작위라면 항상 ${pct(L.P_HIT)}이고, 3회 이상 연속은 표본이 적어 크게 흔들립니다.</p>`;

  const late = L.overdue(ds), far = Math.max(1, late[0].gap);
  $('lateN').textContent = `${late.length}개`;
  $('late').innerHTML = late.map((s) => `<button class="late" data-n="${s.n}" aria-label="${s.n}번, ${s.gap}회째 안 나옴. 기록 보기">${ball(s.n)}<span class="bar"><i style="width:${(s.gap / far) * 100}%"></i></span><span class="r num">${s.gap}회째</span></button>`).join('');
  const within = (k) => pct(1 - (1 - L.P_HIT) ** k);
  $('gap').innerHTML = table([['안 나온 기간'], ['다음 회차에 나옴', 'r']],
    L.gapReturn(all).map((r) => [r.to === null ? `${r.from}회 이상` : `${r.from}~${r.to}회`, cell(r)])) +
    `<p class="sub" style="margin-top:8px">전체 회차 기준. 오래 안 나왔어도 다음 한 회차에 나올 확률은 ${pct(L.P_HIT)}로 같습니다. 한 번이라도 나올 확률은 5회 안에 ${within(5)}, 10회 안에 ${within(10)}이고 모든 번호가 같습니다.</p>`;

  const st = L.numberStats(ds), lo = Math.min(...st.map((s) => s.total)), hi = Math.max(...st.map((s) => s.total));
  $('heatnote').textContent = `진할수록 많이 나온 번호(보너스 포함). 평균 ${(S.win * L.P_HIT).toFixed(1)}번, 이 구간은 ${lo}~${hi}번. 번호를 누르면 아래에 기록이 나옵니다.`;
  $('heat').innerHTML = st.map((s) => {
    const k = Math.min(4, Math.floor(((s.total - lo) / (hi - lo || 1)) * 5));
    return `<button data-n="${s.n}" style="background:var(--h${k});color:var(--t${k})"><b>${s.n}</b><span>${s.total}번</span></button>`;
  }).join('');
  renderPick();
  renderGames();
  if (S.tab === 'test') renderTest();
}

seg('win', render);
seg('strategy', renderGames);
seg('shape', renderGames);
seg('due', () => { renderGames(); if (S.tab === 'test') renderTest(); });
seg('minlen', renderStreaks);
$('again').onclick = () => { S.roll++; renderGames(); };
for (const id of ['games', 'late', 'heat']) $(id).addEventListener('click', (e) => { const b = e.target.closest('[data-n]'); if (b) pickNumber(+b.dataset.n); });

const say = (t) => { $('source').textContent = t; };

const tip = $('tip');
const show = (e) => {
  const el = e.target.closest?.('[data-tip]');
  if (!el || (el.className === 'why' && el.scrollWidth <= el.clientWidth)) { tip.hidden = true; return; }
  tip.textContent = el.dataset.tip; tip.hidden = false;
  tip.style.left = Math.max(8, Math.min(e.clientX + 12, innerWidth - tip.offsetWidth - 8)) + 'px';
  tip.style.top = (e.clientY + 16 + tip.offsetHeight > innerHeight ? e.clientY - tip.offsetHeight - 10 : e.clientY + 16) + 'px';
};
document.addEventListener('pointermove', show);
document.addEventListener('pointerdown', show);
(async () => {
  try { await loadData(); }
  catch { say('저장된 데이터를 열지 못했습니다. 페이지를 새로고침해 주세요.'); return; }
  render();
  showTab('gen');
  const last = all[all.length - 1];
  if (Date.now() > Date.parse(last[1]) + 9 * 864e5) say(`최신 회차가 아직 반영되지 않았습니다. ${last[0]}회(${last[1]})까지의 데이터입니다.`);
})();

const help = $('help');
$('helpO').onclick = () => { help.showModal(); help.scrollTop = 0; };
$('helpX').onclick = () => help.close();
help.onclick = (e) => { // 창 바깥을 누르면 닫는다
  const r = help.getBoundingClientRect();
  if (e.target === help && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) help.close();
};

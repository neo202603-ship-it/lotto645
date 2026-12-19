// 분석·추천 로직 (브라우저와 node 공용). 회차 형식: [회차, 추첨일, [번호 6개 오름차순], 보너스]
(() => {
  const P_HIT = 7 / 45; // 한 번호가 한 회차에 (보너스 포함) 나올 확률

  // 연속된 번호 묶음. [4,5,6,22,23,40] → [[4,5,6],[22,23],[40]]
  // 4,5,6은 3연번 하나로만 세고 (4,5), (5,6)을 2연번으로 다시 세지 않는다.
  function runs(nums) {
    const out = [];
    for (const n of nums) {
      const last = out[out.length - 1];
      if (last && last[last.length - 1] === n - 1) last.push(n);
      else out.push([n]);
    }
    return out;
  }
  const maxRun = (nums) => Math.max(...runs(nums).map((r) => r.length));

  const choose = (n, k) => {
    let r = 1;
    for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
    return Math.round(r);
  };

  // 완전 무작위일 때 회차가 각 유형에 속할 이론 확률.
  // 6개를 r묶음으로 나누는 방법(순서 있음)마다 자리 배치는 C(40, r)가지.
  function theory() {
    const total = choose(45, 6);
    const t = { none: 0, has2: 0, has3: 0, has4: 0 };
    const walk = (left, parts) => {
      if (!left) {
        const p = choose(40, parts.length) / total;
        if (Math.max(...parts) === 1) t.none += p;
        if (parts.includes(2)) t.has2 += p;
        if (parts.includes(3)) t.has3 += p;
        if (parts.some((x) => x >= 4)) t.has4 += p;
        return;
      }
      for (let k = 1; k <= left; k++) walk(left - k, [...parts, k]);
    };
    walk(6, []);
    return t;
  }

  // 회차별 연번 분류. has2와 has3은 한 회차가 동시에 해당할 수 있다.
  function classify(draws) {
    const groups = { 2: new Map(), 3: new Map(), 4: new Map() };
    const count = { none: 0, has2: 0, has3: 0, has4: 0 };
    for (const [no, date, nums] of draws) {
      const rs = runs(nums).filter((r) => r.length > 1);
      if (!rs.length) count.none++;
      if (rs.some((r) => r.length === 2)) count.has2++;
      if (rs.some((r) => r.length === 3)) count.has3++;
      if (rs.some((r) => r.length >= 4)) count.has4++;
      for (const r of rs) {
        const g = groups[Math.min(r.length, 4)];
        const key = r.join(',');
        if (!g.has(key)) g.set(key, { nums: r, hits: [] });
        g.get(key).hits.push({ no, date });
      }
    }
    const list = (g) => [...g.values()].sort(
      (a, b) => b.hits.length - a.hits.length || b.hits[b.hits.length - 1].no - a.hits[a.hits.length - 1].no);
    return { count, two: list(groups[2]), three: list(groups[3]), four: list(groups[4]) };
  }

  // 번호별 출현 (보너스 포함 여부 선택)
  function numberStats(draws, withBonus = true) {
    const out = [];
    for (let n = 1; n <= 45; n++) {
      let main = 0, bonus = 0, gap = draws.length, streak = 0, alive = true;
      for (let i = draws.length - 1; i >= 0; i--) {
        const inMain = draws[i][2].includes(n), inBonus = draws[i][3] === n;
        if (inMain) main++;
        if (inBonus) bonus++;
        const hit = inMain || (withBonus && inBonus);
        if (hit && gap === draws.length) gap = draws.length - 1 - i;
        if (hit && alive) streak++;
        if (!hit) alive = false;
      }
      out.push({ n, main, bonus, total: main + (withBonus ? bonus : 0), gap, streak });
    }
    return out;
  }

  // 같은 번호가 회차를 이어 연속 출현한 기록 (보너스 포함). 길이 2 이상.
  // open: 최신 회차까지 이어지는 중. cut: 조회 구간 첫 회차에서 시작해 실제로는 더 길 수 있음.
  function streaks(draws) {
    const out = [];
    for (let n = 1; n <= 45; n++) {
      let start = -1;
      for (let i = 0; i <= draws.length; i++) {
        const d = draws[i];
        const hit = d && (d[2].includes(n) || d[3] === n);
        if (hit && start < 0) start = i;
        if (!hit && start >= 0) {
          const len = i - start;
          if (len >= 2) out.push({
            n, len, from: draws[start][0], to: draws[i - 1][0],
            open: i === draws.length, cut: start === 0 && draws[0][0] !== 1,
            bonusAt: draws.slice(start, i).filter((x) => x[3] === n).map((x) => x[0]),
          });
          start = -1;
        }
      }
    }
    return out.sort((a, b) => b.len - a.len || b.to - a.to || a.n - b.n);
  }

  // "N회 연속 나온 번호가 다음 회차에도 나왔는가". 다음 회차 결과를 아는 경우만 센다.
  function continuation(draws, maxN = 4) {
    const rows = Array.from({ length: maxN }, (_, i) => ({ len: i + 1, tries: 0, hits: 0 }));
    for (let n = 1; n <= 45; n++) {
      let cur = 0;
      for (let i = 0; i < draws.length; i++) {
        const hit = draws[i][2].includes(n) || draws[i][3] === n;
        if (cur >= 1 && cur <= maxN) {
          rows[cur - 1].tries++;
          if (hit) rows[cur - 1].hits++;
        }
        cur = hit ? cur + 1 : 0;
      }
    }
    return rows;
  }

  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function pick(items, weight, rand) {
    const w = items.map(weight);
    let x = rand() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < items.length; i++) if ((x -= w[i]) < 0) return items[i];
    return items[items.length - 1];
  }

  // 번호 가중치. hot: 자주 나왔고 연속 출현 중일수록 큼. cold: 덜 나왔고 오래 쉬었을수록 큼.
  function weights(draws) {
    const mean = draws.length * P_HIT, sd = Math.sqrt(draws.length * P_HIT * (1 - P_HIT));
    const hot = {}, cold = {};
    for (const s of numberStats(draws)) {
      const z = (s.total - mean) / sd;
      hot[s.n] = Math.exp(0.6 * z + 0.3 * Math.min(Math.max(s.streak - 1, 0), 3));
      cold[s.n] = Math.exp(-0.6 * z + 0.05 * Math.min(s.gap, 20));
    }
    return { hot, cold };
  }

  // 오래 안 나온 번호: 최근 10회 이상 (보너스 포함) 안 나온 번호. 없으면 가장 오래 쉰 3개.
  function overdue(draws) {
    const st = numberStats(draws).sort((a, b) => b.gap - a.gap || a.n - b.n);
    const long = st.filter((s) => s.gap >= 10);
    return long.length ? long : st.slice(0, 3);
  }

  // "g회 동안 안 나온 번호가 다음 회차에 나왔는가"를 구간별로 센다.
  function gapReturn(draws, edges = [0, 5, 10, 15, 20]) {
    const rows = edges.map((from, i) => ({ from, to: edges[i + 1] ? edges[i + 1] - 1 : null, tries: 0, hits: 0 }));
    for (let n = 1; n <= 45; n++) {
      let gap = -1; // 첫 출현 전은 세지 않는다.
      for (const d of draws) {
        const hit = d[2].includes(n) || d[3] === n;
        if (gap >= 0) {
          const r = rows.filter((x) => gap >= x.from).pop();
          r.tries++;
          if (hit) r.hits++;
        }
        if (hit) gap = 0;
        else if (gap >= 0) gap++;
      }
    }
    return rows;
  }

  // due: 오래 안 나온 번호를 1개 넣는다 (오래 쉴수록 잘 뽑힘). cold 방식에서는 1개 이상.
  // strategy: hot | cold | mix,  shape: auto | none | two | three
  function recommend(draws, { strategy = 'mix', shape = 'auto', due = true, games = 5, seed = 1 } = {}) {
    const rand = rng(seed), w = weights(draws), c = classify(draws);
    const seen = { 2: new Map(c.two.map((x) => [x.nums[0], x.hits.length])), 3: new Map(c.three.map((x) => [x.nums[0], x.hits.length])) };
    const late = due ? overdue(draws) : [], isLate = new Set(late.map((s) => s.n));
    const lateCount = (set) => set.filter((n) => isLate.has(n)).length;
    const dueOk = (set) => !due || (strategy === 'cold' ? lateCount(set) >= 1 : lateCount(set) === 1);
    const used = new Set(), out = [];
    while (out.length < games) {
      let sh = shape;
      if (sh === 'auto') {
        // 조회 구간에서 실제로 나온 유형 비율대로 뽑는다 (4연번 이상은 드물어 제외).
        const three = draws.filter((d) => maxRun(d[2]) === 3).length;
        const two = draws.filter((d) => maxRun(d[2]) === 2).length;
        sh = pick(['none', 'two', 'three'], (k) => ({ none: c.count.none, two, three })[k] + 0.01, rand);
      }
      const len = { none: 1, two: 2, three: 3 }[sh];
      let set;
      do {
        set = [];
        const weightAt = (n) => (strategy === 'mix' ? (set.length % 2 ? w.cold : w.hot) : w[strategy])[n];
        if (len > 1) {
          const starts = Array.from({ length: 46 - len }, (_, i) => i + 1);
          const s = pick(starts, (a) => {
            let g = 1;
            for (let i = 0; i < len; i++) g *= strategy === 'mix' ? Math.sqrt(w.hot[a + i] * w.cold[a + i]) : w[strategy][a + i];
            const k = seen[len].get(a) || 0;
            return Math.pow(g, 1 / len) * (strategy === 'cold' ? 1 / (1 + k) : 1 + k);
          }, rand);
          for (let i = 0; i < len; i++) set.push(s + i);
        }
        if (due && !lateCount(set)) set.push(pick(late, (s) => s.gap + 1, rand).n);
        while (set.length < 6) {
          const left = [];
          for (let n = 1; n <= 45; n++) if (!set.includes(n) && (strategy === 'cold' || !isLate.has(n))) left.push(n);
          set.push(pick(left, weightAt, rand));
        }
        set.sort((a, b) => a - b);
      } while (maxRun(set) !== len || !dueOk(set));
      const key = set.join();
      if (used.has(key)) continue;
      used.add(key);
      out.push({ nums: set, shape: sh });
    }
    return out;
  }

  // 과거 검증: 각 회차 직전까지의 데이터만으로 추천한 뒤 실제 결과와 비교.
  function backtest(all, { window = 50, rounds = 200, games = 20, strategy, shape = 'auto', due = true }) {
    const perRound = [], dist = [0, 0, 0, 0, 0, 0, 0];
    for (let i = all.length - rounds; i < all.length; i++) {
      const recs = recommend(all.slice(i - window, i), { strategy, shape, due, games, seed: all[i][0] * 7919 });
      let m = 0;
      for (const r of recs) {
        const k = r.nums.filter((n) => all[i][2].includes(n)).length;
        m += k;
        dist[k]++;
      }
      perRound.push(m / games);
    }
    const mean = perRound.reduce((a, b) => a + b, 0) / rounds;
    const sd = Math.sqrt(perRound.reduce((a, b) => a + (b - mean) ** 2, 0) / (rounds - 1));
    return { mean, margin: (1.96 * sd) / Math.sqrt(rounds), expected: 36 / 45, dist, total: rounds * games };
  }

  globalThis.Lotto = { P_HIT, runs, maxRun, choose, theory, classify, numberStats, streaks, continuation, overdue, gapReturn, recommend, backtest };
})();

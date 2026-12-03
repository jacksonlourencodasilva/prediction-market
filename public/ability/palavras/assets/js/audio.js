/* =====================================================================
   audio.js — toca os clipes de assets/audio/ (funciona em file://)
   ===================================================================== */
const Sound = (() => {
  const BASE = 'assets/audio/';
  const CLIPS = {
    tick:   ['tick.mp3',   0.30, 4],
    found:  ['found.mp3',  0.55, 3],
    found2: ['found2.mp3', 0.50, 3],
    wrong:  ['wrong.mp3',  0.45, 2],
    hint:   ['hint.mp3',   0.50, 2],
    click:  ['click.mp3',  0.50, 3],
    beep:   ['beep.mp3',   0.35, 2],
    win:    ['win.mp3',    0.70, 1],
    lose:   ['lose.mp3',   0.65, 1]
  };
  let on = true, unlocked = false, streak = 0;
  const bank = {};
  for (const name in CLIPS) {
    const [file, vol, n] = CLIPS[name];
    const pool = [];
    for (let i = 0; i < n; i++) {
      const a = new Audio(BASE + file); a.preload = 'auto'; a.volume = vol; pool.push(a);
    }
    pool.idx = 0; pool.vol = vol; bank[name] = pool;
  }
  const music = new Audio(BASE + 'music.wav');
  music.loop = true; music.volume = 0.16;

  function fire(name, rate, volScale) {
    if (!on) {return;}
    const pool = bank[name]; if (!pool) {return;}
    const a = pool[pool.idx = (pool.idx + 1) % pool.length];
    try {
      a.currentTime = 0;
      a.volume = Math.min(1, pool.vol * (volScale || 1));
      a.playbackRate = rate || 1;
      a.play().catch(() => {});
    } catch (e) {}
  }
  return {
    get enabled() { return on; },
    unlock() { if (!unlocked) { unlocked = true; if (on) {music.play().catch(() => {});} } },
    toggle() { on = !on; if (on) { if (unlocked) {music.play().catch(() => {});} } else {music.pause();} return on; },
    /** o tique sobe de tom conforme a seleção cresce */
    tick(n) { fire('tick', Math.min(1.9, 0.85 + n * 0.07)); },
    /** acertos seguidos vão ficando mais agudos */
    found() {
      streak++;
      fire(streak > 2 ? 'found2' : 'found', Math.min(1.35, 1 + (streak - 1) * 0.06));
    },
    wrong() { streak = 0; fire('wrong'); },
    hint()  { fire('hint'); },
    click() { fire('click'); },
    beep()  { fire('beep'); },
    win()   { fire('win'); },
    lose()  { fire('lose'); },
    resetStreak() { streak = 0; }
  };
})();

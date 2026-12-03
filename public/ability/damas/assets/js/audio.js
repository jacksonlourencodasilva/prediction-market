/* =====================================================================
   audio.js — clipes empacotados em assets/audio/ (funciona em file://)
   ===================================================================== */
const Sound = (() => {
  const BASE = 'assets/audio/';
  const CLIPS = {
    move:    ['move.mp3',    0.55, 4],
    pick:    ['pick.mp3',    0.40, 3],
    capture: ['capture.mp3', 0.60, 4],
    king:    ['king.mp3',    0.60, 2],
    deny:    ['deny.mp3',    0.45, 2],
    click:   ['click.mp3',   0.50, 3],
    win:     ['win.mp3',     0.70, 1],
    lose:    ['lose.mp3',    0.65, 1]
  };
  let on = true, unlocked = false;
  const bank = {};
  for (const k in CLIPS) {
    const [f, v, n] = CLIPS[k];
    const pool = [];
    for (let i = 0; i < n; i++) { const a = new Audio(BASE + f); a.preload = 'auto'; a.volume = v; pool.push(a); }
    pool.idx = 0; pool.vol = v; bank[k] = pool;
  }
  const music = new Audio(BASE + 'music.wav');
  music.loop = true; music.volume = 0.14;

  function fire(name, rate) {
    if (!on) {return;}
    const pool = bank[name]; if (!pool) {return;}
    const a = pool[pool.idx = (pool.idx + 1) % pool.length];
    try { a.currentTime = 0; a.playbackRate = rate || 1; a.play().catch(() => {}); } catch (e) {}
  }
  return {
    get enabled() { return on; },
    unlock() { if (!unlocked) { unlocked = true; if (on) {music.play().catch(() => {});} } },
    toggle() { on = !on; if (on) { if (unlocked) {music.play().catch(() => {});} } else {music.pause();} return on; },
    move()    { fire('move', 0.94 + Math.random() * 0.14); },
    pick()    { fire('pick', 0.96 + Math.random() * 0.1); },
    capture() { fire('capture', 0.94 + Math.random() * 0.12); },
    king()    { fire('king'); },
    deny()    { fire('deny'); },
    click()   { fire('click'); },
    win()     { fire('win'); },
    lose()    { fire('lose'); }
  };
})();

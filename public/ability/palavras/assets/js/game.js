/* =====================================================================
   game.js — telas, grade interativa, cronômetro e regras
   ===================================================================== */

const $  = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

const MARK_COLORS = [
  '#ff9f1c','#2ec4b6','#e84a5f','#7b6cf6','#3fa7ff','#f7b32b',
  '#25a244','#ff6b6b','#00bcd4','#b967ff','#ff8fab','#8ac926',
  '#f15bb5','#4cc9f0','#ffa552'
];

const W = {
  screen: 'menu',
  // Sempre um jogador: ver o comentário no index.html.
  mode: '1p',
  // Definido pelo painel admin, em boot(). O valor aqui só vale antes da
  // resposta do servidor.
  level: 'medio',
  // Dados da rodada apostada e os ajustes que vêm do painel.
  bet: 0, prize: 0, settled: false,
  matchTime: 0,      // segundos; 0 = usa o padrão do nível
  hintCost: 30,      // segundos descontados por dica
  category: null,             // {name, words}
  puzzle: null,
  time: 0,
  timerId: null,
  current: 0,                 // jogador da vez (modo 2p)
  scores: [0, 0],
  hints: 3,
  page: 0,
  sel: null,                  // seleção em andamento
  over: false
};

/* ------------------------------------------------------------- telas */
function show(id) {
  /*
   * A tela "custom" saiu do HTML quando o modo personalizado foi removido, mas
   * continuava listada aqui: $('#custom') vinha nulo e o .classList estourava
   * TypeError. Como o erro acontecia ANTES de `W.screen = id`, a tela do jogo
   * nunca era exibida e a partida nunca era marcada como em andamento — o que
   * também impedia a rodada de ser encerrada ao sair.
   *
   * A lista agora sai do próprio DOM: telas que existem, e só elas.
   */
  ['menu', 'setup', 'game'].forEach(s => {
    const el = $('#' + s);
    if (el) {el.classList.toggle('hidden', s !== id);}
  });

  W.screen = id;
}

function toMenu() {
  stopTimer();
  $('#over').classList.add('hidden');
  show('menu');
}

/* --------------------------------------------------- escolha de tema */
const PER_PAGE = 4;

/*
 * Temas do jogo. Nasce vazia e é preenchida pelo servidor em boot() — antes
 * ficava escrita em words.js, o que obrigava a editar o jogo para mudar uma
 * palavra.
 */
let TEMAS = [];

/*
 * Ícone do tema. 'cat-*.svg' é arquivo que veio junto com o jogo; qualquer
 * outra coisa é caminho de upload, servido por /storage. Tema sem ícone usa o
 * do próprio jogo, para o cartão não ficar com um buraco.
 */
function iconeDoTema(c) {
  const nome = (c.icon || '').trim();

  if (!nome) {return 'assets/img/favicon.svg';}
  if (/^https?:\/\//.test(nome)) {return nome;}
  if (/^cat-[\w-]+\.svg$/.test(nome)) {return 'assets/img/' + nome;}

  const A = ponte();
  const raiz = A ? A.config.baseurl : '';

  return raiz + '/storage/' + nome.replace(/^\/+/, '');
}

function renderCategories() {
  const pages = Math.max(1, Math.ceil(TEMAS.length / PER_PAGE));
  W.page = (W.page + pages) % pages;
  const slice = TEMAS.slice(W.page * PER_PAGE, W.page * PER_PAGE + PER_PAGE);
  $('#cats').innerHTML = slice.map(c => `
    <button class="cat" data-cat="${c.id}">
      <span class="card"><img src="${iconeDoTema(c)}" alt="" onerror="this.style.visibility='hidden'"></span>
      <span class="cname">${c.name.toUpperCase()}</span>
    </button>`).join('');
  $$('#cats .cat').forEach(b => {
    b.onclick = () => {
      Sound.unlock(); Sound.click();
      const cat = TEMAS.find(c => c.id === b.dataset.cat);
      startGame({ name: cat.name, words: cat.words });
    };
  });
  $('#dots').innerHTML = Array.from({ length: pages },
    (_, i) => `<i class="${i === W.page ? 'on' : ''}"></i>`).join('');
  $$('[data-level]').forEach(b => b.classList.toggle('on', b.dataset.level === W.level));
}

/* ------------------------------------------------------------- jogo */
function startGame(category) {
  W.category = category;
  W.puzzle = buildPuzzle(category.words, W.level);

  // Tempo da partida: o do painel quando houver, senão o do nível.
  W.time = W.matchTime || LEVELS[W.level].time;
  W.scores = [0, 0];
  W.current = 0;
  W.hints = 3;
  W.over = false;
  W.sel = null;
  Sound.resetStreak();
  $('#over').classList.add('hidden');
  show('game');
  buildBoard();
  renderWords();
  updateHUD();
  paintTime();
  startTimer();
}

function buildBoard() {
  const p = W.puzzle;
  const board = $('#board');
  board.style.setProperty('--n', p.size);
  board.innerHTML = p.grid.map((row, r) =>
    row.map((ch, c) => `<div class="cell" data-r="${r}" data-c="${c}">${ch}</div>`).join('')
  ).join('');
  const svg = $('#marks');
  svg.setAttribute('viewBox', `0 0 ${p.size} ${p.size}`);
  svg.innerHTML = '<g id="found-marks"></g><g id="sel-mark"></g><g id="hint-mark"></g>';
  $('#catName').textContent = W.category.name;
}

function renderWords() {
  $('#words').innerHTML = W.puzzle.words.map((w, i) =>
    `<span class="w ${w.found ? 'found' : ''}" data-i="${i}"
           style="--c:${MARK_COLORS[i % MARK_COLORS.length]}">${w.display}</span>`).join('');
  const done = W.puzzle.words.filter(w => w.found).length;
  $('#progress').textContent = done + '/' + W.puzzle.words.length;
}

function capsule(cells, color, opacity, cls) {
  const a = cells[0], b = cells[cells.length - 1];
  return `<line x1="${a.c + .5}" y1="${a.r + .5}" x2="${b.c + .5}" y2="${b.r + .5}"
            stroke="${color}" stroke-width="0.82" stroke-linecap="round"
            opacity="${opacity}" class="${cls || ''}"/>`;
}

function paintFound() {
  $('#found-marks').innerHTML = W.puzzle.words
    .map((w, i) => w.found ? capsule(w.cells, MARK_COLORS[i % MARK_COLORS.length], .72) : '')
    .join('');
}

/* ------------------------------------------------------- cronômetro */
function startTimer() {
  stopTimer();
  W.timerId = setInterval(() => {
    if (W.over) {return;}
    W.time--;
    paintTime();
    if (W.time <= 10 && W.time > 0) {Sound.beep();}
    if (W.time <= 0) {endGame(false);}
  }, 1000);
}
function stopTimer() { if (W.timerId) { clearInterval(W.timerId); W.timerId = null; } }
function paintTime() {
  const m = String(Math.floor(Math.max(0, W.time) / 60)).padStart(2, '0');
  const s = String(Math.max(0, W.time) % 60).padStart(2, '0');
  $('#timer').textContent = m + ':' + s;
  $('#timer').classList.toggle('low', W.time <= 20);
}

function updateHUD() {
  $('#hintBtn').textContent = 'DICA ' + '★'.repeat(W.hints) + '☆'.repeat(3 - W.hints);
  $('#hintBtn').classList.toggle('spent', W.hints === 0);
  const two = W.mode === '2p';
  $('#players').classList.toggle('hidden', !two);
  if (two) {
    for (let i = 0; i < 2; i++) {
      const el = $('#pl' + (i + 1));
      el.classList.toggle('active', W.current === i && !W.over);
      el.querySelector('b').textContent = W.scores[i];
    }
  }
}

/* -------------------------------------------------------- interação */
function cellFromPoint(clientX, clientY) {
  const board = $('#board');
  const r = board.getBoundingClientRect();
  const n = W.puzzle.size;
  const cw = r.width / n, ch = r.height / n;
  const c = Math.floor((clientX - r.left) / cw);
  const row = Math.floor((clientY - r.top) / ch);
  if (row < 0 || row >= n || c < 0 || c >= n) {return null;}
  return { r: row, c };
}

function paintSelection(cells) {
  $$('#board .cell.sel').forEach(el => el.classList.remove('sel'));
  if (!cells || !cells.length) { $('#sel-mark').innerHTML = ''; return; }
  const color = MARK_COLORS[W.puzzle.words.filter(w => w.found).length % MARK_COLORS.length];
  $('#sel-mark').innerHTML = capsule(cells, color, .38);
  const n = W.puzzle.size;
  for (const c of cells) {
    const el = $('#board').children[c.r * n + c.c];
    if (el) {el.classList.add('sel');}
  }
}

function bindBoard() {
  const board = $('#board');
  let dragging = false, start = null, lastLen = 0;

  const begin = e => {
    if (W.over || W.screen !== 'game') {return;}
    Sound.unlock();
    const cell = cellFromPoint(e.clientX, e.clientY);
    if (!cell) {return;}
    dragging = true; start = cell; lastLen = 1;
    W.sel = [cell];
    paintSelection(W.sel);
    Sound.tick(1);
    board.setPointerCapture(e.pointerId);
    e.preventDefault();
  };

  const move = e => {
    if (!dragging) {return;}
    const cell = cellFromPoint(e.clientX, e.clientY);
    if (!cell) {return;}
    const line = lineBetween(start, cell);
    if (!line) {return;}                       // fora das 8 direções: mantém a última válida
    if (line.length !== lastLen) { Sound.tick(line.length); lastLen = line.length; }
    W.sel = line;
    paintSelection(line);
  };

  const end = () => {
    if (!dragging) {return;}
    dragging = false;
    const cells = W.sel || [];
    W.sel = null;
    paintSelection(null);
    if (cells.length < 2) {return;}
    submit(cells);
  };

  board.addEventListener('pointerdown', begin);
  board.addEventListener('pointermove', move);
  board.addEventListener('pointerup', end);
  board.addEventListener('pointercancel', end);
  board.addEventListener('contextmenu', e => e.preventDefault());
}

function submit(cells) {
  const hit = matchSelection(W.puzzle, cells);
  if (hit) {
    hit.found = true;
    /* guarda as células na ordem em que a palavra foi escrita */
    if (hit.cells[0].r !== cells[0].r || hit.cells[0].c !== cells[0].c) {cells = cells.slice().reverse();}
    W.scores[W.current]++;
    Sound.found();
    paintFound();
    renderWords();
    flash(hit.display.toUpperCase() + '!');
    if (W.puzzle.words.every(w => w.found)) {return endGame(true);}
  } else {
    Sound.wrong();
    shakeBoard();
    if (W.mode === '2p') {W.current = 1 - W.current;}    // erra, passa a vez
  }
  updateHUD();
}

function shakeBoard() {
  const b = $('#boardWrap');
  b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake');
}

let flashTimer = null;
function flash(text) {
  const el = $('#flash');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => el.classList.remove('show'), 1200);
}

/* -------------------------------------------------------------- dica */
function useHint() {
  if (W.over) {return;}
  const left = W.puzzle.words.filter(w => !w.found);
  if (!left.length) {return;}
  if (W.hints <= 0) { flash('SEM DICAS'); Sound.wrong(); return; }
  W.hints--;

  /*
   * Custo da dica, em segundos, configurado no painel.
   *
   * Nunca zera o relógio: sobram sempre 5 segundos. Uma dica que encerrasse a
   * partida na hora seria uma armadilha — o jogador clica para se ajudar e
   * perde a aposta pelo próprio clique.
   */
  const cost = Math.min(W.hintCost, Math.max(0, W.time - 5));
  W.time -= cost;
  const word = left[Math.floor(Math.random() * left.length)];
  const idx = W.puzzle.words.indexOf(word);
  $('#hint-mark').innerHTML = capsule(word.cells, MARK_COLORS[idx % MARK_COLORS.length], .9, 'pulse');
  setTimeout(() => { $('#hint-mark').innerHTML = ''; }, 1600);
  Sound.hint();
  flash('−' + cost + 's');
  paintTime();
  updateHUD();
}

/* -------------------------------------------------------------- fim */
function endGame(won) {
  W.over = true;
  stopTimer();
  paintSelection(null);

  /* mostra o que ficou faltando */
  $('#found-marks').innerHTML += W.puzzle.words
    .map((w, i) => w.found ? '' : capsule(w.cells, '#8ea6cc', .34)).join('');
  W.puzzle.words.forEach(w => { if (!w.found) {w.missed = true;} });
  renderWords();
  $$('#words .w').forEach((el, i) => { if (W.puzzle.words[i].missed) {el.classList.add('missed');} });

  const total = W.puzzle.words.length;
  const done = W.puzzle.words.filter(w => w.found).length;
  const used = LEVELS[W.level].time - Math.max(0, W.time);

  let title, sub;
  if (W.mode === '2p') {
    const [a, b] = W.scores;
    title = a === b ? 'Empate!' : (a > b ? 'Jogador 1 venceu!' : 'Jogador 2 venceu!');
    sub = `Jogador 1: ${a} · Jogador 2: ${b}` + (won ? '' : ' — tempo esgotado');
    won ? Sound.win() : Sound.lose();
  } else if (won) {
    title = 'Você achou todas!';
    sub = `${total} palavras em ${fmt(used)} · dicas usadas: ${3 - W.hints}`;
    Sound.win();
  } else {
    title = 'Tempo esgotado!';
    sub = `Você achou ${done} de ${total} palavras`;
    Sound.lose();
  }
  liquidar(won);

  $('#overTitle').textContent = title;
  $('#overSub').textContent = sub;
  $('#overSeed').textContent = 'grade #' + W.puzzle.seed;
  $('#over').classList.remove('hidden');
  updateHUD();
}
function fmt(s) {
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}

/* =====================================================================
   RODADA APOSTADA
   ===================================================================== */

/** A ponte só existe dentro do site; com o jogo solto, ela é nula. */
function ponte() { return window.Arcade || null; }

function dinheiro(v) {
  return Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

/*
 * Fecha a rodada no servidor.
 *
 * Achar todas as palavras paga a meta; tempo esgotado não paga. O valor é uma
 * reivindicação — quem decide é o back, que corta no teto gravado na abertura.
 * Por isso a linha só mostra o número depois da resposta.
 *
 * `voltar:false` mantém a tela de resultado no ar: sem isso a ponte navega na
 * hora e o jogador não vê o que aconteceu.
 */
function liquidar(venceu) {
  const A = ponte();
  if (W.settled || !A) {return;}
  W.settled = true;

  const alvo = $('#overPayout');
  if (alvo) {alvo.textContent = 'Confirmando...';}

  const fim = valor => {
    if (alvo) {alvo.textContent = valor > 0 ? 'Você recebeu ' + dinheiro(valor) : 'Sem prêmio nesta rodada';}
  };

  if (venceu) { A.win(W.prize, { voltar: false }).then(fim); return; }

  A.lose({ voltar: false }).then(() => fim(0));
}

/** Sai do jogo; com partida em andamento, encerra como perda. */
function sair() {
  const A = ponte();
  if (!A) { toMenu(); return; }

  if (W.screen === 'game' && !W.over && !W.settled) {
    W.settled = true;
    W.over = true;
    stopTimer();
    return A.lose();
  }

  A.voltar();
}

/*
 * Fechar a aba ou voltar no meio da partida encerra a rodada como perda.
 *
 * Sem isto a rodada fica aberta e, ao voltar, o jogador recebe uma grade NOVA
 * pela mesma aposta: bastaria sair sempre que o tempo apertasse e tentar de
 * novo até vencer. sendBeacon porque a página está indo embora — fetch normal
 * é cancelado no meio do descarregamento.
 */
addEventListener('pagehide', () => {
  const A = ponte();
  if (!A || W.screen !== 'game' || W.over || W.settled || !navigator.sendBeacon) {return;}

  W.settled = true;

  const url = A.config.baseurl + '/ability/arcade/'
            + encodeURIComponent(A.config.slug) + '/lost';

  const dados = new FormData();
  dados.append('_token', A.config.csrf);
  navigator.sendBeacon(url, dados);
});

addEventListener('beforeunload', (e) => {
  if (W.screen !== 'game' || W.over || W.settled) {return;}
  e.preventDefault();
  e.returnValue = '';
});

/* ------------------------------------------------------------- boot */
/*
 * Busca a rodada, a dificuldade e os temas no servidor.
 *
 * O menu nasce travado: sem rodada não há aposta para consumir nem prêmio para
 * pagar, e sem os temas não há grade para montar. Liberar antes de ter as duas
 * coisas daria uma partida que não vale nada.
 */
function boot() {
  const A = ponte();

  // Jogo aberto solto (arquivo local, teste): nível médio e sem dinheiro.
  if (!A) { W.level = 'medio'; return; }

  const botao = $('#btn1p');
  botao.disabled = true;
  const rotulo = botao.textContent;
  botao.textContent = 'Carregando...';

  A.load().then(dados => {
    if (!dados) {return;}   // a ponte já mandou para a tela de aposta

    const cfg = A.settings || {};

    W.level = String(cfg.difficulty || 'medio').toLowerCase();
    if (!LEVELS[W.level]) {W.level = 'medio';}

    W.bet   = Number(dados.bet) || 0;
    W.prize = Number(dados.meta) || 0;

    /*
     * Ajustes do painel. Vêm em minutos e segundos porque é assim que se pensa
     * neles; aqui viram segundos, que é a unidade do relógio.
     */
    const minutos = Number(cfg.match_minutes);
    W.matchTime = minutos > 0 ? Math.round(minutos * 60) : 0;

    const custo = Number(cfg.hint_cost_seconds);
    W.hintCost = custo >= 0 ? Math.round(custo) : 30;

    $('#stakeBet').textContent   = dinheiro(W.bet);
    $('#stakePrize').textContent = dinheiro(W.prize);

    /*
     * O que o jogador precisa saber para escolher o tema: o tamanho da grade,
     * quantas palavras terá de achar e quanto tempo tem. O NOME do nível fica
     * de fora — é o rótulo de um ajuste da casa, e serve mais para intimidar
     * do que para ajudar.
     */
    const nivel = LEVELS[W.level];
    $('#levelHint').textContent =
      'Grade ' + nivel.size + '×' + nivel.size
      + ' · ' + nivel.words + ' palavras · ' + fmt(W.matchTime || nivel.time);

    // Os temas vêm da mesma origem que a rodada, então a mesma sessão vale.
    return fetch(A.config.baseurl + '/ability/arcade/'
                 + encodeURIComponent(A.config.slug) + '/wordsearch', {
      headers: { 'Accept': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      credentials: 'same-origin'
    })
      .then(r => r.json())
      .then(res => {
        TEMAS = (res && res.categories) || [];

        if (!TEMAS.length) {
          botao.textContent = 'Sem temas disponíveis';
          return;
        }

        botao.disabled = false;
        botao.textContent = rotulo;
      });
  }).catch(() => {
    botao.disabled = false;
    botao.textContent = rotulo;
  });
}

window.addEventListener('DOMContentLoaded', () => {
  bindBoard();
  boot();

  $('#btn1p').onclick = () => { Sound.unlock(); Sound.click(); renderCategories(); show('setup'); };

  $('#prevPage').onclick = () => { Sound.click(); W.page--; renderCategories(); };
  $('#nextPage').onclick = () => { Sound.click(); W.page++; renderCategories(); };

  $$('.back').forEach(b => b.onclick = () => { Sound.click(); toMenu(); });

  $('#hintBtn').onclick = useHint;
  /*
   * Reiniciar e "jogar de novo" voltam para a tela de aposta.
   *
   * A rodada apostada já foi consumida; remontar a grade aqui dentro daria
   * partidas de graça — e, pior, tentativas ilimitadas na mesma aposta até
   * conseguir achar todas as palavras.
   */
  $('#btnMenu').onclick = () => { Sound.click(); sair(); };
  $('#overAgain').onclick = () => { Sound.click(); sair(); };
  $('#overMenu').onclick = () => { Sound.click(); sair(); };
  $('#btnSound').onclick = () => {
    const on = Sound.toggle();
    $('#btnSound').innerHTML = `<img src="assets/img/icon-sound-${on ? 'on' : 'off'}.svg" alt="som">`;
    Sound.click();
  };

  window.addEventListener('keydown', e => {
    if (e.key === 'Escape' && W.screen === 'game') {toMenu();}
    if ((e.key === 'h' || e.key === 'H') && W.screen === 'game') {useHint();}
  });
});

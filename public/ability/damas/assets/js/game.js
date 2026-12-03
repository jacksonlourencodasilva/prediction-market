/* =====================================================================
   game.js — telas, seleção, animação, relógios e ligação com a IA
   ===================================================================== */

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

const G = {
  screen: 'menu',
  // Sempre contra o computador: ver o comentário no index.html.
  mode: 'cpu',
  // Vem do painel em boot(); o valor aqui só vale antes da resposta chegar.
  level: 'medio',
  // Dados da rodada apostada.
  bet: 0, prize: 0, drawRefund: 0, settled: false,
  board: null,
  turn: 1,                // 1 = brancas (embaixo), -1 = pretas
  humanSide: 1,
  sel: null,              // { from, moves, steps }
  targets: [],
  lastMove: null,
  history: [],
  times: [0, 0],          // [brancas, pretas] em segundos
  clockId: null,
  over: false,
  anim: null,
  thinking: false,
  quietPlies: 0,
  trays: { top: [], bottom: [] },     // peças comidas, empilhadas na madeira
  flying: [],                          // peças a caminho da bandeja
  gen: 0                  // muda quando a partida é reiniciada/desfeita: mata animações órfãs
};

/* --------------------------------------------------------------- util */
const fmtTime = s => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
const sideName = s => s === 1 ? (G.mode === 'cpu' ? 'Você' : 'Brancas') : (G.mode === 'cpu' ? 'Computador' : 'Pretas');

/* --------------------------------------------------------------- telas */
function show(id) {
  /*
   * A lista vem checada: a tela 'levels' saiu do HTML quando a dificuldade foi
   * para o painel, e procurar um elemento que não existe estoura antes de
   * `G.screen = id` — a tela do jogo nunca apareceria e a partida nunca seria
   * marcada como em andamento, o que também impediria a rodada de fechar.
   */
  ['menu', 'game'].forEach(s => {
    const el = $('#' + s);
    if (el) {el.classList.toggle('hidden', s !== id);}
  });

  G.screen = id;
}
function toMenu() {
  stopClock();
  $('#over').classList.add('hidden');
  show('menu');
}

function newGame() {
  G.gen++;
  G.board = initialBoard();
  G.turn = 1;
  G.sel = null; G.targets = []; G.lastMove = null;
  G.history = []; G.times = [0, 0]; G.over = false; G.anim = null;
  G.thinking = false; G.quietPlies = 0;
  G.trays = { top: [], bottom: [] }; G.flying = [];
  $('#over').classList.add('hidden');
  show('game');
  startClock();
  updateHUD();
  if (G.mode === 'pvp' || G.humanSide === G.turn) {flash('Clique numa peça para jogar');}
  maybeCpu();
}

/* -------------------------------------------------------------- relógio */
function startClock() {
  stopClock();
  G.clockId = setInterval(() => {
    if (G.over || G.screen !== 'game') {return;}
    G.times[G.turn === 1 ? 0 : 1]++;
    paintClocks();
  }, 1000);
}
function stopClock() { if (G.clockId) { clearInterval(G.clockId); G.clockId = null; } }
function paintClocks() {
  $('#timeW').textContent = fmtTime(G.times[0]);
  $('#timeB').textContent = fmtTime(G.times[1]);
  $('#panelW').classList.toggle('active', G.turn === 1 && !G.over);
  $('#panelB').classList.toggle('active', G.turn === -1 && !G.over);
}

function updateHUD() {
  paintClocks();
  const n = countPieces(G.board);
  $('#capW').textContent = 12 - n.black;      // peças pretas comidas pelas brancas
  $('#capB').textContent = 12 - n.white;
  $('#nameW').textContent = sideName(1);
  $('#nameB').textContent = sideName(-1);
  const msg = G.over ? 'Fim de jogo' :
    (G.thinking ? 'Pensando' :
     (G.turn === G.humanSide || G.mode === 'pvp' ? 'Vez de ' + sideName(G.turn) : 'Vez do computador'));
  $('#status').textContent = msg;
  $('#status').classList.toggle('thinking', G.thinking);
}

/* ------------------------------------------------------------- seleção */
function movesFrom(r, c) {
  return legalMoves(G.board, G.turn).filter(m => m.from.r === r && m.from.c === c);
}

function selectPiece(r, c) {
  const ms = movesFrom(r, c);
  if (!ms.length) {
    /* peça sem lance: avisa se é porque existe captura obrigatória em outra */
    const all = legalMoves(G.board, G.turn);
    if (all.length && all[0].captured.length) {flash('Captura obrigatória!');}
    Sound.deny();
    return false;
  }
  G.sel = { from: { r, c }, moves: ms, steps: [] };
  refreshTargets();
  Sound.pick();
  return true;
}

function refreshTargets() {
  if (!G.sel) { G.targets = []; return; }
  const k = G.sel.steps.length;
  const seen = new Set();
  G.targets = [];
  for (const m of G.sel.moves) {
    if (m.path.length <= k) {continue;}
    let ok = true;
    for (let i = 0; i < k; i++) {
      if (m.path[i].r !== G.sel.steps[i].r || m.path[i].c !== G.sel.steps[i].c) { ok = false; break; }
    }
    if (!ok) {continue;}
    const nxt = m.path[k];
    const key = nxt.r + ',' + nxt.c;
    if (!seen.has(key)) { seen.add(key); G.targets.push(nxt); }
  }
}

/** lances ainda compatíveis com os saltos já dados */
function candidatesFor(sel) {
  return sel.moves.filter(m =>
    m.path.length >= sel.steps.length &&
    sel.steps.every((s, i) => m.path[i].r === s.r && m.path[i].c === s.c));
}

/** conclui a sequência se não houver mais nada a escolher */
function finishIfComplete() {
  const k = G.sel.steps.length;
  const done = candidatesFor(G.sel).filter(m => m.path.length === k);
  refreshTargets();
  if (done.length && !G.targets.length) {
    const move = done[0];
    G.sel = null; G.targets = [];
    playMove(move);
    return true;
  }
  return false;
}

function onCellClick(cell) {
  if (G.over || G.anim || G.thinking) {return;}
  if (G.mode === 'cpu' && G.turn !== G.humanSide) {return;}
  const { r, c } = cell;

  if (G.sel) {
    /* Aceita o clique em QUALQUER casa do caminho de uma captura, não só no
       próximo salto. Prioridade:
         1) a casa clicada é o FIM de alguma sequência -> executa ela inteira
            (é o que a pessoa quer dizer ao clicar onde a peça deve parar);
         2) senão, é uma casa do meio -> avança até lá e segue escolhendo.
       Se nada casar com os saltos já dados, reinterpreta do zero: nada foi
       aplicado no tabuleiro ainda, então a pessoa pode estar mirando outra
       sequência da mesma peça. */
    const tryMatch = steps => {
      const cands = G.sel.moves.filter(m =>
        m.path.length >= steps.length &&
        steps.every((s, i) => m.path[i].r === s.r && m.path[i].c === s.c));
      let end = null, mid = null, midAt = Infinity;
      for (const m of cands) {
        const lastSq = m.path[m.path.length - 1];
        if (lastSq.r === r && lastSq.c === c && m.path.length > steps.length) { end = m; break; }
        for (let i = steps.length; i < m.path.length; i++) {
          if (m.path[i].r === r && m.path[i].c === c) {
            if (i < midAt) { mid = m; midAt = i; }
            break;
          }
        }
      }
      if (end) {return { move: end, upTo: end.path.length - 1 };}
      if (mid) {return { move: mid, upTo: midAt };}
      return null;
    };

    let hit = tryMatch(G.sel.steps);
    if (!hit && G.sel.steps.length) {hit = tryMatch([]);}      // reinterpreta

    if (hit) {
      G.sel.steps = hit.move.path.slice(0, hit.upTo + 1);
      finishIfComplete();
      return;
    }

    /* clicou de novo na peça que já estava escolhida: cancela */
    if (!G.sel.steps.length && r === G.sel.from.r && c === G.sel.from.c) {
      G.sel = null; G.targets = []; Sound.pick(); return;
    }

    /* no meio de uma captura, um clique fora do caminho não pode apagar a
       seleção em silêncio — avisa e mantém a sequência viva */
    if (G.sel.steps.length) {
      Sound.deny();
      flash('Continue a captura');
      return;
    }
  }

  const p = at(G.board, r, c);
  if (p !== EMPTY && colorOf(p) === G.turn) { selectPiece(r, c); return; }
  if (G.sel) { G.sel = null; G.targets = []; }
}

/* ------------------------------------------------------------ animação */
function playMove(move) {
  const token = G.gen;
  const piece = at(G.board, move.from.r, move.from.c);
  const pts = [move.from, ...move.path].map(p => Board.centre(p.r, p.c));
  let seg = 0, t0 = performance.now();
  const perStep = move.captured.length ? 170 : 145;

  G.anim = { piece, hide: move.from, x: pts[0].x, y: pts[0].y, removing: null, fade: 1 };

  function step(now) {
    if (token !== G.gen || !G.anim) {return;}            // partida reiniciada no meio
    const k = Math.min(1, (now - t0) / perStep);
    const a = pts[seg], b = pts[seg + 1];
    const e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;     // ease in-out
    G.anim.x = a.x + (b.x - a.x) * e;
    G.anim.y = a.y + (b.y - a.y) * e;
    if (k < 1) {return requestAnimationFrame(step);}

    seg++;
    move.captured.length ? Sound.capture() : Sound.move();
    if (seg < pts.length - 1) { t0 = now; return requestAnimationFrame(step); }


    /* fim do trajeto: as peças comidas saem voando para a bandeja */
    if (move.captured.length) {launchToTray(move.captured);}
    commit(move);
  }
  requestAnimationFrame(step);
}

/** manda cada peça capturada para o seu lugar na bandeja de madeira */
function launchToTray(captured) {
  const token = G.gen;
  captured.forEach((cap, i) => {
    const kind = cap.piece;
    const which = isWhite(kind) ? 'top' : 'bottom';   // brancas comidas ficam em cima
    const from = Board.centre(cap.r, cap.c);
    const slot = traySlot(which, G.trays[which].length + i);
    const dur = 330 + i * 70;
    const t0 = performance.now() + i * 80;
    const arc = -70 - Math.random() * 30;
    const spin = { piece: kind, x: from.x, y: from.y, k: 0 };
    G.flying.push(spin);

    const step = now => {
      if (token !== G.gen) { remove(); return; }
      const k = Math.max(0, Math.min(1, (now - t0) / dur));
      const e = 1 - Math.pow(1 - k, 2.2);                       // desacelera no fim
      spin.k = e;
      spin.x = from.x + (slot.x - from.x) * e;
      spin.y = from.y + (slot.y - from.y) * e + arc * Math.sin(Math.PI * e);
      if (k < 1) {return requestAnimationFrame(step);}
      remove();
      if (token === G.gen) { G.trays[which].push(kind); Sound.move(); }
    };
    const remove = () => {
      const j = G.flying.indexOf(spin);
      if (j >= 0) {G.flying.splice(j, 1);}
    };
    requestAnimationFrame(step);
  });
}

function commit(move) {
  if (!G.board) {return;}
  G.history.push({ board: cloneBoard(G.board), turn: G.turn, times: G.times.slice(),
                   lastMove: G.lastMove, quiet: G.quietPlies,
                   trays: { top: G.trays.top.length, bottom: G.trays.bottom.length } });
  const res = applyMove(G.board, move);
  const wasMan = !isKing(at(G.board, move.from.r, move.from.c));
  G.board = res.board;
  G.lastMove = move;
  G.anim = null;
  if (res.promoted) {Sound.king();}

  G.quietPlies = (move.captured.length === 0 && !wasMan) ? G.quietPlies + 1 : 0;

  G.turn = -G.turn;
  updateHUD();

  const result = gameResult(G.board, G.turn);
  if (result !== null) {return finish(result);}
  if (G.quietPlies >= 40) {return finish(0, 'Empate: 20 lances só com damas e sem captura');}
  maybeCpu();
}

/* ------------------------------------------------------------------ IA */
function maybeCpu() {
  if (G.mode !== 'cpu' || G.over || G.turn === G.humanSide) {return;}
  G.thinking = true;
  updateHUD();
  /* deixa a interface respirar antes da busca (que é síncrona) */
  const token = G.gen;
  setTimeout(() => {
    if (token !== G.gen) { G.thinking = false; return; }
    chooseMoveAsync(G.board, G.turn, G.level, r => {
      G.thinking = false;
      if (token !== G.gen) { updateHUD(); return; }
      updateHUD();
      if (r) {playMove(r.move);}
    });
  }, 120);
}

/* ---------------------------------------------------------------- fim */
function finish(result, reason) {
  G.over = true;
  stopClock();
  G.sel = null; G.targets = [];
  let title, sub;
  if (result === 0) { title = 'Empate'; sub = reason || ''; Sound.lose(); }
  else {
    const winner = result === 1 ? 1 : -1;
    if (G.mode === 'cpu') {
      const youWon = winner === G.humanSide;
      title = youWon ? 'Você venceu!' : 'O computador venceu';
      sub = youWon ? 'Boa partida.' : 'Tente de novo — ou baixe o nível.';
      youWon ? Sound.win() : Sound.lose();
    } else {
      title = (winner === 1 ? 'Brancas' : 'Pretas') + ' venceram!';
      sub = 'Fim de jogo.';
      Sound.win();
    }
  }
  liquidar(result);

  const n = countPieces(G.board);
  $('#overTitle').textContent = title;
  $('#overSub').textContent = sub;
  $('#overStats').textContent =
    `Brancas ${n.white} peça(s) · Pretas ${n.black} peça(s) · tempo ${fmtTime(G.times[0])} / ${fmtTime(G.times[1])}`;
  $('#over').classList.remove('hidden');
  updateHUD();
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
 * `result` vem do fim de jogo: 0 é empate, e vitória/derrota são o lado que
 * venceu. O valor enviado é reivindicação — quem decide é o back, que corta no
 * teto gravado na abertura. Por isso a linha só mostra o número depois da
 * resposta.
 *
 * `voltar: false` mantém o painel de fim de jogo no ar.
 */
function liquidar(result) {
  const A = ponte();
  if (G.settled || !A) {return;}
  G.settled = true;

  const alvo = $('#overPayout');
  if (alvo) {alvo.textContent = 'Confirmando...';}

  const fim = valor => {
    if (alvo) {alvo.textContent = valor > 0 ? 'Você recebeu ' + dinheiro(valor) : 'Sem prêmio nesta rodada';}
  };

  const venceu = result !== 0 && result === G.humanSide;
  const empate = result === 0;

  if (venceu) { A.win(G.prize, { voltar: false }).then(fim); return; }

  if (empate && G.drawRefund > 0) { A.win(G.drawRefund, { voltar: false }).then(fim); return; }

  A.lose({ voltar: false }).then(() => fim(0));
}

/** Sai do jogo; com partida em andamento, encerra como perda. */
function sair() {
  const A = ponte();
  if (!A) { toMenu(); return; }

  if (G.screen === 'game' && !G.over && !G.settled) {
    G.settled = true;
    G.over = true;
    stopClock();
    return A.lose();
  }

  A.voltar();
}

/*
 * Fechar a aba ou voltar no meio da partida encerra a rodada como perda.
 *
 * Sem isto a rodada fica aberta e, ao voltar, o jogador recebe um tabuleiro
 * NOVO pela mesma aposta: bastaria sair sempre que a partida virasse contra ele.
 * sendBeacon porque a página está indo embora — fetch é cancelado no meio do
 * descarregamento.
 */
addEventListener('pagehide', () => {
  const A = ponte();
  if (!A || G.screen !== 'game' || G.over || G.settled || !navigator.sendBeacon) {return;}

  G.settled = true;

  const url = A.config.baseurl + '/ability/arcade/'
            + encodeURIComponent(A.config.slug) + '/lost';

  const dados = new FormData();
  dados.append('_token', A.config.csrf);
  navigator.sendBeacon(url, dados);
});

addEventListener('beforeunload', (e) => {
  if (G.screen !== 'game' || G.over || G.settled) {return;}
  e.preventDefault();
  e.returnValue = '';
});

/*
 * Busca a rodada e os ajustes no servidor.
 *
 * O botão de jogar nasce travado: sem rodada não há aposta para consumir nem
 * prêmio para pagar.
 */
function boot() {
  const A = ponte();

  // Jogo aberto solto (teste local): nível médio, sem dinheiro.
  if (!A) { G.level = 'medio'; return; }

  const botao = $('#btnCpu');
  const rotulo = botao.querySelector('.lbl');
  botao.disabled = true;
  if (rotulo) {rotulo.textContent = 'Carregando...';}

  A.load().then(dados => {
    if (!dados) {return;}   // a ponte já mandou para a tela de aposta

    const cfg = A.settings || {};

    G.level = String(cfg.difficulty || 'medio').toLowerCase();
    if (!AI_LEVELS[G.level]) {G.level = 'medio';}

    G.bet   = Number(dados.bet) || 0;
    G.prize = Number(dados.meta) || 0;
    G.drawRefund = G.bet * (Number(cfg.draw_refund) || 0);

    $('#stakeBet').textContent   = dinheiro(G.bet);
    $('#stakePrize').textContent = dinheiro(G.prize);

    botao.disabled = false;
    if (rotulo) {rotulo.textContent = 'Jogar';}
  }).catch(() => {
    botao.disabled = false;
    if (rotulo) {rotulo.textContent = 'Jogar';}
  });
}

let flashTimer = null;
function flash(text) {
  const el = $('#flash');
  el.textContent = text; el.classList.add('show');
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => el.classList.remove('show'), 1400);
}

/*
 * O desfazer foi removido junto com o botão.
 *
 * A função ficaria alcançável pelo console mesmo sem botão na tela, e num jogo
 * que paga prêmio isso é brecha: voltar o lance ruim quantas vezes quiser
 * inclina o resultado a favor de quem apostou. O histórico continua sendo
 * gravado — a animação e a bandeja de peças comidas dependem dele.
 */
/* --------------------------------------------------------------- loop */
function frame() {
  if (G.screen === 'game' && G.board) {
    Board.draw({ board: G.board, turn: G.turn, selected: G.sel && G.sel.from,
                 targets: G.targets, lastMove: G.lastMove, anim: G.anim,
                 trays: G.trays, flying: G.flying });
  }
  requestAnimationFrame(frame);
}

/* --------------------------------------------------------------- boot */
window.addEventListener('DOMContentLoaded', () => {
  const canvas = $('#board');
  Board.init(canvas);

  canvas.addEventListener('pointerdown', e => {
    Sound.unlock();
    const cell = Board.toCell(e.clientX, e.clientY);
    if (cell) {onCellClick(cell);}
    e.preventDefault();
  });
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  // Único caminho: sempre contra o computador, no nível que o painel definiu.
  $('#btnCpu').onclick = () => {
    Sound.unlock(); Sound.click();
    G.mode = 'cpu'; G.humanSide = 1;
    newGame();
  };

  $$('.back').forEach(b => b.onclick = () => { Sound.click(); sair(); });
  $('#menuBtn').onclick = () => { Sound.click(); sair(); };
  $('#flipBtn').onclick = () => { Sound.click(); Board.flip = !Board.flip; Board.rebuild(); };
  /*
   * A rodada apostada já foi consumida: remontar o tabuleiro aqui daria
   * partidas de graça, e tentativas ilimitadas na mesma aposta.
   */
  $('#overAgain').onclick = () => { Sound.click(); sair(); };
  $('#overMenu').onclick = () => { Sound.click(); sair(); };
  $('#btnSound').onclick = () => {
    const on = Sound.toggle();
    $('#btnSound').innerHTML = `<img src="assets/img/icon-sound-${on ? 'on' : 'off'}.svg" alt="som">`;
    Sound.click();
  };
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape' && G.screen === 'game') {sair();}
  });

  boot();

  requestAnimationFrame(frame);
});

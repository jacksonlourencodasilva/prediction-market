/* =====================================================================
   ai.js — oponente: negamax com poda alfa-beta e aprofundamento iterativo
   ===================================================================== */

const AI_LEVELS = {
  /* budget  = tempo total da busca
     sliceMs = teto de UM pedaço de busca: acima disso o navegador volta a
               respirar, senão a página congela e parece que o jogo travou */
  facil:   { depth: 2, budget: 130,  sliceMs: 90,  slack: 90, randomChance: 0.22 },
  medio:   { depth: 5, budget: 480,  sliceMs: 110, slack: 25, randomChance: 0.05 },
  dificil: { depth: 9, budget: 1300, sliceMs: 110, slack: 0,  randomChance: 0    }
};

const V_MAN = 100, V_KING = 270;

/* bônus por casa, do ponto de vista das brancas (linha 0 é a promoção) */
function evaluate(board) {
  let score = 0, men = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r * 8 + c];
      if (p === EMPTY) {continue;}
      const edge = (c === 0 || c === 7) ? 1 : 0;
      const centre = (c >= 2 && c <= 5 && r >= 2 && r <= 5) ? 1 : 0;
      if (p === W_MAN) {
        men++;
        score += V_MAN + (7 - r) * 7 + centre * 4 - edge * 5;
        if (r === 7) {score += 10;}                    // segurar a última linha
      } else if (p === B_MAN) {
        men++;
        score -= V_MAN + r * 7 + centre * 4 - edge * 5;
        if (r === 0) {score -= 10;}
      } else if (p === W_KING) {
        score += V_KING + centre * 8 - edge * 8;
      } else if (p === B_KING) {
        score -= V_KING + centre * 8 - edge * 8;
      }
    }
  }
  /* com poucas peças, aproximar as damas do adversário vale ponto */
  if (men <= 6) {
    const w = [], b = [];
    for (let r = 0; r < 8; r++) {for (let c = 0; c < 8; c++) {
      const p = board[r * 8 + c];
      if (p === W_KING || p === W_MAN) w.push([r, c]);
      else if (p === B_KING || p === B_MAN) b.push([r, c]);
    }}
    let near = 0;
    for (const [r1, c1] of w) {for (const [r2, c2] of b) {
      near += 14 - (Math.abs(r1 - r2) + Math.abs(c1 - c2));
    }}
    const n = countPieces(board);
    if (n.white + n.wk > n.black + n.bk) {score += near * 0.5;}
    else if (n.black > n.white) {score -= near * 0.5;}
  }
  return score;
}

function orderMoves(moves) {
  return moves.slice().sort((a, b) => b.captured.length - a.captured.length);
}

let nodesSearched = 0;

function negamax(board, side, depth, alpha, beta, deadline) {
  const moves = legalMoves(board, side);
  if (!moves.length) {return -100000 + (20 - depth);}        // afogado: perdeu
  if (depth <= 0) {
    /* não para no meio de uma troca: se há captura na mesa, olha mais um lance */
    if (!moves[0].captured.length) { nodesSearched++; return side * evaluate(board); }
    if (depth <= -3) { nodesSearched++; return side * evaluate(board); }
  }
  if (deadline && (nodesSearched & 255) === 0 && Date.now() > deadline) {
    nodesSearched++; return side * evaluate(board);
  }

  let best = -Infinity;
  const ordered = orderMoves(moves);
  /* lance forçado não consome profundidade */
  const step = ordered.length === 1 ? 0 : 1;
  for (const m of ordered) {
    nodesSearched++;
    const child = applyMove(board, m).board;
    const v = -negamax(child, -side, depth - step, -beta, -alpha, deadline);
    if (v > best) {best = v;}
    if (best > alpha) {alpha = best;}
    if (alpha >= beta) {break;}
  }
  return best;
}

/**
 * Versão que NÃO trava a interface: a busca é fatiada em pedaços curtos e
 * entre um pedaço e outro o navegador volta a desenhar. Chama onDone(resultado).
 */
function chooseMoveAsync(board, side, level, onDone) {
  const L = AI_LEVELS[level] || AI_LEVELS.medio;
  const rootMoves = legalMoves(board, side);
  if (!rootMoves.length) {return onDone(null);}
  if (rootMoves.length === 1) {
    return onDone({ move: rootMoves[0], score: 0, depth: 0, nodes: 0, ms: 0 });
  }

  const t0 = Date.now();
  const deadline = t0 + L.budget;
  nodesSearched = 0;

  let best = orderMoves(rootMoves).map(m => ({ m, v: -Infinity }));
  let depth = 1, idx = 0, round = [], reached = 1;

  function finish() {
    const pool = round.length === best.length ? round : best;
    pool.sort((a, b) => b.v - a.v);
    let pick = pool[0];
    if (L.randomChance && Math.random() < L.randomChance) {
      pick = pool[(Math.random() * pool.length) | 0];
    } else if (L.slack) {
      const good = pool.filter(s => s.v >= pool[0].v - L.slack);
      pick = good[(Math.random() * good.length) | 0];
    }
    onDone({ move: pick.m, score: pick.v, depth: reached,
             nodes: nodesSearched, ms: Date.now() - t0 });
  }

  function chunk() {
    const sliceEnd = Date.now() + L.sliceMs;
    while (idx < best.length) {
      const entry = best[idx];
      const child = applyMove(board, entry.m).board;
      /* o prazo do lance também limita o pedaço, então nenhum bloco estoura */
      const stop = Math.min(deadline, Date.now() + L.sliceMs);
      round.push({ m: entry.m, v: -negamax(child, -side, depth - 1, -Infinity, Infinity, stop) });
      idx++;
      if (Date.now() >= sliceEnd || Date.now() > deadline) {break;}
    }

    if (idx >= best.length) {                 // profundidade concluída
      round.sort((a, b) => b.v - a.v);
      best = round; round = []; idx = 0; reached = depth; depth++;
      if (depth > L.depth || Date.now() > deadline) {return finish();}
    } else if (Date.now() > deadline) {
      return finish();
    }
    setTimeout(chunk, 0);                     // deixa o navegador desenhar
  }
  setTimeout(chunk, 0);
}

/** versão síncrona, usada pelos testes */
function chooseMove(board, side, level) {
  const L = AI_LEVELS[level] || AI_LEVELS.medio;
  const moves = legalMoves(board, side);
  if (!moves.length) {return null;}
  if (moves.length === 1) {return { move: moves[0], score: 0, depth: 0, nodes: 0, ms: 0 };}

  const t0 = Date.now();
  const deadline = t0 + L.budget;
  nodesSearched = 0;

  let scored = moves.map(m => ({ m, v: -Infinity }));
  let reached = 1;

  for (let d = 1; d <= L.depth; d++) {
    const round = [];
    for (const entry of orderMoves(scored.map(s => s.m))) {
      const child = applyMove(board, entry).board;
      const v = -negamax(child, -side, d - 1, -Infinity, Infinity, deadline);
      round.push({ m: entry, v });
      if (Date.now() > deadline) {break;}
    }
    if (round.length === scored.length) { scored = round; reached = d; }
    if (Date.now() > deadline) {break;}
  }

  scored.sort((a, b) => b.v - a.v);
  let pick = scored[0];

  if (L.randomChance && Math.random() < L.randomChance) {
    pick = scored[(Math.random() * scored.length) | 0];
  } else if (L.slack) {
    const good = scored.filter(s => s.v >= scored[0].v - L.slack);
    pick = good[(Math.random() * good.length) | 0];
  }

  return { move: pick.m, score: pick.v, depth: reached, nodes: nodesSearched, ms: Date.now() - t0 };
}

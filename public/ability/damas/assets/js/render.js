/* =====================================================================
   render.js — tabuleiro e peças em canvas, com camadas em cache

   A ideia: o que não muda é desenhado UMA vez em canvas fora de tela
   (a madeira, as casas, as coordenadas, e um sprite por tipo de peça).
   O quadro a quadro vira só um punhado de drawImage, e quando ninguém
   está animando o jogo simplesmente não redesenha.
   ===================================================================== */

const SQ = 72;                       // lado da casa
const BOARD = SQ * 8;                // 576
const FRAME = 36;                    // moldura de madeira
const TRAY = 54;                     // bandeja das peças comidas
const PAD = 10;                      // margem para a sombra
const CW = BOARD + FRAME * 2 + PAD * 2;
const CH = CW + TRAY * 2;
const OX = PAD + FRAME, OY = PAD + FRAME + TRAY;

const SPRITE = 100;                  // lado do sprite de uma peça
const R0 = SQ * 0.40;                // raio da peça no sprite

const TRAY_STEP = 40;
function traySlot(which, i) {
  const n = Math.min(i, 11);
  const total = 12 * TRAY_STEP;
  const x0 = OX + (BOARD - total) / 2 + TRAY_STEP / 2;
  return { x: x0 + n * TRAY_STEP,
           y: which === 'top' ? PAD + FRAME / 2 + TRAY / 2 - 6
                              : OY + BOARD + FRAME / 2 + TRAY / 2 + 6 };
}

function offscreen(w, h, scale) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * scale); c.height = Math.ceil(h * scale);
  const g = c.getContext('2d');
  g.scale(scale, scale);
  return { canvas: c, ctx: g };
}

const Board = {
  ctx: null, scale: 1, flip: false,
  img: {}, pat: {},
  layer: null,            // tabuleiro inteiro, pronto
  sprite: {},             // uma peça de cada tipo
  glow: null,             // brilho da seleção
  ready: false,
  sig: '',                // assinatura do estado, para não redesenhar à toa

  init(canvas) {
    this.canvas = canvas;
    /* respeita a densidade da tela: em monitor 1x não adianta pintar 4x pixels */
    this.scale = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.ceil(CW * this.scale);
    canvas.height = Math.ceil(CH * this.scale);
    this.ctx = canvas.getContext('2d');
    this.ctx.scale(this.scale, this.scale);

    let pending = 3;
    ['wood-light', 'wood-dark', 'wood-frame'].forEach(n => {
      const im = new Image();
      im.src = 'assets/img/' + n + '.png';
      im.onload = () => {
        this.img[n] = im;
        this.pat[n] = this.ctx.createPattern(im, 'repeat');
        if (--pending === 0) {this.build();}
      };
      im.onerror = () => { if (--pending === 0) {this.build();} };
    });
    this.buildSprites();
    this.buildGlow();
  },

  /* ---------------------------------------------------- camadas fixas */
  build() {
    this.layer = offscreen(CW, CH, this.scale);
    this.paintBoard(this.layer.ctx);
    this.ready = true;
    this.sig = '';                                     // força um redesenho
  },
  rebuild() { if (this.ready) { this.paintBoard(this.layer.ctx, true); this.sig = ''; } },

  paintBoard(ctx, clear) {
    if (clear) {ctx.clearRect(0, 0, CW, CH);}

    /* peça única de madeira: bandeja, tabuleiro, bandeja */
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.7)'; ctx.shadowBlur = 22; ctx.shadowOffsetY = 9;
    roundRect(ctx, PAD, PAD, BOARD + FRAME * 2, BOARD + FRAME * 2 + TRAY * 2, 14);
    ctx.fillStyle = '#5a3418'; ctx.fill();
    ctx.restore();

    ctx.save();
    roundRect(ctx, PAD, PAD, BOARD + FRAME * 2, BOARD + FRAME * 2 + TRAY * 2, 14); ctx.clip();
    if (this.pat['wood-frame']) { ctx.fillStyle = this.pat['wood-frame']; ctx.fillRect(0, 0, CW, CH); }
    else { ctx.fillStyle = '#8a5a28'; ctx.fillRect(0, 0, CW, CH); }
    const sh = ctx.createLinearGradient(0, PAD, 0, PAD + BOARD + FRAME * 2 + TRAY * 2);
    sh.addColorStop(0, 'rgba(255,225,175,.22)');
    sh.addColorStop(.5, 'rgba(0,0,0,.06)');
    sh.addColorStop(1, 'rgba(0,0,0,.42)');
    ctx.fillStyle = sh; ctx.fillRect(0, 0, CW, CH);
    ctx.restore();

    this.trayRecess(ctx, 'top');
    this.trayRecess(ctx, 'bottom');

    /* casas */
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const rr = this.flip ? 7 - r : r, cc = this.flip ? 7 - c : c;
        const x = OX + cc * SQ, y = OY + rr * SQ;
        const light = playable(r, c);
        ctx.save();
        ctx.beginPath(); ctx.rect(x, y, SQ, SQ); ctx.clip();
        ctx.fillStyle = light ? '#dcbb84' : '#48260f';
        ctx.fillRect(x, y, SQ, SQ);
        const pat = this.pat[light ? 'wood-light' : 'wood-dark'];
        if (pat) {
          ctx.globalAlpha = light ? .38 : .5;
          ctx.fillStyle = pat; ctx.fillRect(x, y, SQ, SQ);
          ctx.globalAlpha = 1;
        }
        const vg = ctx.createLinearGradient(x, y, x, y + SQ);
        vg.addColorStop(0, 'rgba(255,255,255,.06)');
        vg.addColorStop(1, 'rgba(0,0,0,.16)');
        ctx.fillStyle = vg; ctx.fillRect(x, y, SQ, SQ);
        ctx.restore();
      }
    }

    /* borda interna e coordenadas */
    ctx.save();
    ctx.strokeStyle = 'rgba(240,214,150,.75)'; ctx.lineWidth = 3;
    ctx.strokeRect(OX - 3, OY - 3, BOARD + 6, BOARD + 6);
    ctx.fillStyle = 'rgba(248,228,178,.85)';
    ctx.font = '600 17px Oswald, Arial, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 0; i < 8; i++) {
      const letter = 'ABCDEFGH'[this.flip ? 7 - i : i];
      const number = String(this.flip ? i + 1 : 8 - i);
      const x = OX + i * SQ + SQ / 2, y = OY + i * SQ + SQ / 2;
      ctx.fillText(letter, x, OY - FRAME / 2);
      ctx.fillText(letter, x, OY + BOARD + FRAME / 2);
      ctx.fillText(number, OX - FRAME / 2, y);
      ctx.fillText(number, OX + BOARD + FRAME / 2, y);
    }
    ctx.restore();
  },

  trayRecess(ctx, which) {
    const h = TRAY - 4;
    const y = which === 'top' ? PAD + 6 : PAD + TRAY + BOARD + FRAME * 2 - 2;
    const x = PAD + 18, w = BOARD + FRAME * 2 - 36;
    ctx.save();
    roundRect(ctx, x, y, w, h, 10);
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, 'rgba(0,0,0,.55)');
    g.addColorStop(.35, 'rgba(40,21,8,.45)');
    g.addColorStop(1, 'rgba(120,74,30,.30)');
    ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(226,190,124,.35)'; ctx.stroke();
    ctx.restore();
  },

  /* --------------------------------------------- um sprite por peça */
  buildSprites() {
    for (const kind of [W_MAN, W_KING, B_MAN, B_KING]) {
      const off = offscreen(SPRITE, SPRITE, this.scale * 1.5);   // folga para ampliar
      this.paintPiece(off.ctx, SPRITE / 2, SPRITE / 2, kind, R0);
      this.sprite[kind] = off.canvas;
    }
  },

  paintPiece(ctx, x, y, kind, R) {
    const white = kind === W_MAN || kind === W_KING;
    const king = kind === W_KING || kind === B_KING;
    const face  = white ? ['#fdf2cf', '#e2c584', '#a97f36'] : ['#5f5f6e', '#2a2a34', '#0b0b10'];
    const ridge = white ? 'rgba(120,86,30,.55)' : 'rgba(0,0,0,.65)';
    const shine = white ? 'rgba(255,250,225,.85)' : 'rgba(190,195,215,.55)';

    ctx.save();
    /* sombra assada no sprite (nada de filtro por quadro) */
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 3;
    ctx.beginPath(); ctx.ellipse(x + 2, y + 3.5, R * .98, R * .88, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,.34)'; ctx.fill();
    ctx.restore();

    const g = ctx.createRadialGradient(x - R * .35, y - R * .42, R * .1, x, y, R * 1.12);
    g.addColorStop(0, face[0]); g.addColorStop(.55, face[1]); g.addColorStop(1, face[2]);
    ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();

    ctx.lineWidth = 1.1; ctx.strokeStyle = ridge;
    for (let i = 0; i < 7; i++) {
      ctx.beginPath(); ctx.arc(x, y, R * (0.97 - i * 0.045), 0, Math.PI * 2);
      ctx.globalAlpha = i % 2 ? .30 : .55; ctx.stroke();
    }
    ctx.globalAlpha = 1;

    const g2 = ctx.createRadialGradient(x - R * .25, y - R * .3, R * .05, x, y, R * .68);
    g2.addColorStop(0, face[0]); g2.addColorStop(1, face[1]);
    ctx.beginPath(); ctx.arc(x, y, R * .66, 0, Math.PI * 2); ctx.fillStyle = g2; ctx.fill();
    ctx.strokeStyle = ridge; ctx.globalAlpha = .5; ctx.lineWidth = 1.3; ctx.stroke(); ctx.globalAlpha = 1;

    ctx.beginPath();
    ctx.ellipse(x - R * .30, y - R * .38, R * .34, R * .20, -0.6, 0, Math.PI * 2);
    ctx.fillStyle = shine; ctx.globalAlpha = .55; ctx.fill(); ctx.globalAlpha = 1;

    if (king) {
      const k = R * 0.46;
      ctx.save();
      ctx.translate(x, y + k * 0.06);
      ctx.beginPath();
      ctx.moveTo(-k, k * .55); ctx.lineTo(-k * 1.05, -k * .55); ctx.lineTo(-k * .42, k * .02);
      ctx.lineTo(0, -k * .85); ctx.lineTo(k * .42, k * .02); ctx.lineTo(k * 1.05, -k * .55);
      ctx.lineTo(k, k * .55); ctx.closePath();
      ctx.fillStyle = white ? '#8a5f1c' : '#e8c66a'; ctx.fill();
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = white ? 'rgba(70,45,10,.8)' : 'rgba(255,235,170,.55)'; ctx.stroke();
      ctx.beginPath(); ctx.rect(-k, k * .55, k * 2, k * .34);
      ctx.fillStyle = white ? '#8a5f1c' : '#e8c66a'; ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  },

  buildGlow() {
    const S = 140;
    const off = offscreen(S, S, this.scale);
    const g = off.ctx;
    const gl = g.createRadialGradient(S/2, S/2, SQ * .14, S/2, S/2, SQ * .70);
    gl.addColorStop(0, 'rgba(255,244,190,.95)');
    gl.addColorStop(.55, 'rgba(255,214,110,.55)');
    gl.addColorStop(1, 'rgba(255,200,80,0)');
    g.beginPath(); g.arc(S/2, S/2, SQ * .70, 0, Math.PI * 2); g.fillStyle = gl; g.fill();
    g.beginPath(); g.arc(S/2, S/2, SQ * .455, 0, Math.PI * 2);
    g.strokeStyle = 'rgba(255,248,210,.95)'; g.lineWidth = 3; g.stroke();
    this.glow = off.canvas;
  },

  /** desenha um sprite de peça centrado em (x,y) */
  blit(ctx, kind, x, y, s) {
    const spr = this.sprite[kind];
    if (!spr) {return;}
    const d = SPRITE * (s || 1);
    ctx.drawImage(spr, x - d / 2, y - d / 2, d, d);
  },

  /* ------------------------------------------------------- geometria */
  toCell(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const s = CW / rect.width;
    const x = (clientX - rect.left) * s - OX;
    const y = (clientY - rect.top) * s - OY;
    if (x < 0 || y < 0 || x >= BOARD || y >= BOARD) {return null;}
    let c = Math.floor(x / SQ), r = Math.floor(y / SQ);
    if (this.flip) { r = 7 - r; c = 7 - c; }
    return { r, c };
  },
  centre(r, c) {
    const rr = this.flip ? 7 - r : r, cc = this.flip ? 7 - c : c;
    return { x: OX + cc * SQ + SQ / 2, y: OY + rr * SQ + SQ / 2 };
  },

  /* ---------------------------------------------------------- quadro */
  /** assinatura barata do que está na tela: só redesenha se algo mudou */
  signature(state) {
    const sel = state.selected ? state.selected.r + ',' + state.selected.c : '-';
    const lm = state.lastMove ? state.lastMove.from.r + ',' + state.lastMove.from.c +
               state.lastMove.path.length : '-';
    let pieces = 0;
    for (let i = 0; i < 64; i++) {pieces = (pieces * 31 + state.board[i]) | 0;}
    return pieces + '|' + state.turn + '|' + sel + '|' + state.targets.length + '|' + lm +
           '|' + state.trays.top.length + '|' + state.trays.bottom.length + '|' + this.flip;
  },

  draw(state, force) {
    if (!this.ready) {return;}
    const animating = !!state.anim || (state.flying && state.flying.length > 0);
    const sig = this.signature(state);
    if (!force && !animating && sig === this.sig) {return;}      // nada mudou: não gasta quadro
    this.sig = sig;

    const ctx = this.ctx;
    ctx.clearRect(0, 0, CW, CH);
    ctx.drawImage(this.layer.canvas, 0, 0, CW, CH);            // tudo que é fixo, de uma vez

    /* último lance */
    if (state.lastMove) {
      ctx.save();
      ctx.fillStyle = 'rgba(255,214,120,.20)';
      ctx.strokeStyle = 'rgba(255,224,150,.55)'; ctx.lineWidth = 2;
      for (const m of [state.lastMove.from, ...state.lastMove.path]) {
        const rr = this.flip ? 7 - m.r : m.r, cc = this.flip ? 7 - m.c : m.c;
        ctx.fillRect(OX + cc * SQ, OY + rr * SQ, SQ, SQ);
        ctx.strokeRect(OX + cc * SQ + 1, OY + rr * SQ + 1, SQ - 2, SQ - 2);
      }
      ctx.restore();
    }

    /* brilho da peça escolhida */
    if (state.selected) {
      const p = this.centre(state.selected.r, state.selected.c);
      ctx.drawImage(this.glow, p.x - 70, p.y - 70, 140, 140);
    }

    /* casas de destino */
    for (const d of state.targets || []) {
      const p = this.centre(d.r, d.c);
      ctx.save(); ctx.globalAlpha = .38;
      this.blit(ctx, state.turn === 1 ? W_MAN : B_MAN, p.x, p.y, .82);
      ctx.restore();
      ctx.beginPath(); ctx.arc(p.x, p.y, SQ * .17, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,236,180,.55)'; ctx.fill();
    }

    /* peças no tabuleiro */
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = state.board[r * 8 + c];
        if (p === EMPTY) {continue;}
        if (state.anim && state.anim.hide &&
            state.anim.hide.r === r && state.anim.hide.c === c) {continue;}
        const pos = this.centre(r, c);
        this.blit(ctx, p, pos.x, pos.y, 1);
      }
    }

    /* peça deslizando */
    if (state.anim && state.anim.piece) {this.blit(ctx, state.anim.piece, state.anim.x, state.anim.y, 1.06);}

    /* bandejas */
    for (const which of ['top', 'bottom']) {
      const list = (state.trays && state.trays[which]) || [];
      for (let i = 0; i < list.length; i++) {
        const s = traySlot(which, i);
        this.blit(ctx, list[i], s.x, s.y, .62);
        if (i >= 11 && i === list.length - 1) {
          ctx.save();
          ctx.fillStyle = '#f4e3b8';
          ctx.font = '700 15px Oswald, Arial, sans-serif';
          ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
          ctx.fillText('+' + (list.length - 11), s.x + 18, s.y);
          ctx.restore();
        }
      }
    }

    /* peças a caminho da bandeja */
    for (const f of state.flying || []) {
      ctx.save();
      ctx.globalAlpha = 0.4 + 0.6 * (1 - f.k * 0.35);
      this.blit(ctx, f.piece, f.x, f.y, 1 - 0.38 * f.k);
      ctx.restore();
    }
  }
};

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

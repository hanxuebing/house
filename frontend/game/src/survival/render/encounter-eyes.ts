export const EYES_WIDTH = 900;
export const EYES_HEIGHT = 250;

const ink = '#211913';
const pencil = '#654f3c';
const ease = (value: number) => {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
};

function line(ctx: CanvasRenderingContext2D, width: number, color: string, path: () => void) {
  ctx.beginPath();
  path();
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke();
}

function drawEye(ctx: CanvasRenderingContext2D, alarm: number, side: number) {
  const upper = 37 * alarm;
  const lower = 20 * alarm;
  const browLift = 24 * alarm;

  // The same corner positions anchor both lids as the eye opens.
  const upperLid = () => {
    ctx.moveTo(0, 4);
    ctx.bezierCurveTo(35, -13 - upper * .3, 62, -33 - upper, 114, -31 - upper);
    ctx.bezierCurveTo(162, -30 - upper, 203, -13 - upper * .55, 245, 9);
  };
  const lowerLid = () => {
    ctx.bezierCurveTo(209, 20 + lower * .55, 153, 34 + lower, 109, 29 + lower);
    ctx.bezierCurveTo(60, 27 + lower, 27, 14 + lower * .55, 0, 4);
  };

  line(ctx, 2, '#614938', () => {
    ctx.moveTo(17, -13);
    ctx.bezierCurveTo(67, -48 - upper, 155, -57 - upper, 216, -22 - upper * .55);
  });
  line(ctx, 1.25, '#8e6f51', () => {
    ctx.moveTo(28, 22);
    ctx.bezierCurveTo(85, 47 + lower, 170, 49 + lower, 226, 29 + lower * .4);
  });

  ctx.save();
  ctx.beginPath();
  upperLid();
  lowerLid();
  ctx.closePath();
  ctx.clip();
  const white = ctx.createLinearGradient(0, -65, 0, 55);
  white.addColorStop(0, '#c9b198');
  white.addColorStop(.42, '#f8ecd4');
  white.addColorStop(1, '#eadbc1');
  ctx.fillStyle = white;
  ctx.fillRect(-6, -75, 260, 140);

  const radius = 37 - 19 * alarm;
  const irisX = 137 - 12 * alarm + 3 * side;
  const irisY = 0 - 4 * alarm;
  const iris = ctx.createRadialGradient(irisX, irisY, radius * .22, irisX, irisY, radius);
  iris.addColorStop(0, '#251b16');
  iris.addColorStop(.65, '#8d6a4e');
  iris.addColorStop(1, '#38281d');
  ctx.fillStyle = iris;
  ctx.beginPath();
  ctx.arc(irisX, irisY, radius, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 52; i++) {
    const angle = i * Math.PI * 2 / 52;
    const inner = radius * (.47 + (i * 7 % 13) / 70);
    const outer = radius - (i * 5 % 7) * .4;
    line(ctx, .85, i % 3 ? '#493525' : '#b99267', () => {
      ctx.moveTo(irisX + Math.cos(angle) * inner, irisY + Math.sin(angle) * inner);
      ctx.lineTo(irisX + Math.cos(angle + .045) * outer, irisY + Math.sin(angle + .045) * outer);
    });
  }
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.arc(irisX, irisY, radius * .49, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff3da';
  ctx.beginPath();
  ctx.ellipse(irisX - side * 4 - 2, irisY - 6, 3 + (1 - alarm) * 2, 2.3, -.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.beginPath();
  upperLid();
  ctx.bezierCurveTo(201, -18 - upper * .6, 163, -39 - upper, 115, -39 - upper);
  ctx.bezierCurveTo(61, -42 - upper, 24, -21 - upper * .4, -7, 7);
  ctx.closePath();
  ctx.fillStyle = ink;
  ctx.fill();
  line(ctx, 2.6, ink, () => { ctx.moveTo(245, 9); lowerLid(); });
  line(ctx, 2, pencil, () => {
    ctx.moveTo(226, 5); ctx.quadraticCurveTo(235, 16, 245, 9);
  });

  // The outer edge of the brow feathers out in small, uneven brush strokes.
  ctx.save();
  ctx.translate(0, -browLift);
  ctx.beginPath();
  ctx.moveTo(-4, -28);
  ctx.bezierCurveTo(47, -88, 128, -92, 221, -64 - 10 * alarm);
  ctx.quadraticCurveTo(234, -59 - 9 * alarm, 238, -49 - 9 * alarm);
  ctx.bezierCurveTo(130, -69, 71, -77, -4, -28);
  ctx.fillStyle = ink;
  ctx.fill();
  for (let i = 0; i < 18; i++) {
    const x = 18 + i * 10;
    const y = -66 - Math.sin(i / 19 * Math.PI) * 14 + (i % 3) * 2;
    line(ctx, 1 + i % 2 * .6, pencil, () => {
      ctx.moveTo(x - 9, y + 11); ctx.quadraticCurveTo(x + 1, y - 3, x + 15, y - 6);
    });
  }
  ctx.restore();

  for (let i = 0; i < 31; i++) {
    const x = -13 + i * 8;
    const y = 28 + Math.sin(i / 31 * Math.PI) * (24 + lower * .8) + (i * 7 % 13);
    const length = 6 + (i * 13 % 19);
    line(ctx, .65 + i % 3 * .24, i % 3 ? '#775a43a8' : '#4b372bb8', () => {
      ctx.moveTo(x, y); ctx.lineTo(x - length * .45, y + length);
    });
    if (i % 3 === 0) line(ctx, .6, '#89694f', () => {
      ctx.moveTo(x - 12, y + 9); ctx.lineTo(x + 3, y + 15);
    });
  }
}

export function drawEncounterEyes(ctx: CanvasRenderingContext2D, progress: number, motion: boolean) {
  const alarm = motion ? ease((progress - .13) / .31) : .83;
  const exit = motion ? ease((progress - .86) / .14) : 0;
  ctx.clearRect(0, 0, EYES_WIDTH, EYES_HEIGHT);
  ctx.save();
  ctx.globalAlpha = motion ? ease(progress / .075) * (1 - exit) : 1;
  ctx.translate(EYES_WIDTH / 2, EYES_HEIGHT / 2);
  const push = motion ? 1 + alarm * .09 : 1;
  ctx.scale(push, push);
  ctx.translate(-EYES_WIDTH / 2, -EYES_HEIGHT / 2);

  ctx.beginPath();
  ctx.moveTo(15, 42);
  ctx.lineTo(882, 17);
  ctx.lineTo(900, 214);
  ctx.lineTo(6, 237);
  ctx.closePath();
  ctx.clip();
  const paper = ctx.createLinearGradient(0, 17, 0, 237);
  paper.addColorStop(0, '#634736');
  paper.addColorStop(.17, '#b39772');
  paper.addColorStop(.54, '#d0b38a');
  paper.addColorStop(.83, '#a88664');
  paper.addColorStop(1, '#554032');
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, EYES_WIDTH, EYES_HEIGHT);

  ctx.font = '10px monospace';
  ctx.fillStyle = '#3d291b32';
  const glyphs = '/:.-|';
  for (let i = 0; i < 260; i++) {
    const x = (i * 173) % EYES_WIDTH;
    const y = (i * 79) % EYES_HEIGHT;
    ctx.fillText(glyphs[i % glyphs.length], x, y);
  }

  for (const side of [1, -1]) {
    ctx.save();
    ctx.translate(side === 1 ? 115 : 791, side === 1 ? 142 : 134);
    ctx.scale(side, 1);
    ctx.lineCap = 'round';
    drawEye(ctx, alarm * (side === 1 ? 1 : .92), side);
    ctx.restore();
  }

  // Broken strokes describe the bridge and skin pulled between both brows.
  line(ctx, 2.2, '#503729', () => {
    ctx.moveTo(431, 75 - alarm * 11); ctx.quadraticCurveTo(419, 104, 425, 130);
    ctx.moveTo(423, 145); ctx.quadraticCurveTo(426, 176, 394, 225);
    ctx.moveTo(472, 91); ctx.quadraticCurveTo(482, 117, 475, 140);
    ctx.moveTo(476, 154); ctx.quadraticCurveTo(484, 195, 505, 221);
  });
  for (let i = 0; i < 19; i++) {
    const y = 155 + i * 4;
    line(ctx, .9, '#5d4435a8', () => {
      const spread = i * 1.2;
      ctx.moveTo(417 - spread, y); ctx.lineTo(399 - spread, y + 10);
      ctx.moveTo(486 + spread, y); ctx.lineTo(499 + spread, y + 8);
    });
  }

  // Hair and dry brush strokes at the edges keep the eye line in focus.
  for (const side of [1, -1]) {
    ctx.save();
    ctx.translate(side === 1 ? 0 : EYES_WIDTH, 0);
    ctx.scale(side, 1);
    for (let i = 0; i < 20; i++) {
      const x = i * 14;
      const end = 85 + (i * 17 % 31) - i * 2;
      line(ctx, 1.5 + (i * 7 % 6), i % 4 ? '#2b1f18cf' : '#75543b', () => {
        ctx.moveTo(x - 29, 12); ctx.quadraticCurveTo(x - 16, end * .7, x + 21, end);
      });
    }
    for (let i = 0; i < 17; i++) {
      const y = 54 + i * 10;
      line(ctx, (i % 4 === 0 ? 3 : .8) * (.65 + alarm), '#251a14c0', () => {
        ctx.moveTo(0, y);
        ctx.lineTo(49 + (i * 7 % 15) + alarm * 44, 142 + (y - 142) * .55);
      });
    }
    ctx.restore();
  }
  ctx.restore();
}

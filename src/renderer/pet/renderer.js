(function (root, factory) {
  const exported = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else {
    root.PetRenderer = exported;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function traceCloudPath(ctx, start, curves) {
    ctx.beginPath();
    ctx.moveTo(start[0], start[1]);
    for (let i = 0; i < curves.length; i++) {
      const c = curves[i];
      ctx.bezierCurveTo(c[0], c[1], c[2], c[3], c[4], c[5]);
    }
    ctx.closePath();
  }

  function traceRoundedRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  function traceTorsoPath(ctx, t) {
    const cx = t.x + t.w / 2;
    const right = t.x + t.w;
    const bottom = t.y + t.h;
    ctx.beginPath();
    ctx.moveTo(t.x + 8, t.y + 3);
    ctx.quadraticCurveTo(cx, t.y - 1, right - 8, t.y + 3);
    ctx.bezierCurveTo(right + 2, t.y + 9, right + 3, bottom - 10, right - 6, bottom - 2);
    ctx.quadraticCurveTo(right - 11, bottom + 1, cx + 6, bottom - 2);
    ctx.quadraticCurveTo(cx, bottom - 4, cx - 6, bottom - 2);
    ctx.quadraticCurveTo(t.x + 11, bottom + 1, t.x + 6, bottom - 2);
    ctx.bezierCurveTo(t.x - 3, bottom - 10, t.x - 2, t.y + 9, t.x + 8, t.y + 3);
    ctx.closePath();
  }

  function traceArmPath(ctx, side, bend = 1.0, len = 1.0) {
    const dir = side === 'left' ? -1 : 1;
    const L = 22.0 * len;
    const bow = 7.4 * bend;
    ctx.beginPath();
    // Rounded shoulder cap so waving/poking arms never show an exposed armpit corner
    ctx.moveTo(dir * -3.0, 2.0);
    ctx.quadraticCurveTo(0, -4.5, dir * 3.6, 1.5);
    ctx.bezierCurveTo(
      dir * (bow * 0.92),
      L * 0.25,
      dir * (bow * 1.16),
      L * 0.65,
      dir * (bow * 0.35),
      L * 0.94
    );
    ctx.bezierCurveTo(
      dir * (bow * 0.04),
      L * 1.06,
      dir * (-bow * 0.38),
      L * 1.00,
      dir * (-bow * 0.42),
      L * 0.72
    );
    ctx.bezierCurveTo(
      dir * (-bow * 0.42),
      L * 0.42,
      dir * (-bow * 0.35),
      L * 0.22,
      dir * -3.0,
      2.0
    );
    ctx.closePath();
  }

  function traceLegPath(ctx, side) {
    const dir = side === 'left' ? -1 : 1;
    // Pivot (0,0) is center of hip join; leg extends down ~13.2 ref units
    ctx.beginPath();
    ctx.moveTo(-7.2, -1.5);
    ctx.lineTo(7.2, -1.5);
    if (dir < 0) {
      // Inner right side of left leg runs nearly straight; outer left gently curves inward to boot
      ctx.bezierCurveTo(7.6, 5.5, 7.2, 11.2, 4.4, 12.6);
      ctx.quadraticCurveTo(-0.5, 13.8, -5.2, 12.4);
      ctx.bezierCurveTo(-8.2, 10.6, -8.5, 4.0, -7.2, -1.5);
    } else {
      ctx.bezierCurveTo(8.5, 4.0, 8.2, 10.6, 5.2, 12.4);
      ctx.quadraticCurveTo(0.5, 13.8, -4.4, 12.6);
      ctx.bezierCurveTo(-7.2, 11.2, -7.6, 5.5, -7.2, -1.5);
    }
    ctx.closePath();
  }

  function drawLeg(ctx, palette, leg, side, mode) {
    ctx.save();
    ctx.translate(leg.hx, leg.hy + leg.lift);
    ctx.rotate(leg.angle);
    ctx.scale(1, leg.scaleY);

    traceLegPath(ctx, side);

    if (mode === 'outline') {
      ctx.strokeStyle = palette.outline;
      ctx.lineWidth = 3.3;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
      return;
    }

    ctx.save();
    ctx.clip();

    // Vertical hip-to-boot fill + bright glossy toe gleam near lower outer tip
    const baseGrad = ctx.createLinearGradient(0, -1, 0, 13.5);
    baseGrad.addColorStop(0.0, palette.legTopShadow);
    baseGrad.addColorStop(0.32, palette.legMid);
    baseGrad.addColorStop(0.75, palette.legToeHighlight);
    baseGrad.addColorStop(1.0, palette.legSoleDark);
    ctx.fillStyle = baseGrad;
    ctx.fillRect(-10, -3, 20, 18);

    // Toe specular highlight spot seen in reference picture_of_pet.png
    const gleamX = side === 'left' ? -1.4 : 1.4;
    const toeGrad = ctx.createRadialGradient(gleamX, 8.6, 0.6, gleamX, 8.6, 6.2);
    toeGrad.addColorStop(0.0, '#b0ceff');
    toeGrad.addColorStop(0.45, palette.legToeHighlight);
    toeGrad.addColorStop(1.0, 'rgba(76, 119, 240, 0)');
    ctx.fillStyle = toeGrad;
    ctx.fillRect(-9, 3, 18, 11);

    // Subtle upper thigh cast shadow under torso overhang
    const hipShade = ctx.createLinearGradient(0, -1, 0, 5);
    hipShade.addColorStop(0, 'rgba(16, 26, 82, 0.52)');
    hipShade.addColorStop(1, 'rgba(16, 26, 82, 0)');
    ctx.fillStyle = hipShade;
    ctx.fillRect(-9, -2, 18, 7);

    ctx.restore();
    ctx.restore();
  }

  function drawArm(ctx, palette, arm, side, withOutline = true) {
    const dir = side === 'left' ? -1 : 1;
    ctx.save();
    ctx.translate(arm.sx, arm.sy);
    ctx.rotate(arm.angle);

    traceArmPath(ctx, side, arm.bend, arm.len);

    if (withOutline) {
      ctx.strokeStyle = palette.outline;
      ctx.lineWidth = 3.2;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }

    ctx.save();
    ctx.clip();

    const grad = ctx.createLinearGradient(dir * 9, 2, -dir * 4, 21);
    grad.addColorStop(0.0, palette.armHighlight);
    grad.addColorStop(0.42, palette.armMid);
    grad.addColorStop(1.0, palette.armShadow);
    ctx.fillStyle = grad;
    ctx.fillRect(-16, -4, 32, 30);

    // Outer shoulder-to-elbow curved highlight streak
    ctx.strokeStyle = 'rgba(154, 194, 255, 0.55)';
    ctx.lineWidth = 2.0;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(dir * 2.5, 2.5);
    ctx.quadraticCurveTo(dir * 7.2 * arm.bend, 11.0 * arm.len, dir * 3.8 * arm.bend, 18.0 * arm.len);
    ctx.stroke();

    ctx.restore();
    ctx.restore();
  }

  function drawTorso(ctx, palette, pose) {
    const t = pose.torso;
    const cx = t.x + t.w / 2;

    // 1) Legs outline + Torso outline merged seamlessly (no black cut line across thigh tops!)
    drawLeg(ctx, palette, pose.leftLeg, 'left', 'outline');
    drawLeg(ctx, palette, pose.rightLeg, 'right', 'outline');

    ctx.save();
    traceTorsoPath(ctx, t);
    ctx.strokeStyle = palette.outline;
    ctx.lineWidth = 3.2;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();

    // 2) Leg fills
    drawLeg(ctx, palette, pose.leftLeg, 'left', 'fill');
    drawLeg(ctx, palette, pose.rightLeg, 'right', 'fill');

    // 3) Torso shaded volumetric fill
    ctx.save();
    traceTorsoPath(ctx, t);
    ctx.clip();

    const bodyGrad = ctx.createRadialGradient(cx + 3, t.y + 15, 3, cx, t.y + 16, 28);
    bodyGrad.addColorStop(0.0, palette.torsoTopLight);
    bodyGrad.addColorStop(0.58, palette.torsoMid);
    bodyGrad.addColorStop(1.0, palette.torsoEdgeShadow);
    ctx.fillStyle = bodyGrad;
    ctx.fillRect(t.x - 4, t.y - 3, t.w + 8, t.h + 8);

    // Lower belly shading
    const lowerShade = ctx.createLinearGradient(0, t.y + t.h - 10, 0, t.y + t.h + 2);
    lowerShade.addColorStop(0, 'rgba(35, 59, 158, 0)');
    lowerShade.addColorStop(1, 'rgba(35, 59, 158, 0.52)');
    ctx.fillStyle = lowerShade;
    ctx.fillRect(t.x - 4, t.y + t.h - 10, t.w + 8, 12);

    // Deep curved neck cast shadow right under head chin
    const neckGrad = ctx.createLinearGradient(0, t.y - 1, 0, t.y + 10);
    neckGrad.addColorStop(0.0, palette.neckShadow);
    neckGrad.addColorStop(0.55, 'rgba(18, 32, 99, 0.45)');
    neckGrad.addColorStop(1.0, 'rgba(18, 32, 99, 0)');
    ctx.fillStyle = neckGrad;
    ctx.fillRect(t.x - 2, t.y - 2, t.w + 4, 12);

    ctx.restore();

    // 4) Crisp groin notch ink curve separating left and right leg
    ctx.save();
    ctx.strokeStyle = palette.outline;
    ctx.lineWidth = 1.65;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 5.2, t.y + t.h - 1.8);
    ctx.quadraticCurveTo(cx, t.y + t.h - 4.0, cx + 5.2, t.y + t.h - 1.8);
    ctx.stroke();
    ctx.restore();

    // 5) Crisp chest "> -" emblem (calibrated to reference picture_of_pet.png)
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const drawGlyph = (strokeColor, width) => {
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = width;
      ctx.beginPath();
      // ">" chevron
      ctx.moveTo(49.5, 93.8);
      ctx.lineTo(54.8, 97.6);
      ctx.lineTo(49.5, 101.4);
      // "-" horizontal dash
      ctx.moveTo(61.5, 98.0);
      ctx.lineTo(68.2, 98.0);
      ctx.stroke();
    };
    drawGlyph(palette.chestGlyphGlow, 3.2);
    drawGlyph(palette.chestGlyph, 2.0);
    ctx.restore();
  }

  function drawHeadAndVisor(ctx, palette, pose) {
    const h = pose.head;
    const pivotX = 52.5;
    const pivotY = 54.0;

    ctx.save();
    ctx.translate(pivotX + h.shiftX, pivotY + h.shiftY);
    ctx.rotate(h.tiltRad);
    ctx.translate(-pivotX, -pivotY);

    // 1) Cloud interior gradient & rim highlights clipped cleanly
    ctx.save();
    traceCloudPath(ctx, h.start, h.curves);
    ctx.clip();

    const cloudGrad = ctx.createRadialGradient(48, 28, 8, 52, 52, 62);
    cloudGrad.addColorStop(0.0, palette.cloudTopLight);
    cloudGrad.addColorStop(0.55, palette.cloudMid);
    cloudGrad.addColorStop(0.86, palette.cloudLowerMid);
    cloudGrad.addColorStop(1.0, palette.cloudDeepShadow);
    ctx.fillStyle = cloudGrad;
    ctx.fillRect(-4, -4, 115, 96);

    // Top luminous crest halo & feathered rim glow across upper scalloped lobes (zero stroke ends)
    const crestGrad = ctx.createLinearGradient(0, 0, 0, 26);
    crestGrad.addColorStop(0.0, 'rgba(164, 206, 255, 0.58)');
    crestGrad.addColorStop(0.45, 'rgba(130, 178, 255, 0.20)');
    crestGrad.addColorStop(1.0, 'rgba(113, 158, 250, 0)');
    ctx.fillStyle = crestGrad;
    ctx.fillRect(-2, -2, 110, 30);

    const rimAlphaGrad = ctx.createLinearGradient(0, 1, 0, 22);
    rimAlphaGrad.addColorStop(0.0, 'rgba(154, 198, 255, 0.52)');
    rimAlphaGrad.addColorStop(1.0, 'rgba(130, 174, 252, 0.08)');
    ctx.lineCap = 'round';
    for (let i = 0; i < h.rimStrokes.length; i++) {
      const r = h.rimStrokes[i];
      ctx.strokeStyle = rimAlphaGrad;
      ctx.lineWidth = r.width;
      ctx.beginPath();
      ctx.moveTo(r.start[0], r.start[1]);
      ctx.bezierCurveTo(r.cp1[0], r.cp1[1], r.cp2[0], r.cp2[1], r.end[0], r.end[1]);
      ctx.stroke();
    }

    // Subtle soft highlight puff on upper-left cheek lobe
    const cheekGlow = ctx.createRadialGradient(18, 36, 1, 20, 40, 18);
    cheekGlow.addColorStop(0.0, palette.cloudInnerLobeHighlight);
    cheekGlow.addColorStop(1.0, 'rgba(155, 194, 255, 0)');
    ctx.fillStyle = cheekGlow;
    ctx.fillRect(0, 18, 42, 42);

    // Subtle chin underside curvature shade
    const chinShade = ctx.createLinearGradient(0, 74, 0, 86);
    chinShade.addColorStop(0, 'rgba(29, 50, 145, 0)');
    chinShade.addColorStop(1, 'rgba(22, 38, 120, 0.58)');
    ctx.fillStyle = chinShade;
    ctx.fillRect(6, 74, 94, 14);

    ctx.restore();

    // 2) Soft top-to-bottom shaded cloud contour stroke (luminous sky blue on top rim, deep navy at bottom jaw)
    traceCloudPath(ctx, h.start, h.curves);
    const cloudOutlineGrad = ctx.createLinearGradient(0, 0, 0, 86);
    cloudOutlineGrad.addColorStop(0.0, '#446be0');
    cloudOutlineGrad.addColorStop(0.35, '#1e3282');
    cloudOutlineGrad.addColorStop(0.75, '#0b1238');
    cloudOutlineGrad.addColorStop(1.0, palette.outline);
    ctx.strokeStyle = cloudOutlineGrad;
    ctx.lineWidth = 1.45;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // 3) Rounded visor bezel & dark navy display screen
    const v = pose.visor;
    // Soft blue bottom bounce highlight just beneath visor rim
    ctx.save();
    traceRoundedRect(ctx, v.x + 1.5, v.y + 1.8, v.w - 3, v.h, v.r);
    ctx.strokeStyle = 'rgba(116, 162, 255, 0.56)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();

    ctx.save();
    traceRoundedRect(ctx, v.x, v.y, v.w, v.h, v.r);
    const vGrad = ctx.createLinearGradient(0, v.y, 0, v.y + v.h);
    vGrad.addColorStop(0.0, palette.visorTop);
    vGrad.addColorStop(0.45, palette.visorMid);
    vGrad.addColorStop(1.0, palette.visorBottom);
    ctx.fillStyle = vGrad;
    ctx.fill();

    ctx.strokeStyle = palette.visorBezel;
    ctx.lineWidth = 1.45;
    ctx.stroke();
    ctx.restore();

    // 4) Smooth glowing phosphor eyes clipped gently inside visor
    ctx.save();
    traceRoundedRect(ctx, v.x + 2, v.y + 2, v.w - 4, v.h - 4, Math.max(4, v.r - 2));
    ctx.clip();
    drawEyes(ctx, palette, pose.eyeMode, v);
    ctx.restore();

    ctx.restore();
  }

  function drawEyes(ctx, palette, mode, visor) {
    // Center eye paths around visor center (default idle center cx=59.5, cy=53.6)
    const ox = visor.cx - 59.5;
    const oy = visor.cy - 53.6;

    const strokeGlowPath = (traceFn, weight = 3.4) => {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = palette.eyeGlow;
      ctx.lineWidth = weight + 2.6;
      traceFn();
      ctx.stroke();

      ctx.strokeStyle = palette.eyeCyan;
      ctx.lineWidth = weight;
      traceFn();
      ctx.stroke();

      ctx.strokeStyle = palette.eyeCyanCore;
      ctx.lineWidth = Math.max(1.1, weight * 0.36);
      traceFn();
      ctx.stroke();
    };

    if (mode === 'blink') {
      strokeGlowPath(() => {
        ctx.beginPath();
        ctx.moveTo(41.5 + ox, 51.5 + oy);
        ctx.quadraticCurveTo(47.0 + ox, 56.2 + oy, 52.5 + ox, 51.5 + oy);
        ctx.moveTo(64.5 + ox, 51.5 + oy);
        ctx.quadraticCurveTo(70.0 + ox, 56.2 + oy, 75.5 + ox, 51.5 + oy);
      }, 3.1);
      return;
    }

    if (mode === 'celebrate') {
      strokeGlowPath(() => {
        ctx.beginPath();
        ctx.moveTo(40.5 + ox, 56.5 + oy);
        ctx.quadraticCurveTo(46.0 + ox, 47.2 + oy, 51.5 + ox, 56.5 + oy);
        ctx.moveTo(65.0 + ox, 56.5 + oy);
        ctx.quadraticCurveTo(70.5 + ox, 47.2 + oy, 76.0 + ox, 56.5 + oy);
      }, 3.2);
      return;
    }

    if (mode === 'focused') {
      strokeGlowPath(() => {
        ctx.beginPath();
        ctx.moveTo(41.5 + ox, 52.5 + oy);
        ctx.quadraticCurveTo(46.8 + ox, 55.5 + oy, 52.0 + ox, 52.5 + oy);
        ctx.moveTo(65.0 + ox, 52.5 + oy);
        ctx.quadraticCurveTo(70.3 + ox, 55.5 + oy, 75.5 + ox, 52.5 + oy);
      }, 3.0);
      return;
    }

    if (mode === 'poke') {
      strokeGlowPath(() => {
        ctx.beginPath();
        // Tight wince ">" and flat "-"
        ctx.moveTo(41.5 + ox, 48.0 + oy);
        ctx.lineTo(48.8 + ox, 53.0 + oy);
        ctx.lineTo(41.5 + ox, 58.0 + oy);
        ctx.moveTo(65.0 + ox, 54.5 + oy);
        ctx.lineTo(77.0 + ox, 54.5 + oy);
      }, 3.2);
      return;
    }

    if (mode === 'dizzy') {
      strokeGlowPath(() => {
        ctx.beginPath();
        ctx.moveTo(40.5 + ox, 52.5 + oy);
        ctx.lineTo(50.5 + ox, 52.5 + oy);
        ctx.moveTo(66.0 + ox, 48.5 + oy);
        ctx.bezierCurveTo(75.5 + ox, 48.0 + oy, 76.5 + ox, 58.5 + oy, 67.5 + ox, 57.8 + oy);
      }, 3.1);
      return;
    }

    if (mode === 'lookDown') {
      strokeGlowPath(() => {
        ctx.beginPath();
        ctx.moveTo(40.8 + ox, 46.8 + oy);
        ctx.lineTo(48.8 + ox, 52.8 + oy);
        ctx.lineTo(40.8 + ox, 58.8 + oy);
        ctx.moveTo(65.2 + ox, 57.6 + oy);
        ctx.quadraticCurveTo(71.5 + ox, 59.0 + oy, 77.2 + ox, 57.2 + oy);
      }, 3.4);
      return;
    }

    // Default 'wink' (hero picture_of_pet.png idle) or 'active'
    strokeGlowPath(() => {
      ctx.beginPath();
      // Left ">" chevron (calibrated to x=41..49, y=46..59)
      ctx.moveTo(41.2 + ox, 46.2 + oy);
      ctx.lineTo(49.0 + ox, 52.5 + oy);
      ctx.lineTo(41.2 + ox, 58.8 + oy);
      if (mode === 'active') {
        ctx.moveTo(65.0 + ox, 58.2 + oy);
        ctx.lineTo(76.5 + ox, 58.2 + oy);
      } else {
        // Gentle upward wink bar flick on right end matching reference pet
        ctx.moveTo(65.6 + ox, 57.6 + oy);
        ctx.quadraticCurveTo(71.5 + ox, 58.6 + oy, 76.8 + ox, 56.8 + oy);
      }
    }, 3.1);
  }

  function drawLaptop(ctx, palette, frame) {
    ctx.save();
    ctx.translate(42, 85);
    // Angled blue laptop matching working_animation_and_over_all_usage.mp4
    ctx.beginPath();
    ctx.moveTo(-2, 8);
    ctx.lineTo(28, 0);
    ctx.lineTo(35, 22);
    ctx.lineTo(4, 30);
    ctx.closePath();

    const grad = ctx.createLinearGradient(0, 0, 34, 28);
    grad.addColorStop(0.0, palette.laptopBackLight);
    grad.addColorStop(1.0, palette.laptopBackDark);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = palette.laptopOutline;
    ctx.lineWidth = 1.6;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Rim highlight
    ctx.strokeStyle = palette.laptopRim;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(0, 8.5);
    ctx.lineTo(27.5, 1.2);
    ctx.stroke();

    // Glowing ">" emblem on laptop lid
    ctx.strokeStyle = frame % 2 === 0 ? palette.laptopGlyph : palette.eyeCyan;
    ctx.lineWidth = 2.0;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(14.5, 10.5);
    ctx.lineTo(19.5, 14.0);
    ctx.lineTo(15.2, 18.2);
    ctx.stroke();

    ctx.restore();
  }

  function drawSpark(ctx, palette, frame) {
    ctx.save();
    ctx.translate(18, 22);
    ctx.rotate(frame % 2 === 0 ? -0.15 : 0.08);
    ctx.beginPath();
    ctx.moveTo(2, -10);
    ctx.lineTo(8, -10);
    ctx.lineTo(4, -2);
    ctx.lineTo(10, -2);
    ctx.lineTo(0, 11);
    ctx.lineTo(2, 2);
    ctx.lineTo(-3, 2);
    ctx.closePath();

    ctx.fillStyle = palette.sparkBright;
    ctx.fill();
    ctx.strokeStyle = palette.sparkOutline;
    ctx.lineWidth = 1.4;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }

  function drawPuff(ctx, palette, kind, frame) {
    const cx = kind === 'topLeft' ? 12 : 12;
    const cy = kind === 'topLeft' ? 16 : 114;
    const scale = frame % 2 === 0 ? 1.0 : 0.78;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.fillStyle = palette.puffWhite;
    ctx.beginPath();
    ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
    ctx.arc(4.8, -1.5, 3.0, 0, Math.PI * 2);
    ctx.arc(-4.2, 1.0, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  class PetCanvasRenderer {
    constructor(canvas, stateMachine, deps = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.stateMachine = stateMachine;
      this.palette =
        deps.palette ||
        (globalThis.PetPalette && globalThis.PetPalette.PALETTE) ||
        (typeof require === 'function' ? require('./palette').PALETTE : null);
      this.sprites =
        deps.sprites ||
        globalThis.PetSprites ||
        (typeof require === 'function' ? require('./sprites') : null);
      this.dpr = 1;
      this.rafId = null;

      this.logicalW = this.sprites.STAGE_W;
      this.logicalH = this.sprites.STAGE_H;
      this._resize();
    }

    _resize() {
      const nextDpr = Math.max(1, Math.min(3, globalThis.devicePixelRatio || 1));
      const targetW = Math.round(this.logicalW * nextDpr);
      const targetH = Math.round(this.logicalH * nextDpr);
      if (
        this.dpr !== nextDpr ||
        this.canvas.width !== targetW ||
        this.canvas.height !== targetH
      ) {
        this.dpr = nextDpr;
        this.canvas.width = targetW;
        this.canvas.height = targetH;
        if (this.canvas.style) {
          this.canvas.style.width = `${this.logicalW}px`;
          this.canvas.style.height = `${this.logicalH}px`;
        }
      }
    }

    start() {
      if (this.rafId !== null) return;
      const tick = () => {
        this.renderFrame(Date.now());
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }

    stop() {
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    }

    renderFrame(now = Date.now()) {
      this._resize();
      const snap = this.stateMachine.step(now);
      const pose = this.sprites.solvePose({
        state: snap.state,
        frame: snap.frame,
        stateElapsedMs: snap.stateElapsedMs,
        hoverElapsedMs: snap.hoverElapsedMs,
        isBlinking: snap.isBlinking,
        headOffsetY: snap.headOffsetY,
        facing: snap.facing
      });

      const ctx = this.ctx;
      const palette = this.palette;

      ctx.save();
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.imageSmoothingEnabled = true;
      if ('imageSmoothingQuality' in ctx) {
        ctx.imageSmoothingQuality = 'high';
      }
      ctx.clearRect(0, 0, this.logicalW, this.logicalH);

      // Transform into calibrated 105x144 reference space at clean 0.83 stage scale
      ctx.translate(pose.offsetX, pose.offsetY);
      ctx.scale(pose.modelScale, pose.modelScale);

      // 1) Compact ground oval shadow matching picture_of_pet.png
      const sh = pose.shadow;
      ctx.fillStyle = palette.shadowFill;
      ctx.beginPath();
      ctx.ellipse(sh.cx, sh.cy, sh.rx, sh.ry, 0, 0, Math.PI * 2);
      ctx.fill();

      // 2) Pet body shifted cleanly by vertical bobbing, crouch/jump arc, squash-stretch, and tilt
      ctx.save();
      ctx.translate(pose.bodyShiftX, pose.bodyShiftY);
      if (pose.bodyTiltRad || pose.bodyScaleX !== 1 || pose.bodyScaleY !== 1) {
        const pivotX = 53.5;
        const pivotY = 118.0;
        ctx.translate(pivotX, pivotY);
        if (pose.bodyTiltRad) ctx.rotate(pose.bodyTiltRad);
        if (pose.bodyScaleX !== 1 || pose.bodyScaleY !== 1) {
          ctx.scale(pose.bodyScaleX, pose.bodyScaleY);
        }
        ctx.translate(-pivotX, -pivotY);
      }

      drawTorso(ctx, palette, pose);

      if (!pose.leftArm.raiseFront) drawArm(ctx, palette, pose.leftArm, 'left', true);
      if (!pose.rightArm.raiseFront) drawArm(ctx, palette, pose.rightArm, 'right', true);

      drawHeadAndVisor(ctx, palette, pose);

      if (pose.prop === 'laptop') {
        drawLaptop(ctx, palette, pose.frame);
      }
      if (pose.leftArm.raiseFront) drawArm(ctx, palette, pose.leftArm, 'left', true);
      if (pose.rightArm.raiseFront) drawArm(ctx, palette, pose.rightArm, 'right', true);

      if (pose.prop === 'spark') {
        drawSpark(ctx, palette, pose.sparkFrame);
      } else if (pose.prop === 'puffTop' || pose.prop === 'puffTrail') {
        drawPuff(ctx, palette, pose.prop === 'puffTop' ? 'topLeft' : 'trail', pose.frame);
      }

      ctx.restore();
      ctx.restore();
      return snap;
    }
  }

  return {
    PetCanvasRenderer,
    traceCloudPath,
    traceRoundedRect,
    traceTorsoPath,
    traceArmPath,
    traceLegPath
  };
});

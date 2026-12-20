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

  function traceVisorPath(ctx, v) {
    const sk = v.skew || 0;
    if (sk <= 0.01) {
      traceRoundedRect(ctx, v.x, v.y, v.w, v.h, v.r);
      return;
    }
    // Smooth 3D foreshortened visor for 3/4 left-down typing pose (no ctx.transform for fakeCtx safety).
    // Right edge stays straight vertical while bottom-left curves inward with cheek contour.
    const r = Math.min(v.r, v.w / 2, v.h / 2);
    const left = v.x;
    const right = v.x + v.w;
    const top = v.y;
    const bottom = v.y + v.h;
    const blInset = 7.4 * sk;
    const tlInset = 2.0 * sk;
    ctx.beginPath();
    ctx.moveTo(left + tlInset + r, top);
    ctx.lineTo(right - r, top);
    ctx.quadraticCurveTo(right, top, right, top + r);
    ctx.lineTo(right, bottom - r);
    ctx.quadraticCurveTo(right, bottom, right - r, bottom);
    ctx.lineTo(left + blInset + r * 1.05, bottom);
    ctx.bezierCurveTo(
      left + blInset - 0.8 * sk,
      bottom,
      left - 0.6 * sk,
      bottom - r * 0.55,
      left + tlInset - 0.2 * sk,
      top + r * 1.35
    );
    ctx.quadraticCurveTo(left + tlInset, top, left + tlInset + r, top);
    ctx.closePath();
  }

  function traceTorsoPath(ctx, t) {
    const cx = t.x + t.w / 2;
    const right = t.x + t.w;
    const bottom = t.y + t.h;
    ctx.beginPath();
    ctx.moveTo(t.x + 6.0, t.y + 2.8);
    ctx.quadraticCurveTo(cx, t.y - 0.8, right - 5.5, t.y + 2.8);
    // Right chest curving cleanly down into the rounded 3/4 belly pouch
    ctx.bezierCurveTo(right + 1.4, t.y + 9.0, right + 1.2, bottom - 7.0, right - 4.2, bottom - 2.4);
    // Single smooth belly-over-thigh crease on right half meeting center groin dip
    ctx.bezierCurveTo(right - 10.0, bottom + 1.4, cx + 1.8, bottom + 1.5, cx - 3.6, bottom - 0.4);
    // Clean single curved hip separation fold arcing smoothly over left thigh
    ctx.quadraticCurveTo(t.x + 8.5, bottom - 2.4, t.x + 2.6, bottom - 1.6);
    // Left flank rising smoothly back under neck
    ctx.bezierCurveTo(t.x - 1.0, bottom - 6.5, t.x - 0.8, t.y + 9.0, t.x + 6.0, t.y + 2.8);
    ctx.closePath();
  }

  function traceArmPath(ctx, side, bend = 1.0, len = 1.0) {
    const dir = side === 'left' ? -1 : 1;
    const L = 23.6 * len;
    const bow = 8.9 * bend;
    ctx.beginPath();
    // Slender upper shoulder under chin, flaring gently into a plump mitten/paw lobe
    ctx.moveTo(dir * -2.2, 1.0);
    ctx.quadraticCurveTo(dir * 0.6, -1.6, dir * 3.4, 1.0);
    // Outer forearm swelling cleanly toward rounded hand/paw curve
    ctx.bezierCurveTo(
      dir * (bow * 0.78),
      L * 0.24,
      dir * (bow * 1.18),
      L * 0.64,
      dir * (bow * 0.56),
      L * 0.92
    );
    // Broad rounded paw bottom curving cleanly inward to subtle inner-thumb contour
    ctx.bezierCurveTo(
      dir * (bow * 0.16),
      L * 1.06,
      dir * (-bow * 0.52),
      L * 1.04,
      dir * (-bow * 0.58),
      L * 0.78
    );
    // Smooth wrist tuck up chest-facing inner edge
    ctx.bezierCurveTo(
      dir * (-bow * 0.44),
      L * 0.58,
      dir * (-bow * 0.36),
      L * 0.28,
      dir * -2.2,
      1.0
    );
    ctx.closePath();
  }

  function traceLegPath(ctx, side, kneeBend = 0) {
    const dir = side === 'left' ? -1 : 1;
    // Pivot (0,0) sits under torso hip fold; extends ~13.8 ref units to a contoured lob-like paw sole
    if (Math.abs(kneeBend) >= 0.02) {
      // Plump, cushioned bent-knee bean/lob silhouette facing canonical +X (mirrored via flipX for left).
      // Preserves full leg thickness (~10-12 ref units) from hip down to a broad rounded paw sole.
      const k = clampVal(kneeBend, -0.5, 0.9);
      const kneeOut = 3.2 * k;
      const footBack = 2.6 * k;
      const soleY = 14.0 - 0.8 * Math.abs(k);
      ctx.beginPath();
      ctx.moveTo(-6.2, -2.2);
      ctx.lineTo(5.8, -1.8);
      // Full plush front thigh curving gently outward into a broad rounded knee
      ctx.bezierCurveTo(7.4 + kneeOut * 0.55, 2.8, 7.8 + kneeOut, 7.8, 5.2 + kneeOut * 0.35 - footBack * 0.2, 11.4);
      // Broad cushioned rounded paw sole (never pinched!)
      ctx.quadraticCurveTo(1.2 - footBack * 0.55, soleY + 1.1, -3.8 - footBack * 0.75, soleY - 0.1);
      // Full plump heel rising cleanly behind calf back to torso hip crease
      ctx.bezierCurveTo(-7.2 - footBack * 0.75, 11.2, -7.8 - footBack * 0.25, 5.0, -6.2, -2.2);
      ctx.closePath();
      return;
    }

    ctx.beginPath();
    if (dir < 0) {
      ctx.moveTo(-6.4, -2.2);
      ctx.lineTo(5.6, -1.4);
      // Inner calf subtle lobe belly -> smoothly tucked bottom inner foot corner
      ctx.bezierCurveTo(7.4, 3.8, 7.6, 9.8, 4.2, 12.8);
      // Cushioned softly rounded sole
      ctx.quadraticCurveTo(-0.2, 14.0, -4.4, 12.7);
      // Outer thigh contour -> rounded heel corner
      ctx.bezierCurveTo(-6.8, 10.2, -7.2, 3.8, -6.4, -2.2);
    } else {
      ctx.moveTo(-5.8, -1.6);
      ctx.lineTo(6.2, -2.2);
      // Outer thigh contour -> rounded heel corner
      ctx.bezierCurveTo(7.2, 3.8, 6.8, 10.2, 4.4, 12.7);
      // Cushioned softly rounded sole
      ctx.quadraticCurveTo(0.2, 14.0, -4.2, 12.8);
      // Inner calf subtle lobe curve ascending behind right belly crease
      ctx.bezierCurveTo(-7.6, 9.8, -7.4, 3.8, -5.8, -1.6);
    }
    ctx.closePath();
  }

  function clampVal(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function drawLeg(ctx, palette, leg, side, mode) {
    const kneeBend = leg.kneeBend || 0;
    const depthShade = leg.depthShade || 0;
    const isBack = depthShade > 0.05;
    ctx.save();
    ctx.translate(leg.hx, leg.hy + leg.lift);
    ctx.rotate(leg.angle);
    ctx.scale(leg.scaleX || 1, leg.scaleY || 1);

    traceLegPath(ctx, side, kneeBend);

    if (mode === 'outline') {
      ctx.strokeStyle = palette.outline;
      ctx.lineWidth = 3.0;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
      return;
    }

    ctx.save();
    ctx.clip();

    // Vertical hip-to-sole volumetric fill; trailing back leg uses darker cobalt occlusion tokens
    const baseGrad = ctx.createLinearGradient(0, -2.5, 0, 14.0);
    if (isBack) {
      baseGrad.addColorStop(0.0, palette.legBackTopShadow || palette.legTopShadow);
      baseGrad.addColorStop(0.32, palette.legBackMid || palette.legMid);
      baseGrad.addColorStop(0.76, palette.legBackHighlight || palette.legMid);
      baseGrad.addColorStop(1.0, palette.legBackSoleDark || palette.legSoleDark);
    } else {
      baseGrad.addColorStop(0.0, palette.legTopShadow);
      baseGrad.addColorStop(0.30, palette.legMid);
      baseGrad.addColorStop(0.76, palette.legToeHighlight);
      baseGrad.addColorStop(1.0, palette.legSoleDark);
    }
    ctx.fillStyle = baseGrad;
    ctx.fillRect(-16, -4, 34, 22);

    // Subtle vertical shin-to-knee sheen along center-front leg (dimmed smoothly on trailing leg)
    const gleamX = (side === 'left' ? 0.6 : 0.4) + kneeBend * 3.0;
    const shinAlpha = isBack ? Math.max(0.18, 0.56 - depthShade * 0.72) : 0.64;
    const shinGrad = ctx.createRadialGradient(gleamX, 6.8, 0.8, gleamX, 6.8, 7.2);
    shinGrad.addColorStop(0.0, `rgba(126, 168, 253, ${shinAlpha.toFixed(2)})`);
    shinGrad.addColorStop(0.55, `rgba(107, 150, 251, ${(shinAlpha * 0.40).toFixed(2)})`);
    shinGrad.addColorStop(1.0, 'rgba(76, 119, 240, 0)');
    ctx.fillStyle = shinGrad;
    ctx.fillRect(-14, 0, 30, 14);

    if (depthShade > 0.02) {
      ctx.fillStyle = `rgba(9, 15, 48, ${(Math.min(0.45, depthShade * 0.52)).toFixed(2)})`;
      ctx.fillRect(-16, -4, 34, 22);
    }

    // Crisp cast shadow right beneath curved hip fold
    const hipShade = ctx.createLinearGradient(0, -2.5, 0, 4.2);
    hipShade.addColorStop(0.0, 'rgba(11, 18, 54, 0.78)');
    hipShade.addColorStop(0.55, 'rgba(18, 30, 90, 0.28)');
    hipShade.addColorStop(1.0, 'rgba(18, 30, 90, 0)');
    ctx.fillStyle = hipShade;
    ctx.fillRect(-14, -3, 30, 7.5);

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
      ctx.lineWidth = 3.0;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }

    ctx.save();
    ctx.clip();

    const grad = ctx.createLinearGradient(dir * 8, 2, -dir * 4.5, 22);
    grad.addColorStop(0.0, palette.armHighlight);
    grad.addColorStop(0.46, palette.armMid);
    grad.addColorStop(1.0, palette.armShadow);
    ctx.fillStyle = grad;
    ctx.fillRect(-16, -4, 32, 32);

    // Broad soft satin highlight across outer forearm (velvety plush feel, no marble hotspot)
    const pawGlow = ctx.createRadialGradient(
      dir * 3.0 * arm.bend,
      11.5 * arm.len,
      2.0,
      dir * 2.2 * arm.bend,
      12.4 * arm.len,
      13.5
    );
    pawGlow.addColorStop(0.0, 'rgba(146, 188, 255, 0.34)');
    pawGlow.addColorStop(0.55, 'rgba(116, 157, 251, 0.14)');
    pawGlow.addColorStop(1.0, 'rgba(75, 116, 239, 0)');
    ctx.fillStyle = pawGlow;
    ctx.fillRect(-16, -2, 32, 30);

    // Rich dark inner-wrist & lower-paw rim shadow along chest seam
    const seamShade = ctx.createLinearGradient(-dir * 5.0, 0, dir * 2.2, 0);
    seamShade.addColorStop(0.0, 'rgba(9, 14, 43, 0.58)');
    seamShade.addColorStop(1.0, 'rgba(9, 14, 43, 0)');
    ctx.fillStyle = seamShade;
    ctx.fillRect(-14, 0, 28, 26);

    const tipShade = ctx.createLinearGradient(0, 17 * arm.len, 0, 25 * arm.len);
    tipShade.addColorStop(0.0, 'rgba(13, 23, 77, 0)');
    tipShade.addColorStop(1.0, 'rgba(13, 23, 77, 0.48)');
    ctx.fillStyle = tipShade;
    ctx.fillRect(-14, 14, 28, 16);

    ctx.restore();
    ctx.restore();
  }

  function drawTorso(ctx, palette, pose) {
    const t = pose.torso;
    const cx = t.x + t.w / 2;
    const right = t.x + t.w;
    const bottom = t.y + t.h;

    // 1) Depth-sort legs so the foreground leg's dark ink outline crisply slices across the rear leg on cross-steps
    const legs = [
      { leg: pose.leftLeg, side: 'left', order: pose.leftLeg.zOrder === 'front' ? 1 : 0 },
      { leg: pose.rightLeg, side: 'right', order: pose.rightLeg.zOrder === 'front' ? 1 : 0 }
    ].sort((a, b) => a.order - b.order);

    for (let i = 0; i < legs.length; i++) {
      drawLeg(ctx, palette, legs[i].leg, legs[i].side, 'outline');
      drawLeg(ctx, palette, legs[i].leg, legs[i].side, 'fill');
    }

    // 2) Torso outline (forms the single clean continuous belly/hip crease above both legs)
    ctx.save();
    traceTorsoPath(ctx, t);
    ctx.strokeStyle = palette.outline;
    ctx.lineWidth = 2.8;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();

    // 3) Torso volumetric shading & lower belly pouch rim light
    ctx.save();
    traceTorsoPath(ctx, t);
    ctx.clip();

    const bodyGrad = ctx.createRadialGradient(cx + 3.5, t.y + 12.5, 2.5, cx, t.y + 14.5, 25.5);
    bodyGrad.addColorStop(0.0, palette.torsoTopLight);
    bodyGrad.addColorStop(0.52, palette.torsoMid);
    bodyGrad.addColorStop(0.84, palette.torsoEdgeShadow);
    bodyGrad.addColorStop(1.0, palette.torsoBottomDark);
    ctx.fillStyle = bodyGrad;
    ctx.fillRect(t.x - 4, t.y - 3, t.w + 8, t.h + 8);

    // Sculpted side-wall depth darkening left & right torso flanks next to arms
    const sideVignette = ctx.createLinearGradient(t.x, 0, right, 0);
    sideVignette.addColorStop(0.0, 'rgba(13, 23, 77, 0.52)');
    sideVignette.addColorStop(0.22, 'rgba(13, 23, 77, 0)');
    sideVignette.addColorStop(0.78, 'rgba(13, 23, 77, 0)');
    sideVignette.addColorStop(1.0, 'rgba(13, 23, 77, 0.44)');
    ctx.fillStyle = sideVignette;
    ctx.fillRect(t.x - 2, t.y - 2, t.w + 4, t.h + 6);

    // Soft lower-belly highlight just above hip separation creases
    const bellyGlow = ctx.createRadialGradient(cx + 2, bottom - 5.2, 2.0, cx + 1, bottom - 5.8, 15.0);
    bellyGlow.addColorStop(0.0, 'rgba(126, 172, 255, 0.28)');
    bellyGlow.addColorStop(1.0, 'rgba(76, 118, 242, 0)');
    ctx.fillStyle = bellyGlow;
    ctx.fillRect(t.x, bottom - 15, t.w, 16);

    // Subtle dark crease gradient along bottom lap edge
    const lowerShade = ctx.createLinearGradient(0, bottom - 6, 0, bottom + 2);
    lowerShade.addColorStop(0, 'rgba(13, 23, 77, 0)');
    lowerShade.addColorStop(1, 'rgba(13, 23, 77, 0.58)');
    ctx.fillStyle = lowerShade;
    ctx.fillRect(t.x - 4, bottom - 6, t.w + 8, 9);

    // Deep curved neck cast shadow right under head chin
    const neckGrad = ctx.createLinearGradient(0, t.y - 1, 0, t.y + 9.5);
    neckGrad.addColorStop(0.0, palette.neckShadow);
    neckGrad.addColorStop(0.50, 'rgba(13, 23, 77, 0.52)');
    neckGrad.addColorStop(1.0, 'rgba(13, 23, 77, 0)');
    ctx.fillStyle = neckGrad;
    ctx.fillRect(t.x - 2, t.y - 2, t.w + 4, 11);

    ctx.restore();

    // 4) Single subtle inner-crease accent along the right 3/4 belly-over-thigh curve
    ctx.save();
    ctx.strokeStyle = palette.hipCreaseDark || palette.outline;
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    ctx.moveTo(cx - 3.6, bottom - 0.4);
    ctx.bezierCurveTo(cx + 1.8, bottom + 1.5, right - 10.0, bottom + 1.4, right - 4.2, bottom - 2.4);
    ctx.stroke();
    ctx.restore();

    // 5) Crisp chest "> -" emblem (centered cleanly on chest)
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const drawGlyph = (strokeColor, width) => {
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = width;
      ctx.beginPath();
      // ">" chevron
      ctx.moveTo(49.2, 91.6);
      ctx.lineTo(54.4, 95.4);
      ctx.lineTo(49.2, 99.2);
      // "-" horizontal dash
      ctx.moveTo(61.2, 95.8);
      ctx.lineTo(67.8, 95.8);
      ctx.stroke();
    };
    drawGlyph(palette.chestGlyphGlow, 3.2);
    drawGlyph(palette.chestGlyph, 2.0);
    ctx.restore();
  }

  function paintCloudLobeVolumes(ctx, h) {
    const puffs = h.puffHighlights || [];
    for (let i = 0; i < puffs.length; i++) {
      const p = puffs[i];
      const g = ctx.createRadialGradient(p.cx, p.cy, 1.2, p.cx, p.cy + 1.5, p.rx);
      g.addColorStop(0.0, p.inner);
      g.addColorStop(0.52, p.mid);
      g.addColorStop(1.0, 'rgba(82, 124, 245, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(p.cx - p.rx, p.cy - p.rx, p.rx * 2, p.rx * 2 + 2);
    }

    const valleys = h.valleyShadows || [];
    for (let i = 0; i < valleys.length; i++) {
      const s = valleys[i];
      const g = ctx.createRadialGradient(s.cx, s.cy, 0.8, s.cx, s.cy, s.rx);
      g.addColorStop(0.0, s.color);
      g.addColorStop(1.0, 'rgba(24, 42, 138, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(s.cx - s.rx, s.cy - s.rx, s.rx * 2, s.rx * 2);
    }
  }

  function strokeCloudCreases(ctx, h) {
    const creases = h.creaseStrokes || [];
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < creases.length; i++) {
      const c = creases[i];
      const g = ctx.createLinearGradient(c.start[0], c.start[1], c.end[0], c.end[1]);
      g.addColorStop(0.0, `rgba(11, 20, 68, ${c.alpha})`);
      g.addColorStop(0.55, `rgba(24, 42, 138, ${(c.alpha * 0.48).toFixed(2)})`);
      g.addColorStop(1.0, 'rgba(38, 64, 178, 0)');
      ctx.strokeStyle = g;
      ctx.lineWidth = c.width;
      ctx.beginPath();
      ctx.moveTo(c.start[0], c.start[1]);
      ctx.bezierCurveTo(c.cp1[0], c.cp1[1], c.cp2[0], c.cp2[1], c.end[0], c.end[1]);
      ctx.stroke();
    }
  }

  function drawHeadAndVisor(ctx, palette, pose) {
    const h = pose.head;
    const v = pose.visor;
    const pivotX = 52.5;
    const pivotY = 54.0;

    ctx.save();
    ctx.translate(pivotX + h.shiftX, pivotY + h.shiftY);
    ctx.rotate(h.tiltRad);
    if ((h.scaleX && h.scaleX !== 1) || (h.scaleY && h.scaleY !== 1)) {
      ctx.scale(h.scaleX || 1, h.scaleY || 1);
    }
    ctx.translate(-pivotX, -pivotY);

    // 1) Cloud interior multi-lobe 3D volumes, recessed valleys & internal creases clipped cleanly
    ctx.save();
    traceCloudPath(ctx, h.start, h.curves);
    ctx.clip();

    const sk = v.skew || 0;
    const cloudGrad = ctx.createRadialGradient(48 + 7 * sk, 30, 8, 52 + 4 * sk, 52, 60);
    cloudGrad.addColorStop(0.0, palette.cloudTopLight);
    cloudGrad.addColorStop(0.48, palette.cloudMid);
    cloudGrad.addColorStop(0.82, palette.cloudLowerMid);
    cloudGrad.addColorStop(1.0, palette.cloudDeepShadow);
    ctx.fillStyle = cloudGrad;
    ctx.fillRect(-4, -4, 115, 96);

    // Sculpted per-lobe 3D pillow highlights & recessed valley shadows
    paintCloudLobeVolumes(ctx, h);

    // Soft feathered satin crest rim catchlight hugging upper domes (never sharp white tube)
    const rimAlphaGrad = ctx.createLinearGradient(0, 0, 0, 28);
    rimAlphaGrad.addColorStop(0.0, 'rgba(154, 196, 255, 0.40)');
    rimAlphaGrad.addColorStop(1.0, 'rgba(122, 168, 252, 0.06)');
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

    // Gentle recessed visor pocket shadow & chin underside curvature shade (deeper on right rim when turned left)
    ctx.save();
    traceVisorPath(ctx, { x: v.x - 1.2, y: v.y - 1.2, w: v.w + 2.4, h: v.h + 2.4, r: v.r + 1.2, skew: v.skew });
    ctx.strokeStyle = `rgba(10, 18, 66, ${(0.28 + 0.12 * sk).toFixed(2)})`;
    ctx.lineWidth = 2.6 + 0.6 * sk;
    ctx.stroke();
    ctx.restore();

    const chinShade = ctx.createLinearGradient(0, 72, 0, 86);
    chinShade.addColorStop(0, 'rgba(21, 39, 120, 0)');
    chinShade.addColorStop(1, 'rgba(15, 28, 92, 0.58)');
    ctx.fillStyle = chinShade;
    ctx.fillRect(6, 72, 94, 15);

    // Crisp feathered internal surface separation creases between cloud lobes
    strokeCloudCreases(ctx, h);

    ctx.restore();

    // 2) Crisp depth-varied cloud contour outline (distinct dark-cobalt crest -> deep ink cheeks/chin)
    traceCloudPath(ctx, h.start, h.curves);
    const cloudOutlineGrad = ctx.createLinearGradient(0, 0, 0, 86);
    cloudOutlineGrad.addColorStop(0.0, palette.cloudCrestStroke);
    cloudOutlineGrad.addColorStop(0.32, palette.cloudSideStroke);
    cloudOutlineGrad.addColorStop(0.72, palette.outline);
    cloudOutlineGrad.addColorStop(1.0, palette.outline);
    ctx.strokeStyle = cloudOutlineGrad;
    ctx.lineWidth = 1.95;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // 3) Soft lower-chin bezel catchlight & rounded dark navy visor display screen
    ctx.save();
    traceVisorPath(ctx, { x: v.x + 1.5, y: v.y + 1.8, w: v.w - 3, h: v.h, r: v.r, skew: v.skew });
    ctx.strokeStyle = 'rgba(116, 162, 255, 0.48)';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.restore();

    ctx.save();
    traceVisorPath(ctx, v);
    const vGrad = ctx.createLinearGradient(0, v.y, 0, v.y + v.h);
    vGrad.addColorStop(0.0, palette.visorTop);
    vGrad.addColorStop(0.45, palette.visorMid);
    vGrad.addColorStop(1.0, palette.visorBottom);
    ctx.fillStyle = vGrad;
    ctx.fill();

    ctx.strokeStyle = palette.visorBezel;
    ctx.lineWidth = 1.9;
    ctx.stroke();
    ctx.restore();

    // 4) Smooth glowing phosphor eyes clipped gently inside visor
    ctx.save();
    traceVisorPath(ctx, { x: v.x + 2, y: v.y + 2, w: v.w - 4, h: v.h - 4, r: Math.max(4, v.r - 2), skew: v.skew });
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
      const sx = Math.min(1, visor.w / 59.0);
      strokeGlowPath(() => {
        ctx.beginPath();
        ctx.moveTo(visor.cx + (-18.0 * sx), visor.cy - 2.1);
        ctx.quadraticCurveTo(visor.cx + (-12.5 * sx), visor.cy + 2.6, visor.cx + (-7.0 * sx), visor.cy - 2.1);
        ctx.moveTo(visor.cx + (5.0 * sx), visor.cy - 2.1);
        ctx.quadraticCurveTo(visor.cx + (10.5 * sx), visor.cy + 2.6, visor.cx + (16.0 * sx), visor.cy - 2.1);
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

    if (mode === 'duckLook') {
      // Phase 1 typing anticipation (00:02.167-00:02.417): compressed ">" and flat "_" peering down
      const vScale = Math.max(0.45, Math.min(1.0, visor.h / 40.6));
      strokeGlowPath(() => {
        ctx.beginPath();
        ctx.moveTo(visor.cx - 17.8, visor.cy - 5.6 * vScale);
        ctx.lineTo(visor.cx - 10.6, visor.cy + 0.4 * vScale);
        ctx.lineTo(visor.cx - 17.8, visor.cy + 6.4 * vScale);
        ctx.moveTo(visor.cx + 5.2, visor.cy + 4.4 * vScale);
        ctx.lineTo(visor.cx + 17.0, visor.cy + 4.4 * vScale);
      }, 2.9);
      return;
    }

    if (mode === 'typingLeft') {
      // Phase 2 typing pose (typing_aimation_fix.mp4 00:05.625): subtly foreshortened "<" on curved left glass + soft lid
      const sk = visor.skew || 1;
      const sx = 1 - 0.12 * sk;
      strokeGlowPath(() => {
        ctx.beginPath();
        ctx.moveTo(visor.cx - 11.4 * sx, visor.cy - 3.0);
        ctx.lineTo(visor.cx - 16.6 * sx, visor.cy + 3.0);
        ctx.lineTo(visor.cx - 11.4 * sx, visor.cy + 9.0);
        ctx.moveTo(visor.cx + 3.2, visor.cy + 7.2);
        ctx.quadraticCurveTo(visor.cx + 8.5, visor.cy + 8.6, visor.cx + 13.8, visor.cy + 7.0);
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
        ctx.moveTo(64.6 + ox, 57.2 + oy);
        ctx.lineTo(76.6 + ox, 57.2 + oy);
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
      this.atlas =
        deps.atlas ||
        globalThis.PetSpriteAtlas ||
        (typeof require === 'function' ? require('./spriteAtlas') : null);
      this.sheet = null;
      this.sheetReady = false;
      this.typingSheet = null;
      this.typingSheetReady = false;
      this.dpr = 1;
      this.rafId = null;

      if (this.atlas && typeof Image === 'function' && deps.disableSheet !== true) {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => {
          this.sheetReady = true;
        };
        img.onerror = () => {
          this.sheetReady = false;
        };
        img.src = deps.sheetUrl || this.atlas.SHEET_URL;
        this.sheet = img;
        if (img.complete && img.naturalWidth > 0) {
          this.sheetReady = true;
        }

        if (this.atlas.TYPING_SHEET_URL) {
          const typingImg = new Image();
          typingImg.decoding = 'async';
          typingImg.onload = () => {
            this.typingSheetReady = true;
          };
          typingImg.onerror = () => {
            this.typingSheetReady = false;
          };
          typingImg.src = deps.typingSheetUrl || this.atlas.TYPING_SHEET_URL;
          this.typingSheet = typingImg;
          if (typingImg.complete && typingImg.naturalWidth > 0) {
            this.typingSheetReady = true;
          }
        }
      }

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
      const ctx = this.ctx;
      const palette = this.palette;
      const sprite = this.atlas ? this.atlas.resolveSpriteFrame(snap, now) : null;
      const isTypingSheet = sprite && sprite.sheet === 'typing';
      const activeImg = isTypingSheet ? this.typingSheet : this.sheet;
      const activeReady = isTypingSheet ? this.typingSheetReady : this.sheetReady;

      if (sprite && activeReady && activeImg && typeof ctx.drawImage === 'function') {
        ctx.save();
        ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        ctx.imageSmoothingEnabled = true;
        if ('imageSmoothingQuality' in ctx) {
          ctx.imageSmoothingQuality = 'high';
        }
        ctx.clearRect(0, 0, this.logicalW, this.logicalH);

        // Use calibrated per-sheet dimensions so Row 1 idle (192x208) and typing strip (116x130) align seamlessly
        const drawW = typeof sprite.drawW === 'number' ? sprite.drawW : 94;
        const drawH = typeof sprite.drawH === 'number' ? sprite.drawH : (drawW * sprite.sh) / sprite.sw;
        const drawX = typeof sprite.drawX === 'number' ? sprite.drawX : (this.logicalW - drawW) / 2;
        const drawY = typeof sprite.drawY === 'number' ? sprite.drawY : 14;

        // Compact grounded oval shadow aligned to vector shadow baseline (15 + 138 * 0.78 = 122.64)
        const shScale = sprite.shadowScale || 1.0;
        const shCx = isTypingSheet ? 54.0 : 56.0;
        ctx.fillStyle = palette.shadowFill;
        ctx.beginPath();
        ctx.ellipse(shCx, 122.6, 12.2 * shScale, 3.2 * shScale, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.drawImage(
          activeImg,
          sprite.sx,
          sprite.sy,
          sprite.sw,
          sprite.sh,
          drawX,
          drawY,
          drawW,
          drawH
        );
        ctx.restore();
        return snap;
      }

      const pose = this.sprites.solvePose({
        state: snap.state,
        frame: snap.frame,
        stateElapsedMs: snap.stateElapsedMs,
        hoverElapsedMs: snap.hoverElapsedMs,
        walkPhase: snap.walkPhase,
        strideAmp: snap.strideAmp,
        isBlinking: snap.isBlinking,
        headOffsetY: snap.headOffsetY,
        facing: snap.facing
      });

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

      // 2) Pet body shifted cleanly by vertical bobbing, crouch/jump arc, facing mirror, squash-stretch, and tilt
      const flipX = pose.flipX === -1 ? -1 : 1;
      ctx.save();
      ctx.translate(pose.bodyShiftX * flipX, pose.bodyShiftY);
      if (flipX === -1) {
        const flipCx = 52.5;
        ctx.translate(flipCx, 0);
        ctx.scale(-1, 1);
        ctx.translate(-flipCx, 0);
      }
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

      // Layer both lowered arms behind torso contour so chest wall cleanly forms both shoulder seams without floating ovals
      if (!pose.leftArm.raiseFront) drawArm(ctx, palette, pose.leftArm, 'left', true);
      if (!pose.rightArm.raiseFront) drawArm(ctx, palette, pose.rightArm, 'right', true);

      drawTorso(ctx, palette, pose);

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

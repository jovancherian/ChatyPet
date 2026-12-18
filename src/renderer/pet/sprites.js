(function (root, factory) {
  const exported = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else {
    root.PetSprites = exported;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  // CSS logical stage dimensions.
  // Inside this stage, the 105x144 reference coordinate rig is drawn at MODEL_SCALE (0.78)
  // so idle visual width matches ~82 CSS px (~102 px on 125% Windows DPI scaling),
  // staying sleek and unobtrusive in screen corners while leaving room for waves/jumps/sparks.
  const STAGE_W = 112;
  const STAGE_H = 136;
  const REF_W = 105;
  const REF_H = 144;
  const MODEL_SCALE = 0.78;
  const MODEL_OFFSET_X = (STAGE_W - REF_W * MODEL_SCALE) / 2;
  const MODEL_OFFSET_Y = 15;

  // Closed multi-lobe cloud silhouette in 105x144 reference coordinates,
  // calibrated to Feedback/2)outline_and_texture_difference.png with crisp lobe pinches.
  const HEAD_START = [43.5, 0.8];
  const HEAD_CURVES = [
    // Primary top crest -> deeper crown dip -> upper-right dome
    [51.5, 0.2, 57.5, 3.6, 60.2, 7.8],
    [67.6, 2.8, 82.6, 6.2, 86.8, 17.8],
    // Upper-right temple notch -> wide right cheek puff
    [93.6, 20.6, 102.2, 29.2, 103.0, 40.5],
    // Right cheek bottom -> subtle right jaw pinch -> lower-right jaw puff
    [104.0, 51.8, 101.6, 57.2, 99.6, 60.6],
    [99.8, 68.5, 96.2, 74.6, 90.8, 78.4],
    // Bottom chin arch right -> center -> left
    [84.0, 84.0, 68.5, 85.4, 52.5, 85.4],
    [35.5, 85.4, 21.0, 83.4, 13.8, 77.6],
    // Lower-left jaw puff -> left cheek-jaw notch -> protruding mid-left cheek puff
    [7.2, 71.8, 5.4, 63.4, 6.6, 57.2],
    [0.2, 52.5, -0.4, 37.0, 4.8, 30.2],
    // Upper-left puff -> upper-left notch -> back up to top dome
    [9.2, 22.8, 16.0, 19.8, 21.8, 19.6],
    [22.8, 9.2, 32.8, 1.4, 43.5, 0.8]
  ];

  // Broad satin rim catchlights softly hugging upper cloud crests (no sharp plastic stripes)
  const HEAD_RIM_STROKES = [
    { start: [24.2, 17.6], cp1: [27.4, 4.4], cp2: [46.8, 1.2], end: [58.8, 7.6], width: 4.8 },
    { start: [62.2, 7.2], cp1: [70.2, 4.4], cp2: [80.8, 8.2], end: [85.8, 17.0], width: 4.0 },
    { start: [7.0, 30.8], cp1: [11.0, 23.0], cp2: [16.5, 20.6], end: [21.6, 20.2], width: 3.2 }
  ];

  // Broad velvety 3D dome volumes per cloud puff (wide falloff matching reference satin feel)
  const HEAD_PUFF_HIGHLIGHTS = [
    { cx: 44.0, cy: 14.5, rx: 28.0, inner: 'rgba(146, 186, 255, 0.42)', mid: 'rgba(110, 155, 252, 0.18)' },
    { cx: 74.5, cy: 18.0, rx: 24.0, inner: 'rgba(140, 180, 255, 0.36)', mid: 'rgba(104, 150, 252, 0.14)' },
    { cx: 17.0, cy: 31.5, rx: 22.0, inner: 'rgba(134, 176, 255, 0.28)', mid: 'rgba(94, 142, 248, 0.10)' },
    { cx: 93.0, cy: 39.5, rx: 20.0, inner: 'rgba(134, 176, 255, 0.26)', mid: 'rgba(94, 142, 248, 0.10)' },
    { cx: 59.5, cy: 76.2, rx: 25.0, inner: 'rgba(128, 172, 255, 0.28)', mid: 'rgba(88, 134, 246, 0.10)' }
  ];

  // Softly shaded underside & inter-lobe shadow pockets
  const HEAD_VALLEY_SHADOWS = [
    { cx: 9.5, cy: 52.5, rx: 17.0, color: 'rgba(28, 48, 152, 0.44)' },
    { cx: 16.0, cy: 75.5, rx: 19.0, color: 'rgba(22, 38, 128, 0.50)' },
    { cx: 87.5, cy: 74.5, rx: 19.5, color: 'rgba(22, 38, 128, 0.48)' },
    { cx: 59.5, cy: 11.2, rx: 9.5, color: 'rgba(32, 54, 162, 0.30)' },
    { cx: 22.5, cy: 21.8, rx: 9.5, color: 'rgba(32, 54, 162, 0.34)' },
    { cx: 85.4, cy: 20.5, rx: 9.5, color: 'rgba(32, 54, 162, 0.30)' }
  ];

  // Subtle short tapered crease seams right inside lobe pinch corners
  const HEAD_CREASE_STROKES = [
    { start: [60.2, 7.6], cp1: [58.8, 10.2], cp2: [57.2, 12.0], end: [55.2, 13.4], width: 1.35, alpha: 0.52 },
    { start: [21.8, 19.6], cp1: [19.4, 21.2], cp2: [16.8, 22.0], end: [14.2, 22.0], width: 1.35, alpha: 0.54 },
    { start: [6.6, 57.2], cp1: [9.8, 55.6], cp2: [13.0, 56.2], end: [15.8, 58.0], width: 1.45, alpha: 0.62 },
    { start: [86.8, 17.8], cp1: [84.8, 19.8], cp2: [82.6, 21.0], end: [80.4, 21.8], width: 1.30, alpha: 0.48 }
  ];

  // Rounded dark-navy torso geometry (in reference coordinates)
  const TORSO_BOUNDS = {
    x: 31.2,
    y: 80.5,
    w: 44.6,
    h: 29.2
  };

  // Visor squircle base geometry (slightly right-of-center in idle 3/4 stance matching picture_of_pet.png)
  const VISOR_BASE = {
    cx: 59.5,
    cy: 53.6,
    w: 59.0,
    h: 40.6,
    r: 10.6
  };

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * clamp01(t);
  }

  function smoothstep(t) {
    const x = clamp01(t);
    return x * x * (3 - 2 * x);
  }

  /**
   * Computes smoothly interpolated anatomical pose parameters for the current state + frame.
   */
  function solvePose({
    state = 'idle',
    frame = 0,
    stateElapsedMs = 0,
    hoverElapsedMs = 1000,
    isBlinking = false,
    headOffsetY = 0,
    facing = 1
  } = {}) {
    const f = Math.abs(Math.floor(frame));
    const phase2 = f % 2;
    const phase4 = f % 4;
    const walkSin = phase4 === 1 ? 1 : phase4 === 3 ? -1 : 0;

    let bodyShiftX = 0;
    let bodyShiftY = headOffsetY * 2.2;
    let bodyTiltRad = 0;
    let bodyScaleX = 1.0;
    let bodyScaleY = 1.0;
    let shadowScaleMult = 1.0;
    let headShiftX = 0;
    let headShiftY = 0;
    let headTiltRad = 0;
    let visorShiftX = 0;
    let visorShiftY = 0;
    let eyeMode = isBlinking ? 'blink' : 'wink';
    let showForegroundArms = false;
    let prop = null; // null | 'laptop' | 'spark' | 'puffTop' | 'puffTrail'
    let sparkFrame = phase2;

    // Articulated arm descriptors (shoulder origin tucked snugly under chin, angle radians, curve bend, stretch)
    // angle = 0 points straight down; positive tilts clockwise (leftward on viewer left), negative outward
    let leftArm = { sx: 27.2, sy: 85.0, angle: 0.22, bend: 1.08, len: 1.12, raiseFront: false };
    let rightArm = { sx: 79.4, sy: 85.0, angle: -0.15, bend: 1.06, len: 1.12, raiseFront: false };

    // Articulated leg descriptors (hip origin in ref coords, angle, vertical lift)
    let leftLeg = { hx: 39.0, hy: 108.4, angle: 0.0, lift: 0.0, scaleY: 1.0 };
    let rightLeg = { hx: 63.8, hy: 108.8, angle: 0.0, lift: 0.0, scaleY: 1.0 };

    switch (state) {
      case 'idle':
        eyeMode = isBlinking ? 'blink' : 'wink';
        break;

      case 'hover': {
        eyeMode = isBlinking ? 'blink' : 'wink';
        const t = Math.max(0, hoverElapsedMs);

        if (t < 200) {
          // Phase 1: Anticipation crouch onto ground shadow (0..200ms)
          const p = smoothstep(t / 150);
          bodyShiftY = lerp(0, 7.5, p);
          bodyScaleX = lerp(1.0, 1.055, p);
          bodyScaleY = lerp(1.0, 0.93, p);
          shadowScaleMult = lerp(1.0, 0.88, p);
          visorShiftX = lerp(0, 1.2, p);
          visorShiftY = lerp(0, 1.4, p);
          leftArm = { sx: 27.2, sy: 85.0, angle: lerp(0.22, 0.30, p), bend: 1.05, len: lerp(1.12, 1.04, p), raiseFront: false };
          rightArm = { sx: 79.4, sy: 85.0, angle: lerp(-0.15, -0.22, p), bend: 1.04, len: lerp(1.12, 1.04, p), raiseFront: false };
          leftLeg = { hx: lerp(39.0, 37.6, p), hy: 108.4, angle: lerp(0, 0.36, p), lift: lerp(0, -1.6, p), scaleY: lerp(1.0, 0.78, p) };
          rightLeg = { hx: lerp(63.8, 65.6, p), hy: 108.8, angle: lerp(0, -0.36, p), lift: lerp(0, -1.6, p), scaleY: lerp(1.0, 0.78, p) };
        } else if (t < 470) {
          // Phase 2: Joyful "Hi!" hop with both arms up, body tilt, and mid-air leg kick (200..470ms)
          const u = clamp01((t - 200) / 270);
          const jump = Math.sin(u * Math.PI);
          const crouchOut = 1 - smoothstep(u / 0.25);
          const armLift = Math.pow(jump, 0.82);

          bodyShiftY = 7.5 * crouchOut - 16.0 * jump;
          bodyTiltRad = -0.095 * jump;
          bodyScaleX = 1 + 0.055 * crouchOut - 0.04 * jump;
          bodyScaleY = 1 - 0.07 * crouchOut + 0.045 * jump;
          shadowScaleMult = 1 - 0.12 * crouchOut - 0.36 * jump;
          visorShiftX = -1.8 * jump;
          visorShiftY = -1.2 * jump;

          const raiseArms = armLift > 0.25;
          showForegroundArms = raiseArms;
          leftArm = {
            sx: lerp(27.2, 28.0, armLift),
            sy: lerp(85.0, 84.5, armLift),
            angle: lerp(0.30, 2.28, armLift),
            bend: lerp(1.05, 0.74, armLift),
            len: lerp(1.06, 1.08, armLift),
            raiseFront: raiseArms
          };
          rightArm = {
            sx: lerp(79.4, 78.2, armLift),
            sy: lerp(85.0, 84.8, armLift),
            angle: lerp(-0.22, -1.92, armLift),
            bend: lerp(1.04, 0.76, armLift),
            len: lerp(1.06, 1.05, armLift),
            raiseFront: raiseArms
          };
          leftLeg = {
            hx: lerp(39.0, 37.6, crouchOut),
            hy: 108.4,
            angle: 0.36 * crouchOut - 0.34 * jump,
            lift: -1.6 * crouchOut - 3.6 * jump,
            scaleY: 1 - 0.22 * crouchOut - 0.16 * jump
          };
          rightLeg = {
            hx: lerp(63.8, 65.6, crouchOut),
            hy: 108.8,
            angle: -0.36 * crouchOut - 0.38 * jump,
            lift: -1.6 * crouchOut - 1.8 * jump,
            scaleY: 1 - 0.22 * crouchOut - 0.10 * jump
          };
        } else if (t < 600) {
          // Phase 3: Soft landing cushion -> calm held hover (470..600ms)
          const u = clamp01((t - 470) / 130);
          const bounce = Math.sin(u * Math.PI);
          bodyShiftY = 2.4 * bounce;
          bodyScaleX = 1 + 0.03 * bounce;
          bodyScaleY = 1 - 0.035 * bounce;
          shadowScaleMult = 1 - 0.06 * bounce;
          leftArm = { sx: 27.2, sy: 85.0, angle: 0.22 + 0.08 * bounce, bend: 1.08, len: 1.12, raiseFront: false };
          rightArm = { sx: 79.4, sy: 85.0, angle: -0.15 - 0.08 * bounce, bend: 1.06, len: 1.12, raiseFront: false };
          leftLeg = { hx: 39.0, hy: 108.4, angle: 0.06 * bounce, lift: 0, scaleY: 1 - 0.06 * bounce };
          rightLeg = { hx: 63.8, hy: 108.8, angle: -0.06 * bounce, lift: 0, scaleY: 1 - 0.06 * bounce };
        }
        break;
      }

      case 'poke':
        eyeMode = 'poke';
        prop = 'spark';
        headShiftY = phase2 === 0 ? -2.2 : 0.8;
        headTiltRad = phase2 === 0 ? -0.05 : 0.04;
        leftArm = { sx: 30.2, sy: 87.0, angle: 1.05, bend: 0.78, len: 0.96, raiseFront: true };
        rightArm = { sx: 76.4, sy: 87.0, angle: -1.05, bend: 0.78, len: 0.96, raiseFront: true };
        leftLeg = { hx: 39.0, hy: 108.4, angle: 0.08, lift: -1.2, scaleY: 0.95 };
        rightLeg = { hx: 63.8, hy: 108.8, angle: -0.08, lift: -1.2, scaleY: 0.95 };
        break;

      case 'dragging':
        eyeMode = isBlinking ? 'blink' : 'active';
        prop = 'puffTop';
        headTiltRad = facing >= 0 ? 0.05 : -0.05;
        visorShiftX = facing >= 0 ? 1.5 : -7.0;
        leftArm = {
          sx: 30.2,
          sy: 87.0,
          angle: phase2 === 0 ? 1.12 : 0.72,
          bend: 0.78,
          len: 0.96,
          raiseFront: true
        };
        rightArm = {
          sx: 76.4,
          sy: 87.0,
          angle: phase2 === 0 ? -0.72 : -1.12,
          bend: 0.78,
          len: 0.96,
          raiseFront: true
        };
        leftLeg = { hx: 39.0, hy: 108.4, angle: phase2 === 0 ? 0.28 : -0.22, lift: phase2 === 0 ? -2.0 : 1.0, scaleY: 0.96 };
        rightLeg = { hx: 63.8, hy: 108.8, angle: phase2 === 0 ? 0.22 : -0.28, lift: phase2 === 0 ? 1.0 : -2.0, scaleY: 0.96 };
        break;

      case 'dizzy':
        eyeMode = 'dizzy';
        headTiltRad = phase2 === 0 ? -0.07 : 0.07;
        leftArm = { sx: 28.0, sy: 86.2, angle: 0.35, bend: 1.05, len: 1.08, raiseFront: false };
        rightArm = { sx: 78.6, sy: 86.2, angle: -0.35, bend: 1.05, len: 1.08, raiseFront: false };
        break;

      case 'walking':
        eyeMode = isBlinking ? 'blink' : 'active';
        prop = 'puffTrail';
        bodyShiftX = facing >= 0 ? 1.5 : -1.5;
        bodyShiftY += phase2 === 0 ? -1.4 : 0.6;
        headTiltRad = facing >= 0 ? 0.03 : -0.03;
        visorShiftX = facing >= 0 ? 2.0 : -8.5;
        leftArm = { sx: 28.2, sy: 85.0, angle: 0.22 + walkSin * 0.48, bend: 0.98, len: 1.10, raiseFront: false };
        rightArm = { sx: 78.4, sy: 85.0, angle: -0.18 + walkSin * 0.48, bend: 0.98, len: 1.10, raiseFront: false };
        leftLeg = { hx: 39.4, hy: 108.4, angle: -walkSin * 0.34, lift: walkSin > 0 ? -3.0 : 0.0, scaleY: 0.98 };
        rightLeg = { hx: 63.8, hy: 108.8, angle: walkSin * 0.34, lift: walkSin < 0 ? -3.0 : 0.0, scaleY: 0.98 };
        break;

      case 'typing':
        eyeMode = isBlinking ? 'blink' : 'lookDown';
        headShiftY = 2.6;
        visorShiftY = 4.2;
        visorShiftX = -1.8;
        leftArm = { sx: 27.8, sy: 85.2, angle: 0.14, bend: 1.08, len: 1.10, raiseFront: false };
        rightArm = { sx: 78.8, sy: 85.2, angle: -0.14, bend: 1.08, len: 1.10, raiseFront: false };
        break;

      case 'working':
        eyeMode = isBlinking ? 'blink' : 'focused';
        prop = 'laptop';
        visorShiftX = 1.0;
        visorShiftY = 1.8;
        showForegroundArms = true;
        leftArm = {
          sx: 30.8,
          sy: 87.6,
          angle: phase2 === 0 ? -0.45 : -0.32,
          bend: 0.72,
          len: 0.96,
          raiseFront: true
        };
        rightArm = {
          sx: 76.2,
          sy: 87.6,
          angle: phase2 === 0 ? 0.32 : 0.45,
          bend: 0.72,
          len: 0.96,
          raiseFront: true
        };
        leftLeg = { hx: 39.4, hy: 108.4, angle: 0.12, lift: -1.5, scaleY: 0.92 };
        rightLeg = { hx: 63.8, hy: 108.8, angle: -0.12, lift: -1.5, scaleY: 0.92 };
        break;

      case 'celebrate':
        eyeMode = 'celebrate';
        bodyShiftY += phase2 === 0 ? -3.0 : 0.0;
        showForegroundArms = true;
        leftArm = {
          sx: 28.4,
          sy: 85.6,
          angle: phase2 === 0 ? 2.25 : 1.95,
          bend: 0.76,
          len: 1.08,
          raiseFront: true
        };
        rightArm = {
          sx: 78.2,
          sy: 85.6,
          angle: phase2 === 0 ? -2.25 : -1.95,
          bend: 0.76,
          len: 1.08,
          raiseFront: true
        };
        leftLeg = { hx: 39.4, hy: 108.4, angle: 0.16, lift: phase2 === 0 ? -2.4 : 0, scaleY: 0.95 };
        rightLeg = { hx: 63.8, hy: 108.8, angle: -0.16, lift: phase2 === 0 ? -2.4 : 0, scaleY: 0.95 };
        break;

      default:
        break;
    }

    const visorCx = VISOR_BASE.cx + visorShiftX;
    const visorCy = VISOR_BASE.cy + visorShiftY;

    const shadowFactor =
      state === 'hover'
        ? shadowScaleMult
        : Math.max(0.75, 1 - Math.abs(bodyShiftY) * 0.025);

    return {
      stageW: STAGE_W,
      stageH: STAGE_H,
      modelScale: MODEL_SCALE,
      offsetX: MODEL_OFFSET_X,
      offsetY: MODEL_OFFSET_Y,
      state,
      frame: f,
      bodyShiftX,
      bodyShiftY,
      bodyTiltRad,
      bodyScaleX,
      bodyScaleY,
      head: {
        start: HEAD_START,
        curves: HEAD_CURVES,
        rimStrokes: HEAD_RIM_STROKES,
        puffHighlights: HEAD_PUFF_HIGHLIGHTS,
        valleyShadows: HEAD_VALLEY_SHADOWS,
        creaseStrokes: HEAD_CREASE_STROKES,
        shiftX: headShiftX,
        shiftY: headShiftY,
        tiltRad: headTiltRad
      },
      visor: {
        x: visorCx - VISOR_BASE.w / 2,
        y: visorCy - VISOR_BASE.h / 2,
        w: VISOR_BASE.w,
        h: VISOR_BASE.h,
        r: VISOR_BASE.r,
        cx: visorCx,
        cy: visorCy
      },
      eyeMode,
      torso: TORSO_BOUNDS,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
      showForegroundArms,
      prop,
      sparkFrame,
      shadow: {
        cx: 53.5 + bodyShiftX,
        cy: 138.0,
        rx: 15.2 * shadowFactor,
        ry: 4.1 * shadowFactor
      }
    };
  }

  return {
    STAGE_W,
    STAGE_H,
    REF_W,
    REF_H,
    MODEL_SCALE,
    MODEL_OFFSET_X,
    MODEL_OFFSET_Y,
    HEAD_START,
    HEAD_CURVES,
    HEAD_RIM_STROKES,
    HEAD_PUFF_HIGHLIGHTS,
    HEAD_VALLEY_SHADOWS,
    HEAD_CREASE_STROKES,
    TORSO_BOUNDS,
    VISOR_BASE,
    solvePose
  };
});

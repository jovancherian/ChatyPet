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

  // 3/4 left-down cloud head silhouette calibrated to Feedback/4) typing_animation_picture.png & typing_aimation_fix.mp4
  // Crown peak shifts left, left cheek hugs the turned visor tightly, rear right cheek exposes full 3D rounded side.
  const TYPING_HEAD_START = [32.5, 3.8];
  const TYPING_HEAD_CURVES = [
    // Broad rounded upper-left crown crest -> gentle dip on upper right
    [43.8, 1.8, 53.8, 5.8, 58.2, 12.8],
    // Upper-right dome curving down to temple notch
    [68.8, 9.0, 82.8, 13.0, 89.2, 24.6],
    // Wide billowing rear right cheek puff (full 3D side temple exposed by left turn)
    [98.2, 29.5, 105.0, 39.8, 103.8, 52.2],
    // Right cheek bottom -> subtle jaw pinch
    [102.8, 61.6, 98.4, 67.6, 94.0, 71.4],
    // Lower-right jaw puff rounding snugly into chin right
    [91.8, 77.6, 84.6, 83.2, 75.6, 85.0],
    // Bottom chin arch right -> center -> beneath turned visor
    [62.4, 87.0, 45.6, 86.8, 30.8, 85.6],
    // Snug lower-left chin hugging right under "<" visor corner
    [19.0, 84.4, 11.4, 80.6, 8.2, 74.2],
    // Left cheek tuck tightly beside curved left visor edge
    [4.6, 67.8, 3.6, 60.8, 4.4, 54.4],
    // Tighter upper-left puff arching behind top-left visor corner
    [-0.8, 47.4, 0.2, 34.4, 6.4, 27.0],
    // Upper-left puff -> notch -> ascending into crown dome
    [10.2, 21.8, 14.2, 19.2, 17.4, 18.4],
    [18.2, 9.6, 24.0, 4.8, 32.5, 3.8]
  ];

  const TYPING_HEAD_RIM_STROKES = [
    { start: [18.4, 17.2], cp1: [21.2, 6.2], cp2: [36.5, 2.8], end: [54.6, 12.2], width: 4.8 },
    { start: [59.8, 12.8], cp1: [70.2, 10.4], cp2: [81.6, 15.0], end: [87.6, 24.2], width: 4.0 },
    { start: [6.8, 28.4], cp1: [10.4, 22.4], cp2: [14.0, 19.8], end: [17.0, 19.4], width: 2.8 }
  ];

  const TYPING_HEAD_PUFF_HIGHLIGHTS = [
    { cx: 36.5, cy: 16.8, rx: 30.0, inner: 'rgba(148, 188, 255, 0.44)', mid: 'rgba(110, 156, 252, 0.18)' },
    { cx: 74.0, cy: 23.2, rx: 25.5, inner: 'rgba(140, 182, 255, 0.36)', mid: 'rgba(104, 150, 252, 0.14)' },
    { cx: 10.8, cy: 36.0, rx: 17.5, inner: 'rgba(130, 172, 255, 0.24)', mid: 'rgba(92, 138, 246, 0.08)' },
    { cx: 88.5, cy: 48.0, rx: 26.0, inner: 'rgba(146, 188, 255, 0.38)', mid: 'rgba(102, 152, 252, 0.15)' },
    { cx: 46.5, cy: 80.5, rx: 23.5, inner: 'rgba(120, 164, 255, 0.20)', mid: 'rgba(82, 128, 244, 0.07)' }
  ];

  const TYPING_HEAD_VALLEY_SHADOWS = [
    { cx: 92.0, cy: 73.5, rx: 19.0, color: 'rgba(18, 34, 118, 0.52)' },
    { cx: 13.0, cy: 78.5, rx: 16.0, color: 'rgba(20, 36, 122, 0.48)' },
    { cx: 56.5, cy: 16.5, rx: 9.5, color: 'rgba(32, 54, 162, 0.32)' },
    { cx: 18.2, cy: 21.5, rx: 9.0, color: 'rgba(32, 54, 162, 0.34)' },
    { cx: 88.0, cy: 27.0, rx: 9.5, color: 'rgba(32, 54, 162, 0.30)' },
    { cx: 65.5, cy: 60.0, rx: 15.5, color: 'rgba(20, 38, 136, 0.36)' }
  ];

  const TYPING_HEAD_CREASE_STROKES = [
    { start: [58.2, 12.8], cp1: [56.4, 15.8], cp2: [54.4, 17.6], end: [51.8, 19.0], width: 1.35, alpha: 0.54 },
    { start: [17.4, 18.4], cp1: [15.8, 20.6], cp2: [13.6, 21.8], end: [11.2, 22.2], width: 1.35, alpha: 0.52 },
    { start: [89.2, 24.6], cp1: [86.8, 26.6], cp2: [84.4, 27.8], end: [82.0, 28.6], width: 1.35, alpha: 0.52 },
    { start: [94.0, 71.4], cp1: [91.0, 70.0], cp2: [88.0, 70.0], end: [85.2, 71.0], width: 1.35, alpha: 0.54 }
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

  function solveWalkGait(phase, amp, isBlinking) {
    const a = clamp01(amp);
    const s = Math.sin(phase);
    const c = Math.cos(phase);
    const sAbs = Math.abs(s);
    const sArm = Math.sin(phase + 0.35);

    // Keep hips wide enough (~17.8 ref units) so legs genuinely cross at mid-calf into a wide crisp X-scissor
    // (matching Real 91-92 / 29-31) with an unmistakable inverted-V gap between the lower soles.
    const nearHx = lerp(39.0, 42.6, a);
    const farHx = lerp(63.8, 60.4, a);

    // Keyframe-calibrated 3/4 walk cycle:
    // - phase = 0 (c=+1): passing lift (near leg tucked slightly forward, Real 54 / 20-21)
    // - phase = pi/2 (s=+1): wide X-scissor (near leg shoots forward-right IN FRONT, far leg trails back-left, Real 58-59 / 91-92 / 29-31)
    // - phase = pi (c=-1): passing plant
    // - phase = 3pi/2 (s=-1): wide open V-stance (/\, Real 53 / 19)
    const nearLift = Math.max(0, c);
    const farLift = Math.max(0, -c);
    const nearCross = Math.max(0, s);
    const farOpen = Math.max(0, -s);

    // Soft plush curvature on passing bend; keep exact smooth rounded lob-foot during full X-cross
    const nearKnee = nearLift * 0.34 * a;
    const farKnee = (farLift * 0.30 + farOpen * 0.05) * a;

    // Stretch extended diagonal legs so both chunky soles project clearly past the X crossing
    const nearScaleY = 1.0 + (0.70 * nearCross + 0.28 * farOpen - 0.04 * nearLift) * a;
    const farScaleY = 1.0 + (0.66 * nearCross + 0.24 * farOpen - 0.04 * farLift) * a;
    const legScaleX = lerp(1.0, 0.90, sAbs * a);

    return {
      eyeMode: isBlinking ? 'blink' : 'active',
      prop: null,
      bodyShiftX: 1.0 * a,
      bodyShiftY: -sAbs * 1.1 * a + 0.4 * a,
      // Keep head/visor crisp and upright like every real reference frame
      bodyTiltRad: 0.01 * a,
      headTiltRad: s * 0.006 * a,
      visorShiftX: 1.8,
      leftArm: {
        sx: lerp(27.2, 28.4, a),
        sy: 85.2,
        angle: lerp(0.22, 0.36 - 0.50 * sArm, a),
        bend: lerp(1.08, 1.02, sAbs * a),
        len: lerp(1.12, 1.11, a),
        raiseFront: false
      },
      rightArm: {
        sx: lerp(79.4, 78.2, a),
        sy: 85.2,
        angle: lerp(-0.15, -0.34 - 0.48 * sArm, a),
        bend: lerp(1.06, 1.00, sAbs * a),
        len: lerp(1.12, 1.11, a),
        raiseFront: false
      },
      leftLeg: {
        hx: nearHx,
        hy: 107.0,
        angle: (-0.86 * nearCross + 0.60 * farOpen - 0.18 * nearLift) * a,
        kneeBend: nearKnee,
        lift: (-1.6 * nearLift) * a,
        scaleX: legScaleX,
        scaleY: nearScaleY,
        zOrder: 'front',
        depthShade: 0
      },
      rightLeg: {
        hx: farHx,
        hy: 107.4,
        angle: (0.82 * nearCross - 0.58 * farOpen + 0.14 * farLift) * a,
        kneeBend: farKnee,
        lift: (-1.2 * farLift) * a,
        scaleX: legScaleX * 0.96,
        scaleY: farScaleY,
        zOrder: 'back',
        depthShade: 0.26 * a
      }
    };
  }

  function solveTypingPose(elapsedMs, isBlinking, headOffsetY) {
    const t = Math.max(0, elapsedMs);
    const held = {
      headShiftX: -2.6,
      headShiftY: 2.8 + headOffsetY * 0.55,
      headTiltRad: -0.075,
      headScaleX: 1.0,
      headScaleY: 1.0,
      visorCx: 35.8,
      visorCy: 61.2,
      visorW: 49.5,
      visorH: 34.0,
      visorR: 9.2,
      visorSkew: 1.0,
      bodyShiftX: -1.3,
      bodyShiftY: 2.0 + headOffsetY * 0.45,
      bodyTiltRad: -0.025
    };

    const duck = {
      headShiftX: 0.0,
      headShiftY: 3.0,
      headTiltRad: 0.0,
      headScaleX: 1.02,
      headScaleY: 1.06,
      visorCx: 52.8,
      visorCy: 68.5,
      visorW: 56.8,
      visorH: 20.5,
      visorR: 7.8,
      visorSkew: 0.0,
      bodyShiftX: 0.0,
      bodyShiftY: 1.5,
      bodyTiltRad: 0.0
    };

    let headSet = 'typing';
    let eyeMode = isBlinking ? 'blink' : 'typingLeft';
    let result = held;

    if (t < 90) {
      // Phase 1: Brisk instant look-down duck anticipation (matching typing_aimation_fix.mp4 00:05.375)
      const p = smoothstep(t / 30);
      headSet = 'idle';
      eyeMode = isBlinking ? 'blink' : 'duckLook';
      result = {
        headShiftX: 0,
        headShiftY: lerp(0, duck.headShiftY, p),
        headTiltRad: 0,
        headScaleX: lerp(1.0, duck.headScaleX, p),
        headScaleY: lerp(1.0, duck.headScaleY, p),
        visorCx: lerp(VISOR_BASE.cx, duck.visorCx, p),
        visorCy: lerp(VISOR_BASE.cy, duck.visorCy, p),
        visorW: lerp(VISOR_BASE.w, duck.visorW, p),
        visorH: lerp(VISOR_BASE.h, duck.visorH, p),
        visorR: lerp(VISOR_BASE.r, duck.visorR, p),
        visorSkew: 0,
        bodyShiftX: 0,
        bodyShiftY: lerp(0, duck.bodyShiftY, p),
        bodyTiltRad: 0
      };
    } else if (t < 155) {
      // Fast eased pivot from duck straight into 3/4 left-down reading pose (~155ms total vs 380ms)
      const p = smoothstep((t - 90) / 65);
      const useTypingHead = p >= 0.35;
      headSet = useTypingHead ? 'typing' : 'idle';
      eyeMode = isBlinking ? 'blink' : (useTypingHead ? 'typingLeft' : 'duckLook');
      result = {
        headShiftX: lerp(duck.headShiftX, held.headShiftX, p),
        headShiftY: lerp(duck.headShiftY, 2.8, p),
        headTiltRad: lerp(duck.headTiltRad, held.headTiltRad, p),
        headScaleX: lerp(duck.headScaleX, 1.0, p),
        headScaleY: lerp(duck.headScaleY, 1.0, p),
        visorCx: lerp(duck.visorCx, held.visorCx, p),
        visorCy: lerp(duck.visorCy, held.visorCy, p),
        visorW: lerp(duck.visorW, held.visorW, p),
        visorH: lerp(duck.visorH, held.visorH, p),
        visorR: lerp(duck.visorR, held.visorR, p),
        visorSkew: lerp(0, 1.0, p),
        bodyShiftX: lerp(duck.bodyShiftX, held.bodyShiftX, p),
        bodyShiftY: lerp(duck.bodyShiftY, 2.0, p),
        bodyTiltRad: lerp(duck.bodyTiltRad, held.bodyTiltRad, p)
      };
    }

    return {
      ...result,
      headSet,
      eyeMode,
      leftArm: { sx: 27.8, sy: 85.4, angle: 0.10, bend: 1.02, len: 1.08, raiseFront: false },
      rightArm: { sx: 78.6, sy: 85.4, angle: -0.15, bend: 1.04, len: 1.09, raiseFront: false },
      leftLeg: { hx: 40.5, hy: 108.4, angle: 0.0, kneeBend: 0.0, lift: 0.0, scaleX: 1.0, scaleY: 0.96, zOrder: 'back', depthShade: 0 },
      rightLeg: { hx: 62.5, hy: 108.8, angle: 0.0, kneeBend: 0.0, lift: 0.0, scaleX: 1.0, scaleY: 0.96, zOrder: 'front', depthShade: 0 }
    };
  }

  /**
   * Computes smoothly interpolated anatomical pose parameters for the current state + frame.
   */
  function solvePose({
    state = 'idle',
    frame = 0,
    stateElapsedMs,
    hoverElapsedMs = 1000,
    walkPhase,
    strideAmp,
    isBlinking = false,
    headOffsetY = 0,
    facing = 1
  } = {}) {
    const f = Math.abs(Math.floor(frame));
    const phase2 = f % 2;

    let flipX = 1;
    let bodyShiftX = 0;
    let bodyShiftY = headOffsetY * 2.2;
    let bodyTiltRad = 0;
    let bodyScaleX = 1.0;
    let bodyScaleY = 1.0;
    let shadowScaleMult = 1.0;
    let headShiftX = 0;
    let headShiftY = 0;
    let headTiltRad = 0;
    let headScaleX = 1.0;
    let headScaleY = 1.0;
    let headGeom = 'idle';
    let visorShiftX = 0;
    let visorShiftY = 0;
    let visorOverride = null;
    let eyeMode = isBlinking ? 'blink' : 'wink';
    let showForegroundArms = false;
    let prop = null; // null | 'laptop' | 'spark' | 'puffTop' | 'puffTrail'
    let sparkFrame = phase2;

    // Articulated arm descriptors (shoulder origin tucked snugly under chin, angle radians, curve bend, stretch)
    // angle = 0 points straight down; positive tilts clockwise (leftward on viewer left), negative outward
    let leftArm = { sx: 27.2, sy: 85.0, angle: 0.22, bend: 1.08, len: 1.12, raiseFront: false };
    let rightArm = { sx: 79.4, sy: 85.0, angle: -0.15, bend: 1.06, len: 1.12, raiseFront: false };

    // Articulated leg descriptors (hip origin in ref coords, angle, vertical lift, kneeBend, zOrder, depthShade)
    let leftLeg = { hx: 39.0, hy: 108.4, angle: 0.0, kneeBend: 0.0, lift: 0.0, scaleX: 1.0, scaleY: 1.0, zOrder: 'back', depthShade: 0 };
    let rightLeg = { hx: 63.8, hy: 108.8, angle: 0.0, kneeBend: 0.0, lift: 0.0, scaleX: 1.0, scaleY: 1.0, zOrder: 'front', depthShade: 0 };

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
      case 'walking': {
        flipX = facing < 0 ? -1 : 1;
        const resolvedPhase =
          typeof walkPhase === 'number'
            ? walkPhase
            : stateElapsedMs > 0
              ? (stateElapsedMs / 680) * Math.PI * 2
              : (f * Math.PI) / 2;
        const resolvedAmp = typeof strideAmp === 'number' ? strideAmp : 1.0;
        const gait = solveWalkGait(resolvedPhase, resolvedAmp, isBlinking);
        eyeMode = gait.eyeMode;
        prop = gait.prop;
        bodyShiftX = gait.bodyShiftX;
        bodyShiftY = gait.bodyShiftY;
        bodyTiltRad = gait.bodyTiltRad;
        headTiltRad = gait.headTiltRad;
        visorShiftX = gait.visorShiftX;
        leftArm = gait.leftArm;
        rightArm = gait.rightArm;
        leftLeg = gait.leftLeg;
        rightLeg = gait.rightLeg;
        break;
      }

      case 'typing': {
        const typingElapsed = typeof stateElapsedMs === 'number' ? Math.max(0, stateElapsedMs) : 1000;
        const tp = solveTypingPose(typingElapsed, isBlinking, headOffsetY);
        eyeMode = tp.eyeMode;
        headGeom = tp.headSet;
        bodyShiftX = tp.bodyShiftX;
        bodyShiftY = tp.bodyShiftY;
        bodyTiltRad = tp.bodyTiltRad;
        headShiftX = tp.headShiftX;
        headShiftY = tp.headShiftY;
        headTiltRad = tp.headTiltRad;
        headScaleX = tp.headScaleX;
        headScaleY = tp.headScaleY;
        visorOverride = {
          cx: tp.visorCx,
          cy: tp.visorCy,
          w: tp.visorW,
          h: tp.visorH,
          r: tp.visorR,
          skew: tp.visorSkew
        };
        leftArm = tp.leftArm;
        rightArm = tp.rightArm;
        leftLeg = tp.leftLeg;
        rightLeg = tp.rightLeg;
        break;
      }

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

    const visorCx = visorOverride ? visorOverride.cx : VISOR_BASE.cx + visorShiftX;
    const visorCy = visorOverride ? visorOverride.cy : VISOR_BASE.cy + visorShiftY;
    const visorW = visorOverride ? visorOverride.w : VISOR_BASE.w;
    const visorH = visorOverride ? visorOverride.h : VISOR_BASE.h;
    const visorR = visorOverride ? visorOverride.r : VISOR_BASE.r;
    const visorSkew = visorOverride ? visorOverride.skew : 0;

    const useTypingHead = headGeom === 'typing';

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
      flipX,
      bodyShiftX,
      bodyShiftY,
      bodyTiltRad,
      bodyScaleX,
      bodyScaleY,
      head: {
        start: useTypingHead ? TYPING_HEAD_START : HEAD_START,
        curves: useTypingHead ? TYPING_HEAD_CURVES : HEAD_CURVES,
        rimStrokes: useTypingHead ? TYPING_HEAD_RIM_STROKES : HEAD_RIM_STROKES,
        puffHighlights: useTypingHead ? TYPING_HEAD_PUFF_HIGHLIGHTS : HEAD_PUFF_HIGHLIGHTS,
        valleyShadows: useTypingHead ? TYPING_HEAD_VALLEY_SHADOWS : HEAD_VALLEY_SHADOWS,
        creaseStrokes: useTypingHead ? TYPING_HEAD_CREASE_STROKES : HEAD_CREASE_STROKES,
        shiftX: headShiftX,
        shiftY: headShiftY,
        tiltRad: headTiltRad,
        scaleX: headScaleX,
        scaleY: headScaleY
      },
      visor: {
        x: visorCx - visorW / 2,
        y: visorCy - visorH / 2,
        w: visorW,
        h: visorH,
        r: visorR,
        cx: visorCx,
        cy: visorCy,
        skew: visorSkew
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
        cx: 53.5 + bodyShiftX * flipX,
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

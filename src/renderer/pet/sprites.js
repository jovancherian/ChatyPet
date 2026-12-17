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
  // matched directly to the 2px boundary trace of Animations/picture_of_pet.png.
  const HEAD_START = [43.5, 0.8];
  const HEAD_CURVES = [
    // Primary top crest -> crown dip -> upper-right dome
    [51.5, 0.2, 56.8, 3.0, 60.5, 6.4],
    [68.2, 2.2, 83.2, 5.2, 88.2, 16.5],
    // Upper-right notch -> wide right cheek puff
    [94.2, 20.5, 102.5, 29.0, 103.2, 40.5],
    // Right cheek bottom -> lower-right jaw puff
    [104.2, 54.0, 100.5, 69.5, 91.8, 78.2],
    // Bottom chin arch right -> center -> left
    [84.5, 84.0, 68.5, 85.4, 52.5, 85.4],
    [35.5, 85.4, 21.0, 83.6, 13.8, 77.6],
    // Lower-left jaw -> lower cheek notch -> protruding mid-left cheek puff
    [7.2, 71.8, 5.5, 64.0, 6.0, 58.6],
    [-0.5, 53.5, -0.8, 37.5, 4.8, 30.8],
    // Upper-left puff -> upper-left notch -> back up to top dome
    [9.2, 23.2, 16.5, 19.8, 22.0, 18.8],
    [23.2, 8.8, 32.8, 1.4, 43.5, 0.8]
  ];

  // Top luminous rim highlight arcs hugging upper cloud lobes
  const HEAD_RIM_STROKES = [
    { start: [24.8, 16.8], cp1: [27.8, 5.0], cp2: [46.5, 1.2], end: [59.5, 7.2], width: 3.4 },
    { start: [62.2, 6.6], cp1: [70.5, 4.4], cp2: [81.5, 8.2], end: [86.8, 16.2], width: 2.8 },
    { start: [7.2, 31.2], cp1: [11.2, 23.4], cp2: [17.0, 20.6], end: [22.4, 19.8], width: 2.1 }
  ];

  // Rounded dark-navy torso geometry (in reference coordinates)
  const TORSO_BOUNDS = {
    x: 30.0,
    y: 80.5,
    w: 47.0,
    h: 34.0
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
    let leftArm = { sx: 29.8, sy: 85.5, angle: 0.24, bend: 1.02, len: 0.96, raiseFront: false };
    let rightArm = { sx: 76.8, sy: 85.5, angle: -0.22, bend: 1.0, len: 0.96, raiseFront: false };

    // Articulated leg descriptors (hip origin in ref coords, angle, vertical lift)
    let leftLeg = { hx: 40.6, hy: 110.8, angle: 0.0, lift: 0.0, scaleY: 1.0 };
    let rightLeg = { hx: 65.2, hy: 110.8, angle: 0.0, lift: 0.0, scaleY: 1.0 };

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
          leftArm = { sx: 29.8, sy: 85.5, angle: lerp(0.24, 0.30, p), bend: 1.0, len: lerp(0.96, 0.92, p), raiseFront: false };
          rightArm = { sx: 76.8, sy: 85.5, angle: lerp(-0.22, -0.28, p), bend: 1.0, len: lerp(0.96, 0.92, p), raiseFront: false };
          leftLeg = { hx: lerp(40.6, 38.8, p), hy: 110.8, angle: lerp(0, 0.36, p), lift: lerp(0, -1.6, p), scaleY: lerp(1.0, 0.78, p) };
          rightLeg = { hx: lerp(65.2, 67.2, p), hy: 110.8, angle: lerp(0, -0.36, p), lift: lerp(0, -1.6, p), scaleY: lerp(1.0, 0.78, p) };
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
            sx: lerp(29.8, 28.6, armLift),
            sy: lerp(85.5, 84.5, armLift),
            angle: lerp(0.30, 2.28, armLift),
            bend: lerp(1.0, 0.70, armLift),
            len: lerp(0.94, 1.06, armLift),
            raiseFront: raiseArms
          };
          rightArm = {
            sx: lerp(76.8, 77.8, armLift),
            sy: lerp(85.5, 84.8, armLift),
            angle: lerp(-0.28, -1.92, armLift),
            bend: lerp(1.0, 0.74, armLift),
            len: lerp(0.94, 1.03, armLift),
            raiseFront: raiseArms
          };
          leftLeg = {
            hx: lerp(40.6, 38.8, crouchOut),
            hy: 110.8,
            angle: 0.36 * crouchOut - 0.34 * jump,
            lift: -1.6 * crouchOut - 3.6 * jump,
            scaleY: 1 - 0.22 * crouchOut - 0.16 * jump
          };
          rightLeg = {
            hx: lerp(65.2, 67.2, crouchOut),
            hy: 110.8,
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
          leftArm = { sx: 29.8, sy: 85.5, angle: 0.24 + 0.08 * bounce, bend: 1.02, len: 0.96, raiseFront: false };
          rightArm = { sx: 76.8, sy: 85.5, angle: -0.22 - 0.08 * bounce, bend: 1.0, len: 0.96, raiseFront: false };
          leftLeg = { hx: 40.6, hy: 110.8, angle: 0.06 * bounce, lift: 0, scaleY: 1 - 0.06 * bounce };
          rightLeg = { hx: 65.2, hy: 110.8, angle: -0.06 * bounce, lift: 0, scaleY: 1 - 0.06 * bounce };
        }
        break;
      }

      case 'poke':
        eyeMode = 'poke';
        prop = 'spark';
        headShiftY = phase2 === 0 ? -2.2 : 0.8;
        headTiltRad = phase2 === 0 ? -0.05 : 0.04;
        leftArm = { sx: 31.2, sy: 87.2, angle: 1.05, bend: 0.72, len: 0.92, raiseFront: true };
        rightArm = { sx: 75.8, sy: 87.2, angle: -1.05, bend: 0.72, len: 0.92, raiseFront: true };
        leftLeg = { hx: 40.6, hy: 110.8, angle: 0.08, lift: -1.2, scaleY: 0.95 };
        rightLeg = { hx: 65.2, hy: 110.8, angle: -0.08, lift: -1.2, scaleY: 0.95 };
        break;

      case 'dragging':
        eyeMode = isBlinking ? 'blink' : 'active';
        prop = 'puffTop';
        headTiltRad = facing >= 0 ? 0.05 : -0.05;
        visorShiftX = facing >= 0 ? 1.5 : -7.0;
        leftArm = {
          sx: 31.2,
          sy: 87.2,
          angle: phase2 === 0 ? 1.12 : 0.72,
          bend: 0.72,
          len: 0.92,
          raiseFront: true
        };
        rightArm = {
          sx: 75.8,
          sy: 87.2,
          angle: phase2 === 0 ? -0.72 : -1.12,
          bend: 0.72,
          len: 0.92,
          raiseFront: true
        };
        leftLeg = { hx: 40.6, hy: 110.8, angle: phase2 === 0 ? 0.28 : -0.22, lift: phase2 === 0 ? -2.0 : 1.0, scaleY: 0.96 };
        rightLeg = { hx: 65.2, hy: 110.8, angle: phase2 === 0 ? 0.22 : -0.28, lift: phase2 === 0 ? 1.0 : -2.0, scaleY: 0.96 };
        break;

      case 'dizzy':
        eyeMode = 'dizzy';
        headTiltRad = phase2 === 0 ? -0.07 : 0.07;
        leftArm = { sx: 30.5, sy: 87.5, angle: 0.35, bend: 1.0, len: 1.0, raiseFront: false };
        rightArm = { sx: 76.5, sy: 87.5, angle: -0.35, bend: 1.0, len: 1.0, raiseFront: false };
        break;

      case 'walking':
        eyeMode = isBlinking ? 'blink' : 'active';
        prop = 'puffTrail';
        bodyShiftX = facing >= 0 ? 1.5 : -1.5;
        bodyShiftY += phase2 === 0 ? -1.4 : 0.6;
        headTiltRad = facing >= 0 ? 0.03 : -0.03;
        visorShiftX = facing >= 0 ? 2.0 : -8.5;
        leftArm = { sx: 30.2, sy: 84.8, angle: 0.22 + walkSin * 0.48, bend: 0.92, len: 1.05, raiseFront: false };
        rightArm = { sx: 76.8, sy: 84.8, angle: -0.20 + walkSin * 0.48, bend: 0.92, len: 1.05, raiseFront: false };
        leftLeg = { hx: 41.2, hy: 111.0, angle: -walkSin * 0.34, lift: walkSin > 0 ? -3.0 : 0.0, scaleY: 0.98 };
        rightLeg = { hx: 65.2, hy: 111.0, angle: walkSin * 0.34, lift: walkSin < 0 ? -3.0 : 0.0, scaleY: 0.98 };
        break;

      case 'typing':
        eyeMode = isBlinking ? 'blink' : 'lookDown';
        headShiftY = 2.6;
        visorShiftY = 4.2;
        visorShiftX = -1.8;
        leftArm = { sx: 30.5, sy: 85.4, angle: 0.12, bend: 1.05, len: 1.02, raiseFront: false };
        rightArm = { sx: 76.5, sy: 85.4, angle: -0.12, bend: 1.05, len: 1.02, raiseFront: false };
        break;

      case 'working':
        eyeMode = isBlinking ? 'blink' : 'focused';
        prop = 'laptop';
        visorShiftX = 1.0;
        visorShiftY = 1.8;
        showForegroundArms = true;
        leftArm = {
          sx: 31.5,
          sy: 88.0,
          angle: phase2 === 0 ? -0.45 : -0.32,
          bend: 0.65,
          len: 0.92,
          raiseFront: true
        };
        rightArm = {
          sx: 75.5,
          sy: 88.0,
          angle: phase2 === 0 ? 0.32 : 0.45,
          bend: 0.65,
          len: 0.92,
          raiseFront: true
        };
        leftLeg = { hx: 41.2, hy: 110.5, angle: 0.12, lift: -1.5, scaleY: 0.92 };
        rightLeg = { hx: 65.2, hy: 110.5, angle: -0.12, lift: -1.5, scaleY: 0.92 };
        break;

      case 'celebrate':
        eyeMode = 'celebrate';
        bodyShiftY += phase2 === 0 ? -3.0 : 0.0;
        showForegroundArms = true;
        leftArm = {
          sx: 29.0,
          sy: 86.0,
          angle: phase2 === 0 ? 2.25 : 1.95,
          bend: 0.72,
          len: 1.06,
          raiseFront: true
        };
        rightArm = {
          sx: 77.5,
          sy: 86.0,
          angle: phase2 === 0 ? -2.25 : -1.95,
          bend: 0.72,
          len: 1.06,
          raiseFront: true
        };
        leftLeg = { hx: 41.2, hy: 110.5, angle: 0.16, lift: phase2 === 0 ? -2.4 : 0, scaleY: 0.95 };
        rightLeg = { hx: 65.2, hy: 110.5, angle: -0.16, lift: phase2 === 0 ? -2.4 : 0, scaleY: 0.95 };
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
    TORSO_BOUNDS,
    VISOR_BASE,
    solvePose
  };
});

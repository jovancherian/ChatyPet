(function (root, factory) {
  const exported = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else {
    root.PetSprites = exported;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const GRID_W = 36;
  const GRID_H = 40;

  // Base 5-lobe cloud head (rows 0..24, 36 cols wide)
  // Fluffy scalloped cloud silhouette with luminous top rim matching picture_of_pet.png
  const HEAD_BASE = [
    '....................................',
    '...........SSSSSSSS.................',
    '.........SSHHHHHHHHSS...............',
    '........SHHLLLLLLLLLLSS..SSSS.......',
    '.......SHLLLLLLLLLLLLLLSSHHHHSS.....',
    '.......SLLLLLLLLLLLLLLLLLLLLLLHS....',
    '......SLLLLLLLLLLLLLLLLLLLLLLLLLS...',
    '....SSSLLLLLLLLLLLLLLLLLLLLLLLLLS...',
    '...SHLLLLLLLLLLLLLLLLLLLLLLLLLLLLS..',
    '..SHLLLLLLLLLLLLLLLLLLLLLLLLLLLLLHS.',
    '..SLLLLLLLLLLLLLLLLLLLLLLLLLLLLLLLS.',
    '..SLLLLLLLLLRRRRRRRRRRRRRRRLLLLLLLS.',
    '..SBBBBBBBBRvvvvvvvvvvvvvvvRBBBBBBD.',
    '..DBBBBBBBBRVVVVVVVVVVVVVVVVRBBBBBD.',
    '..DMBBBBBBRVVVVVVVVVVVVVVVVVVRBBBBD.',
    '...DMMBBBBRVVVVVVVVVVVVVVVVVVRMMBD..',
    '...DMMBBBBRVVVVVVVVVVVVVVVVVVRMBD...',
    '...DMMBBBBRVVVVVVVVVVVVVVVVVVRMBD...',
    '...DMMBBBBRVVVVVVVVVVVVVVVVVVRMD....',
    '....DMMBBBBRVVVVVVVVVVVVVVVVRMMD....',
    '....DSMMMMBBRVVVVVVVVVVVVVVRSMD.....',
    '.....DSSMMBBBRRRRRRRRRRRRRRSMD......',
    '......DDSSMMBBBBBBBBBBBBBBSSDD......',
    '........DDDSSSSSSSSSSSSSSDDD........',
    '...........DDDDDDDDDDDDDD...........'
  ];

  // Compact rounded torso (rows 24..33) with clean cyan ">_" emblem
  const TORSO_BASE = [
    '...........DDDDDDDDDDDD.............',
    '..........DBBBLLLLBBBBBD............',
    '.........DBBBBCBBBBBBBBBD...........',
    '.........DBBBBBWCBBBBBBBD...........',
    '.........DBBBBCWBBWCWBBBD...........',
    '.........DMBBBBBBBBBBBBMD...........',
    '..........DMMBBBBBBBBMMD............',
    '..........DSSMMMMMMMMSSD............',
    '...........DDDD..DDDDDD.............'
  ];

  // Visor eyes placed inside screen region (16x9 inner box at x=11, y=13)
  const EYES = {
    active: [
      '................',
      '................',
      '..CC............',
      '...CC...........',
      '....CC..........',
      '...CC...........',
      '..CC.....CCCCC..',
      '................',
      '................'
    ],
    wink: [
      '................',
      '................',
      '..CC............',
      '...CC...........',
      '....CC..........',
      '...CC....CCCC...',
      '..CC............',
      '................',
      '................'
    ],
    blink: [
      '................',
      '................',
      '................',
      '..C..C....C..C..',
      '..CCCC....CCCC..',
      '................',
      '................',
      '................',
      '................'
    ],
    lookDown: [
      '................',
      '................',
      '....CC..........',
      '...CC...........',
      '..CC.....CCCC...',
      '...CC...........',
      '....CC..........',
      '................',
      '................'
    ],
    poke: [
      '................',
      '................',
      '................',
      '..CCCC..........',
      '.........CCCCC..',
      '................',
      '................',
      '................',
      '................'
    ],
    dizzy: [
      '................',
      '................',
      '..........CC....',
      '..CCCC...CC.....',
      '........CC......',
      '.........CC.....',
      '..........CC....',
      '................',
      '................'
    ],
    celebrate: [
      '................',
      '................',
      '...CC......CC...',
      '..C..C....C..C..',
      '.C....C..C....C.',
      '................',
      '................',
      '................',
      '................'
    ],
    focused: [
      '................',
      '................',
      '................',
      '..C..C....C..C..',
      '...CC......CC...',
      '................',
      '................',
      '................',
      '................'
    ]
  };

  // Overlay stamp helper onto a 2D char buffer
  function createBuffer(w = GRID_W, h = GRID_H) {
    return Array.from({ length: h }, () => Array(w).fill('.'));
  }

  function stampLines(buf, lines, ox, oy) {
    for (let y = 0; y < lines.length; y++) {
      const ty = oy + y;
      if (ty < 0 || ty >= buf.length) continue;
      const row = lines[y];
      for (let x = 0; x < row.length; x++) {
        const tx = ox + x;
        if (tx < 0 || tx >= buf[0].length) continue;
        const ch = row[x];
        if (ch !== '.') buf[ty][tx] = ch;
      }
    }
  }

  function stampArm(buf, side, pose, frame = 0) {
    // Tucked rounded arms hugging torso sides
    if (pose === 'idle') {
      const left = ['..SS.', '.SLLD', '.DBBD', '.DMMD', '..DD.'];
      const right = ['.SS..', 'DLLS.', 'DBBD.', 'DMMD.', '.DD..'];
      stampLines(buf, left, 6, 26);
      stampLines(buf, right, 23, 26);
    } else if (pose === 'wave') {
      const upOffset = frame % 2 === 0 ? 0 : -1;
      const leftWave = ['.SS.', 'DLLS', 'DBBD', 'DMMD', '.DD.'];
      const rightIdle = ['.SS..', 'DLLS.', 'DBBD.', 'DMMD.', '.DD..'];
      stampLines(buf, leftWave, 3, 22 + upOffset);
      stampLines(buf, rightIdle, 23, 26);
    } else if (pose === 'celebrate') {
      const boost = frame % 2 === 0 ? -1 : 0;
      const leftUp = ['.SS.', 'DLLS', 'DBBD', 'DMMD', '.DD.'];
      const rightUp = ['.SS.', 'SLLD', 'DBBD', 'DMMD', '.DD.'];
      stampLines(buf, leftUp, 3, 20 + boost);
      stampLines(buf, rightUp, 28, 20 + boost);
    } else if (pose === 'drag') {
      const swing = frame % 2 === 0 ? 0 : 2;
      const leftFlail = ['.SS.', 'DLLS', 'DBBD', '.DD.'];
      const rightFlail = ['.SS.', 'SLLD', 'DBBD', '.DD.'];
      stampLines(buf, leftFlail, 4, 24 + swing);
      stampLines(buf, rightFlail, 27, 26 - swing);
    } else if (pose === 'walk') {
      const f = frame % 4;
      const lY = f === 1 ? 25 : f === 3 ? 28 : 26;
      const rY = f === 3 ? 25 : f === 1 ? 28 : 26;
      const arm = ['.SS.', 'DLLD', 'DBBD', '.DD.'];
      stampLines(buf, arm, 6, lY);
      stampLines(buf, arm, 24, rY);
    } else if (pose === 'typingLaptop') {
      const tap = frame % 2;
      const hand = ['.SS.', 'DLLD', 'DBBD', '.DD.'];
      stampLines(buf, hand, 8, 28 + tap);
      stampLines(buf, hand, 22, 29 - tap);
    } else if (pose === 'lookDown') {
      const arm = ['.SS.', 'DLLD', 'DMBD', '.DD.'];
      stampLines(buf, arm, 7, 27);
      stampLines(buf, arm, 23, 27);
    }
  }

  function stampLegs(buf, pose, frame = 0) {
    const leg = ['.DDD.', 'DBBBD', 'DMMMD', '.DDD.'];
    if (pose === 'idle' || pose === 'lookDown' || pose === 'typingLaptop') {
      stampLines(buf, leg, 11, 32);
      stampLines(buf, leg, 18, 32);
    } else if (pose === 'celebrate') {
      const hop = frame % 2 === 0 ? -1 : 0;
      stampLines(buf, leg, 11, 31 + hop);
      stampLines(buf, leg, 18, 31 + hop);
    } else if (pose === 'drag') {
      const kick = frame % 2 === 0 ? 1 : -1;
      stampLines(buf, leg, 11, 32 + kick);
      stampLines(buf, leg, 18, 32 - kick);
    } else if (pose === 'walk') {
      const f = frame % 4;
      const lX = f === 1 ? 10 : f === 3 ? 13 : 11;
      const rX = f === 3 ? 20 : f === 1 ? 17 : 18;
      const lY = f === 1 ? 31 : 32;
      const rY = f === 3 ? 31 : 32;
      stampLines(buf, leg, lX, lY);
      stampLines(buf, leg, rX, rY);
    }
  }

  function stampLaptop(buf, frame = 0) {
    // Mini glowing blue laptop held in front of torso while sending/working
    const g = frame % 2 === 0 ? 'W' : 'C';
    const laptop = [
      '....RRRRRRRRRR....',
      '...RllllllllllR...',
      '...RkkkkkkkkkkR...',
      '...Rkkkk' + g + 'kkkkkR...',
      '...Rkkkkk' + g + 'kkkkR...',
      '...Rkkkk' + g + 'kkkkkR...',
      '..RRRRRRRRRRRRRR..',
      '.RKKKKKKKKKKKKKKR.',
      '.RRRRRRRRRRRRRRRR.'
    ];
    stampLines(buf, laptop, 9, 28);
  }

  function stampSpark(buf, frame = 0) {
    // Yellow lightning/spark burst from reaction_to_touch.mp4
    const boltA = [
      '..YY.',
      '.YY..',
      'YYYy.',
      '..Yy.',
      '.Yy..'
    ];
    const boltB = [
      '.Y..Y',
      '..YY.',
      '.YYy.',
      '..y..',
      '.y.y.'
    ];
    stampLines(buf, frame % 2 === 0 ? boltA : boltB, 2, 10);
  }

  function stampPuff(buf, side, frame = 0) {
    const puff = frame % 2 === 0
      ? ['.PP.', 'PPPP', '.pp.']
      : ['..P.', '.PP.', '..p.'];
    if (side === 'topLeft') {
      stampLines(buf, puff, 2, 5);
    } else if (side === 'trail') {
      stampLines(buf, puff, 2, 33);
    }
  }

  /**
   * Composes a complete 36x40 sprite matrix for the requested mascot state + frame.
   */
  function composeSprite({
    state = 'idle',
    frame = 0,
    isBlinking = false,
    headOffsetY = 0,
    facing = 0
  } = {}) {
    const buf = createBuffer(GRID_W, GRID_H);

    // Determine pose parameters from state
    let armPose = 'idle';
    let legPose = 'idle';
    let eyeKey = isBlinking ? 'blink' : 'active';
    let headDy = headOffsetY;
    let headDx = 0;

    switch (state) {
      case 'idle':
        armPose = 'idle';
        legPose = 'idle';
        eyeKey = isBlinking ? 'blink' : 'active';
        break;
      case 'hover':
        armPose = 'wave';
        legPose = 'idle';
        eyeKey = isBlinking ? 'blink' : 'wink';
        break;
      case 'poke':
        armPose = 'drag';
        legPose = 'idle';
        eyeKey = 'poke';
        headDy += frame % 2 === 0 ? -1 : 0;
        break;
      case 'dragging':
        armPose = 'drag';
        legPose = 'drag';
        eyeKey = isBlinking ? 'blink' : 'active';
        break;
      case 'dizzy':
        armPose = 'idle';
        legPose = 'idle';
        eyeKey = 'dizzy';
        break;
      case 'walking':
        armPose = 'walk';
        legPose = 'walk';
        eyeKey = isBlinking ? 'blink' : 'active';
        headDx = facing >= 0 ? 1 : -1;
        headDy += frame % 2 === 0 ? 0 : 1;
        break;
      case 'typing':
        armPose = 'lookDown';
        legPose = 'lookDown';
        eyeKey = isBlinking ? 'blink' : 'lookDown';
        headDy += 1;
        break;
      case 'working':
        armPose = 'typingLaptop';
        legPose = 'typingLaptop';
        eyeKey = isBlinking ? 'blink' : 'focused';
        break;
      case 'celebrate':
        armPose = 'celebrate';
        legPose = 'celebrate';
        eyeKey = 'celebrate';
        headDy += frame % 2 === 0 ? -1 : 0;
        break;
      default:
        break;
    }

    // Draw back-to-front: legs -> torso -> head -> eyes -> arms (foreground for raised poses) -> props/particles
    stampLegs(buf, legPose, frame);
    stampLines(buf, TORSO_BASE, 0, 24);
    if (armPose !== 'celebrate' && armPose !== 'wave') {
      stampArm(buf, 'both', armPose, frame);
    }

    stampLines(buf, HEAD_BASE, headDx, headDy);
    const eyeLines = EYES[eyeKey] || EYES.active;
    const eyeDy = headDy + 13;
    stampLines(buf, eyeLines, 11 + headDx, eyeDy);

    if (armPose === 'celebrate' || armPose === 'wave') {
      stampArm(buf, 'both', armPose, frame);
    }

    if (state === 'working') {
      stampLaptop(buf, frame);
    }
    if (state === 'poke') {
      stampSpark(buf, frame);
    }
    if (state === 'dragging') {
      stampPuff(buf, 'topLeft', frame);
    }
    if (state === 'walking') {
      stampPuff(buf, 'trail', frame);
    }

    return buf;
  }

  return {
    GRID_W,
    GRID_H,
    HEAD_BASE,
    TORSO_BASE,
    EYES,
    composeSprite
  };
});

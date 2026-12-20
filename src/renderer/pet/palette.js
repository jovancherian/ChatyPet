(function (root, factory) {
  const exported = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else {
    root.PetPalette = exported;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  // Color system calibrated directly from Animations/picture_of_pet.png and reference frames.
  // Continuous vector fill/gradient stops + crisp dark outlines replace flat mosaic tiles.
  const PALETTE = {
    // Deep ink contours & internal surface creases
    outline: '#070b22',
    outlineSoft: '#121c52',
    creaseDark: '#101846',
    cloudCrestStroke: '#1a2d7c',
    cloudSideStroke: '#0d174d',

    // Cloud head satin 3D volumetric shading, crests & recessed valleys
    cloudCrestSpec: '#8eb5fb',
    cloudLobeLight: '#7ca6fb',
    cloudRimBright: '#88affc',
    cloudTopLight: '#719dfa',
    cloudMid: '#5882f6',
    cloudLowerMid: '#4166e3',
    cloudDeepShadow: '#233ba8',
    cloudChinShadow: '#172a82',
    cloudInnerLobeHighlight: 'rgba(142, 184, 255, 0.32)',
    cloudValleyShadow: 'rgba(22, 38, 128, 0.44)',

    // Rounded visor bezel & dark glass screen
    visorBezel: '#090d28',
    visorOuterGlow: '#3d63e6',
    visorBottomRim: '#6c98fc',
    visorTop: '#1c2556',
    visorMid: '#212b64',
    visorBottom: '#19214f',
    visorGlassSheen: 'rgba(116, 155, 255, 0.08)',

    // Phosphor cyan visor eyes & glow
    eyeCyan: '#8ffcff',
    eyeCyanCore: '#c8ffff',
    eyeGlow: 'rgba(105, 232, 255, 0.45)',

    // Torso, neck shadow & chest "> -" emblem
    neckShadow: '#0d174d',
    torsoTopLight: '#6b96fb',
    torsoMid: '#4e78f3',
    torsoEdgeShadow: '#2640b2',
    torsoBottomDark: '#1c2f8f',
    chestGlyph: '#eff7ff',
    chestGlyphGlow: 'rgba(139, 182, 255, 0.52)',

    // Curved mitten arms
    armHighlight: '#6e98fa',
    armMid: '#4d76f0',
    armShadow: '#243ca6',

    // Rounded legs, hip creases & smooth matte-soft shin highlight
    hipCreaseDark: '#0b1236',
    legTopShadow: '#233ba3',
    legMid: '#4c77f0',
    legToeHighlight: '#6b96fb',
    legToeGlint: '#7ea8fd',
    legSoleDark: '#1b2f88',

    // Darker trailing-leg occlusion shades for 3D cross-step depth separation
    legBackTopShadow: '#16276f',
    legBackMid: '#3052c4',
    legBackHighlight: '#4b73e4',
    legBackSoleDark: '#101d5c',

    // Compact oval drop shadow beneath feet (visible on both light and dark wallpapers)
    shadowFill: 'rgba(26, 28, 36, 0.72)',
    shadowCore: 'rgba(10, 10, 14, 0.85)',

    // Props & reaction particles
    laptopOutline: '#090e29',
    laptopBackLight: '#3b64db',
    laptopBackDark: '#203b9a',
    laptopRim: '#6e96f8',
    laptopGlyph: '#e8f6ff',
    sparkBright: '#fff69b',
    sparkAmber: '#ffce47',
    sparkOutline: '#b87400',
    puffWhite: 'rgba(255, 255, 255, 0.92)',
    puffSoft: 'rgba(198, 222, 255, 0.65)'
  };

  return { PALETTE };
});

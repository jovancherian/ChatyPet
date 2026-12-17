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
    // Deep ink contours & anatomical creases
    outline: '#070b22',
    outlineSoft: '#121c52',
    creaseDark: '#101846',

    // Cloud head volumetric shading & top rim lighting
    cloudRimBright: '#8cb5f8',
    cloudTopLight: '#719efa',
    cloudMid: '#5a84f6',
    cloudLowerMid: '#466ee8',
    cloudDeepShadow: '#2a46b8',
    cloudChinShadow: '#1d3291',
    cloudInnerLobeHighlight: 'rgba(155, 194, 255, 0.34)',

    // Rounded visor bezel & dark glass screen
    visorBezel: '#0a0f2b',
    visorOuterGlow: '#3d63e6',
    visorBottomRim: '#547ef2',
    visorTop: '#1d2658',
    visorMid: '#222d68',
    visorBottom: '#1b2352',
    visorGlassSheen: 'rgba(116, 155, 255, 0.09)',

    // Phosphor cyan visor eyes & glow
    eyeCyan: '#8ffcff',
    eyeCyanCore: '#c8ffff',
    eyeGlow: 'rgba(105, 232, 255, 0.45)',

    // Torso, neck shadow & chest "> -" emblem
    neckShadow: '#122063',
    torsoTopLight: '#6893fc',
    torsoMid: '#4f79f4',
    torsoEdgeShadow: '#2d4ac2',
    torsoBottomDark: '#233b9e',
    chestGlyph: '#eff7ff',
    chestGlyphGlow: 'rgba(139, 182, 255, 0.55)',

    // Curved mitten arms
    armHighlight: '#749dfb',
    armMid: '#4d76f0',
    armShadow: '#2945b2',

    // Rounded legs & glossy toe gleam
    legTopShadow: '#2d49ba',
    legMid: '#4c77f0',
    legToeHighlight: '#7ea9fd',
    legToeGlint: '#9cc1ff',
    legSoleDark: '#1b2f88',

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

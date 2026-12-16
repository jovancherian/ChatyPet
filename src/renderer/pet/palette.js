(function (root, factory) {
  const exported = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else {
    root.PetPalette = exported;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  // Exact colors sampled from Animations/picture_of_pet.png and reference clips
  const PALETTE = {
    '.': null,
    'O': '#141a42', // deepest outline
    'D': '#223175', // deep navy shadow rim
    'S': '#3b5bd8', // dark shaded blue
    'M': '#4c71ea', // lower mid blue
    'B': '#5a80f1', // core body blue
    'L': '#739df9', // upper cloud light blue
    'H': '#8ab0fd', // top crest highlight
    'R': '#0e1435', // visor bezel outline
    'V': '#192252', // visor screen background
    'v': '#243170', // visor subtle top glint
    'C': '#94ffff', // glowing cyan phosphor
    'W': '#e8ffff', // cyan core highlight
    'K': '#2a4594', // mini laptop chassis dark
    'k': '#4f75ed', // mini laptop lid blue
    'l': '#8ab0fd', // mini laptop rim highlight
    'Y': '#fff59d', // poke spark bright
    'y': '#ffd54f', // poke spark amber
    'P': '#ffffff', // motion puff white
    'p': '#cfe2ff'  // motion puff soft edge
  };

  return { PALETTE };
});

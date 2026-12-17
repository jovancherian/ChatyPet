const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const builtExe = path.join(rootDir, 'dist', 'ChatyPet.exe');
const targetExe = path.join(rootDir, 'ChatyPet.exe');

if (!fs.existsSync(builtExe)) {
  console.error(`Expected build artifact not found at: ${builtExe}`);
  process.exit(1);
}

fs.copyFileSync(builtExe, targetExe);
const sizeMb = (fs.statSync(targetExe).size / (1024 * 1024)).toFixed(2);
console.log(`Copied ${builtExe} -> ${targetExe} (${sizeMb} MB)`);

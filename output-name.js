const path = require('node:path');
function outputName(source, mode) {
  const stem = path.parse(source).name;
  return stem + (mode === 'original' ? '' : '_encoded') + '.mp4';
}
function suggestedPath(source, mode) {
  return path.join(path.dirname(source), outputName(source, mode));
}
module.exports = { outputName, suggestedPath };

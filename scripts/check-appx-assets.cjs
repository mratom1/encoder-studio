'use strict';

const fs = require('node:fs');
const path = require('node:path');

const assetsDir = path.join(__dirname, '..', 'build', 'appx');
const scales = [100, 125, 150, 200, 400];
const required = {
  StoreLogo: [50, 50],
  Square44x44Logo: [44, 44],
  Square150x150Logo: [150, 150],
  Wide310x150Logo: [310, 150],
};

function pngSize(file) {
  const data = fs.readFileSync(file);
  if (
    data.length < 26 ||
    data.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
    data.toString('ascii', 12, 16) !== 'IHDR'
  ) {
    throw new Error(`Not a valid PNG: ${path.relative(process.cwd(), file)}`);
  }
  return [data.readUInt32BE(16), data.readUInt32BE(20)];
}

for (const [stem, [baseWidth, baseHeight]] of Object.entries(required)) {
  for (const scale of scales) {
    const expected = [
      Math.round((baseWidth * scale) / 100),
      Math.round((baseHeight * scale) / 100),
    ];
    const names = [`${stem}.scale-${scale}.png`];
    if (scale === 100) names.push(`${stem}.png`);

    for (const name of names) {
      const file = path.join(assetsDir, name);
      if (!fs.existsSync(file)) {
        throw new Error(`Required Store icon is missing: ${path.relative(process.cwd(), file)}`);
      }
      const actual = pngSize(file);
      if (actual[0] !== expected[0] || actual[1] !== expected[1]) {
        throw new Error(
          `${name} must be ${expected[0]}x${expected[1]}, found ${actual[0]}x${actual[1]}`,
        );
      }
    }
  }
}

console.log('APPX Store logos and Windows scale variants are present with expected dimensions.');

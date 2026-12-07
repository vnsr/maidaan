#!/bin/bash
# Assemble the GitHub Pages / PWA bundle into one zip
set -e
cd "$(dirname "$0")/.."
node build.mjs
rm -rf release && mkdir -p release/maidaan-pwa
R=release/maidaan-pwa
cp dist/pwa/index.html $R/
cp pwa/sw.js pwa/manifest.webmanifest pwa/README.md $R/
mkdir -p $R/icons && cp dist/pwa/icons/*.png $R/icons/
touch $R/.nojekyll
{ echo "three.js"; echo "https://github.com/mrdoob/three.js"; echo; cat node_modules/three/LICENSE; } > $R/THIRD_PARTY_LICENSES.txt
mkdir -p $R/source && cp -r src tpl build.mjs $R/source/ && mkdir -p $R/source/scripts && cp scripts/icons.py scripts/package.sh $R/source/scripts/ && cp -r pwa $R/source/
cat > $R/source/package.json <<'PKG'
{
  "name": "maidaan-cricket",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "scripts": { "build": "node build.mjs" },
  "dependencies": { "three": "0.187.0" },
  "devDependencies": { "esbuild": "0.28.2" }
}
PKG
rm -f $R/source/src/package.json
(cd release && rm -f maidaan-pwa.zip && zip -qr maidaan-pwa.zip maidaan-pwa)
ls -la release/ && unzip -l release/maidaan-pwa.zip | tail -3

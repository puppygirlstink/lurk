import { build } from 'esbuild';
import { readFileSync as read, writeFileSync } from 'node:fs';
const font = (f, name, w) => `@font-face{font-family:"${name}";font-weight:${w};src:url(data:font/woff2;base64,${read('node_modules/' + f).toString('base64')}) format("woff2")}`;
const css = font('@fontsource-variable/overpass/files/overpass-latin-wght-normal.woff2', 'Overpass', '100 900') + font('@fontsource/overpass-mono/files/overpass-mono-latin-700-normal.woff2', 'Overpass Mono', 700) + read('src/style.css', 'utf8');
const js = (await build({ entryPoints: ['src/app.js'], bundle: true, minify: true, write: false, format: 'iife', target: 'es2022', legalComments: 'inline' })).outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
writeFileSync('index.html', read('src/index.html', 'utf8').replace('/*CSS*/', () => css).replace('/*JS*/', () => js));
console.log('index.html', Math.round(read('index.html').length / 1024) + ' KB');

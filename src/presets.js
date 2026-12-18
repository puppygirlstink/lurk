export const DEFAULTS = {
  detect: 'motion', sens: 0.62, min: 0.12, max: 24, merge: 0.3, split: 0.35, hold: 0.35, steady: 0.4, pick: '#e8602c',
  look: 'original', only: false, level: 1, cell: 14, chars: 'classic', custom: 'LURK', inkSrc: true, ink: '#ffffff', paper: '#000000',
  fill: 'same', shape: 'box', square: false, grow: 1.1, line: 2, color: '#ffffff', label: 'id', words: 'target {id}', text: 15, tag: false, links: 'none', trail: 0,
  shift: 0, glow: 0, scan: 0, grain: 0, ghost: 0, stamp: false,
  tones: 'grey', zone: 'off', cut: 0.5, soft: 0.15, sweep: 0, pace: 1, beam: '#35f0d0', fog: 0, fogc: '#c9d6dd', dsize: 392, dsteady: 0.5, dsync: true,
};
// Presets change the look only; detection stays as the user tuned it unless listed here.
export const PRESETS = [
  ['Tagged', { fill: 'mono', tag: true }],
  ['Web', { look: 'mono', level: 0.75, links: 'near', split: 0.12, square: true, grow: 0.7, line: 1.5, text: 12, color: '#ffd400' }],
  ['Negative', { fill: 'invert', shape: 'none', split: 0.14, label: 'none', grow: 1.2 }],
  ['Typed', { look: 'ascii', shape: 'none', label: 'none', cell: 13 }],
  ['Type in motion', { look: 'ascii', only: true, shape: 'none', label: 'none', cell: 12, chars: 'letters' }],
  ['Heat seeker', { look: 'mono', level: 0.6, fill: 'heat', shape: 'corners', grow: 1.3, color: '#ff5a1f' }],
  ['Magnifier', { fill: 'zoom', shape: 'circle', grow: 1.5, line: 4, max: 6, split: 0.6, label: 'none' }],
  ['Newsprint', { look: 'dots', inkSrc: false, ink: '#161616', paper: '#f3ecdc', cell: 9, fill: 'original', color: '#e0281b', line: 4, text: 18, tag: true }],
  ['Blueprint', { look: 'edges', inkSrc: false, ink: '#e6f1ff', paper: '#1546b8', cell: 11, links: 'chain', label: 'xy', line: 1.5, split: 0.2 }],
  ['Comets', { look: 'mono', level: 0.28, shape: 'none', label: 'none', trail: 0.6, line: 4, color: '#ff7ab8', glow: 0.7, split: 0.2 }],
  ['One bit', { look: 'dither', inkSrc: false, ink: '#ffe9c9', paper: '#3a1030', cell: 15, shape: 'corners', color: '#ffe9c9', label: 'size' }],
  ['Bad tape', { look: 'vivid', shift: 0.45, scan: 0.5, grain: 0.45, glow: 0.3, shape: 'corners', stamp: true, text: 18 }],
  ['Censored', { fill: 'mosaic', shape: 'none', label: 'none', cell: 34, grow: 1.35, merge: 0.6, split: 1, hold: 0.8 }],
  ['Depth map', { look: 'depth', shape: 'none', label: 'none' }],
  ['Typed person', { look: 'ascii', cell: 12, zone: 'near', shape: 'none', label: 'none' }],
  ['Typed room', { look: 'ascii', cell: 14, zone: 'far', shape: 'none', label: 'none' }],
  ['Room scan', { look: 'mono', level: 0.45, sweep: 0.9, glow: 0.25, shape: 'none', label: 'none' }],
  ['Spotlight', { look: 'mono', level: 0.18, fill: 'original', shape: 'none', label: 'none', grow: 1.25, ghost: 0.45 }],
];
const L = { same: 'Nothing', original: 'Original', mono: 'Black & white', invert: 'Negative', vivid: 'Vivid', heat: 'Heat', mosaic: 'Mosaic', ascii: 'ASCII', dots: 'Dots', dither: 'Dither', edges: 'Edges', duotone: 'Two-tone', zoom: 'Zoomed in', depth: 'Depth' };
const looks = k => k.split(' ').map(v => [v, L[v]]);
const uses = (S, ...l) => l.includes(S.look) || l.includes(S.fill);
const inked = S => uses(S, 'duotone') || (S.tones === 'ink' && uses(S, 'depth')) || (!S.inkSrc && uses(S, 'ascii', 'dots', 'dither', 'edges'));
const R = (key, name, min, max, step, when) => ({ type: 'range', key, name, min, max, step, when });
const P = (key, name, opts, when) => ({ type: 'pick', key, name, opts, when });
const C = (key, name, when) => ({ type: 'check', key, name, when });
const K = (key, name, when) => ({ type: 'color', key, name, when });
export const SECTIONS = [
  ['Follow', [
    P('detect', 'Look for', [['motion', 'Movement'], ['bright', 'Bright areas'], ['dark', 'Dark areas'], ['colour', 'A colour']]),
    K('pick', 'Colour to follow (or click the picture)', S => S.detect === 'colour'),
    R('sens', 'Sensitivity', 0, 1, 0.01), R('split', 'Largest box', 0.03, 1, 0.01), R('min', 'Ignore smaller than', 0.02, 3, 0.02), R('max', 'How many at once', 1, 80, 1),
    R('merge', 'Join neighbours', 0, 1, 0.01), R('steady', 'Smoothness', 0, 1, 0.01), R('hold', 'Keep after losing', 0, 2, 0.05)]],
  ['Picture', [
    P('look', 'Style', looks('original mono invert vivid heat mosaic ascii dots dither edges duotone depth')),
    C('only', 'Style only what is moving or matched', S => S.look !== 'original'),
    R('level', 'Brightness', 0, 1, 0.01)]],
  ['Inside the boxes', [P('fill', 'Style', looks('same original mono invert vivid heat mosaic ascii dots dither edges duotone zoom depth'))]],
  ['Texture', [
    R('cell', 'Character, dot or tile size', 5, 60, 1, S => uses(S, 'ascii', 'dots', 'mosaic', 'dither', 'edges')),
    P('chars', 'Characters', [['classic', 'Classic'], ['binary', '01'], ['digits', '0–9'], ['letters', 'A–Z'], ['blocks', 'Blocks'], ['lines', 'Lines'], ['braille', 'Braille'], ['symbols', 'Shapes'], ['kana', 'Kana'], ['custom', 'Your own']], S => uses(S, 'ascii')),
    { type: 'text', key: 'custom', name: 'Your characters', when: S => uses(S, 'ascii') && S.chars === 'custom' },
    C('inkSrc', 'Use the picture’s colours', S => uses(S, 'ascii', 'dots', 'dither', 'edges')),
    K('ink', 'Ink', inked), K('paper', 'Paper', inked)], S => uses(S, 'ascii', 'dots', 'mosaic', 'dither', 'edges', 'duotone') || inked(S)],
  ['Depth', [
    P('zone', 'Style the picture', [['off', 'Everywhere'], ['near', 'Only near'], ['far', 'Only far']], S => S.look !== 'original' || S.level < 1),
    R('cut', 'Where near ends', 0, 1, 0.01, S => S.zone !== 'off'), R('soft', 'Edge softness', 0, 1, 0.01, S => S.zone !== 'off'),
    P('tones', 'Depth map colours', [['grey', 'White to black'], ['heat', 'Heat'], ['ink', 'Ink and paper']], S => uses(S, 'depth')),
    R('sweep', 'Scan line', 0, 1, 0.01), R('pace', 'Scan speed', 0.1, 4, 0.1, S => S.sweep > 0), K('beam', 'Scan colour', S => S.sweep > 0),
    R('fog', 'Fog', 0, 1, 0.01), K('fogc', 'Fog colour', S => S.fog > 0),
    P('dsize', 'Depth detail', [[308, 'Fast'], [392, 'Normal'], [518, 'Fine']]), R('dsteady', 'Depth steadiness', 0, 1, 0.01), C('dsync', 'Keep picture and depth in step')]],
  ['Outlines and labels', [
    P('shape', 'Outline', [['box', 'Box'], ['corners', 'Corners'], ['circle', 'Circle'], ['cross', 'Cross'], ['none', 'None']]),
    P('links', 'Connect', [['none', 'Off'], ['near', 'Nearest'], ['chain', 'Chain'], ['all', 'Everything']]),
    P('label', 'Label', [['none', 'None'], ['id', 'Number'], ['xy', 'Position'], ['size', 'Size'], ['custom', 'Your own']]),
    { type: 'text', key: 'words', name: 'Label text. {id} {x} {y} {size} {speed} fill in', when: S => S.label === 'custom' },
    K('color', 'Colour'), R('line', 'Thickness', 0.5, 12, 0.5), R('text', 'Label size', 8, 60, 1, S => S.label !== 'none'),
    C('tag', 'Solid label background', S => S.label !== 'none'), C('square', 'Keep boxes square', S => S.shape !== 'circle'),
    R('grow', 'Box scale', 0.3, 3, 0.05), R('trail', 'Trails', 0, 1, 0.01)]],
  ['Finish', [R('ghost', 'Ghosting', 0, 1, 0.01), R('shift', 'Colour split', 0, 1, 0.01), R('glow', 'Glow', 0, 1, 0.01), R('scan', 'Scanlines', 0, 1, 0.01), R('grain', 'Grain', 0, 1, 0.01), C('stamp', 'Burn in the time')]],
];

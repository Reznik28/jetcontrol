'use strict';
/*
 * Código QR mínimo, sin dependencias (modo byte, corrección M, versiones 1 a 10: hasta ~210 caracteres).
 * Solo se usa en el aviso que ve quien abre la app desde un computador. qrSvg(texto) → <svg> listo para insertar.
 */
(function () {
  const EXP = new Array(512); const LOG = new Array(256);
  for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
  function rsGen(n) {
    let g = [1];
    for (let i = 0; i < n; i++) {
      const ng = new Array(g.length + 1).fill(0);
      for (let j = 0; j < g.length; j++) { ng[j] ^= g[j]; ng[j + 1] ^= mul(g[j], EXP[i]); }
      g = ng;
    }
    return g;
  }
  function rsEc(data, n) {
    const g = rsGen(n); const r = new Array(n).fill(0);
    for (const d of data) { const f = d ^ r.shift(); r.push(0); for (let j = 0; j < n; j++) r[j] ^= mul(g[j + 1], f); }
    return r;
  }
  // [códigos de corrección por bloque, [[bloques, datos por bloque], …]] para el nivel M
  const VER = [null, [10, [[1, 16]]], [16, [[1, 28]]], [26, [[1, 44]]], [18, [[2, 32]]], [24, [[2, 43]]], [16, [[4, 27]]],
    [18, [[4, 31]]], [22, [[2, 38], [2, 39]]], [22, [[3, 36], [2, 37]]], [26, [[4, 43], [1, 44]]]];
  const ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
  const MASK = [
    (r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
    (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
    (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
  ];

  function codewords(bytes) {
    let v = 1;
    for (; v <= 10; v++) {
      const cap = VER[v][1].reduce((a, [n, d]) => a + n * d, 0);
      if (4 + (v < 10 ? 8 : 16) + 8 * bytes.length <= cap * 8) break;
    }
    if (v > 10) throw new Error('Texto demasiado largo para el código QR');
    const [ecn, groups] = VER[v];
    const cap = groups.reduce((a, [n, d]) => a + n * d, 0);
    const bits = [];
    const put = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    put(4, 4); put(bytes.length, v < 10 ? 8 : 16);
    for (const b of bytes) put(b, 8);
    put(0, Math.min(4, cap * 8 - bits.length));
    while (bits.length % 8) bits.push(0);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
    for (let p = 0; data.length < cap; p++) data.push(p % 2 ? 0x11 : 0xec);
    const blocks = []; let k = 0;
    for (const [n, d] of groups) for (let i = 0; i < n; i++) { const blk = data.slice(k, k + d); k += d; blocks.push({ d: blk, e: rsEc(blk, ecn) }); }
    const out = [];
    const maxD = Math.max(...blocks.map((b) => b.d.length));
    for (let i = 0; i < maxD; i++) for (const b of blocks) if (i < b.d.length) out.push(b.d[i]);
    for (let i = 0; i < ecn; i++) for (const b of blocks) out.push(b.e[i]);
    return { v, out };
  }

  function matrix(text) {
    const { v, out } = codewords(new TextEncoder().encode(text));
    const n = 17 + 4 * v;
    const m = Array.from({ length: n }, () => new Array(n).fill(false));
    const f = Array.from({ length: n }, () => new Array(n).fill(false));
    const set = (x, y, dark) => { m[y][x] = !!dark; f[y][x] = true; };
    // buscadores (con su separador)
    for (const [ox, oy] of [[0, 0], [n - 7, 0], [0, n - 7]]) {
      for (let dy = -1; dy <= 7; dy++) for (let dx = -1; dx <= 7; dx++) {
        const x = ox + dx; const y = oy + dy;
        if (x < 0 || y < 0 || x >= n || y >= n) continue;
        const inside = dx >= 0 && dx <= 6 && dy >= 0 && dy <= 6;
        set(x, y, inside && (dx === 0 || dx === 6 || dy === 0 || dy === 6 || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4)));
      }
    }
    for (let i = 8; i < n - 8; i++) { set(i, 6, i % 2 === 0); set(6, i, i % 2 === 0); }
    const al = ALIGN[v]; const last = al.length - 1;
    for (const [i, y] of al.entries()) for (const [j, x] of al.entries()) {
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) continue; // esquinas de los buscadores
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
    // zonas de formato y versión (se escriben al final)
    for (let i = 0; i < 9; i++) { f[8][i] = true; f[i][8] = true; }
    for (let i = 0; i < 8; i++) { f[8][n - 1 - i] = true; f[n - 1 - i][8] = true; }
    if (v >= 7) {
      let rem = v; for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
      const vb = (v << 12) | rem;
      for (let i = 0; i < 18; i++) { const bit = (vb >>> i) & 1; const a = n - 11 + (i % 3); const b = Math.floor(i / 3); set(a, b, bit); set(b, a, bit); }
    }
    // datos en zigzag desde abajo a la derecha
    const bits = []; for (const c of out) for (let i = 7; i >= 0; i--) bits.push((c >>> i) & 1);
    let bi = 0;
    for (let right = n - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < n; vert++) {
        for (let j = 0; j < 2; j++) {
          const x = right - j; const up = ((right + 1) & 2) === 0; const y = up ? n - 1 - vert : vert;
          if (!f[y][x]) { m[y][x] = bi < bits.length ? bits[bi] === 1 : false; bi++; }
        }
      }
    }
    const withMask = (k) => {
      const g = m.map((row, y) => row.map((d, x) => (f[y][x] ? d : d !== MASK[k](y, x))));
      const data = k; let rem = data; for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      const fb = ((data << 10) | rem) ^ 0x5412;
      const s = (x, y, i) => { g[y][x] = ((fb >>> i) & 1) === 1; };
      for (let i = 0; i <= 5; i++) s(8, i, i);
      s(8, 7, 6); s(8, 8, 7); s(7, 8, 8);
      for (let i = 9; i < 15; i++) s(14 - i, 8, i);
      for (let i = 0; i < 8; i++) s(n - 1 - i, 8, i);
      for (let i = 8; i < 15; i++) s(8, n - 15 + i, i);
      g[n - 8][8] = true;
      return g;
    };
    const penalty = (g) => {
      let p = 0; let dark = 0;
      const line = (get) => {
        for (let a = 0; a < n; a++) {
          let run = 1;
          for (let b = 1; b <= n; b++) {
            if (b < n && get(a, b) === get(a, b - 1)) run++;
            else { if (run >= 5) p += run - 2; run = 1; }
          }
          for (let b = 0; b + 11 <= n; b++) {
            const s = Array.from({ length: 11 }, (_, i) => (get(a, b + i) ? 1 : 0)).join('');
            if (s === '10111010000' || s === '00001011101') p += 40;
          }
        }
      };
      line((a, b) => g[a][b]); line((a, b) => g[b][a]);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        if (g[y][x]) dark++;
        if (y < n - 1 && x < n - 1 && g[y][x] === g[y][x + 1] && g[y][x] === g[y + 1][x] && g[y][x] === g[y + 1][x + 1]) p += 3;
      }
      return p + Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
    };
    let best = null; let bestP = Infinity;
    for (let k = 0; k < 8; k++) { const g = withMask(k); const p = penalty(g); if (p < bestP) { best = g; bestP = p; } }
    return best;
  }

  window.qrSvg = function qrSvg(text, label = 'Código QR') {
    const g = matrix(text); const n = g.length; const q = 4;
    let d = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (g[y][x]) d += `M${x + q} ${y + q}h1v1h-1z`;
    return `<svg class="qr" viewBox="0 0 ${n + 2 * q} ${n + 2 * q}" role="img" aria-label="${label}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#16191d"/></svg>`;
  };
}());

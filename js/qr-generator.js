(() => {
  'use strict';

  // ISO/IEC 18004 QR Code Generator (Byte mode, ECC Level M, Versions 1..10)
  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  (() => {
    let x = 1;
    for (let i = 0; i < 255; i += 1) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i += 1) {
      EXP[i] = EXP[i - 255];
    }
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return EXP[LOG[a] + LOG[b]];
  }

  function rsGeneratorPoly(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i += 1) {
      const next = new Array(poly.length + 1).fill(0);
      const factor = EXP[i];
      for (let j = 0; j < poly.length; j += 1) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsRemainder(dataBytes, ecCount) {
    const gen = rsGeneratorPoly(ecCount);
    const res = new Array(dataBytes.length + ecCount).fill(0);
    for (let i = 0; i < dataBytes.length; i += 1) res[i] = dataBytes[i];
    for (let i = 0; i < dataBytes.length; i += 1) {
      const coef = res[i];
      if (coef !== 0) {
        for (let j = 1; j < gen.length; j += 1) {
          res[i + j] ^= gfMul(gen[j], coef);
        }
      }
    }
    return res.slice(dataBytes.length);
  }

  // Versions 1..10 (ECC Level M): [dataBytesCap, ecPerBlock, blocksG1, dataG1, blocksG2, dataG2, alignCoords]
  const VERSION_SPECS = [
    null,
    [16, 10, 1, 16, 0, 0, []],
    [28, 16, 1, 28, 0, 0, [6, 18]],
    [44, 26, 1, 44, 0, 0, [6, 22]],
    [64, 18, 2, 32, 0, 0, [6, 26]],
    [86, 24, 2, 43, 0, 0, [6, 30]],
    [108, 16, 4, 27, 0, 0, [6, 34]],
    [124, 18, 4, 31, 0, 0, [6, 22, 38]],
    [154, 22, 2, 38, 2, 39, [6, 24, 42]],
    [182, 22, 3, 36, 2, 37, [6, 26, 46]],
    [216, 26, 4, 43, 1, 44, [6, 28, 50]],
  ];

  function toUtf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') {
      return Array.from(new TextEncoder().encode(String(str || '')));
    }
    const s = unescape(encodeURIComponent(String(str || '')));
    const arr = [];
    for (let i = 0; i < s.length; i += 1) arr.push(s.charCodeAt(i));
    return arr;
  }

  function encodeData(bytes) {
    let ver = 1;
    for (; ver < VERSION_SPECS.length; ver += 1) {
      const cap = VERSION_SPECS[ver][0];
      const headerBits = ver <= 9 ? 4 + 8 : 4 + 16;
      const neededBytes = Math.ceil((headerBits + bytes.length * 8) / 8);
      if (neededBytes <= cap) break;
    }
    if (ver >= VERSION_SPECS.length) {
      throw new Error('URL demasiado larga para QR (máx. ~210 bytes).');
    }

    const spec = VERSION_SPECS[ver];
    const [dataCap, ecPerBlock, b1, d1, b2, d2] = spec;
    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i -= 1) {
        bits.push((val >>> i) & 1);
      }
    };

    pushBits(0b0100, 4); // Byte mode
    pushBits(bytes.length, ver <= 9 ? 8 : 16);
    bytes.forEach((b) => pushBits(b, 8));

    const maxBits = dataCap * 8;
    const term = Math.min(4, maxBits - bits.length);
    pushBits(0, term);
    while (bits.length % 8 !== 0) bits.push(0);

    const dataCodewords = [];
    for (let i = 0; i < bits.length; i += 8) {
      let byteVal = 0;
      for (let b = 0; b < 8; b += 1) byteVal = (byteVal << 1) | bits[i + b];
      dataCodewords.push(byteVal);
    }
    const pads = [0xec, 0x11];
    let pIdx = 0;
    while (dataCodewords.length < dataCap) {
      dataCodewords.push(pads[pIdx % 2]);
      pIdx += 1;
    }

    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (let i = 0; i < b1; i += 1) {
      const blk = dataCodewords.slice(offset, offset + d1);
      offset += d1;
      dataBlocks.push(blk);
      ecBlocks.push(rsRemainder(blk, ecPerBlock));
    }
    for (let i = 0; i < b2; i += 1) {
      const blk = dataCodewords.slice(offset, offset + d2);
      offset += d2;
      dataBlocks.push(blk);
      ecBlocks.push(rsRemainder(blk, ecPerBlock));
    }

    const interleaved = [];
    const maxDataLen = Math.max(d1, d2);
    for (let i = 0; i < maxDataLen; i += 1) {
      dataBlocks.forEach((blk) => {
        if (i < blk.length) interleaved.push(blk[i]);
      });
    }
    for (let i = 0; i < ecPerBlock; i += 1) {
      ecBlocks.forEach((blk) => {
        if (i < blk.length) interleaved.push(blk[i]);
      });
    }

    return { version: ver, codewords: interleaved };
  }

  function buildMatrixBase(version) {
    const size = version * 4 + 17;
    const modules = Array.from({ length: size }, () => new Array(size).fill(false));
    const isFunc = Array.from({ length: size }, () => new Array(size).fill(false));

    const setFunc = (r, c, dark) => {
      if (r < 0 || r >= size || c < 0 || c >= size) return;
      modules[r][c] = Boolean(dark);
      isFunc[r][c] = true;
    };

    const drawFinder = (topR, leftC) => {
      for (let dr = -1; dr <= 7; dr += 1) {
        for (let dc = -1; dc <= 7; dc += 1) {
          const r = topR + dr;
          const c = leftC + dc;
          if (r < 0 || r >= size || c < 0 || c >= size) continue;
          const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
          const inBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
          const inCore = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
          setFunc(r, c, inOuter && (inBorder || inCore));
        }
      }
    };

    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Alignment patterns
    const coords = VERSION_SPECS[version][6];
    for (let i = 0; i < coords.length; i += 1) {
      for (let j = 0; j < coords.length; j += 1) {
        const cr = coords[i];
        const cc = coords[j];
        if (isFunc[cr][cc]) continue;
        for (let dr = -2; dr <= 2; dr += 1) {
          for (let dc = -2; dc <= 2; dc += 1) {
            const dark = Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0);
            setFunc(cr + dr, cc + dc, dark);
          }
        }
      }
    }

    // Timing patterns
    for (let i = 8; i < size - 8; i += 1) {
      if (!isFunc[6][i]) setFunc(6, i, i % 2 === 0);
      if (!isFunc[i][6]) setFunc(i, 6, i % 2 === 0);
    }

    // Dark module + reserve format info
    setFunc(size - 8, 8, true);
    for (let i = 0; i < 9; i += 1) {
      if (i !== 6) {
        if (!isFunc[8][i]) setFunc(8, i, false);
        if (!isFunc[i][8]) setFunc(i, 8, false);
      }
    }
    for (let i = 0; i < 8; i += 1) {
      setFunc(8, size - 1 - i, false);
      setFunc(size - 1 - i, 8, false);
    }

    // Version info for Version 7+ (18-bit BCH(18,6) mod 0x1f25)
    if (version >= 7) {
      let rem = version << 12;
      for (let i = 5; i >= 0; i -= 1) {
        if ((rem >>> (i + 12)) & 1) rem ^= 0x1f25 << i;
      }
      const verBits = (version << 12) | rem;
      for (let i = 0; i < 18; i += 1) {
        const dark = ((verBits >>> i) & 1) === 1;
        const a = Math.floor(i / 3);
        const b = size - 11 + (i % 3);
        setFunc(a, b, dark);
        setFunc(b, a, dark);
      }
    }

    return { size, modules, isFunc };
  }

  function placeCodewords(size, modules, isFunc, codewords) {
    let bitIdx = 0;
    const totalBits = codewords.length * 8;
    let upward = true;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let step = 0; step < size; step += 1) {
        const r = upward ? size - 1 - step : step;
        for (let offset = 0; offset < 2; offset += 1) {
          const c = right - offset;
          if (!isFunc[r][c]) {
            let bit = false;
            if (bitIdx < totalBits) {
              const byteVal = codewords[bitIdx >>> 3];
              bit = ((byteVal >>> (7 - (bitIdx & 7))) & 1) === 1;
            }
            modules[r][c] = bit;
            bitIdx += 1;
          }
        }
      }
      upward = !upward;
    }
  }

  function formatBitsForMask(mask) {
    // ECC Level M = 00
    const data = (0b00 << 3) | (mask & 7);
    let rem = data << 10;
    for (let i = 4; i >= 0; i -= 1) {
      if ((rem >>> (i + 10)) & 1) rem ^= 0x537 << i;
    }
    return ((data << 10) | rem) ^ 0x5412;
  }

  function applyMaskAndFormat(size, baseModules, isFunc, mask) {
    const grid = baseModules.map((row) => row.slice());
    const maskPred = (r, c) => {
      switch (mask) {
        case 0: return (r + c) % 2 === 0;
        case 1: return r % 2 === 0;
        case 2: return c % 3 === 0;
        case 3: return (r + c) % 3 === 0;
        case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
        case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
        case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
        default: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
      }
    };

    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        if (!isFunc[r][c] && maskPred(r, c)) {
          grid[r][c] = !grid[r][c];
        }
      }
    }

    const fmt = formatBitsForMask(mask);
    for (let i = 0; i < 6; i += 1) {
      const dark = ((fmt >>> i) & 1) === 1;
      grid[8][i] = dark;
      grid[size - 1 - i][8] = dark;
    }
    grid[8][7] = ((fmt >>> 6) & 1) === 1;
    grid[size - 7][8] = ((fmt >>> 6) & 1) === 1;
    grid[8][8] = ((fmt >>> 7) & 1) === 1;
    grid[8][size - 8] = ((fmt >>> 7) & 1) === 1;
    grid[7][8] = ((fmt >>> 8) & 1) === 1;
    grid[8][size - 7] = ((fmt >>> 8) & 1) === 1;
    for (let i = 9; i < 15; i += 1) {
      const dark = ((fmt >>> i) & 1) === 1;
      grid[14 - i][8] = dark;
      grid[8][size - 15 + i] = dark;
    }
    return grid;
  }

  function penaltyScore(grid) {
    const n = grid.length;
    let score = 0;

    // Rule 1 & 3 (runs + finder-like)
    for (let r = 0; r < n; r += 1) {
      let runLen = 1;
      for (let c = 1; c < n; c += 1) {
        if (grid[r][c] === grid[r][c - 1]) {
          runLen += 1;
          if (runLen === 5) score += 3;
          else if (runLen > 5) score += 1;
        } else {
          runLen = 1;
        }
      }
    }
    for (let c = 0; c < n; c += 1) {
      let runLen = 1;
      for (let r = 1; r < n; r += 1) {
        if (grid[r][c] === grid[r - 1][c]) {
          runLen += 1;
          if (runLen === 5) score += 3;
          else if (runLen > 5) score += 1;
        } else {
          runLen = 1;
        }
      }
    }

    // Rule 2: 2x2 blocks
    let darkCount = 0;
    for (let r = 0; r < n; r += 1) {
      for (let c = 0; c < n; c += 1) {
        if (grid[r][c]) darkCount += 1;
        if (r < n - 1 && c < n - 1) {
          const b = grid[r][c];
          if (b === grid[r][c + 1] && b === grid[r + 1][c] && b === grid[r + 1][c + 1]) {
            score += 3;
          }
        }
      }
    }

    const total = n * n;
    const pct = (darkCount * 100) / total;
    score += Math.floor(Math.abs(pct - 50) / 5) * 10;
    return score;
  }

  function encodeMatrix(text) {
    const bytes = toUtf8Bytes(text);
    const { version, codewords } = encodeData(bytes);
    const { size, modules, isFunc } = buildMatrixBase(version);
    placeCodewords(size, modules, isFunc, codewords);

    let bestGrid = null;
    let bestScore = Infinity;
    for (let mask = 0; mask < 8; mask += 1) {
      const candidate = applyMaskAndFormat(size, modules, isFunc, mask);
      const sc = penaltyScore(candidate);
      if (sc < bestScore) {
        bestScore = sc;
        bestGrid = candidate;
      }
    }
    return bestGrid;
  }

  function toSvg(text, options = {}) {
    const grid = encodeMatrix(text);
    const n = grid.length;
    const quiet = Number.isFinite(Number(options.quiet)) ? Number(options.quiet) : 4;
    const full = n + quiet * 2;
    const px = Number.isFinite(Number(options.size)) ? Number(options.size) : 220;
    const fg = options.fg || '#1a121d';
    const bg = options.bg || '#ffffff';

    let paths = '';
    for (let r = 0; r < n; r += 1) {
      for (let c = 0; c < n; c += 1) {
        if (grid[r][c]) {
          paths += `<rect x="${c + quiet}" y="${r + quiet}" width="1" height="1" fill="${fg}"/>`;
        }
      }
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${full} ${full}" width="${px}" height="${px}" shape-rendering="crispEdges" role="img" aria-label="Código QR de imagen de referencia"><rect width="${full}" height="${full}" fill="${bg}"/>${paths}</svg>`;
  }

  if (typeof window !== 'undefined') {
    window.TBQr = { encodeMatrix, toSvg };
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { encodeMatrix, toSvg };
  }
})();

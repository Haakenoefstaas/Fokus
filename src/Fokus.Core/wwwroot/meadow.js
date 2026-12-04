'use strict';
/*
 * Blomsterengen – alt tegnes i kode på <canvas>.
 * Landskapet følger tiden på døgnet, gresset beveger seg i vinden, og hver blomst er
 * en egen liten illustrasjon med blekkstrek, papirkorn og variasjon per eksemplar.
 *
 *   Meadow.mount(element)                  → scene med .update({ flowers, species, bud }), .destroy()
 *   Meadow.drawSpecimen(canvas, id, opts)  → herbarieark for én art
 */
(() => {
  const TAU = Math.PI * 2;

  // ================================================================== Tilfeldighet og farger
  function rngFrom(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const hashStr = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = (t) => t * t * (3 - 2 * t);

  function hex(h) {
    const n = parseInt(h.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const css = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const shade = (c, k) => (k >= 0 ? mix(c, [255, 255, 255], k) : mix(c, [0, 0, 0], -k));
  const C = (h) => (typeof h === 'string' ? hex(h) : h);

  // Glatt 1D-støy for åsrygger og skyer
  function noise1(seed) {
    const r = rngFrom(seed);
    const v = Array.from({ length: 256 }, r);
    return (x) => {
      const i = Math.floor(x), f = x - i;
      return lerp(v[i & 255], v[(i + 1) & 255], smooth(f));
    };
  }
  function fbm(n, x, oct = 4) {
    let s = 0, a = 0.5, f = 1;
    for (let i = 0; i < oct; i++) { s += a * n(x * f); f *= 2.03; a *= 0.5; }
    return s;
  }

  // ================================================================== Døgnet
  // Nøkkelpaletter gjennom døgnet; blandes jevnt ut fra klokka.
  const SKY = [
    { h: 0, top: '#0a0f24', bot: '#1d2847', mtn: '#232c4a', snow: '#56618a', hill: '#16231f', far: '#1d2f26', near: '#122017', light: 0.32, sun: '#c9d4ff' },
    { h: 5, top: '#1b2448', bot: '#5d5a7c', mtn: '#3c4266', snow: '#8f94b8', hill: '#253629', far: '#2f4430', near: '#1d2f1d', light: 0.45, sun: '#ffd6b0' },
    { h: 7, top: '#5872a6', bot: '#f2c09a', mtn: '#7d7f9e', snow: '#ecdfe0', hill: '#4c6650', far: '#6f8e52', near: '#476b2e', light: 0.82, sun: '#ffe2b8' },
    { h: 11, top: '#79aee0', bot: '#d9eaf3', mtn: '#9ab0c6', snow: '#f5f8fb', hill: '#638f68', far: '#93b86a', near: '#4f8434', light: 1, sun: '#fffbe8' },
    { h: 16, top: '#86b1dc', bot: '#e6eedd', mtn: '#a3b0c0', snow: '#f8f4ec', hill: '#6a9064', far: '#9ab866', near: '#548a36', light: 1, sun: '#fff4d6' },
    { h: 19, top: '#5d7fb8', bot: '#f4c98e', mtn: '#9c8fa8', snow: '#f8dcc4', hill: '#6e7f55', far: '#a1ad5c', near: '#5d7c31', light: 0.85, sun: '#ffcf8a' },
    { h: 21, top: '#2a3264', bot: '#d9776a', mtn: '#4f4a6e', snow: '#b38f9e', hill: '#3a463f', far: '#4c5c36', near: '#2f4422', light: 0.55, sun: '#ff9f78' },
    { h: 22.5, top: '#0f1530', bot: '#2e3360', mtn: '#272e4d', snow: '#5d6690', hill: '#1a2721', far: '#22362a', near: '#15241a', light: 0.36, sun: '#c9d4ff' },
    { h: 24, top: '#0a0f24', bot: '#1d2847', mtn: '#232c4a', snow: '#56618a', hill: '#16231f', far: '#1d2f26', near: '#122017', light: 0.32, sun: '#c9d4ff' },
  ];
  function paletteAt(hour) {
    let i = 0;
    while (i < SKY.length - 2 && SKY[i + 1].h <= hour) i++;
    const a = SKY[i], b = SKY[i + 1];
    const t = smooth(clamp((hour - a.h) / (b.h - a.h), 0, 1));
    const o = { light: lerp(a.light, b.light, t) };
    for (const k of ['top', 'bot', 'mtn', 'snow', 'hill', 'far', 'near', 'sun']) o[k] = mix(hex(a[k]), hex(b[k]), t);
    o.night = clamp((0.62 - o.light) / 0.3, 0, 1);
    return o;
  }

  // ================================================================== Kronblad og blader
  function petalPath(ctx, L, W, shape, r) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    switch (shape) {
      case 'round':
        ctx.bezierCurveTo(W * 0.7, -L * 0.08, W * 1.12, -L * 0.62, 0, -L);
        ctx.bezierCurveTo(-W * 1.12, -L * 0.62, -W * 0.7, -L * 0.08, 0, 0);
        break;
      case 'notch': {
        const n = L * (0.05 + r() * 0.04);
        ctx.bezierCurveTo(W * 0.8, -L * 0.15, W * 0.75, -L * 0.8, W * 0.42, -L);
        ctx.quadraticCurveTo(W * 0.2, -L - n * 0.2, 0, -L + n);
        ctx.quadraticCurveTo(-W * 0.2, -L - n * 0.2, -W * 0.42, -L);
        ctx.bezierCurveTo(-W * 0.75, -L * 0.8, -W * 0.8, -L * 0.15, 0, 0);
        break;
      }
      case 'pointed':
        ctx.bezierCurveTo(W * 0.9, -L * 0.3, W * 0.55, -L * 0.78, 0, -L);
        ctx.bezierCurveTo(-W * 0.55, -L * 0.78, -W * 0.9, -L * 0.3, 0, 0);
        break;
      case 'heart':
        ctx.bezierCurveTo(W * 0.9, -L * 0.05, W * 1.25, -L * 0.85, W * 0.45, -L * 0.98);
        ctx.quadraticCurveTo(W * 0.15, -L, 0, -L * 0.86);
        ctx.quadraticCurveTo(-W * 0.15, -L, -W * 0.45, -L * 0.98);
        ctx.bezierCurveTo(-W * 1.25, -L * 0.85, -W * 0.9, -L * 0.05, 0, 0);
        break;
      case 'fringe': {
        ctx.bezierCurveTo(W * 0.5, -L * 0.2, W * 0.95, -L * 0.55, W, -L * 0.78);
        const teeth = 7;
        for (let i = 0; i <= teeth; i++) {
          const x = W - (2 * W * i) / teeth;
          const y = -L * (i % 2 ? 1 : 0.86) - (1 - Math.abs(x / W)) * L * 0.08;
          ctx.lineTo(x, y);
        }
        ctx.bezierCurveTo(-W * 0.95, -L * 0.55, -W * 0.5, -L * 0.2, 0, 0);
        break;
      }
      case 'ragged': {
        ctx.lineTo(W * 0.18, -L * 0.45);
        ctx.quadraticCurveTo(W * 0.95, -L * 0.7, W * 0.95, -L * 0.88);
        const teeth = 5;
        for (let i = 0; i <= teeth; i++) {
          const x = W * 0.95 - (1.9 * W * i) / teeth;
          ctx.lineTo(x, -L * (i % 2 ? 0.9 : 1.02));
        }
        ctx.quadraticCurveTo(-W * 0.95, -L * 0.7, -W * 0.18, -L * 0.45);
        break;
      }
      case 'cup':
        ctx.bezierCurveTo(W * 1.05, -L * 0.02, W * 1.2, -L * 0.8, W * 0.3, -L);
        ctx.bezierCurveTo(W * 0.05, -L * 1.04, -W * 0.05, -L * 0.94, -W * 0.3, -L * 0.99);
        ctx.bezierCurveTo(-W * 1.2, -L * 0.8, -W * 1.05, -L * 0.02, 0, 0);
        break;
      default: // oval
        ctx.bezierCurveTo(W, -L * 0.22, W * 0.9, -L * 0.86, 0, -L);
        ctx.bezierCurveTo(-W * 0.9, -L * 0.86, -W, -L * 0.22, 0, 0);
    }
    ctx.closePath();
  }

  function fillPetal(ctx, L, base, tip, ink, inkAlpha = 0.38) {
    const g = ctx.createLinearGradient(0, 0, 0, -L);
    g.addColorStop(0, css(base));
    g.addColorStop(1, css(tip));
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = css(ink, inkAlpha);
    ctx.lineWidth = Math.max(0.6, L * 0.035);
    ctx.stroke();
  }

  function vein(ctx, L, ink, a = 0.18) {
    if (L < 14) return;
    ctx.beginPath();
    ctx.moveTo(0, -L * 0.08);
    ctx.quadraticCurveTo(L * 0.02, -L * 0.5, 0, -L * 0.82);
    ctx.strokeStyle = css(ink, a);
    ctx.lineWidth = Math.max(0.5, L * 0.018);
    ctx.stroke();
  }

  function leafPath(ctx, L, W, kind) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    if (kind === 'blade') {
      ctx.quadraticCurveTo(W, -L * 0.5, W * 0.2, -L);
      ctx.quadraticCurveTo(-W * 0.2, -L * 0.5, 0, 0);
    } else if (kind === 'lobed') {
      const n = 3;
      ctx.lineTo(W * 0.12, -L * 0.3);
      for (let i = 1; i <= n; i++) {
        const y0 = -L * (0.3 + (0.62 * (i - 1)) / n), y1 = -L * (0.3 + (0.62 * i) / n);
        ctx.quadraticCurveTo(W * (1.05 - i * 0.12), (y0 + y1) / 2 + L * 0.03, W * 0.3, y1);
      }
      ctx.quadraticCurveTo(W * 0.35, -L * 0.98, 0, -L);
      ctx.quadraticCurveTo(-W * 0.35, -L * 0.98, -W * 0.3, -L * 0.92);
      for (let i = n; i >= 1; i--) {
        const y0 = -L * (0.3 + (0.62 * i) / n), y1 = -L * (0.3 + (0.62 * (i - 1)) / n);
        ctx.quadraticCurveTo(-W * (1.05 - i * 0.12), (y0 + y1) / 2 + L * 0.03, -W * (i > 1 ? 0.3 : 0.12), y1);
      }
      ctx.lineTo(0, 0);
    } else if (kind === 'heart') {
      ctx.bezierCurveTo(W * 1.4, L * 0.15, W * 1.2, -L * 0.7, 0, -L);
      ctx.bezierCurveTo(-W * 1.2, -L * 0.7, -W * 1.4, L * 0.15, 0, 0);
    } else { // oval
      ctx.bezierCurveTo(W, -L * 0.2, W * 0.8, -L * 0.8, 0, -L);
      ctx.bezierCurveTo(-W * 0.8, -L * 0.8, -W, -L * 0.2, 0, 0);
    }
    ctx.closePath();
  }

  function drawLeaf(ctx, x, y, angle, L, W, kind, col, ink) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    leafPath(ctx, L, W, kind);
    const g = ctx.createLinearGradient(0, 0, 0, -L);
    g.addColorStop(0, css(shade(col, -0.12)));
    g.addColorStop(1, css(shade(col, 0.12)));
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = css(ink, 0.35);
    ctx.lineWidth = Math.max(0.5, L * 0.03);
    ctx.stroke();
    if (L > 10 && kind !== 'blade') {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(W * 0.1, -L * 0.5, 0, -L * 0.9);
      ctx.strokeStyle = css(shade(col, 0.3), 0.5);
      ctx.lineWidth = Math.max(0.4, L * 0.02);
      ctx.stroke();
    }
    ctx.restore();
  }

  function dot(ctx, x, y, r, col, a = 1) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fillStyle = css(col, a);
    ctx.fill();
  }

  // ================================================================== Blomsterhoder
  // Hver funksjon tegner hodet med origo der stilken slutter. r = hodets radius i piksler.
  const HEADS = {
    radial(ctx, r, a, rng, o) {
      const n = a.petals[0] + Math.floor(rng() * (a.petals[1] - a.petals[0] + 1));
      const base = C(a.base), tip = C(a.tip), ink = C(a.ink);
      ctx.save();
      ctx.scale(1, a.squash ?? 0.86);
      const layers = a.layers || 1;
      for (let l = layers - 1; l >= 0; l--) {
        const off = l ? 0.5 / n : 0;
        const k = l ? 0.86 : 1;
        for (let i = 0; i < n; i++) {
          ctx.save();
          ctx.rotate((i / n + off) * TAU + (rng() - 0.5) * 0.14);
          const L = r * a.len * k * (0.9 + rng() * 0.2);
          const W = r * a.wid * (0.9 + rng() * 0.2);
          let b = base, t = tip;
          if (o.hueShift != null) { // nordlysblomst
            const p = (o.hueShift + i / n) % 1;
            t = mix(hex('#7af5c8'), hex('#b28cff'), 0.5 + 0.5 * Math.sin(p * TAU));
            b = shade(t, -0.35);
          }
          if (l) { b = shade(b, -0.12); t = shade(t, -0.1); }
          petalPath(ctx, L, W, a.shape, rng);
          fillPetal(ctx, L, b, t, ink);
          vein(ctx, L, ink);
          ctx.restore();
        }
      }
      if (a.ring) { // mørk ring (engnellik)
        ctx.beginPath();
        ctx.arc(0, 0, r * a.ring.r, 0, TAU);
        ctx.strokeStyle = css(C(a.ring.c), 0.85);
        ctx.lineWidth = r * 0.07;
        ctx.stroke();
      }
      if (a.blotch) { // mørk flekk ved basen (valmue)
        dot(ctx, 0, 0, r * a.blotch.r, C(a.blotch.c), 0.9);
      }
      const ce = a.center;
      if (ce) {
        const cr = r * ce.r;
        const g = ctx.createRadialGradient(-cr * 0.3, -cr * 0.3, cr * 0.1, 0, 0, cr);
        g.addColorStop(0, css(C(ce.c1)));
        g.addColorStop(1, css(C(ce.c2)));
        ctx.beginPath();
        ctx.arc(0, 0, cr, 0, TAU);
        ctx.fillStyle = g;
        ctx.fill();
        ctx.strokeStyle = css(ink, 0.35);
        ctx.lineWidth = Math.max(0.5, cr * 0.06);
        ctx.stroke();
        if (ce.seeds) { // gyllen vinkel, som i ekte solsikker
          const count = Math.floor(cr * cr * 0.5);
          for (let i = 0; i < count; i++) {
            const rr = cr * 0.92 * Math.sqrt(i / count);
            const th = i * 2.39996;
            dot(ctx, Math.cos(th) * rr, Math.sin(th) * rr, Math.max(0.5, cr * 0.045), shade(C(ce.c2), -0.35), 0.8);
          }
        }
        if (ce.stamens) {
          const sc = C(ce.stamens);
          const m = Math.max(8, Math.floor(r * 0.9));
          for (let i = 0; i < m; i++) {
            const th = rng() * TAU, rr = cr * (1 + rng() * 0.7);
            ctx.beginPath();
            ctx.moveTo(Math.cos(th) * cr * 0.6, Math.sin(th) * cr * 0.6);
            ctx.lineTo(Math.cos(th) * rr, Math.sin(th) * rr);
            ctx.strokeStyle = css(shade(sc, -0.25), 0.7);
            ctx.lineWidth = Math.max(0.4, r * 0.02);
            ctx.stroke();
            dot(ctx, Math.cos(th) * rr, Math.sin(th) * rr, Math.max(0.6, r * 0.045), sc);
          }
        }
        if (ce.dots) {
          for (let i = 0; i < 14; i++) {
            const th = rng() * TAU, rr = cr * 0.7 * Math.sqrt(rng());
            dot(ctx, Math.cos(th) * rr, Math.sin(th) * rr, Math.max(0.4, cr * 0.09), shade(C(ce.c2), -0.25), 0.7);
          }
        }
      }
      if (a.gloss) { // blank glans (smørblomst)
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 5; i++) {
          ctx.save();
          ctx.rotate((i / 5) * TAU + 0.3);
          ctx.beginPath();
          ctx.ellipse(0, -r * 0.55, r * 0.09, r * 0.2, 0, 0, TAU);
          ctx.fillStyle = 'rgba(255,255,230,0.22)';
          ctx.fill();
          ctx.restore();
        }
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.restore();
    },

    poppy(ctx, r, a, rng) {
      const base = C(a.base), tip = C(a.tip), ink = C(a.ink);
      const back = [-0.75, 0.75], front = [-0.32, 0.36];
      for (const ang of back) {
        ctx.save(); ctx.rotate(ang + (rng() - 0.5) * 0.15);
        petalPath(ctx, r * 1.08, r * 0.82, 'cup', rng);
        fillPetal(ctx, r, shade(base, -0.2), shade(tip, -0.12), ink);
        ctx.restore();
      }
      // mørkt midtparti som skimtes mellom kronbladene
      dot(ctx, 0, -r * 0.32, r * 0.2, hex('#1d1512'), 0.95);
      for (let i = 0; i < 12; i++) dot(ctx, (rng() - 0.5) * r * 0.36, -r * 0.42 - rng() * r * 0.12, r * 0.035, hex('#2b2238'));
      for (const ang of front) {
        ctx.save(); ctx.rotate(ang + (rng() - 0.5) * 0.12);
        petalPath(ctx, r * 0.92, r * 0.74, 'cup', rng);
        fillPetal(ctx, r * 0.92, base, tip, ink);
        // krøllete striper
        ctx.strokeStyle = css(shade(base, -0.3), 0.25);
        ctx.lineWidth = Math.max(0.5, r * 0.02);
        for (let k = -2; k <= 2; k++) {
          ctx.beginPath(); ctx.moveTo(k * r * 0.05, -r * 0.1);
          ctx.quadraticCurveTo(k * r * 0.18, -r * 0.5, k * r * 0.14, -r * 0.82); ctx.stroke();
        }
        dot(ctx, 0, -r * 0.06, r * 0.1, hex('#1a1410'), 0.85);
        ctx.restore();
      }
    },

    bells(ctx, r, a, rng, o) {
      const col = C(a.base), tip = C(a.tip), ink = C(a.ink);
      const count = a.bells[0] + Math.floor(rng() * (a.bells[1] - a.bells[0] + 1));
      for (let i = 0; i < count; i++) {
        const side = a.pair ? (i ? 1 : -1) : (i % 2 ? 1 : -1) * (0.55 + rng() * 0.45);
        const oy = a.pair ? 0 : r * 0.9 * i;
        const px = side * r * (a.pair ? 0.6 : 0.75), py = oy + (a.pair ? -r * 0.05 : r * 0.15);
        // tynn blomsterstilk som bøyer seg ut og ned
        ctx.beginPath();
        ctx.moveTo(0, oy);
        ctx.quadraticCurveTo(px * 0.5, oy - r * 0.7, px, py);
        ctx.strokeStyle = css(C(a.stem || '#5d7a3a'));
        ctx.lineWidth = Math.max(0.6, r * 0.05);
        ctx.stroke();
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(side * 0.35 + (o.sway || 0) * 0.4);
        const L = r * a.len * (0.9 + rng() * 0.2), W = r * a.wid;
        ctx.beginPath();
        ctx.moveTo(-W * 0.22, 0);
        ctx.bezierCurveTo(-W * 0.55, L * 0.35, -W * 0.45, L * 0.75, -W * 0.62, L);
        const lobes = 5;
        for (let k = 0; k < lobes; k++) {
          const x0 = -W * 0.62 + (1.24 * W * k) / lobes, x1 = x0 + (1.24 * W) / lobes;
          ctx.quadraticCurveTo((x0 + x1) / 2, L * 1.16, x1, L);
        }
        ctx.bezierCurveTo(W * 0.45, L * 0.75, W * 0.55, L * 0.35, W * 0.22, 0);
        ctx.closePath();
        const g = ctx.createLinearGradient(0, 0, 0, L);
        g.addColorStop(0, css(shade(col, -0.1)));
        g.addColorStop(1, css(tip));
        ctx.fillStyle = g;
        ctx.fill();
        ctx.strokeStyle = css(ink, 0.4);
        ctx.lineWidth = Math.max(0.5, L * 0.035);
        ctx.stroke();
        // ribber
        ctx.strokeStyle = css(shade(col, -0.3), 0.25);
        for (const k of [-0.3, 0, 0.3]) {
          ctx.beginPath(); ctx.moveTo(k * W * 0.4, L * 0.08); ctx.quadraticCurveTo(k * W * 0.9, L * 0.6, k * W * 1.1, L * 0.98); ctx.stroke();
        }
        if (o.glow) dot(ctx, 0, L * 0.85, W * 0.25, hex('#ffffff'), 0.5);
        ctx.restore();
      }
    },

    spike(ctx, r, a, rng) {
      const H = r * a.len, n = Math.floor(a.florets * (0.85 + rng() * 0.3));
      const ink = C(a.ink);
      let base = C(a.base), tip = C(a.tip);
      if (a.palette) { const p = a.palette[Math.floor(rng() * a.palette.length)]; base = hex(p[0]); tip = hex(p[1]); }
      // akse
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -H);
      ctx.strokeStyle = css(C(a.stem || '#5d7a3a')); ctx.lineWidth = Math.max(0.6, r * 0.06); ctx.stroke();
      const items = [];
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const y = -H * (0.05 + 0.95 * t);
        const s = r * a.size * lerp(1, a.taper ?? 0.45, t);
        const side = a.oneSided ? -1 : (i % 2 ? 1 : -1);
        const x = side * s * (a.spread ?? 0.55) * (0.7 + rng() * 0.5);
        items.push({ x, y, s, t, side, back: !a.oneSided && rng() < 0.4 });
      }
      for (const pass of [true, false]) {
        for (const f of items) {
          if (f.back !== pass) continue;
          const bud = f.t > (a.budFrom ?? 0.85);
          let c = mix(base, tip, f.t);
          if (bud) c = mix(c, hex('#7d9a4f'), (f.t - (a.budFrom ?? 0.85)) * 4);
          if (pass) c = shade(c, -0.15);
          ctx.save();
          ctx.translate(f.x, f.y);
          ctx.rotate(f.side * (a.angle ?? 0.5));
          if (a.floret === 'tube') { // fingerbøl
            const L = f.s * 1.4, W = f.s * 0.62;
            ctx.beginPath();
            ctx.moveTo(-W * 0.3, 0);
            ctx.bezierCurveTo(-W * 0.6, L * 0.4, -W * 0.7, L * 0.8, -W * 0.85, L);
            ctx.quadraticCurveTo(0, L * 1.18, W * 0.85, L);
            ctx.bezierCurveTo(W * 0.7, L * 0.8, W * 0.6, L * 0.4, W * 0.3, 0);
            ctx.closePath();
            ctx.fillStyle = css(c); ctx.fill();
            ctx.strokeStyle = css(ink, 0.4); ctx.lineWidth = Math.max(0.5, L * 0.04); ctx.stroke();
            if (!bud) {
              ctx.beginPath(); ctx.ellipse(0, L * 0.98, W * 0.6, W * 0.22, 0, 0, TAU); ctx.fillStyle = css(shade(c, 0.45)); ctx.fill();
              for (let k = 0; k < 5; k++) dot(ctx, (rng() - 0.5) * W * 0.8, L * (0.7 + rng() * 0.25), Math.max(0.4, W * 0.07), hex('#5a1f3c'), 0.8);
            }
          } else if (a.floret === 'pea') { // lupin
            ctx.beginPath(); ctx.ellipse(0, -f.s * 0.2, f.s * 0.55, f.s * 0.5, 0, 0, TAU);
            ctx.fillStyle = css(c); ctx.fill(); ctx.strokeStyle = css(ink, 0.35); ctx.lineWidth = Math.max(0.4, f.s * 0.06); ctx.stroke();
            if (!bud) {
              ctx.beginPath(); ctx.ellipse(f.s * 0.12, f.s * 0.15, f.s * 0.32, f.s * 0.22, 0.4, 0, TAU);
              ctx.fillStyle = css(shade(c, 0.4)); ctx.fill();
            }
          } else { // små knopper (lavendel)
            ctx.beginPath(); ctx.ellipse(0, 0, f.s * 0.42, f.s * 0.6, 0, 0, TAU);
            ctx.fillStyle = css(c); ctx.fill(); ctx.strokeStyle = css(ink, 0.3); ctx.lineWidth = Math.max(0.4, f.s * 0.06); ctx.stroke();
          }
          ctx.restore();
        }
      }
    },

    clover(ctx, r, a, rng) {
      const base = C(a.base), tip = C(a.tip), ink = C(a.ink);
      const n = 34;
      for (let i = 0; i < n; i++) {
        const t = i / n;
        const th = -Math.PI / 2 + (rng() - 0.5) * 2.6;
        const L = r * (0.55 + rng() * 0.5) * (1 - t * 0.3);
        ctx.save();
        ctx.translate((rng() - 0.5) * r * 0.5, r * 0.25 - t * r * 0.55);
        ctx.rotate(th + Math.PI / 2);
        petalPath(ctx, L, r * 0.12, 'pointed', rng);
        fillPetal(ctx, L, mix(base, tip, t), shade(tip, 0.2 * t), ink, 0.3);
        ctx.restore();
      }
    },

    cluster(ctx, r, a, rng) { // forglemmegei
      const base = C(a.base), tip = C(a.tip), ink = C(a.ink);
      const n = 6 + Math.floor(rng() * 4);
      const pts = [];
      for (let i = 0; i < n; i++) {
        const th = -Math.PI / 2 + (rng() - 0.5) * 2.4, rr = r * (0.2 + rng() * 0.75);
        pts.push([Math.cos(th) * rr, Math.sin(th) * rr * 0.8, r * (0.28 + rng() * 0.12)]);
      }
      pts.sort((p, q) => q[2] - p[2]);
      for (const [x, y, s] of pts) {
        ctx.save(); ctx.translate(x, y);
        for (let k = 0; k < 5; k++) {
          ctx.save(); ctx.rotate((k / 5) * TAU);
          petalPath(ctx, s, s * 0.5, 'round', rng);
          fillPetal(ctx, s, base, tip, ink, 0.3);
          ctx.restore();
        }
        dot(ctx, 0, 0, s * 0.28, hex('#f6e27a'));
        dot(ctx, 0, 0, s * 0.12, hex('#fffbe9'));
        ctx.restore();
      }
      for (let i = 0; i < 3; i++) dot(ctx, r * (0.55 + i * 0.15), -r * (0.9 - i * 0.15), r * 0.1, hex('#c9a3d6'), 0.9);
    },

    viola(ctx, r, a, rng) {
      const ink = C(a.ink);
      const P = (ang, L, W, b, t) => {
        ctx.save(); ctx.rotate(ang);
        petalPath(ctx, L, W, 'round', rng); fillPetal(ctx, L, b, t, ink);
        ctx.restore();
      };
      const top = hex(a.top), side = hex(a.side), low = hex(a.low);
      P(-0.55, r * 0.95, r * 0.55, shade(top, -0.15), top);
      P(0.55, r * 0.95, r * 0.55, shade(top, -0.15), top);
      P(-1.45, r * 0.85, r * 0.45, side, shade(side, 0.25));
      P(1.45, r * 0.85, r * 0.45, side, shade(side, 0.25));
      ctx.save(); ctx.rotate(Math.PI);
      petalPath(ctx, r * 0.95, r * 0.6, 'round', rng); fillPetal(ctx, r * 0.95, shade(low, -0.05), low, ink);
      ctx.strokeStyle = css(hex('#3b2453'), 0.7); ctx.lineWidth = Math.max(0.5, r * 0.035);
      for (const k of [-0.25, -0.1, 0.05, 0.2]) { ctx.beginPath(); ctx.moveTo(k * r * 0.4, -r * 0.08); ctx.lineTo(k * r * 1.1, -r * 0.45); ctx.stroke(); }
      ctx.restore();
      dot(ctx, 0, 0, r * 0.12, hex('#fff4c9'));
    },

    iris(ctx, r, a, rng) {
      const base = C(a.base), tip = C(a.tip), ink = C(a.ink);
      for (const ang of [-2.2, 2.2, Math.PI]) { // nedhengende «falls»
        ctx.save(); ctx.rotate(ang);
        petalPath(ctx, r * 1.05, r * 0.5, 'round', rng);
        fillPetal(ctx, r, shade(base, -0.05), tip, ink);
        ctx.strokeStyle = css(hex('#7a4a1c'), 0.55); ctx.lineWidth = Math.max(0.5, r * 0.025);
        for (const k of [-0.18, 0, 0.18]) { ctx.beginPath(); ctx.moveTo(k * r * 0.2, -r * 0.1); ctx.lineTo(k * r * 0.7, -r * 0.55); ctx.stroke(); }
        ctx.restore();
      }
      for (const ang of [-0.45, 0.45, 0]) { // stående «standards»
        ctx.save(); ctx.rotate(ang);
        petalPath(ctx, r * 0.85, r * 0.22, 'pointed', rng);
        fillPetal(ctx, r * 0.85, shade(base, -0.1), shade(tip, 0.1), ink);
        ctx.restore();
      }
    },

    orchid(ctx, r, a, rng) {
      const pet = hex(a.petal), pouch = hex(a.pouch), ink = C(a.ink);
      const twist = (ang, L) => {
        ctx.save(); ctx.rotate(ang);
        ctx.beginPath(); ctx.moveTo(0, 0);
        ctx.bezierCurveTo(r * 0.18, -L * 0.3, -r * 0.16, -L * 0.6, r * 0.05, -L);
        ctx.bezierCurveTo(-r * 0.04, -L * 0.62, r * 0.05, -L * 0.3, -r * 0.08, 0);
        ctx.closePath();
        ctx.fillStyle = css(pet); ctx.fill(); ctx.strokeStyle = css(ink, 0.45); ctx.lineWidth = Math.max(0.5, r * 0.03); ctx.stroke();
        ctx.restore();
      };
      twist(-2.0, r * 1.25); twist(2.0, r * 1.25);
      ctx.save(); petalPath(ctx, r * 1.0, r * 0.32, 'pointed', rng); fillPetal(ctx, r, shade(pet, -0.1), pet, ink); ctx.restore();
      // tøffelen
      ctx.beginPath(); ctx.ellipse(0, r * 0.45, r * 0.42, r * 0.5, 0, 0, TAU);
      const g = ctx.createRadialGradient(-r * 0.12, r * 0.3, r * 0.05, 0, r * 0.45, r * 0.5);
      g.addColorStop(0, css(shade(pouch, 0.35))); g.addColorStop(1, css(shade(pouch, -0.1)));
      ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = css(ink, 0.45); ctx.lineWidth = Math.max(0.5, r * 0.03); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(0, r * 0.08, r * 0.2, r * 0.09, 0, 0, TAU); ctx.fillStyle = css(shade(pouch, -0.4), 0.8); ctx.fill();
    },
  };

  // ================================================================== Artene
  // Utseende per art. Navn, latin, pris osv. kommer fra vakten (Core/Flowers.cs).
  const ART = {
    prestekrage: { head: 'radial', H: 1, r: 0.17, petals: [18, 24], len: 1, wid: 0.15, shape: 'notch', base: '#e9e3d3', tip: '#fffdf6', ink: '#7d7462', center: { r: 0.3, c1: '#ffd257', c2: '#d68a14', dots: true }, leaf: 'lobed', stem: '#6a8a3e' },
    smorblomst: { head: 'radial', H: 0.85, r: 0.11, petals: [5, 5], len: 1, wid: 0.62, shape: 'round', squash: 0.72, base: '#e3a812', tip: '#ffd93b', ink: '#8c6a10', center: { r: 0.25, c1: '#c9c95a', c2: '#8f9a2a', stamens: '#f4d24a' }, gloss: true, leaf: 'lobed', stem: '#5e8a35' },
    rodklover: { head: 'clover', H: 0.55, r: 0.13, base: '#a63d6b', tip: '#f0a3c0', ink: '#6b2747', leaf: 'clover', stem: '#5f7f38' },
    blaklokke: { head: 'bells', H: 1.05, r: 0.12, bells: [1, 3], len: 1.15, wid: 0.95, base: '#5b6fc9', tip: '#a7b4f0', ink: '#2e3a73', leaf: 'blade', stem: '#6c8a48' },
    hvitveis: { head: 'radial', H: 0.55, r: 0.15, petals: [6, 8], len: 1, wid: 0.36, shape: 'oval', squash: 0.8, base: '#e7c9e2', tip: '#fffaff', ink: '#7c6a80', center: { r: 0.22, c1: '#f8e27a', c2: '#d6a81c', stamens: '#f3cf3e' }, leaf: 'lobed', stem: '#6e5a50' },
    forglemmegei: { head: 'cluster', H: 0.6, r: 0.12, base: '#6a9fd8', tip: '#a9d1f5', ink: '#35577d', leaf: 'oval', stem: '#5f8a3e' },
    kornblomst: { head: 'radial', H: 0.95, r: 0.14, petals: [8, 10], len: 1, wid: 0.34, shape: 'ragged', squash: 0.82, base: '#2c48a8', tip: '#5d84ea', ink: '#1b2b66', center: { r: 0.28, c1: '#6d4fa8', c2: '#3c2c78', dots: true }, leaf: 'blade', stem: '#7f9a72' },
    stemorsblomst: { head: 'viola', H: 0.5, r: 0.14, top: '#5a3a8f', side: '#b8a3df', low: '#f2cb48', ink: '#2e1f4a', leaf: 'oval', stem: '#5f8a3e' },
    valmue: { head: 'poppy', H: 1.05, r: 0.17, base: '#c6271f', tip: '#ee5637', ink: '#6e140f', leaf: 'lobed', stem: '#6c8a48' },
    engnellik: { head: 'radial', H: 0.6, r: 0.12, petals: [5, 5], len: 1, wid: 0.5, shape: 'fringe', squash: 0.84, base: '#c23a74', tip: '#ef6aa3', ink: '#6d1c40', ring: { r: 0.36, c: '#7a1846' }, center: { r: 0.12, c1: '#f7e1ec', c2: '#d995b4' }, leaf: 'blade', stem: '#5f8a3e' },
    lupin: { head: 'spike', H: 1.15, r: 0.12, len: 3.2, florets: 26, size: 0.85, taper: 0.4, spread: 0.6, angle: 0.25, floret: 'pea', palette: [['#5b46b0', '#9c8ae0'], ['#b84a86', '#efa3c8'], ['#3f62b8', '#9db6ee'], ['#d8d4ef', '#ffffff']], base: '#5b46b0', tip: '#9c8ae0', ink: '#2c2160', leaf: 'palmate', stem: '#5c7d3a' },
    linnea: { head: 'bells', H: 0.4, r: 0.1, bells: [2, 2], pair: true, len: 1.0, wid: 0.75, base: '#e48fae', tip: '#fde1ea', ink: '#87445d', leaf: 'oval', stem: '#7a5c48' },
    fingerbol: { head: 'spike', H: 1.4, r: 0.13, len: 3.4, florets: 9, size: 1.0, taper: 0.45, spread: 0.85, angle: 1.15, oneSided: true, floret: 'tube', base: '#a2417a', tip: '#d77fb0', ink: '#55183a', budFrom: 0.82, leaf: 'oval', stem: '#5f7f3a' },
    lavendel: { head: 'spike', H: 0.8, r: 0.08, len: 2.6, florets: 22, size: 0.62, taper: 0.7, spread: 0.45, angle: 0.2, floret: 'bud', base: '#6c55a8', tip: '#9a85d4', ink: '#352a5c', budFrom: 2, leaf: 'blade', stem: '#8a9a7a', multi: 3 },
    nyperose: { head: 'radial', H: 0.95, r: 0.18, petals: [5, 5], len: 1, wid: 0.62, shape: 'heart', squash: 0.84, base: '#fbe3e8', tip: '#ef93ab', ink: '#8f4659', center: { r: 0.22, c1: '#f1d36b', c2: '#c99a2a', stamens: '#f3c845' }, leaf: 'oval', stem: '#5c6f3a' },
    sverdlilje: { head: 'iris', H: 1.25, r: 0.15, base: '#e6a915', tip: '#ffd94a', ink: '#7a560c', leaf: 'sword', stem: '#4f7a3e' },
    solsikke: { head: 'radial', H: 1.75, r: 0.22, petals: [24, 30], layers: 2, len: 0.95, wid: 0.16, shape: 'pointed', squash: 0.9, base: '#e19a14', tip: '#ffcf3a', ink: '#8c5a0e', center: { r: 0.48, c1: '#7a5530', c2: '#3f2614', seeds: true }, leaf: 'heart', stem: '#557a2e' },
    marisko: { head: 'orchid', H: 0.9, r: 0.16, petal: '#6d2a2c', pouch: '#f0c43a', ink: '#3d1516', leaf: 'oval', stem: '#5a7d3a' },
    maneklokke: { head: 'bells', H: 1.1, r: 0.13, bells: [2, 3], len: 1.2, wid: 1.0, base: '#9fb6ea', tip: '#eef4ff', ink: '#5b6fa8', leaf: 'blade', stem: '#7f9aa0', glow: '#cfe0ff' },
    nordlys: { head: 'radial', H: 1.2, r: 0.18, petals: [7, 7], len: 1.25, wid: 0.2, shape: 'pointed', squash: 0.82, base: '#3fd6a8', tip: '#c9a6ff', ink: '#2a4a5a', center: { r: 0.16, c1: '#ffffff', c2: '#bdf7ff' }, leaf: 'blade', stem: '#4f7a6a', glow: '#8ff5d6', aurora: true },
  };
  const DEFAULT_ART = ART.prestekrage;

  // ================================================================== Én plante
  const headCache = new Map();

  /** Tegner hodet til et offscreen-lerret (cache), så engen kan ha hundrevis av blomster. */
  function headSprite(id, variant, r, opts = {}) {
    const art = ART[id] || DEFAULT_ART;
    const bucket = Math.max(2, Math.round(Math.log(r) / Math.log(1.18)));
    const rr = Math.pow(1.18, bucket);
    const key = `${id}|${variant}|${bucket}|${opts.wilted ? 1 : 0}|${opts.hue ?? ''}`;
    let s = headCache.get(key);
    if (s) return s;
    const ext = art.head === 'spike' ? art.len + 1.4 : art.head === 'bells' ? 2.4 : 2.0;
    const size = Math.ceil(rr * ext * 2 + 6);
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const ctx = cv.getContext('2d');
    ctx.translate(size / 2, size / 2);
    if (opts.wilted) ctx.filter = 'grayscale(0.85) sepia(0.7) brightness(0.72)';
    HEADS[art.head](ctx, rr, art, rngFrom(hashStr(id) + variant * 7919), { hueShift: opts.hue });
    s = { cv, size, scale: r / rr };
    if (headCache.size > 900) headCache.clear();
    headCache.set(key, s);
    return s;
  }

  /**
   * Tegner en hel plante med stilk og blader.
   * gx, gy: der planten står på bakken. h: plantens høyde i piksler. sway: vind (-1..1).
   */
  function drawPlant(ctx, id, gx, gy, h, sway, seed, o = {}) {
    const art = ART[id] || DEFAULT_ART;
    const rng = rngFrom(seed);
    const variant = seed % 5;
    const H = h * art.H * (0.85 + rng() * 0.3) * (o.grow ?? 1);
    const r = h * art.r * (o.grow ?? 1) * (o.headScale ?? 1.3);
    if (H < 1.5) return null;
    const stemCol = o.wilted ? hex('#8a7a52') : hex(art.stem);
    const ink = hex(art.ink || '#333333');
    const lean = (rng() - 0.5) * 0.25 + sway * 0.55 + (o.wilted ? 0.5 : 0);
    const stems = art.multi || 1;
    let head = null;

    for (let s = 0; s < stems; s++) {
      const off = stems > 1 ? (s - (stems - 1) / 2) * 0.35 : 0;
      const tx = gx + Math.sin(lean + off) * H * (art.head === 'spike' ? 0.25 : 0.4);
      const ty = gy - Math.cos(lean + off) * H * (o.wilted ? 0.75 : 1) * (s === 0 ? 1 : 0.85);

      // blader nederst på stilken
      if (s === 0 && H > 6) {
        const kind = art.leaf;
        const lc = o.wilted ? hex('#7d6e48') : shade(hex(art.stem), 0.05);
        if (kind === 'clover') {
          for (const k of [-1, 1]) {
            const lx = gx + k * H * 0.22, ly = gy - H * 0.12;
            ctx.beginPath(); ctx.moveTo(gx, gy); ctx.quadraticCurveTo(gx + k * H * 0.1, gy - H * 0.05, lx, ly);
            ctx.strokeStyle = css(stemCol); ctx.lineWidth = Math.max(0.5, H * 0.012); ctx.stroke();
            ctx.save(); ctx.translate(lx, ly);
            for (let j = 0; j < 3; j++) {
              ctx.save(); ctx.rotate((j / 3) * TAU + 0.3 * k);
              leafPath(ctx, H * 0.085, H * 0.06, 'heart');
              ctx.fillStyle = css(lc); ctx.fill(); ctx.strokeStyle = css(ink, 0.25); ctx.lineWidth = 0.6; ctx.stroke();
              ctx.restore();
            }
            ctx.restore();
          }
        } else if (kind === 'palmate') {
          for (let j = 0; j < 7; j++) drawLeaf(ctx, gx, gy - H * 0.12, -1.3 + (j / 6) * 2.6, H * 0.18, H * 0.045, 'oval', lc, ink);
        } else if (kind === 'sword') {
          for (const k of [-0.25, 0.1, 0.32]) drawLeaf(ctx, gx, gy, k + sway * 0.3, H * 0.95, H * 0.05, 'blade', lc, ink);
        } else if (kind === 'blade') {
          for (const k of [-0.45, 0.4]) drawLeaf(ctx, gx, gy, k + sway * 0.4, H * 0.45, H * 0.035, 'blade', lc, ink);
        } else if (kind === 'lobed') {
          // grunnrosett: blader som spriker opp fra bakken
          const n = 3 + Math.floor(rng() * 2);
          for (let j = 0; j < n; j++) {
            const ang = -0.95 + (j / (n - 1)) * 1.9 + (rng() - 0.5) * 0.2 + sway * 0.25;
            drawLeaf(ctx, gx, gy, ang, H * (0.2 + rng() * 0.08), H * 0.055, 'lobed', lc, ink);
          }
        } else {
          const L = H * (kind === 'heart' ? 0.15 : 0.17), W = L * (kind === 'heart' ? 0.6 : 0.36);
          for (const k of [-1, 1]) {
            const t = 0.25 + rng() * 0.25;
            const lx = lerp(gx, tx, t), ly = lerp(gy, ty, t);
            drawLeaf(ctx, lx, ly, k * (0.9 + rng() * 0.3) + sway * 0.3, L, W, kind, lc, ink);
          }
        }
      }

      // stilken
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.quadraticCurveTo(gx + (tx - gx) * 0.15, (gy + ty) / 2, tx, ty);
      ctx.strokeStyle = css(stemCol);
      ctx.lineWidth = Math.max(0.7, r * (art.head === 'radial' && art.r > 0.18 ? 0.14 : 0.08));
      ctx.lineCap = 'round';
      ctx.stroke();

      // hodet
      const hue = art.aurora ? Math.floor(((o.t || 0) * 0.05 + (seed % 100) / 100) * 24) / 24 % 1 : undefined;
      const sp = headSprite(id, (variant + s) % 5, r, { wilted: o.wilted, hue });
      ctx.save();
      ctx.translate(tx, ty);
      let ang = lean * 0.6 + (art.tilt || 0);
      if (o.wilted) ang += 1.6;
      ctx.rotate(art.head === 'spike' || art.head === 'bells' ? lean * 0.35 : ang * 0.5);
      if (o.glow && art.glow) {
        ctx.globalCompositeOperation = 'lighter';
        const gr = r * 2.2;
        const g = ctx.createRadialGradient(0, -r * 0.2, 0, 0, -r * 0.2, gr);
        g.addColorStop(0, css(hex(art.glow), 0.55 * o.glow));
        g.addColorStop(1, css(hex(art.glow), 0));
        ctx.fillStyle = g;
        ctx.fillRect(-gr, -gr - r * 0.2, gr * 2, gr * 2);
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.scale(sp.scale, sp.scale);
      ctx.drawImage(sp.cv, -sp.size / 2, -sp.size / 2);
      ctx.restore();
      if (s === 0) head = { x: tx, y: ty - (art.head === 'spike' ? r * art.len * 0.5 : 0), r: Math.max(r, 6) };
    }
    return head;
  }

  // ================================================================== Bakgrunn (himmel, fjell, skog)
  function drawBackground(ctx, W, Hh, horizon, pal, seed) {
    // himmel
    const g = ctx.createLinearGradient(0, 0, 0, horizon);
    g.addColorStop(0, css(pal.top));
    g.addColorStop(1, css(pal.bot));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, Hh);

    // stjerner
    if (pal.night > 0) {
      const r = rngFrom(seed + 11);
      for (let i = 0; i < 220; i++) {
        const x = r() * W, y = r() * horizon * 0.85, s = r() * 1.3 + 0.2;
        dot(ctx, x, y, s, [255, 255, 255], pal.night * (0.25 + r() * 0.6) * (1 - y / horizon));
      }
    }

    // sol eller måne
    const hour = pal.hour;
    const dayT = clamp((hour - 5) / 17, 0, 1);
    const sx = W * (0.12 + 0.76 * dayT);
    const sy = horizon * (0.95 - Math.sin(dayT * Math.PI) * 0.7);
    const isMoon = pal.night > 0.5;
    const mx = isMoon ? W * 0.78 : sx, my = isMoon ? horizon * 0.28 : sy;
    const halo = ctx.createRadialGradient(mx, my, 0, mx, my, W * 0.35);
    halo.addColorStop(0, css(pal.sun, isMoon ? 0.22 : 0.45));
    halo.addColorStop(1, css(pal.sun, 0));
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, W, horizon * 1.2);
    dot(ctx, mx, my, Math.min(W, Hh) * (isMoon ? 0.026 : 0.034), shade(pal.sun, 0.2), isMoon ? 0.9 : 0.95);

    // fjellkjede i dis
    const n1 = noise1(seed + 1);
    const mtnBase = horizon * 0.98;
    ctx.beginPath();
    ctx.moveTo(0, Hh);
    for (let x = 0; x <= W; x += 3) {
      const v = fbm(n1, x / W * 5 + 3, 5);
      const peak = Math.pow(v, 1.6);
      ctx.lineTo(x, mtnBase - horizon * (0.18 + peak * 0.62));
    }
    ctx.lineTo(W, Hh);
    ctx.closePath();
    const mg = ctx.createLinearGradient(0, horizon * 0.3, 0, mtnBase);
    mg.addColorStop(0, css(mix(pal.mtn, pal.bot, 0.15)));
    mg.addColorStop(1, css(mix(pal.mtn, pal.bot, 0.55)));
    ctx.fillStyle = mg;
    ctx.fill();
    // snø på toppene
    ctx.save();
    ctx.clip();
    ctx.beginPath();
    for (let x = 0; x <= W; x += 3) {
      const v = fbm(n1, x / W * 5 + 3, 5);
      const top = mtnBase - horizon * (0.18 + Math.pow(v, 1.6) * 0.62);
      const snowLine = mtnBase - horizon * 0.5 + fbm(n1, x / W * 30 + 9, 3) * horizon * 0.08;
      if (x === 0) ctx.moveTo(x, top); else ctx.lineTo(x, top);
      void snowLine;
    }
    for (let x = W; x >= 0; x -= 3) {
      const snowLine = mtnBase - horizon * 0.52 + fbm(n1, x / W * 30 + 9, 3) * horizon * 0.1;
      ctx.lineTo(x, snowLine);
    }
    ctx.closePath();
    ctx.fillStyle = css(mix(pal.snow, pal.bot, 0.25), 0.85);
    ctx.fill();
    ctx.restore();

    // nærmere fjellkjede, mørkere og blåere, med skyggesider
    const n4 = noise1(seed + 4);
    const near = (x) => mtnBase - horizon * (0.08 + Math.pow(fbm(n4, x / W * 3.2 + 7, 5), 1.4) * 0.42);
    ctx.beginPath();
    ctx.moveTo(0, Hh);
    for (let x = 0; x <= W; x += 3) ctx.lineTo(x, near(x));
    ctx.lineTo(W, Hh);
    ctx.closePath();
    const ng = ctx.createLinearGradient(0, horizon * 0.45, 0, mtnBase);
    ng.addColorStop(0, css(mix(pal.mtn, pal.hill, 0.35)));
    ng.addColorStop(1, css(mix(mix(pal.mtn, pal.hill, 0.35), pal.bot, 0.45)));
    ctx.fillStyle = ng;
    ctx.fill();
    ctx.save();
    ctx.clip();
    const sunLeft = pal.hour < 13;
    for (let x = 0; x < W; x += 2) {
      const slope = near(x + 2) - near(x);
      const shadowed = sunLeft ? slope < 0 : slope > 0;
      if (!shadowed) continue;
      const k = clamp(Math.abs(slope) / 2.2, 0, 1);
      const yTop = near(x);
      const sg = ctx.createLinearGradient(0, yTop, 0, mtnBase);
      sg.addColorStop(0, css(shade(pal.mtn, -0.45), 0.32 * k));
      sg.addColorStop(1, css(shade(pal.mtn, -0.45), 0));
      ctx.fillStyle = sg;
      ctx.fillRect(x, yTop, 2.5, mtnBase - yTop);
    }
    ctx.restore();
    // dis i dalen
    const mist = ctx.createLinearGradient(0, mtnBase - horizon * 0.2, 0, mtnBase + horizon * 0.05);
    mist.addColorStop(0, css(pal.bot, 0));
    mist.addColorStop(1, css(pal.bot, 0.55));
    ctx.fillStyle = mist;
    ctx.fillRect(0, mtnBase - horizon * 0.2, W, horizon * 0.25);

    // ås med granskog
    const n2 = noise1(seed + 2);
    const hillY = (x) => horizon * (1.0 - 0.1 * fbm(n2, x / W * 3 + 1, 3)) + horizon * 0.02;
    const r = rngFrom(seed + 5);
    const hillCol = mix(pal.hill, pal.bot, 0.3);
    ctx.beginPath();
    ctx.moveTo(0, Hh);
    for (let x = 0; x <= W; x += 4) ctx.lineTo(x, hillY(x));
    ctx.lineTo(W, Hh);
    ctx.closePath();
    ctx.fillStyle = css(hillCol);
    ctx.fill();
    // grantrær i to lag
    for (const layer of [0, 1]) {
      const col = layer ? shade(pal.hill, -0.08) : mix(pal.hill, pal.bot, 0.18);
      let x = -10;
      while (x < W + 10) {
        x += 3 + r() * (layer ? 9 : 6);
        const cluster = fbm(n2, x / W * 7 + 20 + layer * 3, 2);
        if (cluster < 0.42) continue;
        const h = horizon * (0.05 + r() * 0.06) * (layer ? 1.15 : 0.8);
        const by = hillY(x) + (layer ? horizon * 0.03 : 0) + 2;
        ctx.beginPath();
        ctx.moveTo(x, by - h);
        for (let k = 1; k <= 4; k++) {
          const yy = by - h + (h * k) / 4;
          const ww = (h * 0.22 * k) / 4 + h * 0.04;
          ctx.lineTo(x + ww, yy);
          if (k < 4) ctx.lineTo(x + ww * 0.45, yy);
        }
        for (let k = 4; k >= 1; k--) {
          const yy = by - h + (h * k) / 4;
          const ww = (h * 0.22 * k) / 4 + h * 0.04;
          if (k < 4) ctx.lineTo(x - ww * 0.45, yy);
          ctx.lineTo(x - ww, yy);
        }
        ctx.closePath();
        ctx.fillStyle = css(col);
        ctx.fill();
      }
    }

    // selve engen
    const gg = ctx.createLinearGradient(0, horizon, 0, Hh);
    gg.addColorStop(0, css(mix(pal.far, pal.bot, 0.25)));
    gg.addColorStop(0.35, css(pal.far));
    gg.addColorStop(1, css(pal.near));
    ctx.beginPath();
    const n3 = noise1(seed + 3);
    const groundY = (x) => horizon * 1.06 + fbm(n3, x / W * 2.2, 3) * horizon * 0.05;
    ctx.moveTo(0, Hh);
    for (let x = 0; x <= W; x += 4) ctx.lineTo(x, groundY(x));
    ctx.lineTo(W, Hh);
    ctx.closePath();
    ctx.fillStyle = gg;
    ctx.fill();
    // myke flekker av lys og skygge i gresset
    for (let i = 0; i < 26; i++) {
      const x = r() * W, y = lerp(horizon * 1.15, Hh, Math.pow(r(), 0.8));
      const rr = W * (0.05 + r() * 0.12) * (y / Hh);
      const lg = ctx.createRadialGradient(x, y, 0, x, y, rr);
      const c = r() < 0.5 ? shade(pal.near, 0.18) : shade(pal.near, -0.2);
      lg.addColorStop(0, css(c, 0.28));
      lg.addColorStop(1, css(c, 0));
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.ellipse(x, y, rr, rr * 0.35, 0, 0, TAU);
      ctx.fill();
    }
  }

  function makeGrain(size = 180) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const c = cv.getContext('2d');
    const img = c.createImageData(size, size);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    c.putImageData(img, 0, 0);
    return cv;
  }

  function drawClouds(ctx, W, horizon, pal, seed, t) {
    const r = rngFrom(seed + 99);
    const col = mix(pal.bot, [255, 255, 255], 0.55);
    for (let i = 0; i < 6; i++) {
      const baseX = r() * W * 1.4;
      const x = ((baseX + t * (4 + r() * 5)) % (W * 1.4)) - W * 0.2;
      const y = horizon * (0.12 + r() * 0.45);
      const w = W * (0.1 + r() * 0.14);
      for (let k = 0; k < 9; k++) {
        const cx = x + (r() - 0.5) * w, cy = y + (r() - 0.5) * w * 0.12;
        const rr = w * (0.18 + r() * 0.22);
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rr);
        g.addColorStop(0, css(col, 0.22 * (1 - pal.night * 0.7)));
        g.addColorStop(1, css(col, 0));
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.ellipse(cx, cy, rr, rr * 0.45, 0, 0, TAU); ctx.fill();
      }
    }
  }

  // ================================================================== Sommerfugler og ildfluer
  function makeCritters(seed) {
    const r = rngFrom(seed + 300);
    const palette = [['#f2c24a', '#4a3214'], ['#f4f1ea', '#5a5a5a'], ['#7fb6ea', '#2c3e6a'], ['#e98a3c', '#2b1a10']];
    return {
      butterflies: Array.from({ length: 3 }, () => ({ x: r(), y: 0.55 + r() * 0.3, p: r() * 100, c: palette[Math.floor(r() * palette.length)], sp: 0.6 + r() * 0.6 })),
      flies: Array.from({ length: 28 }, () => ({ x: r(), y: 0.4 + r() * 0.55, p: r() * 100, sp: 0.3 + r() * 0.5 })),
    };
  }

  function drawCritters(ctx, W, Hh, horizon, pal, crit, t) {
    if (pal.night < 0.6) {
      for (const b of crit.butterflies) {
        const tt = t * b.sp + b.p;
        const x = (b.x * W + Math.sin(tt * 0.31) * W * 0.25 + Math.sin(tt * 0.9) * 30 + W) % W;
        const y = lerp(horizon, Hh, b.y) + Math.sin(tt * 1.3) * 26 + Math.sin(tt * 3.1) * 6;
        const flap = Math.abs(Math.sin(tt * 14));
        const s = 7 + b.y * 6;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.sin(tt * 0.7) * 0.3);
        ctx.globalAlpha = 1 - pal.night;
        for (const side of [-1, 1]) {
          ctx.save();
          ctx.scale(side * (0.25 + flap * 0.75), 1);
          ctx.beginPath(); ctx.ellipse(s * 0.55, -s * 0.35, s * 0.6, s * 0.45, -0.5, 0, TAU);
          ctx.fillStyle = b.c[0]; ctx.fill();
          ctx.beginPath(); ctx.ellipse(s * 0.45, s * 0.3, s * 0.38, s * 0.3, 0.6, 0, TAU);
          ctx.fill();
          ctx.strokeStyle = b.c[1]; ctx.lineWidth = 0.8; ctx.stroke();
          ctx.restore();
        }
        ctx.fillStyle = b.c[1];
        ctx.fillRect(-0.8, -s * 0.5, 1.6, s);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }
    if (pal.night > 0.2) {
      ctx.globalCompositeOperation = 'lighter';
      for (const f of crit.flies) {
        const tt = t * f.sp + f.p;
        const x = (f.x * W + Math.sin(tt * 0.4) * 40 + Math.sin(tt * 1.7) * 12) % W;
        const y = lerp(horizon, Hh, f.y) + Math.sin(tt * 0.9) * 18;
        const blink = Math.max(0, Math.sin(tt * 2.3)) ** 3;
        const g = ctx.createRadialGradient(x, y, 0, x, y, 10);
        g.addColorStop(0, `rgba(230,255,150,${0.8 * blink * pal.night})`);
        g.addColorStop(1, 'rgba(230,255,150,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - 10, y - 10, 20, 20);
      }
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  // ================================================================== Scenen
  function mount(host, opts = {}) {
    const canvas = document.createElement('canvas');
    canvas.className = 'meadow-canvas';
    host.appendChild(canvas);
    const tip = document.createElement('div');
    tip.className = 'meadow-tip';
    host.appendChild(tip);
    const ctx = canvas.getContext('2d');
    const seed = opts.seed ?? 20261204;
    const grain = makeGrain();
    const crit = makeCritters(seed);

    let W = 0, Hh = 0, dpr = 1, horizon = 0;
    let bg = null, bgKey = '', fg = null;
    let blades = [];
    let items = [];
    let data = { flowers: [], species: {}, bud: null };
    let heads = [];
    let raf = 0, last = 0, mouse = null, destroyed = false;
    const fixedHour = opts.hour;

    function hourNow() {
      if (fixedHour != null) return fixedHour;
      const d = new Date();
      return d.getHours() + d.getMinutes() / 60;
    }

    function depthToY(d) { return horizon * 1.08 + Math.pow(d, 1.35) * (Hh - horizon * 1.08); }
    function depthScale(d) { return 0.22 + 0.95 * Math.pow(d, 1.25); }

    function layout() {
      const rect = host.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = Math.max(200, rect.width); Hh = Math.max(160, rect.height);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(Hh * dpr);
      canvas.style.width = W + 'px'; canvas.style.height = Hh + 'px';
      horizon = Hh * 0.42;
      bgKey = '';
      // gresstrå (samme hver gang, takket være fast frø)
      const r = rngFrom(seed + 77);
      const count = Math.round(W * Hh / 260);
      blades = [];
      for (let i = 0; i < count; i++) {
        const d = Math.pow(r(), 0.75);
        blades.push({ x: r() * W, d, h: (10 + r() * 22) * depthScale(d) * (Hh / 600), hue: r(), ph: r() * TAU, lean: (r() - 0.5) * 0.5 });
      }
      buildForeground();
      rebuild();
    }

    // store, uskarpe gresstrå helt nærmest – som i et fotografi med liten dybdeskarphet
    function buildForeground() {
      fg = document.createElement('canvas');
      fg.width = canvas.width; fg.height = canvas.height;
      const c = fg.getContext('2d');
      c.scale(dpr, dpr);
      c.filter = `blur(${Math.round(Hh / 160)}px)`;
      const r = rngFrom(seed + 555);
      for (let i = 0; i < 26; i++) {
        const x = r() * W, h = Hh * (0.12 + r() * 0.16), w = 2 + r() * 4, lean = (r() - 0.5) * 0.6;
        const edge = x < W * 0.22 || x > W * 0.78;
        if (!edge && r() < 0.7) continue;
        c.beginPath();
        c.moveTo(x - w, Hh + 4);
        c.quadraticCurveTo(x + lean * h * 0.4, Hh - h * 0.6, x + lean * h, Hh - h);
        c.quadraticCurveTo(x + lean * h * 0.4 + w * 0.5, Hh - h * 0.6, x + w, Hh + 4);
        c.fillStyle = `rgba(${40 + r() * 30},${70 + r() * 40},${30 + r() * 20},0.75)`;
        c.fill();
      }
    }

    function rebuild() {
      items = blades.map((b) => ({ kind: 'g', d: b.d, b }));
      for (const f of data.flowers) items.push({ kind: 'f', d: f.y, f });
      if (data.bud) items.push({ kind: 'bud', d: 0.8 });
      items.sort((a, b) => a.d - b.d);
    }

    function ensureBg(pal) {
      const key = `${W}x${Hh}|${Math.round(pal.hour * 12)}`;
      if (key === bgKey) return;
      bgKey = key;
      bg = document.createElement('canvas');
      bg.width = canvas.width; bg.height = canvas.height;
      const b = bg.getContext('2d');
      b.scale(dpr, dpr);
      drawBackground(b, W, Hh, horizon, pal, seed);
    }

    function wind(x, t) {
      return Math.sin(t * 0.9 + x * 0.006) * 0.35 + Math.sin(t * 2.1 + x * 0.017) * 0.12 + Math.max(0, Math.sin(t * 0.23)) ** 6 * 0.35;
    }

    function frame(now) {
      if (destroyed) return;
      raf = requestAnimationFrame(frame);
      if (document.hidden) return;
      const fps = typeof opts.fps === 'function' ? opts.fps() : 40;
      if (now - last < 1000 / fps) return;
      last = now;
      const t = now / 1000;
      const pal = paletteAt(hourNow());
      pal.hour = hourNow();
      ensureBg(pal);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.drawImage(bg, 0, 0, W, Hh);
      drawClouds(ctx, W, horizon, pal, seed, t);

      heads = [];
      const sizeBase = Hh * 0.15;
      const grassLight = 0.8 + pal.light * 0.2;
      for (const it of items) {
        if (it.kind === 'g') {
          const b = it.b;
          const y = depthToY(b.d);
          const w = wind(b.x, t) + b.lean;
          let col = mix(mix(pal.far, pal.near, b.d), b.hue > 0.7 ? [196, 178, 96] : [160, 190, 90], b.hue > 0.7 ? (b.hue - 0.7) * 1.6 : b.hue * 0.18);
          if (b.hue < 0.18) col = shade(col, -0.28);
          ctx.beginPath();
          const bw = 0.6 + b.d * 1.8;
          ctx.moveTo(b.x - bw, y);
          ctx.quadraticCurveTo(b.x + w * b.h * 0.3, y - b.h * 0.6, b.x + w * b.h * 0.7, y - b.h);
          ctx.quadraticCurveTo(b.x + w * b.h * 0.3 + bw * 0.4, y - b.h * 0.6, b.x + bw, y);
          ctx.fillStyle = css(shade(col, (b.hue - 0.5) * 0.3 * grassLight));
          ctx.fill();
        } else if (it.kind === 'f') {
          const f = it.f;
          const x = f.x * W, y = depthToY(f.y);
          const age = (Date.now() - new Date(f.plantedAt).getTime()) / 1000;
          const grow = f.fresh ? clamp(age / 2.5, 0, 1) : 1;
          const sc = depthScale(f.y);
          const glow = pal.night > 0.2 ? pal.night : 0;
          const h = drawPlant(ctx, f.species, x, y, sizeBase * sc, wind(x, t), f.seed, { wilted: f.wilted, grow: smooth(grow), glow, t });
          if (h) heads.push({ ...h, f });
          if (f.fresh && grow < 1) sparkle(ctx, x, y - sizeBase * sc, t, 1 - grow);
        } else if (it.kind === 'bud') {
          const bx = W * (opts.budX ?? 0.74);
          drawBud(ctx, bx, depthToY(0.8), sizeBase * depthScale(0.8), data.bud, t, wind(bx, t));
        }
      }

      drawCritters(ctx, W, Hh, horizon, pal, crit, t);

      // varmt lys fra sola over hele engen
      if (pal.night < 0.9) {
        const dayT = clamp((pal.hour - 5) / 17, 0, 1);
        const sx = W * (0.12 + 0.76 * dayT);
        const lg = ctx.createRadialGradient(sx, horizon * 0.6, 0, sx, horizon * 0.6, W * 0.9);
        lg.addColorStop(0, css(pal.sun, 0.35 * (1 - pal.night)));
        lg.addColorStop(1, css(pal.sun, 0));
        ctx.globalCompositeOperation = 'soft-light';
        ctx.fillStyle = lg;
        ctx.fillRect(0, 0, W, Hh);
        ctx.globalCompositeOperation = 'source-over';
      }
      if (fg) ctx.drawImage(fg, 0, 0, W, Hh);

      // natt: mørkere farger, men glød og ildfluer skal lyse
      if (pal.night > 0) {
        ctx.globalCompositeOperation = 'multiply';
        ctx.fillStyle = `rgba(70,85,140,${0.55 * pal.night})`;
        ctx.fillRect(0, horizon, W, Hh - horizon);
        ctx.globalCompositeOperation = 'source-over';
        if (data.flowers.some((f) => (ART[f.species] || {}).glow)) {
          for (const h of heads) {
            const art = ART[h.f.species];
            if (!art?.glow) continue;
            ctx.globalCompositeOperation = 'lighter';
            const g = ctx.createRadialGradient(h.x, h.y, 0, h.x, h.y, h.r * 3);
            g.addColorStop(0, css(hex(art.glow), 0.28 * pal.night));
            g.addColorStop(1, css(hex(art.glow), 0));
            ctx.fillStyle = g;
            ctx.fillRect(h.x - h.r * 3, h.y - h.r * 3, h.r * 6, h.r * 6);
            ctx.globalCompositeOperation = 'source-over';
          }
        }
        drawCritters(ctx, W, Hh, horizon, { ...pal, night: pal.night }, { butterflies: [], flies: crit.flies }, t);
      }

      // kornete papir og vignett gir et malt preg
      ctx.globalAlpha = 0.07;
      ctx.globalCompositeOperation = 'overlay';
      ctx.fillStyle = ctx.createPattern(grain, 'repeat');
      ctx.fillRect(0, 0, W, Hh);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      const v = ctx.createRadialGradient(W / 2, Hh * 0.55, Math.min(W, Hh) * 0.35, W / 2, Hh * 0.55, Math.max(W, Hh) * 0.8);
      v.addColorStop(0, 'rgba(0,0,0,0)');
      v.addColorStop(1, 'rgba(10,12,20,0.38)');
      ctx.fillStyle = v;
      ctx.fillRect(0, 0, W, Hh);

      updateTip();
    }

    function sparkle(ctx, x, y, t, k) {
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + t * 2;
        const rr = 14 + (1 - k) * 22;
        dot(ctx, x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.7, 1.6, [255, 246, 200], k);
      }
      ctx.globalCompositeOperation = 'source-over';
    }

    function drawBud(ctx, x, y, h, bud, t, w) {
      const p = clamp(bud.progress || 0, 0, 1);
      const H = h * (0.35 + 0.75 * p);
      const tx = x + w * H * 0.3, ty = y - H;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x, (y + ty) / 2, tx, ty);
      ctx.strokeStyle = '#5f8a3e'; ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.stroke();
      drawLeaf(ctx, lerp(x, tx, 0.3), lerp(y, ty, 0.3), -1.0, H * 0.22, H * 0.08, 'oval', hex('#6a9a45'), hex('#2d4a1e'));
      drawLeaf(ctx, lerp(x, tx, 0.45), lerp(y, ty, 0.45), 1.1, H * 0.2, H * 0.07, 'oval', hex('#6a9a45'), hex('#2d4a1e'));
      const g = ctx.createRadialGradient(tx, ty, 0, tx, ty, h * 0.6);
      g.addColorStop(0, `rgba(255,236,170,${0.25 + 0.15 * Math.sin(t * 2)})`);
      g.addColorStop(1, 'rgba(255,236,170,0)');
      ctx.fillStyle = g; ctx.fillRect(tx - h * 0.6, ty - h * 0.6, h * 1.2, h * 1.2);
      const br = h * (0.06 + 0.08 * p);
      ctx.save(); ctx.translate(tx, ty); ctx.rotate(w * 0.3);
      ctx.beginPath(); ctx.ellipse(0, -br * 0.6, br * 0.7, br * 1.2, 0, 0, TAU);
      const bg2 = ctx.createLinearGradient(0, 0, 0, -br * 2);
      bg2.addColorStop(0, '#5f8a3e'); bg2.addColorStop(1, p > 0.6 ? '#f3d9e6' : '#9bc46a');
      ctx.fillStyle = bg2; ctx.fill(); ctx.strokeStyle = 'rgba(40,60,30,.5)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.restore();
    }

    function updateTip() {
      if (!mouse) { tip.style.opacity = 0; return; }
      let best = null, bd = 1e9;
      for (const h of heads) {
        const d = Math.hypot(h.x - mouse.x, h.y - mouse.y);
        if (d < h.r * 1.6 && d < bd) { bd = d; best = h; }
      }
      if (!best) { tip.style.opacity = 0; canvas.style.cursor = ''; return; }
      const sp = data.species[best.f.species] || { name: best.f.species };
      const when = new Date(best.f.plantedAt);
      const date = `${when.getDate()}.${when.getMonth() + 1}.`;
      tip.innerHTML = `<b>${sp.name}</b>${best.f.wilted ? ' <span class="wilt">(visnet)</span>' : ''}<span>${sp.latin ? `<i>${sp.latin}</i> · ` : ''}${best.f.note ? best.f.note + ' · ' : ''}${date}</span>`;
      tip.style.left = Math.min(W - 220, best.x + 14) + 'px';
      tip.style.top = Math.max(8, best.y - 46) + 'px';
      tip.style.opacity = 1;
      canvas.style.cursor = 'pointer';
    }

    canvas.addEventListener('mousemove', (e) => { const r = canvas.getBoundingClientRect(); mouse = { x: e.clientX - r.left, y: e.clientY - r.top }; });
    canvas.addEventListener('mouseleave', () => { mouse = null; });
    canvas.addEventListener('click', () => {
      const h = heads.find((x) => mouse && Math.hypot(x.x - mouse.x, x.y - mouse.y) < x.r * 1.6);
      if (h && opts.onFlowerClick) opts.onFlowerClick(h.f);
    });

    const ro = new ResizeObserver(() => layout());
    ro.observe(host);
    layout();
    raf = requestAnimationFrame(frame);

    return {
      update(next) {
        const prevIds = new Set(data.flowers.map((f) => f.id));
        const isFirst = data.flowers.length === 0 && !data._init;
        data = { ...next, _init: true };
        if (!isFirst) for (const f of data.flowers) if (!prevIds.has(f.id)) f.fresh = true;
        rebuild();
      },
      destroy() { destroyed = true; cancelAnimationFrame(raf); ro.disconnect(); canvas.remove(); tip.remove(); },
    };
  }

  // ================================================================== Herbarieark
  function drawSpecimen(canvas, id, o = {}) {
    const w = canvas.width, h = canvas.height;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, w, h);
    if (o.paper !== false) {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#f6efe0'); g.addColorStop(1, '#ebe0c8');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 0.09; ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = ctx.createPattern(makeGrain(120), 'repeat'); ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }
    const art = ART[id] || DEFAULT_ART;
    ctx.save();
    if (o.locked) ctx.filter = 'brightness(0) opacity(0.16)';
    const extra = art.head === 'spike' ? art.r * art.len * 2.2 : art.head === 'bells' ? art.r * 4 : art.r * 3.2;
    const plantH = (h * 0.8) / (art.H * 1.15 + extra);
    drawPlant(ctx, id, w / 2, h * 0.93, plantH, 0, hashStr(id) % 997 + 3, { glow: o.glow || 0, t: 0, headScale: 2.2 });
    ctx.restore();
    // liten tape-bit i hjørnet, som på et ekte herbarieark
    if (o.paper !== false && !o.locked) {
      ctx.save(); ctx.translate(w * 0.5, h * 0.93); ctx.rotate(-0.05);
      ctx.fillStyle = 'rgba(240,232,205,0.85)'; ctx.fillRect(-w * 0.12, -5, w * 0.24, 10);
      ctx.restore();
    }
  }

  window.Meadow = { mount, drawSpecimen, ART, paletteAt };
})();

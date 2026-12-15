"use strict";
(function (root) {
  const Noise = root.Perlin2D || require("./noise.js");
  const defaults = {
    seed: 2026, preset: 0, size: 1024, resolution: 257, maxHeight: 180,
    frequency: 0.004, octaves: 6, persistence: 0.5, lacunarity: 2, ridge: 0.65, warp: 0.35
  };
  const clamp = x => Math.min(1, Math.max(0, x));
  const mix = (a, b, t) => a + (b - a) * t;
  function smooth(a, b, x) {
    const t = clamp((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  }
  function hill(x, z, rx, rz) { return Math.exp(-x * x / (rx * rx) - z * z / (rz * rz)); }

  class Terrain {
    constructor(settings = {}) {
      const s = this.settings = Object.assign({}, defaults, settings);
      const n = this.n = s.resolution;
      this.size = s.size;
      this.step = s.size / (n - 1);
      this.heights = new Float32Array(n * n);
      this.normals = new Float32Array(n * n * 3);
      this.colors = new Float32Array(n * n * 3);
      this.vertices = new Float32Array(n * n * 9);
      this.noise = new Noise(s.seed);
      this.generate();
      this.buildVertices();
    }

    // 大尺度地貌用相对坐标构图，噪声的频率仍按真实世界单位计算。
    elevation(wx, wz) {
      const s = this.settings, p = this.noise;
      const f = s.frequency * s.size / 1024;
      let x = wx * 1024 / s.size, z = wz * 1024 / s.size;
      const a = x * f, b = z * f;
      // 域扭曲用两个不相关的低频噪声场改变采样位置，使山谷自然弯曲。
      if (s.warp) {
        const u = p.sample(0.65 * a + 7.1, 0.65 * b + 18.5);
        const v = p.sample(0.65 * a - 23.8, 0.65 * b + 2.4);
        x += s.warp * (163 * u + 30 * p.sample(2 * a - 10, 2 * b + 1.1));
        z += s.warp * (163 * v + 30 * p.sample(2 * a + 27, 2 * b + 7.9));
      }
      const u = x * f, v = z * f;
      const low = p.sample(u * 0.6 - 11.78, v * 0.6 + 1.48);
      const mid = p.sample(u * 1.35 + 21.39, v * 1.35 - 5.37);
      const detail = p.fbm(u * 1.85 + 7.82, v * 1.85 - 4.31,
        s.octaves, s.persistence, s.lacunarity, s.ridge);
      // 谷底中轴、两岸宽度和主山脉位置都随种子改变，不受水位影响。
      const axis = 86 * p.sample(13.7, v * 0.69 + 4.2) + 0.07 * z;
      const d = Math.abs(x - axis);
      const far = smooth(85, 300, -z + 85 * low);
      // 山系由不等距的支脉组成。扭曲后的坐标决定鞍部与山尖，远处回落以露出山脊线。
      const spur = Math.min(Math.abs(x + 352) + 30, Math.abs(x + 112),
        Math.abs(x - 115) + 16, Math.abs(x - 319) + 14, Math.abs(x - 497) + 29);
      const serration = 0.22 - 0.0042 * spur - 0.26 * smooth(315, 491, -z);
      const crest = 0.715 + serration + 0.20 * low + 0.18 * mid + 0.79 * detail;
      const foothill = smooth(50, 258, d + 30 * mid);
      switch (s.preset) {
        case 1: { // 草原：低丘占据前景，远景陡然升起雪山。
          const meadow = 0.33 + 0.14 * low + 0.072 * mid + 0.13 * detail
            + 0.08 * foothill - 0.25 * hill(x - axis - 100, z + 105, 90, 145);
          return mix(meadow, crest, smooth(128, 370, -z + 128 * low));
        }
        case 2: { // 峡湾：狭长曲折的深槽和两侧快速抬升的岩壁。
          const wall = smooth(41, 122, d + 25 * mid);
          return 0.045 + wall * (0.58 + 0.29 * low + 0.14 * mid + 0.4 * detail)
            + 0.16 * far + 0.03 * detail;
        }
        case 3: { // 云海：分离的尖峰从低谷中拔起。
          const summit = Math.pow(clamp(0.42 + 0.4 * low + 0.69 * mid + 0.52 * detail), 1.6);
          return 0.13 + 0.88 * summit + 0.23 * detail + 0.1 * far;
        }
        case 4: { // 海岛：削低陆地之间的鞍部，边缘逐渐沉入海中。
          const atoll = smooth(595, 230, Math.hypot(x, z));
          const island = clamp(0.34 + 0.59 * low + 0.59 * mid + 0.35 * detail);
          // 海岛半山腰以下留出较宽的沙滩和浅水台地。
          const shelf = 0.36 * smooth(.17, .59, island) + .54 * Math.pow(island, 3);
          return 0.025 + atoll * (shelf + 0.035 + 0.052 * detail);
        }
        case 5: { // 冰川：高地与缓坡谷底之间由宽阔的 U 形槽连接。
          const ice = smooth(12, 210, Math.abs(x - 1.8 * axis) + 24 * mid);
          return 0.14 + 0.18 * far + 0.12 * low + 0.11 * detail
            + ice * (0.52 + 0.11 * mid + 0.39 * detail);
        }
        default: { // 阿尔卑斯：中央湖盆，两侧山坡，远景主峰与前景山肩。
          const bank = smooth(46, 205, d + 37 * mid - 22 * low);
          const near = smooth(97, 372, z + 46 * low);
          const shoulder = hill(x + 136, z - 226, 93, 126);
          const slope = 0.085 + 0.046 * low + 0.045 * mid + 0.045 * detail
            + bank * (0.36 + 0.20 * low + 0.12 * mid + 0.35 * detail)
            + near * (0.31 + 0.13 * low + 0.10 * detail) + 0.063 * shoulder - 0.07 * bank * near;
          return mix(slope, crest + 0.08 * hill(x + 81, z + 269, 94, 114), far);
        }
      }
    }

    generate() {
      const { n, size, heights, step } = this;
      let highest = -Infinity, top = 0;
      for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
        const k = z * n + x;
        const h = this.elevation(x * step - size / 2, z * step - size / 2);
        heights[k] = h;
        if (h > highest) { highest = h; top = k; }
      }
      // 保持低地原有高度，用平滑曲线压缩高处，露出宽阔的雪线过渡带，避免截出平头山。
      const knee = 0.48;
      for (let i = 0; i < heights.length; ++i) {
        const h = heights[i];
        const ratio = (h - knee) / Math.max(0.001, highest - knee);
        const t = h > knee ? knee + (1 - knee) * ratio * (1.38 - 0.38 * ratio) : h;
        heights[i] = this.settings.maxHeight * clamp(t);
      }
      this.peak = [(top % n) * step - size / 2, heights[top], Math.floor(top / n) * step - size / 2];
    }

    buildVertices() {
      const { n, size, heights: h, normals, colors, vertices, step } = this;
      for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
        const k = z * n + x, j = 3 * k, o = 9 * k;
        // 中间点取中心差分，边缘点取单边差分。分母使用真实水平距离。
        const l = Math.max(x - 1, 0), r = Math.min(x + 1, n - 1);
        const a = Math.max(z - 1, 0), b = Math.min(z + 1, n - 1);
        const dx = (h[z * n + r] - h[z * n + l]) / ((r - l) * step);
        const dz = (h[b * n + x] - h[a * n + x]) / ((b - a) * step);
        const inv = 1 / Math.sqrt(1 + dx * dx + dz * dz);
        normals[j] = -dx * inv; normals[j + 1] = inv; normals[j + 2] = -dz * inv;
        const wx = x * step - size / 2, wz = z * step - size / 2;
        // 给片元着色器提供细微冷暖色调，避免随帧闪动或改变主要材质。
        const grain = this.noise.sample(wx * 0.082 + 2.7, wz * 0.082 + 0.9);
        const warmth = this.noise.sample(wx * 0.019 + 5, wz * 0.019 + 1.7);
        colors[j] = 1 + 0.08 * grain + 0.045 * warmth;
        colors[j + 1] = 1 + 0.075 * grain + 0.015 * warmth;
        colors[j + 2] = 1 + 0.07 * grain - 0.045 * warmth;
        vertices[o] = wx; vertices[o + 1] = h[k]; vertices[o + 2] = wz;
        for (let axis = 0; axis < 3; axis++) {
          vertices[o + 3 + axis] = normals[j + axis];
          vertices[o + 6 + axis] = colors[j + axis];
        }
      }
    }

    heightAt(x, z) {
      // 输入是世界坐标。找出相邻四点后依次沿 X、Z 插值，越界位置取最近的地图边界。
      const n = this.n, u = clamp(x / this.size + 0.5) * (n - 1);
      const v = clamp(z / this.size + 0.5) * (n - 1);
      const i = Math.min(n - 2, Math.floor(u)), j = Math.min(n - 2, Math.floor(v));
      const k = j * n + i, h = this.heights;
      return mix(mix(h[k], h[k + 1], u - i), mix(h[k + n], h[k + n + 1], u - i), v - j);
    }
  }

  root.Terrain = Terrain;
  if (typeof module !== "undefined" && module.exports) module.exports = Terrain;
})(typeof window !== "undefined" ? window : globalThis);

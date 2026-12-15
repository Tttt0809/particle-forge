"use strict";
// 二维梯度噪声。不调用 Math.random，换地图或刷新后可以重现相同的置换表。
(function (root) {
  const q = Math.SQRT1_2;
  const gx = [1, q, 0, -q, -1, -q, 0, q];
  const gz = [0, q, 1, q, 0, -q, -1, -q];

  // 两端一阶、二阶导数均为零，插值跨越单位方格时不出现硬折线。
  function fade(t) { return t * t * t * (t * (t * 6 - 15) + 10); }
  function dot(index, x, z) { return gx[index & 7] * x + gz[index & 7] * z; }

  class Perlin2D {
    constructor(seed) {
      // 将十进制种子按字符散列，负号和整数高位也参与置换。
      let state = 2166136261;
      for (const c of String(seed)) state = Math.imul(state ^ c.charCodeAt(0), 16777619);
      if (!state) state = 1;
      const p = this.permutation = new Uint8Array(512);
      for (let i = 0; i < 256; i++) p[i] = i;
      for (let i = 255; i > 0; i--) {
        // xorshift32 生成确定性的伪随机数，Fisher-Yates 洗牌。
        state ^= state << 13;
        state ^= state >>> 17;
        state ^= state << 5;
        const j = Math.floor((state >>> 0) * (i + 1) / 4294967296);
        const temp = p[i]; p[i] = p[j]; p[j] = temp;
      }
      p.set(p.subarray(0, 256), 256);
    }

    sample(x, z) {
      const ix = Math.floor(x), iz = Math.floor(z);
      const i = ix & 255, j = iz & 255;
      const u = x - ix, v = z - iz;
      const p = this.permutation;
      const a = p[i] + j, b = p[i + 1] + j;
      // 四角分别取梯度向量与局部位移的点积，先沿 x 再沿 z 平滑插值。
      const tl = dot(p[a], u, v), tr = dot(p[b], u - 1, v);
      const bl = dot(p[a + 1], u, v - 1), br = dot(p[b + 1], u - 1, v - 1);
      const tx = fade(u), top = tl + tx * (tr - tl), bottom = bl + tx * (br - bl);
      return Math.SQRT2 * (top + fade(v) * (bottom - top));
    }

    fbm(x, z, octaves, persistence, lacunarity, ridge = 0) {
      let sum = 0, amp = 1, weight = 0;
      for (let i = 0; i < octaves; i++) {
        const n = this.sample(x, z);
        // 折叠噪声的零等值线得到尖脊。减去均值附近的偏移，避免整片地形一起抬升。
        const r = 1 - Math.abs(n);
        const ridged = r * r - 0.57;
        sum += amp * (n + ridge * (ridged - n));
        weight += amp;
        amp *= persistence;
        // 每层旋转采样方向、平移原点，减轻整数频率造成的网格印记。
        const nextX = (0.8 * x - 0.6 * z) * lacunarity + 7.63;
        z = (0.6 * x + 0.8 * z) * lacunarity - 11.27;
        x = nextX;
      }
      return sum / weight;
    }
  }

  root.Perlin2D = Perlin2D;
  if (typeof module !== "undefined" && module.exports) module.exports = Perlin2D;
})(typeof window !== "undefined" ? window : globalThis);

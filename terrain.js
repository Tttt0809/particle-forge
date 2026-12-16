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
        default: {
          // 冰斗湖：两条相交的山脊构成主山体，前后错开并在鞍部相接。
          // 斜向岩层和分支沟谷会贯穿整片山坡，轮廓由种子扰动。
          const sx = x + 17 * mid, sz = z + 22 * low;
          // 斜向的三棱山脊向谷底扇形展开，各道分水岭长度不同。
          const flank = (cx,cz,tilt,h,fall,across) => {
            const az=sz-cz, ax=sx-cx;
            const spread=Math.abs(ax-tilt*az)*across;
            return h-Math.max(spread*.84+Math.abs(az)*fall*.68,
                               Math.abs(az)*fall+spread*.41);
          };
          const spine=Math.max(
            flank(-65,-126,.37,1.16,.0071,.0073),
            flank(-25,-127,.24,.995,.0063,.011),
            flank(-122,-133,-.22,.98,.0053,.0076),
            flank(-82,-87,-.75,.895,.0065,.01),
            flank(-95,-161,-.60,1.02,.0056,.0051),
            flank(-21,-193,.29,.97,.0054,.0066),
            flank(-161,-101,-.17,.79,.0042,.0072),
            flank(-259,-92,.58,.93,.0043,.0057),
            flank(132,-127,.60,.86,.0059,.0074),
            flank(182,-222,-.45,1.03,.0046,.0048),
            flank(69,-308,.16,.94,.0037,.0043),
            flank(-233,-339,-.25,1.08,.0031,.0028)
          );
          // 陡坡上的刻蚀线沿着坡面走向伸展。高频褶皱在山麓逐步减弱。
          const side=(x+62)/Math.max(1,1+Math.max(0,z+123)*.006);
          const cut1=Math.abs(p.sample(side*f*5.1+3.6,z*f*2.6+8.43));
          const cut2=Math.abs(p.sample((side+.24*z)*f*9.4+3.1,z*f*3.4));
          const cut3=Math.abs(p.sample((x+.15*z)*f*16.5,z*f*8.4));
          const scour=(.16*cut1+.09*cut2+.055*cut3)*(.55+.72*s.ridge);
          const splinter=p.sample(26.7+x*f*17.1+cut1*.8,z*f*11.7+1.38);
          const ridge=spine+.38*detail+.08*mid-1.16*scour+.068*splinter;
          const mass=.22+.09*low+.26*detail+.09*mid;
          const cliffs=Math.max(ridge, mass+.5*smooth(136,378,-z));
          const iceWall=smooth(20,121,-z+23*mid+.17*Math.abs(x));
          const bend = Math.abs(x-axis*.55-23*Math.sin(z*.021));
          const land = smooth(42,194,bend+20*mid+9*low);
          const spurL = hill(x+80,z-101,67,33);
          const spurR = hill(x-102,z-30,62,59);
          const bank = .064+land*(.35+.13*mid+.13*low+.19*detail)
                       +.16*spurL+.18*spurR+.04*mid+.07*detail;
          const shore = smooth(135,354,z+22*low+18*mid);
          const lookout = .38 + .115*mid + .073*low + .14*detail;
          const basin = mix(bank,lookout,shore);
          // 伸入湖中的碎石脊与断开的低矮沙洲。
          const shoal=.227*hill(x-28,z-93-.19*x,31,12)+.018*mid+.04*detail;
          return Math.max(shoal,mix(basin,mass+.5*smooth(136,378,-z),iceWall),
                          cliffs*smooth(-97,30,-z+Math.abs(x)*.13))+.043*detail;
        }
      }
    }

    erode(){
      // 按海拔从高到低追踪每格的最大下降方向。汇集越多，坡面切入越深。
      // 采用固定桶数的计数排序，避免每次生成时对十几万点逐个比较。
      const n=this.n,h=this.heights,H=this.settings.maxHeight,step=this.step;
      const bucket=new Int32Array(1024).fill(-1),next=new Int32Array(h.length);
      const flow=new Float32Array(h.length).fill(1),cut=new Float32Array(h.length);
      for(let i=0;i<h.length;i++){
        const bin=Math.min(1023,Math.floor(h[i]/H*1023));
        next[i]=bucket[bin];bucket[bin]=i;
      }
      const offsets=[1,-1,n,-n,n+1,n-1,1-n,-n-1];
      for(let bin=1023;bin>=0;bin--)for(let i=bucket[bin];i!==-1;i=next[i]){
        if(i<n||i>=n*(n-1)||i%n===0||i%n===n-1)continue;
        let best=0,target=i;
        for(let j=0;j<8;j++){
          const drop=(h[i]-h[i+offsets[j]])*(j<4?1:Math.SQRT1_2);
          if(drop>best){target=i+offsets[j];best=drop}
        }
        if(target===i)continue;
        flow[target]+=flow[i];
        const channel=clamp(Math.log2(flow[i])*.23);
        cut[i]=H*.042*channel*smooth(.08,.78,best/step)*smooth(.32,.54,h[i]/H);
      }
      for(let i=0;i<h.length;i++)h[i]-=cut[i];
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
        const t = h > knee ? knee + (1 - knee) * ratio * (1.14 - 0.14 * ratio) : h;
        heights[i] = this.settings.maxHeight * clamp(t);
      }
      if(this.settings.preset!==4)this.erode();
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
        // 比较近邻和较远地势的平均值。在凹陷山沟减弱天光，露出岩脊。
        const sx = Math.max(x-4,0), ex = Math.min(x+4,n-1);
        const sz = Math.max(z-4,0), ez = Math.min(z+4,n-1);
        const laplace = (h[z*n+l] + h[z*n+r] + h[a*n+x] + h[b*n+x])*.25-h[k];
        const valley = (h[z*n+sx]+h[z*n+ex]+h[sz*n+x]+h[ez*n+x])*.25-h[k];
        const ao = 1-Math.min(.089,Math.max(-.071,(laplace*.16+valley*.041)*inv/step));
        colors[j] = ao + 0.08 * grain + 0.045 * warmth;
        colors[j + 1] = ao + 0.075 * grain + 0.015 * warmth;
        colors[j + 2] = ao + 0.07 * grain - 0.045 * warmth;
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

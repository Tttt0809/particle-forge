"use strict";
(function (root) {
  const divisions = 8;
  const strides = [1, 2, 4];

  // 将齐次裁剪不等式 -w <= x,y,z <= w 展开为六个世界空间平面。
  // vp 为列主序矩阵。只判断符号，不必把法线归一化。
  function extractPlanes(vp) {
    const planes = [];
    for (let i = 0; i < 3; i++) for (const sign of [1, -1]) {
      planes.push([vp[3] + sign * vp[i], vp[7] + sign * vp[i + 4],
        vp[11] + sign * vp[i + 8], vp[15] + sign * vp[i + 12]]);
    }
    return planes;
  }

  function inView(box, planes) {
    for (const [a, b, c, d] of planes) {
      // AABB 沿平面法线最远的顶点也在外侧，才能排除整块。
      const x = a >= 0 ? box.x1 : box.x0;
      const y = b >= 0 ? box.y1 : box.y0;
      const z = c >= 0 ? box.z1 : box.z0;
      if (a * x + b * y + c * z + d < 0) return false;
    }
    return true;
  }

  function triangleCount(span, stride) {
    const k = span / stride;
    // 每个边缘粗格从两片变成四片，外边缘再逐段细分。
    return 2 * k * k + (stride === 1 ? 0 : 8 * (k - 1) + 4 * k * (stride - 1));
  }

  function writeBlock(data, offset, n, first, span, stride) {
    const s = stride, row = s * n;
    function triangle(a, b, c) {
      data[offset++] = a;
      data[offset++] = b;
      data[offset++] = c;
    }
    for (let z = 0; z < span; z += s) for (let x = 0; x < span; x += s) {
      const a = first + z * n + x, b = a + s, c = a + row, d = c + s;
      const left = x === 0, right = x + s === span;
      const top = z === 0, bottom = z + s === span;
      if (s === 1 || !(left || right || top || bottom)) {
        // 海拔在 Y 轴，沿右上至左下的对角线剖分，绕序朝上。
        triangle(a, c, b);
        triangle(b, c, d);
        continue;
      }
      // 粗格在区块外沿必须逐点接入原网格。沿周边绕一圈组成三角扇。
      // 无论邻块取何种精度，两者共享完全一致的边界点和边，不留 T 形裂缝。
      const center = a + (row + s) / 2;
      const l = left ? n : row, r = right ? n : row;
      const t = top ? 1 : s, u = bottom ? 1 : s;
      for (let i = a; i < c; i += l) triangle(center, i, i + l);
      for (let i = c; i < d; i += u) triangle(center, i, i + u);
      for (let i = d; i > b; i -= r) triangle(center, i, i - r);
      for (let i = b; i > a; i -= t) triangle(center, i, i - t);
    }
    return offset;
  }

  // 每块保留三份索引范围，顶点只有一份。切换细节层次不重新生成地形。
  function buildBlocks(terrain) {
    const { n, heights, step, size } = terrain;
    const span = (n - 1) / divisions;
    if (span < 8 || span % 4 !== 0) throw new RangeError("分辨率必须满足分块要求");
    const perBlock = strides.reduce((sum, s) => sum + triangleCount(span, s), 0);
    const indices = new Uint32Array(divisions * divisions * perBlock * 3);
    const chunks = [];
    let offset = 0;
    for (let z = 0; z < n - 1; z += span) for (let x = 0; x < n - 1; x += span) {
      const start = z * n + x;
      let y0 = Infinity, y1 = -Infinity;
      for (let j = 0; j <= span; j++) for (let i = 0; i <= span; i++) {
        const h = heights[start + j * n + i];
        y0 = Math.min(y0, h); y1 = Math.max(y1, h);
      }
      const x0 = x * step - size / 2, z0 = z * step - size / 2;
      const chunk = { x0, y0, z0, x1: x0 + span * step, y1, z1: z0 + span * step, ranges: [], level: -1 };
      for (const stride of strides) {
        const first = offset;
        offset = writeBlock(indices, offset, n, start, span, stride);
        chunk.ranges.push({ first, count: offset - first });
      }
      chunks.push(chunk);
    }
    return { chunks, indices };
  }

  function chooseLevel(box, eye, size) {
    const x = (box.x0 + box.x1) / 2, y = (box.y0 + box.y1) / 2, z = (box.z0 + box.z1) / 2;
    const d = Math.hypot(x - eye[0], y - eye[1], z - eye[2]) / size;
    // 远离时稍晚降级，返回时稍晚升级，避免临界距离抖动引起频繁切换。
    const h = 0.025;
    const near = 0.53 + (box.level < 0 ? 0 : box.level === 0 ? h : -h);
    const far = 0.83 + (box.level < 0 ? 0 : box.level === 2 ? -h : h);
    return d < near ? 0 : d < far ? 1 : 2;
  }

  class TerrainGPU {
    constructor(gl, terrain) {
      const { chunks, indices } = buildBlocks(terrain);
      this.gl = gl;
      this.size = terrain.size;
      this.chunks = chunks;
      this.indices = indices;
      this.vao = gl.createVertexArray();
      gl.bindVertexArray(this.vao);
      this.vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.bufferData(gl.ARRAY_BUFFER, terrain.vertices, gl.STATIC_DRAW);
      for (let i = 0; i < 3; ++i) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 36, i * 12);
      }
      this.ebo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ebo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
    }

    prepareWire() {
      // WebGL 2 没有 polygonMode，第一次切换到线框时才为每个三角形展开三条边。
      const gl = this.gl, idx = this.indices;
      const lines = new Uint32Array(idx.length * 2);
      let j = 0;
      for (let i = 0; i < idx.length; i += 3) {
        const a = idx[i], b = idx[i + 1], c = idx[i + 2];
        lines[j++] = a; lines[j++] = b; lines[j++] = b;
        lines[j++] = c; lines[j++] = c; lines[j++] = a;
      }
      this.wireEbo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.wireEbo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, lines, gl.STATIC_DRAW);
      this.indices = null;
    }

    draw(vp, eye, culling = true, lod = true, wire = false) {
      const gl = this.gl, planes = culling ? extractPlanes(vp) : null;
      gl.bindVertexArray(this.vao);
      if (wire && !this.wireEbo) this.prepareWire();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wire ? this.wireEbo : this.ebo);
      let triangles = 0, visible = 0;
      const multiplier = wire ? 2 : 1;
      for (const block of this.chunks) {
        if (planes && !inView(block, planes)) continue;
        block.level = lod ? chooseLevel(block, eye, this.size) : 0;
        const { first, count } = block.ranges[block.level];
        gl.drawElements(wire ? gl.LINES : gl.TRIANGLES, count * multiplier,
          gl.UNSIGNED_INT, first * multiplier * Uint32Array.BYTES_PER_ELEMENT);
        triangles += count / 3;
        visible++;
      }
      gl.bindVertexArray(null);
      return { total: this.chunks.length, visible, triangles };
    }

    dispose() {
      if (!this.vao) return;
      const gl = this.gl;
      gl.deleteVertexArray(this.vao);
      gl.deleteBuffer(this.vbo);
      gl.deleteBuffer(this.ebo);
      if (this.wireEbo) gl.deleteBuffer(this.wireEbo);
      this.vao = this.vbo = this.ebo = this.wireEbo = this.indices = null;
      this.chunks.length = 0;
    }
  }

  root.TerrainGPU = TerrainGPU;
  if (typeof module !== "undefined" && module.exports) module.exports = { TerrainGPU, buildBlocks, extractPlanes, inView };
})(typeof window !== "undefined" ? window : globalThis);

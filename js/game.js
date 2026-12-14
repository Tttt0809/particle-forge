// 三维场景的水平面用 (x, z) 表示。整数坐标是地砖中心，边界落在半整数上。
// # 墙壁，. 通道，S 起点，E 出口，C 金币，K 钥匙。三关都能在进入出口前拿齐金币。
(function () {
  "use strict";

  const levels = [
    { seconds: 90, rows: [
      "###########",
      "#C..#K...E#",
      "#.#.#.###.#",
      "#.#..C#..C#",
      "#.#####.#.#",
      "#...C.#.#.#",
      "#.#.#.#.#.#",
      "#S#...C.#.#",
      "###########"
    ] },
    { seconds: 105, rows: [
      "#############",
      "#C..#.C.#..E#",
      "#.#.#.#.#.#.#",
      "#.#...#...#.#",
      "#.###.#####.#",
      "#..C#...C.#C#",
      "###.#####.#.#",
      "#...#...#.C.#",
      "#.#.#.#.###.#",
      "#S#..C#....K#",
      "#############"
    ] },
    { seconds: 120, rows: [
      "###############",
      "#..C#....C#..E#",
      "#.#.#.###.#.#.#",
      "#.#...#K#....C#",
      "#.#####.#####.#",
      "#..C..#...#...#",
      "###.#.###.#.###",
      "#..C#...#.#C..#",
      "#.#####.#.###.#",
      "#S..C.#.C.#..C#",
      "###############"
    ] }
  ];

  const HALF = 0.22; // 玩家碰撞盒的半边长，墙块的半边长是 0.5。
  const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

  class MazeGame {
    constructor() {
      this.levelCount = levels.length;
      this.speed = 3.2;
      this.events = [];
      this.load(0);
    }

    // 直接选关从 0 分开始。正常过关时 next 会把已有分数存为新的起始分。
    load(level, initialScore = 0) {
      if (!Number.isInteger(level) || !levels[level]) throw new RangeError("关卡不存在");
      this.level = level;
      this.rows = levels[level].rows.slice();
      this.h = this.rows.length;
      this.w = this.rows[0].length;
      this.state = "ready";
      this.time = levels[level].seconds;
      this.initialScore = this.score = initialScore;
      this.events.length = 0;
      this.coins = [];
      this.hasKey = false;
      this.atDoor = false;
      this.rows.forEach((row, z) => {
        for (let x = 0; x < row.length; ++x) {
          switch (row[x]) {
            case "S": this.player = { x, z }; break;
            case "K": this.key = { x, z }; break;
            case "E": this.exit = { x, z }; break;
            case "C": this.coins.push({ x, z, taken: false }); break;
          }
        }
      });
    }

    start()   { if (this.state === "ready") this.state = "playing"; }
    pause()   { if (this.state === "playing") this.state = "paused"; }
    resume()  { if (this.state === "paused") this.state = "playing"; }
    restart() { this.load(this.level, this.initialScore); }

    next() {
      if (this.state !== "won") return;
      const next = (this.level + 1) % this.levelCount;
      this.load(next, next === 0 ? 0 : this.score);
    }

    isWall(x, z) {
      return x < 0 || z < 0 || x >= this.w || z >= this.h || this.rows[z][x] === "#";
    }

    // 只检测移动方向前缘覆盖的格子。X 和 Z 分开处理，撞墙时仍能沿墙滑动。
    moveAxis(axis, amount) {
      if (!amount) return;
      const p = this.player;
      const cross = axis === "x" ? "z" : "x";
      const sign = Math.sign(amount);
      const target = p[axis] + amount;
      const front = Math.round(target + sign * HALF);
      // 恰好相切时不算重叠，避免贴墙走时被砖缝卡住。
      const lo = Math.round(p[cross] - HALF + 1e-8);
      const hi = Math.round(p[cross] + HALF - 1e-8);
      for (let i = lo; i <= hi; ++i) {
        if (axis === "x" ? this.isWall(front, i) : this.isWall(i, front)) {
          p[axis] = front - sign * (0.5 + HALF);
          return;
        }
      }
      p[axis] = target;
    }

    // 键盘转弯时稍有偏差也能进入通道，辅助移动同样经过碰撞检测。
    align(axis, step) {
      const offset = Math.round(this.player[axis]) - this.player[axis];
      if (Math.abs(offset) <= 0.44) {
        this.moveAxis(axis, Math.sign(offset) * Math.min(Math.abs(offset), step * 0.65));
      }
    }

    interact() {
      const p = this.player;
      const emit = (type, item) => this.events.push({ type, x: item.x, z: item.z });
      for (const coin of this.coins) {
        if (!coin.taken && distance(p, coin) <= 0.42) {
          coin.taken = true;
          this.score += 100;
          emit("coin", coin);
        }
      }
      if (!this.hasKey && distance(p, this.key) <= 0.42) {
        this.hasKey = true;
        emit("key", this.key);
      }
      const doorDistance = distance(p, this.exit);
      if (doorDistance <= 0.42) {
        if (this.hasKey) {
          this.state = "won";
          emit("win", this.exit);
        } else if (!this.atDoor) {
          emit("locked", this.exit);
        }
        this.atDoor = true;
      } else if (doorDistance > 0.55) {
        this.atDoor = false;
      }
    }

    // dt 是秒。先归一化移动方向，再拆成短步，避免斜向加速和低帧率下穿墙。
    update(dt, dx = 0, dz = 0) {
      if (this.state !== "playing" || !Number.isFinite(dt) || dt <= 0) return;
      const elapsed = Math.min(dt, this.time);
      const length = Math.hypot(dx, dz);
      const moving = Number.isFinite(length) && length > 1e-8;
      const steps = moving ? Math.ceil(this.speed * elapsed / 0.08) : 1;
      const step = this.speed * elapsed / steps;
      for (let i = 0; i < steps; ++i) {
        if (moving) {
          if (!dz) this.align("z", step);
          if (!dx) this.align("x", step);
          this.moveAxis("x", step * dx / length);
          this.moveAxis("z", step * dz / length);
        }
        this.interact();
        if (this.state === "won") {
          this.time = Math.max(0, this.time - elapsed * (i + 1) / steps);
          return;
        }
      }
      this.time -= elapsed;
      if (this.time <= 0) {
        this.time = 0;
        this.state = "lost";
        this.events.push({ type: "lose", ...this.player });
      }
    }

    // 点击行走使用广度优先搜索。每次只走上下左右一格，记录每一格的来路。
    pathTo(x, z) {
      if (!Number.isFinite(x) || !Number.isFinite(z)) return [];
      x = Math.round(x);
      z = Math.round(z);
      if (this.isWall(x, z)) return [];
      const start = Math.round(this.player.z) * this.w + Math.round(this.player.x);
      const goal = z * this.w + x;
      const previous = new Int32Array(this.w * this.h).fill(-1);
      const queue = [start];
      previous[start] = start;
      for (let i = 0; i < queue.length && previous[goal] === -1; ++i) {
        const cell = queue[i];
        // 每张地图有一圈封闭的外墙，不会跨行绕到另一边。
        for (const n of [cell - 1, cell + 1, cell - this.w, cell + this.w]) {
          const col = n % this.w;
          const row = Math.floor(n / this.w);
          if (previous[n] !== -1 || this.isWall(col, row)) continue;
          // 去收集金币时避开出口，防止路过就自动结束关卡。
          if (n !== goal && this.rows[row][col] === "E") continue;
          previous[n] = cell;
          queue.push(n);
        }
      }
      if (previous[goal] === -1) return [];
      const path = [];
      for (let n = goal; n !== start; n = previous[n]) {
        path.push({ x: n % this.w, z: Math.floor(n / this.w) });
      }
      return path.reverse();
    }
  }

  if (typeof window !== "undefined") window.MazeGame = MazeGame;
  if (typeof module !== "undefined" && module.exports) module.exports = MazeGame;
})();

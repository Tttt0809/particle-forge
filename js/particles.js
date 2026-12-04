"use strict";

const PARTICLE_TYPE = Object.freeze({ FOUNTAIN: 0, ROCKET: 1, SPARK: 2 });

const PARTICLE_PALETTES = Object.freeze({
  aurora: ["#5de5d5", "#7ab8ff", "#7d8cff"],
  ember: ["#ff8a5b", "#ffd166", "#ff5f8f"],
  violet: ["#c77dff", "#7b8cff", "#ff87c8"],
  ice: ["#b8f2e6", "#7dd3fc", "#eef9ff"],
});

class ParticleSystem {
  constructor(capacity = 10000) {
    this.capacity = capacity;
    this.count = 0;
    this.positions = new Float32Array(capacity * 3);
    this.velocities = new Float32Array(capacity * 3);
    this.colors = new Float32Array(capacity * 3);
    this.sizes = new Float32Array(capacity);
    this.ages = new Float32Array(capacity);
    this.lifetimes = new Float32Array(capacity);
    this.explodeTimes = new Float32Array(capacity);
    this.types = new Uint8Array(capacity);
    this.renderData = new Float32Array(capacity * 9);
    this.emitRemainder = 0;
    this.fireworkTimer = 0.45;
  }

  reset() {
    this.count = 0;
    this.emitRemainder = 0;
    this.fireworkTimer = 0.35;
  }

  spawn(options) {
    if (this.count >= this.capacity) return -1;
    const index = this.count;
    const p = index * 3;
    this.positions[p] = options.position[0];
    this.positions[p + 1] = options.position[1];
    this.positions[p + 2] = options.position[2];
    this.velocities[p] = options.velocity[0];
    this.velocities[p + 1] = options.velocity[1];
    this.velocities[p + 2] = options.velocity[2];
    this.colors[p] = options.color[0];
    this.colors[p + 1] = options.color[1];
    this.colors[p + 2] = options.color[2];
    this.sizes[index] = options.size;
    this.ages[index] = 0;
    this.lifetimes[index] = Math.max(0.05, options.lifetime);
    this.explodeTimes[index] = options.explodeTime || 0;
    this.types[index] = options.type;
    this.count += 1;
    return index;
  }

  remove(index) {
    const last = this.count - 1;
    if (index < 0 || index > last) return;
    if (index !== last) {
      const to = index * 3;
      const from = last * 3;
      for (let axis = 0; axis < 3; axis += 1) {
        this.positions[to + axis] = this.positions[from + axis];
        this.velocities[to + axis] = this.velocities[from + axis];
        this.colors[to + axis] = this.colors[from + axis];
      }
      this.sizes[index] = this.sizes[last];
      this.ages[index] = this.ages[last];
      this.lifetimes[index] = this.lifetimes[last];
      this.explodeTimes[index] = this.explodeTimes[last];
      this.types[index] = this.types[last];
    }
    this.count -= 1;
  }

  paletteColors(name) {
    return (PARTICLE_PALETTES[name] || PARTICLE_PALETTES.aurora).map(hexToRgb);
  }

  emitFountain(amount, params) {
    const palette = this.paletteColors(params.palette);
    const available = Math.min(amount, params.maxParticles - this.count);
    for (let i = 0; i < available; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const spreadLimit = Math.tan(params.spreadAngle * Math.PI / 180);
      const spread = Math.sqrt(Math.random()) * spreadLimit;
      const speed = params.initialSpeed * (0.82 + Math.random() * 0.34);
      const colorA = palette[Math.floor(Math.random() * palette.length)];
      const brightness = 0.84 + Math.random() * 0.22;
      this.spawn({
        type: PARTICLE_TYPE.FOUNTAIN,
        position: [
          params.emitterX + (Math.random() - 0.5) * 0.14,
          params.emitterY,
          params.emitterZ + (Math.random() - 0.5) * 0.14,
        ],
        velocity: [Math.cos(angle) * spread * speed, speed, Math.sin(angle) * spread * speed],
        color: colorA.map((value) => Math.min(1, value * brightness)),
        size: params.particleSize * (0.7 + Math.random() * 0.55),
        lifetime: params.lifetime * (0.75 + Math.random() * 0.45),
      });
    }
  }

  launchFirework(params, horizontalBias = 0, originX = null, originZ = null) {
    if (this.count >= params.maxParticles) return;
    const palette = this.paletteColors(params.palette);
    const color = palette[Math.floor(Math.random() * palette.length)];
    const x = originX ?? params.emitterX + (Math.random() - 0.5) * 5.2;
    const z = originZ ?? params.emitterZ + (Math.random() - 0.5) * 3.2;
    const verticalSpeed = params.initialSpeed * (1.02 + Math.random() * 0.25);
    this.spawn({
      type: PARTICLE_TYPE.ROCKET,
      position: [x, params.emitterY, z],
      velocity: [horizontalBias + (Math.random() - 0.5) * 0.55, verticalSpeed, (Math.random() - 0.5) * 0.45],
      color: color.map((value) => Math.min(1, value * 1.15)),
      size: params.particleSize * 1.28,
      lifetime: 5,
      explodeTime: clamp(verticalSpeed / Math.max(2, params.gravity * 0.72), 0.72, 1.72),
    });
  }

  explode(position, baseColor, params) {
    const requested = clamp(Math.round(params.emissionRate * 0.34), 90, 420);
    const amount = Math.min(requested, params.maxParticles - this.count);
    for (let i = 0; i < amount; i += 1) {
      const y = Math.random() * 2 - 1;
      const angle = Math.random() * Math.PI * 2;
      const radius = Math.sqrt(Math.max(0, 1 - y * y));
      const speed = params.initialSpeed * (0.34 + Math.random() * 0.48);
      const variation = 0.76 + Math.random() * 0.38;
      this.spawn({
        type: PARTICLE_TYPE.SPARK,
        position,
        velocity: [Math.cos(angle) * radius * speed, y * speed + 0.6, Math.sin(angle) * radius * speed],
        color: baseColor.map((value) => Math.min(1, value * variation)),
        size: params.particleSize * (0.58 + Math.random() * 0.72),
        lifetime: params.lifetime * (0.44 + Math.random() * 0.42),
      });
    }
  }

  update(deltaTime, params, effect) {
    const dt = Math.min(deltaTime, 0.05);
    const direction = params.windDirection * Math.PI / 180;
    const windX = Math.cos(direction) * params.windStrength;
    const windZ = Math.sin(direction) * params.windStrength;
    const damping = Math.exp(-params.drag * dt);

    let index = 0;
    while (index < this.count) {
      const p = index * 3;
      this.ages[index] += dt;
      const type = this.types[index];

      if (type === PARTICLE_TYPE.ROCKET && this.ages[index] >= this.explodeTimes[index]) {
        const position = [this.positions[p], this.positions[p + 1], this.positions[p + 2]];
        const color = [this.colors[p], this.colors[p + 1], this.colors[p + 2]];
        this.remove(index);
        this.explode(position, color, params);
        continue;
      }

      if (this.ages[index] >= this.lifetimes[index]) {
        this.remove(index);
        continue;
      }

      const gravityScale = type === PARTICLE_TYPE.ROCKET ? 0.72 : 1;
      const windScale = type === PARTICLE_TYPE.ROCKET ? 0.18 : 1;
      this.velocities[p] = (this.velocities[p] + windX * windScale * dt) * damping;
      this.velocities[p + 1] = (this.velocities[p + 1] - params.gravity * gravityScale * dt) * damping;
      this.velocities[p + 2] = (this.velocities[p + 2] + windZ * windScale * dt) * damping;

      this.positions[p] += this.velocities[p] * dt;
      this.positions[p + 1] += this.velocities[p + 1] * dt;
      this.positions[p + 2] += this.velocities[p + 2] * dt;

      if (this.positions[p + 1] <= 0) {
        if (type === PARTICLE_TYPE.FOUNTAIN) {
          this.positions[p + 1] = 0.015;
          this.velocities[p + 1] = Math.abs(this.velocities[p + 1]) * params.bounce;
          this.velocities[p] *= 0.78;
          this.velocities[p + 2] *= 0.78;
          if (this.velocities[p + 1] < 0.22 && this.ages[index] > this.lifetimes[index] * 0.48) {
            this.remove(index);
            continue;
          }
        } else if (type === PARTICLE_TYPE.SPARK) {
          this.remove(index);
          continue;
        }
      }
      index += 1;
    }

    if (effect === "fountain") {
      this.emitRemainder += params.emissionRate * dt;
      const amount = Math.floor(this.emitRemainder);
      if (amount > 0) {
        this.emitRemainder -= amount;
        this.emitFountain(amount, params);
      }
    } else {
      this.fireworkTimer -= dt;
      if (this.fireworkTimer <= 0) {
        this.launchFirework(params);
        const density = clamp(params.emissionRate / 1600, 0, 1);
        this.fireworkTimer = lerp(2.2, 0.85, density) * (0.85 + Math.random() * 0.3);
      }
    }
  }

  buildRenderData() {
    for (let index = 0; index < this.count; index += 1) {
      const p = index * 3;
      const r = index * 9;
      const ageRatio = clamp(this.ages[index] / this.lifetimes[index], 0, 1);
      const type = this.types[index];
      this.renderData[r] = this.positions[p];
      this.renderData[r + 1] = this.positions[p + 1];
      this.renderData[r + 2] = this.positions[p + 2];
      this.renderData[r + 3] = this.colors[p];
      this.renderData[r + 4] = this.colors[p + 1];
      this.renderData[r + 5] = this.colors[p + 2];
      this.renderData[r + 6] = type === PARTICLE_TYPE.ROCKET ? 1 : 0.92;
      this.renderData[r + 7] = this.sizes[index];
      this.renderData[r + 8] = ageRatio;
    }
    return this.renderData.subarray(0, this.count * 9);
  }
}

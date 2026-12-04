"use strict";

(() => {
  const canvas = document.querySelector("#gl-canvas");
  const viewport = document.querySelector(".viewport");

  function showWebGLError(title, message) {
    const screen = document.querySelector("#webgl-error");
    document.querySelector("#loading-state").classList.add("hidden");
    screen.querySelector("h2").textContent = title;
    screen.querySelector("p:last-child").textContent = message;
    screen.classList.remove("hidden");
  }

  window.addEventListener("error", (event) => {
    console.error("Particle Forge runtime error", event.error || event.message);
    showWebGLError("粒子系统运行失败", "浏览器未能完成着色器或图形资源处理。请刷新页面，或换用最新版 Chrome、Edge 或 Firefox。");
  }, { once: true });

  let gl;
  try {
    gl = canvas.getContext("webgl2", { antialias: true, alpha: false, powerPreference: "high-performance" });
  } catch (error) {
    console.error("WebGL 2.0 context creation failed", error);
  }

  if (!gl) {
    showWebGLError("无法启动 WebGL 2.0", "请使用最新版 Chrome、Edge 或 Firefox，并在浏览器设置中启用硬件加速。");
    return;
  }

  const DEFAULTS = Object.freeze({
    emitterX: 0,
    emitterY: 0.1,
    emitterZ: 0,
    maxParticles: 3000,
    emissionRate: 520,
    initialSpeed: 8,
    spreadAngle: 13,
    lifetime: 4.5,
    particleSize: 11,
    gravity: 9.8,
    drag: 0.18,
    windStrength: 1.2,
    windDirection: 25,
    bounce: 0.52,
    palette: "aurora",
  });

  const params = { ...DEFAULTS };
  const state = {
    effect: "fountain",
    paused: false,
    autoRotate: true,
    showGrid: true,
    lastTime: performance.now(),
    fpsAccumulator: 0,
    fpsFrames: 0,
    fps: 60,
    ready: false,
  };

  const camera = { yaw: 0.65, pitch: 0.24, distance: 15.5 };
  const matrices = { view: Mat4.create(), projection: Mat4.create(), viewProjection: Mat4.create() };
  const particles = new ParticleSystem(10000);

  const particleProgram = createProgram(gl, PARTICLE_VERTEX_SHADER, PARTICLE_FRAGMENT_SHADER);
  const worldProgram = createProgram(gl, WORLD_VERTEX_SHADER, WORLD_FRAGMENT_SHADER);
  const particleLocations = {
    view: gl.getUniformLocation(particleProgram, "u_view"),
    projection: gl.getUniformLocation(particleProgram, "u_projection"),
    pixelRatio: gl.getUniformLocation(particleProgram, "u_pixelRatio"),
    sprite: gl.getUniformLocation(particleProgram, "u_sprite"),
  };
  const worldLocations = {
    viewProjection: gl.getUniformLocation(worldProgram, "u_viewProjection"),
    color: gl.getUniformLocation(worldProgram, "u_color"),
    fadeDistance: gl.getUniformLocation(worldProgram, "u_fadeDistance"),
  };

  const particleVao = gl.createVertexArray();
  const particleBuffer = gl.createBuffer();
  gl.bindVertexArray(particleVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, particleBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, particles.capacity * 9 * Float32Array.BYTES_PER_ELEMENT, gl.DYNAMIC_DRAW);
  const stride = 9 * Float32Array.BYTES_PER_ELEMENT;
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 3 * Float32Array.BYTES_PER_ELEMENT);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 1, gl.FLOAT, false, stride, 7 * Float32Array.BYTES_PER_ELEMENT);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 8 * Float32Array.BYTES_PER_ELEMENT);
  gl.bindVertexArray(null);

  function createWorldBuffer(vertices) {
    const vao = gl.createVertexArray();
    const buffer = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    return { vao, count: vertices.length / 3 };
  }

  const gridVertices = [];
  const gridExtent = 12;
  for (let step = -gridExtent; step <= gridExtent; step += 1) {
    gridVertices.push(-gridExtent, 0, step, gridExtent, 0, step);
    gridVertices.push(step, 0, -gridExtent, step, 0, gridExtent);
  }
  const gridGeometry = createWorldBuffer(gridVertices);
  const planeGeometry = createWorldBuffer([
    -12, -0.018, -12, 12, -0.018, -12, 12, -0.018, 12,
    -12, -0.018, -12, 12, -0.018, 12, -12, -0.018, 12,
  ]);
  const spriteTexture = createGlowTexture(gl);

  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.enable(gl.BLEND);

  function resizeCanvas() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
    const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    return ratio;
  }

  function updateMatrices(deltaTime) {
    if (state.autoRotate && !drag.active) camera.yaw += deltaTime * 0.075;
    const targetY = state.effect === "fireworks" ? 3.6 : 2.4;
    const horizontal = Math.cos(camera.pitch) * camera.distance;
    const eye = [
      Math.sin(camera.yaw) * horizontal,
      targetY + Math.sin(camera.pitch) * camera.distance,
      Math.cos(camera.yaw) * horizontal,
    ];
    Mat4.lookAt(matrices.view, eye, [0, targetY, 0], [0, 1, 0]);
    Mat4.perspective(matrices.projection, Math.PI / 4.1, canvas.width / canvas.height, 0.1, 80);
    Mat4.multiply(matrices.viewProjection, matrices.projection, matrices.view);
  }

  function drawWorld() {
    gl.useProgram(worldProgram);
    gl.uniformMatrix4fv(worldLocations.viewProjection, false, matrices.viewProjection);
    gl.uniform1f(worldLocations.fadeDistance, gridExtent);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);

    gl.bindVertexArray(planeGeometry.vao);
    gl.uniform4f(worldLocations.color, 0.025, 0.105, 0.135, 0.68);
    gl.drawArrays(gl.TRIANGLES, 0, planeGeometry.count);

    if (state.showGrid) {
      gl.bindVertexArray(gridGeometry.vao);
      gl.uniform4f(worldLocations.color, 0.32, 0.76, 0.78, 0.31);
      gl.drawArrays(gl.LINES, 0, gridGeometry.count);
    }
    gl.depthMask(true);
  }

  function drawParticles(pixelRatio) {
    const data = particles.buildRenderData();
    gl.bindBuffer(gl.ARRAY_BUFFER, particleBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);

    gl.useProgram(particleProgram);
    gl.uniformMatrix4fv(particleLocations.view, false, matrices.view);
    gl.uniformMatrix4fv(particleLocations.projection, false, matrices.projection);
    gl.uniform1f(particleLocations.pixelRatio, pixelRatio);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, spriteTexture);
    gl.uniform1i(particleLocations.sprite, 0);
    gl.bindVertexArray(particleVao);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.depthMask(false);
    gl.drawArrays(gl.POINTS, 0, particles.count);
    gl.depthMask(true);
    gl.bindVertexArray(null);
  }

  function updateStats(deltaTime) {
    state.fpsAccumulator += deltaTime;
    state.fpsFrames += 1;
    if (state.fpsAccumulator >= 0.45) {
      state.fps = Math.round(state.fpsFrames / state.fpsAccumulator);
      state.fpsAccumulator = 0;
      state.fpsFrames = 0;
      document.querySelector("#fps-stat").textContent = String(state.fps);
    }
    document.querySelector("#particle-stat").textContent = particles.count.toLocaleString("zh-CN");
  }

  function frame(now) {
    const deltaTime = Math.min((now - state.lastTime) / 1000, 0.05);
    state.lastTime = now;
    const ratio = resizeCanvas();
    if (!state.paused) particles.update(deltaTime, params, state.effect);
    updateMatrices(deltaTime);

    gl.clearColor(0.012, 0.028, 0.045, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    drawWorld();
    drawParticles(ratio);
    updateStats(deltaTime);

    if (!state.ready) {
      state.ready = true;
      document.querySelector("#loading-state").classList.add("hidden");
    }
    requestAnimationFrame(frame);
  }

  function resetParticles() {
    particles.reset();
    if (state.effect === "fountain") {
      for (let index = 0; index < 90; index += 1) {
        particles.update(1 / 60, params, "fountain");
      }
    }
  }

  function setEffect(effect) {
    state.effect = effect;
    resetParticles();
    document.querySelectorAll("[data-effect]").forEach((button) => {
      const active = button.dataset.effect === effect;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    document.querySelector("#effect-stat").textContent = effect === "fountain" ? "喷泉" : "烟花";
    document.querySelector("#scene-tip").lastChild.textContent = effect === "fireworks"
      ? " 拖动旋转 · 滚轮缩放 · 点击画布发射"
      : " 拖动旋转 · 滚轮缩放 · 观察落地反弹";
  }

  function setPaused(paused) {
    state.paused = paused;
    const button = document.querySelector("#pause-button");
    button.innerHTML = paused ? "<span>▶</span>继续" : "<span>Ⅱ</span>暂停";
    button.setAttribute("aria-pressed", String(paused));
  }

  function setPalette(name) {
    params.palette = name;
    document.querySelectorAll("[data-palette]").forEach((button) => {
      const active = button.dataset.palette === name;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    const accent = PARTICLE_PALETTES[name][0];
    const rgb = hexToRgb(accent).map((value) => Math.round(value * 255)).join(", ");
    document.documentElement.style.setProperty("--accent", accent);
    document.documentElement.style.setProperty("--accent-rgb", rgb);
  }

  const rangeConfigs = [
    ["emitter-x", "emitterX", (value) => value.toFixed(1)],
    ["emitter-y", "emitterY", (value) => value.toFixed(1)],
    ["emitter-z", "emitterZ", (value) => value.toFixed(1)],
    ["max-particles", "maxParticles", (value) => Math.round(value).toLocaleString("zh-CN")],
    ["emission-rate", "emissionRate", (value) => `${Math.round(value)} /s`],
    ["initial-speed", "initialSpeed", (value) => value.toFixed(1)],
    ["spread-angle", "spreadAngle", (value) => `${Math.round(value)}°`],
    ["lifetime", "lifetime", (value) => `${value.toFixed(2).replace(/0$/, "")} s`],
    ["particle-size", "particleSize", (value) => `${Math.round(value)} px`],
    ["gravity", "gravity", (value) => value.toFixed(1)],
    ["drag", "drag", (value) => value.toFixed(2)],
    ["wind-strength", "windStrength", (value) => value.toFixed(1)],
    ["wind-direction", "windDirection", (value) => `${Math.round(value)}°`],
    ["bounce", "bounce", (value) => value.toFixed(2)],
  ];

  function refreshRange(id, key, formatter) {
    const input = document.querySelector(`#${id}`);
    const output = document.querySelector(`#${id}-output`);
    input.value = params[key];
    const progress = (Number(input.value) - Number(input.min)) / (Number(input.max) - Number(input.min)) * 100;
    input.style.setProperty("--progress", `${progress}%`);
    output.textContent = formatter(Number(input.value));
  }

  for (const [id, key, formatter] of rangeConfigs) {
    const input = document.querySelector(`#${id}`);
    input.addEventListener("input", () => {
      params[key] = Number(input.value);
      refreshRange(id, key, formatter);
      if (key === "maxParticles") while (particles.count > params.maxParticles) particles.remove(particles.count - 1);
    });
    refreshRange(id, key, formatter);
  }

  document.querySelectorAll("[data-effect]").forEach((button) => button.addEventListener("click", () => setEffect(button.dataset.effect)));
  document.querySelectorAll("[data-palette]").forEach((button) => button.addEventListener("click", () => setPalette(button.dataset.palette)));
  document.querySelector("#pause-button").addEventListener("click", () => setPaused(!state.paused));
  document.querySelector("#restart-button").addEventListener("click", resetParticles);
  document.querySelector("#camera-button").addEventListener("click", () => Object.assign(camera, { yaw: 0.65, pitch: 0.24, distance: 15.5 }));
  document.querySelector("#auto-rotate").addEventListener("change", (event) => { state.autoRotate = event.target.checked; });
  document.querySelector("#show-grid").addEventListener("change", (event) => { state.showGrid = event.target.checked; });
  document.querySelector("#reset-params").addEventListener("click", () => {
    Object.assign(params, DEFAULTS);
    for (const config of rangeConfigs) refreshRange(...config);
    setPalette(DEFAULTS.palette);
    resetParticles();
  });
  document.querySelector("#fullscreen-button").addEventListener("click", async () => {
    try {
      if (!document.fullscreenElement) await viewport.requestFullscreen();
      else await document.exitFullscreen();
    } catch (_) {
      // 浏览器可能禁止非用户手势以外的全屏请求；不影响模拟运行。
    }
  });

  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    setPaused(true);
    showWebGLError("WebGL 连接已中断", "图形设备暂时不可用。请刷新页面；浏览器恢复图形环境后项目会重新初始化。");
  });
  canvas.addEventListener("webglcontextrestored", () => window.location.reload());

  const drag = { active: false, moved: false, startX: 0, startY: 0, yaw: 0, pitch: 0 };
  canvas.addEventListener("pointerdown", (event) => {
    drag.active = true;
    drag.moved = false;
    drag.startX = event.clientX;
    drag.startY = event.clientY;
    drag.yaw = camera.yaw;
    drag.pitch = camera.pitch;
    canvas.setPointerCapture(event.pointerId);
    canvas.classList.add("dragging");
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!drag.active) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (Math.hypot(dx, dy) > 4) drag.moved = true;
    camera.yaw = drag.yaw - dx * 0.007;
    camera.pitch = clamp(drag.pitch + dy * 0.005, -0.05, 0.88);
  });
  canvas.addEventListener("pointerup", (event) => {
    if (!drag.moved && state.effect === "fireworks") {
      const rect = canvas.getBoundingClientRect();
      const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((event.clientY - rect.top) / rect.height) * 2 - 1;
      particles.launchFirework(
        params,
        nx * 1.2,
        params.emitterX + nx * 4.5,
        params.emitterZ + ny * 2.2,
      );
    }
    drag.active = false;
    canvas.classList.remove("dragging");
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointercancel", () => { drag.active = false; canvas.classList.remove("dragging"); });
  canvas.addEventListener("wheel", (event) => {
    event.preventDefault();
    camera.distance = clamp(camera.distance * Math.exp(event.deltaY * 0.001), 7, 28);
  }, { passive: false });

  window.addEventListener("keydown", (event) => {
    if (event.target instanceof Element && event.target.matches("input, button")) return;
    if (event.code === "Space") { event.preventDefault(); setPaused(!state.paused); }
    if (event.key === "1") setEffect("fountain");
    if (event.key === "2") setEffect("fireworks");
    if (event.key.toLowerCase() === "r") resetParticles();
  });

  const initialQuery = new URLSearchParams(window.location.search);
  const initialPalette = initialQuery.get("palette");
  const initialEffect = initialQuery.get("effect");
  setPalette(Object.hasOwn(PARTICLE_PALETTES, initialPalette) ? initialPalette : DEFAULTS.palette);
  if (["fountain", "fireworks"].includes(initialEffect)) setEffect(initialEffect);
  else resetParticles();
  if (initialQuery.get("capture") === "1") {
    particles.reset();
    if (state.effect === "fireworks") {
      [-3.4, -1.7, 0, 1.7, 3.4].forEach((offsetX) => {
        particles.launchFirework(
          params,
          -offsetX * 0.035,
          params.emitterX + offsetX,
          params.emitterZ,
        );
      });
    }
    const warmupFrames = state.effect === "fountain" ? 180 : 90;
    for (let index = 0; index < warmupFrames; index += 1) {
      particles.update(1 / 60, params, state.effect);
    }
  }
  requestAnimationFrame(frame);
})();

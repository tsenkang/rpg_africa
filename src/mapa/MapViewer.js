import * as THREE from 'three';
import { WORLD, RENDER, REFERENCE_MAP, uvToWorld } from '../config/worldConfig.js';
import { BIOMES } from '../config/biomes.js';
import { VILLAGES, EXTRA_FLAT_ZONES } from '../config/villages.js';
import { LANDMARKS } from '../config/landmarks.js';
import { ReferenceMap } from '../world/ReferenceMap.js';
import { WorldGenerator } from '../world/WorldGenerator.js';
import { Terrain } from '../world/Terrain.js';
import { Water } from '../world/Water.js';
import { Environment } from '../world/Environment.js';
import { Vegetation } from '../world/Vegetation.js';
import { Grass } from '../world/Grass.js';
import { Clouds } from '../world/Clouds.js';
import { Bridges } from '../world/Bridges.js';
import { Landmarks } from '../world/Landmarks.js';
import { CollisionWorld } from '../world/CollisionWorld.js';
import { createMaterials } from '../render/Materials.js';
import { loadPhotoTextures } from '../render/PhotoTextures.js';
import { loadOakModels } from '../render/TreeModels.js';
import { RenderPipeline } from '../render/RenderPipeline.js';
import { MaterialFactory } from '../render/lighting/MaterialFactory.js';
import { presetById, stepPreset, applyGraphics } from '../render/GraphicsSettings.js';
import { GRAPHICS_PRESETS } from '../config/graphics.js';
import { WeatherManager } from '../render/WeatherManager.js';
import { Thunder } from '../audio/Thunder.js';
import { GameClock } from '../systems/WeatherClock.js';
import { WEATHER_CYCLE } from '../config/weather.js';
import { Minimap } from '../render/Minimap.js';
import { WorldMapRenderer } from '../render/WorldMapRenderer.js';
import { MINIMAP } from '../config/minimap.js';
import { VIEWER } from './viewerConfig.js';

/**
 * Arquivos embutidos (versão de arquivo único): `window.__MAPA_ASSETS = { 'assets/…': 'data:…' }`.
 * Troca qualquer URL que termine num desses caminhos pela cópia embutida (funciona sem servidor).
 */
const INLINE = typeof window !== 'undefined' ? window.__MAPA_ASSETS ?? null : null;
function resolveAsset(url) {
  if (!INLINE || typeof url !== 'string') return url;
  const i = url.indexOf('assets/');
  return i >= 0 && INLINE[url.slice(i)] ? INLINE[url.slice(i)] : url;
}
if (INLINE) THREE.DefaultLoadingManager.setURLModifier(resolveAsset);

/**
 * Visualizador só do mapa 3D de "Missão: Véu de Areia": o MESMO terreno, água,
 * árvores, capim, pontes, céu, luz e pós-processamento do jogo (mesmos módulos),
 * sem personagem, vilas, animais nem sistemas de jogo. Câmera livre voando.
 *
 * @example
 *   const v = new MapViewer(document.body);
 *   await v.init();   // gera o mundo (barra de progresso)
 *   v.start();        // laço de desenho
 */
export class MapViewer {
  /** @param {HTMLElement} container */
  constructor(container) {
    this.container = container;
    this.graphics = presetById(readPreset() ?? VIEWER.graphics);
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: this.graphics.antialias, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio, this.graphics.pixelRatio));
    r.setSize(window.innerWidth, window.innerHeight);
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(r.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(VIEWER.fov, window.innerWidth / window.innerHeight, 0.1, RENDER.far);
    this.timeUniform = { value: 0 };
    this.time = 0;
    /** Relógio do jogo: move o sol e sorteia o clima de cada bioma a cada hora. */
    this.clock = new GameClock({ ...WEATHER_CYCLE, start: { day: 1, hour: VIEWER.startHour } });
    this.weatherMode = 'auto'; // 'auto' (sorteio do jogo) ou um estado forçado
    this.keys = new Set();
    this.yaw = VIEWER.start.yaw;
    this.pitch = VIEWER.start.pitch;
    this._w = new Float32Array(BIOMES.length);
    this._ground = new THREE.Vector3();
    this._move = new THREE.Vector3();
    this.hud = makeHud(container);
    window.addEventListener('resize', () => this.onResize());
  }

  /** Gera o mundo inteiro (assíncrono, com progresso na tela). */
  async init() {
    const say = async (p, t) => { this.hud.loading(p, t); await new Promise((r) => requestAnimationFrame(() => r())); };
    await say(0.02, 'Lendo o mapa de referência…');
    const ref = await ReferenceMap.load({ ...REFERENCE_MAP, imageUrl: resolveAsset(REFERENCE_MAP.imageUrl) });
    await say(0.04, 'Carregando texturas e árvores 3D…');
    [this.photos, this.oaks] = await Promise.all([
      loadPhotoTextures(this.renderer),
      loadOakModels(this.renderer).catch(() => null),
    ]);
    // Relevo: as mesmas zonas aplainadas, terraços, escarpas e valas do jogo (as vilas moldam o chão).
    const gen = this.generator = new WorldGenerator(ref);
    for (const v of Object.values(VILLAGES)) {
      const c = uvToWorld(v.u, v.v);
      if (v.terraces) gen.addTerraceZone({ x: c.x, z: c.z, ...v.terraces });
      else gen.addFlatZone({ x: c.x, z: c.z, ...v.flatten });
      for (const rg of v.ridges ?? []) gen.addRidge({ x: c.x, z: c.z, ...rg });
      for (const t of v.trenches ?? []) gen.addTrench({ ...t, x: c.x + (t.dx ?? 0), z: c.z + (t.dz ?? 0) });
    }
    for (const z of EXTRA_FLAT_ZONES) { const c = uvToWorld(z.u, z.v); gen.addFlatZone({ x: c.x, z: c.z, radius: z.radius, blend: z.blend }); }
    this.landmarks = new Landmarks(LANDMARKS, uvToWorld);
    this.landmarks.registerFlatZones(gen);

    this.terrain = new Terrain(gen);
    await this.terrain.generate((p) => this.hud.loading(0.05 + p * 0.45, `Esculpindo relevo, rios e o lago… ${Math.round(p * 100)}%`));
    await say(0.52, 'Pontes e chão…');
    this.collisions = new CollisionWorld();
    this.materials = createMaterials(this.timeUniform);
    this.bridges = new Bridges(this.terrain, gen);
    this.scene.add(this.bridges.build(this.materials, this.collisions));
    this.scene.add(this.terrain.buildMesh(this.materials.textures, this.bridges.paints(), this.photos));
    await say(0.6, 'Mar, lago e rios…');
    this.water = new Water({ renderer: this.renderer, terrain: this.terrain });
    this.water.installUnderwater(this.terrain.material);
    if (this.water.fft) this.scene.add(this.water.buildOceanFloor(this.terrain));
    this.materialFactory = new MaterialFactory();
    this.materialFactory.applyLibrary(this.materials);
    this.materialFactory.install(this.terrain.material, { wet: true, glint: true });
    this.scene.add(this.water.mesh);
    this.environment = new Environment(this.scene, this.renderer);
    this.pipeline = new RenderPipeline(this.renderer, this.scene, this.camera);
    // Eventos climáticos do jogo: chuva, tempestade com raios e trovões, neve, areia, cinzas, neblina por bioma.
    this.weather = new WeatherManager({
      scene: this.scene, environment: this.environment, renderer: this.renderer, audio: new Thunder(),
      groundAt: (x, z) => this.terrain.heightAt(x, z),
    });
    this.clouds = new Clouds({ seed: WORLD.seed });
    this.scene.add(this.clouds.mesh);

    // Clareiras onde ficam as vilas no jogo (sem as construções, o mapa mostra o chão aplainado).
    const clear = Object.values(VILLAGES).map((v) => ({ ...uvToWorld(v.u, v.v), r: v.radius ?? v.flatten?.radius ?? 80 }));
    const inClearing = (x, z, pad = 0) => clear.some((c) => Math.hypot(x - c.x, z - c.z) < c.r + pad);
    this.vegetation = new Vegetation({
      terrain: this.terrain, generator: gen, timeUniform: this.timeUniform, photos: this.photos, oaks: this.oaks, collisions: this.collisions,
      isBlocked: (x, z, pad = 0) => inClearing(x, z, pad) || this.landmarks.isClear(x, z, pad) || this.bridges.distanceTo(x, z) < 8 + pad || this.collisions.overlaps(x, z, pad),
    });
    await this.vegetation.build((p) => this.hud.loading(0.65 + p * 0.3, `Plantando a vegetação de cada bioma… ${Math.round(p * 100)}%`));
    this.vegetation.plant(this.landmarks.plants ?? []);
    this.scene.add(this.vegetation.group);
    this.grass = new Grass({
      terrain: this.terrain, timeUniform: this.timeUniform, photos: this.photos,
      isGrassBlocked: (x, z) => this.bridges.distanceTo(x, z) < 4 || this.collisions.overlaps(x, z, 0.2),
    });
    this.scene.add(this.grass.mesh);

    // Minimapa (canto) e mapa grande (M): os mesmos do jogo, vistos de cima.
    this.minimap = new Minimap(this.renderer, this.scene);
    this.minimap.show(this.terrain.mesh, this.water.mesh, this.bridges.group);
    this.minimap.setLighting(this.environment.sun, this.environment.hemi);
    this.worldMap = new WorldMapRenderer(this.renderer, this.scene, { hide: [this.water.mesh], lights: [this.environment.sun, this.environment.hemi] });

    // Começa sobre a Vila Renascimento (centro da ilha), olhando o lago.
    const s = uvToWorld(VILLAGES.renascimento.u, VILLAGES.renascimento.v);
    this.camera.position.set(s.x + VIEWER.start.dx, this.terrain.heightAt(s.x, s.z) + VIEWER.start.height, s.z + VIEWER.start.dz);
    this.applyGraphics();
    await say(0.98, 'Compilando shaders…');
    this.environment.setHour(this.clock.hour);
    await this.renderer.compileAsync?.(this.scene, this.camera).catch(() => {});
    this.hud.ready();
    this.bindInput();
  }

  applyGraphics() {
    applyGraphics(this, this.graphics);
    // Água sempre igual, em qualquer nível: malha de ondas mais fina e reflexo do céu (VIEWER.water).
    this.water?.setReflection?.(VIEWER.water.reflection);
    this.water?.setQuality?.(VIEWER.water.quality);
    this.hud.setGraphics(this.graphics.name ?? this.graphics.id);
    try { localStorage.setItem(VIEWER.storageKey, this.graphics.id); } catch { /* sem armazenamento */ }
  }

  bindInput() {
    const el = this.renderer.domElement;
    el.addEventListener('click', () => el.requestPointerLock?.());
    document.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== el) return;
      this.yaw -= e.movementX * VIEWER.mouse;
      this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch - e.movementY * VIEWER.mouse));
    });
    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      if (e.code === 'KeyG') { this.graphics = stepPreset(this.graphics.id, e.shiftKey ? -1 : 1); this.applyGraphics(); }
      if (e.code === 'KeyH') this.hud.toggle();
      if (e.code === 'KeyM') this.toggleWorldMap();
      if (e.code === 'Escape' && this.hud.mapOpen) this.toggleWorldMap(false);
      // Clima: 1 limpo · 2 nublado · 3 tempestade (no bioma onde você está) · 0 volta ao sorteio do jogo.
      const st = { Digit1: 'limpo', Digit2: 'nublado', Digit3: 'tempestade' }[e.code];
      if (st) this.forceWeather(st);
      if (e.code === 'Digit0') this.forceWeather(null);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  /** Abre/fecha o mapa grande (foto do continente de cima, com a sua posição). */
  toggleWorldMap(force) {
    const open = force ?? !this.hud.mapOpen;
    if (open) { this.worldMap.capture(); document.exitPointerLock?.(); }
    this.hud.showWorldMap(open ? this.worldMap.canvas : null);
  }

  /**
   * Força um clima no bioma onde a câmera está (ou volta ao sorteio do jogo com `null`).
   * @param {'limpo'|'nublado'|'tempestade'|null} state
   */
  forceWeather(state) {
    this.weatherMode = state ?? 'auto';
    if (!state) return; // o sorteio do jogo volta a valer na próxima hora
    // Força em todos os biomas por perto (a mistura na borda de dois biomas também muda).
    const w = this._w;
    for (let i = 0; i < w.length; i++) if (w[i] > 0.05 || i === this.biome) this.weather.force(BIOMES[i].id, state, VIEWER.forcedHours);
  }

  /** Um quadro: câmera livre, hora do dia e os mesmos updates do mundo que o jogo faz. */
  frame(dt) {
    const k = this.keys, cam = this.camera;
    this.time += dt;
    this.timeUniform.value = this.time;
    // Hora: [ e ] passam o tempo (segure).
    if (k.has('BracketLeft')) this.clock.totalHours = Math.max(0, this.clock.totalHours - VIEWER.hourSpeed * dt);
    if (k.has('BracketRight')) this.clock.totalHours += VIEWER.hourSpeed * dt;
    this.clock.update(dt);
    // Voo: WASD, Espaço sobe, C/Ctrl desce, Shift acelera.
    const speed = VIEWER.speed * (k.has('ShiftLeft') || k.has('ShiftRight') ? VIEWER.boost : 1);
    const fx = -Math.sin(this.yaw) * Math.cos(this.pitch), fy = Math.sin(this.pitch), fz = -Math.cos(this.yaw) * Math.cos(this.pitch);
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    const m = this._move.set(0, 0, 0);
    if (k.has('KeyW')) m.add({ x: fx, y: fy, z: fz });
    if (k.has('KeyS')) m.sub({ x: fx, y: fy, z: fz });
    if (k.has('KeyD')) m.add({ x: rx, y: 0, z: rz });
    if (k.has('KeyA')) m.sub({ x: rx, y: 0, z: rz });
    if (k.has('Space')) m.y += 1;
    if (k.has('KeyC') || k.has('ControlLeft')) m.y -= 1;
    if (m.lengthSq() > 0) cam.position.addScaledVector(m.normalize(), speed * dt);
    const floor = this.terrain.heightAt(cam.position.x, cam.position.z) + VIEWER.minClearance;
    if (cam.position.y < floor) cam.position.y = floor;
    cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ');

    const p = cam.position, w = this.terrain.weightsAt(p.x, p.z, this._w);
    this.environment.setHour(this.clock.hour);
    this.environment.update(dt, p, cam, w, false);
    // Clima forçado continua valendo onde você estiver (o sorteio de cada hora não desfaz).
    if (this.weatherMode !== 'auto' && this.weather.scheduler.state(this.biome ?? 0) !== this.weatherMode) this.forceWeather(this.weatherMode);
    this.weather.update(dt, { time: this.time, camera: cam, player: p, weights: w, underground: false, hourIndex: this.clock.hourIndex });
    this.materialFactory.update(dt, this.weather); // chão molhado na chuva
    this.clouds.update(dt, this.environment, this.weather.overcast);
    this.vegetation.update(p, true);
    this._ground.set(p.x, this.terrain.heightAt(p.x, p.z), p.z);
    this.grass.update(this._ground, p.y - this._ground.y < VIEWER.grassMaxHeight);
    this.water.update(this.time, this.environment, cam);
    this.pipeline.update(this.environment, w, this.materialFactory.uniforms.uWet.value, this.weather.bloomStrength);
    this.pipeline.render();
    // Minimapa: quadrado do canto, centrado na câmera; mais alto = mostra mais terreno.
    const alt = p.y - this._ground.y, v = MINIMAP.viewMeters;
    const view = alt > VIEWER.minimapFlyAltitude ? v.fly : alt > VIEWER.minimapFastAltitude ? v.fast : v.walk;
    this.minimap.render(p, this.hud.minimapRect(), { viewMeters: view });
    this.hud.minimapHeading(this.yaw);
    if (this.hud.mapOpen) this.hud.worldMapMarker(p, this.yaw);

    let best = 0;
    for (let i = 1; i < w.length; i++) if (w[i] > w[best]) best = i;
    this.biome = best;
    this.hud.status(BIOMES[best]?.name ?? '', this.clock.hour, p, this.weather.status.name, this.weatherMode);
  }

  start() {
    const clock = new THREE.Clock();
    const loop = () => { this.frame(Math.min(clock.getDelta(), 0.1)); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  onResize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.pipeline?.setSize?.(window.innerWidth, window.innerHeight);
  }
}

function readPreset() {
  try { const id = localStorage.getItem(VIEWER.storageKey); return GRAPHICS_PRESETS.some((p) => p.id === id) ? id : null; } catch { return null; }
}

/** Painel simples: carregamento, controles, bioma, hora e nível gráfico. */
function makeHud(root) {
  const el = document.createElement('div');
  el.className = 'mv-hud';
  el.innerHTML = `<div class="mv-load"><b>Missão: Véu de Areia — Mapa</b><div class="mv-bar"><i></i></div><span></span></div>
    <div class="mv-info" hidden><b class="mv-biome"></b><span class="mv-weather"></span><span class="mv-hour"></span><span class="mv-pos"></span><span class="mv-gfx"></span></div>
    <div class="mv-mini" hidden><i class="mv-arrow"></i><b>N</b></div>
    <div class="mv-map" hidden><div class="mv-map-box"><canvas></canvas><i class="mv-you"></i><span>Mapa da ilha · <kbd>M</kbd> ou <kbd>Esc</kbd> fecha</span></div></div>
    <div class="mv-help" hidden>Clique para olhar com o mouse · <kbd>WASD</kbd> voar · <kbd>Espaço</kbd>/<kbd>C</kbd> subir/descer · <kbd>Shift</kbd> rápido · <kbd>[</kbd> <kbd>]</kbd> hora do dia · Clima: <kbd>1</kbd> limpo <kbd>2</kbd> nublado <kbd>3</kbd> tempestade <kbd>0</kbd> automático · <kbd>M</kbd> mapa · <kbd>G</kbd> gráficos · <kbd>H</kbd> esconde isto</div>`;
  root.appendChild(el);
  const q = (s) => el.querySelector(s);
  let last = 0;
  return {
    loading(p, t) { q('.mv-bar i').style.width = `${Math.round(p * 100)}%`; q('.mv-load span').textContent = t; },
    ready() { q('.mv-load').hidden = true; q('.mv-info').hidden = false; q('.mv-help').hidden = false; q('.mv-mini').hidden = false; },
    mapOpen: false,
    /** Onde o minimapa é desenhado (o WebGL pinta por baixo deste quadrado). */
    minimapRect() { const e = q('.mv-mini'); if (e.hidden) return { width: 0 }; const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; },
    minimapHeading(yaw) { q('.mv-arrow').style.transform = `translate(-50%, -50%) rotate(${-yaw}rad)`; },
    showWorldMap(canvas) {
      this.mapOpen = !!canvas;
      q('.mv-map').hidden = !canvas;
      if (canvas) { const c = q('.mv-map canvas'); c.width = canvas.width; c.height = canvas.height; c.getContext('2d').drawImage(canvas, 0, 0); }
    },
    worldMarker: null,
    worldMapMarker(p, yaw) {
      const u = p.x / WORLD.width + 0.5, v = p.z / WORLD.depth + 0.5, m = q('.mv-you');
      m.style.left = `${(Math.min(1, Math.max(0, u)) * 100).toFixed(2)}%`;
      m.style.top = `${(Math.min(1, Math.max(0, v)) * 100).toFixed(2)}%`;
      m.style.transform = `translate(-50%, -50%) rotate(${-yaw}rad)`;
    },
    setGraphics(n) { q('.mv-gfx').textContent = `Gráficos: ${n}`; },
    toggle() { q('.mv-info').hidden = !q('.mv-info').hidden; q('.mv-help').hidden = !q('.mv-help').hidden; q('.mv-mini').hidden = !q('.mv-mini').hidden; },
    status(biome, hour, p, weather = '', mode = 'auto') {
      const now = performance.now();
      if (now - last < 250) return;
      last = now;
      q('.mv-biome').textContent = biome;
      q('.mv-weather').textContent = `Clima: ${weather || '—'}${mode === 'auto' ? ' (automático)' : ' (forçado)'}`;
      const h = Math.floor(hour), mi = Math.floor((hour - h) * 60);
      q('.mv-hour').textContent = `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`;
      q('.mv-pos').textContent = `${Math.round(p.x)} m L · ${Math.round(-p.z)} m N · alt. ${Math.round(p.y)} m`;
    },
  };
}

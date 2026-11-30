import * as THREE from 'three';
import { Water } from '../world/Water.js';
import { WORLD } from '../config/worldConfig.js';

/**
 * Demonstração da água do jogo fora do jogo: o mesmo oceano (ondas FFT, espuma, transparência,
 * raso perto da praia, cáusticas debaixo d'água), com uma ilha de areia simples e um sol que
 * passa a hora do dia. Serve de exemplo para colocar `Water` em outro projeto Three.js.
 *
 * O que a água precisa (tudo aqui embaixo):
 *  - `terrain.heightAt(x, z)`: altura do chão (m) — a água calcula profundidade, praia e espuma;
 *  - um objeto "ambiente" com `sunDir`, `state.{sunColor, sunIntensity, skyTop, skyHorizon}` e `scene`;
 *  - `water.update(tempo, ambiente, câmera)` a cada quadro.
 *
 * @example
 *   const water = new Water({ renderer, terrain: { heightAt: (x, z) => -8 } });
 *   scene.add(water.mesh);
 *   water.update(t, env, camera);
 */
export class AguaDemo {
  constructor(container) {
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true });
    r.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    r.setSize(innerWidth, innerHeight);
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(r.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 20000);
    this.camera.position.set(0, 6, 160);
    this.yaw = 0; this.pitch = -0.05; this.keys = new Set(); this.hour = 16.5;

    // Ilha: um morro de areia no meio do mar (troque por qualquer função de altura).
    const ISLAND = { radius: 90, height: 14, seaFloor: -18 };
    this.heightAt = (x, z) => {
      const d = Math.hypot(x, z) / ISLAND.radius;
      const h = ISLAND.height * (1 - d * d) + Math.sin(x * 0.05) * Math.cos(z * 0.04) * 1.2;
      return Math.max(ISLAND.seaFloor, h);
    };
    const g = new THREE.PlaneGeometry(600, 600, 200, 200).rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, this.heightAt(p.getX(i), p.getZ(i)));
    g.computeVertexNormals();
    this.ground = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xc8b089, roughness: 0.95 }));
    this.scene.add(this.ground);

    // Luz e "ambiente" que a água lê (sol, cores do céu).
    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.hemi = new THREE.HemisphereLight(0xbfd8ff, 0x8a7a5c, 1.1);
    this.scene.add(this.sun, this.hemi);
    this.env = {
      scene: this.scene, sky: null, sunDir: new THREE.Vector3(),
      state: { sunColor: new THREE.Color(), sunIntensity: 3, skyTop: new THREE.Color(), skyHorizon: new THREE.Color() },
    };
    this.scene.fog = new THREE.FogExp2(0xdfe7ee, 0.0009);
    // Céu da demonstração: domo com degradê (topo → horizonte) e brilho em volta do sol.
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(9000, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uTop: { value: this.env.state.skyTop }, uHor: { value: this.env.state.skyHorizon }, uSun: { value: this.env.sunDir }, uSunCol: { value: this.env.state.sunColor } },
      vertexShader: 'varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 uTop, uHor, uSun, uSunCol; varying vec3 vDir;
        void main() { vec3 d = normalize(vDir); float h = clamp(d.y, 0.0, 1.0);
          vec3 c = mix(uHor, uTop, pow(h, 0.55));
          float s = max(dot(d, normalize(uSun)), 0.0);
          c += uSunCol * (pow(s, 900.0) * 6.0 + pow(s, 12.0) * 0.35);
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.skyDome.renderOrder = -1;
    this.scene.add(this.skyDome);

    this.water = new Water({ renderer: r, terrain: { heightAt: this.heightAt } });
    this.water.installUnderwater(this.ground.material); // cáusticas e luz debaixo d'água na areia
    this.water.setQuality?.('ultra');
    this.scene.add(this.water.mesh);
    this.clock = new THREE.Clock();
    this.bind();
    addEventListener('resize', () => { this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix(); r.setSize(innerWidth, innerHeight); });
  }

  /** Sol e céu pela hora (simples: arco leste→oeste, cores do pôr do sol perto do horizonte). */
  sky(hour) {
    const a = ((hour - 6) / 12) * Math.PI, e = this.env, s = e.state;
    e.sunDir.set(Math.cos(a), Math.max(-0.2, Math.sin(a)), 0.35).normalize();
    // dia (0 noite … 1 sol alto) e "dourado" (sol baixo, perto do horizonte)
    const day = THREE.MathUtils.smoothstep(e.sunDir.y, -0.12, 0.35);
    const gold = THREE.MathUtils.smoothstep(e.sunDir.y, -0.1, 0.05) * (1 - THREE.MathUtils.smoothstep(e.sunDir.y, 0.08, 0.3));
    s.sunIntensity = 0.15 + 3 * day;
    s.sunColor.setRGB(1, 0.95 - 0.35 * gold, 0.88 - 0.6 * gold);
    s.skyTop.setRGB(0.02 + 0.2 * day, 0.03 + 0.36 * day, 0.08 + 0.62 * day);
    const hor = new THREE.Color(0.06 + 0.78 * day, 0.07 + 0.8 * day, 0.12 + 0.8 * day);
    s.skyHorizon.copy(hor.lerp(new THREE.Color(0.98, 0.56, 0.3), gold * 0.75));
    this.sun.position.copy(e.sunDir).multiplyScalar(500);
    this.sun.color.copy(s.sunColor); this.sun.intensity = s.sunIntensity;
    this.hemi.intensity = 0.25 + 0.9 * day;
    this.scene.background = null; // o domo do céu cobre o fundo
    this.scene.fog.color.copy(s.skyHorizon);
    this.skyDome.position.copy(this.camera.position);
  }

  bind() {
    const el = this.renderer.domElement;
    el.addEventListener('click', () => el.requestPointerLock?.());
    addEventListener('mousemove', (e) => { if (document.pointerLockElement !== el) return; this.yaw -= e.movementX * 0.0022; this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch - e.movementY * 0.0022)); });
    addEventListener('keydown', (e) => this.keys.add(e.code));
    addEventListener('keyup', (e) => this.keys.delete(e.code));
  }

  start() {
    const loop = () => {
      const dt = Math.min(this.clock.getDelta(), 0.1), k = this.keys, c = this.camera;
      this.time = (this.time ?? 0) + dt;
      if (k.has('BracketLeft')) this.hour = (this.hour - 2 * dt + 24) % 24;
      if (k.has('BracketRight')) this.hour = (this.hour + 2 * dt) % 24;
      const sp = (k.has('ShiftLeft') ? 60 : 12) * dt;
      const f = new THREE.Vector3(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
      const rgt = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      if (k.has('KeyW')) c.position.addScaledVector(f, sp);
      if (k.has('KeyS')) c.position.addScaledVector(f, -sp);
      if (k.has('KeyD')) c.position.addScaledVector(rgt, sp);
      if (k.has('KeyA')) c.position.addScaledVector(rgt, -sp);
      if (k.has('Space')) c.position.y += sp;
      if (k.has('KeyC')) c.position.y -= sp; // dá para mergulhar
      c.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
      this.sky(this.hour);
      this.water.update(this.time, this.env, c);
      this.renderer.render(this.scene, c);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
}
export { WORLD };

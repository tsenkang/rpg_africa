// Exporta a vegetação do jogo em GLB (Blender, Godot, Unity, Three.js): cada espécie/variante
// e "talhões" prontos de floresta (100 m × 100 m) com a mesma mistura e densidade dos biomas.
// Rodado no navegador (vite dev) por tools/floresta/run.cjs. Não faz parte do jogo.
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { createTreeGeometries, createVegetationMaterials } from '../../src/world/TreeFactory.js';
import { loadPhotoTextures } from '../../src/render/PhotoTextures.js';
import { loadOakModels } from '../../src/render/TreeModels.js';
import { BIOMES } from '../../src/config/biomes.js';
import { mulberry32 } from '../../src/world/Noise.js';

const PATCH = { size: 100, biomes: ['tropical', 'equatorial', 'preta'], scale: [0.85, 1.15], seed: 7 };

/** Material exportável: cópia sem o vento (onBeforeCompile não vai para o GLB). */
function plain(m) {
  const c = new THREE.MeshStandardMaterial();
  for (const k of ['color', 'map', 'normalMap', 'roughness', 'metalness', 'vertexColors', 'alphaTest', 'side', 'transparent', 'opacity', 'emissive']) if (m[k] !== undefined) c[k] = m[k]?.clone && !m[k].isTexture ? m[k].clone() : m[k];
  c.name = m.name || '';
  // Casca e relevo não têm transparência: JPG (bem menor que PNG). Folhas mantêm PNG (recorte alfa).
  for (const t of [c.map, c.normalMap]) if (t && !(c.alphaTest > 0) ) t.userData.mimeType = 'image/jpeg';
  if (c.normalMap) c.normalMap.userData.mimeType = 'image/jpeg';
  return c;
}

export async function exportForest(log) {
  const renderer = new THREE.WebGLRenderer();
  const photos = await loadPhotoTextures(renderer);
  const oaks = await loadOakModels(renderer).catch(() => null);
  log(`texturas ok · modelos 3D: ${oaks ? 'sim' : 'não'}`);
  const geos = createTreeGeometries(oaks);
  const mats = createVegetationMaterials({ value: 0 }, photos, oaks).map(plain);
  const variants = (type) => (Array.isArray(geos[type]) ? geos[type] : [geos[type]]);
  const meshOf = (g, name) => { const m = new THREE.Mesh(g.hi, mats); m.name = name; return m; };
  const exporter = new GLTFExporter();
  const toB64 = async (obj) => {
    const buf = await exporter.parseAsync(obj, { binary: true, onlyVisible: true, maxTextureSize: 1024 });
    let s = ''; const u = new Uint8Array(buf);
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    return btoa(s);
  };
  const files = {};
  // 1) cada espécie e variante
  for (const type of Object.keys(geos)) {
    const list = variants(type);
    for (let i = 0; i < list.length; i++) {
      const name = list.length > 1 ? `${type}_${i + 1}` : type;
      files[`especies/${name}.glb`] = await toB64(meshOf(list[i], name));
      log(`especies/${name}.glb (altura ${list[i].height?.toFixed?.(1) ?? '?'} m)`);
    }
  }
  // 2) talhões de floresta
  for (const id of PATCH.biomes) {
    const b = BIOMES.find((x) => x.id === id);
    const rnd = mulberry32(PATCH.seed + id.length);
    const group = new THREE.Group(); group.name = `floresta_${id}`;
    const ha = (PATCH.size * PATCH.size) / 10000;
    for (const { type, density } of b.vegetation) {
      if (!geos[type]) continue;
      const list = variants(type), n = Math.round(density * ha);
      for (let k = 0; k < n; k++) {
        const m = meshOf(list[Math.floor(rnd() * list.length)], type);
        const s = PATCH.scale[0] + rnd() * (PATCH.scale[1] - PATCH.scale[0]);
        m.position.set((rnd() - 0.5) * PATCH.size, 0, (rnd() - 0.5) * PATCH.size);
        m.rotation.y = rnd() * Math.PI * 2;
        m.scale.setScalar(s);
        group.add(m);
      }
    }
    files[`florestas/floresta_${id}.glb`] = await toB64(group);
    log(`florestas/floresta_${id}.glb (${group.children.length} plantas, ${PATCH.size}×${PATCH.size} m)`);
  }
  return files;
}

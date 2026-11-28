import * as T from 'three';

// Procedural surface detail without textures or UVs. Noise is evaluated in
// world space, so a 320 m ground plane and a 1 m plank get the same grain size.
const NOISE = `
float sdHash(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float sdNoise(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
  return mix(mix(mix(sdHash(i),sdHash(i+vec3(1,0,0)),f.x),mix(sdHash(i+vec3(0,1,0)),sdHash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(sdHash(i+vec3(0,0,1)),sdHash(i+vec3(1,0,1)),f.x),mix(sdHash(i+vec3(0,1,1)),sdHash(i+vec3(1,1,1)),f.x),f.y),f.z);}
float sdFbm(vec3 p){return sdNoise(p)*.55+sdNoise(p*2.03)*.3+sdNoise(p*4.1)*.15;}
`;

function patch(material, fragment) {
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSurfacePos;\nvarying vec3 vSurfaceNormal;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vSurfacePos = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;
        #else
          vSurfacePos = (modelMatrix * vec4(transformed, 1.)).xyz;
        #endif
        vSurfaceNormal = normalize(mat3(modelMatrix) * objectNormal);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vSurfacePos;\nvarying vec3 vSurfaceNormal;\n${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${fragment}`);
  };
  material.customProgramCacheKey = () => fragment.length.toString(36) + (material.userData.surface || '');
  return material;
}

// Brown materials get vertical wood grain, everything else a soft mottling.
export function addSurfaceDetail(material) {
  material.userData.surface = 'detail';
  return patch(material, `{
    vec3 c = diffuseColor.rgb;
    vec3 nn = abs(vSurfaceNormal);
    float woody = smoothstep(.02, .09, c.r - c.b) * smoothstep(.0, .05, c.r - c.g + .02) * step(c.g, .55) * step(nn.y, .7);
    vec3 n = abs(vSurfaceNormal);
    vec3 grainAxis = n.y > .7 ? vec3(vSurfacePos.x * 9., vSurfacePos.z * .7, vSurfacePos.y) : vec3(vSurfacePos.x * 7. + vSurfacePos.z * 7., vSurfacePos.y * .45, 0.);
    float grain = sdFbm(grainAxis);
    float mottle = sdFbm(vSurfacePos * 2.2) * .7 + sdFbm(vSurfacePos * 9.) * .3;
    float detail = mix(.88 + mottle * .2, .8 + grain * .3, woody);
    diffuseColor.rgb *= detail;
  }`);
}

// Ground: broad patches of lush and sun-dried grass with fine speckle.
export function groundMaterial() {
  const material = new T.MeshStandardMaterial({ color: 0xffffff, roughness: .95 });
  material.userData.surface = 'ground';
  return patch(material, `{
    vec2 p = vSurfacePos.xz;
    float macro = sdFbm(vec3(p * .045, 1.7)), mid = sdFbm(vec3(p * .22, 4.1)), fine = sdNoise(vec3(p * 3.1, 7.3));
    vec3 lush = vec3(.075, .16, .045), meadow = vec3(.13, .23, .06), dry = vec3(.27, .25, .1), dark = vec3(.045, .1, .03);
    vec3 g = mix(lush, meadow, smoothstep(.35, .65, macro));
    g = mix(g, dry, smoothstep(.62, .82, mid) * .55);
    g = mix(g, dark, smoothstep(.55, .25, mid) * .35);
    g *= .9 + fine * .18;
    diffuseColor.rgb = g;
  }`);
}

// Scattered grass tufts around the farm, skipping buildings and paths.
export function createGrassTufts(scene, { count = 3200, radius = 46, avoid = () => false } = {}) {
  const blade = new T.ConeGeometry(.035, .34, 3, 1, true); blade.translate(0, .17, 0);
  const parts = [];
  for (let i = 0; i < 5; i++) {
    const g = blade.clone(), a = i * 1.257;
    g.rotateZ((i % 2 ? 1 : -1) * (.15 + i * .05)); g.rotateY(a); g.translate(Math.cos(a) * .05, 0, Math.sin(a) * .05);
    g.scale(1, .7 + (i % 3) * .2, 1); parts.push(g);
  }
  const positions = [], normals = [];
  for (const g of parts) { const ng = g.index ? g.toNonIndexed() : g; positions.push(...ng.attributes.position.array); g.dispose(); if (ng !== g) ng.dispose(); }
  blade.dispose();
  const geometry = new T.BufferGeometry(); geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  for (let i = 0; i < positions.length / 3; i++) normals.push(0, 1, 0);
  geometry.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
  const material = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 1, side: T.DoubleSide });
  const mesh = new T.InstancedMesh(geometry, material, count), m = new T.Object3D(), color = new T.Color();
  let placed = 0, seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let tries = 0; placed < count && tries < count * 4; tries++) {
    const r = Math.sqrt(rand()) * radius, a = rand() * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (avoid(x, z)) continue;
    m.position.set(x, 0, z); m.rotation.set(0, rand() * 6.28, 0); m.scale.setScalar(.7 + rand() * .9); m.updateMatrix();
    mesh.setMatrixAt(placed, m.matrix);
    color.setRGB(.07 + rand() * .07, .15 + rand() * .09, .035 + rand() * .03);
    mesh.setColorAt(placed++, color);
  }
  mesh.count = placed; mesh.receiveShadow = true; mesh.frustumCulled = false;
  scene.add(mesh);
  return { mesh, dispose() { scene.remove(mesh); geometry.dispose(); material.dispose(); } };
}

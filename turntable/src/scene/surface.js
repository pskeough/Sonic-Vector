/* surface.js — shared material helpers: photographed wood at physical scale,
   box projection, and contact shadows. */

import * as THREE from "three";

export const DIR = "./assets/polyhaven/";
const loader = new THREE.TextureLoader();

/* `mm` is how much real surface one repeat of the texture covers. UVs are
   written in millimetres by boxUV, so scale is physical, not guessed. */
export function woodMaps(name, mm, anisotropy) {
  const load = (suffix, srgb) => {
    const t = loader.load(`${DIR}${name}_${suffix}.jpg`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / mm, 1 / mm);
    t.anisotropy = anisotropy;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: load("diff", true), roughnessMap: load("rough"), normalMap: load("nor") };
}

/* Box projection in millimetres, grain along X (along Z on the end faces).
   ExtrudeGeometry's own UVs are raw model units on the cap and something else
   on the walls, which repeated the walnut twice per millimetre and averaged it
   to flat brown. */
export function boxUV(geom) {
  const g = geom.index ? geom.toNonIndexed() : geom;
  const p = g.attributes.position;
  const uv = new Float32Array(p.count * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    const x = Math.abs(n.x), y = Math.abs(n.y), z = Math.abs(n.z);
    [a, b, c].forEach((v, k) => {
      const [s, t] = y >= x && y >= z ? [v.x, -v.z] : z >= x ? [v.x, v.y] : [v.z, v.y + 180];
      uv[(i + k) * 2] = s; uv[(i + k) * 2 + 1] = t;
    });
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return g;
}

/* A soft dark footprint. Shadow maps lose exactly the last few millimetres
   where one object meets another, and that is where the eye checks whether a
   thing is resting on a surface or floating above it. */
export function contactShadow(w, d, { spread, opacity, round = false }) {
  const S = 512, W = w + spread * 2, D = d + spread * 2;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d");
  const sx = S / W, sy = S / D;
  g.filter = `blur(${spread * 0.36 * Math.min(sx, sy)}px)`;
  g.fillStyle = "#000";
  g.beginPath();
  if (round) g.ellipse(S / 2, S / 2, (w / 2) * sx, (d / 2) * sy, 0, 0, Math.PI * 2);
  else g.rect(spread * sx, spread * sy, w * sx, d * sy);
  g.fill();
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(W, D),
    new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(c), transparent: true, opacity,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
    }),
  );
  m.rotation.x = -Math.PI / 2;
  return m;
}

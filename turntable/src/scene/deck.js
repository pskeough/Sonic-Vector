/* ════════════════════════════════════════════════════════════════════════
   deck.js — the turntable the record sits on.

   The deck is doing the heavy lifting on style. A record on its own is just a
   black disc; it is the plinth and the platter that decide whether this reads
   as the same product as the console. So the materials are lifted straight off
   the console's own vocabulary:

     walnut plinth        --wood-1 #7a5233 / --wood-2 #55351d / --wood-3 #35200f
     cream top plate      --fascia #ece8db, brushed
     silkscreen etching   --etch   #6f6c5e
     amber pilot + strobe --amber-led #f3b152
     terracotta cue lever --clay   #d97757
     dark rubber mat      --well   #1c1914

   Dimensions are millimetres, loosely following a 1970s belt-drive deck of the
   Thorens TD-160 / Pioneer PL-518 school: a wooden plinth with an inset metal
   top plate, rather than the all-metal DJ decks everyone reaches for.
   ════════════════════════════════════════════════════════════════════════ */

import * as THREE from "three";
import { LP } from "./vinylMaps.js";
import { boxUV, contactShadow, woodMaps } from "./surface.js";

export const DECK = {
  width: 430,
  depth: 355,
  plinthHeight: 62,
  plateInset: 9,        // top plate sits proud of the wood by this much
  /* Larger than the record's 152 mm, as every real deck's platter is. The
     exposed ring is where the strobe dots live, and without it the record
     covers the platter completely and the deck loses the one element that
     makes the rotation readable at a glance. */
  platterRadius: 166,
  platterHeight: 26,
  matRadius: 148,
  spindleRadius: 3.35,  // a shade under the record's 3.6 mm hole
  matThickness: 2.4,
  /* Height of the mat's top surface above the plinth's underside. */
  get platterTop() { return this.plinthHeight + this.plateInset + this.platterHeight; },

  /* WORLD ORIGIN CONVENTION
     The whole scene is placed so that y = 0 is the record's resting plane: the
     top of the mat. Every other module then talks about heights relative to
     where the record sits, instead of each one carrying its own copy of the
     plinth stack-up and drifting out of agreement with the others.

     The top plate is therefore below the origin by the platter and the mat. */
  get topPlateWorldY() { return -(this.platterHeight + this.matThickness); },
  get groupOffsetY() { return -(this.platterTop + this.matThickness); },
};

/* ── Brushed aluminium ────────────────────────────────────────────────────
   Linear brushing for the top plate, circular brushing for the platter. Both
   are anisotropic; the difference in brush direction is the whole reason the
   platter and the plate read as different pieces of metal despite sharing a
   colour. */
export function makeBrushedMaps({ circular }) {
  const S = 1024;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d");

  g.fillStyle = "#8f8d83";
  g.fillRect(0, 0, S, S);

  g.lineWidth = 1;
  for (let i = 0; i < 9000; i++) {
    const shade = 118 + Math.random() * 62;
    g.strokeStyle = `rgba(${shade},${shade},${shade - 4},${0.05 + Math.random() * 0.13})`;
    if (circular) {
      const r = Math.random() * S * 0.72;
      const a0 = Math.random() * Math.PI * 2;
      g.beginPath();
      g.arc(S / 2, S / 2, r, a0, a0 + 0.02 + Math.random() * 0.4);
      g.stroke();
    } else {
      const y = Math.random() * S;
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(S, y + (Math.random() - 0.5) * 2);
      g.stroke();
    }
  }

  const roughnessMap = new THREE.CanvasTexture(c);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  return { roughnessMap };
}

/* ── Silkscreen ───────────────────────────────────────────────────────────
   The etched legends on the top plate. This is a small thing that does a large
   amount of work: a blank metal plate looks unfinished, and real decks are
   covered in tiny type. Uses the console's own three faces. */
function makeLegendTexture() {
  const W = 2048, H = 1700;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");

  g.fillStyle = "#ece8db";
  g.fillRect(0, 0, W, H);

  const etch = "#6f6c5e";
  const faint = "rgba(111,108,94,0.55)";

  /* Maker's mark, front-left. */
  g.fillStyle = "#262520";
  g.font = '600 44px "Space Grotesk", system-ui, sans-serif';
  g.letterSpacing = "10px";
  g.fillText("SONIC VECTOR", 96, H - 96);

  g.fillStyle = faint;
  g.font = '400 24px "IBM Plex Mono", Consolas, monospace';
  g.letterSpacing = "6px";
  g.fillText("SEMANTIC MASTERING CONSOLE  ·  MK II", 100, H - 56);

  /* Speed legend, front-right. */
  g.fillStyle = etch;
  g.font = '500 30px "IBM Plex Mono", Consolas, monospace';
  g.letterSpacing = "5px";
  g.fillText("33⅓", W - 430, H - 100);
  g.fillText("45", W - 300, H - 100);

  g.fillStyle = faint;
  g.font = '400 21px "IBM Plex Mono", Consolas, monospace';
  g.fillText("RPM", W - 200, H - 100);

  /* Pitch scale, a little ruler of ticks. */
  g.strokeStyle = faint;
  g.lineWidth = 2;
  for (let i = 0; i <= 16; i++) {
    const x = W - 430 + i * 16;
    const long = i % 4 === 0;
    g.beginPath();
    g.moveTo(x, H - 190);
    g.lineTo(x, H - 190 + (long ? 20 : 11));
    g.stroke();
  }
  g.fillStyle = faint;
  g.font = '400 17px "IBM Plex Mono", Consolas, monospace';
  g.letterSpacing = "2px";
  g.fillText("PITCH  −8 · 0 · +8", W - 434, H - 208);

  /* A hairline border, as silkscreened plates always have. */
  g.strokeStyle = "rgba(111,108,94,0.30)";
  g.lineWidth = 3;
  g.strokeRect(52, 52, W - 104, H - 104);

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

/* Rounded-box helper. Real objects have no perfectly sharp edges, and the thin
   highlight along a rounded corner is most of what sells solidity. */
export function roundedBox(w, h, d, r, seg = 4) {
  const shape = new THREE.Shape();
  const x = w / 2, z = d / 2;
  shape.moveTo(-x + r, -z);
  shape.lineTo(x - r, -z);
  shape.quadraticCurveTo(x, -z, x, -z + r);
  shape.lineTo(x, z - r);
  shape.quadraticCurveTo(x, z, x - r, z);
  shape.lineTo(-x + r, z);
  shape.quadraticCurveTo(-x, z, -x, z - r);
  shape.lineTo(-x, -z + r);
  shape.quadraticCurveTo(-x, -z, -x + r, -z);

  const bevel = Math.min(2.0, h * 0.14);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: h - bevel * 2,
    bevelEnabled: true,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: seg,
    curveSegments: 12,
  });
  /* Extrude builds along +Z; stand it up so height runs along +Y. */
  geom.rotateX(-Math.PI / 2);
  geom.translate(0, bevel, 0);
  return geom;
}

/* Machined platter: rolled top and bottom edges around a recessed band, so the
   rim carries two bright lines instead of one flat wall. */
function platterGeometry() {
  const R = DECK.platterRadius, H = DECK.platterHeight;
  const pts = [[0, 0], [R - 5, 0], [R - 1.4, 0.7], [R - 0.3, 1.9], [R, 3.2], [R - 0.5, 4.0],
    [R - 1.8, 4.4], [R - 1.8, 22.0], [R - 0.5, 22.4], [R, 23.2], [R - 0.3, 24.6],
    [R - 1.4, H - 0.4], [R - 3.2, H], [0, H]].map(([x, y]) => new THREE.Vector2(x, y));
  return new THREE.LatheGeometry(pts, 192);
}

/* Fine-toothed cylinder standing on y = 0. */
export function knurled(radius, height, teeth, depth = 0.4) {
  const g = new THREE.CylinderGeometry(radius, radius, height, teeth * 2, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const r = Math.hypot(p.getX(i), p.getZ(i));
    if (r < radius * 0.5) continue;
    const k = Math.round((Math.atan2(p.getX(i), p.getZ(i)) / (Math.PI * 2)) * teeth * 2);
    if (k % 2) { const f = (r - depth) / r; p.setX(i, p.getX(i) * f); p.setZ(i, p.getZ(i) * f); }
  }
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  flat.translate(0, height / 2, 0);
  return flat;
}

export class Deck {
  constructor(renderer) {
    this.group = new THREE.Group();
    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    /* ── Plinth ──────────────────────────────────────────────────────── */
    const plinthMat = new THREE.MeshPhysicalMaterial({
      ...woodMaps("smoked_walnut_veneer", 520, maxAniso),
      /* The veneer is photographed raw; the tint is the oil finish. */
      color: 0x8d6a50,
      roughness: 0.85,
      metalness: 0.0,
      /* Satin lacquer over open-pore walnut. The clearcoat is what gives the
         plinth its soft sheen without turning the wood itself glossy. */
      clearcoat: 0.30,
      clearcoatRoughness: 0.45,
      envMapIntensity: 0.4,
    });
    this.plinthMat = plinthMat;

    const plinth = new THREE.Mesh(
      boxUV(roundedBox(DECK.width, DECK.plinthHeight, DECK.depth, 7)),
      plinthMat,
    );
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    this.group.add(plinth);

    /* ── Top plate ───────────────────────────────────────────────────── */
    const brushedFlat = makeBrushedMaps({ circular: false });
    brushedFlat.roughnessMap.anisotropy = maxAniso;
    brushedFlat.roughnessMap.repeat.set(1, 1);

    const legend = makeLegendTexture();
    legend.anisotropy = maxAniso;

    /* The plate is two meshes, and the split is not cosmetic.

       ExtrudeGeometry triangulates its cap as a fan over the outline and gives
       it UVs in raw model space. Anisotropic shading derives its tangent frame
       from UV derivatives, so on that cap the tangent flips along every
       triangle boundary and the fan becomes visible as hard diagonal creases
       across the metal. Putting the brushed, anisotropic, silkscreened surface
       on a plain PlaneGeometry — regular UVs, one consistent tangent frame —
       removes the artefact instead of hiding it. The extruded body underneath
       keeps the rounded edge on the silhouette and is shaded plainly. */
    const plateBodyMat = this.plateBodyMat = new THREE.MeshPhysicalMaterial({
      color: 0xdedacb,
      roughnessMap: brushedFlat.roughnessMap,
      roughness: 0.56,
      metalness: 0.52,
      envMapIntensity: 1.15,
    });

    const plate = new THREE.Mesh(
      roundedBox(DECK.width - 16, DECK.plateInset, DECK.depth - 16, 5),
      plateBodyMat,
    );
    plate.position.y = DECK.plinthHeight;
    plate.castShadow = true;
    plate.receiveShadow = true;
    this.group.add(plate);

    this.plateMat = new THREE.MeshPhysicalMaterial({
      map: legend,
      roughnessMap: brushedFlat.roughnessMap,
      color: 0xffffff,
      roughness: 0.52,
      metalness: 0.52,
      /* Brushing runs along the plate's long axis, so the highlight smears
         left-to-right the way it does on a real fascia. */
      anisotropy: 0.8,
      anisotropyRotation: 0,
      envMapIntensity: 1.2,
    });

    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(DECK.width - 26, DECK.depth - 26, 1, 1),
      this.plateMat,
    );
    face.rotation.x = -Math.PI / 2;
    face.position.y = DECK.plinthHeight + DECK.plateInset + 0.05;
    face.receiveShadow = true;
    this.group.add(face);

    /* Occlusion where the platter overhangs the plate. */
    const platterShadow = contactShadow(DECK.platterRadius * 2, DECK.platterRadius * 2,
      { spread: 26, opacity: 0.6, round: true });
    platterShadow.position.y = face.position.y + 0.1;
    this.group.add(platterShadow);

    /* ── Platter ─────────────────────────────────────────────────────── */
    const brushedRound = makeBrushedMaps({ circular: true });
    brushedRound.roughnessMap.anisotropy = maxAniso;

    /* Metalness is deliberately well under 1. A fully metallic surface has no
       diffuse term at all — it is purely a mirror — so the platter's vertical
       machined edge, which faces outward into a dark room and sees none of the
       overhead panels, rendered as a solid black band. Real anodised aluminium
       is not a perfect conductor either; backing off metalness gives the rim
       enough diffuse to stay legible without making it look like plastic. */
    this.platterMat = new THREE.MeshPhysicalMaterial({
      color: 0xcac6b8,
      roughnessMap: brushedRound.roughnessMap,
      roughness: 0.50,
      metalness: 0.50,
      anisotropy: 0.9,
      envMapIntensity: 1.25,
    });

    this.platter = new THREE.Group();
    this.platter.position.y = DECK.plinthHeight + DECK.plateInset;

    const platterBody = new THREE.Mesh(
      platterGeometry(),
      this.platterMat,
    );
    platterBody.castShadow = true;
    platterBody.receiveShadow = true;
    this.platter.add(platterBody);

    /* Strobe dots: four rows of polished pips around the rim, the pattern that
       says "direct drive" from across a room. Not emissive. They used to glow,
       and a ring of blinking lights pulled the eye off the record. */
    this.strobeMat = new THREE.MeshStandardMaterial({
      color: 0xf2efe6, roughness: 0.16, metalness: 0.9,
    });
    const PER_ROW = 168, ROWS = [6.6, 11.0, 15.4, 19.8];
    const pip = new THREE.SphereGeometry(1, 8, 6);
    const strobes = new THREE.InstancedMesh(pip, this.strobeMat, PER_ROW * ROWS.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion();
    const s = new THREE.Vector3(1.55, 1.45, 0.6);
    const upAxis = new THREE.Vector3(0, 1, 0);
    ROWS.forEach((y, row) => {
      for (let i = 0; i < PER_ROW; i++) {
        const a = ((i + (row % 2) * 0.5) / PER_ROW) * Math.PI * 2;
        const r = DECK.platterRadius - 1.6;
        q.setFromAxisAngle(upAxis, a);
        m.compose(new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r), q, s);
        strobes.setMatrixAt(row * PER_ROW + i, m);
      }
    });
    strobes.instanceMatrix.needsUpdate = true;
    this.platter.add(strobes);

    /* Mat. Dark ribbed rubber, the same value as the console's recessed wells,
       so the record has something to sit against that is not simply black. */
    const matMat = new THREE.MeshPhysicalMaterial({
      color: 0x1c1914,               // --well
      roughness: 0.86,
      metalness: 0.0,
      sheen: 0.35,
      sheenRoughness: 0.8,
      sheenColor: new THREE.Color(0x4a4437),
      envMapIntensity: 0.55,
    });
    const mat = new THREE.Mesh(
      new THREE.CylinderGeometry(DECK.matRadius, DECK.matRadius, DECK.matThickness, 160),
      matMat,
    );
    mat.position.y = DECK.platterHeight + DECK.matThickness / 2;
    mat.receiveShadow = true;
    this.platter.add(mat);

    this.group.add(this.platter);

    /* ── Spindle ─────────────────────────────────────────────────────── */
    const chrome = new THREE.MeshPhysicalMaterial({
      color: 0xe6e4dd,
      roughness: 0.20,
      metalness: 0.95,
      envMapIntensity: 1.1,
    });
    const spindle = new THREE.Mesh(
      new THREE.CylinderGeometry(DECK.spindleRadius, DECK.spindleRadius, 16, 48),
      chrome,
    );
    spindle.position.y = DECK.plinthHeight + DECK.plateInset + DECK.platterHeight + 9;
    spindle.castShadow = true;
    this.group.add(spindle);
    this.chrome = chrome;

    /* Chamfered spindle tip, so a record can be lowered onto it convincingly. */
    const tip = new THREE.Mesh(new THREE.SphereGeometry(DECK.spindleRadius, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), chrome);
    tip.position.y = spindle.position.y + 8;
    this.group.add(tip);

    /* ── Pilot lamp ──────────────────────────────────────────────────── */
    this.pilotMat = new THREE.MeshStandardMaterial({
      color: 0x3a2c15,
      emissive: new THREE.Color(0xf3b152),
      emissiveIntensity: 0.4,
      roughness: 0.28,
    });
    const pilot = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.2, 1.6, 32), this.pilotMat);
    pilot.position.set(-DECK.width / 2 + 42, DECK.plinthHeight + DECK.plateInset + 0.4, DECK.depth / 2 - 62);
    this.group.add(pilot);

    /* A real point light under the lamp, so it actually spills onto the plate
       instead of being a flat emissive dot pretending to glow. */
    this.pilotLight = new THREE.PointLight(0xf3b152, 0, 90, 2);
    this.pilotLight.position.copy(pilot.position).setY(pilot.position.y + 6);
    this.group.add(this.pilotLight);

    /* ── Speed knob and 45 adapter ───────────────────────────────────── */
    const plateTop = DECK.plinthHeight + DECK.plateInset;
    const knob = new THREE.Group();
    knob.position.set(182, plateTop, 104);
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(12.4, 12.8, 1.6, 64), chrome);
    skirt.position.y = 0.8;
    const grip = new THREE.Mesh(knurled(10.6, 11, 60, 0.35), this.strobeMat);
    grip.position.y = 1.4;
    grip.castShadow = true;
    const mark = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.5, 6),
      new THREE.MeshStandardMaterial({ color: 0xd97757, roughness: 0.5 }));
    mark.position.set(0, 12.5, 6.2);
    knob.add(skirt, grip, mark);
    knob.rotation.y = -0.55;
    this.group.add(knob);

    const puck = new THREE.Mesh(new THREE.LatheGeometry(
      [[3.7, 0], [18.6, 0], [19, 0.6], [19, 5], [18.2, 6], [12, 7.4], [5, 8.2], [3.7, 7.6], [3.7, 0]]
        .map(([x, y]) => new THREE.Vector2(x, y)), 72), chrome);
    puck.position.set(-180, plateTop + 0.1, -140);
    puck.castShadow = true;
    this.group.add(puck);

    /* ── Feet ────────────────────────────────────────────────────────── */
    const footMat = new THREE.MeshPhysicalMaterial({
      color: 0x14120d, roughness: 0.78, metalness: 0.1,
    });
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(15, 17, 12, 28), footMat);
      foot.position.set(sx * (DECK.width / 2 - 40), -6, sz * (DECK.depth / 2 - 38));
      foot.castShadow = true;
      this.group.add(foot);
    }

    /* Drop the whole deck so the mat's surface sits at world y = 0. */
    this.group.position.y = DECK.groupOffsetY;

    this.platterAngle = 0;
    this.platterRpm = 0;
  }

  /* The platter and the record are driven from the same rate but tracked as
     separate angles: during a swap the record is off the platter, and slaving
     one to the other would drag the platter around with it. */
  update(dt, { pilotLevel }) {
    this.platterAngle += (this.platterRpm / 60) * Math.PI * 2 * dt;
    if (this.platterAngle > Math.PI * 2) this.platterAngle -= Math.PI * 2;
    this.platter.rotation.y = this.platterAngle;

    /* The pilot is the deck's only lamp now. Kept low and steady — it marks
       power rather than demanding attention. */
    this.pilotMat.emissiveIntensity = 0.2 + pilotLevel * 0.75;
    this.pilotLight.intensity = pilotLevel * 320;
  }

  /* `scale` matches a photographed map's exposure to the synthetic studio's. */
  setEnvironment(env, scale = 1) {
    for (const m of [this.platterMat, this.chrome, this.strobeMat, this.plateMat,
      this.plateBodyMat, this.plinthMat]) {
      m.userData.env ??= m.envMapIntensity;
      m.envMap = env; m.envMapIntensity = m.userData.env * scale; m.needsUpdate = true;
    }
  }
}

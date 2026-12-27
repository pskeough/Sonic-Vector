/* mixer.js — the control desk beside the turntable: five motorised faders, five
   knobs, a style dial, compare, votes, and a screen showing what is applied.

   This file is only the object: geometry, picking, and easing each control
   toward a value. It never talks to the engine; mixerControl.js does that.

   Local origin is the middle of the top plate's surface, +z toward the user. */

import * as THREE from "three";
import { roundedBox, knurled, makeBrushedMaps } from "./deck.js";
import { boxUV, contactShadow, woodMaps } from "./surface.js";
import { TABLE_Y } from "./room.js";
import { spring } from "../easing.js";

export const MIXER = { width: 320, depth: 355, body: 46, plate: 7, feet: 9, x: 412 };
MIXER.topY = TABLE_Y + MIXER.feet + MIXER.body + MIXER.plate;

export const FADERS = [
  { id: "low_shelf_gain", label: "LOW" },
  { id: "first_band_gain", label: "LOW MID" },
  { id: "second_band_gain", label: "MID" },
  { id: "third_band_gain", label: "HIGH MID" },
  { id: "high_shelf_gain", label: "HIGH" },
].map((f, i) => ({ ...f, kind: "fader", group: "eq", x: -126 + i * 39, z: 42, min: -15, max: 15, rest: 0, unit: "dB" }));

export const KNOBS = [
  { id: "strength", label: "STRENGTH", min: 0, max: 2, rest: 1, unit: "x" },
  { id: "bass_boost", label: "BASS", min: 0, max: 8, rest: 0, unit: "dB" },
  { id: "vocal_clarity", label: "VOCALS", min: 0, max: 6, rest: 0, unit: "dB" },
  { id: "airiness", label: "AIR", min: 0, max: 6, rest: 0, unit: "dB" },
  { id: "preamp_gain", label: "PREAMP", min: -12, max: 0, rest: 0, unit: "dB" },
].map((k, i) => ({ ...k, kind: "knob", group: "mix", x: -118 + i * 59, z: -56 }));

export const STYLES = [
  ["balanced", "TRUE"], ["bass_boost", "CLUB"], ["warm", "WARM"],
  ["vocal", "VOCAL"], ["chill", "CHILL"], ["loudness", "LOUD"],
];
const DIAL = { id: "style", kind: "dial", x: 108, z: 28 };
const COMPARE = { id: "compare", kind: "button", x: 108, z: 88, w: 62, d: 27 };
const PADS = [
  { id: "up", label: "MORE LIKE THIS", x: -106, color: 0xa4c076 },
  { id: "down", label: "NOT THIS", x: -35, color: 0xd97757 },
  { id: "recut", label: "TRY ANOTHER MIX", x: 36, color: 0xf3b152 },
  { id: "auto", label: "MIX IT FOR ME", x: 108, color: 0xf3b152 },
].map(p => ({ ...p, kind: "button", z: 134, w: 62, d: 23 }));

/* Real consoles taper their fader scale so the useful few dB near zero get most
   of the travel. A linear ±15 dB scale would hide a typical 2 dB mix. */
const TRAVEL = 48, TAPER = 0.6;
const toZ = v => -Math.sign(v) * Math.pow(Math.min(1, Math.abs(v) / 15), TAPER) * TRAVEL;
const fromZ = z => {
  const p = THREE.MathUtils.clamp(-z / TRAVEL, -1, 1);
  return Math.sign(p) * Math.pow(Math.abs(p), 1 / TAPER) * 15;
};
const SWEEP = 2.36;                                        // ±135°
const knobAngle = (k, v) => SWEEP - ((v - k.min) / (k.max - k.min)) * SWEEP * 2;
const dialAngle = i => 1.25 - i * 0.5;
const MONO = '"IBM Plex Mono", Consolas, monospace';
const GROT = '"Space Grotesk", "Segoe UI", system-ui, sans-serif';

function legendTexture(w, d) {
  const S = 6.4, c = document.createElement("canvas");
  c.width = w * S; c.height = d * S;
  const g = c.getContext("2d");
  g.fillStyle = "#ece8db"; g.fillRect(0, 0, c.width, c.height);
  g.scale(S, S); g.translate(w / 2, d / 2);
  g.textAlign = "center"; g.textBaseline = "middle";
  const text = (s, x, z, size, color = "#23221c", font = GROT, weight = 600) => {
    g.fillStyle = color; g.font = `${weight} ${size}px ${font}`; g.fillText(s, x, z);
  };
  const line = (x0, z0, x1, z1, a = 0.8, lw = 0.55) => {
    g.strokeStyle = `rgba(80,77,66,${a})`; g.lineWidth = lw;
    g.beginPath(); g.moveTo(x0, z0); g.lineTo(x1, z1); g.stroke();
  };

  for (const f of FADERS) {
    for (const v of [-15, -10, -6, -3, 0, 3, 6, 10, 15]) {
      const z = f.z + toZ(v), zero = v === 0;
      line(f.x - (zero ? 14 : 11), z, f.x - 5, z, zero ? 0.95 : 0.5, zero ? 0.7 : 0.4);
      line(f.x + 5, z, f.x + (zero ? 14 : 11), z, zero ? 0.95 : 0.5, zero ? 0.7 : 0.4);
    }
    text(f.label, f.x, f.z + 63.5, 6.6);
  }
  for (const v of [15, 6, 3, 0, -3, -6, -15]) {
    text(v > 0 ? `+${v}` : `${v}`.replace("-", "−"), FADERS[0].x - 17.5, FADERS[0].z + toZ(v), 5, "#4a483e");
  }
  for (const k of KNOBS) {
    for (let i = 0; i <= 10; i++) {
      const a = SWEEP - (i / 10) * SWEEP * 2, end = i % 5 === 0;
      line(k.x - Math.sin(a) * 15.5, k.z - Math.cos(a) * 15.5,
        k.x - Math.sin(a) * (end ? 19 : 17.6), k.z - Math.cos(a) * (end ? 19 : 17.6), end ? 0.9 : 0.5);
    }
    text(k.label, k.x, k.z + 22, 6.8);
  }
  STYLES.forEach(([, label], i) => {
    const a = dialAngle(i);
    line(DIAL.x - Math.sin(a) * 19, DIAL.z - Math.cos(a) * 19, DIAL.x - Math.sin(a) * 22, DIAL.z - Math.cos(a) * 22, 0.9);
    text(label, DIAL.x - Math.sin(a) * 33 + (i === 2 ? -5 : i === 3 ? 6 : 0), DIAL.z - Math.cos(a) * 37 + 5, 6);
  });
  text("STYLE", DIAL.x, DIAL.z + 25, 6.8);
  text("HOLD FOR ORIGINAL", COMPARE.x, COMPARE.z + 19, 5.6);
  for (const p of PADS) text(p.label, p.x, p.z + 17.5, 5.8);
  line(-w / 2 + 12, 114.5, w / 2 - 12, 114.5, 0.28, 0.4);
  line(74, -26, 74, 108, 0.28, 0.4);
  g.strokeStyle = "rgba(111,108,94,0.3)"; g.lineWidth = 0.45;
  g.strokeRect(-w / 2 + 5, -d / 2 + 5, w - 10, d - 10);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* Icon for a lit pad: white on black, used as the emissive map. */
function padIcon(id, w, d) {
  const S = 8, c = document.createElement("canvas");
  c.width = w * S; c.height = d * S;
  const g = c.getContext("2d");
  g.fillStyle = "#1d1d1d"; g.fillRect(0, 0, c.width, c.height);
  g.scale(S, S); g.translate(w / 2, d / 2);
  g.fillStyle = g.strokeStyle = "#fff"; g.lineWidth = 1.3; g.lineCap = g.lineJoin = "round";
  if (id === "up" || id === "down") {
    if (id === "down") g.rotate(Math.PI);
    g.fill(new Path2D("M-6.5 -0.5h3v7h-3z M-2.5 6V-0.3L0.6-6.6C2.6-6.8 3-5 2.6-3.6L2-1.2H6C7.4-1.2 7.8 0 7.5 1L6 5.2C5.7 6 5.2 6.4 4.4 6.4H-1.6z"));
  } else if (id === "recut") {
    g.beginPath(); g.arc(0, 0, 5, 0.7, 5.6); g.stroke();
    g.beginPath(); g.moveTo(6.8, -5.8); g.lineTo(6.2, -1.6); g.lineTo(2.2, -2.8); g.fill();
  } else {
    g.font = `600 ${id === "auto" ? 8 : 7}px ${GROT}`; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(id === "auto" ? "AUTO" : "COMPARE", 0, 0.5);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Mixer {
  constructor(renderer) {
    const aniso = renderer.capabilities.getMaxAnisotropy();
    this.group = new THREE.Group();
    this.group.position.set(MIXER.x, MIXER.topY, 0);
    this.controls = new Map();
    this.hits = [];
    const { width: W, depth: D } = MIXER;
    const add = (geo, mat, x = 0, y = 0, z = 0, parent = this.group) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = m.receiveShadow = true;
      parent.add(m);
      return m;
    };

    /* ── Materials: the deck's own, so the two read as a pair ─────────── */
    this.walnut = new THREE.MeshPhysicalMaterial({
      ...woodMaps("smoked_walnut_veneer", 520, aniso), color: 0x8d6a50,
      roughness: 0.85, clearcoat: 0.3, clearcoatRoughness: 0.45, envMapIntensity: 0.4,
    });
    const { roughnessMap } = makeBrushedMaps({ circular: false });
    roughnessMap.anisotropy = aniso;
    this.metal = new THREE.MeshPhysicalMaterial({
      color: 0xdedacb, roughnessMap, roughness: 0.56, metalness: 0.52, envMapIntensity: 1.15,
    });
    const legend = legendTexture(W - 26, D - 26);
    legend.anisotropy = aniso;
    this.face = new THREE.MeshPhysicalMaterial({
      map: legend, roughnessMap, roughness: 0.52, metalness: 0.52, anisotropy: 0.8, envMapIntensity: 1.2,
    });
    this.chrome = new THREE.MeshPhysicalMaterial({ color: 0xe6e4dd, roughness: 0.2, metalness: 0.95, envMapIntensity: 1.1 });
    this.black = new THREE.MeshPhysicalMaterial({
      color: 0x1d1b17, roughness: 0.46, clearcoat: 0.25, clearcoatRoughness: 0.5, envMapIntensity: 0.9,
    });
    const slotMat = new THREE.MeshStandardMaterial({ color: 0x080706, roughness: 0.95 });
    const cream = new THREE.MeshStandardMaterial({ color: 0xf2eddd, roughness: 0.5 });
    const clay = new THREE.MeshStandardMaterial({ color: 0xd97757, roughness: 0.5 });

    /* ── Body ─────────────────────────────────────────────────────────── */
    add(boxUV(roundedBox(W, MIXER.body, D, 7)), this.walnut, 0, -MIXER.plate - MIXER.body);
    add(roundedBox(W - 16, MIXER.plate, D - 16, 5), this.metal, 0, -MIXER.plate);
    const plate = add(new THREE.PlaneGeometry(W - 26, D - 26), this.face, 0, 0.05);
    plate.rotation.x = -Math.PI / 2; plate.castShadow = false;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      add(new THREE.CylinderGeometry(13, 14, MIXER.feet, 24), this.black,
        sx * (W / 2 - 34), -MIXER.plate - MIXER.body - MIXER.feet / 2, sz * (D / 2 - 34));
    }
    const under = contactShadow(W, D, { spread: 60, opacity: 0.85 });
    under.position.y = TABLE_Y - MIXER.topY + 0.4;
    this.group.add(under);

    /* ── Meter bridge ─────────────────────────────────────────────────── */
    const zF = -88, zB = -143, H = 82, bw = W - 30;
    const side = new THREE.Shape([[zF, 0], [zB, H], [zB - 10, H + 1], [zB - 20, H - 8], [zB - 22, 0]]
      .map(([z, y]) => new THREE.Vector2(z, y)));
    const hood = new THREE.ExtrudeGeometry(side, { depth: bw - 4, bevelSize: 2, bevelThickness: 2, bevelSegments: 4 });
    hood.rotateY(-Math.PI / 2); hood.translate(bw / 2 - 2, 0, 0);
    add(hood, this.black);
    const run = zF - zB, len = Math.hypot(run, H);
    this.canvas = document.createElement("canvas");
    this.canvas.width = 1536; this.canvas.height = 480;
    this.screenTex = new THREE.CanvasTexture(this.canvas);
    this.screenTex.colorSpace = THREE.SRGBColorSpace;
    this.screenTex.anisotropy = aniso;
    this.screenMat = new THREE.MeshPhysicalMaterial({
      color: 0x050504, emissive: 0xffffff, emissiveMap: this.screenTex, emissiveIntensity: 1.25,
      roughness: 0.55, specularIntensity: 0.3, envMapIntensity: 0.25,
    });
    const sw = bw - 14, screen = add(new THREE.PlaneGeometry(sw, sw * 480 / 1536), this.screenMat,
      0, H / 2 + (run / len) * 2.4, (zF + zB) / 2 + (H / len) * 2.4);
    screen.rotation.x = -Math.atan2(run, H);
    screen.castShadow = false;

    /* ── Faders ───────────────────────────────────────────────────────── */
    const capShape = new THREE.Shape([[-13, 0], [13, 0], [11.6, 9], [7, 12.2], [2, 9.4], [-2, 9.4], [-7, 12.2], [-11.6, 9]]
      .map(([z, y]) => new THREE.Vector2(z, y)));
    const cap = new THREE.ExtrudeGeometry(capShape, { depth: 14, bevelSize: 0.8, bevelThickness: 0.8, bevelSegments: 3 });
    cap.rotateY(-Math.PI / 2); cap.translate(7, 0, 0);
    for (const f of FADERS) {
      const slot = add(new THREE.PlaneGeometry(4, TRAVEL * 2 + 10), slotMat, f.x, 0.25, f.z);
      slot.rotation.x = -Math.PI / 2; slot.castShadow = false;
      const g = new THREE.Group();
      g.position.set(f.x, 0, f.z);
      add(new THREE.BoxGeometry(2.2, 5, 9), this.chrome, 0, 2.5, 0, g);
      add(cap, this.black, 0, 5, 0, g);
      add(new THREE.BoxGeometry(14.4, 0.5, 1.5), cream, 0, 14.9, 0, g);
      this.group.add(g);
      this.register(f, g, [34, 26, TRAVEL * 2 + 30], 10, f.rest);
    }

    /* ── Knobs and the style dial ─────────────────────────────────────── */
    const grip = knurled(10.2, 15, 44, 0.45), top = new THREE.CylinderGeometry(8.9, 9.5, 1.2, 48);
    const skirt = new THREE.CylinderGeometry(12.6, 13.2, 2.2, 64);
    const knob = (def, scale, mark, size, value) => {
      const g = new THREE.Group();
      g.position.set(def.x, 0, def.z); g.scale.set(scale, 0.7, scale);
      add(skirt, this.black, 0, 1.1, 0, g);
      add(grip, this.black, 0, 2, 0, g);
      add(top, this.chrome, 0, 17.4, 0, g);
      add(new THREE.BoxGeometry(1.4, 0.5, 8), mark, 0, 18.1, -4.8, g);
      add(new THREE.BoxGeometry(1.4, 0.5, 3), mark, 0, 2.2, -11.4, g);
      this.group.add(g);
      this.register(def, g, size, 12, value);
    };
    for (const k of KNOBS) knob(k, 1, cream, [46, 30, 42], k.rest);
    knob(DIAL, 1.25, clay, [74, 34, 62], 0);

    /* ── Lit buttons ──────────────────────────────────────────────────── */
    for (const b of [{ ...COMPARE, color: 0xf3b152 }, ...PADS]) {
      const g = new THREE.Group();
      g.position.set(b.x, 0, b.z);
      const well = add(new THREE.PlaneGeometry(b.w + 3, b.d + 3), slotMat, b.x, 0.2, b.z);
      well.rotation.x = -Math.PI / 2; well.castShadow = false;
      add(roundedBox(b.w, 6.5, b.d, 3), this.black, 0, 0, 0, g);
      const mat = new THREE.MeshStandardMaterial({
        color: 0x14120e, roughness: 0.5, emissive: b.color, emissiveMap: padIcon(b.id, b.w - 5, b.d - 5), emissiveIntensity: 0.5,
      });
      const lid = add(new THREE.PlaneGeometry(b.w - 5, b.d - 5), mat, 0, 6.6, 0, g);
      lid.rotation.x = -Math.PI / 2; lid.castShadow = false;
      this.group.add(g);
      this.register(b, g, [b.w + 6, 18, b.d + 10], 6, 0);
      Object.assign(this.controls.get(b.id), { mat, lit: 0, flash: 0, down: false });
    }

    /* Whole-body target: clicking anywhere on the desk leans the camera in. */
    this.body = new THREE.Mesh(new THREE.BoxGeometry(W, 150, D));
    this.body.position.y = 12; this.body.visible = false;
    this.group.add(this.body);

    this.ray = new THREE.Raycaster();
    this.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(MIXER.topY + 14));
    this.power = 0; this.powerTarget = 0;
    this.screenWant = null;
    this.group.updateMatrixWorld(true);
  }

  register(def, node, [w, h, d], y, value) {
    const hit = new THREE.Mesh(new THREE.BoxGeometry(w, h, d));
    hit.position.set(def.x, y, def.z);
    hit.visible = false;                    // raycasts still see it; the renderer does not
    hit.userData.id = def.id;
    this.group.add(hit);
    this.hits.push(hit);
    this.controls.set(def.id, { def, node, value, motor: { x: value, v: 0 }, wait: 0 });
  }

  /* ── Picking ─────────────────────────────────────────────────────────── */
  aim(ndc, camera) { this.ray.setFromCamera(ndc, camera); }
  pick() { return this.ray.intersectObjects(this.hits, false)[0]?.object.userData.id ?? null; }
  pickBody() { return this.ray.intersectObject(this.body, false).length > 0; }
  /* Where the pointer sits along the fader's track, in millimetres. */
  trackZ(id) {
    const p = this.ray.ray.intersectPlane(this.plane, new THREE.Vector3());
    return p ? p.z - this.controls.get(id).def.z : null;
  }

  /* ── State ───────────────────────────────────────────────────────────── */
  static faderZ = toZ;
  static faderValue = fromZ;

  /* `held` controls are under the user's finger and must track it exactly;
     everything else is motorised. */
  set(id, value, { held = false, delay = 0 } = {}) {
    const c = this.controls.get(id);
    if (!c || !Number.isFinite(value)) return;
    if (Math.abs(c.value - value) > 1e-4) c.wait = delay;
    c.value = value;
    if (held) { c.motor.x = value; c.motor.v = 0; c.wait = 0; this.moving = true; }
  }
  light(id, level) { this.controls.get(id).lit = level; }
  press(id, down) { const c = this.controls.get(id); c.down = down; if (down) c.flash = 1; }
  setPower(on) { this.powerTarget = on ? 1 : 0; }

  update(dt) {
    this.power += (this.powerTarget - this.power) * (1 - Math.exp(-3 * dt));
    this.screenMat.emissiveIntensity = 0.5 + this.power * 1.3;
    this.moving = false;
    for (const c of this.controls.values()) {
      if (c.def.kind === "button") {
        const y = c.down ? -3 : 0;
        c.node.position.y += (y - c.node.position.y) * (1 - Math.exp(-28 * dt));
        c.flash *= Math.exp(-2.4 * dt);
        c.mat.emissiveIntensity = (0.4 + Math.max(c.lit, c.down ? 1 : c.flash) * 2.0) * (0.3 + 0.7 * this.power);
        continue;
      }
      if (c.wait > 0) { c.wait -= dt; continue; }
      const x = spring(c.motor, c.value, c.def.kind === "fader" ? 7 : 11, dt);
      if (Math.abs(c.motor.v) > 0.01) this.moving = true;
      const v = THREE.MathUtils.clamp(x, c.def.min ?? 0, c.def.max ?? STYLES.length - 1);
      if (c.def.kind === "fader") c.node.position.z = c.def.z + toZ(v);
      else c.node.rotation.y = c.def.kind === "dial" ? dialAngle(v) : knobAngle(c.def, v);
    }
  }

  /* ── Screen ──────────────────────────────────────────────────────────── */
  drawScreen(s) {
    const g = this.canvas.getContext("2d"), W = this.canvas.width, H = this.canvas.height;
    const amber = "#f3b152", dim = "#8a6a3a", faint = "#33291a";
    g.fillStyle = "#0a0805"; g.fillRect(0, 0, W, H);
    g.textBaseline = "alphabetic"; g.textAlign = "left";
    const text = (str, x, y, size, color = amber, font = MONO, weight = 500, max) => {
      g.font = `${weight} ${size}px ${font}`; g.fillStyle = color;
      if (max && g.measureText(str).width > max) {
        while (str.length > 1 && g.measureText(str + "…").width > max) str = str.slice(0, -1);
        str = str.trimEnd() + "…";
      }
      g.fillText(str, x, y);
    };
    if (!s) {
      text("EQ ENGINE NOT CONNECTED", 60, 220, 52);
      text("The controls wake up when Sonic Vector is running.", 60, 290, 34, dim);
      this.screenTex.needsUpdate = true;
      return;
    }
    /* Curve. Left 60%: log frequency, ±12 dB, preamp removed so the shape
       sits around zero instead of sliding down with the headroom. */
    const x0 = 74, x1 = 930, y0 = 36, y1 = 408, mid = (y0 + y1) / 2;
    const X = f => x0 + (Math.log10(f / 20) / 3) * (x1 - x0);
    const Y = db => mid - THREE.MathUtils.clamp(db / 12, -1, 1) * (y1 - y0) / 2;
    g.lineWidth = 2;
    for (const db of [-12, -6, 0, 6, 12]) {
      g.strokeStyle = db ? faint : dim; g.beginPath(); g.moveTo(x0, Y(db)); g.lineTo(x1, Y(db)); g.stroke();
      text(db > 0 ? `+${db}` : `${db}`.replace("-", "−"), 8, Y(db) + 9, 25, dim);
    }
    for (const [f, l] of [[50, "50"], [200, "200"], [1000, "1k"], [5000, "5k"], [15000, "15k"]]) {
      g.strokeStyle = faint; g.beginPath(); g.moveTo(X(f), y0); g.lineTo(X(f), y1); g.stroke();
      text(l, X(f) - 18, y1 + 32, 25, dim);
    }
    if (s.curve.length) {
      g.beginPath();
      s.curve.forEach((p, i) => g[i ? "lineTo" : "moveTo"](X(p.f), Y(p.db)));
      g.strokeStyle = amber; g.lineWidth = 7; g.lineJoin = "round"; g.stroke();
      g.lineTo(X(s.curve.at(-1).f), Y(0)); g.lineTo(X(s.curve[0].f), Y(0)); g.closePath();
      g.fillStyle = "rgba(243,177,82,0.16)"; g.fill();
    }
    /* Right: what it heard about the song, and what it did with that. */
    const rx = 985, rw = W - rx - 26;
    text(s.headline, rx, 66, 38, s.alert ? "#ffd9a0" : amber, GROT, 600, rw);
    s.genres.slice(0, 3).forEach((t, i) => text(t, rx, 122 + i * 40, 31, "#d8a45a", GROT, 500, rw));
    s.mix.slice(0, 3).forEach(([name, share], i) => {
      const y = 272 + i * 56;
      text(name, rx, y, 28, amber, GROT, 500);
      g.fillStyle = faint; g.fillRect(rx + 170, y - 18, rw - 170, 18);
      g.fillStyle = amber; g.fillRect(rx + 170, y - 18, (rw - 170) * share, 18);
    });
    text(s.footer, rx, 446, 25, dim, MONO, 500, rw);
    this.screenTex.needsUpdate = true;
  }

  setEnvironment(env, scale = 1) {
    for (const m of [this.walnut, this.metal, this.face, this.chrome, this.black, this.screenMat]) {
      m.userData.env ??= m.envMapIntensity;
      m.envMap = env; m.envMapIntensity = m.userData.env * scale; m.needsUpdate = true;
    }
  }
}

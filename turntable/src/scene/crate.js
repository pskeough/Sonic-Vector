/* crate.js — a wooden crate of the songs already played, newest at the front.

   Flipping is one spring: `cursor` is a position in the stack, and every
   sleeve works out its own lean from how far the cursor has passed it. That is
   why scrolling can be reversed mid-flip without anything snapping.

   Local origin is the table surface under the middle of the crate. */

import * as THREE from "three";
import { roundedBox } from "./deck.js";
import { boxUV, contactShadow, woodMaps } from "./surface.js";
import { TABLE_Y } from "./room.js";
import { spring } from "../easing.js";
import { makeProceduralCover } from "../proceduralCover.js";
import { proxiedArt } from "../liveFeed.js";

const W = 346, D = 372, WALL = 13, FRONT_H = 96, BACK_H = 172;
const SIZE = 312, THICK = 3.2, TEX = 512;
export const CRATE_MAX = 24;

export class Crate {
  constructor(renderer) {
    this.renderer = renderer;
    const aniso = this.aniso = renderer.capabilities.getMaxAnisotropy();
    this.group = new THREE.Group();
    this.group.position.set(-528, TABLE_Y, 62);
    this.group.rotation.y = 0.07;

    this.wood = new THREE.MeshPhysicalMaterial({
      ...woodMaps("smoked_walnut_veneer", 420, aniso), color: 0xc49a70, roughness: 0.95, envMapIntensity: 0.4,
    });
    const board = (w, h, d, x, y, z, ry = 0) => {
      const m = new THREE.Mesh(boxUV(roundedBox(w, h, d, 2.5)), this.wood);
      m.position.set(x, y, z); m.rotation.y = ry;
      m.castShadow = m.receiveShadow = true;
      this.group.add(m);
    };
    board(W, 9, D, 0, 4, 0);
    /* Slatted sides and back with finger gaps, one low board across the front. */
    for (const y of [16, 70, 124]) {
      for (const s of [-1, 1]) board(D, 46, WALL, s * (W / 2 - WALL / 2), y, 0, Math.PI / 2);
      board(W - WALL * 2, 46, WALL, 0, y, -D / 2 + WALL / 2);
    }
    board(W - WALL * 2, FRONT_H - 16, WALL, 0, 16, D / 2 - WALL / 2);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      board(16, sz < 0 ? BACK_H : BACK_H - 2, 16, sx * (W / 2 - WALL - 7), 8, sz * (D / 2 - WALL - 7));
    }
    const under = contactShadow(W, D, { spread: 60, opacity: 0.85 });
    under.position.y = 0.4;
    this.group.add(under);

    /* Sleeve: art on +z, card everywhere else. BoxGeometry orders its faces
       +x -x +y -y +z -z, six indices each. */
    this.geo = new THREE.BoxGeometry(SIZE, SIZE, THICK);
    this.geo.translate(0, SIZE / 2, 0);
    this.geo.clearGroups();
    this.geo.addGroup(0, 24, 0); this.geo.addGroup(24, 6, 1); this.geo.addGroup(30, 6, 0);
    this.card = new THREE.MeshPhysicalMaterial({ color: 0xc9bfab, roughness: 0.9, envMapIntensity: 0.4 });

    this.body = new THREE.Mesh(new THREE.BoxGeometry(W, 330, D));
    this.body.position.y = 165; this.body.visible = false;
    this.group.add(this.body);

    this.sleeves = [];
    this.cursor = { x: 0, v: 0 };
    this.target = 0;
    this.open = false;
    this.signature = "";
    this.loading = false;
    this.ray = new THREE.Raycaster();
  }

  get index() { return Math.round(this.target); }
  get current() { return this.sleeves[this.index]?.song ?? null; }

  /* Keeps existing sleeves (and their artwork) when only the order changes. */
  setSongs(songs) {
    songs = songs.slice(0, CRATE_MAX);
    const signature = songs.map(s => s.key + s.art_url).join("|");
    const old = new Map(this.sleeves.map(s => [s.song.key, s]));
    if (signature === this.signature) {
      songs.forEach(s => { old.get(s.key).song = s; });
      return false;
    }
    this.signature = signature;
    const looking = this.current?.key;
    this.sleeves = songs.map(song => {
      let s = old.get(song.key);
      old.delete(song.key);
      if (s && s.song.art_url !== song.art_url) s.loaded = false;
      if (!s) {
        const mat = new THREE.MeshPhysicalMaterial({
          color: 0x4a443a, roughness: 0.5, clearcoat: 0.2, clearcoatRoughness: 0.4, envMapIntensity: 0.4,
        });
        if (this.env) { mat.envMap = this.env; mat.envMapIntensity = 0.16; }
        const mesh = new THREE.Mesh(this.geo, [this.card, mat]);
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.rotation.order = "YXZ";
        this.group.add(mesh);
        s = { mesh, mat, loaded: false, pull: { x: 0, v: 0 }, jitter: (Math.random() - 0.5) * 0.02 };
      }
      s.song = song;
      return s;
    });
    for (const s of old.values()) { this.group.remove(s.mesh); s.mat.map?.dispose(); s.mat.dispose(); }
    /* Stay on the record being looked at when a new one arrives in front. */
    const at = this.open && looking ? this.sleeves.findIndex(s => s.song.key === looking) : 0;
    this.target = Math.max(0, at);
    this.cursor.x = this.target; this.cursor.v = 0;
    this.dirty = true;
    this.loadArt();
    return true;
  }

  /* One cover at a time, decoded and shrunk off the main thread, so filling
     the crate never drops a frame. */
  async loadArt() {
    if (this.loading) return;
    this.loading = true;
    for (let s; (s = this.sleeves.find(x => !x.loaded));) {
      s.loaded = true;
      const { song } = s;
      let bmp = null;
      for (const src of [proxiedArt(song.art_url), null]) {
        try {
          const url = src || (src === null && makeProceduralCover({
            track_name: song.name, artist_name: song.artist, album_name: song.album }));
          if (!url) continue;
          const res = await fetch(url);
          if (!res.ok) continue;
          bmp = await createImageBitmap(await res.blob(),
            { resizeWidth: TEX, resizeHeight: TEX, resizeQuality: "high", imageOrientation: "flipY" });
          break;
        } catch { /* fall through to the drawn cover */ }
      }
      if (bmp && s.song.key === song.key) {
        const t = new THREE.Texture(bmp);
        t.flipY = false;                               // already flipped in the decode
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = Math.min(8, this.aniso);
        t.needsUpdate = true;
        this.renderer.initTexture(t);
        s.mat.map?.dispose();
        s.mat.map = t; s.mat.color.set(0xffffff); s.mat.needsUpdate = true;
        this.dirty = true;
      }
      await new Promise(r => setTimeout(r, 60));
    }
    this.loading = false;
  }

  flip(by) { this.target = THREE.MathUtils.clamp(this.target + by, 0, Math.max(0, this.sleeves.length - 1)); }
  settle() { this.target = Math.round(this.target); }

  aim(ndc, camera) { this.ray.setFromCamera(ndc, camera); }
  pickBody() { return this.ray.intersectObject(this.body, false).length > 0; }
  pickSleeve() {
    const hit = this.ray.intersectObjects(this.sleeves.map(s => s.mesh), false)[0];
    return hit ? this.sleeves.findIndex(s => s.mesh === hit.object) : -1;
  }

  update(dt) {
    const before = this.cursor.x;
    spring(this.cursor, this.target, 9, dt);
    const n = this.sleeves.length;
    this.moving = this.dirty || Math.abs(this.cursor.x - before) > 1e-4;
    this.dirty = false;
    this.sleeves.forEach((s, i) => {
      const was = s.pull.x;
      spring(s.pull, this.open && i === this.index ? 1 : 0, 10, dt);
      if (Math.abs(s.pull.x - was) > 1e-4) this.moving = true;
      const k = THREE.MathUtils.clamp(this.cursor.x - i, 0, 1), t = k * k * (3 - 2 * k);
      const back = -D / 2 + WALL + 24 + (n - 1 - i) * 4.6;
      const front = D / 2 - WALL - 74 - i * 4.6;
      /* A flipping sleeve rises over the rim on its way, as it does by hand. */
      s.mesh.position.set(0, 14 + Math.sin(t * Math.PI) * 16 + s.pull.x * 34 * (1 - t), THREE.MathUtils.lerp(back, front, t));
      s.mesh.rotation.x = THREE.MathUtils.lerp(-0.13, 0.62, t);
      s.mesh.rotation.z = s.jitter * (1 - s.pull.x);
    });
  }

  setEnvironment(env) {
    this.env = env;
    this.wood.envMap = this.card.envMap = env;
    this.wood.envMapIntensity = 0.2; this.card.envMapIntensity = 0.16;
    for (const s of this.sleeves) { s.mat.envMap = env; s.mat.envMapIntensity = 0.16; }
    this.wood.needsUpdate = this.card.needsUpdate = true;
  }
}

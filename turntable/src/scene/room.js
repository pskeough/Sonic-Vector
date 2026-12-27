/* room.js — the real-world half of the scene: photographed lighting, the
   table, contact shadows and the now-playing sleeve.

   All photographic assets are CC0 from polyhaven.com and are vendored under
   assets/polyhaven (see ATTRIBUTION.md there), so the view stays offline.

   TWO ENVIRONMENTS, ON PURPOSE. Metal, wood and plastic reflect a photographed
   studio, because a window mirrored in chrome is what reads as a photograph.
   The record keeps the synthetic studio from stage.js: a disc is a horizontal
   mirror, and any structure near the horizon is painted onto it as a rotating
   wedge (see the README). The room behind the deck is a third, purely visual
   image and lights nothing. */

import * as THREE from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { DECK } from "./deck.js";
import { DIR, boxUV, contactShadow, woodMaps } from "./surface.js";

export const TABLE_Y = DECK.groupOffsetY - 12;     // underside of the feet

export class Room {
  constructor(renderer, roundedBox) {
    this.renderer = renderer;
    this.group = new THREE.Group();
    const aniso = renderer.capabilities.getMaxAnisotropy();

    /* ── Table ─────────────────────────────────────────────────────── */
    this.tableMat = new THREE.MeshPhysicalMaterial({
      ...woodMaps("lacquered_cherry_wood", 900, aniso),
      color: 0xd8c2b0, roughness: 1.0, normalScale: new THREE.Vector2(0.6, 0.6),
      clearcoat: 0.35, clearcoatRoughness: 0.28,
    });
    const table = new THREE.Mesh(boxUV(roundedBox(1900, 38, 1060, 26)), this.tableMat);
    table.position.set(-60, TABLE_Y - 38, -40);
    table.receiveShadow = true;
    this.group.add(table);

    const under = contactShadow(DECK.width, DECK.depth, { spread: 70, opacity: 0.85 });
    under.position.y = TABLE_Y + 0.3;
    this.group.add(under);

    /* ── Now-playing sleeve ────────────────────────────────────────── */
    this.walnutMat = new THREE.MeshPhysicalMaterial({
      ...woodMaps("smoked_walnut_veneer", 520, aniso),
      color: 0x8d6a50, roughness: 0.85, clearcoat: 0.22, clearcoatRoughness: 0.4,
    });
    const stand = new THREE.Group();
    stand.position.set(-96, TABLE_Y, -372);
    stand.rotation.y = 0.42;
    const block = new THREE.Mesh(boxUV(roundedBox(210, 26, 58, 5)), this.walnutMat);
    block.castShadow = block.receiveShadow = true;
    stand.add(block);
    const blockShadow = contactShadow(210, 58, { spread: 30, opacity: 0.8 });
    blockShadow.position.y = 0.4;
    stand.add(blockShadow);

    this.sleeveMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff, roughness: 0.52, clearcoat: 0.18, clearcoatRoughness: 0.35,
    });
    const card = new THREE.MeshPhysicalMaterial({ color: 0xcfc6b4, roughness: 0.85 });
    /* Material order for a box: +x -x +y -y +z -z. The art faces +z. */
    const sleeve = new THREE.Mesh(
      new THREE.BoxGeometry(315, 315, 3.4),
      [card, card, card, card, this.sleeveMat, card],
    );
    sleeve.position.set(0, 14 + 157, -8);
    sleeve.rotation.x = -0.13;
    sleeve.castShadow = sleeve.receiveShadow = true;
    stand.add(sleeve);
    this.group.add(stand);
  }

  /* Follows the label: same artwork, uncropped. */
  setArt(texture) {
    this.sleeveMat.map = texture;
    this.sleeveMat.needsUpdate = true;
  }

  /* Load the photographed environments. Returns the reflection map, or null if
     the files are missing, in which case the synthetic studio stays in use. */
  async light(scene) {
    try {
      const hdr = new HDRLoader();
      const [studio, night] = await Promise.all([
        hdr.loadAsync(`${DIR}brown_photostudio_02_1k.hdr`),
        hdr.loadAsync(`${DIR}fireplace_1k.hdr`),
      ]);
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      studio.mapping = THREE.EquirectangularReflectionMapping;
      const env = pmrem.fromEquirectangular(studio).texture;
      studio.dispose();
      pmrem.dispose();

      night.mapping = THREE.EquirectangularReflectionMapping;
      scene.background = night;
      scene.backgroundBlurriness = 0.12;
      scene.backgroundIntensity = 0.055;
      /* Pitched so the lit wall and hearth sit behind the deck rather than the
         floor, which is all a camera looking down would otherwise see. */
      scene.backgroundRotation.set(-0.32, 4.8, 0);
      for (const m of [this.tableMat, this.walnutMat, this.sleeveMat]) m.envMap = env;
      this.tableMat.envMapIntensity = 0.12;
      this.walnutMat.envMapIntensity = 0.2;
      this.sleeveMat.envMapIntensity = 0.16;
      return env;
    } catch (err) {
      console.warn("Photographed lighting unavailable, using the built-in studio.", err);
      return null;
    }
  }
}

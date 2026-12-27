/* mixerControl.js — connects the 3D mixer to the EQ engine.

   Two rules keep it honest:
     · The engine's state is the truth. Controls show what /api/status says,
       except the one being held (and briefly after, while the change lands).
     · Requests go out one at a time, in order. A compare "off" can never
       overtake its "on" and leave the EQ bypassed. */

import { Mixer, FADERS, KNOBS, STYLES } from "./scene/mixer.js";

const SEND_EVERY_MS = 90;
const SETTLE_MS = 900;
const PROFILES = { warm: "Warm", bright: "Bright", presence: "Presence", airy: "Airy", punchy: "Punchy", muddy: "Muddy" };
const HINTS = {
  compare: "Hold to hear the original", up: "Save a thumbs up for this mix", down: "Save a thumbs down for this mix",
  recut: "Make a new version of this mix", auto: "Let the engine set the mix",
};

export class MixerControl {
  constructor(mixer) {
    this.mixer = mixer;
    this.state = null;
    this.held = null;
    this.settle = new Map();         // control id -> time until which status is ignored
    this.queue = Promise.resolve();
    this.pending = null;             // coalesced fader/knob values not yet sent
    this.timer = null;
    this.note = null;
    this.inFlight = 0;
    this.comparing = false;
    this.lastScreen = "";
    this.draw();

    const release = () => this.release();
    addEventListener("blur", release);
    document.addEventListener("visibilitychange", () => { if (document.hidden) release(); });
    /* The page can close while Compare is held; a queued request would die
       with it and leave the EQ bypassed. */
    addEventListener("pagehide", () => {
      if (this.comparing) fetch("/api/bypass", { ...post({ enabled: false }), keepalive: true });
    });
  }

  get online() { return this.state !== null; }

  /* `state` is /api/status, or null when there is no engine behind the view. */
  setState(state, { force = false } = {}) {
    if (!state || !state.eq) {
      this.state = null;
      this.mixer.setPower(false);
      this.draw();
      return;
    }
    /* A poll that left before our change was applied would drag controls back. */
    if (!force && this.inFlight) return;
    const newTrack = this.state?.current_track?.track_id !== state.current_track?.track_id;
    this.state = state;
    this.mixer.setPower(true);
    const now = performance.now();
    const free = id => this.held !== id && !(this.settle.get(id) > now);
    FADERS.forEach((f, i) => free(f.id) && this.mixer.set(f.id, state.eq[f.id], { delay: newTrack ? i * 0.09 : 0 }));
    KNOBS.forEach(k => free(k.id) && this.mixer.set(k.id, state.mix[k.id]));
    const s = STYLES.findIndex(([id]) => id === state.sound_style);
    if (s >= 0 && free("style")) this.mixer.set("style", s);
    this.mixer.light("auto", state.mode === "auto" ? 0.75 : 0);
    this.mixer.light("compare", state.bypass ? 1 : 0.12);
    this.draw();
  }

  /* ── Hands ───────────────────────────────────────────────────────────── */
  grab(id, y) {
    if (!this.online) return;
    const c = this.mixer.controls.get(id), { kind } = c.def;
    this.held = id;
    this.moved = false;
    this.startY = y;
    this.startValue = kind === "dial" ? Math.round(c.value) : c.value;
    if (kind === "fader") {
      /* Keep the grab point under the finger instead of snapping the cap to it. */
      const z = this.mixer.trackZ(id);
      const capZ = Mixer.faderZ(c.value);
      this.offset = z !== null && Math.abs(z - capZ) < 18 ? z - capZ : 0;
      if (z !== null && this.offset === 0) this.drag(y);
    } else if (kind === "button") {
      this.mixer.press(id, true);
      if (id === "compare") this.compare(true);
    }
    this.describe(id);
  }

  drag(y) {
    const id = this.held;
    if (!id) return;
    const { def } = this.mixer.controls.get(id);
    if (Math.abs(y - this.startY) > 3) this.moved = true;
    if (def.kind === "fader") {
      const z = this.mixer.trackZ(id);
      if (z !== null) this.change(id, Mixer.faderValue(z - this.offset));
    } else if (def.kind === "knob") {
      this.change(id, this.startValue + ((this.startY - y) / 170) * (def.max - def.min));
    } else if (def.kind === "dial") {
      this.mixer.set("style", clamp(Math.round(this.startValue + (this.startY - y) / 30), 0, STYLES.length - 1));
    }
  }

  release({ cancelled = true } = {}) {
    const id = this.held;
    if (!id) return;
    this.held = null;
    const c = this.mixer.controls.get(id);
    if (c.def.kind === "button") {
      this.mixer.press(id, false);
      if (id === "compare") this.compare(false);
      else if (!cancelled) this.action(id);
    } else if (c.def.kind === "dial") {
      /* A click without a drag steps to the next style, like a real selector. */
      if (!this.moved && !cancelled) this.mixer.set("style", (this.startValue + 1) % STYLES.length);
      this.sendStyle(Math.round(c.value));
    } else {
      this.settle.set(id, performance.now() + SETTLE_MS);
      this.flush();
    }
  }

  nudge(id, dir) {
    if (!this.online || this.held) return;
    const c = this.mixer.controls.get(id), { def } = c;
    if (def.kind === "fader") this.change(id, c.value + dir * 0.5);
    else if (def.kind === "knob") this.change(id, c.value + dir * (def.id === "strength" ? 0.05 : 0.2));
    else return;
    this.settle.set(id, performance.now() + SETTLE_MS);
  }

  restore(id) {
    const c = this.mixer.controls.get(id);
    if (!this.online || !("rest" in c.def)) return;
    this.change(id, c.def.rest, false);
    this.settle.set(id, performance.now() + SETTLE_MS);
  }

  change(id, value, held = true) {
    const { def } = this.mixer.controls.get(id);
    value = clamp(value, def.min, def.max);
    if (def.kind === "fader" && Math.abs(value) < 0.12) value = 0;      // detent
    this.mixer.set(id, value, { held });
    this.pending ??= { eq: {}, mix: {} };
    this.pending[def.group][id] = Number(value.toFixed(2));
    this.timer ??= setTimeout(() => this.flush(), SEND_EVERY_MS);
    this.describe(id);
  }

  /* ── Engine ──────────────────────────────────────────────────────────── */
  flush() {
    clearTimeout(this.timer);
    this.timer = null;
    /* While one update is travelling, newer values pile into `pending` and go
       out as a single request after it, so a fast drag cannot build a backlog. */
    if (!this.pending || this.updating) return;
    const body = this.pending;
    this.pending = null;
    this.updating = true;
    this.send("/api/update_eq", body).finally(() => { this.updating = false; this.flush(); });
  }

  compare(on) {
    if (this.comparing === on) return;
    this.comparing = on;
    this.send("/api/bypass", { enabled: on });
  }

  sendStyle(i) {
    const [id, label] = STYLES[i];
    if (id === this.state?.sound_style) return;
    this.settle.set("style", performance.now() + SETTLE_MS);
    this.say(`Style: ${label}`);
    this.send("/api/style", { style: id });
  }

  async action(id) {
    if (id === "up" || id === "down") {
      const r = await this.send("/api/feedback", { verdict: id });
      if (r) this.say(id === "up" ? "Saved: you like this" : "Saved: not for you");
    } else if (id === "recut") {
      if (await this.send("/api/eq/redo", {})) this.say("New version of the mix");
    } else if (id === "auto") {
      if (await this.send("/api/mode", { mode: "auto" })) this.say("The engine is mixing");
    }
  }

  /* Resolves to the response body, or null after showing what went wrong. */
  send(path, body) {
    this.inFlight++;
    const run = async () => {
      let result = null, fresh = null;
      try {
        const res = await fetch(path, { ...post(body), signal: AbortSignal.timeout(5000) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.success === false) this.say(data.message || data.error || "That did not go through", true);
        else {
          result = data;
          fresh = data.state?.output ? data.state : await (await fetch("/api/status", { cache: "no-store" })).json();
        }
      } catch {
        this.say("The EQ engine did not answer", true);
      }
      this.inFlight--;
      if (fresh && !this.inFlight) this.setState(fresh, { force: true });
      return result;
    };
    const job = this.queue.then(run);
    this.queue = job;
    return job;
  }

  /* ── Screen ──────────────────────────────────────────────────────────── */
  describe(id) {
    const { def, value } = this.mixer.controls.get(id);
    if (def.kind === "button") return this.say(HINTS[id]);
    if (def.kind === "dial") return this.say(`Style: ${STYLES[Math.round(value)][1]}`);
    const n = def.unit === "x" ? `${value.toFixed(2)}×` : `${value > 0 ? "+" : ""}${value.toFixed(1)} dB`.replace("-", "−");
    this.say(`${def.label}  ${n}`);
  }

  say(text, alert = false) {
    this.note = { text, alert };
    clearTimeout(this.noteTimer);
    this.noteTimer = setTimeout(() => { this.note = null; this.draw(); }, alert ? 5000 : 2200);
    this.draw();
  }

  draw() {
    const s = this.state;
    let view = null;
    if (s) {
      const t = s.current_track || {}, out = s.output || {};
      const idle = t.placeholder || !t.track_name;
      view = {
        curve: (out.response || []).map(p => ({ f: p.f, db: s.bypass ? 0 : p.db - (out.preamp_db || 0) })),
        headline: this.note?.text ?? (s.bypass ? "Original sound" : idle ? "No song playing"
          : s.mode === "auto" ? "Mixed for this song" : "Your own mix"),
        alert: Boolean(this.note),
        genres: idle ? [] : [...(t.genres || []), ...(t.tags || [])].length
          ? [...new Set([...(t.genres || []), ...(t.tags || [])])] : ["No style found for this one"],
        mix: idle || s.mode !== "auto" ? [] : Object.entries(t.weights || {}).filter(([, v]) => v > 0.005)
          .sort((a, b) => b[1] - a[1]).map(([k, v]) => [PROFILES[k] || k, v]),
        footer: idle ? "" : [t.track_name, t.artist_name].filter(Boolean).join(" · "),
      };
    }
    const key = JSON.stringify(view);
    if (key === this.lastScreen) return;       // a texture upload per poll would be waste
    this.lastScreen = key;
    this.mixer.drawScreen(view);
  }
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const post = body => ({
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});

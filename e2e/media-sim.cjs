/**
 * Simulated camera, microphone and permission prompt, per browser context: the whole "ecosystem" a player's browser
 * brings to the video call, under the test's control.
 *
 * Chrome's own fake devices (`--use-fake-device-for-media-stream`) give every seat the same green test pattern and
 * grant every request at once. This replaces `navigator.mediaDevices` and `navigator.permissions` in the page with a
 * model of what a real browser does, so each seat can be different and things can go wrong on purpose:
 *
 *  - Cameras draw a picture of their own: the seat's colour filling the frame, its name, and a running clock. A tile
 *    can then be checked for WHOSE picture it shows (`tileColour`), not just that frames move.
 *  - The permission prompt: before an answer, `getUserMedia` waits (the prompt is on screen), `enumerateDevices` lists
 *    devices with no ids or labels, and `permissions.query` says "prompt". The answer comes after `prompt.delayMs`:
 *    allow (and the devices appear, with a `devicechange`, as Chrome does), deny (NotAllowedError, remembered), or
 *    dismiss (NotAllowedError, asked again next time). `prompt.answer: "manual"` waits for `window.__sim.answer()`.
 *  - Faults, from the test, at any time (`page.evaluate(() => __sim.…)`):
 *      unplug(label)        the camera disappears: its live tracks end, `devicechange` fires
 *      plug(cam)            a new camera appears (`{ label, colour?, black?, default? }`); `default: true` puts it first
 *      setBlack(on)         the camera sends a black picture (a privacy shutter, a virtual camera with nothing behind it)
 *      setFrozen(on)        the camera stops producing frames (its track stays live)
 *      setBusy(on)          the camera is taken by another app: opening it fails with NotReadableError
 *      background(ms)       the page goes to the background for ms (a phone switching apps), then comes back
 *      revoke()             the permission is withdrawn from the browser's site settings
 *  - Everything it did is in `__sim.log`.
 *
 * Use: `await simulate(context, { name: "Ann", colour: "#d33" })` before the page loads. Works in any Chromium
 * context; nothing here needs a camera or a person.
 */

/** Distinct, saturated seat colours, far apart in RGB, so a tile's colour says which seat it shows. */
const COLOURS = ['#e53935', '#1e88e5', '#43a047', '#fdd835', '#8e24aa', '#00acc1', '#fb8c00', '#6d4c41', '#d81b60', '#3949ab', '#7cb342', '#f4511e'];

function simulate(context, opts = {}) {
  return context.addInitScript(installSim, { cameras: [{ label: 'Simulated camera' }], mics: [{ label: 'Simulated microphone' }], prompt: { answer: 'allow', delayMs: 0 }, ...opts });
}

/** Runs in the page, before anything else. */
function installSim(o) {
  const md = navigator.mediaDevices;
  if (!md || window.__sim) return;
  const log = [];
  const say = (k, d) => log.push([Math.round(performance.now()), k, d ?? '']);
  const id = s => Array.from(s).reduce((h, c) => ((h * 31 + c.charCodeAt(0)) >>> 0), 7).toString(16).padStart(8, '0') + 'sim';
  const colour = o.colour || '#888';
  const cams = (o.cameras || []).map(c => ({ colour, ...c, deviceId: id('cam:' + c.label + (o.name || '')), groupId: id('g:' + c.label) }));
  const mics = (o.mics || []).map(m => ({ ...m, deviceId: id('mic:' + m.label + (o.name || '')), groupId: id('g:' + m.label) }));
  // Permission, per kind: "prompt" | "granted" | "denied". `o.permission: "granted"` starts as if allowed on an earlier visit.
  // A browser remembers an answer for the site across reloads (a dismissal is not an answer): so does this.
  let kept = {}; try { kept = JSON.parse(localStorage.getItem('__simPermission') || '{}'); } catch {}
  const perm = { camera: kept.camera || o.permission || 'prompt', microphone: kept.microphone || o.permission || 'prompt' };
  const statuses = { camera: new Set(), microphone: new Set() };
  const setPerm = (kind, state) => {
    if (perm[kind] === state) return;
    perm[kind] = state; say('permission', kind + '=' + state);
    try { localStorage.setItem('__simPermission', JSON.stringify(perm)); } catch {}
    for (const s of statuses[kind]) { try { s.dispatchEvent(new Event('change')); } catch {} }
  };
  const live = new Set(); // { track, cam } for every camera track handed out and not stopped
  const st = { busy: false, pending: null };
  const fire = () => { say('devicechange'); md.dispatchEvent(new Event('devicechange')); };

  // ── pictures ──
  function cameraTrack(cam, constraints) {
    const w = (constraints && +(constraints.width?.ideal ?? constraints.width)) || 640, h = (constraints && +(constraints.height?.ideal ?? constraints.height)) || 480;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d');
    let n = 0;
    const draw = () => {
      if (cam.frozen) return;
      n++;
      if (cam.black) { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); return; }
      g.fillStyle = cam.colour; g.fillRect(0, 0, w, h);
      // A moving band and a clock: frames visibly differ, and a frozen picture can be told from a live one.
      g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect((n * 6) % w, h - 18, 40, 10);
      g.fillStyle = '#000'; g.font = `bold ${Math.round(h / 8)}px sans-serif`; g.fillText(o.name || cam.label, 12, Math.round(h / 6));
      g.font = `${Math.round(h / 12)}px monospace`; g.fillText(new Date().toISOString().slice(14, 22), 12, Math.round(h / 3));
    };
    draw();
    const stream = c.captureStream(20);
    const timer = setInterval(draw, 50);
    const track = stream.getVideoTracks()[0];
    const entry = { track, cam, timer };
    live.add(entry);
    try { Object.defineProperty(track, 'label', { value: cam.label }); } catch {}
    const settings = track.getSettings.bind(track);
    track.getSettings = () => ({ ...settings(), deviceId: cam.deviceId, groupId: cam.groupId, width: w, height: h, frameRate: 20 });
    const stop = track.stop.bind(track);
    track.stop = () => { clearInterval(timer); live.delete(entry); stop(); };
    return track;
  }
  let audioCtx;
  function micTrack(mic) {
    audioCtx ??= new AudioContext();
    const osc = audioCtx.createOscillator(), gain = audioCtx.createGain(), dest = audioCtx.createMediaStreamDestination();
    osc.frequency.value = 220 + 40 * ((o.name || '').length % 5); gain.gain.value = 0.2; osc.connect(gain).connect(dest); osc.start();
    const track = dest.stream.getAudioTracks()[0];
    try { Object.defineProperty(track, 'label', { value: mic.label }); } catch {}
    const settings = track.getSettings.bind(track);
    track.getSettings = () => ({ ...settings(), deviceId: mic.deviceId, groupId: mic.groupId });
    const stop = track.stop.bind(track);
    track.stop = () => { try { osc.stop(); } catch {} stop(); };
    return track;
  }
  /** A track ends by itself (unplugged, revoked): readyState "ended" and an `ended` event, as a browser does. */
  function endTrack(e) { clearInterval(e.timer); live.delete(e); const stop = MediaStreamTrack.prototype.stop; stop.call(e.track); e.track.dispatchEvent(new Event('ended')); }

  // ── the prompt ──
  function ask(kinds) {
    say('prompt', kinds.join('+'));
    const p = o.prompt || {};
    return new Promise(resolve => {
      const answer = a => { st.pending = null; say('answer', a); resolve(a); };
      st.pending = answer;
      if (p.answer !== 'manual') setTimeout(() => answer(p.answer || 'allow'), p.delayMs || 0);
    });
  }
  const pick = (list, c) => {
    if (!c) return null;
    const want = typeof c === 'object' ? c.deviceId : undefined;
    const exact = want && typeof want === 'object' ? want.exact : undefined, ideal = want && typeof want === 'object' ? want.ideal : want;
    if (exact) return list.find(d => d.deviceId === exact) || 'overconstrained';
    return list.find(d => d.deviceId === ideal) || list[0] || null;
  };
  md.getUserMedia = async (c = {}) => {
    say('getUserMedia', JSON.stringify({ audio: !!c.audio, video: !!c.video }));
    const kinds = [c.video && 'camera', c.audio && 'microphone'].filter(Boolean);
    if (!kinds.length) throw new TypeError('At least one of audio and video must be requested');
    if (kinds.some(k => perm[k] === 'denied')) { say('refused', 'denied before'); throw new DOMException('Permission denied', 'NotAllowedError'); }
    const need = kinds.filter(k => perm[k] === 'prompt');
    if (need.length) {
      const a = await ask(need);
      if (a === 'deny') { for (const k of need) setPerm(k, 'denied'); throw new DOMException('Permission denied', 'NotAllowedError'); }
      if (a === 'dismiss') throw new DOMException('Permission dismissed', 'NotAllowedError');
      for (const k of need) setPerm(k, 'granted');
      // Chrome: once allowed, device ids and labels become visible, and a devicechange says so.
      setTimeout(fire, 50);
    }
    const tracks = [];
    if (c.video) {
      const cam = pick(cams, c.video);
      if (cam === 'overconstrained') throw new DOMException('Requested device not found', 'OverconstrainedError');
      if (!cam) throw new DOMException('Requested device not found', 'NotFoundError');
      if (st.busy || cam.busy) { say('refused', 'camera busy'); throw new DOMException('Could not start video source', 'NotReadableError'); }
      tracks.push(cameraTrack(cam, c.video));
    }
    if (c.audio) {
      const mic = pick(mics, c.audio);
      if (mic === 'overconstrained') throw new DOMException('Requested device not found', 'OverconstrainedError');
      if (!mic) { tracks.forEach(t => t.stop()); throw new DOMException('Requested device not found', 'NotFoundError'); }
      tracks.push(micTrack(mic));
    }
    say('granted', tracks.map(t => t.kind + ':' + t.label).join(','));
    return new MediaStream(tracks);
  };
  md.enumerateDevices = async () => {
    const out = [];
    const entry = (kind, d, shown) => ({ kind, deviceId: shown ? d.deviceId : '', groupId: shown ? d.groupId : '', label: shown ? d.label : '', toJSON() { return { kind, deviceId: this.deviceId, label: this.label }; } });
    // Before permission, Chrome lists one entry per kind present, with no id and no label.
    if (perm.microphone === 'granted') mics.forEach(m => out.push(entry('audioinput', m, true))); else if (mics.length) out.push(entry('audioinput', mics[0], false));
    if (perm.camera === 'granted') cams.forEach(c => out.push(entry('videoinput', c, true))); else if (cams.length) out.push(entry('videoinput', cams[0], false));
    out.push(entry('audiooutput', { deviceId: 'default', groupId: 'out', label: 'Simulated speakers' }, perm.microphone === 'granted'));
    return out;
  };
  if (navigator.permissions) {
    const query = navigator.permissions.query.bind(navigator.permissions);
    navigator.permissions.query = async d => {
      const name = d && d.name;
      if (name !== 'camera' && name !== 'microphone') return query(d);
      const s = new EventTarget();
      Object.defineProperty(s, 'state', { get: () => perm[name] });
      Object.defineProperty(s, 'name', { value: name });
      s.onchange = null; s.addEventListener('change', e => s.onchange?.(e));
      statuses[name].add(s);
      return s;
    };
  }

  // ── faults ──
  let vis = 'visible';
  Object.defineProperty(document, 'visibilityState', { get: () => vis, configurable: true });
  Object.defineProperty(document, 'hidden', { get: () => vis === 'hidden', configurable: true });
  window.__sim = {
    log, perm, cams, mics,
    answer(a = 'allow') { st.pending?.(a); },
    unplug(label) { const i = cams.findIndex(c => !label || c.label === label); if (i < 0) return; const [cam] = cams.splice(i, 1); say('unplug', cam.label); for (const e of [...live]) if (e.cam === cam) endTrack(e); fire(); },
    plug(cam) { const c = { colour, ...cam, deviceId: id('cam:' + cam.label + (o.name || '')), groupId: id('g:' + cam.label) }; if (cam.default) cams.unshift(c); else cams.push(c); say('plug', c.label); fire(); },
    setBlack(on = true, label) { for (const c of cams) if (!label || c.label === label) c.black = on; say('black', String(on)); },
    setFrozen(on = true) { for (const c of cams) c.frozen = on; say('frozen', String(on)); },
    setBusy(on = true) { st.busy = on; say('busy', String(on)); },
    async background(ms = 5000) { vis = 'hidden'; say('background'); document.dispatchEvent(new Event('visibilitychange')); await new Promise(r => setTimeout(r, ms)); vis = 'visible'; say('foreground'); document.dispatchEvent(new Event('visibilitychange')); },
    revoke() { setPerm('camera', 'denied'); setPerm('microphone', 'denied'); for (const e of [...live]) endTrack(e); },
    liveTracks: () => live.size,
  };
}

/**
 * Which seat's picture a tile shows now: the seat colour nearest to the middle of the frame (or "black", or null when
 * there is no picture). `name` is the seat's name as written on its tile.
 */
async function tileColour(page, name) {
  return page.evaluate(({ name, COLOURS }) => {
    const s = [...document.querySelectorAll('.seat')].find(x => x.querySelector('.seat-name')?.textContent === name);
    const el = s?.querySelector('.seat-video video');
    if (!el || !el.videoWidth || el.closest('.seat-video')?.dataset.video !== 'live') return null;
    const c = document.createElement('canvas'); c.width = 16; c.height = 12;
    const g = c.getContext('2d'); g.drawImage(el, 0, 0, 16, 12);
    // The middle rows: under the name and clock, above the moving band.
    const d = g.getImageData(0, 5, 16, 3).data;
    let r = 0, gr = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; gr += d[i + 1]; b += d[i + 2]; n++; }
    r /= n; gr /= n; b /= n;
    if (r + gr + b < 30) return 'black';
    const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
    let best = null, dist = Infinity;
    for (const col of COLOURS) { const [R, G, B] = hex(col); const dd = (R - r) ** 2 + (G - gr) ** 2 + (B - b) ** 2; if (dd < dist) { dist = dd; best = col; } }
    return dist < 60 ** 2 * 3 ? best : `other(${Math.round(r)},${Math.round(gr)},${Math.round(b)})`;
  }, { name, COLOURS });
}

module.exports = { simulate, tileColour, COLOURS };

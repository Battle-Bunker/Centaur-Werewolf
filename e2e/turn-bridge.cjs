/**
 * A test aid for sandboxes with no UDP whose HTTPS egress breaks a browser's TURN-over-TLS (the gateway re-terminates
 * the browser's TLS and then expects HTTP, so the TURN server never hears the request).
 *
 * It listens on 127.0.0.1 for plain TURN-over-TCP and carries each connection, inside TLS it opens itself and verifies
 * against the system's CA bundle, to LiveKit's real TURN server on 443, through HTTPS_PROXY if one is set. `initScript`
 * points the test browser's ICE servers at it (same TURN username and credential, which LiveKit issued; relay only).
 * The app, the LiveKit project, the signalling and the media are the real ones; only the first hop of the media path
 * differs from an ordinary network, where none of this is needed.
 */
const net = require('net'), tls = require('tls'), fs = require('fs');

function start({ turnHost, proxy = process.env.HTTPS_PROXY, log = () => {} }) {
  const ca = process.env.SSL_CERT_FILE && fs.existsSync(process.env.SSL_CERT_FILE) ? fs.readFileSync(process.env.SSL_CERT_FILE) : undefined;
  // `net.dead = true` makes the bridge a dead network: nothing is closed, nothing more is carried, nothing new is answered.
  const state = { dead: false }, pairs = new Set();
  const server = net.createServer(client => {
    if (state.dead) { client.on('error', () => {}); return; }
    client.pause();
    const fail = why => { log('bridge: ' + why); client.destroy(); };
    const secure = raw => {
      const s = tls.connect({ socket: raw, servername: turnHost, ca }, () => { const pair = { client, s }; pairs.add(pair); client.on('close', () => pairs.delete(pair)); client.pipe(s); s.pipe(client); client.resume(); });
      s.on('error', e => fail('TLS to the TURN server failed: ' + e.code)); s.on('close', () => client.destroy()); client.on('close', () => s.destroy()); client.on('error', () => s.destroy());
    };
    if (!proxy) return secure(net.connect(443, turnHost));
    const px = new URL(proxy);
    const raw = net.connect(+px.port, px.hostname, () => raw.write(`CONNECT ${turnHost}:443 HTTP/1.1\r\nHost: ${turnHost}:443\r\n\r\n`));
    raw.once('data', d => { const line = d.toString('latin1').split('\r\n')[0]; if (!/ 200 /.test(line)) return fail(`the proxy refused CONNECT ${turnHost.replace(/^[^.]+/, '<project>')}:443: ${line}`); secure(raw); });
    raw.on('error', e => fail('proxy unreachable: ' + e.code));
  });
  return new Promise(ok => server.listen(0, '127.0.0.1', () => ok({ port: server.address().port, close: () => server.close(), setDead(dead) { state.dead = dead; for (const { client, s } of pairs) { if (dead) { client.unpipe(s); s.unpipe(client); client.pause(); s.pause(); client.on('data', () => {}); } else { client.destroy(); s.destroy(); } } } })));
}

/** Runs in the page before anything else: every RTCPeerConnection uses the bridge as its only ICE server. */
function initScript(port) {
  const Native = window.RTCPeerConnection;
  const via = cfg => {
    if (!cfg || !cfg.iceServers || !cfg.iceServers.length) return cfg;
    const withCred = cfg.iceServers.find(s => s.credential) || cfg.iceServers[0];
    return { ...cfg, iceTransportPolicy: 'relay', iceServers: [{ urls: [`turn:127.0.0.1:${port}?transport=tcp`], username: withCred.username, credential: withCred.credential }] };
  };
  const Patched = function (cfg, ...rest) {
    const pc = new Native(via(cfg), ...rest);
    const set = pc.setConfiguration.bind(pc);
    pc.setConfiguration = c => set(via(c));
    return pc;
  };
  Patched.prototype = Native.prototype;
  Patched.generateCertificate = Native.generateCertificate.bind(Native);
  window.RTCPeerConnection = Patched;
}
module.exports = { start, initScript };

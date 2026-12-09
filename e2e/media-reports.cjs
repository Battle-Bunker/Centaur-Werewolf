/**
 * What every browser said about the video call (table `mediaReports`, sent by src/app/mediaDiag.ts), as a readable
 * summary: one block per join, newest first. For after a play-test.
 *
 *   node e2e/media-reports.cjs                         the local backend, the last 30 joins
 *   CONVEX_DEPLOY_KEY='dev:…' node e2e/media-reports.cjs --since 2026-12-01T07:00 --limit 200   the dev deployment
 *   … --events                                         also each join's event log
 */
const { execFileSync } = require('child_process');
const path = require('path');
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i < 0 ? d : argv[i + 1]; };
const limit = +opt('limit', 30), since = opt('since') ? Date.parse(opt('since')) : 0, events = argv.includes('--events');

const out = execFileSync('npx', ['convex', 'data', 'mediaReports', '--limit', String(limit), '--format', 'jsonLines'], { cwd: path.resolve(__dirname, '..'), encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
const rows = out.trim().split('\n').filter(l => l.startsWith('{')).map(l => JSON.parse(l)).filter(r => r.at >= since).sort((a, b) => b.at - a.at);
const t = ms => new Date(ms).toISOString().replace('T', ' ').slice(0, 19);
for (const r of rows) {
  let rep = {};
  try { rep = JSON.parse(r.report); } catch {}
  const ua = rep.ua ?? '', browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '?';
  const os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : '?';
  console.log(`\n${r.summary}`);
  console.log(`  ${t(rep.startedAt ?? r.at)} → ${t(r.at)}  room ${r.room}  ${browser} on ${os}  status=${rep.status} connection=${rep.connection ?? '-'}`);
  console.log(`  path: publish ${fmtPath(rep.publisher)}, receive ${fmtPath(rep.subscriber)}`);
  if (rep.outbound) console.log(`  sending: ${rep.outbound.w}x${rep.outbound.h} ${rep.outbound.fps ?? '?'} fps ${rep.outbound.kbps ?? '?'} kbps${rep.outbound.limited ? ' limited by ' + rep.outbound.limited : ''}`);
  for (const [id, v] of Object.entries(rep.inbound ?? {})) console.log(`  receiving ${id}: ${v.frames} frames ${v.w ?? '?'}x${v.h ?? '?'} ${v.fps ?? '?'} fps ${v.kbps ?? '?'} kbps freezes=${v.freezes ?? 0}`);
  const me = rep.tiles?.me;
  if (me) console.log(`  own camera: brightness ${me.lum ?? '?'}${me.blackSinceMs !== undefined ? ' (BLACK)' : ''}`);
  if (events) for (const e of rep.events ?? []) console.log(`    ${(e.t / 1000).toFixed(1).padStart(7)}s ${e.k} ${e.d ?? ''}`);
}
if (!rows.length) console.log('No reports.');
function fmtPath(p) { return !p ? '-' : p.local ? `${p.local} → ${p.remote} (${p.rttMs ?? '?'} ms)` : p.state; }

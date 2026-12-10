// Local replica of the sealed gate's seven rows (from the kit's RULES.txt and
// reference/gate.json). Not the scorer itself — the scorer runs on make.fun's
// server — but the same checks, so a PASS here means the entry's /output is
// shaped the way the gate requires.
//
// Usage: node scripts/check-local.mjs [output-dir]
// (default: out/ — the starter's run command writes there.)
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from '../vendor/makefun-board.ts';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..');
const OUT = process.argv[2] ?? join(repo, 'out');
const SNAP_PATH = process.env.SNAPSHOT_JSON ?? join(repo, '..', 'token-radar-01-kit', 'input', 'snapshot.json');
const SNAP = JSON.parse(readFileSync(SNAP_PATH, 'utf8'));
const fail = [];
const pass = [];
const check = (name, ok, detail = '') => (ok ? pass : fail).push(`${name}${detail ? ` — ${detail}` : ''}`);

// 1. dashboard_files
{
  const files = [];
  const walk = (d, rel = '') => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (e.name.startsWith('.')) { fail.push(`dashboard_files — dot-directory ${p}`); return; }
        walk(join(d, e.name), p);
      } else if (e.isFile()) files.push(p);
    }
  };
  walk(join(OUT, 'dashboard'));
  const totalBytes = files.reduce((n, f) => n + statSync(join(OUT, 'dashboard', f)).size, 0);
  const badName = files.find((f) => !/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(f.split('/').pop()));
  const hasHtml = files.includes('index.html');
  const hasCss = files.some((f) => f.endsWith('.css'));
  const hasJs = files.some((f) => f.endsWith('.js'));
  let netRef = null;
  for (const f of files) {
    const text = readFileSync(join(OUT, 'dashboard', f), 'utf8');
    if (f.endsWith('.html') && /(?:href|src|action)\s*=\s*["']https?:/i.test(text)) { netRef = f; break; }
    if (f.endsWith('.html')) {
      const style = text.match(/<style[^>]*>([\s\S]*?)<\/style>/gi) || [];
      if (style.some((s) => /https?:\/\//.test(s))) { netRef = f; break; }
    }
    if (f.endsWith('.css') && /https?:\/\//.test(text)) { netRef = f; break; }
    if ((f.endsWith('.js') || f.endsWith('.mjs')) && /(?:from\s+["']https?:|import\(\s*["']https?:|require\(\s*["']https?:)/i.test(text)) { netRef = f; break; }
  }
  check('dashboard_files', hasHtml && hasCss && hasJs && files.length <= 400 && totalBytes <= 4_194_304 && !badName && !netRef,
    `${files.length} files, ${totalBytes} bytes, index.html=${hasHtml} css=${hasCss} js=${hasJs} badName=${badName ?? 'none'} netRef=${netRef ?? 'none'}`);
}

// 2. board_file
let board;
{
  const raw = readFileSync(join(OUT, 'board.json'), 'utf8');
  const parsed = JSON.parse(raw);
  const rows = Array.isArray(parsed) ? parsed : parsed.rows;
  board = rows;
  const slugs = new Set(SNAP.protocols.map((p) => p.slug));
  const bad = rows.filter((r) => !slugs.has(r.slug) || typeof r.name !== 'string' || !r.name || !Number.isSafeInteger(r.rank) || r.rank <= 0 || !Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 100_000_000_000_000 || !Array.isArray(r.farm_steps));
  const allSame = rows.length >= 2 && rows.every((r) => r.implied_value_usd === rows[0].implied_value_usd);
  check('board_file', rows.length >= 100 && rows.length <= 4000 && raw.length <= 8 * 1024 * 1024 && bad.length === 0 && !allSame,
    `${rows.length} rows, ${raw.length} bytes, bad=${bad.length}, allSame=${allSame}`);
}

// 3. sorted_by_value
{
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  const ranksOk = ranks.every((v, i) => v === i + 1);
  const sorted = board.every((r, i) => i === 0 || r.implied_value_usd <= board[i - 1].implied_value_usd);
  const allSame = board.length >= 2 && board.every((r) => r.implied_value_usd === board[0].implied_value_usd);
  check('sorted_by_value', ranksOk && sorted && !allSame, `ranks 1..${board.length} ok=${ranksOk}, non-increasing=${sorted}`);
}

// 4. coverage
{
  const have = new Set(board.map((r) => r.slug));
  const missing = SNAP.watchlist.filter((s) => !have.has(s));
  check('coverage', missing.length === 0, `watchlist ${SNAP.watchlist.length}, missing ${missing.length}`);
}

// 5. farm_steps
{
  const bad = [];
  for (const r of board) {
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) bad.push(`${r.slug}: ${r.farm_steps.length} steps`);
    for (const s of r.farm_steps) {
      const t = s.trim();
      if (t.length < 20 || t.length > 600) bad.push(`${r.slug}: step ${t.length} chars`);
    }
  }
  check('farm_steps', bad.length === 0, bad.slice(0, 3).join('; ') || `${board.length} rows x ${board[0].farm_steps.length} steps, all 20..600 chars`);
}

// 6. screenshots
{
  const names = readdirSync(join(OUT, 'screenshots')).filter((n) => !n.startsWith('.')).sort();
  const info = [];
  let ok = names.length >= 3 && names.length <= 4;
  for (const n of names) {
    const buf = readFileSync(join(OUT, 'screenshots', n));
    const isPng = buf[0] === 0x89 && buf[1] === 0x50;
    const isJpeg = buf[0] === 0xff && buf[1] === 0xd8;
    let w = 0; let h = 0;
    if (isPng) { w = buf.readUInt32BE(16); h = buf.readUInt32BE(20); }
    if (isJpeg) {
      let off = 2;
      while (off < buf.length - 1) {
        if (buf[off] !== 0xff) { off++; continue; }
        const marker = buf[off + 1];
        if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
          h = buf.readUInt16BE(off + 5); w = buf.readUInt16BE(off + 7); break;
        }
        off += 2 + buf.readUInt16BE(off + 2);
      }
    }
    const long = Math.max(w, h); const short = Math.min(w, h);
    info.push(`${n} ${buf.length}B ${w}x${h}`);
    if (!(isPng || isJpeg) || buf.length > 524_288 || long > 1440 || short < 800) ok = false;
  }
  check('screenshots', ok, info.join(' | '));
}

// 7. dossier_matches
{
  const rebuilt = buildDossier(OUT, { text_max_bytes: 65536, screenshots: { max: 4, max_bytes: 524288 }, dashboard: { max_files: 400, max_bytes: 4194304 } });
  const stored = readFileSync(join(OUT, 'dossier.json'));
  const dossier = JSON.parse(stored.toString('utf8'));
  const textBytes = Buffer.byteLength(dossier.text, 'utf8');
  check('dossier_matches', Buffer.from(rebuilt).equals(stored) && stored.length <= 1_572_864,
    `dossier ${stored.length} bytes, text ${textBytes} bytes (cap 65536), images ${dossier.images.length}, byte-identical=${Buffer.from(rebuilt).equals(stored)}`);
  const dashText = ['index.html', 'app.css', 'app.js'].reduce((n, f) => n + statSync(join(OUT, 'dashboard', f)).size, 0);
  check('dashboard_source_under_64k', dashText <= 65536, `${dashText} bytes total, so the dossier shows every dashboard file whole`);
  check('dossier_text_whole', !/left out/.test(dossier.text), /left out/.test(dossier.text) ? 'some source was cut from the dossier text' : 'no file cut; judge reads the whole dashboard source');
}

console.log(`\nPASS (${pass.length}):\n- ${pass.join('\n- ')}`);
if (fail.length > 0) { console.log(`\nFAIL (${fail.length}):\n- ${fail.join('\n- ')}`); process.exit(1); }
console.log('\nAll seven gate rows pass locally.');

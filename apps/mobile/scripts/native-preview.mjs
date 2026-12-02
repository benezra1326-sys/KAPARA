#!/usr/bin/env node
/**
 * Native preview for Expo Go, with no Expo account and no computer left running.
 *
 * Expo Go opens any address that answers with an Expo manifest. This script
 * turns `expo export --platform ios` into:
 *   <out>/files/   the JavaScript bundle and every asset, laid out at the paths
 *                  the app asks for (pushed to GitHub, served through jsDelivr);
 *   <out>/site/    the small Vercel site: the manifest (/app), a landing page
 *                  with the « Ouvrir dans Expo Go » button, and the rewrites
 *                  that send everything else to jsDelivr.
 *
 * Usage (from apps/mobile, after the export):
 *   node scripts/native-preview.mjs --export <dir> --out <dir> --host <name>.vercel.app [--cdn <url>]
 * Run once without --cdn to get files/, commit it, then again with
 * --cdn https://cdn.jsdelivr.net/gh/<owner>/<repo>@<commit>/<path to files> to write site/.
 * Full steps: docs/tester-sur-telephone.md.
 */
import { cpSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const arg = (k) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; };
const exp = arg('export'); const out = arg('out'); const host = arg('host'); const cdn = arg('cdn');
if (!exp || !out || !host) { console.error('Usage: --export <dir> --out <dir> --host <host> [--cdn <url>]'); process.exit(1); }

const meta = JSON.parse(readFileSync(join(exp, 'metadata.json'), 'utf8'));
const bundle = meta.fileMetadata.ios.bundle;
const files = join(out, 'files');

// 1. Bundle + assets at the URLs expo-asset builds: origin + httpServerLocation + /name@scale.type
rmSync(files, { recursive: true, force: true });
mkdirSync(files, { recursive: true });
cpSync(join(exp, bundle), join(files, 'bundle.js'));
let n = 0;
// Read the locations from the bundle itself: they can differ from assetmap.json.
const src = readFileSync(join(exp, bundle), 'utf8');
const re = /httpServerLocation:"([^"]*)"[^}]*?scales:\[([^\]]*)\][^}]*?name:"([^"]*)",type:"([^"]*)",fileHashes:\[([^\]]*)\]/g;
for (const m of src.matchAll(re)) {
  const [, loc, scalesRaw, name0, type] = m;
  const scales = scalesRaw.split(',').map(Number);
  const hashes = [...m[5].matchAll(/"([0-9a-f]+)"/g)].map((h) => h[1]);
  const base = new URL(loc + '/', 'https://x').pathname; // resolves "/assets/../../x"
  scales.forEach((scale, i) => {
    const hash = hashes[i] ?? hashes[0];
    const name = `${name0}${scale === 1 ? '' : `@${scale}x`}${type ? `.${type}` : ''}`;
    const dest = join(files, base, name);
    if (existsSync(dest)) return;
    mkdirSync(dirname(dest), { recursive: true });
    cpSync(join(exp, 'assets', hash), dest);
    n++;
  });
}
if (!n) throw new Error('No asset found in the bundle');
console.log(`files/: bundle + ${n} asset files`);
if (!cdn) process.exit(0);

// 2. The Expo manifest Expo Go reads (same shape as `expo start` serves, unsigned).
const cfg = JSON.parse(execFileSync('npx', ['expo', 'config', '--json', '--type', 'public'], { encoding: 'utf8' }));
delete cfg._internal; delete cfg.plugins;
const origin = `https://${host}`;
const manifest = {
  id: randomUUID(),
  createdAt: new Date().toISOString(),
  runtimeVersion: `exposdk:${cfg.sdkVersion}`,
  launchAsset: { key: 'bundle', contentType: 'application/javascript', url: `${origin}/bundle.js` },
  assets: [],
  metadata: {},
  extra: {
    expoClient: { ...cfg, hostUri: host },
    // Assets resolve against the bundle's origin (this site), which forwards them to the CDN.
    expoGo: { debuggerHost: host, developer: { tool: 'expo-cli', projectRoot: '/' }, packagerOpts: { dev: false }, mainModuleName: 'index' },
    scopeKey: `@anonymous/${cfg.slug}-preview`,
  },
};
const site = join(out, 'site');
rmSync(site, { recursive: true, force: true });
mkdirSync(site, { recursive: true });
writeFileSync(join(site, 'manifest.json'), JSON.stringify(manifest));
const link = `exps://${host}/app`;
writeFileSync(join(site, 'index.html'), `<!doctype html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${cfg.name} sur iPhone</title>
<style>body{margin:0;font:17px/1.5 -apple-system,system-ui,sans-serif;background:#FBF7F0;color:#2A1018;display:flex;min-height:100vh;align-items:center;justify-content:center}
main{max-width:420px;padding:32px 24px;text-align:center}.logo{width:88px;height:88px;border-radius:22px;background:#7A1E36;color:#FBF7F0;font:300 54px/88px Georgia,serif;margin:0 auto 20px}
a.b{display:block;background:#7A1E36;color:#fff;text-decoration:none;padding:16px;border-radius:14px;font-weight:600;margin:24px 0 12px}
ol{text-align:left;padding-left:20px}small{color:#6b5560}</style></head><body><main>
<div class="logo">Z</div><h1>${cfg.name}, l’app native</h1>
<ol><li>Installez <a href="https://apps.apple.com/app/expo-go/id982107779">Expo Go</a> (gratuit, App Store).</li><li>Revenez ici et touchez le bouton.</li></ol>
<a class="b" href="${link}">Ouvrir ${cfg.name} dans Expo Go</a>
<small>Aperçu de test. Les appels vidéo réels arriveront avec la version TestFlight.</small></main></body></html>`);
const json = { 'Content-Type': 'application/json' };
writeFileSync(join(site, 'vercel.json'), JSON.stringify({
  rewrites: [
    { source: '/app', destination: '/manifest.json' },
    { source: '/', destination: '/index.html' },
    { source: '/:path*', destination: `${cdn}/:path*` },
  ],
  headers: [
    { source: '/app', headers: Object.entries({ ...json, 'expo-protocol-version': '0', 'expo-sfv-version': '0', 'Cache-Control': 'no-cache' }).map(([key, value]) => ({ key, value })) },
    { source: '/manifest.json', headers: Object.entries({ ...json, 'expo-protocol-version': '0', 'expo-sfv-version': '0', 'Cache-Control': 'no-cache' }).map(([key, value]) => ({ key, value })) },
  ],
}, null, 2));
console.log(`site/: open ${link} (landing page https://${host})`);

/*
 * Testeur automatique ZIV : parcourt l'app comme un membre, sur un iPhone simulé,
 * en clair puis en sombre, et signale ce qui casse (erreurs, textes suspects,
 * débordements, écrans qui se chevauchent). Captures dans e2e/captures/.
 *
 *   # 1. Construire l'aperçu démo (rien ne sort de l'appareil)
 *   cd apps/mobile && EXPO_PUBLIC_BACKEND=demo EXPO_PUBLIC_APP_ENV=preview npx expo export --platform web --output-dir ../../dist-demo
 *   # 2. Lancer les testeurs (Playwright doit être installé : npx playwright install chromium)
 *   node e2e/parcours.cjs ../../dist-demo          # dossier exporté, servi localement
 *   ZIV_URL=https://exemple.app node e2e/parcours.cjs   # ou une URL déjà en ligne
 *   ZIV_DEVICE="iPhone SE" node e2e/parcours.cjs ../../dist-demo
 *
 * Code de sortie 1 si un problème est trouvé.
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
let pw;
try { pw = require('playwright'); } catch { console.error('Playwright manquant : npm i -D playwright && npx playwright install chromium'); process.exit(2); }
const { chromium, devices } = pw;

const OUT = path.join(__dirname, 'captures');
const DEVICE = process.env.ZIV_DEVICE || 'iPhone 13';
const problems = [];
const note = (where, what) => { problems.push(`${where} : ${what}`); console.log(`  ✗ ${where} : ${what}`); };

function serve(dir) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.ttf': 'font/ttf', '.json': 'application/json' };
  return new Promise((ok) => {
    const s = http.createServer((q, r) => {
      let f = path.join(dir, decodeURIComponent(q.url.split('?')[0]));
      if (!f.startsWith(path.resolve(dir)) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(dir, 'index.html');
      r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' });
      fs.createReadStream(f).pipe(r);
    }).listen(0, () => ok({ url: `http://localhost:${s.address().port}`, close: () => s.close() }));
  });
}

async function run(base, scheme) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices[DEVICE], locale: 'fr-FR' });
  if (scheme === 'dark') await ctx.addInitScript(() => { try { localStorage.setItem('ziv.appearance', 'dark'); } catch {} });
  const p = await ctx.newPage();
  let last = '';
  try { await steps(); } catch (e) {
    await p.screenshot({ path: path.join(OUT, `${scheme}-BLOQUE.png`) }).catch(() => {});
    throw new Error(`à « ${last} » (${p.url().replace(base, '') || '/'}) : ${e.message.split('\n')[0]}`);
  } finally { await browser.close(); }
  async function steps() {
  p.on('pageerror', (e) => note(p.url(), `erreur JavaScript ${e.message.slice(0, 160)}`));
  const T = (t) => p.getByText(t, { exact: true }).locator('visible=true').last();
  // Les écrans précédents restent montés sous l'écran courant : on essaie du plus récent au plus ancien.
  const click = async (t) => {
    last = t;
    const all = p.getByText(t, { exact: true }).locator('visible=true');
    const n = await all.count();
    for (let i = n - 1; i >= 0; i--) {
      try { await all.nth(i).click({ timeout: 3000 }); await p.waitForTimeout(900); return; } catch { /* masqué : suivant */ }
    }
    await T(t).click(); await p.waitForTimeout(900);
  };
  const shot = (n) => p.screenshot({ path: path.join(OUT, `${scheme}-${n}.png`) });
  const check = async (name) => {
    await p.waitForTimeout(1200);
    const txt = await p.innerText('body');
    for (const re of [/\bundefined\b/, /\bNaN\b/, /\[object /, /\b(de|que) [AEIOUÉÈ][a-zé]+ /]) { const m = txt.match(re); if (m) note(name, `texte suspect « ${m[0].trim()} »`); }
    const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (over > 2) note(name, `débordement horizontal de ${over}px`);
    await shot(name);
  };
  // Boutons ou textes posés les uns sur les autres dans l'écran d'appel.
  const overlaps = async (name) => {
    const n = await p.evaluate(() => {
      const els = [...document.querySelectorAll('[dir=auto]')].filter((e) => e.childElementCount === 0 && e.innerText.trim() && e.getBoundingClientRect().width > 0);
      const r = els.map((e) => e.getBoundingClientRect());
      let hits = 0;
      for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) {
        const a = r[i], b = r[j];
        if (a.left < b.right - 2 && b.left < a.right - 2 && a.top < b.bottom - 2 && b.top < a.bottom - 2 && !els[i].contains(els[j]) && !els[j].contains(els[i])) hits++;
      }
      return hits;
    });
    if (n) note(name, `${n} textes se chevauchent`);
  };

  console.log(`\n${DEVICE}, ${scheme === 'dark' ? 'sombre' : 'clair'}`);
  await p.goto(base); await p.waitForTimeout(2500); await check('accueil');
  // Inscription par email (démo : pas de code envoyé).
  await click('Créer mon profil'); await click('Continuer avec l’adresse email');
  await p.getByPlaceholder('prenom@exemple.fr').fill('testeur@exemple.fr'); await click('Continuer');
  const ins = p.locator('input:visible');
  await ins.nth(0).fill('Testeur'); await ins.nth(1).fill('12'); await ins.nth(2).fill('05'); await ins.nth(3).fill('1994');
  // « Je suis » (premier) puis « Je recherche » (dernier).
  await p.getByText('Un homme', { exact: true }).locator('visible=true').first().click(); await T('Une femme').click();
  // Conditions et règles : sans la case cochée, on ne passe pas.
  await click('Continuer');
  if (!(await p.getByText('Cochez cette case pour continuer.').count())) note('inscription-essentiel', 'les conditions ne sont pas exigées');
  await p.getByRole('checkbox', { name: /conditions d’utilisation/ }).click(); await p.waitForTimeout(300);
  await check('inscription-essentiel'); await click('Continuer');
  await check('inscription-photos'); await click('Continuer');
  await click('Répondre maintenant'); await click('Traditionaliste'); await click('Continuer');
  for (let i = 0; i < 4; i++) await click('Passer cette question');
  await click('Continuer'); await click('J’accepte'); await check('inscription-vie-juive');
  await click('Ajouter une question'); await click('Mon dimanche parfait');
  await p.locator('textarea:visible, input:visible').last().fill('Marché le matin, long déjeuner ensuite.'); await click('Enregistrer');
  await click('Continuer'); await check('inscription-fin'); await click('Découvrir ma sélection');
  // Pour toi.
  await check('pour-toi');
  // « Récit » : toucher à droite = page suivante (photo et réponse), rien ne défile tout seul.
  last = 'page suivante du récit';
  const vw = p.viewportSize();
  await p.mouse.click(vw.width * 0.8, vw.height * 0.45); await p.waitForTimeout(700); await check('pour-toi-page-2');
  await p.mouse.click(vw.width * 0.15, vw.height * 0.45); await p.waitForTimeout(500);
  // Glisser à moitié puis lâcher : la carte suit le doigt, montre « Pas pour moi », puis revient.
  last = 'glisser la carte';
  await p.mouse.move(vw.width * 0.6, vw.height * 0.45); await p.mouse.down();
  for (let k = 1; k <= 8; k++) { await p.mouse.move(vw.width * 0.6 - k * 12, vw.height * 0.45); await p.waitForTimeout(30); }
  await shot('pour-toi-glisser'); await p.mouse.up(); await p.waitForTimeout(900);
  // Aimer en un toucher (bouton cœur), puis « Ajouter un mot ? » facultatif.
  last = 'bouton J’aime';
  await p.getByRole('button', { name: /^J’aime / }).first().click();
  await p.waitForTimeout(250); await shot('pour-toi-coeur');
  await T('Ajouter un mot ?').waitFor({ timeout: 6000 }); await check('pour-toi-aime');
  await click('Ajouter un mot ?');
  await p.locator('textarea:visible').last().fill('Superbe lumière sur cette photo.'); await check('pour-toi-un-mot');
  await click('Envoyer mon mot'); await T('Votre mot est parti avec votre j’aime.').waitFor({ timeout: 6000 }); await check('pour-toi-mot-envoye');
  // Aimer en faisant glisser la carte vers la droite, d'un geste franc.
  last = 'glisser pour aimer';
  await p.goto(`${base}/`); await p.waitForTimeout(1500);
  await p.mouse.move(vw.width * 0.3, vw.height * 0.45); await p.mouse.down();
  for (let k = 1; k <= 10; k++) { await p.mouse.move(vw.width * 0.3 + k * 26, vw.height * 0.45); await p.waitForTimeout(12); }
  await p.mouse.up();
  await T('Ajouter un mot ?').waitFor({ timeout: 6000 }); await check('pour-toi-glisse-aime');
  await p.goto(`${base}/`); await p.waitForTimeout(1500);
  last = 'Pas pour moi'; await p.getByRole('button', { name: 'Pas pour moi' }).first().click(); await p.waitForTimeout(1200); await check('pour-toi-pas-pour-moi');
  // Onglets.
  for (const [tab, name] of [['Croisés', 'croises'], ['Live', 'live'], ['Messages', 'messages'], ['Moi', 'moi']]) {
    await p.getByRole('tab', { name: tab }).or(T(tab)).first().click(); await check(name);
  }
  // Live : activer, aimer, appel entrant puis en cours.
  await p.goto(`${base}/live`); await p.waitForTimeout(1500); await click('Activer Live'); await check('live-actif');
  await p.getByLabel('Simuler un appel entrant').click(); await p.waitForTimeout(1500); await check('appel-entrant'); await overlaps('appel-entrant');
  await click('Audio seul'); await p.waitForTimeout(2000); await check('appel-en-cours'); await overlaps('appel-en-cours');
  await p.getByLabel('Raccrocher').click(); await p.waitForTimeout(1500);
  // Aimer = appeler (la personne fictive peut décrocher toute seule : l'écran d'appel s'ouvre alors).
  await p.goto(`${base}/live`); await p.waitForTimeout(1500); await click('Activer Live');
  await p.getByLabel(/^J’aime : /).click(); await check('live-jaime');
  // Messages.
  await p.goto(`${base}/messages`); await check('messages-liste');
  // Menu d'une conversation : sur le web aussi, Signaler et Bloquer doivent s'afficher.
  await click('Léa'); await p.getByLabel('Options de la conversation').click(); await p.waitForTimeout(800);
  if (!(await p.getByText('Signaler Léa', { exact: true }).locator('visible=true').count())) note('conversation', 'le menu (Signaler, Bloquer) ne s’affiche pas');
  await check('conversation-menu'); await click('Annuler');
  // Abonnements et autres pages.
  for (const u of ['/premium', '/roses', '/likes', '/preferences', '/introductions', '/settings/privacy', '/settings/shabbat', '/settings/live', '/profile/edit', '/profile/preview']) {
    await p.goto(base + u); await check(u.slice(1).replace(/\//g, '-'));
  }
  // Likes en gratuit : un à la fois ; « Pas pour moi » fait passer au suivant.
  await p.goto(`${base}/likes`); await p.waitForTimeout(1500);
  if (!(await p.getByText(/vous attend/).count())) note('likes', 'en gratuit, les likes ne sont pas proposés un par un');
  const rows = p.getByRole('button', { name: /^[A-ZÉ][a-zéèï]+$|^[A-ZÉ][a-zéèï]+\. / });
  const before = await rows.count();
  await rows.last().click(); await p.waitForTimeout(1500);
  await click('Pas pour moi'); await p.waitForTimeout(1500);
  if (!p.url().includes('/likes')) note('likes', `« Pas pour moi » ne revient pas à la liste (${p.url()})`);
  await check('likes-apres-pas-pour-moi');
  // Aimer en retour quelqu'un qui vous a aimé : l'écran « C'est réciproque ».
  await p.goto(`${base}/profile/demo-judith`); await p.waitForTimeout(1500); // Judith vous a aimé (démo)
  await p.getByRole('button', { name: 'Aimer cette photo' }).first().click();
  await T('C’est réciproque').waitFor({ timeout: 6000 }).catch(() => note('match', 'pas d’écran « C’est réciproque » après un like réciproque'));
  await check('match'); await click('Plus tard').catch(() => {});
  // Prendre Plus (démo) puis regarder une autre ville.
  await p.goto(`${base}/premium`); await p.waitForTimeout(1200); await click('1 semaine');
  await p.getByText(/^Choisir Plus/).locator('visible=true').last().click(); await p.waitForTimeout(1500);
  await p.goto(`${base}/`); await p.waitForTimeout(1500); await p.getByLabel(/Changer de ville/).click(); await p.waitForTimeout(800);
  await click('Jérusalem'); await check('pour-toi-autre-ville');
  if ((await p.innerText('body')).includes('Dans la même ville que vous')) note('pour-toi-autre-ville', 'dit « dans la même ville que vous » pour une autre ville');
  }
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const arg = process.argv[2];
  const server = process.env.ZIV_URL ? null : await serve(path.resolve(arg || path.join(__dirname, '../../../dist-demo')));
  const base = process.env.ZIV_URL || server.url;
  try {
    for (const scheme of ['light', 'dark']) {
      try { await run(base, scheme); } catch (e) { note(`parcours ${scheme}`, `bloqué : ${e.message.split('\n')[0]}`); }
    }
  } finally { server?.close(); }
  console.log(problems.length ? `\n${problems.length} problème(s) trouvé(s).` : '\nAucun problème trouvé.');
  console.log(`Captures : ${OUT}`);
  process.exit(problems.length ? 1 : 0);
})();

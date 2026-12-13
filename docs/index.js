// Home page: introduction, the garden faucet, the six dApps and the deployed contracts.
import {
  initPage, provider, deployment, ethers, run, send, toast, esc, fmt, fmtUnits, addrLink,
  addNetwork, connectWallet, ensureNetwork, wallet, onRightChain, $,
} from "./common.js";
import { CHAIN, PAGES, REPO } from "./config.js";
import { t } from "./i18n.js";

const TEXTS = {
  eyebrow: { en: "Portfolio project · Elysium testnet", hu: "Portfólióprojekt · Elysium testnet" },
  h1: {
    en: 'A <span class="grad">garden</span> of on-chain building blocks',
    hu: 'Láncon működő építőelemek <span class="grad">kertje</span>',
  },
  lead: {
    en: "Six working dApps, designed, tested and deployed end to end: an NFT market with auctions and staking, a constant-product AMM, two token launchers, a provably fair seed pod and a Uniswap v4 hook. Every contract is verified, and every page reads the chain directly.",
    hu: "Hat működő dApp, a tervezéstől a tesztelésen át a telepítésig: NFT-piac aukcióval és stakinggel, konstans szorzatú AMM, két tokenindító, igazolhatóan tisztességes magtok és egy Uniswap v4 hook. Minden szerződés verifikált, és minden oldal közvetlenül a láncról olvas.",
  },
  cta_src: { en: "Source on GitHub", hu: "Forráskód a GitHubon" },
  kpi_dapps: { en: "dApps", hu: "dApp" },
  kpi_contracts: { en: "verified contracts", hu: "verifikált szerződés" },
  kpi_tests: { en: "Foundry tests", hu: "Foundry-teszt" },
  kpi_backend: { en: "backend servers", hu: "háttérszerver" },

  start_h: { en: "Try it in four steps", hu: "Kipróbálás négy lépésben" },
  s1_h: { en: "Add the network", hu: "Hálózat felvétele" },
  s1_p: { en: "One click adds Elysium testnet (chain 99801) to your wallet.", hu: "Egy kattintással felveszi a tárcádba az Elysium testnetet (99801-es lánc)." },
  s2_h: { en: "Get gas", hu: "Gáz" },
  s2_p: { en: "Free testnet HYPE from the official faucet.", hu: "Ingyenes teszt-HYPE a hivatalos faucetből." },
  s3_h: { en: "Claim POLLEN", hu: "POLLEN igénylése" },
  s3_p: { en: "1,000 test POLLEN every 24 hours from the garden faucet.", hu: "24 óránként 1000 teszt-POLLEN a kert csapjából." },
  s4_h: { en: "Explore", hu: "Felfedezés" },
  s4_p: { en: "Every page also works read-only, without a wallet.", hu: "Tárca nélkül is minden oldal olvasható." },

  faucet_h: { en: "Garden faucet", hu: "A kert csapja" },
  faucet_p: { en: "Test POLLEN for every page: market, auctions, pools and seed pods.", hu: "Teszt-POLLEN minden oldalhoz: piac, aukció, poolok és magtokok." },
  f_amount: { en: "Per claim", hu: "Igénylésenként" },
  f_cooldown: { en: "Once every", hu: "Gyakoriság" },
  f_hours: { en: "{n} hours", hu: "{n} óránként" },
  f_left: { en: "Left in the faucet", hu: "A csapban maradt" },
  f_none: { en: "Connect a wallet to claim test POLLEN.", hu: "A teszt-POLLEN igényléséhez csatlakoztass tárcát." },
  f_wrong: { en: "Your wallet is on another network.", hu: "A tárcád másik hálózaton van." },
  f_switch: { en: "Switch to {net}", hu: "Váltás erre: {net}" },
  f_bal: { en: "Your balance", hu: "Egyenleged" },
  f_next: { en: "Next claim", hu: "Következő igénylés" },
  f_now: { en: "available now", hu: "most elérhető" },
  f_in: { en: "in {time}", hu: "{time} múlva" },
  f_claim: { en: "Claim {amount} POLLEN", hu: "{amount} POLLEN igénylése" },
  f_claim_label: { en: "POLLEN claim", hu: "POLLEN-igénylés" },
  f_empty: { en: "The faucet is empty for now.", hu: "A csap most üres." },
  f_gas: { en: "Need gas? Testnet HYPE from the official faucet ↗", hu: "Gáz kell? Teszt-HYPE a hivatalos faucetből ↗" },
  hint_TooEarly: { en: "this address already claimed in the last 24 hours", hu: "erről a címről az elmúlt 24 órában már igényeltek" },
  hint_FaucetEmpty: { en: "the faucet is empty", hu: "a csap üres" },
  loading: { en: "Loading…", hu: "Betöltés…" },

  apps_h: { en: "Six dApps, one garden", hu: "Hat dApp, egy kert" },
  apps_p: {
    en: "Each page works read-only without a wallet. Connect one to trade, launch tokens or open seed pods.",
    hu: "Minden oldal tárca nélkül is olvasható. Tárcával kereskedhetsz, tokent indíthatsz vagy magtokot nyithatsz.",
  },
  open: { en: "Open", hu: "Megnyitás" },
  t1_h: { en: "Specimen market", hu: "Példánypiac" },
  t1_p: {
    en: "Mint, trade, auction and stake ERC-721 specimens. Staking pays POLLEN by the second.",
    hu: "ERC-721 példányok mintelése, adás-vétele, aukciója és stakelése. A staking másodpercenként fizet POLLEN-t.",
  },
  t2_h: { en: "Liquidity & swaps", hu: "Likviditás és csere" },
  t2_p: {
    en: "Own constant-product AMM (x·y=k) with a factory, a pool registry, slippage limits and price-impact preview.",
    hu: "Saját konstans szorzatú AMM (x·y=k) gyárral, poolregiszterrel, csúszáskorláttal és árhatás-előnézettel.",
  },
  t2_s: { en: "{n} pools · 0.3% fee", hu: "{n} pool · 0,3% díj" },
  t3_h: { en: "Token launcher", hu: "Tokenindító" },
  t3_p: {
    en: "Create an ERC-20, open its pool and time-lock the liquidity in one transaction. The creator still earns the trading fees.",
    hu: "ERC-20 token, hozzá pool és időzárral lekötött likviditás egyetlen tranzakcióban. A kereskedési díj az alkotóé marad.",
  },
  t3_s: { en: "{n} launched", hu: "{n} indítás" },
  t4_h: { en: "Bonding curve", hu: "Görbés indító" },
  t4_p: {
    en: "The price rises with every buy. At the target the token graduates to the AMM automatically.",
    hu: "Az ár minden vásárlással nő. A célnál a token magától átkerül az AMM-be.",
  },
  t4_s: { en: "{n} launched", hu: "{n} token" },
  t5_h: { en: "Seed pods", hu: "Magtokok" },
  t5_p: {
    en: "A provably fair loot crate: commit–reveal randomness, a pity counter and ERC-1155 specimens.",
    hu: "Igazolhatóan tisztességes nyereményláda: lekötés–felfedés véletlen, garantált ritka húzás és ERC-1155 példányok.",
  },
  t5_s: { en: "60 · 30 · 9 · 1 %", hu: "60 · 30 · 9 · 1 %" },
  t6_h: { en: "Uniswap v4 hook", hu: "Uniswap v4 hook" },
  t6_p: {
    en: "A v4 pool with a custom anti-sniper hook: the swap fee starts at 50% and decays to 0.3% over ten minutes.",
    hu: "v4-es pool saját mesterlövész elleni hookkal: a cseredíj 50%-ról indul, és tíz perc alatt 0,3%-ra csökken.",
  },
  t6_s: { en: "Hook mined with CREATE2", hu: "CREATE2-vel bányászott hook" },

  built_h: { en: "How it's built", hu: "Hogyan épül fel" },
  b1_h: { en: "No backend", hu: "Nincs háttérszerver" },
  b1_p: { en: "The pages are static files. Every number is read from the chain over public RPC.", hu: "Az oldalak statikus fájlok. Minden számot nyilvános RPC-n át olvasnak a láncról." },
  b2_h: { en: "Verified", hu: "Verifikált" },
  b2_p: { en: "Every contract's source code is published and verified on the block explorer.", hu: "Minden szerződés forráskódja nyilvános és verifikált a blokkfelfedezőben." },
  b3_h: { en: "Tested", hu: "Tesztelt" },
  b3_p: { en: "244 Foundry tests, fuzz tests among them, cover every contract.", hu: "244 Foundry-teszt fedi le a szerződéseket, köztük véletlen bemenetes tesztek is." },
  chip_nobuild: { en: "ES modules, no build step", hu: "ES-modulok, build lépés nélkül" },

  contracts_h: { en: "Contracts on Elysium testnet", hu: "Szerződések az Elysium testneten" },
  contracts_p: {
    en: "Deployed by {deployer} from block {block}, with one script. All verified on the explorer except the PoolManager, which is Uniswap's own contract.",
    hu: "Telepítette: {deployer}, a {block}. blokktól, egyetlen szkripttel. A PoolManager kivételével mind verifikált az explorerben; az a Uniswap saját szerződése.",
  },
  c_name: { en: "Contract", hu: "Szerződés" },
  c_role: { en: "Role", hu: "Szerep" },
  c_addr: { en: "Address", hu: "Cím" },
  r_pollen: { en: "Main ERC-20: rewards, prices, faucet", hu: "Fő ERC-20: jutalom, árak, csap" },
  r_nectar: { en: "Second ERC-20 for the pools", hu: "Második ERC-20 a poolokhoz" },
  r_specimens: { en: "ERC-721 collection, on-chain metadata", hu: "ERC-721 kollekció, a metaadat a láncon" },
  r_market: { en: "Fixed-price sales for POLLEN", hu: "Fix áras eladás POLLEN-ért" },
  r_auction: { en: "English auctions with 5% bid steps", hu: "Angol aukció 5%-os licitlépcsővel" },
  r_staking: { en: "Stake specimens, earn POLLEN per second", hu: "Példányok stakelése, másodpercenkénti POLLEN-jutalom" },
  r_factory: { en: "Constant-product pools (x·y=k), 0.3% fee", hu: "Konstans szorzatú poolok (x·y=k), 0,3% díj" },
  r_registry: { en: "Reviewed list of factory pools", hu: "A gyár pooljainak ellenőrzött listája" },
  r_launcher: { en: "ERC-20, pool and time-locked liquidity in one transaction", hu: "ERC-20, pool és időzáras likviditás egy tranzakcióban" },
  r_curve: { en: "Bonding-curve launches that graduate to the AMM", hu: "Görbés indítás, a célnál átkerül az AMM-be" },
  r_seedPod: { en: "Commit–reveal loot crate, ERC-1155 specimens", hu: "Lekötés–felfedés nyereményláda, ERC-1155 példányok" },
  r_faucet: { en: "1,000 POLLEN per address every 24 hours", hu: "Címenként 24 óránként 1000 POLLEN" },
  r_poolManager: { en: "Uniswap v4 singleton, built from v4-core", hu: "Uniswap v4 központi szerződés, a v4-core-ból fordítva" },
  r_v4Router: { en: "Opens v4 pools, adds liquidity, swaps", hu: "v4 poolok nyitása, likviditás, csere" },
  r_antiSniperHook: { en: "v4 hook: fee 50% → 0.3% over ten minutes", hu: "v4 hook: a díj tíz perc alatt 50%-ról 0,3%-ra csökken" },
};

const CONTRACTS = [
  ["pollen", "Pollen (POLLEN)"], ["nectar", "Nectar (NECTAR)"], ["specimens", "GardenSpecimens (SPEC)"],
  ["market", "SpecimenMarket"], ["auction", "SpecimenAuction"], ["staking", "SpecimenStaking"],
  ["factory", "GardenFactory"], ["registry", "PoolRegistry"], ["launcher", "TokenLauncher"],
  ["curve", "BondingCurve"], ["seedPod", "SeedPod (POD)"], ["faucet", "Faucet"],
  ["poolManager", "PoolManager"], ["v4Router", "GardenV4Router"], ["antiSniperHook", "AntiSniperHook"],
];

const ICONS = {
  nft: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 2 21 7v10l-9 5-9-5V7z"/><path d="M12 17v-6m0 0c-2.5 0-3.5-1.5-3.5-3 2 0 3.5 1 3.5 3Zm0 0c0-2 1.5-3 3.5-3 0 1.5-1 3-3.5 3Z"/></svg>',
  lp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3c3 4 4.5 6 4.5 8.5a4.5 4.5 0 0 1-9 0C2.5 9 4 7 7 3Z"/><path d="M17 9c2.2 3 3.5 4.6 3.5 6.5a3.5 3.5 0 0 1-7 0c0-1.9 1.3-3.5 3.5-6.5Z"/></svg>',
  launch: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21v-8"/><path d="M12 13c-4 0-6-2.5-6-6 4 0 6 2.5 6 6Z"/><path d="M12 11c0-4.5 2.5-8 7-8 0 4.5-2.5 8-7 8Z"/></svg>',
  curve: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M3 21h18M3 21V3"/><path d="M5 19c6 0 10-4 14-14"/><circle cx="14" cy="12.4" r="1.6" fill="currentColor"/></svg>',
  crate: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3c5 0 8 4 8 9s-3 9-8 9-8-4-8-9 3-9 8-9Z"/><path d="M12 3v18M6 8c2 1.5 4 2 6 2s4-.5 6-2"/></svg>',
  hook: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M14 3v11a5 5 0 0 1-10 0v-2l3 3"/><path d="M18 6.5 21 5M18 10h3M18 13.5l3 1.5"/></svg>',
};

// [page id in PAGES, icon, text key prefix, stat key in state.stats]
const TILES = [
  ["nft", "nft", "t1", null], ["lp", "lp", "t2", "pools"], ["launch", "launch", "t3", "launches"],
  ["curve", "curve", "t4", "curveTokens"], ["crate", "crate", "t5", null], ["hook", "hook", "t6", null],
];

const FAUCET_ABI = [
  "function amount() view returns (uint256)",
  "function cooldown() view returns (uint256)",
  "function nextClaimAt(address account) view returns (uint256)",
  "function claim()",
  "error TooEarly(uint256 nextClaimAt)",
  "error FaucetEmpty()",
];
const ERC20_ABI = ["function balanceOf(address account) view returns (uint256)"];
const COUNT_ABI = [
  "function allPoolsLength() view returns (uint256)",
  "function launchCount() view returns (uint256)",
  "function tokenCount() view returns (uint256)",
];

const state = {
  d: null, // the deployment file
  faucet: null, // { amount, cooldown, balance }
  me: null, // { pollen, next } for the connected wallet
  stats: {}, // { pools, launches, curveTokens }
};

// ---------- Reading ----------

async function loadFaucet() {
  const faucet = new ethers.Contract(state.d.faucet, FAUCET_ABI, provider);
  const pollen = new ethers.Contract(state.d.pollen, ERC20_ABI, provider);
  const [amount, cooldown, balance] = await Promise.all([faucet.amount(), faucet.cooldown(), pollen.balanceOf(state.d.faucet)]);
  state.faucet = { amount, cooldown: Number(cooldown), balance };
}

async function loadMine() {
  state.me = null;
  if (!state.d || !wallet.account || !onRightChain()) return;
  const account = wallet.account;
  const faucet = new ethers.Contract(state.d.faucet, FAUCET_ABI, provider);
  const pollen = new ethers.Contract(state.d.pollen, ERC20_ABI, provider);
  const [balance, next] = await Promise.all([pollen.balanceOf(account), faucet.nextClaimAt(account)]);
  if (account === wallet.account) state.me = { pollen: balance, next: Number(next) };
}

async function loadStats() {
  const c = (address) => new ethers.Contract(address, COUNT_ABI, provider);
  const [pools, launches, curveTokens] = await Promise.all([
    c(state.d.factory).allPoolsLength(), c(state.d.launcher).launchCount(), c(state.d.curve).tokenCount(),
  ]);
  state.stats = { pools: Number(pools), launches: Number(launches), curveTokens: Number(curveTokens) };
}

// ---------- Drawing ----------

const row = (key, value, cls = "") => `<div><span class="k">${t(key)}</span><span class="v ${cls}" ${key === "f_next" ? 'id="f-next"' : ""}>${value}</span></div>`;

function countdown(seconds) {
  const s = Math.max(0, seconds);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return [h, m, x].map((n) => String(n).padStart(2, "0")).join(":");
}

const nowSec = () => Math.floor(Date.now() / 1000);
const waitLeft = () => (state.me ? state.me.next - nowSec() : 0);

function nextText() {
  const left = waitLeft();
  return left > 0 ? t("f_in", { time: countdown(left) }) : t("f_now");
}

function renderFaucet() {
  const el = $("#faucet-body");
  const f = state.faucet;
  if (!f) {
    el.innerHTML = `<p class="muted">${t("loading")}</p>`;
    return;
  }
  const empty = f.balance < f.amount;
  let html = `<div class="kv">${row("f_amount", `${fmtUnits(f.amount)} POLLEN`)}${row("f_cooldown", t("f_hours", { n: fmt(f.cooldown / 3600) }))}${row("f_left", `${fmtUnits(f.balance)} POLLEN`, empty ? "bad" : "")}`;
  if (!wallet.account) {
    html += `</div><p style="margin:4px 0 12px">${t("f_none")}</p><button class="btn btn-primary btn-block" id="f-connect">${t("connect")}</button>`;
  } else if (!onRightChain()) {
    html += `</div><p style="margin:4px 0 12px;color:var(--warn)">${t("f_wrong")}</p><button class="btn btn-warn btn-block" id="f-switch">${esc(t("f_switch", { net: CHAIN.name }))}</button>`;
  } else if (!state.me) {
    html += `</div><p class="muted">${t("loading")}</p>`;
  } else {
    const waiting = waitLeft() > 0;
    html += row("f_bal", `${fmtUnits(state.me.pollen)} POLLEN`) + row("f_next", nextText(), waiting ? "" : "good") + "</div>";
    html += empty
      ? `<p style="margin:4px 0 0;color:var(--bad)">${t("f_empty")}</p>`
      : `<button class="btn btn-primary btn-block" id="f-claim" ${waiting ? "disabled" : ""}>${t("f_claim", { amount: fmtUnits(f.amount) })}</button>`;
  }
  el.innerHTML = html;
  $("#f-connect")?.addEventListener("click", run(connectWallet));
  $("#f-switch")?.addEventListener("click", run(ensureNetwork));
  $("#f-claim")?.addEventListener("click", run(claim));
}

function renderTiles() {
  const live = new Set(PAGES.map((p) => p.id));
  $("#tiles").innerHTML = TILES.map(([page, icon, k, stat]) => {
    const ready = live.has(page);
    const statText = stat && state.stats[stat] !== undefined ? t(`${k}_s`, { n: fmt(state.stats[stat]) }) : stat ? "–" : TEXTS[`${k}_s`] ? t(`${k}_s`) : "";
    const foot = ready
      ? `<span class="muted">${statText}</span><b>${t("open")} →</b>`
      : `<span class="muted">${statText}</span><span class="badge neutral">${t("soon")}</span>`;
    const inner = `<span class="ic">${ICONS[icon]}</span><h3>${t(`${k}_h`)}</h3><p>${t(`${k}_p`)}</p><span class="foot">${foot}</span>`;
    return ready ? `<a class="card tile" href="${page}.html">${inner}</a>` : `<div class="card tile soon">${inner}</div>`;
  }).join("");
}

function renderContracts() {
  const d = state.d;
  if (!d) return;
  $("#kpi-contracts").textContent = CONTRACTS.filter(([k]) => k !== "poolManager" && d[k]).length;
  $("#contracts-p").innerHTML = t("contracts_p", { deployer: addrLink(d.deployer), block: fmt(d.startBlock) });
  $("#contracts").innerHTML = CONTRACTS.filter(([k]) => d[k])
    .map(([k, name]) => `<tr><td>${name}</td><td class="role">${t(`r_${k}`)}</td><td>${addrLink(d[k])}</td></tr>`)
    .join("");
}

function renderAll() {
  renderFaucet();
  renderTiles();
  renderContracts();
}

// ---------- Actions ----------

async function claim() {
  const faucet = new ethers.Contract(state.d.faucet, FAUCET_ABI, provider);
  // A dry run first, so a failing claim (too early, empty faucet) never opens the wallet.
  await faucet.claim.staticCall({ from: wallet.account });
  await send(t("f_claim_label"), faucet, "claim");
  await Promise.all([loadFaucet(), loadMine()]);
  renderFaucet();
}

// ---------- Hero tesseract ----------

// A 4D hypercube in a simple rotation in the YW plane, the classic "inner cube turns outward" view:
// 4D -> 3D perspective along W, then a fixed 3D view with a strong perspective -> 2D.
// Nearer edges are drawn later, thicker and brighter, so the eye can tell front from back.
function spinTesseract() {
  const edgeBox = $("#tess-edges"), nodeBox = $("#tess-nodes");
  if (!edgeBox || !nodeBox) return;
  const make = (box, tag) => box.appendChild(document.createElementNS("http://www.w3.org/2000/svg", tag));
  const verts = [];
  for (let i = 0; i < 16; i++) verts.push([0, 1, 2, 3].map((b) => (i >> b & 1 ? 1 : -1)));
  const pairs = []; // an edge joins two vertices that differ in exactly one coordinate
  for (let i = 0; i < 16; i++) for (let b = 0; b < 4; b++) if (!(i >> b & 1)) pairs.push([i, i | 1 << b]);
  const lines = pairs.map(() => make(edgeBox, "line"));
  const nodes = verts.map(() => make(nodeBox, "circle"));
  const deg = Math.PI / 180, yaw = -20 * deg, pitch = -26 * deg;
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const D4 = 2.846, D3 = 3.552; // camera distances: inner cube 48% of the outer, strong 3D perspective
  const S = 520, Z = 0.904; // scale (widest frame stays inside the 320 box) and the 3D depth range ±Z
  const SPEED = Math.PI / 2 / 7500; // one inside-out turn (90°, after which the picture repeats) every 7.5 s

  function draw(a) {
    const c = Math.cos(a), s = Math.sin(a);
    const pts = verts.map(([x, y, z, w]) => {
      [y, w] = [y * c - w * s, y * s + w * c];
      const k = 1 / (D4 - w);
      x *= k; y *= k; z *= k;
      [x, z] = [x * cy + z * sy, z * cy - x * sy];
      [y, z] = [y * cp - z * sp, y * sp + z * cp];
      const f = 1 / (D3 - z);
      return [160 + S * x * f, 160 + S * y * f, z, k * f];
    });
    pairs
      .map(([i, j]) => [i, j, (pts[i][2] + pts[j][2]) / 2])
      .sort((m, n) => m[2] - n[2]) // far edges first
      .forEach(([i, j, z], n) => {
        const t = Math.min(1, Math.max(0, (z + Z) / (2 * Z))), l = lines[n]; // 0 = far, 1 = near
        l.setAttribute("x1", pts[i][0].toFixed(1)); l.setAttribute("y1", pts[i][1].toFixed(1));
        l.setAttribute("x2", pts[j][0].toFixed(1)); l.setAttribute("y2", pts[j][1].toFixed(1));
        l.setAttribute("stroke-width", (0.6 + 3 * t).toFixed(2));
        l.setAttribute("opacity", (0.45 + 0.55 * t).toFixed(2));
      });
    pts.forEach(([x, y, , q], i) => {
      nodes[i].setAttribute("cx", x.toFixed(1)); nodes[i].setAttribute("cy", y.toFixed(1));
      nodes[i].setAttribute("r", Math.max(1.5, Math.min(7, S * q * 0.045)).toFixed(1));
    });
  }

  // requestAnimationFrame already pauses on a hidden tab; we also stop while the hero is
  // scrolled out of view, and a capped step keeps the cube from jumping when it resumes.
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  let angle = 0, last = 0, raf = 0, inView = true;
  function frame(t) {
    angle = (angle + Math.min(t - last, 50) * SPEED) % (2 * Math.PI);
    last = t;
    draw(angle);
    raf = requestAnimationFrame(frame);
  }
  function update() {
    cancelAnimationFrame(raf);
    if (inView && !still.matches) raf = requestAnimationFrame(frame);
  }
  draw(angle);
  still.addEventListener("change", update);
  new IntersectionObserver(([e]) => { inView = e.isIntersecting; update(); }).observe(edgeBox.ownerSVGElement);
}

// ---------- Start ----------

async function start() {
  await initPage("home", TEXTS);
  $("#repo-link").href = REPO;
  $("#gas-link").href = CHAIN.faucet;
  $("#add-net").addEventListener("click", run(async () => {
    await addNetwork();
    toast(esc(t("net_added")));
  }));
  window.addEventListener("langchange", renderAll);
  window.addEventListener("walletchange", run(async () => {
    renderFaucet();
    await loadMine();
    renderFaucet();
  }));
  renderAll();

  state.d = await deployment();
  renderContracts();
  await Promise.all([loadFaucet().then(renderFaucet), loadStats().then(renderTiles), loadMine().then(renderFaucet)]);

  // The countdown ticks every second; when it reaches zero, the claim button turns on.
  setInterval(() => {
    if (!state.me) return;
    const el = $("#f-next");
    if (el) el.textContent = nextText();
    if (waitLeft() <= 0 && $("#f-claim")?.disabled) renderFaucet();
  }, 1000);
}

spinTesseract();
run(start)();

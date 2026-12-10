// Temporary connection check: can this site read the chain straight from the browser?
// The real home page replaces it later.
import { initPage, provider, run, toast, esc, fmt, addNetwork, $ } from "./common.js";
import { CHAIN } from "./config.js";
import { t } from "./i18n.js";

const TEXTS = {
  probe_h: { en: "Connection check", hu: "Kapcsolatpróba" },
  probe_p: {
    en: "A temporary page: it checks that this site can read the Elysium testnet directly from the browser, with no server in between. The real home page replaces it later.",
    hu: "Ideiglenes oldal: azt ellenőrzi, hogy az oldal közvetlenül a böngészőből, szerver nélkül olvassa-e az Elysium testnetet. Később a valódi kezdőlap váltja fel.",
  },
  probe_again: { en: "Check again", hu: "Újra" },
  k_origin: { en: "Page origin", hu: "Az oldal címe" },
  k_rpc: { en: "RPC endpoint", hu: "RPC-végpont" },
  k_chain: { en: "Chain ID", hu: "Lánc-azonosító" },
  k_block: { en: "Latest block", hu: "Legutóbbi blokk" },
  k_age: { en: "Block age", hu: "A blokk kora" },
  k_ms: { en: "Response time", hu: "Válaszidő" },
  k_status: { en: "Status", hu: "Állapot" },
  st_wait: { en: "checking…", hu: "ellenőrzés…" },
  st_ok: { en: "connected", hu: "kapcsolódva" },
  st_fail: { en: "failed: {msg}", hu: "sikertelen: {msg}" },
  secs: { en: "{n} s", hu: "{n} mp" },
};

let result = null; // the last check: { chainId, block, age, ms } or { error }

const row = (key, value, cls = "") => `<div><span class="k">${t(key)}</span><span class="v ${cls}">${value}</span></div>`;

function render() {
  const r = result;
  let status = `<span class="muted">${t("st_wait")}</span>`;
  if (r?.error) status = esc(t("st_fail", { msg: r.error }));
  else if (r) status = t("st_ok");
  $("#probe-kv").innerHTML =
    row("k_origin", `<span class="mono">${esc(location.origin)}</span>`) +
    row("k_rpc", `<span class="mono">${esc(CHAIN.rpc)}</span>`) +
    row("k_chain", r?.chainId ?? "–", r && !r.error ? (r.chainId === CHAIN.id ? "good" : "bad") : "") +
    row("k_block", r?.block !== undefined ? fmt(r.block) : "–") +
    row("k_age", r?.age !== undefined ? t("secs", { n: fmt(r.age) }) : "–") +
    row("k_ms", r?.ms !== undefined ? `${fmt(r.ms)} ms` : "–") +
    row("k_status", status, r ? (r.error ? "bad" : "good") : "");
}

async function check() {
  result = null;
  render();
  const started = performance.now();
  try {
    const [chainHex, block] = await Promise.all([provider.send("eth_chainId", []), provider.getBlock("latest")]);
    result = {
      chainId: Number(chainHex),
      block: block.number,
      age: Math.max(0, Math.round(Date.now() / 1000 - block.timestamp)),
      ms: Math.round(performance.now() - started),
    };
  } catch (err) {
    console.error(err);
    result = { error: err.shortMessage ?? err.message };
  }
  render();
}

async function start() {
  await initPage("home", TEXTS);
  window.addEventListener("langchange", render);
  $("#recheck").onclick = run(check);
  $("#add-net").onclick = run(async () => {
    await addNetwork();
    toast(esc(t("net_added")));
  });
  await check();
}

run(start)();

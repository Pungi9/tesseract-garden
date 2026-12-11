// Shared building blocks for every page: reading the chain, the wallet, transactions,
// formatting, notices, and the common header and footer.
// A page calls initPage() once, then uses the helpers below.
import { ethers } from "https://cdn.jsdelivr.net/npm/ethers@6.17.0/dist/ethers.min.js";
import { CHAIN, PAGES, DEPLOYMENT_FILE } from "./config.js";
import { t, hasText, addTexts, applyTexts, setLang, getLang, locale } from "./i18n.js";

// Pages import ethers from here, so its version is pinned in one place.
export { ethers };

// ---------- Reading the chain ----------

// The public RPC serves only a few calls at once and answers the rest with "Rate Limit Exceeded"
// (HTTP 200 with the error inside the JSON). Marking that as throttling makes ethers wait and retry.
const rpcRequest = new ethers.FetchRequest(CHAIN.rpc);
rpcRequest.processFunc = async (request, response) => {
  if (response.bodyText.includes("Rate Limit Exceeded")) response.throwThrottleError("Rate Limit Exceeded", 1000);
  return response;
};
// staticNetwork: no chain-id query before every call.
// cacheTimeout -1: no cached answers, so the fee read right before a transaction comes from the latest block.
// batchMaxCount 5: a batch is retried whole, and the RPC never serves more than 7 calls of one batch,
// so a bigger batch would fail on every retry ("exceeded maximum retry limit").
export const provider = new ethers.JsonRpcProvider(rpcRequest, CHAIN.id, { staticNetwork: true, cacheTimeout: -1, batchMaxCount: 5 });

// The contract addresses of this chain, from the file the deploy script wrote. Loaded once per page.
let deploymentPromise = null;
export function deployment() {
  deploymentPromise ??= fetch(DEPLOYMENT_FILE, { cache: "no-cache" }).then((r) => {
    if (!r.ok) throw new Error(t("err_no_deployment", { file: DEPLOYMENT_FILE }));
    return r.json();
  });
  return deploymentPromise;
}

// ---------- Formatting ----------

export const $ = (selector, root = document) => root.querySelector(selector);

// Text from the chain (token names, symbols) can be written by anyone, so it goes into HTML only escaped.
export function esc(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

export const short = (address) => address.slice(0, 6) + "…" + address.slice(-4);
export const toNum = (wei, decimals = 18) => Number(ethers.formatUnits(wei, decimals));

// A readable number in the current language: few decimals for big values, 4 significant digits below 1.
export function fmt(n) {
  if (n === null || !isFinite(n)) return "–";
  const a = Math.abs(n);
  if (a === 0) return "0";
  if (a < 1) return n.toLocaleString(locale(), { maximumSignificantDigits: 4 });
  if (a < 1000) return n.toLocaleString(locale(), { maximumFractionDigits: 4 });
  return n.toLocaleString(locale(), { maximumFractionDigits: 2 });
}
export const fmtUnits = (wei, decimals = 18) => fmt(toNum(wei, decimals));

export const addrLink = (address, text = short(address)) =>
  `<a class="mono" href="${CHAIN.explorer}/address/${address}" target="_blank" rel="noopener">${esc(text)}</a>`;
export const txLink = (hash, text = t("tx_view")) =>
  `<a href="${CHAIN.explorer}/tx/${hash}" target="_blank" rel="noopener">${esc(text)}</a>`;

// ---------- Notices ----------

let toastTimer;
// A short notice at the bottom of the screen. ms = 0 keeps it until the next notice (used for errors).
export function toast(html, txHash = null, ms = 4500) {
  let el = $("#toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "toast";
    el.className = "toast";
    el.setAttribute("role", "status");
    document.body.append(el);
  }
  el.innerHTML = html + (txHash ? ` ${txLink(txHash)}` : "");
  el.classList.add("show");
  clearTimeout(toastTimer);
  if (ms) toastTimer = setTimeout(() => el.classList.remove("show"), ms);
}

// How a page shows an error's arguments inside its hint text: { ErrorName: (args) => ({ placeholder: "text" }) }.
// The values fill the {placeholder}s of "hint_<ErrorName>", so an amount appears with its token and decimals.
export const errorFormats = {};

// A one-line explanation of a failed call. Custom errors are decoded by ethers when the page's ABI lists them.
// When a text key "hint_<ErrorName>" exists, its sentence replaces the raw arguments (wei amounts, timestamps).
export function errorText(err) {
  // 4001 is the wallet's own "user rejected" code; ethers does not convert it for direct wallet requests.
  if (err.code === "ACTION_REJECTED" || err.code === 4001) return t("err_rejected");
  if (err.revert) {
    const { name, args } = err.revert;
    if (!hasText(`hint_${name}`)) return `${name}(${args.join(", ")}).`;
    return `${t(`hint_${name}`, errorFormats[name]?.(args) ?? {})} (${name}).`;
  }
  return err.shortMessage ?? err.message;
}

// Wraps a button handler: an error goes into a notice that stays visible, not only to the console.
export function run(action) {
  return async (...args) => {
    try {
      return await action(...args);
    } catch (err) {
      console.error(err);
      toast(esc(t("err_prefix") + errorText(err)), null, 0);
    }
  };
}

// ---------- Wallet ----------

export const wallet = { account: null, chainId: null };
export const onRightChain = () => wallet.chainId === CHAIN.id;

function requireWallet() {
  if (!window.ethereum) throw new Error(t("err_no_wallet"));
  return window.ethereum;
}

const chainParams = () => ({
  chainId: CHAIN.hexId,
  chainName: CHAIN.name,
  nativeCurrency: CHAIN.currency,
  rpcUrls: [CHAIN.rpc],
  blockExplorerUrls: [CHAIN.explorer],
});

// Adds the network to the wallet. If the wallet already has it, it only offers to switch.
export async function addNetwork() {
  await requireWallet().request({ method: "wallet_addEthereumChain", params: [chainParams()] });
}

// Before a transaction the wallet must be on our chain. Error 4902 means the wallet does not know
// the chain yet; then we add it, and adding also switches to it.
export async function ensureNetwork() {
  const eth = requireWallet();
  if (Number(await eth.request({ method: "eth_chainId" })) === CHAIN.id) return;
  try {
    await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: CHAIN.hexId }] });
  } catch (err) {
    const code = err.code ?? err.data?.originalError?.code;
    if (code !== 4902) throw err;
    await addNetwork();
  }
}

// Reads the account and the chain from the wallet (no popup) and tells the page about it.
async function refreshWallet() {
  const eth = window.ethereum;
  const [accounts, chainId] = await Promise.all([eth.request({ method: "eth_accounts" }), eth.request({ method: "eth_chainId" })]);
  wallet.account = accounts.length > 0 ? ethers.getAddress(accounts[0]) : null;
  wallet.chainId = Number(chainId);
  renderWalletArea();
  window.dispatchEvent(new CustomEvent("walletchange", { detail: { ...wallet } }));
}

export async function connectWallet() {
  await requireWallet().request({ method: "eth_requestAccounts" });
  await refreshWallet();
}

// The signer is requested fresh every time: after a network switch an older BrowserProvider is unusable.
export async function getSigner() {
  await ensureNetwork();
  return new ethers.BrowserProvider(window.ethereum).getSigner();
}

// ---------- Transactions ----------

// The fee is always set by us from the RPC, because the wallet's own estimate is unreliable on this chain.
export async function fees() {
  const { maxFeePerGas, maxPriorityFeePerGas } = await provider.getFeeData();
  return { maxFeePerGas, maxPriorityFeePerGas };
}

// The receipt is awaited on our own RPC connection, not through the wallet (tx.wait):
// under load the public RPC returns "Rate Limit Exceeded", and only our connection retries it.
export async function receiptOf(hash) {
  for (;;) {
    const receipt = await provider.getTransactionReceipt(hash).catch(() => null);
    if (receipt) {
      if (receipt.status === 0) throw new Error(t("err_reverted"));
      return receipt;
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

// One transaction from start to finish, with notices. `label` is already translated by the page.
// The page simulates the call before this when it can, so a failing call never opens the wallet.
export async function send(label, contract, method, args = [], overrides = {}) {
  toast(esc(t("tx_approve", { label })), null, 0);
  const signer = await getSigner();
  const tx = await contract.connect(signer)[method](...args, { ...(await fees()), ...overrides });
  toast(esc(t("tx_sent", { label })), tx.hash, 0);
  const receipt = await receiptOf(tx.hash);
  toast(esc(t("tx_done", { label })), tx.hash);
  return receipt;
}

// ---------- Header and footer ----------

const LOGO = `<svg viewBox="0 0 32 32" aria-hidden="true">
  <defs><linearGradient id="logo-grad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--accent)"/><stop offset="1" stop-color="var(--accent-2)"/></linearGradient></defs>
  <rect x="3" y="3" width="26" height="26" rx="5" fill="none" stroke="url(#logo-grad)" stroke-width="2"/>
  <rect x="10" y="10" width="12" height="12" rx="2" fill="none" stroke="url(#logo-grad)" stroke-width="1.6"/>
  <path d="M5 5 10.5 10.5M27 5l-5.5 5.5M5 27l5.5-5.5M27 27l-5.5-5.5" stroke="url(#logo-grad)" stroke-width="1.4"/>
  <path d="M16 20v-5" stroke="var(--accent)" stroke-width="1.6" stroke-linecap="round"/>
  <path d="M16 16c-2.6 0-3.4-1.6-3.4-3 1.8 0 3.4.8 3.4 3Zm0-1c0-2 1.4-3 3.4-3 0 1.6-1 3-3.4 3Z" fill="var(--accent-2)"/>
</svg>`;

function mountLayout(pageId) {
  const header = document.createElement("header");
  header.className = "topbar";
  header.innerHTML = `<div class="topin">
    <a class="brand" href="index.html">${LOGO}<span>Tesseract Garden</span></a>
    ${CHAIN.local ? '<span class="badge warn" data-i18n="local_mode"></span>' : ""}
    <nav class="mainnav">${PAGES.map((p) => `<a href="${p.file}" data-i18n="${p.label}"${p.id === pageId ? ' class="active" aria-current="page"' : ""}></a>`).join("")}</nav>
    <div class="top-right">
      <div class="seg" id="lang-switch"><button data-lang="en">EN</button><button data-lang="hu">HU</button></div>
      <span class="net" id="net-pill"></span>
      <button class="btn btn-primary" id="wallet-btn"></button>
    </div>
  </div>`;
  document.body.prepend(header);

  const footer = document.createElement("footer");
  footer.className = "sitefoot";
  footer.innerHTML = `<div class="in"><span data-i18n="footer"></span><span>Tesseract Garden</span></div>`;
  document.body.append(footer);

  $("#lang-switch").addEventListener("click", (ev) => {
    const b = ev.target.closest("button[data-lang]");
    if (b) setLang(b.dataset.lang);
  });
}

function renderWalletArea() {
  const btn = $("#wallet-btn"), pill = $("#net-pill");
  if (!btn) return;
  document.querySelectorAll("#lang-switch button").forEach((b) => b.classList.toggle("active", b.dataset.lang === getLang()));
  const wrong = wallet.account !== null && !onRightChain();
  pill.classList.toggle("wrong", wrong);
  pill.textContent = t(wrong ? "net_wrong" : "net_ok");
  if (!wallet.account) {
    btn.className = "btn btn-primary";
    btn.textContent = t("connect");
    btn.onclick = run(connectWallet);
  } else if (wrong) {
    btn.className = "btn btn-warn";
    btn.textContent = t("switch_net");
    btn.onclick = run(ensureNetwork);
  } else {
    btn.className = "btn";
    btn.innerHTML = `<span class="dot"></span><span class="mono">${short(wallet.account)}</span>`;
    btn.onclick = () => window.open(`${CHAIN.explorer}/address/${wallet.account}`, "_blank", "noopener");
  }
}

// Builds the common frame of a page and starts watching the wallet.
// pageId: the page's id in PAGES (config.js); pageTexts: the page's own text keys.
export async function initPage(pageId, pageTexts = {}) {
  addTexts(pageTexts);
  mountLayout(pageId);
  applyTexts();
  renderWalletArea();
  window.addEventListener("langchange", renderWalletArea);
  if (window.ethereum) {
    window.ethereum.on?.("accountsChanged", run(refreshWallet));
    window.ethereum.on?.("chainChanged", run(refreshWallet));
    await run(refreshWallet)();
  }
}

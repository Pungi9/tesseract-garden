// Two-language texts (English and Hungarian).
// Each key keeps both forms side by side, so a missing translation is easy to spot.
// Shared texts live here; each page adds its own with addTexts().
// In HTML: <span data-i18n="key"></span> gets the text, data-i18n-html also allows markup
// (only for our own strings, never for anything read from the chain).

const LANGS = ["en", "hu"];
const STORAGE_KEY = "tg-lang";

const texts = {
  nav_home: { en: "Home", hu: "Kezdőlap" },
  nav_nft: { en: "NFT", hu: "NFT" },
  nav_lp: { en: "Liquidity", hu: "Likviditás" },
  nav_launch: { en: "Launch", hu: "Indító" },
  nav_curve: { en: "Curve", hu: "Görbe" },
  nav_crate: { en: "Seed pods", hu: "Magtokok" },
  nav_hook: { en: "v4 hook", hu: "v4 hook" },

  net_ok: { en: "Elysium testnet", hu: "Elysium testnet" },
  net_wrong: { en: "Wrong network", hu: "Rossz hálózat" },
  connect: { en: "Connect wallet", hu: "Tárca csatlakoztatása" },
  switch_net: { en: "Switch network", hu: "Hálózatváltás" },
  add_net: { en: "Add Elysium testnet", hu: "Elysium testnet felvétele" },
  net_added: { en: "Elysium testnet is in your wallet.", hu: "Az Elysium testnet bekerült a tárcádba." },
  you: { en: "you", hu: "te" },
  soon: { en: "Coming soon", hu: "Hamarosan" },
  local_mode: { en: "Local mode (anvil)", hu: "Helyi mód (anvil)" },
  err_no_deployment: { en: "the contract addresses ({file}) could not be loaded.", hu: "a szerződéscímek ({file}) nem tölthetők be." },

  tx_approve: { en: "{label}: confirm in your wallet…", hu: "{label}: hagyd jóvá a tárcádban…" },
  tx_sent: { en: "{label}: sent, waiting for the block…", hu: "{label}: elküldve, várakozás a blokkra…" },
  tx_done: { en: "{label}: done.", hu: "{label}: kész." },
  tx_view: { en: "View in explorer", hu: "Megnyitás az explorerben" },

  err_prefix: { en: "Error: ", hu: "Hiba: " },
  err_rejected: { en: "you rejected it in your wallet.", hu: "a tárcádban elutasítottad." },
  err_no_wallet: { en: "no browser wallet found. Open the page in a browser with MetaMask or a similar wallet.", hu: "nem találok böngészős tárcát. Nyisd meg az oldalt olyan böngészőben, amelyben van MetaMask vagy hasonló tárca." },
  err_reverted: { en: "the transaction reverted on chain.", hu: "a tranzakció a láncon visszafordult." },
  hint_ERC20InsufficientBalance: { en: "your balance is too low", hu: "nincs elég egyenleged" },
  hint_ERC20InsufficientAllowance: { en: "the allowance is too low", hu: "kevés az engedély" },
  hint_OwnableUnauthorizedAccount: { en: "only the contract owner can do this", hu: "ezt csak a szerződés tulajdonosa teheti meg" },

  footer: {
    en: "Portfolio demo on a testnet. Not affiliated with Elysium, Kinetiq or Uniswap. Test tokens have no value.",
    hu: "Portfólió-bemutató testneten. Nem kapcsolódik az Elysiumhoz, a Kinetiqhez vagy a Uniswaphoz. A teszttokeneknek nincs értéke.",
  },
};

let lang = initialLang();

function initialLang() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (LANGS.includes(saved)) return saved;
  return navigator.language?.toLowerCase().startsWith("hu") ? "hu" : "en";
}

export const getLang = () => lang;
export const locale = () => (lang === "hu" ? "hu-HU" : "en-US");

// A page registers its own texts before the first applyTexts().
export function addTexts(pageTexts) {
  Object.assign(texts, pageTexts);
}

// The text of a key in the current language. {name} placeholders are filled from vars.
export function t(key, vars = {}) {
  const entry = texts[key];
  if (!entry) {
    console.warn(`i18n: missing key "${key}"`);
    return key;
  }
  let text = entry[lang] ?? entry.en;
  for (const [name, value] of Object.entries(vars)) text = text.replaceAll(`{${name}}`, value);
  return text;
}

export const hasText = (key) => key in texts;

// Fills every data-i18n / data-i18n-html element under root.
export function applyTexts(root = document) {
  document.documentElement.lang = lang;
  root.querySelectorAll("[data-i18n]").forEach((el) => (el.textContent = t(el.dataset.i18n)));
  root.querySelectorAll("[data-i18n-html]").forEach((el) => (el.innerHTML = t(el.dataset.i18nHtml)));
}

// Switches language, refills the static texts, and tells the page to redraw its dynamic parts.
export function setLang(next) {
  if (!LANGS.includes(next) || next === lang) return;
  lang = next;
  localStorage.setItem(STORAGE_KEY, lang);
  applyTexts();
  window.dispatchEvent(new CustomEvent("langchange", { detail: lang }));
}

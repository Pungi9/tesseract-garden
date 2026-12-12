// Site-wide settings. Every page reads the chain and the page list from here,
// so a new page or a new network is a change in this one file.

const ELYSIUM_TESTNET = {
  id: 99801,
  hexId: "0x185d9", // the same number in hex, as wallets expect it
  name: "Elysium Testnet",
  rpc: "https://testnet-rpc.elysium.kinetiq.xyz",
  explorer: "https://testnet.elysium.kinetiq.xyz",
  faucet: "https://testnet.elysium.kinetiq.xyz/faucet",
  currency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
  local: false,
};

// Local mode, for testing the pages against an anvil chain (deployed with the same scripts).
// It only exists on a local web server: open the page with ?local=1, and ?local=0 turns it off again.
const ANVIL = {
  ...ELYSIUM_TESTNET,
  id: 31337,
  hexId: "0x7a69",
  name: "Anvil (local)",
  rpc: "http://127.0.0.1:8545",
  currency: { name: "Ether", symbol: "ETH", decimals: 18 },
  local: true,
};

function pickChain() {
  if (!["127.0.0.1", "localhost"].includes(location.hostname)) return ELYSIUM_TESTNET;
  const flag = new URLSearchParams(location.search).get("local");
  if (flag === "1") sessionStorage.setItem("tg-local", "1");
  if (flag === "0") sessionStorage.removeItem("tg-local");
  return sessionStorage.getItem("tg-local") ? ANVIL : ELYSIUM_TESTNET;
}

export const CHAIN = pickChain();

// The contract addresses are written by the deploy script (contracts/script/Deploy.s.sol).
export const DEPLOYMENT_FILE = `deployments/${CHAIN.id}.json`;

export const REPO = "https://github.com/Pungi9/tesseract-garden";

// The menu is built from this list. `label` is a text key in i18n.js.
// A page joins the menu when its line is added here.
export const PAGES = [
  { id: "home", file: "index.html", label: "nav_home" },
  { id: "nft", file: "nft.html", label: "nav_nft" },
  { id: "lp", file: "lp.html", label: "nav_lp" },
  { id: "launch", file: "launch.html", label: "nav_launch" },
  { id: "curve", file: "curve.html", label: "nav_curve" },
  { id: "crate", file: "crate.html", label: "nav_crate" },
  { id: "hook", file: "hook.html", label: "nav_hook" },
];

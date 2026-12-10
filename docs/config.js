// Site-wide settings. Every page reads the chain and the page list from here,
// so a new page or a new network is a change in this one file.

export const CHAIN = {
  id: 99801,
  hexId: "0x185d9", // the same number in hex, as wallets expect it
  name: "Elysium Testnet",
  rpc: "https://testnet-rpc.elysium.kinetiq.xyz",
  explorer: "https://elysium.kinetiq.xyz/testnet-explorer",
  faucet: "https://elysium.kinetiq.xyz/testnet-faucet",
  currency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
};

// The menu is built from this list. `label` is a text key in i18n.js.
// A page joins the menu when its line is added here.
export const PAGES = [
  { id: "home", file: "index.html", label: "nav_home" },
];

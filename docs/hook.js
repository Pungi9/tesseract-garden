// Uniswap v4 hook page: pools of our own PoolManager, opened through GardenV4Router with the AntiSniperHook.
// The hook's fee starts at 50% when a pool opens and falls linearly to 0.3% over ten minutes.
// Reading needs no wallet: Multicall3, the router's events and the PoolManager's Swap events. The wallet only signs.
// The pool math runs here too, with v4-core's rounding, so a typed amount shows its exact result at once.
import {
  initPage, provider, deployment, ethers, run, send, toast, esc, short, toNum, fmt, addrLink, txLink,
  connectWallet, ensureNetwork, wallet, onRightChain, errorFormats, $,
} from "./common.js";
import { CHAIN } from "./config.js";
import { t, getLang, locale } from "./i18n.js";

const TEXTS = {
  title: { en: "v4 hook", hu: "v4 hook" },
  v_pools: { en: "Pools", hu: "Poolok" },
  v_create: { en: "New pool", hu: "Új pool" },
  v_positions: { en: "My positions", hu: "Pozícióim" },
  loading_chain: { en: "Loading from the chain…", hu: "Betöltés a láncról…" },
  err_router: { en: "the v4 router does not answer.", hu: "a v4-es router nem válaszol." },
  busy: { en: "Wait for the previous transaction first.", hu: "Előbb várd meg az előző tranzakciót." },
  back: { en: "← Pools", hu: "← Poolok" },
  not_a_pool: { en: "There is no such pool with the hook.", hu: "Nincs ilyen pool a hookkal." },

  ago_now: { en: "just now", hu: "most" },
  ago_min: { en: "{n} min ago", hu: "{n} perce" },
  ago_hour: { en: "{n} h ago", hu: "{n} órája" },
  ago_yesterday: { en: "yesterday", hu: "tegnap" },
  ago_day: { en: "{n} days ago", hu: "{n} napja" },

  // Badges
  b_window: { en: "Launch fee · {fee} · {left} left", hu: "Indulási díj · {fee} · még {left}" },
  b_base: { en: "Base fee · 0.3%", hu: "Alapdíj · 0,3%" },
  b_full: { en: "Full price range", hu: "Teljes ártartomány" },
  b_dyn: { en: "v4 · dynamic fee", hu: "v4 · dinamikus díj" },

  // Pools
  h_pools: { en: "Uniswap v4 pools with an anti-sniper fee", hu: "Uniswap v4-es poolok mesterlövész elleni díjjal" },
  p_pools: {
    en: "Every pool here uses the same hook: for ten minutes after opening the fee is high, and it falls evenly to 0.3%. Whoever buys at the moment of opening pays a large fee, and the fee goes to the liquidity providers.",
    hu: "Minden pool ugyanazt a hookot használja: a nyitás után tíz percig magas a díj, és egyenletesen csökken 0,3%-ra. Aki a nyitás pillanatában vásárol, nagy díjat fizet, és a díj a likviditást adóké.",
  },
  go_create: { en: "Open a new pool", hu: "Új pool nyitása" },
  s_pools: { en: "Pools with the hook", hu: "Poolok a hookkal" },
  s_window: { en: "In the launch window now", hu: "Most indulási díjjal" },
  s_trades: { en: "Swaps so far", hu: "Cserék eddig" },
  s_hook: { en: "Hook", hu: "Hook" },
  s_hook_sub: { en: "address ends in …{end}: beforeInitialize + beforeSwap", hu: "a cím vége …{end}: beforeInitialize + beforeSwap" },
  col_pool: { en: "Pool", hu: "Pool" },
  col_fee: { en: "Fee now", hu: "Díj most" },
  col_price: { en: "Price", hu: "Ár" },
  col_liq: { en: "Liquidity", hu: "Likviditás" },
  col_lpfee: { en: "Fees to LPs", hu: "Díj az LP-knek" },
  row_sub: { en: "opened by {who} · {ago}", hu: "nyitotta: {who} · {ago}" },
  per_one: { en: "per 1 {sym}", hu: "1 {sym} ára" },
  none_yet: { en: "No pool with the hook yet.", hu: "Még nincs pool a hookkal." },
  click_row: { en: "Click a row to swap or add liquidity.", hu: "Kattints egy sorra a cseréhez vagy a likviditáshoz." },

  // How it works
  flow_h: { en: "How it works", hu: "Hogyan működik" },
  f1_h: { en: "One contract, every pool", hu: "Egy szerződés, minden pool" },
  f1_p: {
    en: "In v4 every pool lives in one contract, the PoolManager. A pool is only an entry: two tokens, a fee, a tick spacing and the hook's address. Together they are the pool's key (PoolKey).",
    hu: "A v4-ben minden pool egyetlen szerződésben, a PoolManagerben él. A pool csak egy bejegyzés: két token, díj, tickköz és a hook címe. Együtt ez a pool kulcsa (PoolKey).",
  },
  f2_h: { en: "The hook is part of the pool", hu: "A hook a pool része" },
  f2_p: {
    en: "The PoolManager calls the hook when the pool opens and before every swap. Which points it calls is told by the last bits of the hook's address, so the address had to be mined (CREATE2 with a searched salt).",
    hu: "A PoolManager a pool nyitásakor és minden csere előtt meghívja a hookot. Hogy melyik pontokon, azt a hook címének utolsó bitjei mondják meg, ezért a címet ki kellett bányászni (CREATE2, megkeresett sóval).",
  },
  f3_h: { en: "The pool asks for the fee", hu: "A díjat a pool kéri" },
  f3_p: {
    en: "The pool's fee is dynamic: the hook sets it on every swap. The fee goes to the LPs. Another router cannot avoid it either, because the pool asks for it, not the router.",
    hu: "A pool díja dinamikus: a hook minden cserénél megmondja. A díj az LP-ké. Más routerrel sem kerülhető meg, mert nem a router, hanem a pool kéri.",
  },
  f4_h: { en: "The router only mediates", hu: "A router csak közvetít" },
  f4_p: {
    en: "A swap runs inside one “unlock” call, and at the end the router settles with the PoolManager (settle, take). Only the router can open a pool, together with the first liquidity, in one transaction.",
    hu: "A csere egy „unlock” hívásban fut, a végén a router elszámol a PoolManagerrel (settle, take). Poolt csak a router nyithat, az első likviditással együtt, egy tranzakcióban.",
  },

  // One pool
  st_fee: { en: "Fee now", hu: "Díj most" },
  st_price: { en: "Price", hu: "Ár" },
  st_liq: { en: "Liquidity", hu: "Likviditás" },
  st_lpfee: { en: "Fees to LPs", hu: "Díj az LP-knek" },
  win_h: { en: "{age} since opening, the fee is {fee} now", hu: "A nyitás óta {age} telt el, a díj most {fee}" },
  win_p: {
    en: "It keeps falling for {left} more, then stays at 0.3%. The swap's block time decides the fee: if your transaction lands in a later block, the fee can only be lower.",
    hu: "Még {left} percig csökken, utána 0,3% marad. A díjat a csere blokkjának ideje dönti el: ha a tranzakciód később kerül blokkba, a díj csak kisebb lehet.",
  },
  over_h: { en: "The launch window is over", hu: "Az indulási ablak lejárt" },
  over_p: {
    en: "The fee is 0.3% from now on. The hook does not change it any more, and nobody can reset it.",
    hu: "A díj mostantól mindig 0,3%. A hook ezen már nem változtat, és senki nem állíthatja át.",
  },
  ch_aria: { en: "The pool's fee against the time since opening", hu: "A pool díja a nyitás óta eltelt idő függvényében" },
  ch_y: { en: "fee", hu: "díj" },
  ch_x: { en: "since the pool opened", hu: "a pool nyitása óta" },
  ch_min: { en: "{n} min", hu: "{n} p" },
  ch_end: { en: "10 min · 0.3%", hu: "10 perc · 0,3%" },
  ch_now: { en: "now · {fee}", hu: "most · {fee}" },
  ch_line: { en: "the fee: from 50% evenly down to 0.3% in 10 minutes", hu: "a díj: 50%-ról 10 perc alatt egyenletesen 0,3%-ra" },
  ch_buy: { en: "buy", hu: "vétel" },
  ch_sell: { en: "sell", hu: "eladás" },
  tr_h: { en: "Swaps", hu: "Cserék" },
  tr_count: { en: "{n} swaps · volume {vol} {sym}", hu: "{n} csere · forgalom {vol} {sym}" },
  tr_when: { en: "When", hu: "Mikor" },
  tr_who: { en: "Wallet", hu: "Tárca" },
  tr_side: { en: "Side", hu: "Irány" },
  tr_in: { en: "In", hu: "Be" },
  tr_out: { en: "Out", hu: "Ki" },
  tr_fee: { en: "Fee", hu: "Díj" },
  tr_buy: { en: "buy", hu: "vétel" },
  tr_sell: { en: "sell", hu: "eladás" },
  tr_none: { en: "No swaps yet.", hu: "Még nem volt csere." },
  tr_note: {
    en: "“When” is the time since the pool opened, by the swap's block time (after an hour: how long ago). The fee comes off the input and accrues on the LP positions.",
    hu: "A „Mikor” a pool nyitása óta eltelt idő, a csere blokkjának ideje szerint (egy óra után: mennyi ideje). A díj a bemenetből jön le, és az LP-pozíciókon gyűlik.",
  },
  tr_more: { en: " The list shows the latest {n}.", hu: " A lista a legutóbbi {n} cserét mutatja." },
  key_h: { en: "The pool's key (PoolKey)", hu: "A pool kulcsa (PoolKey)" },
  key_c0: { en: "the token with the smaller address is currency0", hu: "a kisebb című token a currency0" },
  key_fee: { en: "dynamic, set by the hook", hu: "dinamikus, a hook mondja meg" },
  key_ts: { en: "{ts} · the position covers {lo} … {hi}", hu: "{ts} · a pozíció {lo} … {hi}" },
  key_id: { en: "the key's keccak256; the PoolManager tracks the pool by it", hu: "a kulcs keccak256-ja, a PoolManager ezzel tartja számon" },
  key_open: { en: "Opened", hu: "Nyitás" },
  key_by: { en: "Opened by", hu: "Nyitotta" },

  // Swap
  side_buy: { en: "Buy {sym}", hu: "{sym} vétele" },
  side_sell: { en: "Sell {sym}", hu: "{sym} eladása" },
  f_pay: { en: "You pay", hu: "Ennyit fizetsz" },
  f_sell: { en: "You sell", hu: "Ennyit adsz el" },
  bal: { en: "Balance: {n} {sym}", hu: "Egyenleged: {n} {sym}" },
  bal_connect: { en: "Connect a wallet to see your balance.", hu: "Csatlakoztass tárcát az egyenlegedhez." },
  q_all: { en: "all", hu: "mind" },
  q_hint: { en: "Type an amount: you see what you get and what the fee is now.", hu: "Írj be egy összeget: itt látod, mit kapsz, és mennyi most a díj." },
  q_get: { en: "You get", hu: "Kapsz" },
  q_fee: { en: "Fee now ({fee})", hu: "Díj most ({fee})" },
  q_fee_note: { en: "goes to the LPs, accrues on their positions", hu: "az LP-ké, a pozíciókon gyűlik" },
  q_avg: { en: "Average price", hu: "Átlagár" },
  q_after: { en: "Price after", hu: "Ár utána" },
  q_min: { en: "You get at least", hu: "Legalább ennyit kapsz" },
  q_min_note: { en: "from the router's exact quote just before sending", hu: "küldés előtt a router pontos ajánlata alapján" },
  wait_h: { en: "If you wait {left}", hu: "Ha kivársz még {left} percet" },
  wait_p: {
    en: "With the 0.3% fee the same amount would give {base}; now it gives {now}. If others trade meanwhile, the price moves.",
    hu: "0,3%-os díjjal ugyanennyiért {base} jönne, most {now}. Ha közben más is cserél, az ár elmozdul.",
  },
  slip: { en: "Allowed slippage", hu: "Megengedett csúszás" },
  e_num: { en: "Not a valid number.", hu: "Nem érvényes szám." },
  e_bal: { en: "Not enough {sym}: you have {have}.", hu: "Nincs elég {sym}: {have} van." },
  e_zero: { en: "This would give 0.", hu: "Ennyiért 0 jönne ki." },
  e_noliq: { en: "The pool has no liquidity.", hu: "A poolban nincs likviditás." },
  b_enter: { en: "Enter an amount", hu: "Adj meg összeget" },
  b_fix: { en: "Fix the amount", hu: "Javítsd az összeget" },
  b_nobal: { en: "Not enough balance", hu: "Nincs elég egyenleg" },
  b_nobal_sym: { en: "Not enough {sym}", hu: "Nincs elég {sym}" },
  b_approve: { en: "Approve {amount} {sym}", hu: "{amount} {sym} engedélyezése" },
  st_appr: { en: "Approve {sym} for the router (exactly this amount)", hu: "{sym} engedélyezése a routernek (pontosan ennyi)" },
  st_appr_add: { en: "Approve {sym} for the router", hu: "{sym} engedélyezése a routernek" },
  st_swap: { en: "swapExactIn: {in} in, {out} out, with a minimum and a deadline", hu: "swapExactIn: {in} be, {out} ki, minimummal és határidővel" },
  gas_line: { en: "Estimated gas: ≈ {n}k{extra} (≈ {cost}).", hu: "Becsült gáz: ≈ {n} ezer{extra} (≈ {cost})." },
  gas_approve: { en: " + {n}k per allowance", hu: " + {n} ezer engedélyenként" },
  gas_note: {
    en: "The gas limit sent is the estimate + 20%: with a time-dependent fee the estimate can change by the time of the block.",
    hu: "A küldött gázkeret a becslés + 20%: az időfüggő díj miatt a becslés a blokkig változhat.",
  },

  // Liquidity
  lp_h: { en: "Liquidity", hu: "Likviditás" },
  lp_share: { en: "Your share", hu: "Részesedésed" },
  lp_value: { en: "Worth now", hu: "Értéke most" },
  lp_fees: { en: "Accrued fees", hu: "Felgyűlt díj" },
  lp_fees_note: { en: "paid out when you remove (or add again)", hu: "kivételkor vagy újabb hozzáadáskor kapod meg" },
  lp_go: { en: "Remove in My positions →", hu: "Kivétel a Pozícióimban →" },
  lp_none: { en: "You have no position in this pool.", hu: "Ebben a poolban nincs pozíciód." },
  lp_connect: { en: "Connect a wallet.", hu: "Csatlakoztass tárcát." },
  lp_anyone: { en: "Anyone can add liquidity, always to the full price range, at the current price.", hu: "Bárki adhat likviditást, mindig a teljes ártartományba, a mostani áron." },
  add_h: { en: "Add", hu: "Hozzáadás" },
  add_hint: { en: "Type either amount: the other follows from the current price.", hu: "Írd be bármelyik összeget: a másik a mostani árból jön." },
  add_in: { en: "Goes in", hu: "Bekerül" },
  add_max: { en: "allowance with 1% headroom: {n} {sym}", hu: "az engedély 1% ráhagyással: {n} {sym}" },
  add_min: { en: "at least 99% of both must go in, otherwise it reverts", hu: "mindkettőből legalább 99%-nak be kell kerülnie, különben visszafordul" },
  add_share: { en: "Your share after", hu: "Részesedésed utána" },
  b_add: { en: "Add liquidity", hu: "Hozzáadás" },

  // New pool
  h_create: { en: "Open a new pool", hu: "Új pool nyitása" },
  p_create: {
    en: "The pool opens between two ERC-20 tokens, with the hook. Opening and the first liquidity are one transaction, so nobody can open it before you at a wrong price. The ten-minute window starts the moment it opens.",
    hu: "A pool két ERC-20 token között nyílik, a hookkal. A nyitás és az első likviditás egyetlen tranzakció, így senki nem nyithatja meg előtted rossz áron. A nyitás pillanatától indul a tízperces ablak.",
  },
  cf_tok: { en: "Token address", hu: "A token címe" },
  cf_pair: { en: "Paired with", hu: "Párja" },
  cf_custom: { en: "Custom address", hu: "Egyéni cím" },
  cf_custom_f: { en: "The paired token's address", hu: "A pártoken címe" },
  cf_amt: { en: "{sym} into the pool", hu: "{sym} a poolba" },
  cf_token: { en: "token", hu: "token" },
  cf_info: { en: "{name} ({sym}) · {dec} decimals{pool}", hu: "{name} ({sym}) · {dec} tizedesjegy{pool}" },
  cf_has_pool: { en: " · already has a pool with this pair", hu: " · ezzel a párral már van poolja" },
  cf_price: { en: "Opening price", hu: "Nyitó ár" },
  cf_calc: {
    en: "the router computes it the same way from the two amounts; the pool may take a few wei less",
    hu: "a router ugyanígy számolja a két összegből; a pool néhány wei-vel kevesebbet vehet el",
  },
  sch_h: { en: "The fee over time, and what an early buyer gets", hu: "A díj menete, és mit kap egy korai vevő" },
  sch_p: {
    en: "A buy of {n} {sym} (a tenth of the pool's {sym}) in this pool, if nobody trades before it. The fee goes to the LPs, that is, to whoever opened the pool.",
    hu: "Egy {n} {sym} értékű vétel (a pool {sym}-jének tizede) ebben a poolban, ha előtte senki nem cserél. A díj az LP-ké, vagyis a pool nyitójáé.",
  },
  sch_sample: { en: "Sample: 1,000 {quote} + 1,000,000 tokens. Type your own amounts.", hu: "Minta: 1000 {quote} + 1 000 000 token. Írd be a saját összegeidet." },
  sch_when: { en: "When", hu: "Mikor" },
  sch_fee: { en: "Fee", hu: "Díj" },
  sch_lp: { en: "To the LPs", hu: "Az LP-knek" },
  sch_gets: { en: "Buyer gets", hu: "A vevő kap" },
  sch_open: { en: "in the opening block", hu: "a nyitás blokkjában" },
  ru_h: { en: "Rules", hu: "Szabályok" },
  ru_1: {
    en: "The fee is 50% at opening and falls evenly to 0.3% over 10 minutes. After that it is always 0.3%. The numbers are fixed in the hook: nobody can change them, not even you.",
    hu: "A díj induláskor 50%, és 10 perc alatt egyenletesen csökken 0,3%-ra. Utána mindig 0,3%. A számok a hookban rögzítettek, senki nem módosíthatja őket, te sem.",
  },
  ru_2: {
    en: "The fee goes to the LPs. At opening you are the only LP, so the early buyers' fees come to you. You get them when you remove, together with the liquidity.",
    hu: "A díj az LP-ké. Nyitáskor te vagy az egyetlen LP, így a korai vevők díja hozzád kerül. Kivételkor kapod meg, a likviditással együtt.",
  },
  ru_3: {
    en: "The liquidity covers the full price range, as in a v2 pool. You can remove it any time, there is no lock.",
    hu: "A likviditás a teljes ártartományba kerül, mint egy v2-es poolban. Bármikor kiveheted, nincs zár.",
  },
  ru_4: {
    en: "With the hook a token pair can have only one pool (the key would be the same).",
    hu: "A hookkal egy tokenpárnak csak egy poolja lehet (a kulcs ugyanaz lenne).",
  },
  ce_tok: { en: "Enter the token's address.", hu: "Add meg a token címét." },
  ce_addr: { en: "The token address is not valid.", hu: "A token címe nem érvényes." },
  ce_pair_addr: { en: "Enter a valid address for the paired token.", hu: "Adj meg érvényes címet a pártokennek." },
  ce_same: { en: "The two tokens must be different.", hu: "A két tokennek különbözőnek kell lennie." },
  ce_loading: { en: "Loading the token's data…", hu: "A token adatainak betöltése…" },
  ce_notoken: { en: "There is no ERC-20 token at {addr}.", hu: "A(z) {addr} címen nincs ERC-20 token." },
  ce_exists: { en: "The {pair} pool already exists with the hook.", hu: "A(z) {pair} pool már megvan a hookkal." },
  ce_amt: { en: "Enter how much {sym} goes into the pool.", hu: "Add meg, mennyi {sym} kerüljön a poolba." },
  ce_num: { en: "The {sym} amount is not a valid number.", hu: "A(z) {sym} összege nem érvényes szám." },
  ce_range: { en: "This ratio would be too extreme a price.", hu: "Ez az arány túl szélsőséges ár lenne." },
  ce_zero: { en: "These amounts give no liquidity.", hu: "Ennyiből nem jön ki likviditás." },
  ce_bal: { en: "You do not have that much {sym}: you have {have}.", hu: "Nincs ennyi {sym}-d: {have} van." },
  cs_create: { en: "createPool: opening and the first liquidity, one transaction", hu: "createPool: a pool nyitása és az első likviditás, egy tranzakció" },
  b_create: { en: "Open the pool", hu: "Pool nyitása" },

  // Positions
  h_pos: { en: "My positions", hu: "Pozícióim" },
  p_pos: {
    en: "In v4 the fee does not go into the pool's reserves: it accrues on your position separately. In the PoolManager the position belongs to the router, marked with your address (salt), so only you can remove it.",
    hu: "A v4-ben a díj nem a pool tartalékába kerül, hanem külön gyűlik a pozíciódon. A PoolManagerben a pozíció a routeré, a te címeddel megjelölve (salt), így csak te veheted ki.",
  },
  pos_connect: { en: "Connect a wallet to see your positions.", hu: "Csatlakoztass tárcát a pozícióidhoz." },
  pos_none: { en: "No position yet. Open a pool, or add liquidity to one.", hu: "Még nincs pozíciód. Nyiss poolt, vagy adj likviditást egy meglévőhöz." },
  pos_share: { en: "Share", hu: "Részesedés" },
  pos_now: { en: "Liquidity now", hu: "Likviditás most" },
  pos_range: { en: "Range", hu: "Tartomány" },
  pos_full: { en: "full", hu: "teljes" },
  pos_open: { en: "Open the pool →", hu: "A pool megnyitása →" },
  rm_get: { en: "You receive", hu: "Kivételkor kapsz" },
  rm_note: {
    en: "the chosen part of the liquidity and all accrued fees; at least 99% of it, otherwise it reverts",
    hu: "a likviditás választott része és a teljes felgyűlt díj; legalább 99%-a, különben visszafordul",
  },
  b_rm_all: { en: "Remove all", hu: "Teljes kivétel" },
  b_rm_part: { en: "Remove {pct}", hu: "{pct} kivétele" },
  rm_gas: { en: "No allowance needed. Estimated gas: ≈ {n}k (≈ {cost}).", hu: "Engedély nem kell. Becsült gáz: ≈ {n} ezer (≈ {cost})." },

  // Transactions
  lb_approve: { en: "Allowance of {amount} {sym}", hu: "Engedély: {amount} {sym}" },
  dn_approve: { en: "Allowance set: {amount} {sym} for the router. {next}", hu: "Az engedély kész: {amount} {sym} a routernek. {next}" },
  nx_swap: { en: "Next: the swap.", hu: "Következik a csere." },
  nx_add: { en: "Next: the next step under Add.", hu: "Következik a Hozzáadás következő lépése." },
  nx_create: { en: "Next: the next step on the right.", hu: "Következik a jobb oldali következő lépés." },
  lb_buy: { en: "Buying {sym}", hu: "{sym} vétele" },
  lb_sell: { en: "Selling {sym}", hu: "{sym} eladása" },
  dn_swap: { en: "Done{fee}: {in} {inSym} → {out} {outSym}.", hu: "Kész{fee}: {in} {inSym} → {out} {outSym}." },
  dn_fee: { en: " with a {fee} fee", hu: ", {fee} díjjal" },
  lb_add: { en: "Adding liquidity ({pair})", hu: "Likviditás hozzáadása ({pair})" },
  dn_add: { en: "Done: {a} {as} + {b} {bs} in the pool, L = {L}.{fees}", hu: "Kész: {a} {as} + {b} {bs} a poolban, L = {L}.{fees}" },
  dn_add_fees: {
    en: " The fees accrued on your position until now ({a} {as} + {b} {bs}) were paid out at the same time.",
    hu: " A pozíciódon addig felgyűlt díjat ({a} {as} + {b} {bs}) a PoolManager egyúttal kifizette.",
  },
  lb_remove: { en: "Removing liquidity ({pair})", hu: "Likviditás kivétele ({pair})" },
  dn_remove: {
    en: "Done: {a} {as} and {b} {bs} to your wallet (with the accrued fees), L = {L}.",
    hu: "Kész: {a} {as} és {b} {bs} a tárcádba (a felgyűlt díjjal együtt), L = {L}.",
  },
  lb_create: { en: "Opening the {pair} pool", hu: "A(z) {pair} pool nyitása" },
  dn_create: {
    en: "Done: the {pair} pool is open with {a} {as} + {b} {bs}, L = {L}. The ten-minute window has started, the fee is 50%.",
    hu: "Kész: a(z) {pair} pool nyitva, benne {a} {as} + {b} {bs}, L = {L}. Elindult a tízperces ablak, a díj 50%.",
  },
  e_no_pool: { en: "no pool is open.", hu: "nincs megnyitva pool." },
  e_amount: { en: "enter a valid amount.", hu: "adj meg érvényes összeget." },
  e_no_pos: { en: "you have no position in this pool.", hu: "ebben a poolban nincs pozíciód." },

  // The contracts' errors (see errorText in common.js)
  hint_Expired: { en: "the deadline passed", hu: "lejárt a határidő" },
  hint_NativeNotSupported: { en: "the router does not handle native HYPE", hu: "a router nem kezel natív HYPE-ot" },
  hint_ZeroAmount: { en: "the amount is zero", hu: "az összeg nulla" },
  hint_PriceOutOfRange: { en: "the ratio of the two amounts is too extreme a price", hu: "a két összeg aránya túl szélsőséges ár" },
  hint_ZeroLiquidity: { en: "the amounts give no liquidity", hu: "az összegekből nem jön ki likviditás" },
  hint_PoolNotFound: { en: "there is no such pool", hu: "nincs ilyen pool" },
  hint_TooLittleReceived: {
    en: "at least {min} {sym} was required, but only {got} {sym} would have come: the price moved",
    hu: "legalább {min} {sym} kellett volna, de csak {got} {sym} jött volna: az ár elmozdult",
  },
  hint_TooLittleAdded: {
    en: "at least {min} {sym} had to go in, but only {got} {sym} would have: the price moved",
    hu: "legalább {min} {sym}-nek kellett volna bekerülnie, de csak {got} {sym} került volna: az ár elmozdult",
  },
  hint_NotEnoughLiquidity: { en: "your position has L = {have}, less than the {want} requested", hu: "a pozíciódban L = {have}, kevesebb a kért {want}-nél" },
  hint_NotPoolManager: { en: "only the PoolManager can call this", hu: "ezt csak a PoolManager hívhatja" },
  hint_OnlyRouter: { en: "only the Garden v4 router can open a pool with the hook", hu: "a hookkal csak a Garden v4 router nyithat poolt" },
  hint_NotDynamicFee: { en: "the pool must have a dynamic fee", hu: "a poolnak dinamikus díjúnak kell lennie" },
  hint_WrongTickSpacing: { en: "the tick spacing must be 60", hu: "a tickköznek 60-nak kell lennie" },
  hint_UnknownPool: { en: "the hook does not know this pool", hu: "a hook nem ismeri ezt a poolt" },
  hint_HookNotImplemented: { en: "this hook point is off", hu: "ez a hookpont ki van kapcsolva" },
  hint_PoolAlreadyInitialized: {
    en: "this pool is already open (with the hook, a pair can have only one pool)",
    hu: "ez a pool már nyitva van (a hookkal egy párnak csak egy poolja lehet)",
  },
  hint_PoolNotInitialized: { en: "this pool is not open", hu: "ez a pool nincs megnyitva" },
  hint_CurrenciesOutOfOrderOrEqual: { en: "the two tokens ({a}, {b}) are the same or in the wrong order", hu: "a két token ({a}, {b}) azonos vagy rossz sorrendben van" },
  hint_WrappedError: { en: "the hook refused it ({inner})", hu: "a hook visszautasította ({inner})" },
  hint_SafeERC20FailedOperation: { en: "the transfer of {token} failed", hu: "a(z) {token} átutalása nem sikerült" },
};

const MULTICALL = "0xcA11bde05977b3631167028862bE2a173976CA11"; // the same address on every chain (on anvil: copied)
const E18 = 10n ** 18n;
const DAY = 24 * 3600;

// The hook's constants (AntiSniperHook). Fees in pips: 1,000,000 = 100%.
const START_FEE = 500_000n, BASE_FEE = 3_000n, WINDOW = 600, PIPS = 1_000_000n;
const DYNAMIC_FEE = 0x800000, TICK_SPACING = 60, TICK_MAX = 887220;
// √P · 2⁹⁶ at the two ends of the full range: TickMath.getSqrtPriceAtTick(∓887,220).
const SQRT_A = 4306310044n, SQRT_B = 1457652066949847389969617340386294118487833376468n;
const Q96 = 1n << 96n;
const BPS = 10_000n;
const ADD_SLIP_BPS = 100n; // adding and removing: at least 99% of the expected amounts must go in or come out
const DEADLINE = 20 * 60; // a transaction's deadline: 20 minutes
const GAS_HEADROOM = 120n; // the gas limit sent: the estimate + 20% (the fee, and so the gas, depends on the block time)

// Gas for the notes under the buttons, measured with a little headroom (the limit sent is estimated anew).
// The first swap or removal in a new pool costs more (testnet: buy 162k, remove 183k; anvil: 128k–144k, 146k).
const GAS = { approve: 50_000n, swap: 170_000n, create: 450_000n, add: 220_000n, remove: 200_000n };

// Our own wallets get a name instead of a long address. The deployer (gardener) comes from the deployment file.
const DEMO_WALLETS = {
  "0x2C0dD12049d7ec7aA71Df4E4E3C47b9aF97719b9": "demo-1",
  "0xcF1790E29659A6b2e6f5648c6559b72D3E70B968": "demo-2",
};
const OTHER_COLORS = ["var(--t-o1)", "var(--t-o2)", "var(--t-o3)"];

const KEY = "(address currency0, address currency1, uint24 fee, int24 tickSpacing, address hooks)";
const ERC20_ERRORS = [
  "error ERC20InsufficientBalance(address sender, uint256 balance, uint256 needed)",
  "error ERC20InsufficientAllowance(address spender, uint256 allowance, uint256 needed)",
  "error ERC20InvalidReceiver(address receiver)",
];
const ROUTER_EVENTS = [
  "event PoolCreated(bytes32 indexed id, address indexed creator, uint160 sqrtPriceX96, uint128 liquidity, uint256 amount0, uint256 amount1)",
  "event LiquidityAdded(bytes32 indexed id, address indexed user, uint128 liquidity, uint256 amount0, uint256 amount1, uint256 fees0, uint256 fees1)",
  "event LiquidityRemoved(bytes32 indexed id, address indexed user, uint128 liquidity, uint256 amount0, uint256 amount1)",
  "event Swapped(bytes32 indexed id, address indexed user, bool zeroForOne, uint256 amountIn, uint256 amountOut)",
];
// The PoolManager's Swap event: only this one carries the fee of the swap.
const SWAP_EVENT = "event Swap(bytes32 indexed id, address indexed sender, int128 amount0, int128 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick, uint24 fee)";
// The hook's errors. Its NotPoolManager has the same signature as the router's, so it is listed once (with the router's).
const HOOK_ERRORS = ["error OnlyRouter()", "error NotDynamicFee()", "error WrongTickSpacing()", "error UnknownPool()", "error HookNotImplemented()"];
// The router calls the PoolManager, the hook and the tokens, so their errors can come from here too.
const ROUTER_ABI = [
  "function poolCount() view returns (uint256)",
  "function pools(uint256 index) view returns (address currency0, address currency1, uint24 fee, int24 tickSpacing, address hooks)",
  `function poolState(${KEY} key) view returns (uint160 sqrtPriceX96, int24 tick, uint128 liquidity)`,
  `function position(${KEY} key, address user) view returns (uint128 liquidity, uint256 fees0, uint256 fees1)`,
  `function quoteExactIn(${KEY} key, bool zeroForOne, uint256 amountIn) returns (uint256 amountOut)`,
  `function createPool(${KEY} key, uint256 amount0, uint256 amount1, uint256 deadline) returns (uint128 liquidity)`,
  `function addLiquidity(${KEY} key, uint256 amount0Max, uint256 amount1Max, uint256 amount0Min, uint256 amount1Min, uint256 deadline) returns (uint128 liquidity)`,
  `function removeLiquidity(${KEY} key, uint128 liquidity, uint256 amount0Min, uint256 amount1Min, uint256 deadline) returns (uint256 amount0, uint256 amount1)`,
  `function swapExactIn(${KEY} key, bool zeroForOne, uint256 amountIn, uint256 amountOutMin, uint256 deadline) returns (uint256 amountOut)`,
  ...ROUTER_EVENTS,
  "error Expired()",
  "error NotPoolManager()",
  "error NativeNotSupported()",
  "error ZeroAmount()",
  "error PriceOutOfRange()",
  "error ZeroLiquidity()",
  "error PoolNotFound()",
  "error TooLittleReceived(uint256 minimum, uint256 received)",
  "error TooLittleAdded(uint256 minimum, uint256 added)",
  "error NotEnoughLiquidity(uint128 available, uint128 requested)",
  "error QuoteResult(uint256 amountOut)",
  ...HOOK_ERRORS,
  "error PoolAlreadyInitialized()",
  "error PoolNotInitialized()",
  "error CurrenciesOutOfOrderOrEqual(address currency0, address currency1)",
  "error WrappedError(address target, bytes4 selector, bytes reason, bytes details)",
  "error SafeERC20FailedOperation(address token)",
  ...ERC20_ERRORS,
];
const HOOK_ABI = ["function startOf(bytes32 id) view returns (uint256)", "error NotPoolManager()", ...HOOK_ERRORS];
const TOKEN_ABI = [
  "function symbol() view returns (string)",
  "function name() view returns (string)",
  "function decimals() view returns (uint8)",
  "function balanceOf(address account) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 value) returns (bool)",
  ...ERC20_ERRORS,
];
const MULTICALL_ABI = [
  "function aggregate3((address target, bool allowFailure, bytes callData)[] calls) payable returns ((bool success, bytes returnData)[] returnData)",
  "function getCurrentBlockTimestamp() view returns (uint256)",
  "function getBasefee() view returns (uint256)",
];

const routerI = new ethers.Interface(ROUTER_ABI);
const hookI = new ethers.Interface(HOOK_ABI);
const tokenI = new ethers.Interface(TOKEN_ABI);
const multicallI = new ethers.Interface(MULTICALL_ABI);
// The router's events and the PoolManager's Swap in one interface, so one eth_getLogs fetches and decodes them.
const eventsI = new ethers.Interface([...ROUTER_EVENTS, SWAP_EVENT]);
const multicall = new ethers.Contract(MULTICALL, MULTICALL_ABI, provider);

let D = null; // the deployment file: contract addresses and the start block

// The page state. `data` is the last load (see load); `add` and `f` hold the fields as typed.
const state = {
  account: null,
  data: null,
  view: "pools", cur: null,
  side: "buy", amt: "", slipBps: 100n,
  add: { base: "", quote: "", last: "quote" }, // last: the field typed last; the other follows from the price
  rmPct: 100n,
  f: { tok: "", pair: "pollen", custom: "", amtA: "", amtB: "" },
};

// ---------- Helpers ----------

function nameOf(address) {
  const names = { [D.deployer]: "gardener", [D.v4Router]: "GardenV4Router", ...DEMO_WALLETS };
  return names[address] ?? null;
}
const walletLabel = (address) => (nameOf(address) ?? short(address)) + (address === state.account ? ` (${t("you")})` : "");
const whoHtml = (address) => addrLink(address, walletLabel(address));
// Large token amounts with an "M" (the launcher's and the curve's tokens come in hundreds of millions).
function fmtAmt(wei, tk) {
  const n = toNum(wei, tk.decimals);
  return Math.abs(n) >= 1e6 ? (n / 1e6).toLocaleString(locale(), { maximumFractionDigits: 2 }) + " M" : fmt(n);
}
const amtHtml = (wei, tk) => `${fmtAmt(wei, tk)} ${tk.symbol}`;
const pct = (n) => (n === null || !isFinite(n) ? "–" : (n * 100).toLocaleString(locale(), { maximumFractionDigits: n !== 0 && Math.abs(n) < 0.01 ? 3 : 2 }) + "%");
const feePct = (pips) => pct(Number(pips) / 1e6);
const share = (part, whole) => (whole === 0n ? 0 : Number((part * 1_000_000n) / whole) / 1e6);
const mmss = (s) => {
  const v = Math.max(0, Math.floor(s));
  return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, "0")}`;
};
// The exact value (for an input field or a "done" message), with the language's decimal mark.
function exact(wei, decimals = 18) {
  const text = ethers.formatUnits(wei, decimals).replace(/\.0$/, "");
  return getLang() === "hu" ? text.replace(".", ",") : text;
}
const gasCost = (gas) => `${fmt(toNum(gas * (state.data?.basefee || 100_000_000n)))} ${CHAIN.currency.symbol}`;

function ago(time) {
  if (!time) return "";
  const s = Math.max(0, now() - time);
  if (s < 60) return t("ago_now");
  if (s < 3600) return t("ago_min", { n: Math.floor(s / 60) });
  if (s < DAY) return t("ago_hour", { n: Math.floor(s / 3600) });
  if (s < 2 * DAY) return t("ago_yesterday");
  return t("ago_day", { n: Math.floor(s / DAY) });
}

// The chain's time: the block time read at loading, plus the time since. (On a local test chain the clock can be
// moved forward, so the computer's clock is not used for the fee.)
function now() {
  if (!state.data) return Date.now() / 1000;
  return state.data.chainNow + (Date.now() - state.data.loadedAt) / 1000;
}
// A deadline 20 minutes ahead. The later of the chain's and the computer's clock: an idle local chain's last block
// can be old, while its next block gets the computer's time.
const deadline = () => BigInt(Math.floor(Math.max(now(), Date.now() / 1000)) + DEADLINE);

// A number typed with a comma or a dot. Empty: 0n. Not a number or too many decimals: null.
function parseOrNull(text, decimals = 18) {
  const clean = String(text).replace(/\s/g, "").replace(",", ".");
  if (clean === "") return 0n;
  if (!/^\d*\.?\d*$/.test(clean) || clean === ".") return null;
  try {
    return ethers.parseUnits(clean, decimals);
  } catch {
    return null;
  }
}
const addressOrNull = (text) => (ethers.isAddress(text.trim()) ? ethers.getAddress(text.trim()) : null);

function colorFor(symbol) {
  let h = 0;
  for (const ch of symbol) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return OTHER_COLORS[h % OTHER_COLORS.length];
}
const av = (tk, s = 28) => `<span class="av" style="--c:${tk.color};--s:${s}px">${tk.initials}</span>`;
const pairAv = (p, s = 30) => `<span class="pair" style="--s:${s}px">${av(p.base, s)}${av(p.quote, s)}</span>`;
const badge = (cls, text) => `<span class="badge ${cls}">${text}</span>`;
const kv = (k, v, cls = "", sub = false) => `<div class="${sub ? "sub" : ""}"><span class="k">${k}</span><span class="v ${cls}">${v}</span></div>`;
const connectBtn = (cls = "btn btn-primary btn-block") => `<button class="${cls}" data-action="connect">${t("connect")}</button>`;
// A main button's place: connect first, then the right network, then the button itself.
function actionBtn(html, cls = "btn btn-primary btn-block") {
  if (!state.account) return connectBtn(cls);
  if (!onRightChain()) return `<button class="${cls}" data-action="switch-net">${t("switch_net")}</button>`;
  return html;
}
// Writes a block only when its content changed: the parts redrawn every second keep their buttons clickable.
const lastHtml = new WeakMap();
function setHtml(el, html) {
  if (el && lastHtml.get(el) !== html) {
    el.innerHTML = html;
    lastHtml.set(el, html);
  }
}

const cur = () => state.data?.byId.get(state.cur) ?? null;
const tok = (address) => state.data?.tokens.get(address) ?? null;
const routerC = () => new ethers.Contract(D.v4Router, ROUTER_ABI, provider);
const pairName = (p) => `${p.base.symbol} / ${p.quote.symbol}`; // escaped, for HTML
const rawPair = (p) => `${p.base.rawSymbol} / ${p.quote.rawSymbol}`; // raw, for notices (they are escaped whole)

// The context of the transaction being prepared: which token each minimum is in, for the error texts.
// Set by each check before a call, and kept until the next one (the error text is made after the action returns).
let errCtx = null;
const unitOf = (minimum) => errCtx?.mins.find(([m]) => m === minimum)?.[1] ?? errCtx?.mins[0]?.[1] ?? { rawSymbol: "", decimals: 18 };

// Error arguments in readable form for the hint texts (see errorText in common.js). Raw text: the notice escapes it.
Object.assign(errorFormats, {
  TooLittleReceived: ([minimum, received]) => {
    const tk = unitOf(minimum);
    return { min: exact(minimum, tk.decimals), got: exact(received, tk.decimals), sym: tk.rawSymbol };
  },
  TooLittleAdded: ([minimum, added]) => {
    const tk = unitOf(minimum);
    return { min: exact(minimum, tk.decimals), got: exact(added, tk.decimals), sym: tk.rawSymbol };
  },
  NotEnoughLiquidity: ([available, requested]) => ({ have: String(available), want: String(requested) }),
  CurrenciesOutOfOrderOrEqual: ([a, b]) => ({ a: short(a), b: short(b) }),
  WrappedError: ([, selector, reason]) => {
    let inner = selector;
    try {
      inner = hookI.parseError(reason)?.name ?? selector;
    } catch {
      // not one of the hook's errors
    }
    return { inner };
  },
  SafeERC20FailedOperation: ([token]) => ({ token: tok(token)?.rawSymbol ?? short(token) }),
});

// ---------- The pool's math (the same rounding as v4-core) ----------

const ceilDiv = (a, b) => (a + b - 1n) / b;
function isqrt(n) {
  if (n < 2n) return n;
  let x = n, y = (x + 1n) / 2n;
  while (y < x) {
    x = y;
    y = (n / y + y) / 2n;
  }
  return x;
}
// The fee in pips, t seconds after opening (the hook's feeAt).
function feeAt(s) {
  const e = BigInt(Math.max(0, Math.floor(s)));
  return e >= BigInt(WINDOW) ? BASE_FEE : BASE_FEE + ((START_FEE - BASE_FEE) * (BigInt(WINDOW) - e)) / BigInt(WINDOW);
}
// The opening price from the two amounts, as the router computes it: √P · 2⁹⁶ = ⌊√(amount1 · 2¹⁹² / amount0)⌋.
const openPrice = (a0, a1) => isqrt((a1 << 192n) / a0);
const liq0 = (lo, hi, a0) => (a0 * ((lo * hi) / Q96)) / (hi - lo);
const liq1 = (lo, hi, a1) => (a1 * Q96) / (hi - lo);
function liquidityFor(sp, a0, a1) {
  const l0 = liq0(sp, SQRT_B, a0), l1 = liq1(SQRT_A, sp, a1);
  return l0 < l1 ? l0 : l1;
}
// The amounts of the [lo, hi] part of L (the pool rounds up what it takes, down what it pays).
const amount0 = (lo, hi, L, up) => {
  const n = (L << 96n) * (hi - lo);
  return up ? ceilDiv(ceilDiv(n, hi), lo) : n / hi / lo;
};
const amount1 = (lo, hi, L, up) => (up ? ceilDiv(L * (hi - lo), Q96) : (L * (hi - lo)) / Q96);
// The tokens behind L at the price √P (the full range).
const holdings = (sp, L, up = false) => ({ a0: amount0(sp, SQRT_B, L, up), a1: amount1(SQRT_A, sp, L, up) });
// An exact-input swap in the full range (one SwapMath step). The fee comes off the input.
function swapOut(sp, L, zeroForOne, amountIn, fee) {
  if (L === 0n || amountIn <= 0n) return null;
  const lessFee = (amountIn * (PIPS - fee)) / PIPS;
  if (zeroForOne) {
    const n1 = L << 96n;
    const next = ceilDiv(n1 * sp, n1 + lessFee * sp);
    return { out: amount1(next, sp, L, false), fee: amountIn - lessFee, next };
  }
  const next = sp + (lessFee << 96n) / L;
  return { out: amount0(sp, next, L, false), fee: amountIn - lessFee, next };
}

// ---------- A pool seen as "base / quote" ----------
// In the PoolKey the token with the smaller address is currency0. The page shows prices in POLLEN when the pair has
// it, else in NECTAR, else in currency1: that token is the "quote", the other the "base".

function splitPair(c0, c1) {
  const quote = [D.pollen, D.nectar].find((q) => q === c0 || q === c1) ?? c1;
  return { quote, base: quote === c0 ? c1 : c0, baseIs0: quote !== c0 };
}
const roles = (p, a0, a1) => (p.baseIs0 ? { base: a0, quote: a1 } : { base: a1, quote: a0 });
const ordered = (p, base, quote) => (p.baseIs0 ? [base, quote] : [quote, base]); // [amount0, amount1]
// A buy pays the quote token in: the swap goes 0 → 1 when the quote is currency0.
const zeroForOneOf = (p, buy) => (buy ? !p.baseIs0 : p.baseIs0);
// The price in quote tokens for one base token (floating point, only for display).
function priceOf(p, sp = p.sqrtP) {
  const r = (Number(sp) / 2 ** 96) ** 2 * 10 ** (p.t0.decimals - p.t1.decimals); // currency1 per currency0
  return p.baseIs0 ? r : 1 / r;
}
const reserves = (p) => {
  const h = holdings(p.sqrtP, p.L);
  return roles(p, h.a0, h.a1);
};
const ageOf = (p) => now() - p.start;
const inWindow = (p) => ageOf(p) < WINDOW;
function feeBadge(p) {
  const a = ageOf(p);
  return a < WINDOW ? badge("warn", t("b_window", { fee: feePct(feeAt(a)), left: mmss(WINDOW - a) })) : badge("good", t("b_base"));
}
const keyOf = (k) => ({ currency0: k[0], currency1: k[1], fee: Number(k[2]), tickSpacing: Number(k[3]), hooks: k[4] });
const poolIdOf = (key) =>
  ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(
    ["address", "address", "uint24", "int24", "address"], [key.currency0, key.currency1, key.fee, key.tickSpacing, key.hooks]));
// The key of a pool with our hook for two tokens (the order is set by the addresses).
function keyFor(a, b) {
  const [c0, c1] = BigInt(a) < BigInt(b) ? [a, b] : [b, a];
  return { currency0: c0, currency1: c1, fee: DYNAMIC_FEE, tickSpacing: TICK_SPACING, hooks: D.antiSniperHook };
}

// ---------- Reading the chain ----------

// Many reads in one eth_call. One failing call does not spoil the others: it comes back as null.
// A call to an address without code "succeeds" with empty data; that is null too.
async function readMany(calls) {
  if (calls.length === 0) return [];
  const results = await multicall.aggregate3.staticCall(
    calls.map(([target, iface, fn, args = []]) => ({ target, allowFailure: true, callData: iface.encodeFunctionData(fn, args) })),
  );
  return results.map(([success, data], i) => {
    if (!success) return null;
    const [, iface, fn] = calls[i];
    try {
      const result = iface.decodeFunctionResult(fn, data);
      return result.length === 1 ? result[0] : result;
    } catch {
      return null;
    }
  });
}

// Every event since the deployment, in one call. We ask the RPC directly, because ethers' Log object drops
// blockTimestamp, which the node does return: so no block has to be fetched just for its time.
async function getLogs(addresses) {
  const topics = [[]];
  eventsI.forEachEvent((event) => topics[0].push(event.topicHash));
  const logs = await provider.send("eth_getLogs", [{ address: addresses, topics, fromBlock: ethers.toQuantity(D.startBlock), toBlock: "latest" }]);
  return logs.map((log) => {
    const parsed = eventsI.parseLog(log);
    return {
      name: parsed.name,
      args: parsed.args,
      address: ethers.getAddress(log.address),
      time: log.blockTimestamp ? Number(log.blockTimestamp) : null,
      tx: log.transactionHash,
    };
  });
}

const TOKEN_READS = (address, owner) => [
  [address, tokenI, "symbol"], [address, tokenI, "name"], [address, tokenI, "decimals"],
  [address, tokenI, "balanceOf", [owner]], [address, tokenI, "allowance", [owner, D.v4Router]],
];
// A token from its five reads. Without a symbol or decimals it is not an ERC-20 token (isToken false); a pool's
// token still gets a usable stand-in, so the page does not break on an odd token.
function tokenOf(address, [symbol, name, decimals, balance, allowance]) {
  const isToken = symbol !== null && decimals !== null;
  const raw = isToken ? String(symbol) : short(address);
  const own = { [D.pollen]: "var(--t-pollen)", [D.nectar]: "var(--t-nectar)" }[address];
  return {
    address, isToken, rawSymbol: raw, symbol: esc(raw), initials: esc(raw.slice(0, 4)),
    rawName: name ?? raw, name: esc(name ?? raw), decimals: isToken ? Number(decimals) : 18,
    balance: balance ?? 0n, allowance: allowance ?? 0n, color: own ?? colorFor(raw.trim().toUpperCase()),
  };
}
// The addresses typed into the new-pool form: they are read with everything else, so their balances stay fresh.
const formAddresses = () => [addressOrNull(state.f.tok), state.f.pair === "custom" ? addressOrNull(state.f.custom) : null].filter(Boolean);

// The whole state, read again: three Multicall3 calls and one eth_getLogs.
async function load(account) {
  const owner = account ?? ethers.ZeroAddress; // without a wallet the zero address's balances (0) keep the code simple
  const [[count, chainNow, basefee], logs] = await Promise.all([
    readMany([
      [D.v4Router, routerI, "poolCount"],
      [MULTICALL, multicallI, "getCurrentBlockTimestamp"],
      [MULTICALL, multicallI, "getBasefee"],
    ]),
    getLogs([D.v4Router, D.poolManager]),
  ]);
  if (count === null) throw new Error(t("err_router"));
  // Only the pools with our hook, a dynamic fee and a tick spacing of 60. (The router serves any v4 pool, but this
  // page is about the hook's pools; and with our hook only this router can open a pool, so the list is complete.)
  const keys = (await readMany(Array.from({ length: Number(count) }, (_, i) => [D.v4Router, routerI, "pools", [i]])))
    .filter(Boolean).map(keyOf)
    .filter((k) => k.hooks === D.antiSniperHook && k.fee === DYNAMIC_FEE && k.tickSpacing === TICK_SPACING);

  const addresses = [...new Set([D.pollen, D.nectar, ...keys.flatMap((k) => [k.currency0, k.currency1]), ...formAddresses()])];
  const PER_POOL = 3, PER_TOKEN = 5;
  const r = await readMany([
    ...keys.flatMap((k) => [
      [D.v4Router, routerI, "poolState", [k]],
      [D.antiSniperHook, hookI, "startOf", [poolIdOf(k)]],
      [D.v4Router, routerI, "position", [k, owner]],
    ]),
    ...addresses.flatMap((a) => TOKEN_READS(a, owner)),
  ]);
  // A pool's token always gets an entry; a typed address that is not a token goes to `bad`.
  const tokens = new Map(), bad = new Set();
  const poolTokens = new Set([D.pollen, D.nectar, ...keys.flatMap((k) => [k.currency0, k.currency1])]);
  addresses.forEach((a, i) => {
    const at = keys.length * PER_POOL + i * PER_TOKEN;
    const tk = tokenOf(a, r.slice(at, at + PER_TOKEN));
    if (tk.isToken || poolTokens.has(a)) tokens.set(a, tk);
    else bad.add(a);
  });

  const created = new Map(), userOfTx = new Map();
  for (const e of logs) {
    if (e.address !== D.v4Router) continue;
    if (e.name === "PoolCreated") created.set(e.args.id, e);
    if (e.name === "Swapped") userOfTx.set(`${e.tx}:${e.args.id}`, e.args.user);
  }
  const pools = keys.map((key, i) => {
    const [st, start, pos] = r.slice(i * PER_POOL, (i + 1) * PER_POOL);
    const id = poolIdOf(key), split = splitPair(key.currency0, key.currency1), c = created.get(id);
    return {
      id, key, baseIs0: split.baseIs0,
      t0: tokens.get(key.currency0), t1: tokens.get(key.currency1), base: tokens.get(split.base), quote: tokens.get(split.quote),
      sqrtP: st?.[0] ?? 0n, tick: st ? Number(st[1]) : 0, L: st?.[2] ?? 0n,
      start: Number(start ?? 0n),
      pos: { L: pos?.[0] ?? 0n, fees0: pos?.[1] ?? 0n, fees1: pos?.[2] ?? 0n },
      creator: c?.args.creator ?? null, createdTx: c?.tx ?? null,
      trades: [], feeBase: 0n, feeQuote: 0n, vol: 0n,
    };
  });
  const byId = new Map(pools.map((p) => [p.id, p]));

  // The swaps from the PoolManager's Swap event: the fee (in pips) is only there. The deltas are from the swapper's
  // side: negative = paid in. When the swap went through our router, the wallet comes from its Swapped event.
  let swaps = 0;
  for (const e of logs) {
    if (e.address !== D.poolManager || e.name !== "Swap") continue;
    const p = byId.get(e.args.id);
    if (!p) continue;
    swaps++;
    const { amount0: d0, amount1: d1, fee } = e.args;
    const zeroForOne = d0 < 0n;
    const amountIn = zeroForOne ? -d0 : -d1, amountOut = zeroForOne ? d1 : d0;
    const buy = zeroForOne === !p.baseIs0; // the quote token in, the base out
    const feeAmount = ceilDiv(amountIn * BigInt(fee), PIPS);
    if (buy) {
      p.feeQuote += feeAmount;
      p.vol += amountIn;
    } else {
      p.feeBase += feeAmount;
      p.vol += amountOut;
    }
    p.trades.push({ time: e.time, who: userOfTx.get(`${e.tx}:${e.args.id}`) ?? e.args.sender, buy, amountIn, amountOut, feeAmount, fee: BigInt(fee), tx: e.tx });
  }
  for (const p of pools) p.trades.reverse(); // the latest first

  return {
    pools, byId, tokens, swaps, bad,
    basefee: basefee ?? 0n,
    chainNow: Number(chainNow ?? Math.floor(Date.now() / 1000)), loadedAt: Date.now(),
  };
}

// A token typed into the new-pool form, read on its own (the next full load reads it too).
let probeSeq = 0;
async function probe(address) {
  const seq = ++probeSeq;
  const reads = await readMany(TOKEN_READS(address, state.account ?? ethers.ZeroAddress));
  if (!state.data || seq !== probeSeq) return; // another address was typed meanwhile
  const tk = tokenOf(address, reads);
  if (tk.isToken) state.data.tokens.set(address, tk);
  else state.data.bad.add(address);
  if (state.view === "create") liveCreate();
}

// ---------- The fee chart ----------

// The fee against the time since opening: the line, the swaps as dots, and "now" while it is on the chart.
// Without a pool (the new-pool view) only the line.
function feeChart(p) {
  const W = 640, H = 230, L = 44, Rp = 16, T = 20, B = 34, X1 = 720;
  const f = (s) => Number(feeAt(s)) / 1e6;
  const sx = (s) => (L + (Math.min(Math.max(s, 0), X1) / X1) * (W - L - Rp)).toFixed(1);
  const sy = (v) => (T + (1 - v / 0.5) * (H - T - B)).toFixed(1);
  const a = p ? ageOf(p) : -1;
  const line = `${sx(0)},${sy(f(0))} ${sx(WINDOW)},${sy(f(WINDOW))} ${sx(X1)},${sy(f(X1))}`;
  const yt = [0, 0.1, 0.2, 0.3, 0.4, 0.5], xt = [0, 120, 240, 360, 480, 600, 720];
  const am = Math.min(a, X1);
  const shade = a > 0 ? `<path d="M${sx(0)},${sy(0)} L${sx(0)},${sy(f(0))} L${sx(am)},${sy(f(am))} L${sx(am)},${sy(0)} Z" fill="var(--accent)" opacity=".16"/>` : "";
  const dots = p
    ? p.trades.filter((x) => x.time !== null && x.time - p.start <= X1).map((x) => {
      const s = x.time - p.start;
      const title = `${walletLabel(x.who)} · +${mmss(s)} · ${feePct(x.fee)}`;
      return `<circle cx="${sx(s)}" cy="${sy(Number(x.fee) / 1e6)}" r="5" fill="${x.buy ? "var(--info)" : "var(--bad)"}" stroke="var(--surface)" stroke-width="2"><title>${esc(title)}</title></circle>`;
    }).join("")
    : "";
  const right = a > 560;
  const nowMark = p && a <= X1
    ? `<line x1="${sx(a)}" x2="${sx(a)}" y1="${T - 6}" y2="${sy(0)}" stroke="var(--text)" stroke-width="1.2" stroke-dasharray="3 3"/>
    <circle cx="${sx(a)}" cy="${sy(f(a))}" r="6" fill="var(--accent)" stroke="var(--surface)" stroke-width="2"/>
    <text x="${+sx(a) + (right ? -8 : 8)}" y="${T + 2}" class="lab" text-anchor="${right ? "end" : "start"}" style="fill:var(--text)">${t("ch_now", { fee: feePct(feeAt(a)) })}</text>`
    : "";
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${t("ch_aria")}">
    ${yt.map((v) => `<line x1="${L}" x2="${W - Rp}" y1="${sy(v)}" y2="${sy(v)}" stroke="var(--chart-grid)"/><text x="${L - 6}" y="${+sy(v) + 4}" text-anchor="end">${pct(v)}</text>`).join("")}
    ${xt.map((s) => `<text x="${sx(s)}" y="${H - B + 16}" text-anchor="middle">${t("ch_min", { n: s / 60 })}</text>`).join("")}
    <text x="${L}" y="11" class="lab">${t("ch_y")}</text>
    <text x="${W - Rp}" y="${H - 3}" text-anchor="end" class="lab">${t("ch_x")}</text>
    ${shade}
    <polyline points="${line}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round"/>
    <line x1="${sx(WINDOW)}" x2="${sx(WINDOW)}" y1="${T}" y2="${sy(0)}" stroke="var(--good)" stroke-width="1.5" stroke-dasharray="4 4"/>
    <text x="${+sx(WINDOW) - 6}" y="${+sy(0.42)}" text-anchor="end" class="lab" style="fill:var(--good)">${t("ch_end")}</text>
    ${dots}${nowMark}
  </svg>
  <div class="chart-leg"><span><i style="--c:var(--accent)"></i>${t("ch_line")}</span>${p ? `<span><i class="dot" style="--c:var(--info)"></i>${t("ch_buy")}</span><span><i class="dot" style="--c:var(--bad)"></i>${t("ch_sell")}</span>` : ""}</div>`;
}

// ---------- Views ----------

function subnavHtml() {
  const v = state.view === "pool" ? "pools" : state.view;
  const link = (id) => `<a href="#${id}" class="${v === id ? "active" : ""}">${t(`v_${id}`)}</a>`;
  return `<nav class="subnav">${link("pools")}${link("create")}${link("positions")}</nav>`;
}

function flowCards() {
  return `<h2 class="flow-h">${t("flow_h")}</h2><div class="flow">${[1, 2, 3, 4].map((n) =>
    `<div class="card"><span class="n">${n}</span><b>${t(`f${n}_h`)}</b><p>${t(`f${n}_p`)}</p></div>`).join("")}</div>`;
}

function viewPools() {
  const pools = state.data.pools.slice().sort((a, b) => b.start - a.start);
  const rows = pools.map((p) => {
    const r = reserves(p);
    return `
    <a class="trow" href="#pool/${p.id}">
      <span class="c-tok">${pairAv(p, 32)}<span style="min-width:0"><b>${pairName(p)}</b><span class="c-sub">${t("row_sub", { who: p.creator ? esc(walletLabel(p.creator)) : "?", ago: ago(p.start) })}</span></span></span>
      <span data-label="${t("col_fee")}" data-live="fee" data-id="${p.id}">${feeBadge(p)}</span>
      <span data-label="${t("col_price")}">${fmt(priceOf(p))} <span class="muted">${p.quote.symbol}</span><span class="c-sub">${t("per_one", { sym: p.base.symbol })}</span></span>
      <span data-label="${t("col_liq")}">${amtHtml(r.quote, p.quote)}<span class="c-sub">+ ${amtHtml(r.base, p.base)}</span></span>
      <span data-label="${t("col_lpfee")}">${amtHtml(p.feeQuote, p.quote)}<span class="c-sub">+ ${amtHtml(p.feeBase, p.base)}</span></span>
    </a>`;
  }).join("");
  const empty = `<div class="empty"><p>${t("none_yet")}</p><a class="btn btn-primary" href="#create">${t("go_create")}</a></div>`;
  return `
  <div class="phead"><div><h1>${t("h_pools")}</h1><p>${t("p_pools")}</p></div>
    <a class="btn btn-primary" href="#create">${t("go_create")}</a></div>
  <div class="strip">
    <div class="card"><small>${t("s_pools")}</small><b>${pools.length}</b></div>
    <div class="card"><small>${t("s_window")}</small><b data-live="count">${pools.filter(inWindow).length}</b></div>
    <div class="card"><small>${t("s_trades")}</small><b>${state.data.swaps}</b></div>
    <div class="card"><small>${t("s_hook")}</small><b style="font-size:1rem">${addrLink(D.antiSniperHook)}</b><small>${t("s_hook_sub", { end: D.antiSniperHook.slice(-4) })}</small></div>
  </div>
  <div class="card ttable">
    <div class="trow head"><span>${t("col_pool")}</span><span>${t("col_fee")}</span><span>${t("col_price")}</span><span>${t("col_liq")}</span><span>${t("col_lpfee")}</span></div>
    ${rows || empty}
  </div>
  ${pools.length ? `<small style="margin-top:8px">${t("click_row")}</small>` : ""}
  ${flowCards()}`;
}

function viewPool() {
  const p = cur(), r = reserves(p);
  const SHOWN = 12;
  const side = (x) => (x.buy ? [p.quote, p.base] : [p.base, p.quote]); // [in, out]
  const trades = p.trades.slice(0, SHOWN).map((x) => {
    const s = x.time !== null ? x.time - p.start : null, [tin, tout] = side(x);
    const when = s === null ? "?" : s < 3600 ? `+${mmss(s)}` : ago(x.time);
    return `<div class="tline"><span>${when}</span><span>${whoHtml(x.who)}</span><span>${x.buy ? badge("info", t("tr_buy")) : badge("bad", t("tr_sell"))}</span>
      <span>${amtHtml(x.amountIn, tin)}</span><span>${amtHtml(x.amountOut, tout)}</span>
      <span class="${x.fee > 50_000n ? "hi" : ""}">${txLink(x.tx, `${feePct(x.fee)} · ${fmtAmt(x.feeAmount, tin)} ${tin.rawSymbol}`)}</span></div>`;
  }).join("");
  const opened = p.start ? new Date(p.start * 1000).toLocaleString(locale()) : "?";
  const c0 = p.t0, c1 = p.t1;
  return `
  <div class="phead">
    <div class="ptitle">${pairAv(p, 44)}
      <div><a href="#pools">${t("back")}</a><h1>${pairName(p)}</h1>
        <div class="badges" style="margin-top:6px"><span data-live="fee" data-id="${p.id}">${feeBadge(p)}</span>${badge("neutral", t("b_full"))}${badge("neutral", t("b_dyn"))}</div></div></div>
  </div>
  <div class="lgrid">
    <div class="lmain">
      <div class="card card-pad">
        <div class="stats4">
          <div class="stat"><small>${t("st_fee")}</small><b id="st-fee"></b></div>
          <div class="stat"><small>${t("st_price")}</small><b>${fmt(priceOf(p))} ${p.quote.symbol}</b><small>${t("per_one", { sym: p.base.symbol })}</small></div>
          <div class="stat"><small>${t("st_liq")}</small><b>${amtHtml(r.quote, p.quote)}</b><small>+ ${amtHtml(r.base, p.base)}</small></div>
          <div class="stat"><small>${t("st_lpfee")}</small><b>${amtHtml(p.feeQuote, p.quote)}</b><small>+ ${amtHtml(p.feeBase, p.base)}</small></div>
        </div>
        <div id="feechart"></div>
        <div id="poolbanner"></div>
      </div>
      <div class="card card-pad">
        <div class="card-head"><h2>${t("tr_h")}</h2><small>${t("tr_count", { n: p.trades.length, vol: fmtAmt(p.vol, p.quote), sym: p.quote.symbol })}</small></div>
        ${trades
          ? `<div class="tline head"><span>${t("tr_when")}</span><span>${t("tr_who")}</span><span>${t("tr_side")}</span><span>${t("tr_in")}</span><span>${t("tr_out")}</span><span>${t("tr_fee")}</span></div>${trades}`
          : `<p class="note">${t("tr_none")}</p>`}
        <p class="note" style="margin-top:10px">${t("tr_note")}${p.trades.length > SHOWN ? t("tr_more", { n: SHOWN }) : ""}</p>
      </div>
      <div class="card card-pad">
        <h2>${t("key_h")}</h2>
        <div class="kv" style="margin:0">
          ${kv("currency0", `${c0.symbol} · ${addrLink(p.key.currency0)}`)}
          ${kv("currency1", `${c1.symbol} · ${addrLink(p.key.currency1)}`)}
          ${kv("", t("key_c0"), "muted")}
          ${kv("fee", `<span class="mono">0x800000</span> · ${t("key_fee")}`)}
          ${kv("tickSpacing", t("key_ts", { ts: TICK_SPACING, lo: (-TICK_MAX).toLocaleString(locale()), hi: TICK_MAX.toLocaleString(locale()) }))}
          ${kv("hooks", addrLink(D.antiSniperHook))}
          ${kv("PoolId", `<span class="mono" title="${p.id}">${p.id.slice(0, 10)}…${p.id.slice(-8)}</span>`)}
          ${kv("", t("key_id"), "muted")}
          ${kv(t("key_open"), p.createdTx ? txLink(p.createdTx, opened) : opened)}
          ${p.creator ? kv(t("key_by"), whoHtml(p.creator)) : ""}
          ${kv("√P · 2⁹⁶, tick", `<span class="mono">${p.sqrtP}</span> · ${p.tick}`)}
          ${kv("L", `<span class="mono">${p.L}</span>`)}
          ${kv("PoolManager", addrLink(D.poolManager))}
          ${kv("Router", addrLink(D.v4Router))}
        </div>
      </div>
    </div>
    <div class="lcol">${swapCard(p)}${lpCard(p)}</div>
  </div>`;
}

function swapCard(p) {
  const buy = state.side === "buy";
  const tin = buy ? p.quote : p.base;
  const quick = !state.account ? ""
    : [[4n, "25%"], [2n, "50%"], [1n, t("q_all")]].map(([d, label]) =>
      `<button class="btn btn-sm" data-action="setamt" data-val="${exact(tin.balance / d, tin.decimals)}" ${tin.balance > 0n ? "" : "disabled"}>${label}</button>`).join("");
  const balLine = !state.account ? t("bal_connect") : t("bal", { n: fmtAmt(tin.balance, tin), sym: tin.symbol });
  const sideBtn = (s) => `<button data-action="side" data-s="${s}" class="${state.side === s ? "active" : ""}">${t(`side_${s}`, { sym: p.base.symbol })}</button>`;
  return `<div class="card card-pad">
    <div class="seg wide">${sideBtn("buy")}${sideBtn("sell")}</div>
    <label class="field">${buy ? t("f_pay") : t("f_sell")}
      <span class="inwrap"><input data-amt value="${esc(state.amt)}" placeholder="0" inputmode="decimal" autocomplete="off"><span class="unit">${tin.symbol}</span></span>
      <span class="help">${balLine}</span><span class="ferr" id="amterr"></span></label>
    <div class="quick">${quick}</div>
    <div class="kv" id="quote"></div>
    <div id="waitnote"></div>
    <div class="slip"><small>${t("slip")}</small>
      <div class="seg">${[50n, 100n, 300n].map((v) => `<button data-action="slip" data-v="${v}" class="${state.slipBps === v ? "active" : ""}">${pct(Number(v) / 1e4)}</button>`).join("")}</div></div>
    <div id="swapact"></div>
  </div>`;
}

// The time-dependent parts of a pool: redrawn every second while the window is open; the inputs are not touched.
function livePool() {
  const p = cur();
  if (!p || !$("#st-fee")) return;
  const a = ageOf(p), f = feeAt(a);
  $("#st-fee").textContent = feePct(f);
  $("#st-fee").className = a < WINDOW ? "warn" : "good";
  $("#feechart").innerHTML = feeChart(p);
  setHtml($("#poolbanner"), a < WINDOW
    ? `<div class="banner warn"><span class="b-ic">!</span><div><strong>${t("win_h", { age: mmss(a), fee: feePct(f) })}</strong>${t("win_p", { left: mmss(WINDOW - a) })}</div></div>`
    : `<div class="banner good"><span class="b-ic">✓</span><div><strong>${t("over_h")}</strong>${t("over_p")}</div></div>`);
}

// The swap with the field's current value and the current fee (computed with the pool's formula).
function swapQuote(p) {
  const buy = state.side === "buy", tin = buy ? p.quote : p.base;
  const amt = parseOrNull(state.amt, tin.decimals);
  if (amt === null) return { buy, amt, error: t("e_num") };
  if (amt === 0n) return { buy, amt };
  if (p.L === 0n) return { buy, amt, error: t("e_noliq") };
  const zf = zeroForOneOf(p, buy), a = ageOf(p), fee = feeAt(a);
  const q = swapOut(p.sqrtP, p.L, zf, amt, fee);
  const base = a < WINDOW ? swapOut(p.sqrtP, p.L, zf, amt, BASE_FEE) : null;
  let error = "", lowBalance = false;
  if (state.account && amt > tin.balance) {
    error = t("e_bal", { sym: tin.rawSymbol, have: exact(tin.balance, tin.decimals) });
    lowBalance = true;
  }
  if (q && q.out === 0n) {
    error = t("e_zero");
    lowBalance = false;
  }
  return { buy, amt, zf, fee, q, base, error, lowBalance };
}

function liveSwap() {
  const p = cur(), qb = $("#quote");
  if (!p || !qb) return;
  const { buy, amt, fee, q, base, error, lowBalance } = swapQuote(p);
  const [tin, tout] = buy ? [p.quote, p.base] : [p.base, p.quote];
  $("#amterr").textContent = error ?? "";
  const inWin = inWindow(p);
  if (!q) qb.innerHTML = `<div><span class="k">${t("q_hint")}</span></div>`;
  else {
    const avg = buy ? toNum(amt, tin.decimals) / toNum(q.out, tout.decimals) : toNum(q.out, tout.decimals) / toNum(amt, tin.decimals);
    const minOut = (q.out * (BPS - state.slipBps)) / BPS;
    qb.innerHTML =
      kv(t("q_get"), amtHtml(q.out, tout), "good") +
      kv(t("q_fee", { fee: feePct(fee) }), amtHtml(q.fee, tin), inWin ? "warn" : "") +
      kv("", t("q_fee_note"), "muted") +
      kv(t("q_avg"), `${fmt(avg)} ${p.quote.symbol}`) +
      kv(t("q_after"), `${fmt(priceOf(p, q.next))} ${p.quote.symbol}`) +
      kv(t("q_min"), amtHtml(minOut, tout)) +
      kv("", t("q_min_note"), "muted");
  }
  setHtml($("#waitnote"), q && base && !error
    ? `<div class="banner info" style="margin:0 0 12px"><span class="b-ic">i</span><div><strong>${t("wait_h", { left: mmss(WINDOW - ageOf(p)) })}</strong>${
      t("wait_p", { base: amtHtml(base.out, tout), now: amtHtml(q.out, tout) })}</div></div>`
    : "");

  const ready = !!q && !error;
  const approved = ready && tin.allowance >= amt;
  let btn;
  if (!amt) btn = `<button class="btn btn-primary btn-block" disabled>${t(error ? "b_fix" : "b_enter")}</button>`;
  else if (error) btn = `<button class="btn btn-primary btn-block" disabled>${t(lowBalance ? "b_nobal" : "b_fix")}</button>`;
  else if (!approved) btn = `<button class="btn btn-primary btn-block" data-action="approve-swap">${t("b_approve", { amount: exact(amt, tin.decimals), sym: tin.symbol })}</button>`;
  else btn = `<button class="btn btn-primary btn-block" data-action="swap">${t(buy ? "side_buy" : "side_sell", { sym: p.base.symbol })}</button>`;
  setHtml($("#swapact"), `<ol class="steps">
      <li data-n="1" class="${approved ? "done" : ready && state.account ? "now" : ""}">${t("st_appr", { sym: tin.symbol })}</li>
      <li data-n="2" class="${approved ? "now" : ""}">${t("st_swap", { in: tin.symbol, out: tout.symbol })}</li></ol>${actionBtn(btn)}
    <small style="margin-top:8px">${t("gas_line", {
      n: fmt(Number(GAS.swap) / 1000),
      extra: approved ? "" : t("gas_approve", { n: fmt(Number(GAS.approve) / 1000) }),
      cost: gasCost(GAS.swap + (approved ? 0n : GAS.approve)),
    })} ${t("gas_note")}</small>`);
}

function lpCard(p) {
  const mine = p.pos.L;
  const h = holdings(p.sqrtP, mine), v = roles(p, h.a0, h.a1), fees = roles(p, p.pos.fees0, p.pos.fees1);
  const head = mine > 0n
    ? `<div class="kv" style="margin:0 0 6px">
        ${kv(t("lp_share"), pct(share(mine, p.L)))}
        ${kv(t("lp_value"), `${amtHtml(v.quote, p.quote)} + ${amtHtml(v.base, p.base)}`)}
        ${kv(t("lp_fees"), `${amtHtml(fees.quote, p.quote)} + ${amtHtml(fees.base, p.base)}`, "good")}
        ${kv("", t("lp_fees_note"), "muted")}
      </div><a class="btn btn-sm" href="#positions">${t("lp_go")}</a>`
    : `<p class="note">${state.account ? t("lp_none") : t("lp_connect")} ${t("lp_anyone")}</p>`;
  const field = (k, tk) => `<label class="field">${tk.symbol}
      <span class="inwrap"><input data-add="${k}" value="${esc(state.add[k])}" placeholder="0" inputmode="decimal" autocomplete="off"><span class="unit">${tk.symbol}</span></span>
      ${state.account ? `<span class="help">${t("bal", { n: fmtAmt(tk.balance, tk), sym: tk.symbol })}</span>` : ""}</label>`;
  return `<div class="card card-pad">
    <h2>${t("lp_h")}</h2>
    ${head}
    <h3 style="margin-top:18px">${t("add_h")}</h3>
    <p class="note">${t("add_hint")}</p>
    ${field("quote", p.quote)}${field("base", p.base)}
    <span class="ferr" id="adderr" style="display:block;color:var(--bad);font-size:.78rem;font-weight:650;margin-top:6px"></span>
    <div class="kv" id="addquote"></div>
    <div id="addact"></div>
  </div>`;
}

// Liquidity for the typed amount: L from the field typed last (rounded down, as the router does), and the other
// token as much as the current price needs (the pool rounds up). The typed side's maximum is what was typed, the
// other's has 1% headroom, so a small price move does not revert it; the minimums are 99% of the expected amounts.
function addPlan(p) {
  const k = state.add.last, tk = p[k];
  const x = parseOrNull(state.add[k], tk.decimals);
  if (x === null) return { error: t("e_num") };
  if (!x) return {};
  const typedIs0 = (k === "base") === p.baseIs0;
  const L = typedIs0 ? liq0(p.sqrtP, SQRT_B, x) : liq1(SQRT_A, p.sqrtP, x);
  if (L === 0n) return { error: t("ce_zero") };
  const h = holdings(p.sqrtP, L, true);
  const need = roles(p, h.a0, h.a1);
  const other = k === "base" ? "quote" : "base";
  const max = { [k]: x, [other]: (need[other] * (BPS + ADD_SLIP_BPS)) / BPS };
  const min = { base: (need.base * (BPS - ADD_SLIP_BPS)) / BPS, quote: (need.quote * (BPS - ADD_SLIP_BPS)) / BPS };
  let error = "";
  if (state.account) {
    const lack = ["quote", "base"].find((s) => need[s] > p[s].balance);
    if (lack) error = t("e_bal", { sym: p[lack].rawSymbol, have: exact(p[lack].balance, p[lack].decimals) });
  }
  return { L, need, max, min, other, error };
}

function liveAdd() {
  const p = cur();
  if (!p || !$("#addquote")) return;
  const plan = addPlan(p);
  // The other field follows the typed one (only when it is not being typed into).
  const otherInput = $(`[data-add="${state.add.last === "base" ? "quote" : "base"}"]`);
  if (plan.need) {
    state.add[plan.other] = exact(plan.need[plan.other], p[plan.other].decimals);
    if (otherInput && document.activeElement !== otherInput) otherInput.value = state.add[plan.other];
  } else if (!plan.error && otherInput && document.activeElement !== otherInput) {
    state.add[state.add.last === "base" ? "quote" : "base"] = "";
    otherInput.value = "";
  }
  $("#adderr").textContent = plan.error ?? "";
  $("#addquote").innerHTML = plan.need
    ? kv(t("add_in"), `${amtHtml(plan.need.quote, p.quote)} + ${amtHtml(plan.need.base, p.base)}`) +
      kv("", t("add_max", { n: fmtAmt(plan.max[plan.other], p[plan.other]), sym: p[plan.other].symbol }), "muted") +
      kv("", t("add_min"), "muted") +
      kv(t("add_share"), pct(share(p.pos.L + plan.L, p.L + plan.L)))
    : "";
  const ok = !!plan.need && !plan.error;
  const okQ = ok && p.quote.allowance >= plan.max.quote, okB = ok && p.base.allowance >= plan.max.base;
  const cls = "btn btn-block";
  let btn;
  if (!plan.need && !plan.error) btn = `<button class="${cls}" disabled>${t("b_enter")}</button>`;
  else if (plan.error) btn = `<button class="${cls}" disabled>${plan.need ? t("b_nobal") : t("b_fix")}</button>`;
  else if (!okQ) btn = `<button class="${cls}" data-action="approve-add" data-k="quote">${t("b_approve", { amount: exact(plan.max.quote, p.quote.decimals), sym: p.quote.symbol })}</button>`;
  else if (!okB) btn = `<button class="${cls}" data-action="approve-add" data-k="base">${t("b_approve", { amount: exact(plan.max.base, p.base.decimals), sym: p.base.symbol })}</button>`;
  else btn = `<button class="btn btn-primary btn-block" data-action="add">${t("b_add")}</button>`;
  setHtml($("#addact"), `<ol class="steps">
      <li data-n="1" class="${okQ ? "done" : ok && state.account ? "now" : ""}">${t("st_appr_add", { sym: p.quote.symbol })}</li>
      <li data-n="2" class="${okB ? "done" : okQ ? "now" : ""}">${t("st_appr_add", { sym: p.base.symbol })}</li>
      <li data-n="3" class="${okQ && okB ? "now" : ""}">addLiquidity</li></ol>${actionBtn(btn, cls)}
    <small style="margin-top:8px">${t("gas_line", {
      n: fmt(Number(GAS.add) / 1000),
      extra: okQ && okB ? "" : t("gas_approve", { n: fmt(Number(GAS.approve) / 1000) }),
      cost: gasCost(GAS.add + (okQ ? 0n : GAS.approve) + (okB ? 0n : GAS.approve)),
    })}</small>`);
}

// ---------- New pool ----------

function viewCreate() {
  const seg = (k, label) => `<button data-action="pair" data-k="${k}" class="${state.f.pair === k ? "active" : ""}">${label}</button>`;
  return `
  <div class="phead"><div><h1>${t("h_create")}</h1><p>${t("p_create")}</p></div></div>
  <div class="lgrid">
    <div class="lmain">
      <div class="card card-pad">
        <label class="field" style="margin-top:0">${t("cf_tok")}
          <input data-f="tok" value="${esc(state.f.tok)}" placeholder="0x…" autocomplete="off" spellcheck="false">
          <span class="help" id="tokinfo"></span></label>
        <div class="field">${t("cf_pair")}
          <div class="pick"><div class="seg">${seg("pollen", "POLLEN")}${seg("nectar", "NECTAR")}${seg("custom", t("cf_custom"))}</div></div></div>
        ${state.f.pair === "custom" ? `<label class="field">${t("cf_custom_f")}
          <input data-f="custom" value="${esc(state.f.custom)}" placeholder="0x…" autocomplete="off" spellcheck="false">
          <span class="help" id="pairinfo"></span></label>` : ""}
        <div class="fgrid">
          <label class="field"><span id="labA"></span>
            <span class="inwrap"><input data-f="amtA" value="${esc(state.f.amtA)}" placeholder="0" inputmode="decimal" autocomplete="off"><span class="unit" id="unitA"></span></span>
            <span class="help" id="balA"></span></label>
          <label class="field"><span id="labB"></span>
            <span class="inwrap"><input data-f="amtB" value="${esc(state.f.amtB)}" placeholder="0" inputmode="decimal" autocomplete="off"><span class="unit" id="unitB"></span></span>
            <span class="help" id="balB"></span></label>
        </div>
        <div class="kv" id="cprice"></div>
      </div>
      <div class="card card-pad">
        <h2>${t("sch_h")}</h2>
        <p class="note" id="schnote"></p>
        <div id="sched"></div>
        ${feeChart(null)}
      </div>
    </div>
    <div class="lcol">
      <div class="card card-pad">
        <h2>${t("ru_h")}</h2>
        <div class="rules">${[1, 2, 3, 4].map((n) => `<p>${t(`ru_${n}`)}</p>`).join("")}</div>
        <ul class="checklist" id="cerrs" hidden></ul>
        <div id="createact" style="margin-top:14px"></div>
      </div>
    </div>
  </div>`;
}

// The form's current state: the two tokens (once read), the two amounts, the key, the price and the errors.
function cfg() {
  const errs = [];
  const aText = state.f.tok.trim(), A = addressOrNull(aText);
  const bAddr = state.f.pair === "pollen" ? D.pollen : state.f.pair === "nectar" ? D.nectar : addressOrNull(state.f.custom);
  const tkA = A ? tok(A) : null, tkB = bAddr ? tok(bAddr) : null;
  const tokenErr = (address, tk) => {
    if (tk) return "";
    return state.data.bad.has(address) ? t("ce_notoken", { addr: short(address) }) : t("ce_loading");
  };
  if (!aText) errs.push(t("ce_tok"));
  else if (!A) errs.push(t("ce_addr"));
  if (!bAddr) errs.push(t("ce_pair_addr"));
  if (A && bAddr && A === bAddr) errs.push(t("ce_same"));
  if (A && bAddr && A !== bAddr) {
    const eA = tokenErr(A, tkA), eB = tokenErr(bAddr, tkB);
    if (eA) errs.push(eA);
    if (eB && eB !== eA) errs.push(eB);
  }
  const both = !!(tkA && tkB && A !== bAddr);
  const amtA = parseOrNull(state.f.amtA, tkA?.decimals ?? 18), amtB = parseOrNull(state.f.amtB, tkB?.decimals ?? 18);
  const symA = tkA?.rawSymbol ?? t("cf_token"), symB = tkB?.rawSymbol ?? t("cf_token");
  for (const [v, sym] of [[amtA, symA], [amtB, symB]]) {
    if (v === null) errs.push(t("ce_num", { sym }));
    else if (v === 0n) errs.push(t("ce_amt", { sym }));
  }
  let key = null, view = null, exists = false, sp = null, L = 0n, a0 = 0n, a1 = 0n;
  if (both) {
    key = keyFor(A, bAddr);
    const split = splitPair(key.currency0, key.currency1);
    view = { baseIs0: split.baseIs0, t0: tok(key.currency0), t1: tok(key.currency1), base: tok(split.base), quote: tok(split.quote) };
    exists = state.data.byId.has(poolIdOf(key));
    if (exists) errs.push(t("ce_exists", { pair: rawPair(view) }));
    if (amtA && amtB) {
      [a0, a1] = key.currency0 === A ? [amtA, amtB] : [amtB, amtA];
      if (a1 / a0 >= 1n << 64n) errs.push(t("ce_range"));
      else {
        sp = openPrice(a0, a1);
        if (sp <= SQRT_A || sp >= SQRT_B) {
          errs.push(t("ce_range"));
          sp = null;
        } else {
          L = liquidityFor(sp, a0, a1);
          if (L === 0n) errs.push(t("ce_zero"));
        }
      }
    }
  }
  if (state.account) {
    if (tkA && amtA && amtA > tkA.balance) errs.push(t("ce_bal", { sym: symA, have: exact(tkA.balance, tkA.decimals) }));
    if (tkB && amtB && amtB > tkB.balance) errs.push(t("ce_bal", { sym: symB, have: exact(tkB.balance, tkB.decimals) }));
  }
  return { A, B: bAddr, tkA, tkB, amtA, amtB, key, view, exists, sp, L, a0, a1, errs };
}

function liveCreate() {
  if (!$("#createact")) return;
  const c = cfg(), { tkA, tkB } = c;
  const info = (tk, address) => tk
    ? t("cf_info", { name: tk.name, sym: tk.symbol, dec: tk.decimals, pool: c.exists ? t("cf_has_pool") : "" })
    : address && state.data.bad.has(address) ? esc(t("ce_notoken", { addr: short(address) })) : "";
  $("#tokinfo").innerHTML = info(tkA, c.A);
  if ($("#pairinfo")) $("#pairinfo").innerHTML = info(tkB, c.B);
  $("#labA").innerHTML = t("cf_amt", { sym: tkA?.symbol ?? t("cf_token") });
  $("#labB").innerHTML = t("cf_amt", { sym: tkB?.symbol ?? t("cf_token") });
  $("#unitA").innerHTML = tkA?.symbol ?? "";
  $("#unitB").innerHTML = tkB?.symbol ?? "";
  $("#balA").innerHTML = tkA && state.account ? t("bal", { n: fmtAmt(tkA.balance, tkA), sym: tkA.symbol }) : "";
  $("#balB").innerHTML = tkB && state.account ? t("bal", { n: fmtAmt(tkB.balance, tkB), sym: tkB.symbol }) : "";
  $("#cprice").innerHTML = c.sp
    ? kv(t("cf_price"), `1 ${c.view.base.symbol} = ${fmt(priceOf(c.view, c.sp))} ${c.view.quote.symbol}`) +
      kv("√P · 2⁹⁶", `<span class="mono">${c.sp}</span>`, "muted") +
      kv("L", `<span class="mono">${c.L}</span>`, "muted") +
      kv("", t("cf_calc"), "muted")
    : "";

  // The fee schedule for a buy of a tenth of the pool's quote token. Without amounts: a sample pool,
  // 1,000 quote tokens + 1,000,000 base tokens (18 decimals).
  const v = c.view ?? { baseIs0: true, base: { symbol: esc(t("cf_token")), rawSymbol: t("cf_token"), decimals: 18 }, quote: tkB ?? { symbol: "POLLEN", rawSymbol: "POLLEN", decimals: 18 } };
  let sp = c.sp, L = c.L, quoteIn = 0n;
  if (sp && L) quoteIn = roles(v, c.a0, c.a1).quote / 10n;
  else {
    const [x0, x1] = ordered(v, 1_000_000n * 10n ** BigInt(v.base.decimals), 1_000n * 10n ** BigInt(v.quote.decimals));
    sp = openPrice(x0, x1);
    L = liquidityFor(sp, x0, x1);
    quoteIn = 100n * 10n ** BigInt(v.quote.decimals);
  }
  const rows = [0, 60, 120, 300, 480, 600].map((s) => {
    const fee = feeAt(s), q = swapOut(sp, L, zeroForOneOf(v, true), quoteIn, fee);
    return `<tr><td>${s === 0 ? t("sch_open") : `+${mmss(s)}`}</td><td>${feePct(fee)}</td><td>${q ? amtHtml(q.fee, v.quote) : "–"}</td><td>${q ? amtHtml(q.out, v.base) : "–"}</td></tr>`;
  }).join("");
  $("#schnote").innerHTML = t("sch_p", { n: fmtAmt(quoteIn, v.quote), sym: v.quote.symbol });
  $("#sched").innerHTML = `<table class="sched"><thead><tr><th>${t("sch_when")}</th><th>${t("sch_fee")}</th><th>${t("sch_lp")}</th><th>${t("sch_gets")}</th></tr></thead><tbody>${rows}</tbody></table>
    ${c.sp ? "" : `<p class="note">${t("sch_sample", { quote: v.quote.symbol })}</p>`}`;

  const lst = $("#cerrs");
  const touched = state.f.tok || state.f.amtA || state.f.amtB || (state.f.pair === "custom" && state.f.custom);
  lst.hidden = !(touched && c.errs.length);
  lst.innerHTML = c.errs.map((e) => `<li>${esc(e)}</li>`).join("");
  const ok = !c.errs.length;
  const okA = ok && tkA.allowance >= c.amtA, okB = ok && tkB.allowance >= c.amtB;
  let btn;
  if (!ok) btn = `<button class="btn btn-primary btn-block" disabled>${t("b_create")}</button>`;
  else if (!okA) btn = `<button class="btn btn-primary btn-block" data-action="approve-create" data-k="A">${t("b_approve", { amount: exact(c.amtA, tkA.decimals), sym: tkA.symbol })}</button>`;
  else if (!okB) btn = `<button class="btn btn-primary btn-block" data-action="approve-create" data-k="B">${t("b_approve", { amount: exact(c.amtB, tkB.decimals), sym: tkB.symbol })}</button>`;
  else btn = `<button class="btn btn-primary btn-block" data-action="create">${t("b_create")}</button>`;
  setHtml($("#createact"), `<ol class="steps">
      <li data-n="1" class="${okA ? "done" : ok && state.account ? "now" : ""}">${t("st_appr", { sym: tkA?.symbol ?? t("cf_token") })}</li>
      <li data-n="2" class="${okB ? "done" : okA ? "now" : ""}">${t("st_appr", { sym: tkB?.symbol ?? t("cf_token") })}</li>
      <li data-n="3" class="${okA && okB ? "now" : ""}">${t("cs_create")}</li></ol>${actionBtn(btn)}
    <small style="margin-top:8px">${t("gas_line", {
      n: fmt(Number(GAS.create) / 1000),
      extra: okA && okB ? "" : t("gas_approve", { n: fmt(Number(GAS.approve) / 1000) }),
      cost: gasCost(GAS.create + (okA ? 0n : GAS.approve) + (okB ? 0n : GAS.approve)),
    })} ${t("gas_note")}</small>`);
}

// ---------- Positions ----------

// Removing the chosen part: that part of the liquidity, and all accrued fees (v4 always pays out all of them).
// The minimum of both tokens is 99% of the expected amount.
function removePlan(p) {
  const L = state.rmPct === 100n ? p.pos.L : (p.pos.L * state.rmPct) / 100n;
  const h = holdings(p.sqrtP, L);
  const get0 = h.a0 + p.pos.fees0, get1 = h.a1 + p.pos.fees1;
  return { L, get0, get1, min0: (get0 * (BPS - ADD_SLIP_BPS)) / BPS, min1: (get1 * (BPS - ADD_SLIP_BPS)) / BPS };
}

function viewPositions() {
  const head = `<div class="phead"><div><h1>${t("h_pos")}</h1><p>${t("p_pos")}</p></div></div>`;
  if (!state.account) return head + `<div class="card empty"><p>${t("pos_connect")}</p>${connectBtn("btn btn-primary")}</div>`;
  const mine = state.data.pools.filter((p) => p.pos.L > 0n);
  const cards = mine.map((p) => {
    const h = holdings(p.sqrtP, p.pos.L), v = roles(p, h.a0, h.a1), fees = roles(p, p.pos.fees0, p.pos.fees1);
    const r = removePlan(p), get = roles(p, r.get0, r.get1);
    return `<div class="card card-pad">
      <div class="card-head"><div style="display:flex;gap:10px;align-items:center">${pairAv(p, 30)}<h2>${pairName(p)}</h2></div><span data-live="fee" data-id="${p.id}">${feeBadge(p)}</span></div>
      <div class="kv">
        ${kv(t("pos_share"), pct(share(p.pos.L, p.L)))}
        ${kv(t("pos_now"), `${amtHtml(v.quote, p.quote)} + ${amtHtml(v.base, p.base)}`)}
        ${kv(t("lp_fees"), `${amtHtml(fees.quote, p.quote)} + ${amtHtml(fees.base, p.base)}`, "good")}
        ${kv("L", `<span class="mono">${p.pos.L}</span>`, "muted")}
        ${kv(t("pos_range"), t("pos_full"), "muted")}
      </div>
      <div class="seg">${[25n, 50n, 100n].map((x) => `<button data-action="rm" data-v="${x}" class="${state.rmPct === x ? "active" : ""}">${x === 100n ? t("q_all") : `${x}%`}</button>`).join("")}</div>
      <div class="kv">
        ${kv(t("rm_get"), amtHtml(get.quote, p.quote), "good")}
        ${kv("", `+ ${amtHtml(get.base, p.base)}`, "good")}
        ${kv("", t("rm_note"), "muted")}
      </div>
      ${actionBtn(`<button class="btn btn-primary btn-block" data-action="remove" data-id="${p.id}">${state.rmPct === 100n ? t("b_rm_all") : t("b_rm_part", { pct: `${state.rmPct}%` })}</button>`)}
      <small style="margin-top:8px">${t("rm_gas", { n: fmt(Number(GAS.remove) / 1000), cost: gasCost(GAS.remove) })} <a href="#pool/${p.id}">${t("pos_open")}</a></small>
    </div>`;
  }).join("");
  return head + (mine.length ? `<div class="poslist">${cards}</div>`
    : `<div class="card empty"><p>${t("pos_none")}</p><a class="btn btn-primary" href="#pools">${t("v_pools")}</a></div>`);
}

// ---------- Drawing ----------

function render() {
  const main = $("#main");
  if (!state.data) {
    main.innerHTML = `<p class="loading">${t("loading_chain")}</p>`;
    return;
  }
  if (state.view === "pool" && !cur()) {
    main.innerHTML = subnavHtml() + `<div class="card empty" style="margin-top:22px"><p>${t("not_a_pool")}</p><a class="btn" href="#pools">${t("back")}</a></div>`;
    return;
  }
  const views = { pools: viewPools, pool: viewPool, create: viewCreate, positions: viewPositions };
  main.innerHTML = subnavHtml() + views[state.view]();
  if (state.view === "pool") {
    livePool();
    liveSwap();
    liveAdd();
  }
  if (state.view === "create") liveCreate();
}

// The view is in the address after # (#pools, #pool/<id>, #create, #positions), so a reload keeps it.
function applyHash() {
  const [view, arg] = location.hash.slice(1).split("/");
  if (view === "pool" && /^0x[0-9a-fA-F]{64}$/.test(arg ?? "")) {
    const id = arg.toLowerCase();
    if (id !== state.cur) {
      state.amt = "";
      state.side = "buy";
      state.add = { base: "", quote: "", last: "quote" };
    }
    state.cur = id;
    state.view = "pool";
  } else state.view = ["create", "positions"].includes(view) ? view : "pools";
}
function go(hash) {
  if (location.hash === hash) {
    applyHash();
    render();
  } else {
    location.hash = hash; // the hashchange event draws
  }
}

// ---------- Loading ----------

let loadSeq = 0;
async function reload() {
  const seq = ++loadSeq;
  const data = await load(state.account);
  if (seq !== loadSeq) return; // a newer load started meanwhile (an account switch, say): that one wins
  state.data = data;
  render();
}

// ---------- Transactions ----------

// One parsed router or PoolManager event from a receipt, or null.
function findEvent(receipt, name, address = D.v4Router) {
  for (const log of receipt.logs) {
    if (ethers.getAddress(log.address) !== address) continue;
    try {
      const parsed = eventsI.parseLog(log);
      if (parsed?.name === name) return parsed.args;
    } catch {
      // not one of our events
    }
  }
  return null;
}

// One transaction at a time: a second click must not open another wallet window.
let busy = false;
function txAction(action) {
  return async (...args) => {
    if (busy) {
      toast(esc(t("busy")));
      return;
    }
    busy = true;
    try {
      await action(...args);
    } catch (err) {
      // The chain may have moved on: fresh data, so a retry starts from the current state.
      reload().catch(console.error);
      throw err;
    } finally {
      busy = false;
    }
  };
}

const isAllowanceError = (err) => err.revert?.name === "ERC20InsufficientAllowance";
// The router call's gas limit: the estimate + 20%. The unused part is not charged.
async function gasLimitOf(method, args) {
  return ((await routerC()[method].estimateGas(...args, { from: state.account })) * GAS_HEADROOM) / 100n;
}
// The router call is simulated first: if it has any other problem than the allowance, that shows now,
// and the wallet does not even open for the allowance.
async function simulateBut(method, args) {
  try {
    await routerC()[method].staticCall(...args, { from: state.account });
  } catch (err) {
    if (!isAllowanceError(err)) throw err;
  }
}
async function approve(tk, amount, next) {
  const token = new ethers.Contract(tk.address, TOKEN_ABI, provider);
  const amountText = exact(amount, tk.decimals);
  const receipt = await send(t("lb_approve", { amount: amountText, sym: tk.rawSymbol }), token, "approve", [D.v4Router, amount]);
  await reload();
  toast(esc(t("dn_approve", { amount: amountText, sym: tk.rawSymbol, next: t(next) })), receipt.hash, 12000);
}

// The swap with the data at the moment of the click (the field may have changed).
function checkedSwap() {
  const p = cur();
  if (!p) throw new Error(t("e_no_pool"));
  const s = swapQuote(p);
  if (!s.q || s.error) throw new Error(s.error || t("e_amount"));
  const [tin, tout] = s.buy ? [p.quote, p.base] : [p.base, p.quote];
  return { p, ...s, tin, tout };
}

// Step 1: an allowance for exactly the swap's amount.
async function approveSwap() {
  const { p, amt, zf, tin } = checkedSwap();
  await simulateBut("swapExactIn", [p.key, zf, amt, 0n, deadline()]);
  await approve(tin, amt, "nx_swap");
}

// Step 2: the swap. The minimum output comes from the router's exact quote (quoteExactIn, with the latest block's
// time), less the allowed slippage. The swap's block comes later, and there the fee can only be lower.
async function swap() {
  const { p, buy, amt, zf, tin, tout } = checkedSwap();
  const quoted = await routerC().quoteExactIn.staticCall(p.key, zf, amt, { from: state.account });
  const minOut = (quoted * (BPS - state.slipBps)) / BPS;
  const args = [p.key, zf, amt, minOut, deadline()];
  errCtx = { mins: [[minOut, tout]] };
  await routerC().swapExactIn.staticCall(...args, { from: state.account });
  const label = t(buy ? "lb_buy" : "lb_sell", { sym: p.base.rawSymbol });
  const receipt = await send(label, routerC(), "swapExactIn", args, { gasLimit: await gasLimitOf("swapExactIn", args) });
  const ev = findEvent(receipt, "Swapped"), sw = findEvent(receipt, "Swap", D.poolManager);
  state.amt = "";
  await reload();
  toast(esc(ev
    ? t("dn_swap", {
      fee: sw ? t("dn_fee", { fee: feePct(sw.fee) }) : "",
      in: exact(ev.amountIn, tin.decimals), inSym: tin.rawSymbol, out: exact(ev.amountOut, tout.decimals), outSym: tout.rawSymbol,
    })
    : t("tx_done", { label })), receipt.hash, 15000);
}

function checkedAdd() {
  const p = cur();
  if (!p) throw new Error(t("e_no_pool"));
  const plan = addPlan(p);
  if (!plan.need || plan.error) throw new Error(plan.error || t("e_amount"));
  const [max0, max1] = ordered(p, plan.max.base, plan.max.quote);
  const [min0, min1] = ordered(p, plan.min.base, plan.min.quote);
  errCtx = { mins: [[min0, p.t0], [min1, p.t1]] };
  return { p, plan, args: [p.key, max0, max1, min0, min1, deadline()] };
}

async function approveAdd(el) {
  const { p, plan, args } = checkedAdd();
  await simulateBut("addLiquidity", args);
  const k = el.dataset.k;
  await approve(p[k], plan.max[k], "nx_add");
}

async function addLiquidity() {
  const { p, args } = checkedAdd();
  await routerC().addLiquidity.staticCall(...args, { from: state.account });
  const label = t("lb_add", { pair: rawPair(p) });
  const receipt = await send(label, routerC(), "addLiquidity", args, { gasLimit: await gasLimitOf("addLiquidity", args) });
  const ev = findEvent(receipt, "LiquidityAdded");
  state.add = { base: "", quote: "", last: "quote" };
  await reload();
  if (!ev) {
    toast(esc(t("tx_done", { label })), receipt.hash, 15000);
    return;
  }
  const got = roles(p, ev.amount0, ev.amount1), fees = roles(p, ev.fees0, ev.fees1);
  const B = p.base, Q = p.quote;
  const feesText = fees.base > 0n || fees.quote > 0n
    ? t("dn_add_fees", { a: exact(fees.quote, Q.decimals), as: Q.rawSymbol, b: exact(fees.base, B.decimals), bs: B.rawSymbol })
    : "";
  toast(esc(t("dn_add", { a: exact(got.quote, Q.decimals), as: Q.rawSymbol, b: exact(got.base, B.decimals), bs: B.rawSymbol, L: String(ev.liquidity), fees: feesText })), receipt.hash, 15000);
}

async function removeLiquidity(el) {
  const p = state.data.byId.get(el.dataset.id);
  if (!p || p.pos.L === 0n) throw new Error(t("e_no_pos"));
  const r = removePlan(p);
  const args = [p.key, r.L, r.min0, r.min1, deadline()];
  errCtx = { mins: [[r.min0, p.t0], [r.min1, p.t1]] };
  await routerC().removeLiquidity.staticCall(...args, { from: state.account });
  const label = t("lb_remove", { pair: rawPair(p) });
  const receipt = await send(label, routerC(), "removeLiquidity", args, { gasLimit: await gasLimitOf("removeLiquidity", args) });
  const ev = findEvent(receipt, "LiquidityRemoved");
  await reload();
  if (!ev) {
    toast(esc(t("tx_done", { label })), receipt.hash, 15000);
    return;
  }
  const got = roles(p, ev.amount0, ev.amount1);
  toast(esc(t("dn_remove", {
    a: exact(got.quote, p.quote.decimals), as: p.quote.rawSymbol, b: exact(got.base, p.base.decimals), bs: p.base.rawSymbol, L: String(ev.liquidity),
  })), receipt.hash, 15000);
}

function checkedCreate() {
  const c = cfg();
  if (c.errs.length) throw new Error(c.errs[0]);
  return { c, args: [c.key, c.a0, c.a1, deadline()] };
}

async function approveCreate(el) {
  const { c, args } = checkedCreate();
  await simulateBut("createPool", args);
  if (el.dataset.k === "A") await approve(c.tkA, c.amtA, "nx_create");
  else await approve(c.tkB, c.amtB, "nx_create");
}

async function createPool() {
  const { c, args } = checkedCreate();
  await routerC().createPool.staticCall(...args, { from: state.account });
  const label = t("lb_create", { pair: rawPair(c.view) });
  const receipt = await send(label, routerC(), "createPool", args, { gasLimit: await gasLimitOf("createPool", args) });
  const ev = findEvent(receipt, "PoolCreated");
  state.f = { tok: "", pair: state.f.pair, custom: state.f.custom, amtA: "", amtB: "" };
  await reload();
  if (ev) go(`#pool/${ev.id}`);
  if (!ev) {
    toast(esc(t("tx_done", { label })), receipt.hash, 20000);
    return;
  }
  const v = c.view, got = roles(v, ev.amount0, ev.amount1);
  toast(esc(t("dn_create", {
    pair: rawPair(v), a: exact(got.quote, v.quote.decimals), as: v.quote.rawSymbol, b: exact(got.base, v.base.decimals), bs: v.base.rawSymbol, L: String(ev.liquidity),
  })), receipt.hash, 20000);
}

// ---------- Actions ----------

const ACTIONS = {
  connect: connectWallet,
  "switch-net": ensureNetwork,
  side(el) {
    state.side = el.dataset.s;
    state.amt = "";
    render();
  },
  slip(el) {
    state.slipBps = BigInt(el.dataset.v);
    document.querySelectorAll('[data-action="slip"]').forEach((b) => b.classList.toggle("active", b === el));
    liveSwap();
  },
  setamt(el) {
    state.amt = el.dataset.val;
    const i = $("[data-amt]");
    if (i) i.value = state.amt;
    liveSwap();
  },
  rm(el) {
    state.rmPct = BigInt(el.dataset.v);
    render();
  },
  pair(el) {
    state.f.pair = el.dataset.k;
    render();
    const custom = addressOrNull(state.f.custom);
    if (state.f.pair === "custom" && custom && !tok(custom) && !state.data.bad.has(custom)) run(probe)(custom);
  },
  "approve-swap": txAction(approveSwap),
  swap: txAction(swap),
  "approve-add": txAction(approveAdd),
  add: txAction(addLiquidity),
  remove: txAction(removeLiquidity),
  "approve-create": txAction(approveCreate),
  create: txAction(createPool),
};

// ---------- Start ----------

async function start() {
  await initPage("hook", TEXTS);
  document.title = `${t("title")} · Tesseract Garden`;
  applyHash();
  render();
  D = await deployment();
  state.account = wallet.account;

  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-action]");
    if (!el || el.disabled) return;
    const action = ACTIONS[el.dataset.action];
    if (action) run(action)(el, e);
  });
  document.addEventListener("input", (e) => {
    if (e.target.closest("[data-amt]")) {
      state.amt = e.target.value;
      liveSwap();
      return;
    }
    const add = e.target.closest("[data-add]");
    if (add) {
      state.add[add.dataset.add] = add.value;
      state.add.last = add.dataset.add;
      liveAdd();
      return;
    }
    const el = e.target.closest("[data-f]");
    if (!el || !state.data) return;
    state.f[el.dataset.f] = el.value;
    if (el.dataset.f === "tok" || el.dataset.f === "custom") {
      const address = addressOrNull(el.value);
      if (address && !tok(address) && !state.data.bad.has(address)) run(probe)(address);
    }
    liveCreate();
  });
  window.addEventListener("hashchange", () => {
    applyHash();
    render();
    window.scrollTo(0, 0);
  });
  window.addEventListener("langchange", () => {
    document.title = `${t("title")} · Tesseract Garden`;
    render();
  });
  // Another account: the old account's balances must not show as the new one's, so the data is reloaded.
  // Only another network: the buttons change (switch network), the data stays.
  window.addEventListener("walletchange", run(async () => {
    if (wallet.account === state.account) {
      render();
      return;
    }
    state.account = wallet.account;
    state.data = null;
    render();
    await reload();
  }));

  // Every second: the fee badges, and the open pool while its window runs (a little past it, to draw the end).
  setInterval(() => {
    if (!state.data) return;
    document.querySelectorAll('[data-live="fee"]').forEach((el) => {
      const p = state.data.byId.get(el.dataset.id);
      if (p) el.innerHTML = feeBadge(p);
    });
    const count = $('[data-live="count"]');
    if (count) count.textContent = String(state.data.pools.filter(inWindow).length);
    const p = state.view === "pool" ? cur() : null;
    if (p && ageOf(p) < WINDOW + 2) {
      livePool();
      liveSwap();
    }
  }, 1000);

  await reload();
}

run(start)();

// Bonding-curve page: tokens bought from and sold to one curve contract for POLLEN; a full curve graduates into a
// factory pool. Reading needs no wallet: Multicall3 and the curve's events. The wallet only signs.
// The curve math runs here too, with the contract's rounding, so a typed amount shows its exact result at once.
import {
  initPage, provider, deployment, ethers, run, send, toast, esc, short, toNum, fmt, addrLink, txLink,
  connectWallet, ensureNetwork, wallet, onRightChain, errorFormats, $,
} from "./common.js";
import { CHAIN } from "./config.js";
import { t, getLang, locale } from "./i18n.js";

const TEXTS = {
  title: { en: "Curve", hu: "Görbe" },
  v_tokens: { en: "Tokens", hu: "Tokenek" },
  v_launch: { en: "Launch", hu: "Indítás" },
  v_fees: { en: "Fees", hu: "Díjak" },
  v_admin: { en: "Operations", hu: "Üzemeltetés" },
  loading_chain: { en: "Loading from the chain…", hu: "Betöltés a láncról…" },
  err_curve: { en: "the curve contract does not answer.", hu: "a görbeszerződés nem válaszol." },
  busy: { en: "Wait for the previous transaction first.", hu: "Előbb várd meg az előző tranzakciót." },
  def_sym: { en: "SYM", hu: "JEL" },
  def_name: { en: "The token", hu: "A token" },

  ago_now: { en: "just now", hu: "most" },
  ago_min: { en: "{n} min ago", hu: "{n} perce" },
  ago_hour: { en: "{n} h ago", hu: "{n} órája" },
  ago_yesterday: { en: "yesterday", hu: "tegnap" },
  ago_day: { en: "{n} days ago", hu: "{n} napja" },

  // Badges and states
  b_active: { en: "On the curve · {pct}", hu: "Görbén · {pct}" },
  b_full: { en: "Awaiting graduation", hu: "Lezárásra vár" },
  b_grad: { en: "Graduated", hu: "Lezárva" },
  b_listed: { en: "Listed", hu: "Listázott" },
  b_pending: { en: "Listing pending", hu: "Listázás függőben" },
  b_rejected: { en: "Listing rejected", hu: "Listázás elutasítva" },
  b_nolist: { en: "Not listed", hu: "Nem listázott" },
  b_copy: { en: "Name copy", hu: "Névmásolat" },
  b_new: { en: "New", hu: "Új" },
  b_noshare: { en: "No creator share", hu: "Nincs alkotói rész" },
  stn_none: { en: "unknown", hu: "ismeretlen" },
  stn_active: { en: "active", hu: "aktív" },
  stn_full: { en: "full", hu: "megtelt" },
  stn_grad: { en: "graduated", hu: "lezárva" },
  cap_off: { en: "disabled", hu: "tiltva" },
  cap_none: { en: "no limit", hu: "nincs határ" },

  // Rules text for buyers (the same in the launch preview and on the token's page)
  r_supply: {
    en: "<b>{name} ({sym})</b>: {supply} tokens, all held by the curve contract. Nobody got free tokens, not even the creator.",
    hu: "<b>{name} ({sym})</b>: {supply} token, mind a görbeszerződésnél. Senki nem kapott ingyen tokent, az alkotó sem.",
  },
  r_first: {
    en: "In the launch transaction itself the creator bought {n} tokens for {cost} POLLEN ({pct} of the supply). The same curve and the same price as anyone else, but nobody could buy before them.",
    hu: "Az alkotó az indítással egy tranzakcióban vett {cost} POLLEN-ért {n} tokent (a kínálat {pct}-a). Ugyanazon a görbén és ugyanazon az áron, mint bárki más, de előtte senki nem vehetett.",
  },
  r_nofirst: { en: "The creator did not buy at launch.", hu: "Az alkotó az indításkor nem vett." },
  r_price: {
    en: "The price comes from the curve (x·y = constant, with a 200 POLLEN virtual reserve). The opening price is 0.2 POLLEN per 1 million tokens. Every buy raises it, every sell lowers it, and the curve always buys the token back.",
    hu: "Az árat a görbe adja (x·y = állandó, 200 POLLEN virtuális tartalékkal). A nyitó ár 0,2 POLLEN / 1 millió token. Minden vétel emeli, minden eladás csökkenti, és a görbe mindig visszaveszi a tokent.",
  },
  r_fee: { en: "Every buy and sell pays a 1% fee in POLLEN: 70% to the creator, 30% to the operator.", hu: "Minden vételnél és eladásnál 1% díj megy POLLEN-ben: 70% az alkotóé, 30% az üzemeltetőé." },
  r_grad: {
    en: "At 500 POLLEN of net payments the curve is full. By then 71.43% of the supply is sold, and the price is 12.25 times the opening price. The last buy only collects the missing part; the rest of the POLLEN stays in the wallet.",
    hu: "500 POLLEN nettó gyűjtésnél a görbe megtelik. Addig a kínálat 71,43%-a kel el, az ár a 12,25-szörösére nő. Az utolsó vétel csak a hiányzó részt szedi be, a többi POLLEN a tárcában marad.",
  },
  r_pool: {
    en: "Anyone can start the graduation. A pool then opens in our factory with 500 POLLEN and {pool} tokens, at the curve's final price. The remaining {burn} tokens are burned, the listing request goes out automatically, and the pool's LP token goes to the 0x…dEaD address: nobody can take the liquidity out, and the LP fee stays in the pool.",
    hu: "A lezárást bárki elindíthatja. Ekkor a gyárunkban pool nyílik 500 POLLEN-nel és {pool} tokennel, a görbe végső árán. A maradék {burn} token elég, a listázási kérés automatikusan elmegy, és a pool LP-tokenje a 0x…dEaD címre kerül: senki nem veheti ki a likviditást, az LP-díj a poolban marad.",
  },
  r_token: {
    en: "Until graduation the token cannot be sent to a contract (only to the curve), so nobody can open a pre-funded pool with it. Between wallets it moves freely. It has no owner, no later minting and no transfer fee.",
    hu: "A lezárásig a token nem küldhető szerződésre (csak a görbének), így senki nem nyithat vele előre feltöltött poolt. Tárcák között szabadon küldhető. Nincs tulajdonosa, utólag nem bocsátható ki, és nincs átutalási díja.",
  },

  // Chart
  ch_aria: { en: "The price on the curve, by tokens sold", hu: "Az ár a görbén, az eladott token függvényében" },
  ch_y: { en: "POLLEN / 1M tokens", hu: "POLLEN / 1M token" },
  ch_x: { en: "tokens sold", hu: "eladott token" },
  ch_grad: { en: "graduation · 500 POLLEN", hu: "lezárás · 500 POLLEN" },
  ch_area: { en: "area under the curve = net POLLEN paid in ({n})", hu: "a görbe alatti terület = a befizetett nettó POLLEN ({n})" },
  ch_buy: { en: "this buy ({n} POLLEN net)", hu: "ez a vétel ({n} POLLEN nettó)" },
  ch_sell: { en: "this sell ({n} POLLEN out of the curve)", hu: "ez az eladás ({n} POLLEN ki a görbéből)" },

  // Tokens view
  h_tokens: { en: "Curve tokens", hu: "Görbés tokenek" },
  p_tokens: {
    en: "Every token created on the bonding curve. While they are on the curve, they are bought and sold here. At 500 POLLEN the curve is full, and the token continues in one of our factory's pools.",
    hu: "Minden token, amit a görbés indítón hoztak létre. Amíg a görbén vannak, itt lehet venni és eladni őket. 500 POLLEN-nél a görbe megtelik, és a token a gyárunk egyik poolján folytatja.",
  },
  go_launch: { en: "Launch a token", hu: "Token indítása" },
  s_active: { en: "On the curve", hu: "Görbén" },
  s_full: { en: "Awaiting graduation", hu: "Lezárásra vár" },
  s_grad: { en: "Graduated", hu: "Lezárva" },
  s_locked: { en: "POLLEN in the curves", hu: "POLLEN a görbékben" },
  fl_all: { en: "All", hu: "Mind" },
  click_row: { en: "Click a row to open the token's page.", hu: "Egy sorra kattintva megnyílik a token oldala." },
  col_token: { en: "Token", hu: "Token" },
  col_curve: { en: "Curve", hu: "Görbe" },
  col_price: { en: "Price (1M)", hu: "Ár (1M)" },
  col_mcap: { en: "Market cap", hu: "Piaci érték" },
  col_holders: { en: "Holders", hu: "Tartók" },
  col_status: { en: "Status", hu: "Állapot" },
  none_yet: { en: "No curve token yet. Launch the first one!", hu: "Még nincs görbés token. Indítsd el az elsőt!" },
  none_filter: { en: "No token in this filter.", hu: "Ebben a szűrésben nincs token." },
  what_h: { en: "What is a curve?", hu: "Mi a görbe?" },
  what_p: {
    en: "Instead of a pool, the curve contract itself sells and buys the token, by a fixed formula. No starting liquidity is needed, and the token is cheap at first. As it sells, the price rises. Once 500 POLLEN has been collected, the curve opens a real pool with that money.",
    hu: "Pool helyett maga a görbeszerződés ad és vesz tokent, egy előre rögzített képlet szerint. Nem kell kezdő likviditás, és az elején olcsó a token. Ahogy fogy, az ár nő. Ha 500 POLLEN összegyűlt, a görbe ebből a pénzből nyit valódi poolt.",
  },

  // Token view
  back: { en: "← Tokens", hu: "← Tokenek" },
  tv_creator: { en: "creator: {who}", hu: "alkotó: {who}" },
  tv_launched: { en: "launched {ago}", hu: "indítva: {ago}" },
  copy_h: { en: "Name copy", hu: "Névmásolat" },
  copy_tv: {
    en: "The same symbol as an earlier token ({addr}), but a different contract. The curve works the same, but at graduation the operator can reject its listing.",
    hu: "Ugyanaz a jel, mint egy korábbi tokené ({addr}), de ez egy másik szerződés. A görbe ettől ugyanúgy működik, de lezáráskor az üzemeltető elutasíthatja a listázását.",
  },
  st_price: { en: "Price (1M tokens)", hu: "Ár (1M token)" },
  st_price_grad: { en: "Price at graduation (1M)", hu: "Ár a lezáráskor (1M)" },
  st_mcap: { en: "Market cap", hu: "Piaci érték" },
  st_raised: { en: "Collected (net)", hu: "Gyűjtött (nettó)" },
  st_sold: { en: "Sold", hu: "Eladott" },
  pl_left: { en: "To graduation: <b>{net} POLLEN</b> (gross {gross})", hu: "Lezárásig hátra: <b>{net} POLLEN</b> (bruttó {gross})" },
  pl_full: { en: "The curve is full", hu: "A görbe megtelt" },
  pl_grad: { en: "Graduated", hu: "Lezárva" },
  area_h: { en: "Why is the area under the curve the POLLEN paid in?", hu: "Miért a görbe alatti terület a befizetett POLLEN?" },
  area_p: {
    en: "Every tiny buy goes at the current price: the price times the tokens bought gives the POLLEN paid. Adding these up from the first token to the current one gives the area under the curve. That is why the whole area between 0 and graduation is exactly 500 POLLEN. A sell works the same way backwards: the area shrinks, and the curve pays that much back.",
    hu: "Minden apró vétel a pillanatnyi áron megy: az ár × a vett token adja a fizetett POLLEN-t. Ha ezeket összeadod az első tokentől a mostaniig, a görbe alatti területet kapod. Ezért a 0 és a lezárás közötti teljes terület pontosan 500 POLLEN. Eladásnál ugyanez visszafelé: a terület csökken, a görbe annyit fizet vissza.",
  },
  s_rules: { en: "What buyers see", hu: "Amit a vevők látnak" },
  tr_h: { en: "Trades", hu: "Kereskedések" },
  tr_who: { en: "Who", hu: "Ki" },
  tr_what: { en: "What", hu: "Mit" },
  tr_when: { en: "When", hu: "Mikor" },
  tr_buy: { en: "Buy", hu: "Vétel" },
  tr_sell: { en: "Sell", hu: "Eladás" },
  tr_creator: { en: "(creator)", hu: "(alkotó)" },
  tr_none: { en: "No trades yet.", hu: "Még nem volt kereskedés." },
  tr_note: {
    en: "{n} trades from the curve's events{last}. For a buy the POLLEN paid in, for a sell the POLLEN paid out.",
    hu: "{n} kereskedés a görbe eseményeiből{last}. Vételnél a befizetett, eladásnál a kifizetett POLLEN.",
  },
  tr_last: { en: ", the latest 8", hu: ", a legutóbbi 8" },

  // Trade card
  side_buy: { en: "Buy", hu: "Vétel" },
  side_sell: { en: "Sell", hu: "Eladás" },
  f_pay: { en: "You pay this much POLLEN", hu: "Ennyi POLLEN-t fizetsz" },
  f_sell: { en: "You sell this much {sym}", hu: "Ennyi {sym}-t adsz el" },
  bal_connect: { en: "Connect a wallet to see your balance.", hu: "Csatlakoztass tárcát az egyenlegedhez." },
  bal: { en: "Your balance: {n} {sym}", hu: "Egyenleged: {n} {sym}" },
  q_close: { en: "to graduation · {n}", hu: "a lezárásig · {n}" },
  q_all: { en: "all", hu: "mind" },
  slip: { en: "Allowed slippage", hu: "Megengedett csúszás" },
  e_num: { en: "Enter a number with at most 18 decimals.", hu: "Számot adj meg, legfeljebb 18 tizedesjeggyel." },
  e_circ: { en: "Not that many tokens are in circulation.", hu: "Ennyi token nincs forgalomban." },
  e_bal: { en: "Not enough {sym}: {need} needed, you have {have}.", hu: "Nincs elég {sym}: kell {need}, van {have}." },
  e_have: { en: "You do not have that much {sym}: you have {have}.", hu: "Nincs ennyi {sym}-d: van {have}." },
  e_tiny: { en: "Such a small buy gets no tokens.", hu: "Ilyen kis vételért nem jár token." },
  q_hint: { en: "Type an amount: here you see what you get, and on the chart how far the price moves.", hu: "Írj be egy összeget: itt látod, mit kapsz, és a grafikonon, mennyit mozdul az ár." },
  q_get: { en: "You get", hu: "Kapsz" },
  q_supply: { en: "{pct} of the supply", hu: "a kínálat {pct}-a" },
  q_avg: { en: "Average price", hu: "Átlagár" },
  q_after: { en: "Price after", hu: "Ár utána" },
  q_fee: { en: "Fee (1%)", hu: "Díj (1%)" },
  q_creator: { en: "creator (70%)", hu: "alkotó (70%)" },
  q_operator: { en: "operator (30%)", hu: "üzemeltető (30%)" },
  q_min: { en: "You get at least", hu: "Legalább ennyit kapsz" },
  cn_h: { en: "This buy fills the curve", hu: "Ez a vétel megtölti a görbét" },
  cn_p: {
    en: "It only collects {used} POLLEN (the missing {net} POLLEN net plus its fee){refund}. After it anyone can start the graduation.",
    hu: "Csak {used} POLLEN-t szed be (a hiányzó {net} POLLEN nettó és a díja){refund}. Utána bárki elindíthatja a lezárást.",
  },
  cn_refund: { en: ", {n} POLLEN stays in your wallet", hu: ", {n} POLLEN a tárcádban marad" },
  b_enter: { en: "Enter an amount", hu: "Adj meg összeget" },
  b_fix: { en: "Fix the amount", hu: "Javítsd az összeget" },
  b_nobal: { en: "Not enough balance", hu: "Nincs elég egyenleg" },
  b_approve: { en: "1. Allow {amount} {sym}", hu: "1. {amount} {sym} engedélyezése" },
  b_buy: { en: "2. Buy", hu: "2. Vétel" },
  b_sell: { en: "2. Sell", hu: "2. Eladás" },
  st1: { en: "Allow {sym} for the curve (exactly {what})", hu: "{sym} engedélyezése a görbének (pontosan {what})" },
  st1_buy: { en: "the amount collected", hu: "a beszedett összegre" },
  st1_sell: { en: "the amount sold", hu: "az eladott mennyiségre" },
  st2_buy: { en: "Buy: POLLEN in, {sym} out, with the slippage limit", hu: "Vétel: POLLEN be, {sym} ki, a csúszás-határral" },
  st2_sell: { en: "Sell: {sym} in, POLLEN out, with the slippage limit", hu: "Eladás: {sym} be, POLLEN ki, a csúszás-határral" },
  gas_line: { en: "Estimated gas: ≈ {n} thousand{approve} (≈ {cost}).", hu: "Becsült gáz: ≈ {n} ezer{approve} (≈ {cost})." },
  gas_approve: { en: " + {n} thousand for the allowance", hu: " + {n} ezer az engedélyre" },

  // Graduation card
  gc_h: { en: "The curve is full", hu: "A görbe megtelt" },
  gc_p: {
    en: "500 POLLEN has been collected; the curve no longer trades. Anyone can start the graduation, not only the creator: whoever presses it pays the gas.",
    hu: "500 POLLEN összegyűlt, a görbén már nem lehet kereskedni. A lezárást bárki elindíthatja, nem csak az alkotó: aki megnyomja, az fizeti a gázt.",
  },
  gc_pool: { en: "Goes into the pool", hu: "Poolba kerül" },
  gc_burn: { en: "Burned (0x…dEaD)", hu: "Elég (0x…dEaD)" },
  gc_price: { en: "Opening price in the pool", hu: "Nyitó ár a poolban" },
  gc_same: { en: "the same as the curve's final price", hu: "ugyanannyi, mint a görbe végső ára" },
  gc_lp: { en: "The pool's LP token", hu: "A pool LP-tokenje" },
  gc_lp_v: { en: "0x…dEaD (forever)", hu: "0x…dEaD (örökre)" },
  gc_listing: { en: "Listing request", hu: "Listázási kérés" },
  gc_auto: { en: "automatic", hu: "automatikus" },
  gc_factory: { en: "Pool in the factory", hu: "Pool a gyárban" },
  gc_exists: { en: "already exists: {addr}", hu: "már van: {addr}" },
  gc_new: { en: "not yet, the graduation creates it", hu: "még nincs, a lezárás hozza létre" },
  gc_gas: { en: "Estimated gas", hu: "Becsült gáz" },
  gc_pre_h: { en: "Someone created the pool in advance", hu: "Valaki előre létrehozta a poolt" },
  gc_pre_p: {
    en: "This does not block the graduation: it uses the empty pool and only fills it. Nobody could fill it in advance, because until now the token could not go to a contract.",
    hu: "Ez nem akasztja meg a lezárást: a lezárás az üres poolt használja, csak feltölti. Feltölteni előre senki nem tudta, mert a token eddig nem mehetett szerződésre.",
  },
  gc_step: { en: "Graduation: pool, liquidity, burn, listing request, LP to the dead address", hu: "Lezárás: pool, likviditás, égetés, listázási kérés, az LP a holt címre" },
  gc_btn: { en: "Start graduation", hu: "Lezárás indítása" },

  // Graduated card
  dc_h: { en: "Graduated, the token trades in a pool", hu: "Lezárva, a token poolban kereskedik" },
  dc_pool: { en: "Pool", hu: "Pool" },
  dc_res: { en: "Opening reserves", hu: "Nyitó tartalék" },
  dc_burned: { en: "Burned", hu: "Elégetve" },
  dc_price: { en: "Opening price", hu: "Nyitó ár" },
  dc_by: { en: "Graduated by", hu: "Lezárta" },
  dc_listing: { en: "Listing", hu: "Listázás" },
  ls_listed: { en: "listed", hu: "listázott" },
  ls_rejected: { en: "rejected", hu: "elutasítva" },
  ls_pending: { en: "pending, the operator decides", hu: "függőben, az üzemeltető dönt" },
  ls_none: { en: "no request", hu: "nincs kérés" },
  dc_note: {
    en: "The curve no longer trades. From now on the token is bought and sold in the pool, and it can be sent to contracts too.",
    hu: "A görbén már nincs kereskedés. A tokent mostantól a poolban lehet venni és eladni, és szerződésre is küldhető.",
  },
  dc_trade: { en: "Trade on the liquidity page →", hu: "Kereskedés az LP-oldalon →" },

  // Details card
  ic_h: { en: "Details", hu: "Adatok" },
  ic_mine: { en: "You hold", hu: "Nálad" },
  ic_holders: { en: "Holders", hu: "Tartók" },
  ic_vol: { en: "Volume on the curve (gross)", hu: "Forgalom a görbén (bruttó)" },
  ic_fees: { en: "Fees in total (1%)", hu: "Díj összesen (1%)" },
  ic_token: { en: "Token address", hu: "Token címe" },
  ic_curve: { en: "Curve contract", hu: "Görbeszerződés" },
  ic_curve_v: { en: "one for every token", hu: "egy közös, minden tokennek" },
  ic_note: {
    en: "The holder count comes from the curve's trades: wallet-to-wallet transfers do not show in it.",
    hu: "A tartók száma a görbe kereskedéseiből jön: a tárcák közötti utalás nem látszik benne.",
  },

  // Launch view
  h_launch: { en: "Launch a token on the curve", hu: "Token indítása görbén" },
  p_launch: {
    en: "A new ERC-20 token; the whole supply goes to the curve contract ({curve}). No starting liquidity is needed, only a name and a symbol. The creator gets no free tokens, but can buy in the launch transaction.",
    hu: "Új ERC-20 token, a teljes kínálat a görbeszerződéshez ({curve}) kerül. Kezdő likviditás nem kell, csak név és jel. Az alkotó nem kap ingyen tokent, de az indítással egy tranzakcióban vehet.",
  },
  s_token: { en: "Token", hu: "Token" },
  f_name: { en: "Name", hu: "Név" },
  ph_name: { en: "Moss Token", hu: "Moha Token" },
  f_sym: { en: "Symbol", hu: "Jel" },
  ph_sym: { en: "MOSS", hu: "MOHA" },
  f_desc: { en: "Description (optional)", hu: "Leírás (nem kötelező)" },
  ph_desc: { en: "A few sentences about the token. It goes into the launch event and stays on chain.", hu: "Pár mondat a tokenről. Az indítási eseménybe kerül, a láncon marad." },
  f_img: { en: "Image link (optional)", hu: "Kép linkje (nem kötelező)" },
  h_img: {
    en: "This page uploads nothing: put the image online (for example on IPFS through Pinata) and paste its https link here.",
    hu: "Innen nem töltünk fel képet: tedd fel a netre (például IPFS-re a Pinatán át), és a https-linkjét másold ide.",
  },
  f_links: { en: "Links (optional): website, X, Telegram", hu: "Linkek (nem kötelező): weboldal, X, Telegram" },
  f_web: { en: "Website", hu: "Weboldal" },
  f_x: { en: "X", hu: "X" },
  f_tg: { en: "Telegram", hu: "Telegram" },
  cw_h: { en: "A token with this symbol already exists: {sym} ({addr})", hu: "Ilyen jelű token már van: {sym} ({addr})" },
  cw_p: { en: "The contract allows it, but the page marks it as a name copy, and at graduation the operator can reject its listing.", hu: "A szerződés nem tiltja, de az oldal névmásolatnak jelöli, és lezáráskor az üzemeltető elutasíthatja a listázását." },
  s_fixed: { en: "Fixed settings", hu: "Rögzített beállítások" },
  p_fixed: { en: "The same for every curve token; they cannot change. So buyers only need to understand the rules once.", hu: "Minden görbés tokennél ugyanezek, nem változtathatók. Így a vevőnek csak egyszer kell megértenie a szabályokat." },
  fx_supply: { en: "Supply", hu: "Kínálat" },
  fx_pair: { en: "Pair", hu: "Pár" },
  fx_virtual: { en: "Virtual reserve", hu: "Virtuális tartalék" },
  fx_open: { en: "Opening price", hu: "Nyitó ár" },
  fx_grad: { en: "Graduation", hu: "Lezárás" },
  fx_grad_v: { en: "at 500 POLLEN net", hu: "500 POLLEN nettónál" },
  fx_final: { en: "Final price", hu: "Végső ár" },
  fx_fee: { en: "Fee", hu: "Díj" },
  fx_fee_v: { en: "1% · 70% creator, 30% operator", hu: "1% · 70% alkotó, 30% üzemeltető" },
  fx_share: { en: "Creator share", hu: "Alkotói rész" },
  fx_cap: { en: "First buy limit", hu: "Első vétel határa" },
  fx_cap_v: { en: "{cap} · operator setting", hu: "{cap} · üzemeltetői beállítás" },
  fx_after: { en: "After graduation", hu: "Lezárás után" },
  fx_after_v: { en: "pool, LP to 0x…dEaD", hu: "pool, LP a 0x…dEaD címre" },
  fx_listing: { en: "Listing request", hu: "Listázási kérés" },
  fx_auto: { en: "Automatic", hu: "Automatikus" },
  s_first: { en: "First buy (optional)", hu: "Első vétel (nem kötelező)" },
  p_first: {
    en: "You buy from the curve in the launch transaction itself. You pay the same price as anyone else, but nobody can buy before you.",
    hu: "Az indítással egy tranzakcióban veszel a görbéről. Ugyanazt az árat fizeted, mint bárki más, de előtted senki nem vehet.",
  },
  p_cap_off: { en: "<b>It is disabled now</b> (operator setting).", hu: "<b>Most tiltva van</b> (üzemeltetői beállítás)." },
  p_cap_none: { en: "Now it has no upper limit.", hu: "Most nincs felső határa." },
  p_cap: { en: "Now at most <b>{cap}</b> of the supply, for at most {max} POLLEN.", hu: "Most legfeljebb a kínálat <b>{cap}</b>-a, legfeljebb {max} POLLEN-ért." },
  f_fb: { en: "First buy amount", hu: "Első vétel összege" },
  q_cap: { en: "to the limit · {n}", hu: "a határig · {n}" },
  fn_close: {
    en: "This would fill the curve at once: it only collects {used} POLLEN{refund}, and you get {out} {sym} ({pct}). After it anyone can graduate it.",
    hu: "Ezzel rögtön megtelne a görbe: csak {used} POLLEN-t szed be{refund}, és {out} {sym}-t kapsz ({pct}). Utána bárki lezárhatja.",
  },
  fn_buy: {
    en: "For this you get <b>{out} {sym}</b>, <b>{pct}</b> of the supply. Then the price is {price} (+{up}).",
    hu: "Ezért <b>{out} {sym}</b> jár, a kínálat <b>{pct}</b>-a. Utána az ár {price} (+{up}).",
  },
  e_name_empty: { en: "Give the token a name.", hu: "Adj nevet a tokennek." },
  e_name_long: { en: "At most 32 bytes (now {n}; an accented letter is 2 bytes).", hu: "Legfeljebb 32 bájt (most {n}; az ékezetes betű 2 bájt)." },
  e_sym_empty: { en: "Enter a symbol.", hu: "Adj meg egy jelet." },
  e_sym_bad: { en: "2–11 characters, capital letters and digits only.", hu: "2–11 karakter, csak nagybetű és szám." },
  e_desc_long: { en: "At most 500 bytes (now {n}).", hu: "Legfeljebb 500 bájt (most {n})." },
  e_link_bad: { en: "Needs an https:// link without spaces.", hu: "https:// kezdetű link kell, szóköz nélkül." },
  e_link_long: { en: "At most 200 bytes.", hu: "Legfeljebb 200 bájt." },
  e_fb_off: {
    en: "The first buy is disabled now (operator setting). The contract would revert with FirstBuyTooLarge.",
    hu: "Az első vétel most tiltva van (üzemeltetői beállítás). A szerződés FirstBuyTooLarge hibát adna.",
  },
  e_fb_cap: {
    en: "At most {cap} of the supply can be bought first, now for at most {max} POLLEN. The contract would revert with FirstBuyTooLarge.",
    hu: "Legfeljebb a kínálat {cap}-a vehető elsőként, most legfeljebb {max} POLLEN-ért. A szerződés FirstBuyTooLarge hibát adna.",
  },
  s_act: { en: "Launch", hu: "Indítás" },
  p_act1: { en: "One transaction in your wallet. Without a first buy no allowance is needed.", hu: "Egy tranzakció a tárcádban. Első vétel nélkül nem kell engedély." },
  p_act2: { en: "Two transactions in your wallet: an allowance for exactly the first buy's amount, then the launch.", hu: "Két tranzakció a tárcádban: engedély pontosan az első vétel összegére, aztán az indítás." },
  a_fix: { en: "Fix the errors first", hu: "Előbb javítsd a hibákat" },
  a_approve: { en: "1. Allow {amount} POLLEN", hu: "1. {amount} POLLEN engedélyezése" },
  a_launch: { en: "Launch", hu: "Indítás" },
  a_launch2: { en: "2. Launch", hu: "2. Indítás" },
  a_step1: { en: "Allow POLLEN for the curve (the first buy's price)", hu: "POLLEN engedélyezése a görbének (az első vétel ára)" },
  a_step2: { en: "Launch: token, the whole supply to the curve{first}", hu: "Indítás: token, a teljes kínálat a görbére{first}" },
  a_step2_first: { en: ", first buy", hu: ", első vétel" },
  pv_h: { en: "Preview", hu: "Előnézet" },
  pv_s: { en: "how it shows in the Tokens list", hu: "így jelenik meg a Tokenek listán" },
  pv_name: { en: "Your token's name", hu: "A tokened neve" },
  pv_sub: { en: "{sym} · creator: {who}", hu: "{sym} · alkotó: {who}" },
  pv_open: { en: "Opening price (1M)", hu: "Nyitó ár (1M)" },
  pv_after: { en: "Price after the first buy", hu: "Ár az első vétel után" },
  pv_mcap0: { en: "Starting market cap", hu: "Kezdő piaci érték" },
  pv_left: { en: "To graduation", hu: "Lezárásig hátra" },
  pv_mcap_end: { en: "Market cap at graduation", hu: "Piaci érték lezáráskor" },
  fee_h: { en: "Where does a 100 POLLEN buy go?", hu: "Hová megy egy 100 POLLEN-es vétel?" },
  fb_curve: { en: "curve 99", hu: "görbe 99" },
  fee_curve: { en: "Into the curve's reserve (this pays for your tokens)", hu: "A görbe tartalékába (ezért kapod a tokent)" },
  fee_cr: { en: "Creator fee: yours, claim it in the Fees view", hu: "Alkotói díj: a tiéd, a Díjak nézetben veheted fel" },
  fee_op: { en: "Operator fee", hu: "Üzemeltetői díj" },
  fee_note: { en: "Not to scale. Selling works the same way: 1% of the POLLEN the curve pays out is the fee.", hu: "A sáv nem méretarányos. Eladásnál ugyanígy: a görbe által fizetett POLLEN 1%-a a díj." },
  cost_h: { en: "Cost", hu: "Költség" },
  c_tx: { en: "Transactions", hu: "Tranzakciók" },
  c_tx1: { en: "1 (launch)", hu: "1 (indítás)" },
  c_tx1b: { en: "1 (the allowance is already there)", hu: "1 (az engedély már megvan)" },
  c_tx2: { en: "2 (allowance + launch)", hu: "2 (engedély + indítás)" },
  c_gas: { en: "Estimated gas", hu: "Becsült gáz" },
  c_spent: { en: "POLLEN spent", hu: "Elköltött POLLEN" },
  c_spent_v: { en: "{n} POLLEN (the first buy)", hu: "{n} POLLEN (az első vétel)" },
  c_fee: { en: "Launch fee", hu: "Indítási díj" },
  c_none: { en: "none", hu: "nincs" },
  c_bal: { en: "Your {sym} balance", hu: "{sym}-egyenleged" },
  flow_h: { en: "The path of a curve token", hu: "Egy görbés token útja" },
  flow1_h: { en: "New token on the curve", hu: "Új token a görbén" },
  flow1_p: { en: "The curve contract creates the token and keeps the whole supply. No pool yet, and no starting POLLEN is needed.", hu: "A görbeszerződés létrehozza a tokent, és a teljes kínálat nála marad. Pool még nincs, kezdő POLLEN sem kell." },
  flow2_h: { en: "Trading on the curve", hu: "Kereskedés a görbén" },
  flow2_p: { en: "Anyone can buy and sell for POLLEN. The price comes from the curve: every buy raises it, every sell lowers it. The fee is 1%.", hu: "Bárki vehet és eladhat POLLEN-ért. Az árat a görbe adja: minden vétel emeli, minden eladás csökkenti. A díj 1%." },
  flow3_h: { en: "Full at 500 POLLEN", hu: "Megtelik 500 POLLEN-nél" },
  flow3_p: { en: "Once 500 POLLEN net has been collected, the curve is full. The last buy only collects the missing part; the rest stays in the wallet.", hu: "Ha 500 POLLEN nettó összegyűlt, a görbe megtelik. Az utolsó vétel csak a hiányzó részt szedi be, a többi a tárcában marad." },
  flow4_h: { en: "Pool and listing", hu: "Pool és listázás" },
  flow4_p: {
    en: "Anyone can start the graduation: a pool in our factory at the curve's final price, the leftover tokens burn, the listing request goes out, and the LP goes to 0x…dEaD.",
    hu: "Bárki elindíthatja a lezárást: pool a gyárunkban a görbe végső árán, a maradék token elég, a listázási kérés elmegy, az LP a 0x…dEaD címre kerül.",
  },

  // Fees view
  h_fees: { en: "My fees", hu: "Díjaim" },
  p_fees: {
    en: "1% of every curve trade collects in POLLEN in the curve contract. 70% belongs to the creator, 30% to the operator. One transaction claims all of it, from all your tokens together.",
    hu: "Minden görbés kereskedés 1%-a POLLEN-ben a görbeszerződésben gyűlik. A 70% az alkotóé, a 30% az üzemeltetőé. Egy tranzakcióval veheted fel az összeset, minden tokenedből együtt.",
  },
  connect_fees: { en: "Connect a wallet to see your fees here.", hu: "Csatlakoztass tárcát, és itt látod a díjaidat." },
  f_avail: { en: "Claimable now", hu: "Felvehető most" },
  f_total: {
    en: "So far {total} POLLEN has collected for you, of which you already claimed {claimed} POLLEN.{exact}",
    hu: "Eddig összesen {total} POLLEN gyűlt neked, ebből {claimed} POLLEN-t már felvettél.{exact}",
  },
  f_exact: { en: " Exactly: {n} POLLEN.", hu: " Pontosan: {n} POLLEN." },
  btn_claim: { en: "Claim fees", hu: "Díj felvétele" },
  fc_token: { en: "Token", hu: "Token" },
  fc_role: { en: "Your role", hu: "Szereped" },
  fc_vol: { en: "Volume", hu: "Forgalom" },
  fc_fees: { en: "Fees in total", hu: "Díj összesen" },
  fc_mine: { en: "Your part", hu: "A te részed" },
  role_cr: { en: "creator 70%", hu: "alkotó 70%" },
  role_op: { en: "operator 30%", hu: "üzemeltető 30%" },
  nf_op: {
    en: "With this wallet ({who}) you have no fees yet: you are the operator, but the curves have had no trades yet.",
    hu: "Ezzel a tárcával ({who}) még nincs díjad: te vagy az üzemeltető, de a görbéken még nem volt kereskedés.",
  },
  nf_creator: { en: "With this wallet ({who}) you have no fees yet: your tokens have had no trades yet.", hu: "Ezzel a tárcával ({who}) még nincs díjad: a tokeneiden még nem volt kereskedés." },
  nf_none: {
    en: "With this wallet ({who}) you have no fees: you have not launched a curve token, and you are not the operator.",
    hu: "Ezzel a tárcával ({who}) nincs díjad: nem indítottál görbés tokent, és nem te vagy az üzemeltető.",
  },
  fee_how_h: { en: "How do the fees collect?", hu: "Hogyan gyűlik a díj?" },
  fee_how_p: {
    en: "On a buy 1% of the POLLEN paid in, on a sell 1% of the POLLEN the curve pays out is the fee (rounded down). It does not go into the curve's reserve, so it does not move the price either. The creator's part is 70% rounded down, the rest is the operator's. The contract keeps account per address, and the claim (claimFees) sends all of it at once. The table is computed from the trade events.",
    hu: "Vételnél a befizetett POLLEN 1%-a, eladásnál a görbe által kifizetett POLLEN 1%-a a díj (lefelé kerekítve). Ez nem kerül a görbe tartalékába, ezért az árat sem mozgatja. Az alkotó része lefelé kerekítve 70%, a maradék az üzemeltetőé. A szerződés címenként vezeti, kinek mennyi jár, és a felvétel (claimFees) az egészet egyben küldi. A táblázat a kereskedések eseményeiből számol.",
  },

  // Operations view
  p_admin: {
    en: "The curve contract has one setting: the first buy's upper limit. Only the operator (the contract's owner, {who}) can change it, and it only affects future launches: running curves stay as they are.",
    hu: "A görbeszerződés egyetlen állítható értéke az első vétel felső határa. Csak az üzemeltető (a szerződés tulajdonosa, {who}) állíthatja, és csak a jövőbeli indításokra hat: a már futó görbéket nem érinti.",
  },
  ad_h: { en: "First buy limit", hu: "Az első vétel határa" },
  ad_now: { en: "Now", hu: "Most" },
  ad_tok: { en: "At most this many tokens", hu: "Legfeljebb ennyi token" },
  ad_pol: { en: "For this much POLLEN (gross)", hu: "Ennyi POLLEN-ért (bruttó)" },
  pr_off: { en: "Disabled", hu: "Tiltva" },
  pr_none: { en: "No limit", hu: "Nincs határ" },
  ad_custom: { en: "Custom value (% of the supply, 0–100)", hu: "Egyedi érték (a kínálat %-a, 0–100)" },
  ad_custom_h: { en: "Up to two decimals. The contract stores it in hundredths of a percent (5% = 500).", hu: "Két tizedesjegyig. A szerződésben század százalékban tárolódik (5% = 500)." },
  ad_save: { en: "Save (setMaxFirstBuy)", hu: "Mentés (setMaxFirstBuy)" },
  ad_gas: { en: "One transaction, about {n} thousand gas (≈ {cost}).", hu: "Egy tranzakció, kb. {n} ezer gáz (≈ {cost})." },
  ad_only_h: { en: "Only the operator can change it", hu: "Csak az üzemeltető állíthatja" },
  ad_only_p: {
    en: "With another wallet the contract rejects it with OwnableUnauthorizedAccount. Everyone can see the value.",
    hu: "Más tárcával a szerződés OwnableUnauthorizedAccount hibával visszautasítja. Az értéket mindenki látja.",
  },
  ad_err: { en: "A number between 0 and 100 is needed, with at most two decimals.", hu: "0 és 100 közötti szám kell, legfeljebb két tizedesjeggyel." },
  ad_what_h: { en: "What does it lead to?", hu: "Mit eredményez?" },
  ad_now_tag: { en: " · now", hu: " · most" },
  wh_off: {
    en: "The creator cannot buy at launch. Only after it, together with everyone else (or from a second wallet).",
    hu: "Az alkotó az indításkor nem vehet. Csak utána, a többiekkel együtt (vagy egy második tárcával).",
  },
  wh_none: {
    en: "The creator can fill the whole curve in one transaction ({n} POLLEN), and after graduation holds 71.43% of the supply.",
    hu: "Az alkotó egy tranzakcióval akár az egész görbét megtöltheti ({n} POLLEN), és a lezárás után a kínálat 71,43%-a nála van.",
  },
  wh_cap: { en: "At most {tok} tokens for at most {n} POLLEN. The price is then {up} higher.", hu: "Legfeljebb {n} POLLEN-ért legfeljebb {tok} token. Az ár utána {up}-kal magasabb." },
  ad_note: {
    en: "The limit is mostly a signal to buyers. There is no anti-sniper tax, so right after the launch the creator can buy from a second wallet, and the contract cannot tell the difference.",
    hu: "A határ főleg jelzés a vevőknek. Mesterlövő-adó nincs, ezért az alkotó az indítás után egy második tárcával rögtön vehet, és ezt a szerződés nem tudja megkülönböztetni.",
  },
  fix_h: { en: "What cannot be changed, and why?", hu: "Mi nem állítható, és miért?" },
  fix_p1: {
    en: "<b>Fee (1%, 70/30), graduation target (500 POLLEN), virtual reserve (200 POLLEN), supply.</b> These are the rules of the running curves. If the operator could rewrite them on the way, buyers could not trust what they saw when buying.",
    hu: "<b>Díj (1%, 70/30), lezárási cél (500 POLLEN), virtuális tartalék (200 POLLEN), kínálat.</b> Ezek a futó görbék szabályai. Ha az üzemeltető menet közben átírhatná őket, a vevők nem bízhatnának abban, amit vásárláskor láttak.",
  },
  fix_p2: { en: "The first buy limit can safely change, because it only affects future launches.", hu: "Az első vétel határa azért állítható nyugodtan, mert csak a jövőbeli indításokra hat." },
  log_h: { en: "Changes", hu: "Változások" },
  log_deploy: { en: "at deployment", hu: "telepítéskor" },
  log_note: { en: "From the MaxFirstBuyChanged events.", hu: "A MaxFirstBuyChanged eseményekből." },

  // Transactions
  lb_approve: { en: "1/2: allowance of {amount} {sym} for the curve", hu: "1/2: engedély {amount} {sym}-re a görbének" },
  dn_approve: {
    en: "The allowance is ready: the curve can take exactly {amount} {sym} from you. Now {next}.",
    hu: "Az engedély kész: a görbe pontosan {amount} {sym}-t vonhat le tőled. Jöhet {next}.",
  },
  nx_buy: { en: "the buy", hu: "a vétel" },
  nx_sell: { en: "the sell", hu: "az eladás" },
  nx_launch: { en: "the launch", hu: "az indítás" },
  lb_buy: { en: "2/2: buying {sym}", hu: "2/2: vétel ({sym})" },
  lb_sell: { en: "2/2: selling {sym}", hu: "2/2: eladás ({sym})" },
  dn_buy: { en: "Done: {in} POLLEN → {out} {sym} (fee {fee} POLLEN).{full}", hu: "Kész: {in} POLLEN → {out} {sym} (díj {fee} POLLEN).{full}" },
  dn_full: { en: " The curve is full: now anyone can start the graduation.", hu: " A görbe megtelt: most bárki elindíthatja a lezárást." },
  dn_sell: { en: "Done: {in} {sym} → {out} POLLEN (fee {fee} POLLEN).", hu: "Kész: {in} {sym} → {out} POLLEN (díj {fee} POLLEN)." },
  lb_grad: { en: "Graduation ({sym})", hu: "Lezárás ({sym})" },
  dn_grad: {
    en: "Done: pool {pool} with 500 POLLEN + {tok} {sym}; {burn} {sym} burned; {lp} LP at the dead address. The listing request is sent.",
    hu: "Kész: pool {pool}, benne 500 POLLEN + {tok} {sym}; elégett {burn} {sym}; {lp} LP a holt címen. A listázási kérés elment.",
  },
  lb_claim: { en: "Claiming fees", hu: "Díj felvétele" },
  dn_claim: { en: "Done: {n} POLLEN went to your wallet.", hu: "Kész: {n} POLLEN a tárcádba került." },
  lb_cap: { en: "First buy limit: {cap}", hu: "Az első vétel határa: {cap}" },
  dn_cap: { en: "Done: the first buy limit is now {cap} (maxFirstBuyBps = {bps}).", hu: "Kész: az első vétel határa most {cap} (maxFirstBuyBps = {bps})." },
  cap_same: { en: "This is already the current value.", hu: "Ez már a mostani érték." },
  lb_launch1: { en: "Launching {sym}", hu: "{sym} indítása" },
  lb_launch2: { en: "2/2: launching {sym}", hu: "2/2: {sym} indítása" },
  dn_launch: { en: "Done: {sym} token {token}, {supply} tokens on the curve.{first}", hu: "Kész: {sym} token {token}, {supply} token a görbén.{first}" },
  dn_first: { en: " First buy: {in} POLLEN → {out} {sym}.", hu: " Első vétel: {in} POLLEN → {out} {sym}." },
  e_trade_closed: { en: "this curve does not trade now.", hu: "ezen a görbén most nem lehet kereskedni." },
  e_trade_amount: { en: "enter a valid amount.", hu: "adj meg egy érvényes összeget." },

  // Readable contract errors (see errorFormats below)
  hint_ZeroAddress: { en: "an address is missing", hu: "hiányzik egy cím" },
  hint_InvalidName: { en: "the name must be 1–32 bytes", hu: "a név 1–32 bájt lehet" },
  hint_InvalidSymbol: { en: "the symbol must be 2–11 characters, capital letters and digits only", hu: "a jel 2–11 karakter lehet, csak nagybetű és szám" },
  hint_MetadataTooLong: { en: "the description can be at most 500 bytes, a link at most 200", hu: "a leírás legfeljebb 500, egy link legfeljebb 200 bájt lehet" },
  hint_ZeroAmount: { en: "the amount cannot be zero", hu: "az összeg nem lehet nulla" },
  hint_UnknownToken: { en: "the curve does not know the token {addr}", hu: "a görbe nem ismeri a(z) {addr} tokent" },
  hint_CurveNotActive: { en: "the {sym} curve does not trade now (status: {status})", hu: "a {sym} görbéjén most nem lehet kereskedni (állapot: {status})" },
  hint_CurveNotFull: { en: "only a full curve can graduate (the {sym} curve is {status})", hu: "csak megtelt görbét lehet lezárni (a {sym} görbéje: {status})" },
  hint_AmountBelowMinimum: {
    en: "the price moved meanwhile: you would get {actual} {unit}, but the slippage limit asks for at least {min}",
    hu: "az ár közben elmozdult: {actual} {unit} jönne, de a csúszás-határ legalább {min}-t kér",
  },
  hint_FirstBuyTooLarge: { en: "the first buy would get {out} {sym}, more than the limit ({max} {sym})", hu: "az első vétel {out} {sym} lenne, több a határnál ({max} {sym})" },
  hint_InvalidBps: { en: "the limit ({bps}) can be at most 10,000 (100%)", hu: "a határ ({bps}) legfeljebb 10 000 (100%) lehet" },
  hint_PoolNotEmpty: { en: "the pool {pool} already has liquidity", hu: "a(z) {pool} poolban már van likviditás" },
  hint_PoolExists: { en: "the pool already exists ({pool})", hu: "a pool már létezik ({pool})" },
  hint_NothingToClaim: { en: "you have no fee to claim", hu: "nincs felvehető díjad" },
  hint_TransferToContractBlocked: {
    en: "until graduation the token cannot go to a contract ({to}), only to a wallet or the curve",
    hu: "a lezárásig a token nem mehet szerződésre ({to}), csak tárcára vagy a görbére",
  },
  hint_NotCurve: { en: "only the curve can open the token", hu: "a tokent csak a görbe nyithatja meg" },
  hint_SafeERC20FailedOperation: { en: "the transfer of {token} failed", hu: "a {token} átutalása nem sikerült" },
};

const MULTICALL = "0xcA11bde05977b3631167028862bE2a173976CA11"; // the same address on every chain (on anvil: copied)
const E18 = 10n ** 18n;
const DAY = 24 * 3600;

// The curve's constants: the same as BondingCurve's (wei).
const T0 = 1_000_000_000n * E18; // supply
const V = 200n * E18; // virtual POLLEN reserve
const G = 500n * E18; // graduation target (net)
const K = T0 * V;
const FEE_BPS = 100n, CREATOR_BPS = 7_000n, BPS = 10_000n;
const ceilDiv = (a, b) => (a + b - 1n) / b;
const X_END = ceilDiv(K, V + G); // tokens left on the curve when it is full: 285,714,285.71…
const POOL_TOK = (X_END * G) / (V + G); // into the pool at graduation: 204,081,632.65…
const BURN = X_END - POOL_TOK; // burned at graduation: 81,632,653.06…
const GROSS_END = ceilDiv(G * BPS, BPS - FEE_BPS); // the whole curve in one buy: 505.0505… POLLEN
const DEPLOY_CAP = 500n; // maxFirstBuyBps at deployment
const RULES = { nameBytes: 32, descBytes: 500, linkBytes: 200 };

// Gas as measured on anvil, with a little headroom (the refund is not subtracted). buyNew: the wallet's first
// tokens; gradOld: the pool was created in advance; cap: up to 48k when the limit was 0.
const GAS = {
  approve: 50_000n, buy: 110_000n, buyNew: 160_000n, sell: 105_000n, launch: 1_250_000n, launchBuy: 1_350_000n,
  gradNew: 2_800_000n, gradOld: 350_000n, claim: 50_000n, cap: 50_000n,
};

const STATUS = ["none", "active", "full", "grad"]; // BondingCurve.Status
const LISTING = ["none", "pending", "listed", "rejected"]; // PoolRegistry.Status

// Our own wallets get a name instead of a long address. The deployer (gardener) comes from the deployment file.
const DEMO_WALLETS = {
  "0x2C0dD12049d7ec7aA71Df4E4E3C47b9aF97719b9": "demo-1",
  "0xcF1790E29659A6b2e6f5648c6559b72D3E70B968": "demo-2",
};
const OTHER_COLORS = ["var(--t-o1)", "var(--t-o2)", "var(--t-o3)"];

const ERC20_ERRORS = [
  "error ERC20InsufficientBalance(address sender, uint256 balance, uint256 needed)",
  "error ERC20InsufficientAllowance(address spender, uint256 allowance, uint256 needed)",
  "error ERC20InvalidReceiver(address receiver)",
];
const CURVE_EVENTS = [
  "event CurveLaunched(address indexed token, address indexed creator, uint256 index)",
  "event LaunchMetadata(address indexed token, string description, string image, string website, string x, string telegram)",
  "event Trade(address indexed token, address indexed trader, bool isBuy, uint256 pollenAmount, uint256 tokenAmount, uint256 fee, uint256 tokenReserve, uint256 pollenReserve)",
  "event Graduated(address indexed token, address indexed pool, address indexed caller, uint256 poolTokens, uint256 burnedTokens, uint256 liquidity)",
  "event FeesClaimed(address indexed account, uint256 amount)",
  "event MaxFirstBuyChanged(uint256 oldBps, uint256 newBps)",
];
// The token launcher's launches: only their symbols are needed, for the name-copy check.
const LAUNCHED_EVENT = "event Launched(uint256 indexed id, address indexed creator, address indexed token, address quoteToken, address pool, uint256 supply, uint256 creatorAmount, uint256 quoteAmount, uint256 firstBuyIn, uint256 firstBuyOut, uint64 unlockAt)";
// The curve also calls the token, the factory, the pool and POLLEN, so their errors can come from here too.
const CURVE_ABI = [
  "function owner() view returns (address)",
  "function maxFirstBuyBps() view returns (uint256)",
  "function tokenCount() view returns (uint256)",
  "function allTokens(uint256 index) view returns (address)",
  "function curves(address token) view returns (address creator, uint256 tokenReserve, uint256 pollenReserve, uint8 status, address pool)",
  "function fees(address account) view returns (uint256)",
  "function launch((string name, string symbol, uint256 firstBuy, string description, string image, string website, string x, string telegram) p) returns (address token)",
  "function buy(address token, uint256 pollenIn, uint256 minTokensOut) returns (uint256 tokensOut)",
  "function sell(address token, uint256 tokensIn, uint256 minPollenOut) returns (uint256 pollenOut)",
  "function graduate(address token) returns (address pool)",
  "function claimFees() returns (uint256 amount)",
  "function setMaxFirstBuy(uint256 bps)",
  ...CURVE_EVENTS,
  "error ZeroAddress()",
  "error InvalidName()",
  "error InvalidSymbol()",
  "error MetadataTooLong()",
  "error ZeroAmount()",
  "error UnknownToken(address token)",
  "error CurveNotActive(address token, uint8 status)",
  "error CurveNotFull(address token, uint8 status)",
  "error AmountBelowMinimum(uint256 minimum, uint256 actual)",
  "error FirstBuyTooLarge(uint256 amountOut, uint256 maximum)",
  "error InvalidBps(uint256 bps)",
  "error PoolNotEmpty(address pool)",
  "error NothingToClaim()",
  "error OwnableUnauthorizedAccount(address account)",
  "error SafeERC20FailedOperation(address token)",
  "error ReentrancyGuardReentrantCall()",
  "error TransferToContractBlocked(address to)",
  "error NotCurve(address caller)",
  "error PoolExists(address pool)",
  "error IdenticalTokens()",
  "error InsufficientLiquidityMinted()",
  ...ERC20_ERRORS,
];
const TOKEN_ABI = [
  "function symbol() view returns (string)",
  "function name() view returns (string)",
  "function balanceOf(address account) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 value) returns (bool)",
  "error TransferToContractBlocked(address to)",
  ...ERC20_ERRORS,
];
const FACTORY_ABI = ["function getPool(address tokenA, address tokenB) view returns (address)"];
const REGISTRY_ABI = ["function listings(address pool) view returns (uint8 status, address requester, uint64 updatedAt)"];
const MULTICALL_ABI = [
  "function aggregate3((address target, bool allowFailure, bytes callData)[] calls) payable returns ((bool success, bytes returnData)[] returnData)",
  "function getCurrentBlockTimestamp() view returns (uint256)",
  "function getBasefee() view returns (uint256)",
  "function getEthBalance(address addr) view returns (uint256)",
];

const curveI = new ethers.Interface(CURVE_ABI);
const tokenI = new ethers.Interface(TOKEN_ABI);
const factoryI = new ethers.Interface(FACTORY_ABI);
const registryI = new ethers.Interface(REGISTRY_ABI);
const multicallI = new ethers.Interface(MULTICALL_ABI);
// The curve's events and the launcher's launch event in one interface, so one eth_getLogs fetches and decodes them.
const eventsI = new ethers.Interface([...CURVE_EVENTS, LAUNCHED_EVENT]);
const multicall = new ethers.Contract(MULTICALL, MULTICALL_ABI, provider);

let D = null; // the deployment file: contract addresses and the start block

// The page state. `data` is the last load (see load); `f` holds the launch form's fields as typed.
const state = {
  account: null,
  data: null,
  view: "tokens", cur: null, filter: "all",
  side: "buy", amt: "", slipBps: 100n,
  f: { name: "", sym: "", desc: "", img: "", web: "", x: "", tg: "", fb: "" },
};
const touched = new Set(); // launch fields the user has touched: only these show their error

// ---------- Helpers ----------

const nameOf = (address) => ({ [D.deployer]: "gardener", [D.curve]: "BondingCurve", ...DEMO_WALLETS })[address] ?? null;
const walletLabel = (address) => (nameOf(address) ?? short(address)) + (address === state.account ? ` (${t("you")})` : "");
// A wallet as a link to the explorer: its name (or short address), with "(you)" for the connected wallet.
const whoHtml = (address) => addrLink(address, walletLabel(address));
const bytes = (text) => new TextEncoder().encode(text).length;
const fmtP = (wei) => fmt(toNum(wei)); // POLLEN
// Token amounts are large: millions with an "M".
function fmtTok(wei) {
  const n = toNum(wei);
  return Math.abs(n) >= 1e6 ? (n / 1e6).toLocaleString(locale(), { maximumFractionDigits: 2 }) + " M" : fmt(n);
}
const pct = (n) => (n === null || !isFinite(n) ? "–" : (n * 100).toLocaleString(locale(), { maximumFractionDigits: n !== 0 && Math.abs(n) < 0.01 ? 3 : 2 }) + "%");
const share = (part, whole) => (whole === 0n ? 0 : Number((part * 1_000_000n) / whole) / 1e6);
// The exact value (for an input field or a "done" message), with the language's decimal mark.
function exact(wei) {
  const text = ethers.formatUnits(wei, 18).replace(/\.0$/, "");
  return getLang() === "hu" ? text.replace(".", ",") : text;
}
// The price in POLLEN per token: y / x, where y = 200 POLLEN + R. (A graduated token shows its final curve price.)
const priceOf = (x, R) => toNum(V + R) / toNum(x);
const perM = (p) => `${fmt(p * 1e6)} POLLEN / 1M`;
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
// moved forward, so the computer's clock is not used.)
function now() {
  if (!state.data) return Date.now() / 1000;
  return state.data.chainNow + (Date.now() - state.data.loadedAt) / 1000;
}

// A number typed with a comma or a dot. Empty: 0n. Not a number or too many decimals: null.
function parseOrNull(text) {
  const clean = String(text).replace(/\s/g, "").replace(",", ".");
  if (clean === "") return 0n;
  if (!/^\d*\.?\d*$/.test(clean) || clean === ".") return null;
  try {
    return ethers.parseUnits(clean, 18);
  } catch {
    return null;
  }
}

// A token's color comes from its symbol, so the launch preview has it before the token exists.
function colorFor(symbol) {
  let h = 0;
  for (const ch of symbol) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return OTHER_COLORS[h % OTHER_COLORS.length];
}
// Images only from an https link, without sending the referring page. If it does not load, the letters stay.
const safeUrl = (url) => (typeof url === "string" && /^https:\/\/[^\s"'<>]+$/.test(url) ? url : "");
const imgTag = (url) => (safeUrl(url) ? `<img src="${esc(url)}" alt="" referrerpolicy="no-referrer" loading="lazy" onerror="this.remove()">` : "");
const av = (tk, s = 28) => `<span class="av" style="--c:${tk.color};--s:${s}px">${imgTag(tk.image)}${tk.initials}</span>`;
const badge = (cls, text) => `<span class="badge ${cls}">${text}</span>`;
const kv = (k, v, cls = "", sub = false) => `<div class="${sub ? "sub" : ""}"><span class="k">${k}</span><span class="v ${cls}">${v}</span></div>`;
const connectBtn = (cls = "btn btn-primary btn-block") => `<button class="${cls}" data-action="connect">${t("connect")}</button>`;
// A main button's place: connect first, then the right network, then the button itself.
function actionBtn(html) {
  if (!state.account) return connectBtn();
  if (!onRightChain()) return `<button class="btn btn-primary btn-block" data-action="switch-net">${t("switch_net")}</button>`;
  return html;
}

const cur = () => state.data?.byAddress.get(state.cur) ?? null;
const isOperator = () => !!state.data && !!state.account && state.account === state.data.operator;
const curveC = () => new ethers.Contract(D.curve, CURVE_ABI, provider);
const symOf = (address) => (address === D.pollen ? "POLLEN" : state.data?.byAddress.get(address)?.rawSymbol ?? short(address));

// Error arguments in readable form for the hint texts (see errorText in common.js). Raw text: the notice escapes it.
Object.assign(errorFormats, {
  UnknownToken: ([token]) => ({ addr: short(token) }),
  CurveNotActive: ([token, status]) => ({ sym: symOf(token), status: t(`stn_${STATUS[Number(status)] ?? "none"}`) }),
  CurveNotFull: ([token, status]) => ({ sym: symOf(token), status: t(`stn_${STATUS[Number(status)] ?? "none"}`) }),
  // A buy's minimum is in tokens, a sell's in POLLEN.
  AmountBelowMinimum: ([minimum, actual]) => {
    const unit = state.side === "sell" ? "POLLEN" : cur()?.rawSymbol ?? "";
    return { min: exact(minimum), actual: exact(actual), unit };
  },
  FirstBuyTooLarge: ([out, maximum]) => ({ out: fmtTok(out), max: fmtTok(maximum), sym: cfg().sym || t("def_sym") }),
  InvalidBps: ([bps]) => ({ bps: String(bps) }),
  PoolNotEmpty: ([pool]) => ({ pool: short(pool) }),
  PoolExists: ([pool]) => ({ pool: short(pool) }),
  TransferToContractBlocked: ([to]) => ({ to: short(to) }),
  SafeERC20FailedOperation: ([token]) => ({ token: symOf(token) }),
});

// ---------- The curve's formula (the same rounding as the contract) ----------

// Buy for at most pollenIn POLLEN. The filling buy only collects the missing part (with its fee); the rest stays.
function quoteBuy(tk, pollenIn) {
  if (!(pollenIn > 0n)) return null;
  const missing = G - tk.R;
  const closing = ceilDiv(missing * BPS, BPS - FEE_BPS);
  let used = pollenIn, net = pollenIn - (pollenIn * FEE_BPS) / BPS;
  if (pollenIn >= closing) {
    used = closing;
    net = missing;
  }
  const x2 = ceilDiv(K, V + tk.R + net);
  return { side: "buy", pollenIn, used, refund: pollenIn - used, fee: used - net, net, out: tk.x - x2, x2, R2: tk.R + net, closes: tk.R + net === G };
}
// Sell: the tokens go back to the curve, which pays y − ⌈k / (x + a)⌉ POLLEN; 1% of it is the fee.
function quoteSell(tk, a) {
  if (!(a > 0n)) return null;
  const y = V + tk.R, y2 = ceilDiv(K, tk.x + a);
  if (y2 > y || y - y2 > tk.R) return null; // more tokens than are outside the curve
  const gross = y - y2, fee = (gross * FEE_BPS) / BPS;
  return { side: "sell", a, gross, fee, net: gross - fee, x2: tk.x + a, R2: tk.R - gross };
}
const creatorPart = (fee) => (fee * CREATOR_BPS) / BPS;
const closingAmount = (tk) => ceilDiv((G - tk.R) * BPS, BPS - FEE_BPS);
const FRESH = { x: T0, R: 0n }; // a new curve

// The first buy's limit: at most this many tokens, and the largest POLLEN amount that does not buy more.
function capInfo(bps) {
  if (bps <= 0n) return { off: true, tok: 0n, pol: 0n };
  const maxTok = (T0 * bps) / BPS;
  const x1 = T0 - maxTok;
  if (x1 <= X_END) return { unlimited: true, tok: T0 - X_END, pol: GROSS_END };
  // The largest y with ⌈k / y⌉ ≥ x1, then the largest payment whose net part is that much.
  const netMax = ceilDiv(K, x1 - 1n) - 1n - V;
  return { tok: maxTok, pol: (netMax * BPS) / (BPS - FEE_BPS) };
}
const capLabel = (bps) => (bps <= 0n ? t("cap_off") : capInfo(bps).unlimited ? t("cap_none") : pct(Number(bps) / 1e4));

// ---------- Reading the chain ----------

// Many reads in one eth_call. One failing call does not spoil the others: it comes back as null.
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

// The whole state, read again: three Multicall3 calls and one eth_getLogs.
async function load(account) {
  const owner = account ?? ethers.ZeroAddress; // without a wallet the zero address's balances (0) keep the code simple
  const [[count, cap, operator, myFees, chainNow, basefee, native, pBal, pAllow], logs] = await Promise.all([
    readMany([
      [D.curve, curveI, "tokenCount"],
      [D.curve, curveI, "maxFirstBuyBps"],
      [D.curve, curveI, "owner"],
      [D.curve, curveI, "fees", [owner]],
      [MULTICALL, multicallI, "getCurrentBlockTimestamp"],
      [MULTICALL, multicallI, "getBasefee"],
      [MULTICALL, multicallI, "getEthBalance", [owner]],
      [D.pollen, tokenI, "balanceOf", [owner]],
      [D.pollen, tokenI, "allowance", [owner, D.curve]],
    ]),
    getLogs([D.curve, D.launcher]),
  ]);
  if (count === null) throw new Error(t("err_curve"));
  const addresses = (await readMany(Array.from({ length: Number(count) }, (_, i) => [D.curve, curveI, "allTokens", [i]]))).filter(Boolean);

  // The events by token.
  const launched = new Map(), meta = new Map(), grads = new Map(), trades = new Map();
  const launcherTokens = [], capLog = [];
  let claimed = 0n;
  for (const e of logs) {
    const a = e.args;
    if (e.address === D.launcher) {
      if (e.name === "Launched") launcherTokens.push(a.token);
      continue;
    }
    if (e.name === "CurveLaunched") launched.set(a.token, e);
    else if (e.name === "LaunchMetadata") meta.set(a.token, a);
    else if (e.name === "Graduated") grads.set(a.token, e);
    else if (e.name === "Trade") {
      if (!trades.has(a.token)) trades.set(a.token, []);
      trades.get(a.token).push({ trader: a.trader, isBuy: a.isBuy, pollen: a.pollenAmount, tok: a.tokenAmount, fee: a.fee, time: e.time, tx: e.tx });
    } else if (e.name === "FeesClaimed" && a.account === account) claimed += a.amount;
    else if (e.name === "MaxFirstBuyChanged") capLog.push({ from: a.oldBps, to: a.newBps, time: e.time, tx: e.tx });
  }

  // Per token: its curve, name, symbol, the wallet's balance and allowance, and a pool created before graduation.
  // Then the known symbols (for name copies) and the listing state of the graduated tokens' pools.
  const PER = 6;
  const others = [...new Set([D.pollen, D.nectar, ...launcherTokens])];
  const pools = addresses.map((a) => grads.get(a)?.args.pool ?? null);
  const r = await readMany([
    ...addresses.flatMap((a) => [
      [D.curve, curveI, "curves", [a]], [a, tokenI, "name"], [a, tokenI, "symbol"],
      [a, tokenI, "balanceOf", [owner]], [a, tokenI, "allowance", [owner, D.curve]], [D.factory, factoryI, "getPool", [a, D.pollen]],
    ]),
    ...others.map((a) => [a, tokenI, "symbol"]),
    ...pools.filter(Boolean).map((p) => [D.registry, registryI, "listings", [p]]),
  ]);

  const tokens = addresses.map((address, i) => {
    const [c, name, symbol, balance, allowance, prePool] = r.slice(i * PER, (i + 1) * PER);
    const ev = launched.get(address), m = meta.get(address), g = grads.get(address), list = trades.get(address) ?? [];
    const status = STATUS[Number(c?.status ?? 0)];
    const raw = symbol ?? "?";
    const tk = {
      address, index: i, creator: c?.creator ?? ethers.ZeroAddress, status,
      // After graduation the contract shows 0 (everything went into the pool): the values at that moment are used.
      x: status === "grad" ? X_END : c?.tokenReserve ?? T0, R: status === "grad" ? G : c?.pollenReserve ?? 0n,
      pool: c?.pool && c.pool !== ethers.ZeroAddress ? c.pool : null,
      prePool: prePool && prePool !== ethers.ZeroAddress ? prePool : null,
      rawSymbol: raw, symbol: esc(raw), initials: esc(raw.slice(0, 4)), rawName: name ?? raw, name: esc(name ?? raw),
      balance: balance ?? 0n, allowance: allowance ?? 0n,
      meta: { description: m?.description ?? "", website: m?.website ?? "", x: m?.x ?? "", telegram: m?.telegram ?? "" },
      image: safeUrl(m?.image ?? ""),
      time: ev?.time ?? null, tx: ev?.tx ?? null, trades: list.slice().reverse(),
      grad: g ? { caller: g.args.caller, poolTokens: g.args.poolTokens, burned: g.args.burnedTokens, liquidity: g.args.liquidity, time: g.time, tx: g.tx } : null,
      color: colorFor(raw.trim().toUpperCase()), listing: "none",
    };
    // Volume (gross: a buy's payment, a sell's payout with the fee), fees and holders from the trades.
    const net = new Map();
    tk.vol = 0n;
    tk.fees = 0n;
    tk.creatorFees = 0n;
    for (const x of list) {
      tk.vol += x.isBuy ? x.pollen : x.pollen + x.fee;
      tk.fees += x.fee;
      tk.creatorFees += creatorPart(x.fee);
      net.set(x.trader, (net.get(x.trader) ?? 0n) + (x.isBuy ? x.tok : -x.tok));
    }
    tk.holders = [...net.values()].filter((v) => v > 0n).length;
    // The first buy is in the launch transaction (the creator's).
    const first = list.find((x) => x.tx === tk.tx && x.isBuy);
    tk.first = first ? { pollen: first.pollen, tok: first.tok } : null;
    return tk;
  });

  // Name copy: the symbol already belongs to a known token (POLLEN, NECTAR, a launcher token) or an earlier curve
  // token, at another address.
  const symbols = new Map();
  others.forEach((address, i) => {
    const s = r[addresses.length * PER + i];
    if (s && !symbols.has(s.trim().toUpperCase())) symbols.set(s.trim().toUpperCase(), address);
  });
  for (const tk of tokens) {
    const key = tk.rawSymbol.trim().toUpperCase();
    if (symbols.has(key) && symbols.get(key) !== tk.address) {
      tk.copyOf = symbols.get(key);
      tk.color = "var(--t-fake)";
    } else symbols.set(key, tk.address);
  }

  // The listing state of the graduated pools.
  let li = addresses.length * PER + others.length;
  tokens.forEach((tk, i) => {
    if (pools[i]) tk.listing = LISTING[Number(r[li++]?.status ?? 0)];
  });

  return {
    tokens, byAddress: new Map(tokens.map((tk) => [tk.address, tk])), symbols,
    cap: cap ?? 0n, operator, myFees: myFees ?? 0n, claimed, capLog,
    pBal: pBal ?? 0n, pAllow: pAllow ?? 0n, native: native ?? 0n, basefee: basefee ?? 0n,
    chainNow: Number(chainNow ?? Math.floor(Date.now() / 1000)), loadedAt: Date.now(),
  };
}

// ---------- Pieces of the views ----------

function copyOf(sym) {
  return sym ? state.data?.symbols.get(sym) ?? null : null;
}

function prog(R, sm = false) {
  const w = share(R, G) * 100;
  return `<div class="prog ${R >= G ? "full" : ""} ${sm ? "sm" : ""}"><span style="width:${Math.max(R > 0n ? 1.5 : 0, w)}%"></span></div>`;
}

function statusBadges(tk) {
  const b = [];
  if (tk.status === "active") b.push(badge("info", t("b_active", { pct: pct(share(tk.R, G)) })));
  if (tk.status === "full") b.push(badge("warn", t("b_full")));
  if (tk.status === "grad") {
    b.push(badge("good", t("b_grad")));
    const cls = { listed: "good", pending: "info", rejected: "bad", none: "warn" }[tk.listing];
    const key = { listed: "b_listed", pending: "b_pending", rejected: "b_rejected", none: "b_nolist" }[tk.listing];
    b.push(badge(cls, t(key)));
  }
  if (tk.copyOf) b.push(badge("bad", t("b_copy")));
  return b.join("");
}

// Text for buyers: the same in the launch preview (from the form) and on the token's page (from the chain).
// name and sym are already escaped.
function rulesHtml(x) {
  const sym = x.sym || esc(t("def_sym")), name = x.name || esc(t("def_name"));
  return [
    t("r_supply", { name, sym, supply: fmt(1e9) }),
    x.first ? t("r_first", { n: fmtTok(x.first.tok), cost: fmtP(x.first.pollen), pct: pct(share(x.first.tok, T0)) }) : t("r_nofirst"),
    t("r_price"),
    t("r_fee"),
    t("r_grad"),
    t("r_pool", { pool: fmtTok(POOL_TOK), burn: fmtTok(BURN) }),
    t("r_token"),
  ].map((p) => `<p>${p}</p>`).join("");
}

// The price against the tokens sold, with the area under the curve (the net POLLEN paid in) and the typed trade.
function chartSvg(tk, q) {
  const W = 640, H = 236, L = 44, Rp = 16, T = 18, B = 34;
  const T0f = 1e9, Kf = 2e11, X1 = 780e6, Y1 = 2.65;
  const S_END = T0f - toNum(X_END);
  const sx = (s) => (L + (s / X1) * (W - L - Rp)).toFixed(1);
  const sy = (p) => (T + (1 - p / Y1) * (H - T - B)).toFixed(1);
  const pm = (s) => (Kf / (T0f - s) ** 2) * 1e6; // POLLEN per 1M tokens after s tokens sold
  const pts = (a, b, n = 48) => {
    const out = [];
    for (let i = 0; i <= n; i++) {
      const s = a + ((b - a) * i) / n;
      out.push(`${sx(s)},${sy(pm(s))}`);
    }
    return out;
  };
  const area = (a, b) => (b > a + 1 ? `M${sx(a)},${sy(0)} L${pts(a, b).join(" L")} L${sx(b)},${sy(0)} Z` : "");
  const sold = T0f - toNum(tk.x);
  let prev = "", leg = "";
  if (q && q.side === "buy") {
    prev = `<path d="${area(sold, T0f - toNum(q.x2))}" fill="var(--info)" opacity=".45"/>`;
    leg = `<span><i style="--c:var(--info);--o:.45"></i>${t("ch_buy", { n: fmtP(q.net) })}</span>`;
  }
  if (q && q.side === "sell") {
    prev = `<path d="${area(T0f - toNum(q.x2), sold)}" fill="var(--bad)" opacity=".4"/>`;
    leg = `<span><i style="--c:var(--bad);--o:.4"></i>${t("ch_sell", { n: fmtP(q.gross) })}</span>`;
  }
  const yt = [0, 0.5, 1, 1.5, 2, 2.45], xt = [[0, "0"], [200e6, "200 M"], [400e6, "400 M"], [600e6, "600 M"], [S_END, "714 M"]];
  const dotS = q ? T0f - toNum(q.x2) : sold;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${t("ch_aria")}">
    ${yt.map((v) => `<line x1="${L}" x2="${W - Rp}" y1="${sy(v)}" y2="${sy(v)}" stroke="var(--chart-grid)"/><text x="${L - 6}" y="${+sy(v) + 4}" text-anchor="end">${fmt(v)}</text>`).join("")}
    ${xt.map(([s, label]) => `<text x="${sx(s)}" y="${H - B + 16}" text-anchor="middle">${label}</text>`).join("")}
    <text x="${L}" y="11" class="lab">${t("ch_y")}</text>
    <text x="${W - Rp}" y="${H - 3}" text-anchor="end" class="lab">${t("ch_x")}</text>
    <path d="${area(0, sold)}" fill="var(--accent)" opacity=".22"/>
    ${prev}
    <polyline points="${pts(0, S_END, 90).join(" ")}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round"/>
    <line x1="${sx(S_END)}" x2="${sx(S_END)}" y1="${sy(0)}" y2="${sy(Y1)}" stroke="var(--good)" stroke-width="1.5" stroke-dasharray="4 4"/>
    <text x="${+sx(S_END) - 6}" y="${T + 8}" text-anchor="end" class="lab" style="fill:var(--good)">${t("ch_grad")}</text>
    <circle cx="${sx(sold)}" cy="${sy(pm(sold))}" r="5.5" fill="var(--accent)" stroke="var(--surface)" stroke-width="2"/>
    ${q ? `<circle cx="${sx(dotS)}" cy="${sy(pm(dotS))}" r="4" fill="var(--surface)" stroke="${q.side === "buy" ? "var(--info)" : "var(--bad)"}" stroke-width="2.5"/>` : ""}
  </svg>
  <div class="chart-leg"><span><i style="--c:var(--accent);--o:.35"></i>${t("ch_area", { n: fmtP(tk.R) })}</span>${leg}</div>`;
}

// ---------- Views ----------

function subnavHtml() {
  const v = state.view === "token" ? "tokens" : state.view;
  const link = (id) => `<a href="#${id}" class="${v === id ? "active" : ""}">${t(`v_${id}`)}</a>`;
  return `<nav class="subnav">${link("tokens")}${link("launch")}${link("fees")}${isOperator() ? link("admin") : ""}</nav>`;
}

function viewTokens() {
  const all = state.data.tokens;
  const order = { active: 0, full: 1, grad: 2, none: 3 };
  const list = all.filter((tk) => state.filter === "all" || tk.status === state.filter)
    .sort((a, b) => order[a.status] - order[b.status] || (b.R > a.R ? 1 : b.R < a.R ? -1 : b.index - a.index));
  const n = (s) => all.filter((tk) => tk.status === s).length;
  const locked = all.filter((tk) => tk.status !== "grad").reduce((s, tk) => s + tk.R, 0n);
  const rows = list.map((tk) => {
    const p = priceOf(tk.x, tk.R);
    return `
    <a class="trow" href="#token/${tk.address}">
      <span class="c-tok">${av(tk, 34)}<span style="min-width:0"><b>${tk.name}</b><span class="c-sub">${tk.symbol} · ${esc(walletLabel(tk.creator))}${tk.time ? ` · ${ago(tk.time)}` : ""}</span></span></span>
      <span class="c-prog" data-label="${t("col_curve")}">${prog(tk.R, true)}<span class="proglab"><span>${fmtP(tk.R)} / 500 POLLEN</span><span>${pct(share(tk.R, G))}</span></span></span>
      <span data-label="${t("col_price")}">${fmt(p * 1e6)} <span class="muted">POLLEN</span></span>
      <span data-label="${t("col_mcap")}">${fmt(p * 1e9)} <span class="muted">POLLEN</span></span>
      <span data-label="${t("col_holders")}">${tk.holders}</span>
      <span data-label="${t("col_status")}" class="badges">${statusBadges(tk)}</span>
    </a>`;
  }).join("");
  const seg = (k, key) => `<button data-action="filter" data-k="${k}" class="${state.filter === k ? "active" : ""}">${t(key)}</button>`;
  const empty = all.length
    ? `<div class="empty"><p>${t("none_filter")}</p></div>`
    : `<div class="empty"><p>${t("none_yet")}</p><a class="btn btn-primary" href="#launch">${t("go_launch")}</a></div>`;
  return `
  <div class="phead"><div><h1>${t("h_tokens")}</h1><p>${t("p_tokens")}</p></div>
    <a class="btn btn-primary" href="#launch">${t("go_launch")}</a></div>
  <div class="strip">
    <div class="card"><small>${t("s_active")}</small><b>${n("active")}</b></div>
    <div class="card"><small>${t("s_full")}</small><b>${n("full")}</b></div>
    <div class="card"><small>${t("s_grad")}</small><b>${n("grad")}</b></div>
    <div class="card"><small>${t("s_locked")}</small><b>${fmtP(locked)}</b></div>
  </div>
  <div class="filters">
    <div class="seg">${seg("all", "fl_all")}${seg("active", "s_active")}${seg("full", "s_full")}${seg("grad", "s_grad")}</div>
    <small>${t("click_row")}</small>
  </div>
  <div class="card ttable">
    <div class="trow head"><span>${t("col_token")}</span><span>${t("col_curve")}</span><span>${t("col_price")}</span><span>${t("col_mcap")}</span><span>${t("col_holders")}</span><span>${t("col_status")}</span></div>
    ${rows || empty}
  </div>
  <div class="banner info"><span class="b-ic">i</span><div><strong>${t("what_h")}</strong>${t("what_p")}</div></div>`;
}

function viewToken() {
  const tk = cur(), p = priceOf(tk.x, tk.R), sold = T0 - tk.x;
  const links = [["website", "f_web"], ["x", "f_x"], ["telegram", "f_tg"]].filter(([k]) => safeUrl(tk.meta[k]))
    .map(([k, key]) => `<a class="chip" href="${esc(tk.meta[k])}" target="_blank" rel="noopener noreferrer">↗ ${t(key)}</a>`).join("");
  const trades = tk.trades.slice(0, 8).map((x) => `<div class="tline">
      <span>${whoHtml(x.trader)}${x.trader === tk.creator ? ` <span class="muted">${t("tr_creator")}</span>` : ""}</span>
      <span>${x.isBuy ? badge("good", t("tr_buy")) : badge("bad", t("tr_sell"))}</span>
      <span>${fmtP(x.pollen)} POLLEN</span><span>${fmtTok(x.tok)} ${tk.symbol}</span>
      <span class="muted">${txLink(x.tx, ago(x.time) || "tx")}</span></div>`).join("");
  const left = tk.status === "active" ? t("pl_left", { net: fmtP(G - tk.R), gross: fmtP(closingAmount(tk)) }) : tk.status === "full" ? t("pl_full") : t("pl_grad");
  const side = tk.status === "active" ? tradeCard(tk) : tk.status === "full" ? gradCard(tk) : doneCard(tk);
  return `
  <div class="phead">
    <div class="pv-top" style="flex:1;min-width:260px">${av(tk, 52)}
      <div class="grow"><a href="#tokens">${t("back")}</a>
        <h1>${tk.name} <span class="muted" style="font-weight:600;font-size:1rem">${tk.symbol}</span></h1>
        <small>${t("tv_creator", { who: whoHtml(tk.creator) })}${tk.time ? ` · ${t("tv_launched", { ago: ago(tk.time) })}` : ""} · ${addrLink(tk.address)}</small></div></div>
    <div class="badges">${statusBadges(tk)}</div>
  </div>
  ${tk.copyOf ? `<div class="banner warn" style="margin:0 0 16px"><span class="b-ic">!</span><div><strong>${t("copy_h")}</strong>${t("copy_tv", { addr: addrLink(tk.copyOf) })}</div></div>` : ""}
  <div class="lgrid">
    <div class="lmain">
      <div class="card card-pad">
        <div class="stats4">
          <div class="stat"><small>${tk.status === "grad" ? t("st_price_grad") : t("st_price")}</small><b>${fmt(p * 1e6)} POLLEN</b></div>
          <div class="stat"><small>${t("st_mcap")}</small><b>${fmt(p * 1e9)} POLLEN</b></div>
          <div class="stat"><small>${t("st_raised")}</small><b>${fmtP(tk.R)} POLLEN</b></div>
          <div class="stat"><small>${t("st_sold")}</small><b>${fmtTok(sold)} · ${pct(share(sold, T0))}</b></div>
        </div>
        ${prog(tk.R)}
        <div class="proglab"><span>${left}</span><span>${fmtP(tk.R)} / 500 POLLEN</span></div>
        <div id="chart"></div>
        <details class="explain"><summary>${t("area_h")}</summary><p>${t("area_p")}</p></details>
      </div>
      <div class="card card-pad"><h2>${t("s_rules")}</h2>
        ${tk.meta.description ? `<p class="pv-desc" style="margin:0">${esc(tk.meta.description)}</p>` : ""}${links ? `<div class="links">${links}</div>` : ""}
        <div class="rules">${rulesHtml({ name: tk.name, sym: tk.symbol, first: tk.first })}</div></div>
      <div class="card card-pad"><h2>${t("tr_h")}</h2>
        ${trades ? `<div class="tline head"><span>${t("tr_who")}</span><span>${t("tr_what")}</span><span>POLLEN</span><span>${tk.symbol}</span><span>${t("tr_when")}</span></div>${trades}` : `<p class="note">${t("tr_none")}</p>`}
        <small style="margin-top:8px">${t("tr_note", { n: tk.trades.length, last: tk.trades.length > 8 ? t("tr_last") : "" })}</small></div>
    </div>
    <div class="lcol">${side}${infoCard(tk)}</div>
  </div>`;
}

function tradeCard(tk) {
  const buy = state.side === "buy";
  const closing = closingAmount(tk);
  const quick = buy
    ? ["10", "50", "100"].map((v) => `<button class="btn btn-sm" data-action="setamt" data-val="${v}">${v} POLLEN</button>`).join("") +
      `<button class="btn btn-sm" data-action="setamt" data-val="${exact(closing)}">${t("q_close", { n: fmtP(closing) })}</button>`
    : !state.account ? ""
    : [[4n, "25%"], [2n, "50%"], [1n, t("q_all")]].map(([d, label]) =>
      `<button class="btn btn-sm" data-action="setamt" data-val="${exact(tk.balance / d)}" ${tk.balance > 0n ? "" : "disabled"}>${label}</button>`).join("");
  const balLine = !state.account ? t("bal_connect")
    : buy ? t("bal", { n: fmtP(state.data.pBal), sym: "POLLEN" }) : t("bal", { n: fmtTok(tk.balance), sym: tk.symbol });
  const sideBtn = (s) => `<button data-action="side" data-s="${s}" class="${state.side === s ? "active" : ""}">${t(`side_${s}`)}</button>`;
  return `<div class="card pv">
    <div class="seg wide">${sideBtn("buy")}${sideBtn("sell")}</div>
    <label class="field">${buy ? t("f_pay") : t("f_sell", { sym: tk.symbol })}
      <span class="inwrap"><input data-amt value="${esc(state.amt)}" placeholder="0" inputmode="decimal" autocomplete="off"><span class="unit">${buy ? "POLLEN" : tk.symbol}</span></span>
      <span class="help">${balLine}</span><span class="ferr" id="amterr"></span></label>
    <div class="quick">${quick}</div>
    <div class="kv" id="quote"></div>
    <div id="closenote"></div>
    <div class="slip"><small>${t("slip")}</small>
      <div class="seg">${[50n, 100n, 300n].map((v) => `<button data-action="slip" data-v="${v}" class="${state.slipBps === v ? "active" : ""}">${pct(Number(v) / 1e4)}</button>`).join("")}</div></div>
    <div id="tradeact"></div>
  </div>`;
}

function gradCard(tk) {
  const gas = tk.prePool ? GAS.gradOld : GAS.gradNew;
  return `<div class="card pv">
    <h2>${t("gc_h")}</h2>
    <p class="note">${t("gc_p")}</p>
    <div class="kv">
      ${kv(t("gc_pool"), `500 POLLEN + ${fmtTok(POOL_TOK)} ${tk.symbol}`)}
      ${kv(t("gc_burn"), `${fmtTok(BURN)} ${tk.symbol}`)}
      ${kv(t("gc_price"), perM(priceOf(X_END, G)))}
      ${kv("", t("gc_same"), "muted")}
      ${kv(t("gc_lp"), t("gc_lp_v"))}
      ${kv(t("gc_listing"), t("gc_auto"))}
      ${kv(t("gc_factory"), tk.prePool ? t("gc_exists", { addr: addrLink(tk.prePool) }) : t("gc_new"))}
      ${kv(t("gc_gas"), `≈ ${fmt(Number(gas) / 1e6)} M ≈ ${gasCost(gas)}`)}
    </div>
    ${tk.prePool ? `<div class="banner info" style="margin:0 0 14px"><span class="b-ic">i</span><div><strong>${t("gc_pre_h")}</strong>${t("gc_pre_p")}</div></div>` : ""}
    <ol class="steps"><li data-n="1" class="now">${t("gc_step")}</li></ol>
    ${actionBtn(`<button class="btn btn-primary btn-block" data-action="graduate">${t("gc_btn")}</button>`)}
  </div>`;
}

function doneCard(tk) {
  const g = tk.grad;
  const listing = { listed: ["ls_listed", "good"], rejected: ["ls_rejected", "bad"], pending: ["ls_pending", "muted"], none: ["ls_none", "muted"] }[tk.listing];
  return `<div class="card pv">
    <h2>${t("dc_h")}</h2>
    <div class="kv">
      ${kv(t("dc_pool"), tk.pool ? addrLink(tk.pool) : "–")}
      ${kv(t("dc_res"), `500 POLLEN + ${fmtTok(g?.poolTokens ?? POOL_TOK)} ${tk.symbol}`)}
      ${kv(t("dc_burned"), `${fmtTok(g?.burned ?? BURN)} ${tk.symbol}`)}
      ${kv(t("dc_price"), perM(priceOf(X_END, G)))}
      ${g ? kv(t("dc_by"), `${whoHtml(g.caller)} · ${txLink(g.tx, ago(g.time) || "tx")}`) : ""}
      ${kv(t("dc_listing"), t(listing[0]), listing[1])}
    </div>
    <p class="note">${t("dc_note")}</p>
    ${tk.pool ? `<a class="btn btn-primary btn-block" href="lp.html#pool/${tk.pool}">${t("dc_trade")}</a>` : ""}
  </div>`;
}

function infoCard(tk) {
  const op = tk.fees - tk.creatorFees;
  return `<div class="card pv"><h2>${t("ic_h")}</h2><div class="kv" style="margin:0">
    ${state.account ? kv(t("ic_mine"), `${fmtTok(tk.balance)} ${tk.symbol}${tk.balance > 0n ? ` · ${pct(share(tk.balance, T0))}` : ""}`) : ""}
    ${kv(t("ic_holders"), `${tk.holders}`)}
    ${kv(t("ic_vol"), `${fmtP(tk.vol)} POLLEN`)}
    ${kv(t("ic_fees"), `${fmtP(tk.fees)} POLLEN`)}
    ${kv(t("q_creator"), `${fmtP(tk.creatorFees)} POLLEN`, "", true)}
    ${kv(t("q_operator"), `${fmtP(op)} POLLEN`, "", true)}
    ${kv(t("ic_token"), addrLink(tk.address))}
    ${kv(t("ic_curve"), `${addrLink(D.curve)} · ${t("ic_curve_v")}`)}
  </div><small style="margin-top:8px">${t("ic_note")}</small></div>`;
}

// Live update while typing: the input field is not redrawn, so the focus stays.
function liveTrade() {
  const tk = cur();
  if (!tk) return;
  const buy = state.side === "buy", a = parseOrNull(state.amt);
  const q = tk.status === "active" && a ? (buy ? quoteBuy(tk, a) : quoteSell(tk, a)) : null;
  $("#chart").innerHTML = chartSvg(tk, q);
  const qb = $("#quote");
  if (!qb) return;
  let err = "", lowBalance = false;
  if (a === null) err = t("e_num");
  else if (!buy && a > 0n && !q) err = t("e_circ");
  else if (state.account && a > 0n) {
    if (buy && q && q.used > state.data.pBal) err = t("e_bal", { sym: "POLLEN", need: exact(q.used), have: exact(state.data.pBal) });
    if (!buy && a > tk.balance) err = t("e_have", { sym: tk.rawSymbol, have: exact(tk.balance) });
    lowBalance = !!err;
  }
  if (q && q.side === "buy" && q.out === 0n) {
    err = t("e_tiny");
    lowBalance = false;
  }
  $("#amterr").textContent = err;

  const p0 = priceOf(tk.x, tk.R), minOut = q ? ((buy ? q.out : q.net) * (BPS - state.slipBps)) / BPS : 0n;
  const feeRows = (fee) => kv(t("q_fee"), `${fmtP(fee)} POLLEN`) +
    kv(t("q_creator"), `${fmtP(creatorPart(fee))} POLLEN`, "", true) + kv(t("q_operator"), `${fmtP(fee - creatorPart(fee))} POLLEN`, "", true);
  if (!q) qb.innerHTML = `<div><span class="k">${t("q_hint")}</span></div>`;
  else if (buy) {
    const p1 = priceOf(q.x2, q.R2);
    qb.innerHTML = kv(t("q_get"), `${fmtTok(q.out)} ${tk.symbol}`, "good") + kv("", t("q_supply", { pct: pct(share(q.out, T0)) }), "muted") +
      kv(t("q_avg"), q.out > 0n ? perM(toNum(q.used) / toNum(q.out)) : "–") + kv(t("q_after"), `${perM(p1)} (+${pct(p1 / p0 - 1)})`) +
      feeRows(q.fee) + kv(t("q_min"), `${fmtTok(minOut)} ${tk.symbol}`);
  } else {
    const p1 = priceOf(q.x2, q.R2);
    qb.innerHTML = kv(t("q_get"), `${fmtP(q.net)} POLLEN`, "good") +
      kv(t("q_avg"), perM(toNum(q.net) / toNum(q.a))) + kv(t("q_after"), `${perM(p1)} (−${pct(1 - p1 / p0)})`) +
      feeRows(q.fee) + kv(t("q_min"), `${fmtP(minOut)} POLLEN`);
  }
  $("#closenote").innerHTML = q && q.closes
    ? `<div class="banner good" style="margin:0 0 12px"><span class="b-ic">✓</span><div><strong>${t("cn_h")}</strong>${
      t("cn_p", { used: exact(q.used), net: fmtP(q.net), refund: q.refund > 0n ? t("cn_refund", { n: fmtP(q.refund) }) : "" })}</div></div>` : "";

  // Button and steps
  const need = q ? (buy ? q.used : q.a) : 0n;
  const allowance = buy ? state.data.pAllow : tk.allowance;
  const approved = need > 0n && allowance >= need;
  const sym = buy ? "POLLEN" : tk.symbol;
  const gas = buy ? (tk.balance === 0n ? GAS.buyNew : GAS.buy) : GAS.sell;
  let btn;
  if (!q) btn = `<button class="btn btn-primary btn-block" disabled>${t(err ? "b_fix" : "b_enter")}</button>`;
  else if (err) btn = `<button class="btn btn-primary btn-block" disabled>${t(lowBalance ? "b_nobal" : "b_fix")}</button>`;
  else if (!approved) btn = `<button class="btn btn-primary btn-block" data-action="approve">${t("b_approve", { amount: exact(need), sym })}</button>`;
  else btn = `<button class="btn btn-primary btn-block" data-action="trade">${t(buy ? "b_buy" : "b_sell")}</button>`;
  const ready = q && !err && state.account;
  $("#tradeact").innerHTML = `<ol class="steps">
      <li data-n="1" class="${approved ? "done" : ready ? "now" : ""}">${t("st1", { sym, what: t(buy ? "st1_buy" : "st1_sell") })}</li>
      <li data-n="2" class="${approved ? "now" : ""}">${t(buy ? "st2_buy" : "st2_sell", { sym: tk.symbol })}</li></ol>${actionBtn(btn)}
    <small style="margin-top:8px">${t("gas_line", {
      n: fmt(Number(gas) / 1000),
      approve: approved ? "" : t("gas_approve", { n: fmt(Number(GAS.approve) / 1000) }),
      cost: gasCost(gas + (approved ? 0n : GAS.approve)),
    })}</small>`;
}

// ---------- Launch ----------

const field = (k, label, inner, help = "") =>
  `<label class="field" data-fieldwrap="${k}">${label}${inner}${help ? `<span class="help">${help}</span>` : ""}<span class="ferr" data-err="${k}"></span></label>`;
const input = (k, ph = "", extra = "") => `<input data-f="${k}" value="${esc(state.f[k])}" placeholder="${esc(ph)}" ${extra}>`;
const quickBtn = (k, value, label) => `<button class="btn btn-sm" data-action="setf" data-k="${k}" data-val="${esc(value)}">${label}</button>`;

function viewLaunch() {
  const cap = state.data.cap, ci = capInfo(cap);
  const capText = ci.off ? t("p_cap_off") : ci.unlimited ? t("p_cap_none") : t("p_cap", { cap: capLabel(cap), max: exact(ci.pol) });
  const fixed = [
    ["fx_supply", fmt(1e9)], ["fx_pair", "POLLEN"], ["fx_virtual", "200 POLLEN"], ["fx_open", perM(priceOf(T0, 0n))],
    ["fx_grad", t("fx_grad_v")], ["fx_final", `${perM(priceOf(X_END, G))} (×${fmt(12.25)})`],
    ["fx_fee", t("fx_fee_v")], ["fx_share", "0%"], ["fx_cap", t("fx_cap_v", { cap: capLabel(cap) })],
    ["fx_after", t("fx_after_v")], ["fx_listing", t("fx_auto")],
  ].map(([k, v]) => `<div>${t(k)}<b>${v}</b></div>`).join("");
  const flow = [1, 2, 3, 4].map((n) => `<div class="card"><span class="n">${n}</span><b>${t(`flow${n}_h`)}</b><p>${t(`flow${n}_p`)}</p></div>`).join("");
  return `
  <div class="phead"><div><h1>${t("h_launch")}</h1><p>${t("p_launch", { curve: addrLink(D.curve) })}</p></div></div>
  <div class="lgrid">
    <div class="card formcard">
      <div class="sect"><h3>${t("s_token")}</h3>
        <div class="fgrid">
          ${field("name", t("f_name"), input("name", t("ph_name"), 'maxlength="40" autocomplete="off"'))}
          ${field("sym", t("f_sym"), input("sym", t("ph_sym"), 'maxlength="11" autocomplete="off" style="text-transform:uppercase"'))}
        </div>
        <div id="copywarn"></div>
        ${field("desc", t("f_desc"), `<textarea data-f="desc" placeholder="${esc(t("ph_desc"))}">${esc(state.f.desc)}</textarea>`)}
        ${field("img", t("f_img"), input("img", "https://…"), t("h_img"))}
        <details class="explain" ${state.f.web || state.f.x || state.f.tg ? "open" : ""}><summary>${t("f_links")}</summary>
          ${field("web", t("f_web"), input("web", "https://"))}
          <div class="fgrid">${field("x", t("f_x"), input("x", "https://x.com/…"))}${field("tg", t("f_tg"), input("tg", "https://t.me/…"))}</div>
        </details></div>
      <div class="sect"><h3>${t("s_fixed")}</h3><p>${t("p_fixed")}</p><div class="fixed">${fixed}</div></div>
      <div class="sect"><h3>${t("s_first")}</h3>
        <p>${t("p_first")} ${capText}${isOperator() ? ` <a href="#admin">${t("v_admin")} →</a>` : ""}</p>
        ${field("fb", t("f_fb"), `<span class="inwrap">${input("fb", "0", `inputmode="decimal" autocomplete="off" ${ci.off ? "disabled" : ""}`)}<span class="unit">POLLEN</span></span>`,
          state.account ? t("bal", { n: fmtP(state.data.pBal), sym: "POLLEN" }) : "")}
        <div class="quick">${ci.off ? "" : ["0", "5", "10", "25"].map((v) => quickBtn("fb", v, `${v} POLLEN`)).join("") + quickBtn("fb", exact(ci.pol), t("q_cap", { n: fmtP(ci.pol) }))}</div>
        <p class="note" id="fbnote" style="margin-top:8px"></p></div>
      <div class="sect"><h3>${t("s_rules")}</h3><div class="rules" id="rules"></div></div>
      <div class="sect" id="actbox"></div>
    </div>
    <div class="lcol" id="pv"></div>
  </div>
  <h2 class="flow-h">${t("flow_h")}</h2>
  <div class="flow">${flow}</div>`;
}

// The form as the contract would get it.
function cfg() {
  const f = state.f;
  return {
    name: f.name.trim(), sym: f.sym.trim().toUpperCase(), desc: f.desc.trim(), img: f.img.trim(),
    links: { web: f.web.trim(), x: f.x.trim(), tg: f.tg.trim() }, fb: parseOrNull(f.fb),
  };
}
// The same rules as the contract, plus the balance. The key is the field's name; the texts are raw (not HTML).
function errors(c) {
  const e = {}, cap = state.data.cap, ci = capInfo(cap);
  const nameBytes = bytes(c.name);
  if (!c.name) e.name = t("e_name_empty");
  else if (nameBytes > RULES.nameBytes) e.name = t("e_name_long", { n: nameBytes });
  if (!c.sym) e.sym = t("e_sym_empty");
  else if (!/^[A-Z0-9]{2,11}$/.test(c.sym)) e.sym = t("e_sym_bad");
  if (bytes(c.desc) > RULES.descBytes) e.desc = t("e_desc_long", { n: bytes(c.desc) });
  for (const [k, v] of [["img", c.img], ["web", c.links.web], ["x", c.links.x], ["tg", c.links.tg]]) {
    if (v && !safeUrl(v)) e[k] = t("e_link_bad");
    else if (bytes(v) > RULES.linkBytes) e[k] = t("e_link_long");
  }
  if (c.fb === null) e.fb = t("e_num");
  else if (c.fb > 0n) {
    const q = quoteBuy(FRESH, c.fb);
    if (ci.off) e.fb = t("e_fb_off");
    else if (q.out > ci.tok) e.fb = t("e_fb_cap", { cap: capLabel(cap), max: exact(ci.pol) });
    else if (state.account && q.used > state.data.pBal) e.fb = t("e_bal", { sym: "POLLEN", need: exact(q.used), have: exact(state.data.pBal) });
  }
  return e;
}

function liveLaunch() {
  const c = cfg(), e = errors(c), q = c.fb ? quoteBuy(FRESH, c.fb) : null;
  // An error shows only at a field already touched.
  document.querySelectorAll("[data-err]").forEach((el) => (el.textContent = touched.has(el.dataset.err) ? e[el.dataset.err] || "" : ""));
  document.querySelectorAll("[data-fieldwrap]").forEach((el) => el.classList.toggle("err", !!e[el.dataset.fieldwrap] && touched.has(el.dataset.fieldwrap)));
  const hit = copyOf(c.sym), J = esc(c.sym || t("def_sym"));
  $("#copywarn").innerHTML = hit ? `<div class="banner warn"><span class="b-ic">!</span><div><strong>${t("cw_h", { sym: J, addr: addrLink(hit) })}</strong>${t("cw_p")}</div></div>` : "";
  $("#fbnote").innerHTML = !q || e.fb ? ""
    : q.closes ? t("fn_close", { used: exact(q.used), refund: q.refund > 0n ? t("cn_refund", { n: fmtP(q.refund) }) : "", out: fmtTok(q.out), sym: J, pct: pct(share(q.out, T0)) })
    : t("fn_buy", { out: fmtTok(q.out), sym: J, pct: pct(share(q.out, T0)), price: perM(priceOf(q.x2, q.R2)), up: pct(priceOf(q.x2, q.R2) / priceOf(T0, 0n) - 1) });
  $("#rules").innerHTML = rulesHtml({ name: esc(c.name), sym: esc(c.sym), first: q && !e.fb ? { pollen: q.used, tok: q.out } : null });

  const list = Object.values(e);
  const approved = !q || state.data.pAllow >= q.used;
  let btn;
  if (list.length) btn = `<button class="btn btn-primary btn-block" disabled>${t("a_fix")}</button>`;
  else if (!approved) btn = `<button class="btn btn-primary btn-block" data-action="approve-launch">${t("a_approve", { amount: exact(q.used) })}</button>`;
  else btn = `<button class="btn btn-primary btn-block" data-action="launch">${t(q ? "a_launch2" : "a_launch")}</button>`;
  $("#actbox").innerHTML = `<h3>${t("s_act")}</h3><p>${t(q ? "p_act2" : "p_act1")}</p>
    ${list.length && state.account && touched.size ? `<ul class="checklist">${list.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
    <ol class="steps">
      ${q ? `<li data-n="1" class="${approved ? "done" : "now"}">${t("a_step1")}</li>` : ""}
      <li data-n="${q ? 2 : 1}" class="${approved ? "now" : ""}">${t("a_step2", { first: q ? t("a_step2_first") : "" })}</li>
    </ol>${actionBtn(btn)}`;
  renderPreview(c, e, q && !e.fb ? q : null);
}

function renderPreview(c, e, q) {
  const sym = c.sym || t("def_sym"), hit = copyOf(c.sym);
  const col = hit ? "var(--t-fake)" : c.sym ? colorFor(c.sym) : "var(--surface-3)";
  const img = c.img && !e.img ? imgTag(c.img) : "";
  const links = [["web", "f_web"], ["x", "f_x"], ["tg", "f_tg"]].filter(([k]) => c.links[k] && !e[k]).map(([, key]) => `<span class="chip">↗ ${t(key)}</span>`).join("");
  const R = q ? q.R2 : 0n, x = q ? q.x2 : T0;
  const gas = q ? GAS.launchBuy : GAS.launch, gasAll = gas + (q && state.data.pAllow < q.used ? GAS.approve : 0n);
  const native = state.data.native, cur = CHAIN.currency.symbol;
  const who = state.account ? esc(walletLabel(state.account)) : "–";
  $("#pv").innerHTML = `
  <div class="card pv">
    <div class="card-head"><h2>${t("pv_h")}</h2><small>${t("pv_s")}</small></div>
    <div class="pv-top"><span class="av" style="--c:${col};--s:48px">${img}${esc(sym.slice(0, 4))}</span>
      <div class="grow"><b>${esc(c.name || t("pv_name"))}</b><small>${t("pv_sub", { sym: esc(sym), who })}</small></div></div>
    <div class="badges" style="margin-top:10px">${badge("neutral", t("b_new"))}${R >= G ? badge("warn", t("b_full")) : badge("info", t("b_active", { pct: pct(share(R, G)) }))}${badge("good", t("b_noshare"))}${hit ? badge("bad", t("b_copy")) : ""}</div>
    ${c.desc ? `<p class="pv-desc">${esc(c.desc)}</p>` : ""}${links ? `<div class="links">${links}</div>` : ""}
    <div style="margin-top:14px">${prog(R)}<div class="proglab"><span>${fmtP(R)} / 500 POLLEN</span><span>${pct(share(R, G))}</span></div></div>
    <div class="pv-stats">
      <div class="stat"><small>${t("pv_open")}</small><b>${fmt(priceOf(T0, 0n) * 1e6)} POLLEN</b></div>
      <div class="stat"><small>${t(q ? "pv_after" : "pv_mcap0")}</small><b>${q ? `${fmt(priceOf(x, R) * 1e6)} POLLEN` : `${fmt(priceOf(T0, 0n) * 1e9)} POLLEN`}</b></div>
      <div class="stat"><small>${t("pv_left")}</small><b>${fmtP(G - R)} POLLEN</b></div>
      <div class="stat"><small>${t("pv_mcap_end")}</small><b>${fmt(priceOf(X_END, G) * 1e9)} POLLEN</b></div>
    </div>
  </div>
  <div class="card pv">
    <h2>${t("fee_h")}</h2>
    <div class="fee-bar"><span class="sw" style="flex:70">${t("fb_curve")}</span><span class="cr" style="flex:18">${fmt(0.7)}</span><span class="op" style="flex:12">${fmt(0.3)}</span></div>
    <div class="kv">
      ${kv(t("fee_curve"), "99 POLLEN")}
      ${kv(t("fee_cr"), `${fmt(0.7)} POLLEN`, "good")}
      ${kv(t("fee_op"), `${fmt(0.3)} POLLEN`)}
    </div>
    <small>${t("fee_note")}</small>
  </div>
  <div class="card pv">
    <h2>${t("cost_h")}</h2>
    <div class="kv" style="margin:0">
      ${kv(t("c_tx"), q ? (state.data.pAllow >= q.used ? t("c_tx1b") : t("c_tx2")) : t("c_tx1"))}
      ${kv(t("c_gas"), `≈ ${fmt(Number(gasAll) / 1e6)} M ≈ ${gasCost(gasAll)}`)}
      ${kv(t("c_spent"), q ? t("c_spent_v", { n: exact(q.used) }) : "0")}
      ${kv(t("c_fee"), t("c_none"))}
      ${state.account ? kv(t("c_bal", { sym: cur }), `${fmt(toNum(native))} ${cur}`, native < 2n * gasAll * (state.data.basefee || 100_000_000n) ? "bad" : "") : ""}
    </div>
  </div>`;
}

// ---------- Fees ----------

function viewFees() {
  const head = `<div class="phead"><div><h1>${t("h_fees")}</h1><p>${t("p_fees")}</p></div></div>`;
  if (!state.account) return head + `<div class="card empty"><p>${t("connect_fees")}</p>${connectBtn("btn btn-primary")}</div>`;
  const op = isOperator();
  const rows = state.data.tokens.map((tk) => {
    const cr = tk.creator === state.account ? tk.creatorFees : 0n, o = op ? tk.fees - tk.creatorFees : 0n;
    return { tk, cr, o, mine: cr + o };
  }).filter((x) => x.mine > 0n);
  const avail = state.data.myFees, claimed = state.data.claimed;
  const stateText = { active: "s_active", full: "s_full", grad: "s_grad", none: "stn_none" };
  const table = rows.map(({ tk, cr, o, mine }) => `<div class="frow">
      <span class="c-tok">${av(tk, 28)}<span style="min-width:0"><b>${tk.name}</b><span class="c-sub">${tk.symbol} · ${t(stateText[tk.status])}</span></span></span>
      <span>${[cr ? badge("good", t("role_cr")) : "", o ? badge("info", t("role_op")) : ""].join(" ")}</span>
      <span>${fmtP(tk.vol)} POLLEN</span><span>${fmtP(tk.fees)} POLLEN</span><span><b>${fmtP(mine)} POLLEN</b></span></div>`).join("");
  const who = esc(walletLabel(state.account));
  const none = op ? t("nf_op", { who }) : state.data.tokens.some((tk) => tk.creator === state.account) ? t("nf_creator", { who }) : t("nf_none", { who });
  return head + `
  <div class="card claimbig ${avail > 0n ? "" : "zero"}">
    <div><small>${t("f_avail")}</small><b>${fmtP(avail)} POLLEN</b>
      <small>${t("f_total", { total: fmtP(avail + claimed), claimed: fmtP(claimed), exact: avail > 0n ? t("f_exact", { n: exact(avail) }) : "" })}</small></div>
    <button class="btn btn-primary" data-action="claim" ${avail > 0n ? "" : "disabled"}>${t("btn_claim")}</button>
  </div>
  ${rows.length ? `<div class="card ttable" style="margin-top:16px">
      <div class="frow head"><span>${t("fc_token")}</span><span>${t("fc_role")}</span><span>${t("fc_vol")}</span><span>${t("fc_fees")}</span><span>${t("fc_mine")}</span></div>${table}</div>`
    : `<div class="card empty" style="margin-top:16px"><p>${none}</p><a class="btn btn-primary" href="#launch">${t("go_launch")}</a></div>`}
  <details class="explain"><summary>${t("fee_how_h")}</summary><p>${t("fee_how_p")}</p></details>`;
}

// ---------- Operations ----------

function viewAdmin() {
  const op = isOperator(), b = state.data.cap, ci = capInfo(b);
  const presets = [[0n, "pr_off"], [500n, null], [2000n, null], [10000n, "pr_none"]];
  const what = presets.map(([v]) => {
    const c = capInfo(v);
    const text = c.off ? t("wh_off") : c.unlimited ? t("wh_none", { n: fmtP(c.pol) })
      : t("wh_cap", { n: exact(c.pol), tok: fmtTok(c.tok), up: pct(priceOf(T0 - c.tok, ceilDiv(K, T0 - c.tok) - V) / priceOf(T0, 0n) - 1) });
    return kv(`<b>${capLabel(v)}</b>${b === v ? t("ad_now_tag") : ""}`, `<span style="font-weight:500">${text}</span>`);
  }).join("");
  const log = state.data.capLog.slice().reverse().map((l) => kv(txLink(l.tx, ago(l.time) || "tx"), `${capLabel(l.from)} → ${capLabel(l.to)}`)).join("");
  return `
  <div class="phead"><div><h1>${t("v_admin")}</h1><p>${t("p_admin", { who: whoHtml(state.data.operator) })}</p></div></div>
  <div class="lgrid">
    <div class="lmain">
      <div class="card card-pad">
        <div class="card-head"><h2>${t("ad_h")}</h2><small>maxFirstBuyBps = ${b}</small></div>
        <div class="stats4" style="grid-template-columns:repeat(3,minmax(0,1fr))">
          <div class="stat"><small>${t("ad_now")}</small><b>${capLabel(b)}</b></div>
          <div class="stat"><small>${t("ad_tok")}</small><b>${ci.off ? "0" : fmtTok(ci.tok)}</b></div>
          <div class="stat"><small>${t("ad_pol")}</small><b>${ci.off ? "–" : fmtP(ci.pol)}</b></div>
        </div>
        <div class="quick">${presets.map(([v, key]) => `<button class="btn ${b === v ? "btn-primary" : ""}" data-action="setcap" data-bps="${v}" ${op && b !== v ? "" : "disabled"}>${key ? t(key) : pct(Number(v) / 1e4)}</button>`).join("")}</div>
        <div class="fgrid" style="align-items:end">
          <label class="field">${t("ad_custom")}
            <span class="inwrap"><input data-capf value="" placeholder="${fmt(Number(b) / 100)}" inputmode="decimal" autocomplete="off" ${op ? "" : "disabled"}><span class="unit">%</span></span>
            <span class="help">${t("ad_custom_h")}</span><span class="ferr" id="caperr"></span></label>
          <div><button class="btn btn-primary btn-block" data-action="savecap" ${op ? "" : "disabled"}>${t("ad_save")}</button></div>
        </div>
        ${op ? `<small style="margin-top:10px">${t("ad_gas", { n: fmt(Number(GAS.cap) / 1000), cost: gasCost(GAS.cap) })}</small>`
          : `<div class="banner info"><span class="b-ic">i</span><div><strong>${t("ad_only_h")}</strong>${t("ad_only_p")}</div></div>`}
      </div>
      <div class="card card-pad"><h2>${t("ad_what_h")}</h2>
        <div class="kv" style="margin:0">${what}</div>
        <p class="note" style="margin:12px 0 0">${t("ad_note")}</p></div>
    </div>
    <div class="lcol">
      <div class="card pv"><h2>${t("fix_h")}</h2>
        <div class="rules" style="margin:0"><p>${t("fix_p1")}</p><p>${t("fix_p2")}</p></div></div>
      <div class="card pv"><h2>${t("log_h")}</h2>
        <div class="kv" style="margin:0">${log}${kv(t("log_deploy"), capLabel(DEPLOY_CAP))}</div>
        <small style="margin-top:8px">${t("log_note")}</small></div>
    </div>
  </div>`;
}

// ---------- Drawing ----------

function render() {
  const main = $("#main");
  if (!state.data) {
    main.innerHTML = `<p class="loading">${t("loading_chain")}</p>`;
    return;
  }
  if (state.view === "token" && !cur()) state.view = "tokens";
  const views = { tokens: viewTokens, token: viewToken, launch: viewLaunch, fees: viewFees, admin: viewAdmin };
  main.innerHTML = subnavHtml() + views[state.view]();
  if (state.view === "token") liveTrade();
  if (state.view === "launch") liveLaunch();
}

// The view is in the address after # (#tokens, #token/<address>, #launch, #fees, #admin), so a reload keeps it.
function applyHash() {
  const [view, arg] = location.hash.slice(1).split("/");
  if (view === "token" && ethers.isAddress(arg)) {
    const address = ethers.getAddress(arg);
    if (address !== state.cur) {
      state.amt = "";
      state.side = "buy";
    }
    state.cur = address;
    state.view = "token";
  } else state.view = ["launch", "fees", "admin"].includes(view) ? view : "tokens";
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

// One parsed curve event from a receipt, or null.
function findEvent(receipt, name) {
  for (const log of receipt.logs) {
    if (log.address !== D.curve) continue;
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

// The trade with the data at the moment of the click (the field may have changed).
function checkedTrade() {
  const tk = cur();
  if (!tk || tk.status !== "active") throw new Error(t("e_trade_closed"));
  const buy = state.side === "buy", a = parseOrNull(state.amt);
  const q = a ? (buy ? quoteBuy(tk, a) : quoteSell(tk, a)) : null;
  if (!q || (buy && q.out === 0n)) throw new Error(t("e_trade_amount"));
  const minOut = ((buy ? q.out : q.net) * (BPS - state.slipBps)) / BPS;
  // A buy calls the curve with exactly the amount it collects: that is what the allowance covers too.
  const args = buy ? [tk.address, q.used, minOut] : [tk.address, q.a, minOut];
  return { tk, buy, q, args };
}

// Step 1: an allowance for exactly the trade's amount. The trade is simulated before it:
// if it had any other problem than the allowance, that shows now, and the wallet does not even open.
async function approveTrade() {
  const { tk, buy, q, args } = checkedTrade();
  try {
    await curveC()[buy ? "buy" : "sell"].staticCall(...args, { from: state.account });
  } catch (err) {
    if (!isAllowanceError(err)) throw err;
  }
  const need = buy ? q.used : q.a, sym = buy ? "POLLEN" : tk.rawSymbol;
  const token = new ethers.Contract(buy ? D.pollen : tk.address, TOKEN_ABI, provider);
  const receipt = await send(t("lb_approve", { amount: exact(need), sym }), token, "approve", [D.curve, need]);
  await reload();
  toast(esc(t("dn_approve", { amount: exact(need), sym, next: t(buy ? "nx_buy" : "nx_sell") })), receipt.hash, 12000);
}

// Step 2: the trade. Simulated first, then the exact numbers from the receipt.
async function trade() {
  const { tk, buy, args } = checkedTrade();
  await curveC()[buy ? "buy" : "sell"].staticCall(...args, { from: state.account });
  const receipt = await send(t(buy ? "lb_buy" : "lb_sell", { sym: tk.rawSymbol }), curveC(), buy ? "buy" : "sell", args);
  const ev = findEvent(receipt, "Trade");
  state.amt = "";
  await reload();
  const full = buy && cur()?.status === "full" ? t("dn_full") : "";
  toast(esc(!ev ? t("tx_done", { label: t(buy ? "lb_buy" : "lb_sell", { sym: tk.rawSymbol }) })
    : buy ? t("dn_buy", { in: exact(ev.pollenAmount), out: exact(ev.tokenAmount), sym: tk.rawSymbol, fee: exact(ev.fee), full })
    : t("dn_sell", { in: exact(ev.tokenAmount), sym: tk.rawSymbol, out: exact(ev.pollenAmount), fee: exact(ev.fee) })), receipt.hash, 15000);
}

async function graduate() {
  const tk = cur();
  await curveC().graduate.staticCall(tk.address, { from: state.account });
  const receipt = await send(t("lb_grad", { sym: tk.rawSymbol }), curveC(), "graduate", [tk.address]);
  const ev = findEvent(receipt, "Graduated");
  await reload();
  toast(esc(ev
    ? t("dn_grad", { pool: short(ev.pool), tok: exact(ev.poolTokens), sym: tk.rawSymbol, burn: exact(ev.burnedTokens), lp: exact(ev.liquidity) })
    : t("tx_done", { label: t("lb_grad", { sym: tk.rawSymbol }) })), receipt.hash, 20000);
}

async function claimFees() {
  await curveC().claimFees.staticCall({ from: state.account });
  const receipt = await send(t("lb_claim"), curveC(), "claimFees", []);
  const ev = findEvent(receipt, "FeesClaimed");
  await reload();
  toast(esc(ev ? t("dn_claim", { n: exact(ev.amount) }) : t("tx_done", { label: t("lb_claim") })), receipt.hash, 15000);
}

async function setCap(bps) {
  if (bps === state.data.cap) {
    toast(esc(t("cap_same")));
    return;
  }
  await curveC().setMaxFirstBuy.staticCall(bps, { from: state.account });
  const receipt = await send(t("lb_cap", { cap: capLabel(bps) }), curveC(), "setMaxFirstBuy", [bps]);
  await reload();
  toast(esc(t("dn_cap", { cap: capLabel(state.data.cap), bps: String(state.data.cap) })), receipt.hash, 12000);
}

// The launch parameters in the contract's LaunchParams struct. The first buy is the amount collected (a first buy
// that fills the curve can be less than typed); the allowance covers exactly that.
function checkedLaunch() {
  const c = cfg(), list = Object.values(errors(c));
  if (list.length) throw new Error(list[0]);
  const q = c.fb ? quoteBuy(FRESH, c.fb) : null;
  const params = {
    name: c.name, symbol: c.sym, firstBuy: q ? q.used : 0n,
    description: c.desc, image: c.img, website: c.links.web, x: c.links.x, telegram: c.links.tg,
  };
  return { c, q, params };
}

// Step 1 with a first buy: the allowance. The curve checks the allowance before it deploys the token, so the
// simulation fails only on that when everything else is right.
async function approveLaunch() {
  const { q, params } = checkedLaunch();
  try {
    await curveC().launch.staticCall(params, { from: state.account });
  } catch (err) {
    if (!isAllowanceError(err)) throw err;
  }
  const pollen = new ethers.Contract(D.pollen, TOKEN_ABI, provider);
  const receipt = await send(t("lb_approve", { amount: exact(q.used), sym: "POLLEN" }), pollen, "approve", [D.curve, q.used]);
  await reload();
  toast(esc(t("dn_approve", { amount: exact(q.used), sym: "POLLEN", next: t("nx_launch") })), receipt.hash, 12000);
}

async function launchToken() {
  const { c, q, params } = checkedLaunch();
  await curveC().launch.staticCall(params, { from: state.account });
  const label = t(q ? "lb_launch2" : "lb_launch1", { sym: c.sym });
  const receipt = await send(label, curveC(), "launch", [params]);
  const ev = findEvent(receipt, "CurveLaunched"), tr = findEvent(receipt, "Trade");
  state.f = { name: "", sym: "", desc: "", img: "", web: "", x: "", tg: "", fb: "" };
  touched.clear();
  await reload();
  if (ev) go(`#token/${ev.token}`);
  const first = tr ? t("dn_first", { in: exact(tr.pollenAmount), out: exact(tr.tokenAmount), sym: c.sym }) : "";
  toast(esc(ev ? t("dn_launch", { sym: c.sym, token: short(ev.token), supply: fmt(1e9), first }) : t("tx_done", { label })), receipt.hash, 15000);
}

// ---------- Actions ----------

const ACTIONS = {
  connect: connectWallet,
  "switch-net": ensureNetwork,
  filter(el) {
    state.filter = el.dataset.k;
    render();
  },
  side(el) {
    state.side = el.dataset.s;
    state.amt = "";
    render();
  },
  slip(el) {
    state.slipBps = BigInt(el.dataset.v);
    document.querySelectorAll('[data-action="slip"]').forEach((b) => b.classList.toggle("active", b === el));
    liveTrade();
  },
  setamt(el) {
    state.amt = el.dataset.val;
    const i = $("[data-amt]");
    if (i) i.value = state.amt;
    liveTrade();
  },
  setf(el) {
    state.f[el.dataset.k] = el.dataset.val;
    touched.add(el.dataset.k);
    const i = $(`[data-f="${el.dataset.k}"]`);
    if (i) i.value = el.dataset.val;
    liveLaunch();
  },
  setcap: txAction((el) => setCap(BigInt(el.dataset.bps))),
  savecap: txAction(() => {
    const text = ($("[data-capf]")?.value ?? "").replace(/\s/g, "").replace(",", ".");
    if (!/^\d+(\.\d{1,2})?$/.test(text) || Number(text) > 100) {
      $("#caperr").textContent = t("ad_err");
      return;
    }
    return setCap(BigInt(Math.round(Number(text) * 100)));
  }),
  approve: txAction(approveTrade),
  trade: txAction(trade),
  graduate: txAction(graduate),
  claim: txAction(claimFees),
  "approve-launch": txAction(approveLaunch),
  launch: txAction(launchToken),
};

// ---------- Start ----------

async function start() {
  await initPage("curve", TEXTS);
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
      liveTrade();
      return;
    }
    if (e.target.closest("[data-capf]")) {
      $("#caperr").textContent = ""; // a new value: the old error must not stay
      return;
    }
    const el = e.target.closest("[data-f]");
    if (!el) return;
    state.f[el.dataset.f] = el.value;
    touched.add(el.dataset.f);
    if (state.data) liveLaunch();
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

  await reload();
}

run(start)();

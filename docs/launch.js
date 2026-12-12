// Token launcher page: a new token and its pool in our factory, in one transaction; then the locked liquidity's
// fees and the time lock. Reading needs no wallet: Multicall3 and the launcher's events. The wallet only signs.
// Listing decisions stay on the liquidity page's operations view.
import {
  initPage, provider, deployment, ethers, run, send, toast, esc, short, toNum, fmt, addrLink, txLink,
  connectWallet, ensureNetwork, wallet, onRightChain, errorFormats, $,
} from "./common.js";
import { CHAIN } from "./config.js";
import { t, getLang, locale } from "./i18n.js";

const TEXTS = {
  title: { en: "Launch", hu: "Indító" },
  v_launch: { en: "Launch", hu: "Indítás" },
  v_tokens: { en: "Tokens", hu: "Tokenek" },
  v_mine: { en: "My launches", hu: "Indításaim" },
  loading_chain: { en: "Loading from the chain…", hu: "Betöltés a láncról…" },
  err_launcher: { en: "the launcher does not answer.", hu: "az indító nem válaszol." },
  busy: { en: "Wait for the previous transaction first.", hu: "Előbb várd meg az előző tranzakciót." },
  close: { en: "Close", hu: "Bezárás" },
  your_bal: { en: "your balance: {n}", hu: "egyenleged: {n}" },
  def_sym: { en: "SYM", hu: "JEL" },
  def_name: { en: "The token", hu: "A token" },

  ago_now: { en: "just now", hu: "most" },
  ago_min: { en: "{n} min ago", hu: "{n} perce" },
  ago_hour: { en: "{n} h ago", hu: "{n} órája" },
  ago_yesterday: { en: "yesterday", hu: "tegnap" },
  ago_day: { en: "{n} days ago", hu: "{n} napja" },
  d_min: { en: "{n} min", hu: "{n} perc" },
  d_hour: { en: "{h} h", hu: "{h} óra" },
  d_hmin: { en: "{h} h {m} min", hu: "{h} óra {m} perc" },
  d_day1: { en: "1 day", hu: "1 nap" },
  d_days: { en: "{n} days", hu: "{n} nap" },
  u_min: { en: "minutes", hu: "perc" },
  u_hour: { en: "hours", hu: "óra" },
  u_day: { en: "days", hu: "nap" },
  p_10min: { en: "10 min", hu: "10 perc" },
  p_1h: { en: "1 hour", hu: "1 óra" },
  p_1d: { en: "1 day", hu: "1 nap" },
  p_30d: { en: "30 days", hu: "30 nap" },
  p_365d: { en: "365 days", hu: "365 nap" },

  // Launch view
  h_launch: { en: "Launch a token", hu: "Token indítása" },
  p_launch: {
    en: "A new ERC-20 token and its pool in our factory, in one transaction. The liquidity stays locked in the launcher ({launcher}), and the launcher requests the pool's listing.",
    hu: "Új ERC-20 token és hozzá egy pool a saját gyárunkban, egy tranzakcióban. A likviditás az indítóban ({launcher}) zárolva marad, a pool listázását az indító kéri.",
  },
  m_quick: { en: "Quick", hu: "Gyors" },
  m_custom: { en: "Custom", hu: "Egyedi" },
  flow_h: { en: "What happens at launch?", hu: "Mi történik az indításkor?" },
  flow1_h: { en: "New token", hu: "Új token" },
  flow1_p: { en: "The launcher creates the token. The whole supply goes to the launcher; nobody else gets any.", hu: "Az indító létrehozza a tokent. A teljes kínálat az indítóhoz kerül, más nem kap belőle." },
  flow2_h: { en: "Pool and liquidity", hu: "Pool és likviditás" },
  flow2_p: { en: "The pool opens in the factory, and the launcher deposits the token and the starting value. This sets the opening price.", hu: "A gyárban létrejön a pool, az indító beteszi a tokent és a kezdő értéket. Ez adja a nyitó árat." },
  flow3_h: { en: "First buy, creator share", hu: "Első vétel, alkotói rész" },
  flow3_p: { en: "If you asked for it, the launcher buys for you from the pool and pays out the creator share. Nobody can trade in between.", hu: "Ha kérted, az indító vesz neked a poolból, és kiadja az alkotói részt. Közben senki nem kereskedhet." },
  flow4_h: { en: "Lock and listing", hu: "Zár és listázás" },
  flow4_p: { en: "The LP token stays in the launcher (locked), and the launcher requests the pool's listing. The operator approves it.", hu: "Az LP-token az indítóban marad (zárolva), és az indító kéri a pool listázását. Az üzemeltető hagyja jóvá." },

  s_token: { en: "Token", hu: "Token" },
  f_name: { en: "Name", hu: "Név" },
  ph_name: { en: "Fox Token", hu: "Róka Token" },
  f_sym: { en: "Symbol", hu: "Jel" },
  ph_sym: { en: "FOX", hu: "ROKA" },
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
  f_supply: { en: "Total supply", hu: "Teljes kínálat" },
  h_supply: { en: "A whole number between 1,000 and 1,000,000,000, with 18 decimals. It cannot change later.", hu: "1 000 és 1 000 000 000 közötti egész szám, 18 tizedesjeggyel. Később nem változtatható." },
  cw_h: { en: "A token with this symbol already exists: {sym} ({addr})", hu: "Ilyen jelű token már van: {sym} ({addr})" },
  cw_p: { en: "The contract allows it, but the page marks it as a name copy, and the operator can reject its listing.", hu: "A szerződés nem tiltja, de az oldal névmásolatnak jelöli, és az üzemeltető elutasíthatja a listázását." },

  s_pair: { en: "Pair and starting value", hu: "Pár és kezdő érték" },
  p_pair_quick: { en: "Your token is paired with this token in the pool: POLLEN or NECTAR, or any other ERC-20 by its address.", hu: "A tokened ezzel a tokennel párosul a poolban: POLLEN vagy NECTAR, vagy bármely más ERC-20 a címével." },
  p_pair_custom: {
    en: "Your token is paired with this token. The starting value is the pair token put into the pool; together with the tokens put into the pool it sets the opening price.",
    hu: "A tokened ezzel a tokennel párosul. A kezdő érték a poolba kerülő párosító token, ebből és a poolba kerülő tokenből jön a nyitó ár.",
  },
  q_other: { en: "Other address", hu: "Egyéb cím" },
  q_missing: { en: "not on this chain", hu: "nincs a láncon" },
  f_other: { en: "Token address", hu: "Token címe" },
  h_other_wait: { en: "We read its symbol and decimals from the address.", hu: "A cím alapján kiolvassuk a jelét és a tizedesjegyeit." },
  h_other_tok: { en: "{sym} · {name} · {n} decimals", hu: "{sym} · {name} · {n} tizedesjegy" },
  f_Q0: { en: "Starting value", hu: "Kezdő érték" },
  h_Q0: {
    en: "This much {q} goes into the pool next to your token. It sets the opening price and stays locked with the liquidity{max}.",
    hu: "Ennyi {q} kerül a poolba a tokened mellé. Ez adja a nyitó árat, és a likviditással együtt zárolva marad{max}.",
  },
  pv_price: { en: "Opening price", hu: "Nyitó ár" },
  pv_fdv: { en: "Starting value of the whole supply (FDV)", hu: "Kezdő teljes érték (FDV)" },
  pv_pool: { en: "Goes into the pool", hu: "A poolba kerül" },
  fm_pct: { en: "As a percentage", hu: "Százalékban" },
  fm_amt: { en: "As an amount ({q})", hu: "Összegben ({q})" },
  h_first: {
    en: "At most 5% of the supply. You buy in the launch transaction itself, so nobody can get ahead of you, and the price is known exactly in advance.",
    hu: "Legfeljebb a kínálat 5%-a. Az indítással egy tranzakcióban veszel, ezért senki nem előzhet meg, és az ára előre pontosan kiszámolható.",
  },
  f_firstAmt: { en: "First buy amount (optional)", hu: "Első vétel összege (nem kötelező)" },
  f_first: { en: "First buy (% of the supply, optional)", hu: "Első vétel (a kínálat %-ában, nem kötelező)" },
  fn_after: { en: "Then the price is 1 {sym} = {p1} {q} (+{pct}).", hu: "Utána az ár 1 {sym} = {p1} {q} (+{pct})." },
  fn_amt: { en: "For this you get <b>{out} {sym}</b>, <b>{pct}%</b> of the supply. {after}", hu: "Ezért <b>{out} {sym}</b> jár, a kínálat <b>{pct}%</b>-a. {after}" },
  fn_pct: { en: "Its price: <b>{in} {q}</b> → {out} {sym}. {after}", hu: "Ára: <b>{in} {q}</b> → {out} {sym}. {after}" },

  s_fixed: { en: "Fixed settings", hu: "Rögzített beállítások" },
  p_fixed: { en: "In quick mode these cannot change.", hu: "Gyors módban ezek nem változtathatók." },
  to_custom: { en: "I want to set everything → Custom mode", hu: "Mindent beállítanék → Egyedi mód" },
  fx_supply: { en: "Supply", hu: "Kínálat" },
  fx_share: { en: "Creator share", hu: "Alkotói rész" },
  fx_lock: { en: "LP lock", hu: "LP-zár" },
  fx_forever: { en: "Forever", hu: "Örökre" },
  fx_listing: { en: "Listing request", hu: "Listázási kérés" },
  fx_auto: { en: "Automatic", hu: "Automatikus" },
  s_rules: { en: "What buyers see", hu: "Amit a vevők látnak" },

  ws_1: { en: "Token", hu: "Token" },
  ws_2: { en: "Pair and price", hu: "Pár és ár" },
  ws_3: { en: "Distribution", hu: "Elosztás" },
  ws_4: { en: "Lock", hu: "Zár" },
  ws_5: { en: "Review", hu: "Áttekintés" },
  w_back: { en: "Back", hu: "Vissza" },
  w_next: { en: "Next", hu: "Tovább" },
  s_share: { en: "Creator share", hu: "Alkotói rész" },
  p_share: {
    en: "You get this much of the supply for free; the rest goes into the pool. Buyers see it, and the page marks it in every list.",
    hu: "Ennyit kapsz ingyen a kínálatból, a többi a poolba megy. A vevők látják, és az oldal minden listán jelöli.",
  },
  s_first: { en: "First buy", hu: "Első vétel" },
  d_pool: { en: "Pool", hu: "Pool" },
  d_first: { en: "First buy", hu: "Első vétel" },
  d_share: { en: "Creator share", hu: "Alkotói rész" },
  s_lock: { en: "Liquidity lock", hu: "Likviditás-zár" },
  p_lock: { en: "In both cases the LP token stays in the launcher. You can claim the fee growth even while it is locked.", hu: "Az LP-token mindkét esetben az indítóban marad. A díjnövekményt zár alatt is felveheted." },
  o_forever_h: { en: "Forever", hu: "Örökre" },
  o_forever_p: { en: "Nobody can take it out, not even you. Buyers trust this the most.", hu: "Senki nem veheti ki, te sem. Ebben bíznak a vevők a legjobban." },
  o_time_h: { en: "Time lock", hu: "Időzár" },
  o_time_p: { en: "When it expires, the LP token goes to your wallet and you can withdraw the liquidity.", hu: "A lejárat után az LP-token a tárcádba kerül, és kiveheted a likviditást." },
  f_lockN: { en: "Duration", hu: "Időtartam" },
  h_lockN: { en: "Between 10 minutes and 365 days.", hu: "10 perc és 365 nap között." },
  f_lockU: { en: "Unit", hu: "Egység" },
  ln_text: { en: "If you launch now, the lock expires at {date} ({dur}).", hu: "Ha most indítasz, a zár {date}-kor jár le ({dur})." },
  fee_how_h: { en: "How can fees be claimed from the locked liquidity?", hu: "Hogyan lehet díjat felvenni a zárolt likviditásból?" },
  fee_how_p: {
    en: "The pool keeps a 0.3% fee on every swap. Part of it stays in the reserves (now {share}), the rest is the protocol fee. The part kept in the reserves raises √(x·y), even while the price moves. At the end of the launch the launcher records the locked part's “principal”, measured in √(x·y). Later it only pays out what is above that: it burns just enough LP that the rest is still worth the principal. So the fee is yours, and the liquidity never falls below its starting level.",
    hu: "A pool minden cserénél 0,3% díjat tart meg. Ennek egy része a tartalékban marad (most {share}), a többi protokolldíj. A tartalékban maradó rész növeli a √(x·y) értéket, akkor is, ha az ár közben mozog. Az indítás végén az indító megjegyzi a zárolt rész √(x·y)-ban mért „tőkéjét”. Később csak az e fölötti részt adja ki: annyi LP-t bont fel, hogy a megmaradó rész a tőkét érje. Így a díj a tiéd, a likviditás nem csökken a kezdő szint alá.",
  },
  s_summary: { en: "Summary", hu: "Összesítés" },
  sm_token: { en: "Token", hu: "Token" },
  sm_supply: { en: "Supply", hu: "Kínálat" },
  sm_pair: { en: "Pair", hu: "Pár" },
  sm_Q0: { en: "Starting value", hu: "Kezdő érték" },
  sm_share: { en: "Creator share", hu: "Alkotói rész" },
  sm_first: { en: "First buy", hu: "Első vétel" },
  sm_none: { en: "none", hu: "nincs" },
  sm_lock: { en: "LP lock", hu: "LP-zár" },
  sm_forever: { en: "forever", hu: "örökre" },
  sm_time: { en: "time lock, {dur}", hu: "időzár, {dur}" },
  sm_listing: { en: "Listing request", hu: "Listázási kérés" },
  sm_auto: { en: "automatic", hu: "automatikus" },

  s_act: { en: "Launch", hu: "Indítás" },
  p_act: { en: "Two transactions in your wallet. The allowance is exactly what the launcher takes.", hu: "Két tranzakció a tárcádban. Az engedély pontosan annyi, amennyit az indító elvesz." },
  a_fix: { en: "Fix the errors first", hu: "Előbb javítsd a hibákat" },
  a_approve: { en: "1. Allow {amount} {sym}", hu: "1. {amount} {sym} engedélyezése" },
  a_launch: { en: "2. Launch", hu: "2. Indítás" },
  a_step1: { en: "Allow {sym} for the launcher (starting value{first})", hu: "{sym} engedélyezése az indítónak (kezdő érték{first})" },
  a_step1_first: { en: " + the first buy's price", hu: " + az első vétel ára" },
  a_step2: { en: "Launch: token, pool, liquidity{first}, lock, listing request", hu: "Indítás: token, pool, likviditás{first}, zár, listázási kérés" },
  a_step2_first: { en: ", first buy", hu: ", első vétel" },

  pv_h: { en: "Preview", hu: "Előnézet" },
  pv_s: { en: "how it shows in the Tokens list", hu: "így jelenik meg a Tokenek listán" },
  pv_name: { en: "Your token's name", hu: "A tokened neve" },
  pv_sub: { en: "{sym} · paired with {q} · creator: {who}", hu: "{sym} · {q}-párban · alkotó: {who}" },
  pv_open: { en: "Opening price", hu: "Nyitó ár" },
  pv_fdv0: { en: "Starting FDV", hu: "Kezdő FDV" },
  pv_supply: { en: "Supply", hu: "Kínálat" },
  pv_pooltok: { en: "Into the pool", hu: "Poolba kerül" },
  fee_h: { en: "Where does a 100 {q} buy go?", hu: "Hová megy egy 100 {q}-s vétel?" },
  fb_swap: { en: "swap {n}", hu: "csere {n}" },
  fee_sw: { en: "Used for the swap", hu: "Cserére fordítva" },
  fee_lp: { en: "LP fee: stays in the locked liquidity, you can claim it", hu: "LP-díj: a zárolt likviditásban marad, te veheted fel" },
  fee_op: { en: "Protocol fee: goes to the operator", hu: "Protokolldíj: az üzemeltetőé" },
  fee_note: {
    en: "Not to scale. The fee is 0.3%, {pct} of it is the protocol fee (the factory's divisor is now {div}). Selling works the same way, counted in your token.",
    hu: "A sáv nem méretarányos. A díj 0,3%, ennek {pct}-a protokolldíj (a gyár osztója most {div}). Eladásnál ugyanez, a tokenedben számolva.",
  },
  fee_nodiv: { en: "not set", hu: "nincs beállítva" },
  cost_h: { en: "Cost", hu: "Költség" },
  c_tx: { en: "Transactions", hu: "Tranzakciók" },
  c_tx1: { en: "1 (the allowance is already there)", hu: "1 (az engedély már megvan)" },
  c_tx2: { en: "2 (allowance + launch)", hu: "2 (engedély + indítás)" },
  c_gas: { en: "Estimated gas", hu: "Becsült gáz" },
  c_spent: { en: "Pair token spent", hu: "Elköltött párosító token" },
  c_bal: { en: "Your {sym} balance", hu: "{sym}-egyenleged" },

  // Rules text for buyers (the same before the launch and on the token's details)
  r_supply: {
    en: "<b>{name} ({sym})</b>: {supply} tokens. {pool} of them went into the pool next to {q0} {q}; the opening price is 1 {sym} = {p0} {q}.",
    hu: "<b>{name} ({sym})</b>: {supply} token. Ebből {pool} került a poolba {q0} {q} mellé, a nyitó ár 1 {sym} = {p0} {q}.",
  },
  r_alloc: { en: "The creator got {pct}% for free ({n} tokens) and can sell it at any time.", hu: "Az alkotó {pct}%-ot kapott ingyen ({n} token), ezt bármikor eladhatja." },
  r_noalloc: { en: "Nobody got free tokens: the whole supply went into the pool.", hu: "Senki nem kapott ingyen tokent: a teljes kínálat a poolba ment." },
  r_first: {
    en: "In the launch transaction itself the creator bought {pct}% ({n} tokens for {cost} {q}). They paid the same price anyone would have paid, but nobody could buy before them.",
    hu: "Az alkotó az indítással egy tranzakcióban {pct}%-ot vett ({n} token, {cost} {q}). Ugyanazt az árat fizette, mint bárki más fizetett volna, de előtte senki nem vehetett.",
  },
  r_forever: { en: "The liquidity is locked in the launcher forever: nobody, not even the creator, can take it out.", hu: "A likviditás örökre zárolva van az indítóban: senki, az alkotó sem veheti ki." },
  r_time: { en: "The liquidity has a time lock: {lock}. After that the creator can take out the whole liquidity.", hu: "A likviditás időzárral zárolva: {lock}. Utána az alkotó kiveheti a teljes likviditást." },
  r_lock_now: { en: "{dur}; if launched now, it expires at {date}", hu: "{dur}, ha most indítod, a lejárat {date}" },
  r_lock_at: { en: "{dur}, it expires at {date}", hu: "{dur}, a lejárat {date}" },
  r_fee: {
    en: "The creator can claim the fee earned on the locked liquidity ({share} of the 0.3% fee); the principal stays. The token is a plain ERC-20: no owner, no later minting, no transfer fee.",
    hu: "A zárolt likviditáson keletkező díjat (a 0,3%-os díj {share}-át) az alkotó felveheti, a tőke marad. A token egyszerű ERC-20: nincs tulajdonosa, nem lehet utólag kibocsátani, és nincs átutalási díja.",
  },
  r_noevent: { en: "The launch event did not load.", hu: "Az indítás eseménye nem töltődött be." },

  // Badges and lock texts
  b_new: { en: "New", hu: "Új" },
  b_forever: { en: "LP locked forever", hu: "LP örökre zárva" },
  b_dead: { en: "Liquidity withdrawn", hu: "Likviditás kivéve" },
  b_creator_lp: { en: "LP with the creator", hu: "LP az alkotónál" },
  b_expired: { en: "Time lock expired", hu: "Időzár lejárt" },
  b_lock: { en: "Time lock · {left}", hu: "Időzár · {left}" },
  b_share: { en: "Creator share {pct}", hu: "Alkotói rész {pct}" },
  b_noshare: { en: "No creator share", hu: "Nincs alkotói rész" },
  b_copy: { en: "Name copy", hu: "Névmásolat" },
  b_listreq: { en: "Listing: requested", hu: "Listázás: kérve" },
  st_listed: { en: "Listed", hu: "Listázott" },
  st_pending: { en: "Listing pending", hu: "Listázás függőben" },
  st_rejected: { en: "Rejected", hu: "Elutasítva" },
  st_none: { en: "Not listed", hu: "Nem listázott" },
  lk_forever: { en: "locked forever", hu: "örökre zárolva" },
  lk_dead: { en: "time lock expired, the liquidity was withdrawn", hu: "az időzár lejárt, a likviditást kivették" },
  lk_released: { en: "time lock expired, the creator holds the LP token (can withdraw at any time)", hu: "az időzár lejárt, az LP-token az alkotónál van (bármikor kiveheti a likviditást)" },
  lk_expired: { en: "time lock expired, the creator can take it", hu: "az időzár lejárt, az alkotó kiveheti" },
  lk_until: { en: "time lock until {date} ({left} left)", hu: "időzár {date}-ig (hátra {left})" },

  // Tokens view
  h_tokens: { en: "Launched tokens", hu: "Indított tokenek" },
  p_tokens: {
    en: "Every token created through the launcher. The data comes from the chain: the launcher's events, the pools and the pool registry.",
    hu: "Minden token, amit az indítón keresztül hoztak létre. Az adatok a láncról jönnek: az indító eseményeiből, a poolokból és a poolregiszterből.",
  },
  s_count: { en: "Launched tokens", hu: "Indított token" },
  s_listed: { en: "Listed", hu: "Listázott" },
  s_forever: { en: "Liquidity locked forever", hu: "Örökre zárt likviditás" },
  s_mine: { en: "Your launches", hu: "Saját indításod" },
  own_pending_h: { en: "{n} listing request(s) awaiting a decision", hu: "{n} listázási kérés vár döntésre" },
  own_pending_p: { en: "Approving and rejecting are in the liquidity page's Operations view.", hu: "A jóváhagyás és az elutasítás az LP-oldal Üzemeltetés nézetében van." },
  open_link: { en: "Open →", hu: "Megnyitás →" },
  fl_all: { en: "All", hu: "Mind" },
  fl_listed: { en: "Listed", hu: "Listázott" },
  fl_pending: { en: "Pending", hu: "Függőben" },
  fl_rejected: { en: "Rejected", hu: "Elutasított" },
  click_row: { en: "Click a row to open the token's details.", hu: "Egy sorra kattintva megnyílik a token adatlapja." },
  col_token: { en: "Token", hu: "Token" },
  col_pair: { en: "Pair", hu: "Pár" },
  col_price: { en: "Price", hu: "Ár" },
  col_fdv: { en: "FDV", hu: "FDV" },
  col_lock: { en: "Lock", hu: "Zár" },
  col_share: { en: "Creator share", hu: "Alkotói rész" },
  col_status: { en: "Status", hu: "Állapot" },
  none_yet: { en: "Nobody has launched a token yet.", hu: "Még senki nem indított tokent." },
  go_launch: { en: "Launch a token", hu: "Token indítása" },
  none_filter: { en: "No token in this filter.", hu: "Ebben a szűrésben nincs token." },
  copy_h: { en: "Name copy", hu: "Névmásolat" },
  copy_p: {
    en: "The same symbol as a known or earlier launched token, but a different address. The contract cannot prevent this; the page marks it, and the operator can reject the listing.",
    hu: "Ugyanaz a jel, mint egy ismert vagy korábban indított tokené, de más a címe. A szerződés ezt nem tudja megakadályozni, az oldal jelöli, a listázást az üzemeltető utasíthatja el.",
  },

  // My launches
  p_mine: {
    en: "The locked liquidity of your tokens. The principal stays locked; you can claim the growth from fees at any time. After a time lock the LP token goes to your wallet.",
    hu: "A tokenjeid zárolt likviditása. A tőke zárolva marad, a díjakból származó növekményt bármikor felveheted. Időzár után az LP-token a tárcádba kerül.",
  },
  connect_mine: { en: "Connect a wallet to see your launches here.", hu: "Csatlakoztass tárcát, és itt látod az indításaidat." },
  no_mine: { en: "You have not launched a token with this wallet ({who}) yet.", hu: "Ezzel a tárcával ({who}) még nem indítottál tokent." },
  m_locked: { en: "Locked LP", hu: "Zárolt LP" },
  m_locked_v: { en: "{lp} TGLP · {pct} of the pool", hu: "{lp} TGLP · a pool {pct}-a" },
  m_cap: { en: "Principal at today's price", hu: "Tőke a mai áron" },
  m_lock: { en: "Lock", hu: "Zár" },
  m_listing: { en: "Listing", hu: "Listázás" },
  m_pending_owner: { en: "pending · <a href=\"lp.html#admin\">decide on the liquidity page</a>", hu: "függőben · <a href=\"lp.html#admin\">döntés az LP-oldalon</a>" },
  m_pending: { en: "pending, the operator decides", hu: "függőben, az üzemeltető dönt" },
  m_rejected: { en: "rejected", hu: "elutasítva" },
  m_claim: { en: "Claimable fee:", hu: "Felvehető díj:" },
  m_claim_none: { en: "none now", hu: "most nincs" },
  m_claim_from: { en: "From burning {lp} TGLP; the rest is still worth at least the principal.", hu: "{lp} TGLP bontásából; a megmaradó rész ezután is legalább a tőkét éri." },
  m_claim_released: { en: "The LP token is already with you; the fee is yours together with the liquidity.", hu: "Az LP-token már nálad van, a díj a likviditással együtt a tiéd." },
  m_claim_zero: { en: "No trading since the launch, or you already claimed it.", hu: "Az indítás óta nem volt kereskedés, vagy már felvetted." },
  btn_claim: { en: "Claim fees", hu: "Díj felvétele" },
  btn_release: { en: "LP to my wallet", hu: "LP a tárcámba" },
  btn_release_in: { en: "LP to my wallet (in {left})", hu: "LP a tárcámba ({left} múlva)" },
  btn_pool: { en: "Pool on the liquidity page →", hu: "Pool az LP-oldalon →" },
  claim_how_h: { en: "How is the claimable fee computed?", hu: "Hogyan számoljuk a felvehető díjat?" },
  claim_how_p: {
    en: "At the end of the launch the launcher records the locked part's value in √(x·y): this is the principal. Swaps grow the reserves by the fee, so the locked part's √(x·y) value (V) grows too. When you claim, the launcher burns this much LP: locked LP × (V − principal) / V. It sends you the two tokens it gets back, and the rest is worth the principal (the pool rounds down, so a few units more). A price change does not raise √(x·y), so it creates no fee.",
    hu: "Az indítás végén az indító megjegyzi a zárolt rész értékét √(x·y)-ban: ez a tőke. Csere közben a tartalék a díjjal nő, ezért a zárolt rész √(x·y)-értéke (V) is nő. Felvételkor az indító ennyi LP-t bont fel: zárolt LP × (V − tőke) / V. A kapott két tokent neked küldi, a maradék a tőkét éri (a pool lefelé kerekít, ezért néhány egységgel többet). Az árváltozás √(x·y)-t nem növeli, ezért abból nem lesz díj.",
  },

  // Details window
  dt_copy: { en: "This symbol already belongs to another token: {addr}.", hu: "Ugyanez a jel már egy másik tokené: {addr}." },
  dt_rejected_h: { en: "The listing was rejected", hu: "A listázást elutasították" },
  dt_reason: { en: "Reason: {reason}.", hu: "Indok: {reason}." },
  dt_price: { en: "Price now", hu: "Ár most" },
  dt_fdv: { en: "FDV now", hu: "FDV most" },
  dt_liq: { en: "Liquidity", hu: "Likviditás" },
  dt_withdrawn: { en: "withdrawn", hu: "kivéve" },
  dt_vol: { en: "24h volume", hu: "24 órás forgalom" },
  dt_token: { en: "Token address", hu: "Token címe" },
  dt_pool: { en: "Pool address", hu: "Pool címe" },
  dt_launch: { en: "Launch", hu: "Indítás" },
  dt_tx: { en: "transaction", hu: "tranzakció" },
  dt_trade: { en: "Trade on the liquidity page →", hu: "Kereskedés az LP-oldalon →" },
  dt_noliq: { en: "No liquidity", hu: "Nincs likviditás" },
  dt_decide: { en: "Decide on the listing (liquidity page) →", hu: "Döntés a listázásról (LP-oldal) →" },

  // Form checks (the same rules as the contract, plus the balance)
  e_name_empty: { en: "Give the token a name.", hu: "Adj nevet a tokennek." },
  e_name_long: { en: "At most 32 bytes (now {n}; an accented letter is 2 bytes).", hu: "Legfeljebb 32 bájt (most {n}; az ékezetes betű 2 bájt)." },
  e_sym_empty: { en: "Enter a symbol.", hu: "Adj meg egy jelet." },
  e_sym_bad: { en: "2–11 characters, capital letters and digits only.", hu: "2–11 karakter, csak nagybetű és szám." },
  e_desc_long: { en: "At most 500 bytes (now {n}).", hu: "Legfeljebb 500 bájt (most {n})." },
  e_link_bad: { en: "Needs an https:// link without spaces.", hu: "https:// kezdetű link kell, szóköz nélkül." },
  e_link_long: { en: "At most 200 bytes.", hu: "Legfeljebb 200 bájt." },
  e_supply: { en: "A whole number between 1,000 and 1,000,000,000.", hu: "Egész szám 1 000 és 1 000 000 000 között." },
  e_alloc: { en: "Between 0 and 10%.", hu: "0 és 10% között." },
  e_lock_min: { en: "At least 10 minutes.", hu: "Legalább 10 perc." },
  e_lock_max: { en: "At most 365 days.", hu: "Legfeljebb 365 nap." },
  e_other_need: { en: "Enter the pair token's address.", hu: "Írd be a párosító token címét." },
  e_other_addr: { en: "This is not a valid address.", hu: "Ez nem érvényes cím." },
  e_other_nocode: {
    en: "There is no contract at this address (a wallet address, say). With such a pair the launch would revert without data.",
    hu: "Ezen a címen nincs szerződés (például egy tárca címe). Ilyen párral az indítás adat nélkül fordulna vissza.",
  },
  e_other_not20: { en: "This contract is not an ERC-20 token (no symbol or decimals).", hu: "Ez a szerződés nem ERC-20 token (nincs jele vagy tizedesjegye)." },
  e_q_missing: { en: "This token is not available on this chain.", hu: "Ez a token ezen a láncon nem érhető el." },
  e_amount: { en: "Enter a number with at most as many decimals as the token has.", hu: "Számot adj meg, legfeljebb annyi tizedesjeggyel, amennyi a tokené." },
  e_Q0_zero: { en: "Enter a starting value.", hu: "Adj meg kezdő értéket." },
  e_first_num: { en: "Enter a number with at most 4 decimals.", hu: "Számot adj meg, legfeljebb 4 tizedesjeggyel." },
  e_first_range: { en: "Between 0 and 5%.", hu: "0 és 5% között." },
  e_first_max: { en: "That is {pct}% of the supply; the limit is 5%: now at most {max} {sym}.", hu: "Ez a kínálat {pct}%-a, legfeljebb 5% lehet: most legfeljebb {max} {sym}." },
  e_first_small: { en: "Such a small buy gets no tokens.", hu: "Ilyen kis vételért nem jár token." },
  e_balance: { en: "Not enough {sym}: {need} needed, you have {have}.", hu: "Nincs elég {sym}: kell {need}, van {have}." },

  // Transactions
  lb_approve: { en: "1/2: allowance of {amount} {sym} for the launcher", hu: "1/2: engedély {amount} {sym}-re az indítónak" },
  dn_approve: {
    en: "The allowance is ready: the launcher can take exactly {amount} {sym} from you. Now the launch.",
    hu: "Az engedély kész: az indító pontosan {amount} {sym}-t vonhat le tőled. Jöhet az indítás.",
  },
  lb_launch: { en: "2/2: launching {sym}", hu: "2/2: {sym} indítása" },
  dn_launch: { en: "Done: {sym} token {token}, pool {pool}.{first} The listing request is sent.", hu: "Kész: {sym} token {token}, pool {pool}.{first} A listázási kérés elküldve." },
  dn_first: { en: " First buy: {in} {q} → {out} {sym}.", hu: " Első vétel: {in} {q} → {out} {sym}." },
  lb_claim: { en: "Claiming fees ({sym})", hu: "Díj felvétele ({sym})" },
  dn_claim: { en: "Done: from {lp} TGLP, {t} {T} + {q} {Q} went to your wallet.", hu: "Kész: {lp} TGLP bontásából {t} {T} + {q} {Q} a tárcádba." },
  lb_release: { en: "Releasing LP ({sym})", hu: "LP kiadása ({sym})" },
  dn_release: {
    en: "Done: {lp} TGLP is in your wallet. You can withdraw the liquidity on the liquidity page under My positions.",
    hu: "Kész: {lp} TGLP a tárcádba került. A likviditást az LP-oldal Saját pozíciók nézetében veheted ki.",
  },

  // Readable contract errors (see errorFormats below)
  hint_ZeroAddress: { en: "the pair token's address is missing", hu: "hiányzik a párosító token címe" },
  hint_InvalidName: { en: "the name must be 1–32 bytes", hu: "a név 1–32 bájt lehet" },
  hint_InvalidSymbol: { en: "the symbol must be 2–11 characters, capital letters and digits only", hu: "a jel 2–11 karakter lehet, csak nagybetű és szám" },
  hint_InvalidSupply: { en: "the supply ({supply}) must be between 1,000 and 1,000,000,000 whole tokens", hu: "a kínálat ({supply}) 1 000 és 1 000 000 000 egész token között lehet" },
  hint_CreatorShareTooHigh: { en: "the creator share ({pct}) can be at most 10%", hu: "az alkotói rész ({pct}) legfeljebb 10% lehet" },
  hint_InvalidLockDuration: { en: "the lock ({duration}) must be between 10 minutes and 365 days, or forever", hu: "a zár ({duration}) 10 perc és 365 nap között lehet, vagy örökre" },
  hint_ZeroAmount: { en: "the starting value cannot be zero", hu: "a kezdő érték nem lehet nulla" },
  hint_MetadataTooLong: { en: "the description or a link is too long", hu: "a leírás vagy egy link túl hosszú" },
  hint_QuoteTransferMismatch: {
    en: "the launcher received {received} {sym} instead of {expected}: a token with a transfer fee cannot be the pair",
    hu: "az indítóhoz {expected} helyett {received} {sym} érkezett: átutalási díjas token nem lehet a pár",
  },
  hint_FirstBuyTooLarge: { en: "the first buy would get {out} {sym}, more than the 5% limit ({max} {sym})", hu: "az első vétel {out} {sym} lenne, több az 5%-os határnál ({max} {sym})" },
  hint_InvalidLaunch: { en: "there is no launch with id {id}", hu: "nincs {id} azonosítójú indítás" },
  hint_NotCreator: { en: "only the creator of {sym} can do this", hu: "ezt csak a {sym} alkotója teheti meg" },
  hint_NothingToClaim: { en: "there is no fee to claim for {sym} yet", hu: "a {sym} után most nincs felvehető díj" },
  hint_LockedForever: { en: "the liquidity of {sym} is locked forever", hu: "a {sym} likviditása örökre zárolva van" },
  hint_LockActive: { en: "the lock of {sym} runs until {date}", hu: "a {sym} zárja {date}-ig tart" },
  hint_AlreadyReleased: { en: "the LP token of {sym} has already been released", hu: "a {sym} LP-tokenjét már kiadták" },
  hint_SafeERC20FailedOperation: { en: "the transfer of {token} failed", hu: "a {token} átutalása nem sikerült" },
};

const MULTICALL = "0xcA11bde05977b3631167028862bE2a173976CA11"; // the same address on every chain (on anvil: copied)
const MINIMUM_LIQUIDITY = 1000n; // LP units locked at the DEAD address on the first deposit
const E18 = 10n ** 18n;
const DAY = 24 * 3600;
const LAUNCH_GAS = 3_900_000n; // a launch used 3.6–3.9 million gas in the tests
const UNITS = { min: 60, hour: 3600, day: DAY };

// The launcher's limits: the same as the contract's constants.
const RULES = {
  quickSupply: 1_000_000n, minSupply: 1_000n, maxSupply: 1_000_000_000n,
  maxCreatorBps: 1000, maxFirstBps: 500n, minLock: 600, maxLock: 365 * DAY,
  nameBytes: 32, symbolBytes: 11, descBytes: 500, linkBytes: 200,
};

// Our own wallets get a name instead of a long address. The deployer (gardener) comes from the deployment file.
const DEMO_WALLETS = {
  "0x2C0dD12049d7ec7aA71Df4E4E3C47b9aF97719b9": "demo-1",
  "0xcF1790E29659A6b2e6f5648c6559b72D3E70B968": "demo-2",
};
const OTHER_COLORS = ["var(--t-o1)", "var(--t-o2)", "var(--t-o3)"];

// Listing states, in the order of PoolRegistry.Status.
const STATUS = ["none", "pending", "listed", "rejected"];

const ERC20_ERRORS = [
  "error ERC20InsufficientBalance(address sender, uint256 balance, uint256 needed)",
  "error ERC20InsufficientAllowance(address spender, uint256 allowance, uint256 needed)",
  "error ERC20InvalidReceiver(address receiver)",
];
const LAUNCHER_EVENTS = [
  "event Launched(uint256 indexed id, address indexed creator, address indexed token, address quoteToken, address pool, uint256 supply, uint256 creatorAmount, uint256 quoteAmount, uint256 firstBuyIn, uint256 firstBuyOut, uint64 unlockAt)",
  "event LaunchMetadata(uint256 indexed id, string description, string image, string website, string x, string telegram)",
  "event FeesClaimed(uint256 indexed id, address indexed creator, uint256 lpAmount, uint256 tokenAmount, uint256 quoteAmount)",
  "event LpReleased(uint256 indexed id, address indexed creator, uint256 lpAmount)",
];
const REGISTRY_EVENTS = [
  "event ListingRejected(address indexed pool, string reason)",
  "event PoolDelisted(address indexed pool, string reason)",
];
const SWAPPED_EVENT = "event Swapped(address indexed trader, address indexed tokenIn, uint256 amountIn, uint256 amountOut, uint256 protocolFee)";
// launch() also calls the factory, the pool, the registry and the quote token, so their errors can come from here too.
const LAUNCHER_ABI = [
  "function launchCount() view returns (uint256)",
  "function launchesOf(address creator) view returns (uint256[])",
  "function launches(uint256 id) view returns (address creator, address token, address quoteToken, address pool, uint256 lockedLp, uint256 baseValue, uint64 unlockAt, bool released)",
  "function claimable(uint256 id) view returns (uint256 lpAmount, uint256 tokenAmount, uint256 quoteAmount)",
  "function launch((string name, string symbol, uint256 supply, address quoteToken, uint256 quoteAmount, uint16 creatorBps, uint256 firstBuyAmount, uint64 lockDuration, string description, string image, string website, string x, string telegram) p) returns (uint256 id, address token, address pool)",
  "function claimFees(uint256 id) returns (uint256 tokenAmount, uint256 quoteAmount)",
  "function releaseLp(uint256 id)",
  ...LAUNCHER_EVENTS,
  "error ZeroAddress()",
  "error InvalidName()",
  "error InvalidSymbol()",
  "error InvalidSupply(uint256 supply)",
  "error CreatorShareTooHigh(uint16 bps)",
  "error InvalidLockDuration(uint64 duration)",
  "error ZeroAmount()",
  "error MetadataTooLong()",
  "error QuoteTransferMismatch(uint256 expected, uint256 received)",
  "error FirstBuyTooLarge(uint256 amountOut, uint256 maximum)",
  "error InvalidLaunch(uint256 id)",
  "error NotCreator(uint256 id, address caller)",
  "error NothingToClaim(uint256 id)",
  "error LockedForever(uint256 id)",
  "error LockActive(uint256 id, uint64 unlockAt)",
  "error AlreadyReleased(uint256 id)",
  "error SafeERC20FailedOperation(address token)",
  "error ReentrancyGuardReentrantCall()",
  "error InsufficientLiquidityMinted()",
  "error InsufficientLiquidity()",
  "error IdenticalTokens()",
  "error NotFactoryPool(address pool)",
  "error NotLiquidityProvider(address pool, address caller)",
  "error InvalidStatus(address pool, uint8 status)",
  ...ERC20_ERRORS,
];
const PAIR_ABI = [
  "function token0() view returns (address)",
  "function getReserves() view returns (uint256, uint256)",
  "function totalSupply() view returns (uint256)",
];
const REGISTRY_ABI = [
  "function owner() view returns (address)",
  "function listings(address pool) view returns (uint8 status, address requester, uint64 updatedAt)",
];
const FACTORY_ABI = ["function protocolFeeDivisor() view returns (uint8)"];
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
  "function getEthBalance(address addr) view returns (uint256)",
];

const launcherI = new ethers.Interface(LAUNCHER_ABI);
const pairI = new ethers.Interface(PAIR_ABI);
const registryI = new ethers.Interface(REGISTRY_ABI);
const factoryI = new ethers.Interface(FACTORY_ABI);
const tokenI = new ethers.Interface(TOKEN_ABI);
const multicallI = new ethers.Interface(MULTICALL_ABI);
// The launcher's, the registry's and the pools' events in one interface, so one eth_getLogs fetches and decodes them.
const eventsI = new ethers.Interface([...LAUNCHER_EVENTS, ...REGISTRY_EVENTS, SWAPPED_EVENT]);
const multicall = new ethers.Contract(MULTICALL, MULTICALL_ABI, provider);

let D = null; // the deployment file: contract addresses and the start block

// The page state. `data` is the last load (see load); `f` holds the form fields as typed.
const state = {
  account: null,
  data: null,
  view: "launch", mode: "quick", step: 1, filter: "all", fresh: null,
  f: {
    name: "", sym: "", desc: "", img: "", web: "", x: "", tg: "",
    q: null, other: "", Q0: "", firstMode: "pct", first: "0", firstAmt: "",
    supply: "1000000", alloc: "0", lock: "forever", lockN: "30", lockU: "min",
  },
  other: null, // the typed pair address, checked: { address, error } or { address, token } (error: a text key)
};
const touched = new Set(); // fields the user has touched: only these show their error

// ---------- Helpers ----------

function nameOf(address) {
  const names = { [D.deployer]: "gardener", [D.launcher]: "TokenLauncher", [D.curve]: "BondingCurve", ...DEMO_WALLETS };
  return names[address] ?? short(address);
}
const walletLabel = (address) => (address === state.account ? `${nameOf(address)} (${t("you")})` : nameOf(address));
const bytes = (text) => new TextEncoder().encode(text).length;
const fmtT = (wei, token) => fmt(toNum(wei, token.decimals));
const pct = (n) => (n === null || !isFinite(n) ? "–" : (n * 100).toLocaleString(locale(), { maximumFractionDigits: Math.abs(n) < 0.01 ? 3 : 2 }) + "%");
// The exact value (for an input field or a "done" message), with the language's decimal mark.
function exact(wei, decimals) {
  const text = ethers.formatUnits(wei, decimals).replace(/\.0$/, "");
  return getLang() === "hu" ? text.replace(".", ",") : text;
}

function ago(time) {
  if (!time) return "";
  const s = Math.max(0, now() - time);
  if (s < 60) return t("ago_now");
  if (s < 3600) return t("ago_min", { n: Math.floor(s / 60) });
  if (s < DAY) return t("ago_hour", { n: Math.floor(s / 3600) });
  if (s < 2 * DAY) return t("ago_yesterday");
  return t("ago_day", { n: Math.floor(s / DAY) });
}
function dur(seconds) {
  const m = Math.max(0, Math.round(seconds / 60));
  if (m < 60) return t("d_min", { n: m });
  if (m < 48 * 60) return m % 60 ? t("d_hmin", { h: Math.floor(m / 60), m: m % 60 }) : t("d_hour", { h: m / 60 });
  const d = Math.round(m / 1440);
  return d === 1 ? t("d_day1") : t("d_days", { n: d });
}
// The year only when it is not this year; otherwise a lock ending in a year would look like today's.
function when(time) {
  const d = new Date(time * 1000);
  const year = d.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {};
  return d.toLocaleString(locale(), { ...year, month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

// The chain's time: the block time read at loading, plus the time since. (On a local test chain the clock can be
// moved forward, so the computer's clock is not used.)
function now() {
  if (!state.data) return Date.now() / 1000;
  return state.data.chainNow + (Date.now() - state.data.loadedAt) / 1000;
}

// A number typed with a comma or a dot. Empty: 0n. Not a number or too many decimals: null.
function parseUnitsOrNull(text, decimals) {
  const clean = String(text).replace(/\s/g, "").replace(",", ".");
  if (clean === "") return 0n;
  if (!/^\d*\.?\d*$/.test(clean) || clean === ".") return null;
  try {
    return ethers.parseUnits(clean, decimals);
  } catch {
    return null;
  }
}

// Other tokens get their color from the symbol, so the preview has it before the token exists.
function colorFor(symbol) {
  let h = 0;
  for (const ch of symbol) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return OTHER_COLORS[h % OTHER_COLORS.length];
}
// Images only from an https link, without sending the referring page. If it does not load, the letters stay.
const safeUrl = (url) => (typeof url === "string" && /^https:\/\/[^\s"'<>]+$/.test(url) ? url : "");
const imgTag = (url) => (safeUrl(url) ? `<img src="${esc(url)}" alt="" referrerpolicy="no-referrer" loading="lazy" onerror="this.remove()">` : "");
function av(tk, s = 28) {
  if (!tk) return `<span class="av" style="--c:var(--surface-3);--s:${s}px">?</span>`;
  return `<span class="av" style="--c:${tk.color};--s:${s}px">${imgTag(tk.image)}${tk.initials}</span>`;
}
const pairAv = (a, b, s = 30) => `<span class="pair">${av(a, s)}${av(b, s)}</span>`;
const badge = (cls, text) => `<span class="badge ${cls}">${text}</span>`;
const kv = (k, v, cls = "") => `<div><span class="k">${k}</span><span class="v ${cls}">${v}</span></div>`;
const connectBtn = (cls = "btn btn-primary") => `<button class="${cls}" data-action="connect">${t("connect")}</button>`;

const tok = (address) => state.data.tokens.get(address);
const contract = (address, abi) => new ethers.Contract(address, abi, provider);
const isOwner = () => !!state.data && !!state.account && state.account === state.data.registryOwner;

// Error arguments in readable form for the hint texts (see errorText in common.js). Raw text: the notice escapes it.
const symOfLaunch = (id) => {
  const l = state.data?.launches[Number(id)];
  return l ? tok(l.token).rawSymbol : `#${id}`;
};
Object.assign(errorFormats, {
  InvalidSupply: ([supply]) => ({ supply: fmt(Number(supply)) }),
  CreatorShareTooHigh: ([bps]) => ({ pct: pct(Number(bps) / 10000) }),
  InvalidLockDuration: ([duration]) => ({ duration: dur(Number(duration)) }),
  QuoteTransferMismatch: ([expected, received]) => {
    const Q = quoteToken() ?? { rawSymbol: "", decimals: 18 };
    return { expected: exact(expected, Q.decimals), received: exact(received, Q.decimals), sym: Q.rawSymbol };
  },
  FirstBuyTooLarge: ([out, maximum]) => ({ out: fmt(toNum(out)), max: fmt(toNum(maximum)), sym: cfg().sym || t("def_sym") }),
  InvalidLaunch: ([id]) => ({ id: String(id) }),
  NotCreator: ([id]) => ({ sym: symOfLaunch(id) }),
  NothingToClaim: ([id]) => ({ sym: symOfLaunch(id) }),
  LockedForever: ([id]) => ({ sym: symOfLaunch(id) }),
  LockActive: ([id, unlockAt]) => ({ sym: symOfLaunch(id), date: when(Number(unlockAt)) }),
  AlreadyReleased: ([id]) => ({ sym: symOfLaunch(id) }),
  SafeERC20FailedOperation: ([token]) => ({ token: state.data?.tokens.get(token)?.rawSymbol ?? short(token) }),
});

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
  if (addresses.length === 0) return [];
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

// A token from the loaded answers. Without a symbol and decimals there is no ERC-20 at the address (missing).
function makeToken(address, symbol, name, decimals, balance, allowance, image = "") {
  const raw = symbol ?? "?";
  const own = { [D.pollen]: "var(--t-pollen)", [D.nectar]: "var(--t-nectar)" };
  return {
    address, rawSymbol: raw, symbol: esc(raw), initials: esc(raw.slice(0, 4)), name: esc(name ?? raw), rawName: name ?? raw,
    decimals: Number(decimals ?? 18), balance: balance ?? 0n, allowance: allowance ?? 0n,
    missing: symbol === null || decimals === null, image,
    color: own[address] ?? colorFor(raw.trim().toUpperCase()),
  };
}
const TOKEN_READS = (owner) => (address) => [
  [address, tokenI, "symbol"], [address, tokenI, "name"], [address, tokenI, "decimals"],
  [address, tokenI, "balanceOf", [owner]], [address, tokenI, "allowance", [owner, D.launcher]],
];

// The whole state, read again: three Multicall3 calls and two eth_getLogs.
async function load(account) {
  const owner = account ?? ethers.ZeroAddress; // without a wallet the zero address's balances (0) keep the code simple
  const presets = [D.pollen, D.nectar];
  const [[count, mineIds, registryOwner, divisor, chainNow, basefee, native], logs] = await Promise.all([
    readMany([
      [D.launcher, launcherI, "launchCount"],
      [D.launcher, launcherI, "launchesOf", [owner]],
      [D.registry, registryI, "owner"],
      [D.factory, factoryI, "protocolFeeDivisor"],
      [MULTICALL, multicallI, "getCurrentBlockTimestamp"],
      [MULTICALL, multicallI, "getBasefee"],
      [MULTICALL, multicallI, "getEthBalance", [owner]],
    ]),
    getLogs([D.launcher, D.registry]),
  ]);
  if (count === null) throw new Error(t("err_launcher"));
  const raw = await readMany(Array.from({ length: Number(count) }, (_, i) => [D.launcher, launcherI, "launches", [i]]));

  // The launch event (with the starting numbers) and the metadata, by id.
  const launchedEvents = new Map(), metaEvents = new Map();
  for (const e of logs) {
    if (e.address !== D.launcher) continue;
    if (e.name === "Launched") launchedEvents.set(Number(e.args.id), e);
    if (e.name === "LaunchMetadata") metaEvents.set(Number(e.args.id), e.args);
  }
  const launches = raw.map((r, id) => {
    const ev = launchedEvents.get(id), m = metaEvents.get(id);
    return {
      id, creator: r.creator, token: r.token, quote: r.quoteToken, pool: r.pool,
      lockedLp: r.lockedLp, baseValue: r.baseValue, unlockAt: Number(r.unlockAt), released: r.released,
      time: ev?.time ?? null, tx: ev?.tx ?? null,
      // The event's supply is in whole tokens (from LaunchParams), everything else in base units: here all in base units.
      supply: ev ? ev.args.supply * E18 : null, creatorAmount: ev?.args.creatorAmount ?? 0n, quoteAmount: ev?.args.quoteAmount ?? null,
      firstBuyIn: ev?.args.firstBuyIn ?? 0n, firstBuyOut: ev?.args.firstBuyOut ?? 0n,
      meta: { description: m?.description ?? "", image: m?.image ?? "", website: m?.website ?? "", x: m?.x ?? "", telegram: m?.telegram ?? "" },
    };
  });

  const tokenAddresses = [...new Set([...presets, ...launches.flatMap((l) => [l.token, l.quote])])];
  const POOL_READS = 5;
  const [results, swapLogs] = await Promise.all([
    readMany([
      ...launches.flatMap((l) => [
        [l.pool, pairI, "token0"], [l.pool, pairI, "getReserves"], [l.pool, pairI, "totalSupply"],
        [D.registry, registryI, "listings", [l.pool]], [D.launcher, launcherI, "claimable", [l.id]],
      ]),
      ...tokenAddresses.flatMap(TOKEN_READS(owner)),
    ]),
    getLogs(launches.map((l) => l.pool)),
  ]);

  const images = new Map(launches.map((l) => [l.token, safeUrl(l.meta.image)]));
  const tokens = new Map();
  const offset = launches.length * POOL_READS;
  tokenAddresses.forEach((address, i) => {
    const [symbol, name, decimals, balance, allowance] = results.slice(offset + i * 5, offset + i * 5 + 5);
    tokens.set(address, makeToken(address, symbol, name, decimals, balance, allowance, images.get(address) ?? ""));
  });

  // Name copy: the symbol already belongs to a known token (POLLEN, NECTAR) or an earlier launch, at another address.
  const symbols = new Map();
  for (const address of presets) {
    const tk = tokens.get(address);
    if (!tk.missing) symbols.set(tk.rawSymbol.trim().toUpperCase(), address);
  }
  for (const l of launches) {
    const tk = tokens.get(l.token), key = tk.rawSymbol.trim().toUpperCase();
    if (symbols.has(key) && symbols.get(key) !== tk.address) {
      tk.copyOf = symbols.get(key);
      tk.color = "var(--t-fake)";
    } else symbols.set(key, tk.address);
  }

  // The registry's decisions per pool (for the rejection reason).
  const decisions = new Map();
  for (const e of logs) {
    if (e.address === D.registry && (e.name === "ListingRejected" || e.name === "PoolDelisted")) decisions.set(e.args.pool, e);
  }
  const t24 = Number(chainNow ?? 0) - DAY;
  launches.forEach((l, i) => {
    const [token0, reserves, supply, listing, claim] = results.slice(i * POOL_READS, (i + 1) * POOL_READS);
    const T = tokens.get(l.token), Q = tokens.get(l.quote);
    const [r0, r1] = reserves ?? [0n, 0n];
    [l.rt, l.rq] = token0 === l.token ? [r0, r1] : [r1, r0];
    l.S = supply ?? 0n;
    l.dead = l.S <= MINIMUM_LIQUIDITY; // the liquidity was withdrawn, only the part locked at the DEAD address is left
    l.price = !l.dead && l.rt > 0n ? toNum(l.rq, Q.decimals) / toNum(l.rt, T.decimals) : null;
    l.status = STATUS[Number(listing?.status ?? 0)];
    l.reason = decisions.get(l.pool)?.args.reason ?? "";
    l.claim = claim ? { lp: claim[0], t: claim[1], q: claim[2] } : { lp: 0n, t: 0n, q: 0n };
    l.allocBps = l.supply ? Number((l.creatorAmount * 10000n) / l.supply) : 0;
    // 24-hour volume in the quote token: the input when it went in, the output when the token went in.
    l.vol24 = 0;
    for (const e of swapLogs) {
      if (e.address !== l.pool || e.name !== "Swapped" || e.time < t24) continue;
      l.vol24 += toNum(e.args.tokenIn === l.quote ? e.args.amountIn : e.args.amountOut, Q.decimals);
    }
  });

  return {
    launches, tokens, symbols, presets, registryOwner, divisor: Number(divisor ?? 0),
    mine: new Set(Array.from(mineIds ?? [], Number)),
    chainNow: Number(chainNow ?? Math.floor(Date.now() / 1000)), loadedAt: Date.now(),
    basefee: basefee ?? 0n, native: native ?? 0n,
  };
}

// ---------- Math (the same formula and rounding as the launcher and the pool) ----------

function amountOut(amountIn, reserveIn, reserveOut) {
  if (amountIn === 0n || reserveIn === 0n || reserveOut === 0n) return 0n;
  const withFee = amountIn * 997n;
  return (withFee * reserveOut) / (reserveIn * 1000n + withFee);
}
const protocolFee = (amountIn) => (state.data?.divisor ? (amountIn * 3n) / 1000n / BigInt(state.data.divisor) : 0n);

// The chosen quote token (a preset, or the typed address once checked), or null.
function quoteToken() {
  if (state.f.q === "OTHER") return state.other?.token ?? null;
  const tk = state.data?.tokens.get(state.f.q);
  return tk && !tk.missing ? tk : null;
}

// The settings as the launcher would get them. In quick mode with the fixed values. A wrong field's value is null.
function cfg() {
  const f = state.f, quick = state.mode === "quick", Q = quoteToken();
  const lockN = Number(String(f.lockN).replace(",", "."));
  const supplyText = String(f.supply).replace(/\s/g, "");
  const allocPct = Number(f.alloc);
  return {
    name: f.name.trim(), sym: f.sym.trim().toUpperCase(), desc: f.desc.trim(), img: f.img.trim(),
    links: { web: f.web.trim(), x: f.x.trim(), tg: f.tg.trim() },
    Q, supply: quick ? RULES.quickSupply : /^\d{1,10}$/.test(supplyText) ? BigInt(supplyText) : null,
    bps: quick ? 0 : isFinite(allocPct) ? Math.round(allocPct * 100) : null,
    Q0: Q ? parseUnitsOrNull(f.Q0, Q.decimals) : null,
    firstMode: f.firstMode,
    firstPctU: parseUnitsOrNull(f.first, 4), // in millionths: 2% = 20,000
    firstAmt: Q ? parseUnitsOrNull(f.firstAmt, Q.decimals) : null,
    lock: quick ? "forever" : f.lock,
    lockSec: quick || f.lock === "forever" ? 0 : isFinite(lockN) ? Math.round(lockN * UNITS[f.lockU]) : NaN,
  };
}

// The computed values: the tokens going into the pool, the first buy's price and output, the prices.
// Without enough data: ok false.
function derive(c) {
  const d = { ok: false };
  if (c.supply === null || c.bps === null || c.bps < 0 || c.bps > RULES.maxCreatorBps) return d;
  d.supplyWei = c.supply * E18;
  d.creatorAmount = (d.supplyWei * BigInt(c.bps)) / 10000n;
  d.poolTok = d.supplyWei - d.creatorAmount;
  d.maxOut = (d.supplyWei * RULES.maxFirstBps) / 10000n;
  if (!c.Q || !c.Q0) return d;
  // The largest input whose output still stays within 5% (rounded down).
  d.maxIn = (c.Q0 * d.maxOut * 1000n) / ((d.poolTok - d.maxOut) * 997n);
  let amountIn = 0n;
  if (c.firstMode === "pct") {
    if (c.firstPctU && c.firstPctU > 0n && c.firstPctU <= 50000n) {
      // The input for the asked output (rounded up, as in the tests). At exactly 5% the rounding would cross the
      // limit by a few base units, so there it is one less.
      const target = (d.supplyWei * c.firstPctU) / 1_000_000n;
      amountIn = (c.Q0 * target * 1000n) / ((d.poolTok - target) * 997n) + 1n;
      if (amountOut(amountIn, c.Q0, d.poolTok) > d.maxOut) amountIn -= 1n;
    }
  } else amountIn = c.firstAmt ?? 0n;
  d.amountIn = amountIn;
  d.out = amountOut(amountIn, c.Q0, d.poolTok);
  d.total = c.Q0 + amountIn;
  d.r1 = [d.poolTok - d.out, c.Q0 + amountIn - protocolFee(amountIn)];
  d.p0 = toNum(c.Q0, c.Q.decimals) / toNum(d.poolTok, 18);
  d.p1 = toNum(d.r1[1], c.Q.decimals) / toNum(d.r1[0], 18);
  d.firstPct = Number((d.out * 1_000_000n) / d.supplyWei) / 1e4; // the first buy as a % of the supply
  d.ok = true;
  return d;
}

// The same rules as the contract, plus the balance. Keyed by field name; the texts are plain (not HTML).
function errors(c, d) {
  const e = {};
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
  if (state.mode === "custom") {
    if (c.supply === null || c.supply < RULES.minSupply || c.supply > RULES.maxSupply) e.supply = t("e_supply");
    if (c.bps === null || c.bps < 0 || c.bps > RULES.maxCreatorBps) e.alloc = t("e_alloc");
    if (c.lock === "time") {
      if (!(c.lockSec >= RULES.minLock)) e.lockN = t("e_lock_min");
      else if (c.lockSec > RULES.maxLock) e.lockN = t("e_lock_max");
    }
  }
  if (state.f.q === "OTHER" && !c.Q) e.q = t(state.other?.error ?? "e_other_need");
  else if (!c.Q) e.q = t("e_q_missing");
  else if (c.Q0 === null) e.Q0 = t("e_amount");
  else if (c.Q0 === 0n) e.Q0 = t("e_Q0_zero");
  if (c.firstMode === "pct") {
    if (c.firstPctU === null) e.first = t("e_first_num");
    else if (c.firstPctU > 50000n) e.first = t("e_first_range");
  } else if (c.Q && c.firstAmt === null) e.firstAmt = t("e_amount");
  if (d.ok) {
    if (c.firstMode === "amt" && d.out > d.maxOut) {
      e.firstAmt = t("e_first_max", { pct: fmt(d.firstPct), max: exact(d.maxIn, c.Q.decimals), sym: c.Q.rawSymbol });
    } else if (d.amountIn > 0n && d.out === 0n) e[c.firstMode === "amt" ? "firstAmt" : "first"] = t("e_first_small");
    if (state.account && d.total > c.Q.balance) {
      e.Q0 = t("e_balance", { sym: c.Q.rawSymbol, need: exact(d.total, c.Q.decimals), have: exact(c.Q.balance, c.Q.decimals) });
    }
  }
  return e;
}

// The known token with the same symbol, or null.
function copyOf(sym) {
  const address = sym ? state.data?.symbols.get(sym) : null;
  return address ? state.data.tokens.get(address) : null;
}

// The part of the fee that stays in the liquidity (by the factory's divisor: 4 → ¾ of the fee).
function lpFeeShare() {
  const div = state.data?.divisor ?? 0;
  return div ? 1 - 1 / div : 1;
}

// Text for buyers: the same before the launch (from the form) and on the token's details (from the chain).
// Every value is either a number or already escaped.
function rulesHtml(x) {
  const q = x.Qsym, sym = x.sym || t("def_sym"), name = x.name || t("def_name");
  const parts = [t("r_supply", { name, sym, supply: fmt(x.supply), pool: fmt(x.poolTok), q0: fmt(x.Q0), q, p0: fmt(x.p0) })];
  parts.push(x.alloc > 0 ? t("r_alloc", { pct: fmt(x.alloc), n: fmt(x.allocTok) }) : t("r_noalloc"));
  if (x.first > 0) parts.push(t("r_first", { pct: fmt(x.first), n: fmt(x.t), cost: fmt(x.cost), q }));
  parts.push(x.lock === "forever" ? t("r_forever") : t("r_time", { lock: x.lockLabel }));
  parts.push(t("r_fee", { share: pct(lpFeeShare()) }));
  return parts.map((p) => `<p>${p}</p>`).join("");
}

// One launch's rules from the chain, as rulesHtml parameters.
function launchRules(l) {
  const T = tok(l.token), Q = tok(l.quote);
  if (l.supply === null) return `<p class="muted">${t("r_noevent")}</p>`;
  const poolTok = l.supply - l.creatorAmount;
  return rulesHtml({
    name: T.name, sym: T.symbol, Qsym: Q.symbol,
    supply: toNum(l.supply), poolTok: toNum(poolTok), Q0: toNum(l.quoteAmount, Q.decimals),
    p0: toNum(l.quoteAmount, Q.decimals) / toNum(poolTok),
    alloc: l.allocBps / 100, allocTok: toNum(l.creatorAmount),
    first: Number((l.firstBuyOut * 1_000_000n) / l.supply) / 1e4, t: toNum(l.firstBuyOut), cost: toNum(l.firstBuyIn, Q.decimals),
    lock: l.unlockAt ? "time" : "forever",
    lockLabel: l.unlockAt ? (l.time ? t("r_lock_at", { dur: dur(l.unlockAt - l.time), date: when(l.unlockAt) }) : when(l.unlockAt)) : "",
  });
}

function lockText(l) {
  if (!l.unlockAt) return t("lk_forever");
  if (l.released) return l.dead ? t("lk_dead") : t("lk_released");
  if (l.unlockAt <= now()) return t("lk_expired");
  return t("lk_until", { date: when(l.unlockAt), left: dur(l.unlockAt - now()) });
}
function lockBadge(l) {
  if (!l.unlockAt) return badge("good", t("b_forever"));
  if (l.released) return l.dead ? badge("bad", t("b_dead")) : badge("warn", t("b_creator_lp"));
  if (l.unlockAt <= now()) return badge("warn", t("b_expired"));
  return badge("info", t("b_lock", { left: dur(l.unlockAt - now()) }));
}
function statusBadge(status) {
  const cls = { listed: "good", pending: "info", rejected: "bad", none: "warn" }[status];
  return badge(cls, t(`st_${status}`));
}
const shareBadge = (bps, withLabel = true) => (bps > 0 ? badge("warn", withLabel ? t("b_share", { pct: pct(bps / 10000) }) : pct(bps / 10000)) : "");

// ---------- Views ----------

function subnavHtml() {
  const link = (v) => `<a href="#${v}" class="${state.view === v ? "active" : ""}">${t(`v_${v}`)}</a>`;
  return `<nav class="subnav">${link("launch")}${link("tokens")}${link("mine")}</nav>`;
}

function viewLaunch() {
  const mode = (m) => `<button data-action="mode" data-m="${m}" class="${state.mode === m ? "active" : ""}">${t(`m_${m}`)}</button>`;
  const flow = [1, 2, 3, 4].map((n) => `<div class="card"><span class="n">${n}</span><b>${t(`flow${n}_h`)}</b><p>${t(`flow${n}_p`)}</p></div>`).join("");
  return `
  <div class="phead">
    <div><h1>${t("h_launch")}</h1><p>${t("p_launch", { launcher: addrLink(D.launcher) })}</p></div>
    <div class="seg">${mode("quick")}${mode("custom")}</div>
  </div>
  <div class="lgrid">
    <div class="card formcard">${state.mode === "quick" ? formQuick() : formCustom()}</div>
    <div class="lcol" id="pv"></div>
  </div>
  <h2 class="flow-h">${t("flow_h")}</h2>
  <div class="flow">${flow}</div>`;
}

const field = (k, label, inner, help = "") =>
  `<label class="field" data-fieldwrap="${k}">${label}${inner}${help ? `<span class="help">${help}</span>` : ""}<span class="ferr" data-err="${k}"></span></label>`;
const input = (k, ph = "", extra = "") => `<input data-f="${k}" value="${esc(state.f[k])}" placeholder="${esc(ph)}" ${extra}>`;
const quickBtn = (k, value, label) => `<button class="btn btn-sm" data-action="setf" data-k="${k}" data-val="${esc(value)}">${label}</button>`;

function tokenFields(withSupply) {
  const f = state.f;
  return `
  <div class="fgrid">
    ${field("name", t("f_name"), input("name", t("ph_name"), 'maxlength="40" autocomplete="off"'))}
    ${field("sym", t("f_sym"), input("sym", t("ph_sym"), 'maxlength="11" autocomplete="off" style="text-transform:uppercase"'))}
  </div>
  <div id="copywarn"></div>
  ${field("desc", t("f_desc"), `<textarea data-f="desc" placeholder="${esc(t("ph_desc"))}">${esc(f.desc)}</textarea>`)}
  ${field("img", t("f_img"), input("img", "https://…", 'autocomplete="off"'), t("h_img"))}
  <details class="explain" ${f.web || f.x || f.tg ? "open" : ""}><summary>${t("f_links")}</summary>
    ${field("web", t("f_web"), input("web", "https://"))}
    <div class="fgrid">${field("x", t("f_x"), input("x", "https://x.com/…"))}${field("tg", t("f_tg"), input("tg", "https://t.me/…"))}</div>
  </details>
  ${withSupply ? `${field("supply", t("f_supply"), input("supply", "1000000", 'inputmode="numeric"'), t("h_supply"))}
    <div class="quick">${["1000000", "10000000", "1000000000"].map((v) => quickBtn("supply", v, fmt(Number(v)))).join("")}</div>` : ""}`;
}

function quotePicker() {
  const opt = (tk) => {
    const sub = tk.missing ? `<small>${t("q_missing")}</small>` : state.account ? `<small>${fmtT(tk.balance, tk)}</small>` : "";
    return `<button class="qopt ${state.f.q === tk.address ? "active" : ""}" data-action="quote" data-k="${tk.address}" ${tk.missing ? "disabled" : ""}>${av(tk, 24)}${tk.symbol} ${sub}</button>`;
  };
  const other = state.f.q === "OTHER";
  return `
  <div class="qpick">${state.data.presets.map((a) => opt(tok(a))).join("")}
    <button class="qopt ${other ? "active" : ""}" data-action="quote" data-k="OTHER"><span class="plus">+</span>${t("q_other")}</button></div>
  ${other ? field("other", t("f_other"), input("other", "0x…", 'autocomplete="off" spellcheck="false" class="mono"'), otherHelp()) : ""}
  <span class="field"><span class="ferr" data-err="q"></span></span>`;
}
function otherHelp() {
  const tk = state.other?.token;
  if (!tk) return t("h_other_wait");
  return t("h_other_tok", { sym: tk.symbol, name: tk.name, n: tk.decimals }) + (state.account ? ` · ${t("your_bal", { n: fmtT(tk.balance, tk) })}` : "");
}

function valueFields() {
  const Q = quoteToken(), q = Q ? Q.symbol : "?";
  const max = state.account && Q ? ` · <button class="link" data-action="setf" data-k="Q0" data-val="${esc(exact(Q.balance, Q.decimals))}">${t("your_bal", { n: fmtT(Q.balance, Q) })}</button>` : "";
  return `
  ${field("Q0", t("f_Q0"), `<span class="inwrap">${input("Q0", "0", 'inputmode="decimal" autocomplete="off"')}<span class="unit">${q}</span></span>`, t("h_Q0", { q, max }))}
  <div id="pricebox"></div>`;
}

function firstBuyField() {
  const amt = state.f.firstMode === "amt", Q = quoteToken(), q = Q ? Q.symbol : "?";
  const toggle = `<div class="seg">
    <button data-action="firstmode" data-m="pct" class="${amt ? "" : "active"}">${t("fm_pct")}</button>
    <button data-action="firstmode" data-m="amt" class="${amt ? "active" : ""}">${t("fm_amt", { q })}</button></div>`;
  const box = amt
    ? field("firstAmt", t("f_firstAmt"), `<span class="inwrap">${input("firstAmt", "0", 'inputmode="decimal" autocomplete="off"')}<span class="unit">${q}</span></span>`, t("h_first"))
    : field("first", t("f_first"), `<span class="inwrap">${input("first", "0", 'inputmode="decimal" autocomplete="off"')}<span class="unit">%</span></span>`, t("h_first")) +
      `<div class="quick">${[0, 1, 2, 5].map((v) => quickBtn("first", String(v), `${v}%`)).join("")}</div>`;
  return `${toggle}${box}<p class="note" id="firstnote"></p>`;
}

function formQuick() {
  return `
  <div class="sect"><h3>${t("s_token")}</h3>${tokenFields(false)}</div>
  <div class="sect"><h3>${t("s_pair")}</h3><p>${t("p_pair_quick")}</p>
    ${quotePicker()}${valueFields()}<div style="margin-top:14px">${firstBuyField()}</div></div>
  <div class="sect"><h3>${t("s_fixed")}</h3>
    <p>${t("p_fixed")} <button class="link" data-action="mode" data-m="custom">${t("to_custom")}</button></p>
    <div class="fixed">
      <div>${t("fx_supply")}<b>${fmt(Number(RULES.quickSupply))}</b></div><div>${t("fx_share")}<b>0%</b></div>
      <div>${t("fx_lock")}<b>${t("fx_forever")}</b></div><div>${t("fx_listing")}<b>${t("fx_auto")}</b></div>
    </div></div>
  <div class="sect"><h3>${t("s_rules")}</h3><div class="rules" id="rules"></div></div>
  <div class="sect" id="actbox"></div>`;
}

const STEP_FIELDS = { 1: ["name", "sym", "desc", "img", "web", "x", "tg", "supply"], 2: ["q", "Q0"], 3: ["alloc", "first", "firstAmt"], 4: ["lockN"], 5: [] };
const LOCK_PRESETS = [["10", "min", "p_10min"], ["1", "hour", "p_1h"], ["1", "day", "p_1d"], ["30", "day", "p_30d"], ["365", "day", "p_365d"]];

function formCustom() {
  const c = cfg(), e = errors(c, derive(c)), f = state.f;
  const tabs = [1, 2, 3, 4, 5].map((n) => {
    const ok = n < 5 && STEP_FIELDS[n].every((k) => !e[k]);
    return `<button data-action="step" data-n="${n}" class="${n === state.step ? "active" : ok ? "ok" : ""}"><i>${ok && n !== state.step ? "✓" : n}</i><span>${t(`ws_${n}`)}</span></button>`;
  }).join("");
  let body = "";
  if (state.step === 1) body = `<div class="sect"><h3>${t("s_token")}</h3>${tokenFields(true)}</div>`;
  if (state.step === 2) body = `<div class="sect"><h3>${t("s_pair")}</h3><p>${t("p_pair_custom")}</p>${quotePicker()}${valueFields()}</div>`;
  if (state.step === 3) {
    body = `<div class="sect"><h3>${t("s_share")}</h3><p>${t("p_share")}</p>
      <div class="rangebox"><input type="range" min="0" max="10" step="0.5" data-f="alloc" value="${esc(f.alloc)}" aria-label="${t("s_share")}"><b id="allocval"></b></div>
      <span class="field"><span class="ferr" data-err="alloc"></span></span>
      <div class="dist" id="dist"></div><div class="dleg" id="dleg"></div></div>
    <div class="sect"><h3>${t("s_first")}</h3><div style="margin-top:8px">${firstBuyField()}</div></div>`;
  }
  if (state.step === 4) {
    const opt = (k) => `<button class="optcard ${f.lock === k ? "active" : ""}" data-action="lock" data-k="${k}"><b>${t(`o_${k}_h`)}</b><span>${t(`o_${k}_p`)}</span></button>`;
    body = `<div class="sect"><h3>${t("s_lock")}</h3><p>${t("p_lock")}</p>
      <div class="optcards">${opt("forever")}${opt("time")}</div>
      ${f.lock === "time" ? `<div class="fgrid3">
        ${field("lockN", t("f_lockN"), input("lockN", "30", 'inputmode="decimal"'), t("h_lockN"))}
        <label class="field">${t("f_lockU")}<select data-f="lockU">${Object.keys(UNITS).map((u) => `<option value="${u}" ${f.lockU === u ? "selected" : ""}>${t(`u_${u}`)}</option>`).join("")}</select></label>
      </div>
      <div class="quick">${LOCK_PRESETS.map(([n, u, key]) => `<button class="btn btn-sm" data-action="lockpreset" data-n="${n}" data-u="${u}">${t(key)}</button>`).join("")}</div>
      <p class="note" id="locknote"></p>` : ""}
      <details class="explain"><summary>${t("fee_how_h")}</summary><p>${t("fee_how_p", { share: pct(lpFeeShare()) })}</p></details></div>`;
  }
  if (state.step === 5) {
    body = `<div class="sect"><h3>${t("s_rules")}</h3><div class="rules" id="rules"></div></div>
    <div class="sect"><h3>${t("s_summary")}</h3><div class="kv" id="summary"></div></div>
    <div class="sect" id="actbox"></div>`;
  }
  const nav = `<div class="wnav">
    <button class="btn" data-action="step" data-n="${state.step - 1}" ${state.step === 1 ? "disabled" : ""}>${t("w_back")}</button>
    ${state.step < 5 ? `<button class="btn btn-primary" data-action="step" data-n="${state.step + 1}">${t("w_next")}</button>` : ""}</div>`;
  return `<div class="wsteps">${tabs}</div>${body}${nav}`;
}

// Live update while typing (the form is not redrawn, so the focus stays).
function live() {
  const c = cfg(), d = derive(c), e = errors(c, d);
  const Q = c.Q, q = Q ? Q.symbol : "?", J = esc(c.sym || t("def_sym"));
  // An error shows only at a field already touched (the pair's error always shows).
  document.querySelectorAll("[data-err]").forEach((el) => {
    const k = el.dataset.err;
    el.textContent = touched.has(k) || k === "q" ? e[k] || "" : "";
  });
  document.querySelectorAll("[data-fieldwrap]").forEach((el) => el.classList.toggle("err", !!e[el.dataset.fieldwrap] && touched.has(el.dataset.fieldwrap)));

  const cw = $("#copywarn");
  if (cw) {
    const hit = copyOf(c.sym);
    cw.innerHTML = hit ? `<div class="banner warn"><span class="b-ic">!</span><div><strong>${t("cw_h", { sym: J, addr: addrLink(hit.address) })}</strong>${t("cw_p")}</div></div>` : "";
  }
  const pb = $("#pricebox");
  if (pb) {
    pb.innerHTML = d.ok ? `<div class="kv">${kv(t("pv_price"), `1 ${J} = ${fmt(d.p0)} ${q}`)}${kv(t("pv_fdv"), `${fmt(d.p0 * toNum(d.supplyWei))} ${q}`)}${
      kv(t("pv_pool"), `${fmt(toNum(d.poolTok))} ${J} + ${fmt(toNum(c.Q0, Q.decimals))} ${q}`)}</div>` : "";
  }
  const fn = $("#firstnote");
  if (fn) {
    const after = d.ok ? t("fn_after", { sym: J, p1: fmt(d.p1), q, pct: pct(d.p1 / d.p0 - 1) }) : "";
    fn.innerHTML = !(d.ok && d.out > 0n) ? ""
      : c.firstMode === "amt" ? t("fn_amt", { out: exact(d.out, 18), sym: J, pct: fmt(d.firstPct), after })
      : t("fn_pct", { in: exact(d.amountIn, Q.decimals), q, out: exact(d.out, 18), sym: J, after });
  }
  const allocPct = (c.bps ?? 0) / 100, firstPct = d.ok ? d.firstPct : 0;
  const avl = $("#allocval");
  if (avl) avl.textContent = `${fmt(allocPct)}%`;
  const dist = $("#dist"), dleg = $("#dleg");
  if (dist) {
    const parts = [[t("d_pool"), 100 - allocPct - firstPct, "var(--good)"], [t("d_first"), firstPct, "var(--info)"], [t("d_share"), allocPct, "var(--warn)"]].filter((p) => p[1] > 0);
    dist.innerHTML = parts.map((p) => `<span style="--c:${p[2]};flex:${p[1]}"></span>`).join("");
    dleg.innerHTML = parts.map((p) => `<span><i style="--c:${p[2]}"></i>${p[0]} ${fmt(p[1])}%</span>`).join("");
  }
  const ln = $("#locknote");
  if (ln) ln.textContent = c.lockSec >= RULES.minLock && !e.lockN ? t("ln_text", { date: when(now() + c.lockSec), dur: dur(c.lockSec) }) : "";
  const ru = $("#rules");
  if (ru) {
    ru.innerHTML = rulesHtml({
      name: esc(c.name), sym: J, Qsym: q, supply: c.supply === null ? NaN : Number(c.supply),
      poolTok: d.poolTok === undefined ? NaN : toNum(d.poolTok), Q0: d.ok ? toNum(c.Q0, Q.decimals) : NaN, p0: d.ok ? d.p0 : NaN,
      alloc: allocPct, allocTok: d.creatorAmount === undefined ? 0 : toNum(d.creatorAmount),
      first: firstPct, t: d.ok ? toNum(d.out) : 0, cost: d.ok ? toNum(d.amountIn, Q.decimals) : 0,
      lock: c.lock, lockLabel: c.lock === "time" ? t("r_lock_now", { dur: dur(c.lockSec || 0), date: when(now() + (c.lockSec || 0)) }) : "",
    });
  }
  const sm = $("#summary");
  if (sm) {
    sm.innerHTML = kv(t("sm_token"), `${esc(c.name || "–")} (${J})`) + kv(t("sm_supply"), c.supply === null ? "–" : fmt(Number(c.supply))) +
      kv(t("sm_pair"), q) + kv(t("sm_Q0"), d.ok ? `${exact(c.Q0, Q.decimals)} ${q}` : "–") + kv(t("sm_share"), `${fmt(allocPct)}%`) +
      kv(t("sm_first"), d.ok && d.amountIn > 0n ? `${fmt(firstPct)}% · ${exact(d.amountIn, Q.decimals)} ${q}` : t("sm_none")) +
      kv(t("sm_lock"), c.lock === "forever" ? t("sm_forever") : t("sm_time", { dur: dur(c.lockSec || 0) })) + kv(t("sm_listing"), t("sm_auto"));
  }
  renderAct(c, d, e);
  renderPreview(c, d, e);
}

function renderAct(c, d, e) {
  const box = $("#actbox");
  if (!box) return;
  const q = c.Q ? c.Q.symbol : "?";
  const list = Object.values(e);
  const approved = d.ok && c.Q.allowance >= d.total;
  const withFirst = d.ok && d.amountIn > 0n;
  let btn;
  if (!state.account) btn = connectBtn("btn btn-primary btn-block");
  else if (!onRightChain()) btn = `<button class="btn btn-primary btn-block" data-action="switch-net">${t("switch_net")}</button>`;
  else if (list.length) btn = `<button class="btn btn-primary btn-block" disabled>${t("a_fix")}</button>`;
  else if (!approved) btn = `<button class="btn btn-primary btn-block" data-action="approve">${t("a_approve", { amount: exact(d.total, c.Q.decimals), sym: q })}</button>`;
  else btn = `<button class="btn btn-primary btn-block" data-action="launch">${t("a_launch")}</button>`;
  const showList = list.length && state.account && (touched.size || (state.step === 5 && state.mode === "custom"));
  box.innerHTML = `<h3>${t("s_act")}</h3><p>${t("p_act")}</p>
    ${showList ? `<ul class="checklist">${list.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
    <ol class="steps">
      <li data-n="1" class="${approved ? "done" : "now"}">${t("a_step1", { sym: q, first: withFirst ? t("a_step1_first") : "" })}</li>
      <li data-n="2" class="${approved ? "now" : ""}">${t("a_step2", { first: withFirst ? t("a_step2_first") : "" })}</li>
    </ol>${btn}`;
}

function renderPreview(c, d, e) {
  const pv = $("#pv");
  if (!pv) return;
  const q = c.Q ? c.Q.symbol : "?", sym = esc(c.sym || t("def_sym")), copy = copyOf(c.sym);
  const col = c.sym ? colorFor(c.sym) : "var(--surface-3)";
  const img = c.img && !e.img ? imgTag(c.img) : "";
  const links = [["web", "f_web"], ["x", "f_x"], ["tg", "f_tg"]].filter(([k]) => c.links[k] && !e[k]).map(([, key]) => `<span class="chip">↗ ${t(key)}</span>`).join("");
  const lockB = c.lock === "forever" ? badge("good", t("b_forever")) : badge("info", t("b_lock", { left: c.lockSec >= RULES.minLock ? dur(c.lockSec) : "?" }));
  const fee = 0.3, lpShare = lpFeeShare(), sw = 100 - fee, lp = fee * lpShare, op = fee - lp;
  const gasWei = LAUNCH_GAS * (state.data.basefee || 100_000_000n);
  const native = state.data.native, cur = CHAIN.currency.symbol;
  const who = state.account ? esc(nameOf(state.account)) : "–";
  pv.innerHTML = `
  <div class="card pv">
    <div class="card-head"><h2>${t("pv_h")}</h2><small>${t("pv_s")}</small></div>
    <div class="pv-top"><span class="av" style="--c:${copy ? "var(--t-fake)" : col};--s:48px">${img}${esc((c.sym || t("def_sym")).slice(0, 4))}</span>
      <div class="grow"><b>${esc(c.name || t("pv_name"))}</b><small>${t("pv_sub", { sym, q, who })}</small></div></div>
    <div class="badges" style="margin-top:10px">${badge("neutral", t("b_new"))}${lockB}${(c.bps ?? 0) > 0 ? shareBadge(c.bps) : badge("good", t("b_noshare"))}${copy ? badge("bad", t("b_copy")) : ""}${badge("info", t("b_listreq"))}</div>
    ${c.desc ? `<p class="pv-desc">${esc(c.desc)}</p>` : ""}${links ? `<div class="links">${links}</div>` : ""}
    <div class="pv-stats">
      <div class="stat"><small>${t("pv_open")}</small><b>${d.ok ? `${fmt(d.p0)} ${q}` : "–"}</b></div>
      <div class="stat"><small>${t("pv_fdv0")}</small><b>${d.ok ? `${fmt(d.p0 * toNum(d.supplyWei))} ${q}` : "–"}</b></div>
      <div class="stat"><small>${t("pv_supply")}</small><b>${c.supply === null ? "–" : fmt(Number(c.supply))}</b></div>
      <div class="stat"><small>${t("pv_pooltok")}</small><b>${d.poolTok === undefined ? "–" : fmt(toNum(d.poolTok))}</b></div>
    </div>
  </div>
  <div class="card pv">
    <h2>${t("fee_h", { q })}</h2>
    <div class="fee-bar"><span class="sw" style="flex:62">${t("fb_swap", { n: fmt(sw) })}</span><span class="lp" style="flex:21">LP ${fmt(lp)}</span><span class="op" style="flex:17">${fmt(op)}</span></div>
    <div class="kv">
      ${kv(t("fee_sw"), `${fmt(sw)} ${q}`)}
      ${kv(t("fee_lp"), `${fmt(lp)} ${q}`, "good")}
      ${kv(t("fee_op"), `${fmt(op)} ${q}`)}
    </div>
    <small>${t("fee_note", { pct: pct(1 - lpShare), div: state.data.divisor || t("fee_nodiv") })}</small>
  </div>
  <div class="card pv">
    <h2>${t("cost_h")}</h2>
    <div class="kv" style="margin:0">
      ${kv(t("c_tx"), d.ok && c.Q.allowance >= d.total ? t("c_tx1") : t("c_tx2"))}
      ${kv(t("c_gas"), `≈ ${fmt(Number(LAUNCH_GAS) / 1e6)} M ≈ ${fmt(toNum(gasWei))} ${cur}`)}
      ${kv(t("c_spent"), d.ok ? `${exact(d.total, c.Q.decimals)} ${q}` : "–")}
      ${state.account ? kv(t("c_bal", { sym: cur }), `${fmt(toNum(native))} ${cur}`, native < 2n * gasWei ? "bad" : "") : ""}
    </div>
  </div>`;
}

function viewTokens() {
  const all = state.data.launches;
  const list = all.filter((l) => state.filter === "all" || l.status === state.filter).slice().reverse();
  const rows = list.map((l) => {
    const T = tok(l.token), Q = tok(l.quote);
    return `<button class="trow" data-action="detail" data-id="${l.id}">
      <span class="c-tok">${av(T, 34)}<span style="min-width:0"><b>${T.name}</b><span class="c-sub">${T.symbol} · ${esc(walletLabel(l.creator))} · ${ago(l.time)}</span></span></span>
      <span data-label="${t("col_pair")}">${pairAv(T, Q, 22)} ${T.symbol}/${Q.symbol}</span>
      <span data-label="${t("col_price")}">${l.price === null ? "–" : `${fmt(l.price)} <span class="muted">${Q.symbol}</span>`}</span>
      <span data-label="${t("col_fdv")}">${l.price === null || l.supply === null ? "–" : `${fmt(l.price * toNum(l.supply))} <span class="muted">${Q.symbol}</span>`}</span>
      <span data-label="${t("col_lock")}">${lockBadge(l)}</span>
      <span data-label="${t("col_share")}">${l.allocBps > 0 ? shareBadge(l.allocBps, false) : "0%"}</span>
      <span data-label="${t("col_status")}" class="badges">${statusBadge(l.status)}${T.copyOf ? badge("bad", t("b_copy")) : ""}</span>
    </button>`;
  }).join("");
  const empty = all.length === 0
    ? `<div class="empty"><p>${t("none_yet")}</p><a class="btn btn-primary" href="#launch">${t("go_launch")}</a></div>`
    : `<div class="empty"><p>${t("none_filter")}</p></div>`;
  const pending = all.filter((l) => l.status === "pending").length;
  const seg = (k) => `<button data-action="filter" data-k="${k}" class="${state.filter === k ? "active" : ""}">${t(`fl_${k}`)}</button>`;
  return `
  <div class="phead"><div><h1>${t("h_tokens")}</h1><p>${t("p_tokens")}</p></div></div>
  <div class="strip">
    <div class="card"><small>${t("s_count")}</small><b>${all.length}</b></div>
    <div class="card"><small>${t("s_listed")}</small><b>${all.filter((l) => l.status === "listed").length}</b></div>
    <div class="card"><small>${t("s_forever")}</small><b>${all.filter((l) => !l.unlockAt).length}</b></div>
    <div class="card"><small>${t("s_mine")}</small><b>${state.account ? state.data.mine.size : "–"}</b></div>
  </div>
  ${isOwner() && pending ? `<div class="banner info owner-banner"><span class="b-ic">i</span><div><strong>${t("own_pending_h", { n: pending })}</strong>${t("own_pending_p")} <a href="lp.html#admin">${t("open_link")}</a></div></div>` : ""}
  <div class="filters">
    <div class="seg">${seg("all")}${seg("listed")}${seg("pending")}${seg("rejected")}</div>
    <small>${t("click_row")}</small>
  </div>
  <div class="card ttable">
    <div class="trow head"><span>${t("col_token")}</span><span>${t("col_pair")}</span><span>${t("col_price")}</span><span>${t("col_fdv")}</span><span>${t("col_lock")}</span><span>${t("col_share")}</span><span>${t("col_status")}</span></div>
    ${rows || empty}
  </div>
  <div class="banner info"><span class="b-ic">i</span><div><strong>${t("copy_h")}</strong>${t("copy_p")}</div></div>`;
}

function viewMine() {
  const head = `<div class="phead"><div><h1>${t("v_mine")}</h1><p>${t("p_mine")}</p></div></div>`;
  if (!state.account) return head + `<div class="card empty"><p>${t("connect_mine")}</p>${connectBtn()}</div>`;
  const mine = state.data.launches.filter((l) => state.data.mine.has(l.id)).reverse();
  if (!mine.length) return head + `<div class="card empty"><p>${t("no_mine", { who: esc(nameOf(state.account)) })}</p><a class="btn btn-primary" href="#launch">${t("go_launch")}</a></div>`;
  const cards = mine.map((l) => {
    const T = tok(l.token), Q = tok(l.quote), c = l.claim;
    const has = c.lp > 0n && c.t > 0n && c.q > 0n; // the contract pays out only when all three are positive
    const share = l.S > 0n ? toNum(l.lockedLp) / toNum(l.S) : 0;
    const capT = l.S > 0n ? (l.rt * l.lockedLp) / l.S - c.t : 0n, capQ = l.S > 0n ? (l.rq * l.lockedLp) / l.S - c.q : 0n;
    const expired = l.unlockAt && !l.released && l.unlockAt <= now();
    const listing = l.status === "pending" ? kv(t("m_listing"), isOwner() ? t("m_pending_owner") : t("m_pending"), "muted")
      : l.status === "rejected" ? kv(t("m_listing"), t("m_rejected") + (l.reason ? `: ${esc(l.reason)}` : ""), "bad") : "";
    const claimNote = has ? t("m_claim_from", { lp: fmt(toNum(c.lp)) }) : l.released ? t("m_claim_released") : t("m_claim_zero");
    return `<div class="card pos-card ${state.fresh === l.id ? "fresh" : ""}">
      <div class="top">${pairAv(T, Q, 34)}<div class="grow"><b>${T.name}</b><small>${T.symbol}/${Q.symbol} · ${l.time ? when(l.time) : "–"}</small></div></div>
      <div class="badges">${statusBadge(l.status)}${lockBadge(l)}${shareBadge(l.allocBps)}${T.copyOf ? badge("bad", t("b_copy")) : ""}</div>
      <div class="kv">
        ${kv(t("m_locked"), l.released ? "0 TGLP" : t("m_locked_v", { lp: fmt(toNum(l.lockedLp)), pct: pct(share) }))}
        ${kv(t("m_cap"), l.released ? "–" : `${fmtT(capT, T)} ${T.symbol} + ${fmtT(capQ, Q)} ${Q.symbol}`)}
        ${kv(t("m_lock"), lockText(l))}
        ${listing}
      </div>
      <div class="claimbox ${has ? "" : "zero"}">${t("m_claim")} <b>${has ? `${fmtT(c.t, T)} ${T.symbol} + ${fmtT(c.q, Q)} ${Q.symbol}` : t("m_claim_none")}</b>
        <small>${claimNote}</small></div>
      <div class="btns">
        <button class="btn btn-primary btn-sm" data-action="claim" data-id="${l.id}" ${has ? "" : "disabled"}>${t("btn_claim")}</button>
        ${l.unlockAt && !l.released ? `<button class="btn btn-sm" data-action="release" data-id="${l.id}" ${expired ? "" : "disabled"}>${expired ? t("btn_release") : t("btn_release_in", { left: dur(l.unlockAt - now()) })}</button>` : ""}
        <a class="btn btn-sm" href="lp.html#pool/${l.pool}">${t("btn_pool")}</a>
      </div>
    </div>`;
  }).join("");
  return head + `<div class="pos-grid">${cards}</div>
    <details class="explain"><summary>${t("claim_how_h")}</summary><p>${t("claim_how_p")}</p></details>`;
}

function detailModal(l) {
  const T = tok(l.token), Q = tok(l.quote);
  const links = [["website", "f_web"], ["x", "f_x"], ["telegram", "f_tg"]].filter(([k]) => safeUrl(l.meta[k]))
    .map(([k, key]) => `<a class="chip" href="${esc(l.meta[k])}" target="_blank" rel="noopener noreferrer">↗ ${t(key)}</a>`).join("");
  openModal(`
    <div class="pv-top">${av(T, 48)}<div class="grow"><h2>${T.name}</h2><small>${t("pv_sub", { sym: T.symbol, q: Q.symbol, who: esc(walletLabel(l.creator)) })}</small></div></div>
    <div class="badges" style="margin-top:10px">${statusBadge(l.status)}${lockBadge(l)}${l.allocBps > 0 ? shareBadge(l.allocBps) : badge("good", t("b_noshare"))}${T.copyOf ? badge("bad", t("b_copy")) : ""}</div>
    ${T.copyOf ? `<div class="banner warn"><span class="b-ic">!</span><div><strong>${t("b_copy")}</strong>${t("dt_copy", { addr: addrLink(T.copyOf) })}</div></div>` : ""}
    ${l.status === "rejected" ? `<div class="banner bad"><span class="b-ic">✕</span><div><strong>${t("dt_rejected_h")}</strong>${l.reason ? t("dt_reason", { reason: esc(l.reason) }) : ""}</div></div>` : ""}
    ${l.meta.description ? `<p class="pv-desc">${esc(l.meta.description)}</p>` : ""}${links ? `<div class="links">${links}</div>` : ""}
    <h3>${t("s_rules")}</h3>
    <div class="rules">${launchRules(l)}</div>
    <div class="kv">
      ${kv(t("dt_price"), l.price === null ? "–" : `${fmt(l.price)} ${Q.symbol}`)}
      ${kv(t("dt_fdv"), l.price === null || l.supply === null ? "–" : `${fmt(l.price * toNum(l.supply))} ${Q.symbol}`)}
      ${kv(t("dt_liq"), l.dead ? t("dt_withdrawn") : `${fmtT(l.rt, T)} ${T.symbol} + ${fmtT(l.rq, Q)} ${Q.symbol}`)}
      ${kv(t("dt_vol"), `${fmt(l.vol24)} ${Q.symbol}`)}
      ${kv(t("dt_token"), addrLink(l.token))}
      ${kv(t("dt_pool"), addrLink(l.pool))}
      ${kv(t("dt_launch"), `${l.time ? when(l.time) : "–"}${l.tx ? ` · ${txLink(l.tx, t("dt_tx"))}` : ""}`)}
    </div>
    <div class="actions">
      ${l.dead ? `<button class="btn btn-primary btn-block" disabled>${t("dt_noliq")}</button>` : `<a class="btn btn-primary btn-block" href="lp.html#pool/${l.pool}">${t("dt_trade")}</a>`}
      ${isOwner() && l.status === "pending" ? `<a class="btn btn-block" href="lp.html#admin">${t("dt_decide")}</a>` : ""}
      <button class="btn btn-block" data-action="close">${t("close")}</button>
    </div>`);
}

function openModal(html) {
  $("#modal-root").innerHTML = `<div class="modal-back" data-action="close-modal"><div class="modal" role="dialog" aria-modal="true">${html}</div></div>`;
}
function closeModal() {
  $("#modal-root").innerHTML = "";
}

// ---------- Drawing ----------

function render() {
  const main = $("#main");
  if (!state.data) {
    main.innerHTML = `<p class="loading">${t("loading_chain")}</p>`;
    return;
  }
  main.innerHTML = subnavHtml() + (state.view === "tokens" ? viewTokens() : state.view === "mine" ? viewMine() : viewLaunch());
  if (state.view === "launch") live();
}

// The view is in the address after # (#launch, #tokens, #mine), so a reload keeps it.
function applyHash() {
  const view = location.hash.slice(1);
  state.view = view === "tokens" || view === "mine" ? view : "launch";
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
  if (state.other?.token) await checkOther(true); // the typed token's balance and allowance are refreshed too
  render();
}

// The typed pair address: is there a contract, and is it an ERC-20 (symbol and decimals)?
// With a wallet address the launch would revert without data, so this is told here already.
let otherSeq = 0;
async function checkOther(quiet = false) {
  const text = state.f.other.trim();
  const seq = ++otherSeq;
  if (!ethers.isAddress(text)) {
    state.other = { error: text ? "e_other_addr" : null };
  } else {
    const address = ethers.getAddress(text);
    const code = await provider.getCode(address);
    if (seq !== otherSeq) return;
    if (code === "0x") {
      state.other = { address, error: "e_other_nocode" };
    } else {
      const r = await readMany(TOKEN_READS(state.account ?? ethers.ZeroAddress)(address));
      if (seq !== otherSeq) return;
      const tk = makeToken(address, r[0], r[1], r[2], r[3], r[4], state.data?.tokens.get(address)?.image ?? "");
      state.other = tk.missing ? { address, error: "e_other_not20" } : { address, token: tk };
    }
  }
  if (!quiet && state.view === "launch") {
    // Redraw (the help and the pair's error change), then the focus goes back into the field.
    render();
    const el = document.querySelector('[data-f="other"]');
    if (el) {
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }
  }
}

// ---------- Transactions ----------

// One parsed event from a receipt, or null.
function findEvent(receipt, name, address) {
  for (const log of receipt.logs) {
    if (address && log.address !== address) continue;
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

// The launcher's parameters in the contract's LaunchParams struct.
function launchParams(c, d) {
  return {
    name: c.name, symbol: c.sym, supply: c.supply, quoteToken: c.Q.address, quoteAmount: c.Q0,
    creatorBps: c.bps, firstBuyAmount: d.amountIn, lockDuration: c.lockSec,
    description: c.desc, image: c.img, website: c.links.web, x: c.links.x, telegram: c.links.tg,
  };
}
// Older token code reports a missing allowance as a text, OpenZeppelin 5 with an error code.
const isAllowanceError = (err) => err.revert?.name === "ERC20InsufficientAllowance" || /allowance/i.test(err.revert?.args?.[0] ?? err.reason ?? "");

// The settings checked at the moment of the click (the fields may have changed).
function checkedConfig() {
  const c = cfg(), d = derive(c), list = Object.values(errors(c, d));
  if (list.length) throw new Error(list[0]);
  return { c, d };
}

// Step 1: an allowance for exactly the starting value plus the first buy. The launch is simulated before it:
// if it had any other problem than the allowance, that shows now, and the wallet does not even open.
// (The launcher pulls the quote token first, so a missing allowance fails before the expensive deployment.)
async function approveQuote() {
  const { c, d } = checkedConfig();
  try {
    await contract(D.launcher, LAUNCHER_ABI).launch.staticCall(launchParams(c, d), { from: state.account });
  } catch (err) {
    if (!isAllowanceError(err)) throw err;
  }
  const receipt = await send(t("lb_approve", { amount: exact(d.total, c.Q.decimals), sym: c.Q.rawSymbol }),
    contract(c.Q.address, TOKEN_ABI), "approve", [D.launcher, d.total]);
  await reload();
  toast(esc(t("dn_approve", { amount: exact(d.total, c.Q.decimals), sym: c.Q.rawSymbol })), receipt.hash, 12000);
}

// Step 2: the launch. Simulated first (an error shows before the wallet), then the exact numbers from the receipt.
async function launchToken() {
  const { c, d } = checkedConfig();
  const params = launchParams(c, d);
  const launcher = contract(D.launcher, LAUNCHER_ABI);
  await launcher.launch.staticCall(params, { from: state.account });
  const receipt = await send(t("lb_launch", { sym: c.sym }), launcher, "launch", [params]);
  const ev = findEvent(receipt, "Launched", D.launcher);
  state.f = { ...state.f, name: "", sym: "", desc: "", img: "", web: "", x: "", tg: "", Q0: "", first: "0", firstAmt: "" };
  touched.clear();
  state.fresh = ev ? Number(ev.id) : null;
  await reload();
  go("#mine");
  const first = ev && ev.firstBuyOut > 0n
    ? t("dn_first", { in: exact(ev.firstBuyIn, c.Q.decimals), q: c.Q.rawSymbol, out: exact(ev.firstBuyOut, 18), sym: c.sym }) : "";
  toast(esc(ev ? t("dn_launch", { sym: c.sym, token: short(ev.token), pool: short(ev.pool), first }) : t("tx_done", { label: t("lb_launch", { sym: c.sym }) })),
    receipt.hash, 15000);
}

async function claimFees(el) {
  const l = state.data.launches[Number(el.dataset.id)], T = tok(l.token), Q = tok(l.quote);
  const launcher = contract(D.launcher, LAUNCHER_ABI);
  await launcher.claimFees.staticCall(l.id, { from: state.account });
  const receipt = await send(t("lb_claim", { sym: T.rawSymbol }), launcher, "claimFees", [l.id]);
  const ev = findEvent(receipt, "FeesClaimed", D.launcher);
  await reload();
  if (ev) {
    toast(esc(t("dn_claim", {
      lp: exact(ev.lpAmount, 18), t: exact(ev.tokenAmount, T.decimals), T: T.rawSymbol, q: exact(ev.quoteAmount, Q.decimals), Q: Q.rawSymbol,
    })), receipt.hash, 15000);
  }
}

async function releaseLp(el) {
  const l = state.data.launches[Number(el.dataset.id)], T = tok(l.token);
  const launcher = contract(D.launcher, LAUNCHER_ABI);
  await launcher.releaseLp.staticCall(l.id, { from: state.account });
  const receipt = await send(t("lb_release", { sym: T.rawSymbol }), launcher, "releaseLp", [l.id]);
  const ev = findEvent(receipt, "LpReleased", D.launcher);
  await reload();
  if (ev) toast(esc(t("dn_release", { lp: exact(ev.lpAmount, 18) })), receipt.hash, 15000);
}

// ---------- Actions ----------

const ACTIONS = {
  connect: connectWallet,
  "switch-net": ensureNetwork,
  mode(el) {
    state.mode = el.dataset.m;
    state.step = 1;
    render();
  },
  step(el) {
    const n = Number(el.dataset.n);
    if (n < 1 || n > 5) return;
    if (n > state.step) STEP_FIELDS[state.step].forEach((k) => touched.add(k));
    state.step = n;
    render();
  },
  quote(el) {
    state.f.q = el.dataset.k;
    render();
  },
  // On a switch the current value is written into the other field, so it is not lost.
  firstmode(el) {
    const m = el.dataset.m;
    if (m === state.f.firstMode) return;
    const c = cfg(), d = derive(c);
    if (m === "amt") state.f.firstAmt = d.ok && d.amountIn > 0n ? exact(d.amountIn, c.Q.decimals) : "";
    else {
      const p = String(d.ok && d.out > 0n ? Math.min(d.firstPct, 5) : 0);
      state.f.first = getLang() === "hu" ? p.replace(".", ",") : p;
    }
    state.f.firstMode = m;
    render();
  },
  lock(el) {
    state.f.lock = el.dataset.k;
    render();
  },
  lockpreset(el) {
    state.f.lockN = el.dataset.n;
    state.f.lockU = el.dataset.u;
    touched.add("lockN");
    render();
  },
  setf(el) {
    state.f[el.dataset.k] = el.dataset.val;
    touched.add(el.dataset.k);
    render();
  },
  filter(el) {
    state.filter = el.dataset.k;
    render();
  },
  detail(el) {
    detailModal(state.data.launches[Number(el.dataset.id)]);
  },
  close: closeModal,
  "close-modal"(el, e) {
    // A click on the backdrop closes the window, a click inside it does not.
    if (e.target === el) closeModal();
  },
  approve: txAction(approveQuote),
  launch: txAction(launchToken),
  claim: txAction(claimFees),
  release: txAction(releaseLp),
};

// ---------- Start ----------

async function start() {
  await initPage("launch", TEXTS);
  document.title = `${t("title")} · Tesseract Garden`;
  applyHash();
  render();
  D = await deployment();
  state.f.q = D.pollen;
  state.account = wallet.account;

  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-action]");
    if (!el || el.disabled) return;
    const action = ACTIONS[el.dataset.action];
    if (action) run(action)(el, e);
  });
  let otherTimer;
  document.addEventListener("input", (e) => {
    const el = e.target.closest("[data-f]");
    if (!el) return;
    state.f[el.dataset.f] = el.value;
    touched.add(el.dataset.f);
    if (el.dataset.f === "other") {
      clearTimeout(otherTimer);
      otherTimer = setTimeout(run(checkOther), 400);
      return;
    }
    if (state.data) live();
  });
  document.addEventListener("change", (e) => {
    const el = e.target.closest("select[data-f]");
    if (!el) return;
    state.f[el.dataset.f] = el.value;
    if (state.data) live();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeModal();
  });
  window.addEventListener("hashchange", () => {
    applyHash();
    closeModal();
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
    state.fresh = null;
    closeModal();
    render();
    await reload();
  }));
  // In My launches the lock countdown is refreshed every 30 seconds (no input fields there, so redrawing is safe).
  setInterval(() => {
    if (state.view === "mine" && state.data && !$("#modal-root").innerHTML) render();
  }, 30000);

  await reload();
}

run(start)();

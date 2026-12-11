// Liquidity page: every pool of the factory, the registry's listing decisions, swaps, deposits and withdrawals,
// and an operations view for the owner.
// Reading needs no wallet: the current state comes in a few eth_calls through Multicall3, the past
// (volume, price history, requests) from the events. The wallet only signs.
import {
  initPage, provider, deployment, ethers, run, send, toast, esc, short, toNum, fmt, addrLink, txLink,
  connectWallet, ensureNetwork, wallet, onRightChain, errorFormats, $,
} from "./common.js";
import { CHAIN } from "./config.js";
import { t, getLang, locale } from "./i18n.js";

const TEXTS = {
  title: { en: "Liquidity", hu: "Likviditás" },
  v_pools: { en: "Pools", hu: "Poolok" },
  v_positions: { en: "My positions", hu: "Saját pozíciók" },
  v_admin: { en: "Operations", hu: "Üzemeltetés" },
  loading_chain: { en: "Loading from the chain…", hu: "Betöltés a láncról…" },
  err_factory: { en: "the factory does not answer.", hu: "a gyár nem válaszol." },
  not_a_pool: { en: "This address is not a pool of the factory.", hu: "Ez a cím nem a gyár poolja." },
  you: { en: "you", hu: "te" },

  ago_now: { en: "just now", hu: "most" },
  ago_min: { en: "{n} min ago", hu: "{n} perce" },
  ago_hour: { en: "{n} h ago", hu: "{n} órája" },
  ago_yesterday: { en: "yesterday", hu: "tegnap" },
  ago_day: { en: "{n} days ago", hu: "{n} napja" },

  // Pool list
  pools_p: {
    en: "Every pool of the factory ({factory}). “Listed” means the operator approved it in the pool registry ({registry}).",
    hu: "A gyár ({factory}) összes poolja. „Listázott” az, amit az üzemeltető jóváhagyott a poolregiszterben ({registry}).",
  },
  f_listed: { en: "Listed", hu: "Listázott" },
  f_pending: { en: "Pending review", hu: "Döntésre vár" },
  f_all: { en: "All", hu: "Mind" },
  f_mine: { en: "Mine", hu: "Saját" },
  new_pool_btn: { en: "+ New pool", hu: "+ Új pool" },
  s_pools: { en: "Pools in the factory", hu: "Poolok a gyárban" },
  s_listed: { en: "Listed", hu: "Listázott" },
  s_pending: { en: "Pending requests", hu: "Függő kérelem" },
  s_fee: { en: "Protocol fee", hu: "Protokolldíj" },
  fee_share: { en: "1/{n} of the fee", hu: "a díj 1/{n}-e" },
  fee_off: { en: "off", hu: "kikapcsolva" },
  col_pair: { en: "Pair", hu: "Pár" },
  col_status: { en: "Status", hu: "Állapot" },
  col_reserves: { en: "Reserves", hu: "Tartalék" },
  col_price: { en: "Price", hu: "Ár" },
  col_vol: { en: "24h volume", hu: "24 ó forgalom" },
  col_apr: { en: "Est. APR", hu: "Becsült hozam" },
  connect_mine: { en: "Connect a wallet to see the pools where you hold LP tokens.", hu: "Csatlakoztass tárcát, és itt látod, melyik poolban van LP-részed." },
  no_pool: { en: "No pools here.", hu: "Nincs ilyen pool." },
  hidden_note: { en: "{n} unlisted pool(s) hidden.", hu: "{n} nem listázott pool nem látszik." },
  show_all: { en: "Show all", hu: "Mutasd mindet" },
  flow1_h: { en: "Anyone can open a pool", hu: "Bárki nyithat poolt" },
  flow1_p: { en: "The factory's createPool needs no permission: from this page or from a terminal.", hu: "A gyár createPool függvénye engedély nélkül hívható, az oldalról vagy terminálból." },
  flow2_h: { en: "Listing request", hu: "Listázási kérelem" },
  flow2_p: { en: "Anyone holding LP tokens of the pool can ask for listing with one transaction.", hu: "Akinek LP-tokenje van a poolban, egy tranzakcióval kérheti a listázást." },
  flow3_h: { en: "The operator decides", hu: "Az üzemeltető dönt" },
  flow3_p: { en: "The registry owner approves or rejects it. A listed pool shows up for everyone.", hu: "A regiszter tulajdonosa jóváhagyja vagy elutasítja. A listázott pool mindenkinél megjelenik." },

  // Badges and listing states
  b_listed: { en: "Listed", hu: "Listázott" },
  b_pending: { en: "Pending review", hu: "Döntésre vár" },
  b_rejected: { en: "Rejected", hu: "Elutasítva" },
  b_unlisted: { en: "Unlisted", hu: "Nem listázott" },
  b_mine: { en: "Only for you", hu: "Csak nálad" },
  b_copy: { en: "Name copy", hu: "Névmásolat" },
  st_none: { en: "not listed", hu: "nem listázott" },
  st_pending: { en: "pending review", hu: "döntésre vár" },
  st_listed: { en: "listed", hu: "listázott" },
  st_rejected: { en: "rejected", hu: "elutasított" },

  // Banners on the pool page
  bn_request_btn: { en: "Send a listing request", hu: "Listázási kérelem küldése" },
  bn_pending_line: { en: " Listing request pending ({who}, {when}).", hu: " A listázási kérelem függőben ({who}, {when})." },
  bn_rejected_line: { en: " The operator rejected it: {reason}.", hu: " Az üzemeltető elutasította, indoka: {reason}." },
  bn_copy_h: { en: "Name copy, unlisted pool", hu: "Névmásolat, nem listázott pool" },
  bn_copy_p: {
    en: "The {sym} here comes from {addr}. The listed {sym} is at {listed}. Same name, different token.",
    hu: "Az itteni {sym} a {addr} címről jön. A listázott {sym} címe {listed}. A név ugyanaz, a token más.",
  },
  bn_pending_h: { en: "Listing request pending", hu: "Listázási kérelem függőben" },
  bn_pending_p: {
    en: "{who} asked for it {when}. Until the operator decides, the pool shows only under “Pending review” and “All”.",
    hu: "{who} kérte ({when}). Amíg az üzemeltető nem dönt, a pool csak a „Döntésre vár” és a „Mind” szűrővel látszik.",
  },
  bn_rejected_h: { en: "Rejected pool", hu: "Elutasított pool" },
  bn_rejected_p: {
    en: "The operator's reason: {reason}. The requester cannot ask again. Check the token addresses before you swap.",
    hu: "Az üzemeltető indoka: {reason}. A kérő nem kérheti újra. Csere előtt ellenőrizd a tokenek címét.",
  },
  bn_unlisted_h: { en: "Unlisted pool", hu: "Nem listázott pool" },
  bn_unlisted_p: {
    en: "The operator has not approved it.{delisted} Check the token addresses before you swap.",
    hu: "Az üzemeltető nem hagyta jóvá.{delisted} Csere előtt ellenőrizd a tokenek címét.",
  },
  bn_delisted: { en: " It was listed before and taken off: {reason}.", hu: " Korábban listázott volt, levéve: {reason}." },

  // Pool page
  back: { en: "← Pools", hu: "← Poolok" },
  fee_chip: { en: "0.3% fee", hu: "0,3% díj" },
  price_of: { en: "price of 1 {sym} · flip ⇄", hu: "1 {sym} ára · megfordít ⇄" },
  st_liq: { en: "Liquidity", hu: "Likviditás" },
  st_value: { en: "in {sym}", hu: "{sym}-értékben" },
  st_fee: { en: "24h fees", hu: "24 ó díj" },
  st_lp_part: { en: "LPs get {pct}", hu: "ebből LP {pct}" },
  st_all_lp: { en: "all to LPs", hu: "mind az LP-ké" },
  st_annual: { en: "annualized", hu: "évesítve" },
  ch_curve: { en: "x · y = k curve", hu: "x · y = k görbe" },
  ch_hist: { en: "Price history", hu: "Ártörténet" },
  full_range: { en: "Full range: 0 – ∞", hu: "Teljes tartomány: 0 – ∞" },
  why_range_h: { en: "Why is there no price range (min/max price)?", hu: "Miért nincs itt ársáv (min/max ár)?" },
  why_range_p: {
    en: "In a concentrated-liquidity (v3-style) pool the capital sits in a price range. That is far more efficient, but when the price leaves the range the position stops earning and ends up in a single token. This pool is v2-style: a deposit always works over the whole price range. It can never fall out of range, but it earns less fee per unit of capital.",
    hu: "A koncentrált likviditású (v3-as) poolban a tőke egy ársávba kerül. Ez sokkal hatékonyabb, de ha az ár kimegy a sávból, a pozíció nem keres, és egyetlen tokenben áll. Ez a pool v2-es: a betét mindig a teljes ártartományon dolgozik. Nem kerülhet sávon kívülre, cserébe egységnyi tőkére kevesebb díjat hoz.",
  },
  tab_swap: { en: "Swap", hu: "Csere" },
  tab_add: { en: "Add", hu: "Hozzáadás" },
  tab_remove: { en: "Remove", hu: "Kivétel" },

  // Charts
  c_y: { en: "↑ {sym} in the pool", hu: "↑ {sym} a poolban" },
  c_x: { en: "{sym} in the pool →", hu: "{sym} a poolban →" },
  c_now: { en: "now", hu: "most" },
  c_after_swap: { en: "after swap", hu: "csere után" },
  c_after_add: { en: "after deposit", hu: "betét után" },
  c_after_remove: { en: "after withdrawal", hu: "kivétel után" },
  c_empty: { en: "empty", hu: "üres" },
  h_empty: { en: "No price yet: the pool is empty.", hu: "Még nincs ár: a pool üres." },
  cap_hist: {
    en: "Price of 1 {u} in {q} over the last 24 hours, from the pool's Sync events. Every step is a swap: deposits and withdrawals do not move the price.",
    hu: "1 {u} ára {q}-ben az elmúlt 24 órában, a pool Sync eseményeiből. Minden lépcső egy csere: a betét és a kivétel nem mozdítja az árat.",
  },
  c_pool_empty: { en: "The pool is empty, there is no curve yet.", hu: "A pool üres, még nincs görbe." },
  cap_empty: {
    en: "The first deposit's ratio sets the starting price. Enter two amounts on the Add tab to see the curve here.",
    hu: "Az első betét aránya adja meg a kezdő árat. Írj be két mennyiséget a Hozzáadás fülön, és itt látod a görbét.",
  },
  lg_move: { en: "the move along the curve", hu: "ennyit mozdul a görbén" },
  lg_k2: { en: "the new curve", hu: "az új görbe" },
  cap_idle: {
    en: "On every point of the curve the product of the two reserves is the same: x · y = k. Enter an amount on the right to see what happens.",
    hu: "A görbe minden pontján ugyanannyi a két tartalék szorzata: x · y = k. Írj be egy mennyiséget a jobb oldalon, és itt látod, mi történik.",
  },
  cap_swap: {
    en: "A swap moves the point along the curve: the product stays the same (the fee raises it slightly). The farther it goes, the worse the average price.",
    hu: "A csere a görbén viszi tovább a pontot: a szorzat nem változik (csak a díjjal nő picit). Minél messzebb jut, annál rosszabb az átlagár.",
  },
  cap_add: {
    en: "A deposit does not move the price: the point stays on the line from the origin, only the curve moves outward.",
    hu: "A betét nem mozdítja az árat: a pont az origóból induló egyenesen marad, csak a görbe tolódik kijjebb.",
  },
  cap_remove: {
    en: "A withdrawal does not move the price: the point stays on the line from the origin, only the curve moves inward.",
    hu: "A kivétel nem mozdítja az árat: a pont az origóból induló egyenesen marad, csak a görbe tolódik beljebb.",
  },

  // Position and events
  pos_h: { en: "Your position", hu: "Saját pozíció" },
  pos_share: { en: "{pct} of the pool", hu: "{pct} a poolból" },
  pos_hold: { en: "If you had just held", hu: "Ha csak tartottad volna" },
  pos_now: { en: "Your position now", hu: "A pozíciód most" },
  pos_diff: { en: "Difference", hu: "Különbség" },
  pos_note: {
    en: "In {B} at the current price. Your deposit, from your own LiquidityAdded events: {a} {A} + {b} {B}. Fees raise it, big price moves lower it (impermanent loss).",
    hu: "{B}-értékben, a mostani áron. Betéted a saját LiquidityAdded eseményeidből: {a} {A} + {b} {B}. A díj növeli, a nagy ármozgás csökkenti (ideiglenes veszteség).",
  },
  act_h: { en: "Recent events", hu: "Legutóbbi események" },
  act_none: { en: "No events yet.", hu: "Még nincs esemény." },
  k_swap: { en: "Swap", hu: "Csere" },
  k_add: { en: "Liquidity in", hu: "Likviditás be" },
  k_remove: { en: "Liquidity out", hu: "Likviditás ki" },
  k_collect: { en: "Protocol fee collected", hu: "Protokolldíj felvéve" },
  k_create: { en: "Pool created", hu: "Pool létrehozva" },
  k_request: { en: "Listing request", hu: "Listázási kérelem" },
  k_list: { en: "Listed", hu: "Listázva" },
  k_reject: { en: "Rejected", hu: "Elutasítva" },
  k_delist: { en: "Delisted", hu: "Levéve a listáról" },
  who_factory: { en: "in the factory", hu: "a gyárban" },
  who_operator: { en: "operator", hu: "üzemeltető" },
  reason_is: { en: "reason: {reason}", hu: "indok: {reason}" },

  // Swap
  sw_sell: { en: "You sell", hu: "Eladod" },
  sw_get: { en: "You get (estimate)", hu: "Kapod (becslés)" },
  balance: { en: "Balance: {n}", hu: "Egyenleg: {n}" },
  flip_aria: { en: "Flip direction", hu: "Irány megfordítása" },
  sw_rate: { en: "Rate now", hu: "Árfolyam most" },
  sw_impact: { en: "Price impact", hu: "Árhatás" },
  sw_min: { en: "You get at least ({pct} slippage)", hu: "Legalább ennyit kapsz ({pct} csúszással)" },
  sw_fee: { en: "Fee (0.3%)", hu: "Díj (0,3%)" },
  sw_proto: { en: "of which the operator's (1/{n})", hu: "ebből az üzemeltetőé (1/{n})" },
  sw_bigimpact: {
    en: "Big price impact: the pool is small for this swap. See on the curve how far the point slides.",
    hu: "Nagy árhatás: a pool kicsi ehhez a cseréhez. Nézd meg a görbén, meddig csúszik a pont.",
  },
  slippage: { en: "Slippage limit", hu: "Csúszáskorlát" },
  ack: { en: "I understand that this pool is not listed{copy}.", hu: "Értem, hogy ez a pool nem listázott{copy}." },
  ack_copy: { en: ", and one of its tokens is a name copy", hu: ", és az egyik token névmásolat" },
  b_empty: { en: "The pool is empty, add liquidity first", hu: "A pool üres, előbb likviditás kell" },
  b_amount: { en: "Enter an amount", hu: "Adj meg egy mennyiséget" },
  b_nobal: { en: "Not enough {sym}", hu: "Nincs elég {sym}" },
  b_small: { en: "Amount too small", hu: "Túl kicsi a mennyiség" },
  b_ack: { en: "Tick the warning first", hu: "Előbb jelöld be a figyelmeztetést" },
  b_approve: { en: "{step} · Approve {sym}", hu: "{step} · {sym} engedélyezése" },
  b_swap: { en: "2/2 · Swap", hu: "2/2 · Csere" },
  sw_how_h: { en: "Where does the price come from?", hu: "Honnan jön az ár?" },
  sw_how_p: {
    en: "There is no price table: the price is the ratio of the two reserves. If you put in {A} and take out {B}, the pool holds more {A}, so {A} gets cheaper. The bigger the swap compared with the pool, the farther the point slides along the curve: that is the price impact. The slippage limit is the smallest amount you accept. If someone else swaps in the meantime and you would get less, the transaction reverts.",
    hu: "Nincs árfolyamtábla: az ár a két tartalék aránya. Ha {A}-t teszel be és {B}-t veszel ki, a poolban több lesz a {A}, ezért olcsóbb lesz. Minél nagyobb a csere a poolhoz képest, annál messzebb csúszik a pont a görbén: ez az árhatás. A csúszáskorlát a legkisebb elfogadott mennyiség. Ha közben más cserél, és kevesebbet kapnál, a tranzakció visszafordul.",
  },

  // Add
  ad_ratio_empty: {
    en: "The pool is empty: the ratio of the two amounts sets the starting price. You fill in both fields.",
    hu: "A pool üres: a két mennyiség aránya adja meg a kezdő árat. Mindkét mezőt te írod.",
  },
  ad_ratio: {
    en: "Always half and half in value: the pool only takes the current ratio (1 {A} = {price} {B}). You type one field, the page fills in the other.",
    hu: "Értékben mindig fele-fele: a pool csak a mostani arányban fogad (1 {A} = {price} {B}). Az egyik mezőt írod, a másikat az oldal számolja.",
  },
  ad_lp: { en: "LP tokens you get", hu: "Kapott LP-token" },
  ad_share: { en: "Your share", hu: "Részesedésed" },
  ad_min: { en: "At least ({pct} slippage)", hu: "Legalább ({pct} csúszással)" },
  ad_start: { en: "Starting price", hu: "Kezdő ár" },
  ad_step_approve: { en: "Approve {sym} for the pool", hu: "{sym} engedélyezése a poolnak" },
  ad_step_add: { en: "Add liquidity", hu: "Likviditás hozzáadása" },
  b_small_dep: { en: "Deposit too small", hu: "Túl kicsi a betét" },
  b_add: { en: "3/3 · Add liquidity", hu: "3/3 · Likviditás hozzáadása" },

  // Remove
  rm_connect: { en: "Connect a wallet to see your share.", hu: "Csatlakoztass tárcát, és látod a részedet." },
  rm_none: { en: "You have no LP share in this pool.", hu: "Ebben a poolban nincs LP-részed." },
  rm_have: { en: "Your LP share", hu: "LP-részed" },
  rm_all: { en: "All", hu: "Mind" },
  rm_aria: { en: "Share to withdraw", hu: "Kivétel aránya" },
  rm_lp: { en: "LP tokens returned", hu: "Visszaadott LP-token" },
  rm_get: { en: "You get: {sym}", hu: "Kapsz: {sym}" },
  rm_note: {
    en: "No approval needed: the pool is the LP token itself, the withdrawal burns your share directly.",
    hu: "Nem kell engedélyezés: a pool maga az LP-token, a kivétel közvetlenül a te részedet égeti el.",
  },
  b_small_rm: { en: "Withdrawal too small", hu: "Túl kicsi a kivétel" },
  b_remove: { en: "Remove liquidity", hu: "Likviditás kivétele" },

  // Positions
  pos_list_p: {
    en: "Pools where your wallet holds LP tokens. The page reads the LP balance of every pool, there is nothing to import.",
    hu: "Azok a poolok, amelyekben a tárcádnak LP-tokenje van. Az oldal minden pool LP-egyenlegét kiolvassa, ehhez nem kell semmit felvinni.",
  },
  pos_connect: { en: "Connect a wallet to see your positions.", hu: "Csatlakoztass tárcát a pozícióidhoz." },
  pos_empty: { en: "You have no LP share in any pool yet.", hu: "Még nincs LP-részed egyik poolban sem." },
  pos_see: { en: "Browse pools", hu: "Poolok megnézése" },
  pos_lp: { en: "LP tokens", hu: "LP-token" },
  pos_sh: { en: "Share", hu: "Részesedés" },
  pos_in: { en: "Inside", hu: "Benne" },
  pos_open: { en: "Open →", hu: "Megnyitás →" },

  // Operations
  adm_p: {
    en: "Decisions of the pool registry (owner: {reg}) and the factory (owner: {fac}). The menu item only shows for the owner, but the contracts check the permission: for anyone else the same transaction fails.",
    hu: "A poolregiszter (tulajdonosa: {reg}) és a gyár (tulajdonosa: {fac}) döntései. A menüpont csak a tulajdonosnak látszik, de a jogosultságot a szerződések ellenőrzik: másnak ugyanez a tranzakció hibával állna le.",
  },
  adm_not_owner_h: { en: "The connected wallet is not the owner", hu: "Nem a tulajdonos tárcája van csatlakoztatva" },
  adm_not_owner_p: {
    en: "The buttons work, but the contracts refuse every decision (OwnableUnauthorizedAccount, NotFactoryOwner). The dry run shows this before the wallet opens.",
    hu: "A gombok működnek, de a szerződések minden döntést visszautasítanak (OwnableUnauthorizedAccount, NotFactoryOwner). Ezt a próbahívás a tárca megnyitása előtt megmutatja.",
  },
  adm_requests: { en: "Listing requests", hu: "Listázási kérelmek" },
  adm_requested: { en: "requested by {who}, {when}", hu: "kérte: {who}, {when}" },
  adm_approve: { en: "Approve", hu: "Jóváhagyás" },
  adm_reject: { en: "Reject", hu: "Elutasítás" },
  adm_no_req: { en: "No pending requests.", hu: "Nincs függő kérelem." },
  adm_listed: { en: "Listed pools", hu: "Listázott poolok" },
  adm_delist: { en: "Delist", hu: "Levétel" },
  adm_no_listed: { en: "No listed pools.", hu: "Nincs listázott pool." },
  adm_fee_h: { en: "Protocol fee", hu: "Protokolldíj" },
  adm_fee_p: {
    en: "One setting in the factory, for every pool at once. The trader gets the same amount; the difference comes out of the LPs' share.",
    hu: "Egy beállítás a gyárban, minden poolra egyszerre érvényes. A cserélő ugyanannyit kap, a különbség az LP-k részéből megy le.",
  },
  adm_fee_off: { en: "Off", hu: "Ki" },
  adm_lps: { en: "LPs: {pct}", hu: "LP-k: {pct}" },
  adm_set_now: { en: "Set now", hu: "Most beállítva" },
  adm_op_share: { en: "Operator's part of the 0.3% fee", hu: "A 0,3%-os díjból az üzemeltetőé" },
  adm_set_btn: { en: "Set · setProtocolFeeDivisor({n})", hu: "Beállítás · setProtocolFeeDivisor({n})" },
  adm_fees_h: { en: "Accrued protocol fee", hu: "Felgyűlt protokolldíj" },
  adm_collect: { en: "Collect", hu: "Felvétel" },
  adm_no_fees: { en: "No fee to collect.", hu: "Nincs felvehető díj." },
  adm_fees_note: {
    en: "The fee goes to the connected wallet. Not even the factory owner can touch the reserves.",
    hu: "A felvett díj a csatlakoztatott tárcába megy. A tartalékhoz a gyár tulajdonosa sem nyúlhat.",
  },
  tn_copy: { en: "{sym}: name copy. The listed {sym} is at {listed}, this one is {addr}.", hu: "{sym}: névmásolat. A listázott {sym} címe {listed}, ez {addr}." },
  tn_unlisted: { en: "{sym}: not a listed token ({addr})", hu: "{sym}: nem listázott token ({addr})" },

  // Reason window
  rs_reject_h: { en: "Reject request", hu: "Kérelem elutasítása" },
  rs_delist_h: { en: "Delist", hu: "Levétel a listáról" },
  rs_reject_p: {
    en: "The reason lives only in the ListingRejected event; the contract does not store it. The requester cannot ask again, but you can still list the pool later.",
    hu: "Az indok csak a ListingRejected eseményben marad meg, a szerződés nem tárolja. A kérő ezután nem kérheti újra, de te később még listázhatod.",
  },
  rs_delist_p: {
    en: "The pool and its liquidity stay, it only leaves the list. The reason lives in the PoolDelisted event. After delisting, the pool can be requested again.",
    hu: "A pool és benne a likviditás megmarad, csak a listából kerül ki. Az indok a PoolDelisted eseményben marad meg. Levétel után a pool újra kérhető.",
  },
  rs_reason: { en: "Reason", hu: "Indok" },
  rs_default_copy: { en: "name copy", hu: "névmásolat" },
  rs_reject_btn: { en: "Reject · rejectListing", hu: "Elutasítás · rejectListing" },
  rs_delist_btn: { en: "Delist · delist", hu: "Levétel · delist" },
  cancel: { en: "Cancel", hu: "Mégse" },
  rs_need: {
    en: "Write a reason: it only lives in the event, and later it shows why you decided this way.",
    hu: "Írj indokot: csak az eseményben marad meg, később ebből látszik, miért döntöttél így.",
  },

  // "Not on the list" window
  pr_h: { en: "We found a pool that is not on the list", hu: "Találtunk egy poolt, ami nincs a listán" },
  pr_p: { en: "Your wallet ({who}) has an LP share in this pool, but the operator has not listed it.", hu: "A tárcádnak ({who}) LP-része van ebben a poolban, de az üzemeltető nem listázta." },
  pr_copy: {
    en: "One of the tokens is a name copy: its name matches a listed token, its address does not. The operator would probably reject it.",
    hu: "Az egyik token névmásolat: a neve egyezik egy listázott tokenével, a címe nem. Az üzemeltető valószínűleg elutasítaná.",
  },
  pr_request: { en: "Send a listing request", hu: "Listázási kérelem küldése" },
  pr_request_s: { en: "· a transaction, the operator decides", hu: "· tranzakció, az üzemeltető dönt" },
  pr_local: { en: "Show it only for me", hu: "Csak nálam jelenjen meg" },
  pr_local_s: { en: "· this wallet, this browser", hu: "· ennél a tárcánál, ebben a böngészőben" },
  pr_later: { en: "Not now", hu: "Most nem" },

  // New pool window
  np_h: { en: "Create a new pool", hu: "Új pool létrehozása" },
  np_p: {
    en: "Anyone can open a pool in the factory, no permission needed. Getting listed is a separate request; the operator decides.",
    hu: "Bárki nyithat poolt a gyárban, engedély nélkül. A listára kerüléshez külön kérelem kell, arról az üzemeltető dönt.",
  },
  np_a: { en: "First token address", hu: "Első token címe" },
  np_b: { en: "Second token address", hu: "Második token címe" },
  np_enter: { en: "Enter the two token addresses.", hu: "Add meg a két token címét." },
  np_same: { en: "The two addresses are the same.", hu: "A két cím ugyanaz." },
  np_checking: { en: "Checking on chain…", hu: "Ellenőrzés a láncon…" },
  np_note: {
    en: "The pool starts empty: the first deposit's ratio sets the starting price. You can request listing after the first deposit, because the registry only takes requests from LPs.",
    hu: "A pool üresen indul: az első betét aránya adja meg a kezdő árat. Listázást az első betét után kérhetsz, mert a regiszter csak LP-tartótól fogad kérelmet.",
  },
  np_btn: { en: "Create pool", hu: "Pool létrehozása" },
  np_bad_token: { en: "Does not answer as an ERC-20 token (no symbol or decimals).", hu: "Nem válaszol ERC-20 tokenként (nincs symbol vagy decimals)." },
  np_listed_tok: { en: "listed token", hu: "listázott token" },
  np_copy_tok: { en: "name copy", hu: "névmásolat" },
  np_copy_note: { en: "The listed {sym} is at {addr}; this is a different token.", hu: "A listázott {sym} címe {addr}, ez egy másik token." },
  np_unlisted_tok: { en: "unlisted token", hu: "nem listázott token" },
  np_decimals: { en: "{n} decimals", hu: "{n} tizedesjegy" },
  np_exists: { en: "Is there such a pool already?", hu: "Ilyen pool már van?" },
  np_yes: { en: "yes, {addr}", hu: "igen, {addr}" },
  np_open: { en: "open", hu: "megnyitás" },
  np_no: { en: "no", hu: "nincs" },
  np_future: { en: "The pool's future address (CREATE2)", hu: "A pool leendő címe (CREATE2)" },
  np_order: { en: "token0 / token1 (by address)", hu: "token0 / token1 (cím szerint)" },

  // Transactions
  busy: { en: "Wait for the previous transaction first.", hu: "Előbb várd meg az előző tranzakciót." },
  lb_approve: { en: "{step}: allowance of {amount} {sym} for the pool", hu: "{step}: engedély {amount} {sym}-re a poolnak" },
  dn_approve: {
    en: "Allowance done: the pool can take exactly {amount} {sym} from you. On to the next step.",
    hu: "Az engedély kész: a pool pontosan {amount} {sym}-t vonhat le tőled. Jöhet a következő lépés.",
  },
  lb_swap: { en: "2/2: swap {amount} {sym}, at least {min} {out}", hu: "2/2: {amount} {sym} cseréje, legalább {min} {out}" },
  dn_swap: { en: "Done: {in} {sym} → {out} {osym} (protocol fee: {fee} {sym}).", hu: "Kész: {in} {sym} → {out} {osym} (protokolldíj: {fee} {sym})." },
  lb_add: { en: "3/3: deposit {a} {A} + {b} {B}", hu: "3/3: {a} {A} + {b} {B} betétele" },
  dn_add: { en: "Done: {a} {A} + {b} {B} deposited, {lp} TGLP received.", hu: "Kész: {a} {A} + {b} {B} betéve, {lp} TGLP érkezett." },
  lb_remove: { en: "withdraw {lp} TGLP", hu: "{lp} TGLP kivétele" },
  dn_remove: { en: "Done: {a} {A} + {b} {B} came back for {lp} TGLP.", hu: "Kész: {lp} TGLP-ért {a} {A} + {b} {B} jött vissza." },
  lb_request: { en: "Listing request", hu: "Listázási kérelem" },
  dn_request: {
    en: "Done: the request is on chain. The operator decides; until then the pool shows under “Pending review”.",
    hu: "Kész: a kérelem a láncon van. Az üzemeltető dönt róla, addig a pool a „Döntésre vár” szűrővel látszik.",
  },
  dn_local: {
    en: "From now on the pool is in your list. This lives only for this wallet in this browser; the chain does not know about it.",
    hu: "A pool mostantól nálad a listában van. Ez csak ennél a tárcánál, ebben a böngészőben él, a lánc nem tud róla.",
  },
  lb_create: { en: "Create pool", hu: "Pool létrehozása" },
  dn_create: {
    en: "Done: the pool is at {addr}. Now add the first liquidity: its ratio sets the starting price.",
    hu: "Kész: a pool címe {addr}. Most tedd be az első likviditást: az aránya adja a kezdő árat.",
  },
  lb_approve_listing: { en: "Approve listing", hu: "Jóváhagyás" },
  dn_approve_listing: { en: "Done: the pool is listed and shows for everyone.", hu: "Kész: a pool listázott, mostantól mindenkinél a listában van." },
  lb_reject: { en: "Reject request", hu: "Elutasítás" },
  lb_delist: { en: "Delist", hu: "Levétel" },
  dn_reject: { en: "Done: request rejected, reason: {reason}.", hu: "Kész: a kérelem elutasítva, indok: {reason}." },
  dn_delist: { en: "Done: pool delisted, reason: {reason}.", hu: "Kész: a pool levéve a listáról, indok: {reason}." },
  dn_div: { en: "Done: the protocol fee is now {what}, in every pool at once.", hu: "Kész: a protokolldíj mostantól {what}, minden poolban azonnal." },
  lb_collect: { en: "Collect protocol fee", hu: "Protokolldíj felvétele" },
  dn_collect: { en: "Done: {a} {A} + {b} {B} protocol fee arrived in your wallet.", hu: "Kész: {a} {A} + {b} {B} protokolldíj érkezett a tárcádba." },

  // Contract errors in plain words. {…} values come from errorFormats below.
  hint_AmountBelowMinimum: {
    en: "you would get only {actual} {token}, less than your minimum of {minimum} {token}. The price moved: try again or allow more slippage",
    hu: "csak {actual} {token} jönne, kevesebb a megadott legalább {minimum} {token}-nél. Az ár elmozdult: próbáld újra, vagy engedj nagyobb csúszást",
  },
  hint_InsufficientLiquidity: { en: "the pool is empty or too small for this", hu: "a pool üres, vagy ehhez túl kicsi" },
  hint_InsufficientLiquidityMinted: { en: "the deposit is too small to mint any LP tokens", hu: "a betét túl kicsi, egy LP-egység sem jár érte" },
  hint_InsufficientLiquidityBurned: { en: "the withdrawal is too small to return any tokens", hu: "a kivétel túl kicsi, egy token sem jár érte" },
  hint_ZeroAmount: { en: "the amount is zero", hu: "a mennyiség nulla" },
  hint_InvalidToken: { en: "{token} is not one of this pool's tokens", hu: "a {token} nem ennek a poolnak a tokenje" },
  hint_NotFactoryOwner: { en: "only the factory owner can collect the protocol fee", hu: "a protokolldíjat csak a gyár tulajdonosa veheti fel" },
  hint_IdenticalTokens: { en: "the two token addresses are the same", hu: "a két tokencím ugyanaz" },
  hint_ZeroAddress: { en: "an address is missing (zero address)", hu: "hiányzik egy cím (nulla cím)" },
  hint_PoolExists: { en: "this pair already has a pool: {pool}", hu: "ehhez a párhoz már van pool: {pool}" },
  hint_InvalidProtocolFeeDivisor: { en: "{divisor} is not allowed: use 0 (off) or 4–10", hu: "a {divisor} nem megengedett: 0 (kikapcsolva) vagy 4–10 lehet" },
  hint_NotFactoryPool: { en: "{pool} is not a pool of the factory", hu: "a {pool} nem a gyár poolja" },
  hint_NotLiquidityProvider: { en: "only an LP of this pool can request listing", hu: "listázást csak a pool LP-tartója kérhet" },
  hint_InvalidStatus: { en: "not possible while the pool is {status}", hu: "a pool mostani állapotában ({status}) ez nem lehetséges" },
};

const MULTICALL = "0xcA11bde05977b3631167028862bE2a173976CA11"; // the same address on every chain (on anvil: copied)
const MINIMUM_LIQUIDITY = 1000n; // LP units locked at the DEAD address on the first deposit
const DAY = 24 * 3600;
const LP = { decimals: 18 }; // the LP token (TGLP) for formatting

// Our own wallets get a name instead of a long address. The deployer (gardener) comes from the deployment file.
const DEMO_WALLETS = {
  "0x2C0dD12049d7ec7aA71Df4E4E3C47b9aF97719b9": "demo-1",
  "0xcF1790E29659A6b2e6f5648c6559b72D3E70B968": "demo-2",
};
const OTHER_COLORS = ["var(--t-o1)", "var(--t-o2)", "var(--t-o3)"];

// Listing states, in the order of PoolRegistry.Status.
const STATUS = ["none", "pending", "listed", "rejected"];

// Only what the page uses. Errors are listed so ethers can decode them by name; the pool also returns its
// tokens' errors (the transfers run inside it), so those are there too.
const ERC20_ERRORS = [
  "error ERC20InsufficientBalance(address sender, uint256 balance, uint256 needed)",
  "error ERC20InsufficientAllowance(address spender, uint256 allowance, uint256 needed)",
  "error ERC20InvalidReceiver(address receiver)",
];
const POOL_EVENTS = [
  "event LiquidityAdded(address indexed provider, uint256 amount0, uint256 amount1, uint256 liquidity)",
  "event LiquidityRemoved(address indexed provider, uint256 amount0, uint256 amount1, uint256 liquidity)",
  "event Swapped(address indexed trader, address indexed tokenIn, uint256 amountIn, uint256 amountOut, uint256 protocolFee)",
  "event Sync(uint256 reserve0, uint256 reserve1)",
  "event ProtocolFeesCollected(address indexed to, uint256 amount0, uint256 amount1)",
];
// From the launcher only which quote token a launched pool started with.
const LAUNCHER_EVENTS = [
  "event Launched(uint256 indexed id, address indexed creator, address indexed token, address quoteToken, address pool, uint256 supply, uint256 creatorAmount, uint256 quoteAmount, uint256 firstBuyIn, uint256 firstBuyOut, uint64 unlockAt)",
];
const FACTORY_EVENTS = [
  "event PoolCreated(address indexed token0, address indexed token1, address pool, uint256 poolCount)",
  "event ProtocolFeeDivisorChanged(uint8 oldDivisor, uint8 newDivisor)",
];
const REGISTRY_EVENTS = [
  "event ListingRequested(address indexed pool, address indexed requester)",
  "event ListingApproved(address indexed pool)",
  "event ListingRejected(address indexed pool, string reason)",
  "event PoolDelisted(address indexed pool, string reason)",
];
const FACTORY_ABI = [
  "function owner() view returns (address)",
  "function protocolFeeDivisor() view returns (uint8)",
  "function allPoolsLength() view returns (uint256)",
  "function allPools(uint256 index) view returns (address)",
  "function getPool(address tokenA, address tokenB) view returns (address)",
  "function createPool(address tokenA, address tokenB) returns (address pool)",
  "function setProtocolFeeDivisor(uint8 divisor)",
  ...FACTORY_EVENTS,
  "error IdenticalTokens()",
  "error ZeroAddress()",
  "error PoolExists(address pool)",
  "error InvalidProtocolFeeDivisor(uint8 divisor)",
  "error OwnableUnauthorizedAccount(address account)",
];
const PAIR_ABI = [
  "function token0() view returns (address)",
  "function token1() view returns (address)",
  "function getReserves() view returns (uint256, uint256)",
  "function totalSupply() view returns (uint256)",
  "function balanceOf(address account) view returns (uint256)",
  "function protocolFees0() view returns (uint256)",
  "function protocolFees1() view returns (uint256)",
  "function addLiquidity(uint256 amount0Desired, uint256 amount1Desired, uint256 amount0Min, uint256 amount1Min) returns (uint256 amount0, uint256 amount1, uint256 liquidity)",
  "function removeLiquidity(uint256 liquidity, uint256 amount0Min, uint256 amount1Min) returns (uint256 amount0, uint256 amount1)",
  "function swap(address tokenIn, uint256 amountIn, uint256 amountOutMin) returns (uint256 amountOut)",
  "function collectProtocolFees(address to) returns (uint256 amount0, uint256 amount1)",
  ...POOL_EVENTS,
  "error InvalidToken(address token)",
  "error ZeroAmount()",
  "error InsufficientLiquidity()",
  "error InsufficientLiquidityMinted()",
  "error InsufficientLiquidityBurned()",
  "error AmountBelowMinimum(address token, uint256 minimum, uint256 actual)",
  "error NotFactoryOwner(address caller)",
  ...ERC20_ERRORS,
];
const REGISTRY_ABI = [
  "function owner() view returns (address)",
  "function listings(address pool) view returns (uint8 status, address requester, uint64 updatedAt)",
  "function requestListing(address pool)",
  "function approveListing(address pool)",
  "function rejectListing(address pool, string reason)",
  "function delist(address pool, string reason)",
  ...REGISTRY_EVENTS,
  "error ZeroAddress()",
  "error NotFactoryPool(address pool)",
  "error NotLiquidityProvider(address pool, address caller)",
  "error InvalidStatus(address pool, uint8 status)",
  "error OwnableUnauthorizedAccount(address account)",
];
const TOKEN_ABI = [
  "function symbol() view returns (string)",
  "function name() view returns (string)",
  "function decimals() view returns (uint8)",
  "function balanceOf(address account) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 value) returns (bool)",
  "function transfer(address to, uint256 value) returns (bool)", // only for a dry run: could you pay the pool?
  ...ERC20_ERRORS,
];
const MULTICALL_ABI = [
  "function aggregate3((address target, bool allowFailure, bytes callData)[] calls) payable returns ((bool success, bytes returnData)[] returnData)",
];

const factoryI = new ethers.Interface(FACTORY_ABI);
const pairI = new ethers.Interface(PAIR_ABI);
const registryI = new ethers.Interface(REGISTRY_ABI);
const tokenI = new ethers.Interface(TOKEN_ABI);
// All events in one interface, so a single eth_getLogs can fetch and decode them.
const eventsI = new ethers.Interface([...POOL_EVENTS, ...FACTORY_EVENTS, ...REGISTRY_EVENTS, ...LAUNCHER_EVENTS]);
const multicall = new ethers.Contract(MULTICALL, MULTICALL_ABI, provider);

let D = null; // the deployment file: contract addresses and the start block

// The page state. `data` is the last load (see load); the rest are the choices on the screen.
const state = {
  account: null,
  data: null,
  view: "pools", poolAddr: null, filter: "listed",
  tab: "swap", chartTab: "curve", priceInv: false,
  swapDir: 0, swapIn: "", slipBps: 50, ack: false, addA: "", addB: "", rmPct: 50,
  divDraft: null, // the protocol fee divisor picked in the operations view, until it is set
  newPool: null,
};

// Pools added with "Show it only for me": kept per wallet in this browser only; the chain does not know them.
let imports = new Set();
const importsKey = () => `tg-lp-only-mine:${CHAIN.id}:${state.account}`;
function loadImports() {
  if (!state.account) return new Set();
  try {
    return new Set(JSON.parse(localStorage.getItem(importsKey())) ?? []);
  } catch {
    return new Set(); // storage can throw in a private window
  }
}

// ---------- Helpers ----------

// The launcher and the curve hold the LP tokens of their pools, so they show up as providers and requesters too.
function nameOf(address) {
  const names = { [D.deployer]: "gardener", [D.launcher]: "TokenLauncher", [D.curve]: "BondingCurve", ...DEMO_WALLETS };
  return names[address] ?? short(address);
}
const walletLabel = (address) => (address === state.account ? `${nameOf(address)} (${t("you")})` : nameOf(address));
const fmtT = (wei, token) => fmt(toNum(wei, token.decimals));
const pct = (n) => (n === null || !isFinite(n) ? "–" : (n * 100).toLocaleString(locale(), { maximumFractionDigits: Math.abs(n) < 0.01 ? 3 : 2 }) + "%");
// A quoted reason from the chain, escaped, with the language's own quotation marks.
const quote = (text) => (getLang() === "hu" ? `„${esc(text)}”` : `“${esc(text)}”`);

function ago(time) {
  if (!time) return "";
  const s = Math.max(0, Date.now() / 1000 - time);
  if (s < 60) return t("ago_now");
  if (s < 3600) return t("ago_min", { n: Math.floor(s / 60) });
  if (s < DAY) return t("ago_hour", { n: Math.floor(s / 3600) });
  if (s < 2 * DAY) return t("ago_yesterday");
  return t("ago_day", { n: Math.floor(s / DAY) });
}

// An amount typed with a comma or a dot. Not a number, zero, or too many decimals: null.
function parseAmount(text, decimals) {
  const clean = String(text).replace(/\s/g, "").replace(",", ".");
  if (!/^\d*\.?\d*$/.test(clean) || clean === "" || clean === ".") return null;
  try {
    const value = ethers.parseUnits(clean, decimals);
    return value > 0n ? value : null;
  } catch {
    return null;
  }
}
// The exact value (for an input field or a "done" message), with the language's decimal mark.
function exact(wei, decimals) {
  const text = ethers.formatUnits(wei, decimals).replace(/\.0$/, "");
  return getLang() === "hu" ? text.replace(".", ",") : text;
}

const minOf = (amount) => (amount * (10000n - BigInt(state.slipBps))) / 10000n; // the slippage limit

// Integer square root, rounded down, like OpenZeppelin's Math.sqrt on the first deposit.
function sqrt(n) {
  if (n < 2n) return n;
  let x = n;
  let y = (x + 1n) / 2n;
  while (y < x) {
    x = y;
    y = (x + n / x) / 2n;
  }
  return x;
}

const tok = (address) => state.data.tokens.get(address);
const P = () => state.data.pools.find((p) => p.address === state.poolAddr);
const contract = (address, abi) => new ethers.Contract(address, abi, provider);

// Error arguments in readable form for the hint texts (see errorText in common.js).
const errToken = (address) => state.data?.tokens.get(address);
Object.assign(errorFormats, {
  AmountBelowMinimum: ([token, minimum, actual]) => {
    const tk = errToken(token) ?? { rawSymbol: short(token), decimals: 18 };
    return { token: tk.rawSymbol, minimum: fmtT(minimum, tk), actual: fmtT(actual, tk) };
  },
  InvalidToken: ([token]) => ({ token: errToken(token)?.rawSymbol ?? short(token) }),
  PoolExists: ([pool]) => ({ pool: short(pool) }),
  NotFactoryPool: ([pool]) => ({ pool: short(pool) }),
  InvalidStatus: ([, status]) => ({ status: t(`st_${STATUS[Number(status)]}`) }),
  InvalidProtocolFeeDivisor: ([divisor]) => ({ divisor: String(divisor) }),
});

// ---------- Reading the chain ----------

// Many reads in one eth_call. One failing call (say, an odd token's symbol) does not spoil the others: it
// comes back as null. A call to an address without code "succeeds" with empty data; that is null too.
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

// What you put in, from your own LiquidityAdded/Removed events. A withdrawal lowers it in proportion to the LP share.
// (LP token transfers are not followed: whoever received LP tokens gets no comparison.)
function depositOf(p, account, A, B) {
  let lp = 0, d0 = 0, d1 = 0;
  for (const e of p.events) {
    if ((e.name !== "LiquidityAdded" && e.name !== "LiquidityRemoved") || e.args.provider !== account) continue;
    const liquidity = Number(e.args.liquidity);
    if (e.name === "LiquidityAdded") {
      d0 += Number(e.args.amount0);
      d1 += Number(e.args.amount1);
      lp += liquidity;
    } else if (lp > 0) {
      const keep = Math.max(0, 1 - liquidity / lp);
      d0 *= keep;
      d1 *= keep;
      lp -= liquidity;
    }
  }
  if (lp <= 0) return null;
  const [da, db] = p.flip ? [d1, d0] : [d0, d1];
  return { a: da / 10 ** A.decimals, b: db / 10 ** B.decimals };
}

// The whole state, read again: four eth_calls (Multicall3) and one eth_getLogs.
async function load(account) {
  const owner = account ?? ethers.ZeroAddress; // without a wallet the zero address's balances (0) keep the code simple
  const [factoryOwner, divisor, count, registryOwner] = await readMany([
    [D.factory, factoryI, "owner"],
    [D.factory, factoryI, "protocolFeeDivisor"],
    [D.factory, factoryI, "allPoolsLength"],
    [D.registry, registryI, "owner"],
  ]);
  if (count === null) throw new Error(t("err_factory"));
  const addresses = await readMany(Array.from({ length: Number(count) }, (_, i) => [D.factory, factoryI, "allPools", [i]]));

  const POOL_READS = ["token0", "token1", "getReserves", "totalSupply", "protocolFees0", "protocolFees1"];
  const step = POOL_READS.length + 2;
  const [poolResults, logs] = await Promise.all([
    readMany(addresses.flatMap((a) => [
      ...POOL_READS.map((fn) => [a, pairI, fn]),
      [D.registry, registryI, "listings", [a]],
      [a, pairI, "balanceOf", [owner]],
    ])),
    getLogs([D.factory, D.registry, D.launcher, ...addresses]),
  ]);
  const launchQuote = new Map(logs.filter((e) => e.name === "Launched").map((e) => [e.args.pool, e.args.quoteToken]));

  // The second token (B) is the price unit: in a launched pool the quote token picked at launch,
  // otherwise the first of POLLEN, NECTAR that is in the pool. If neither is, the pool's order stays.
  const quoteOrder = [D.pollen, D.nectar];
  const pools = addresses.map((address, i) => {
    const [token0, token1, [r0, r1], supply, fees0, fees1, listing, lp] = poolResults.slice(i * step, (i + 1) * step);
    const quote = launchQuote.get(address) ?? quoteOrder.find((q) => q === token0 || q === token1);
    const flip = quote === token0;
    return {
      address, token0, token1, r0, r1, supply, fees0, fees1, lp, flip,
      a: flip ? token1 : token0, b: flip ? token0 : token1,
      ra: flip ? r1 : r0, rb: flip ? r0 : r1,
      status: STATUS[Number(listing.status)], requester: listing.requester,
      events: [],
    };
  });

  const tokenAddresses = [...new Set(pools.flatMap((p) => [p.token0, p.token1]))];
  const tokenResults = await readMany([
    ...tokenAddresses.flatMap((a) => [[a, tokenI, "symbol"], [a, tokenI, "name"], [a, tokenI, "decimals"], [a, tokenI, "balanceOf", [owner]]]),
    ...pools.flatMap((p) => [[p.token0, tokenI, "allowance", [owner, p.address]], [p.token1, tokenI, "allowance", [owner, p.address]]]),
  ]);
  const tokens = new Map();
  tokenAddresses.forEach((address, i) => {
    const [symbol, name, decimals, balance] = tokenResults.slice(i * 4, i * 4 + 4);
    const raw = symbol ?? "?";
    tokens.set(address, {
      address, rawSymbol: raw, symbol: esc(raw), initials: esc(raw.slice(0, 4)), name: esc(name ?? raw),
      decimals: Number(decimals ?? 18), balance: balance ?? 0n,
    });
  });
  const offset = tokenAddresses.length * 4;
  pools.forEach((p, i) => {
    const [allowance0, allowance1] = tokenResults.slice(offset + i * 2, offset + i * 2 + 2);
    p.allowance = { [p.token0]: allowance0 ?? 0n, [p.token1]: allowance1 ?? 0n };
  });

  // Events to their pools: a pool's own events by its address, the factory's and the registry's by the pool argument.
  const byAddress = new Map(pools.map((p) => [p.address, p]));
  for (const e of logs) {
    if (e.name === "Launched") continue; // only needed for the quote token
    const owned = e.name === "PoolCreated" || e.name.startsWith("Listing") || e.name === "PoolDelisted";
    byAddress.get(owned ? e.args.pool : e.address)?.events.push(e);
  }

  const now = Date.now() / 1000;
  for (const p of pools) {
    const A = tokens.get(p.a), B = tokens.get(p.b);
    p.raN = toNum(p.ra, A.decimals);
    p.rbN = toNum(p.rb, B.decimals);
    p.price = p.raN > 0 && p.rbN > 0 ? p.rbN / p.raN : null; // 1 A costs this much B
    const priceOf = (x0, x1) => {
      const [xa, xb] = p.flip ? [x1, x0] : [x0, x1];
      const na = toNum(xa, A.decimals), nb = toNum(xb, B.decimals);
      return na > 0 && nb > 0 ? nb / na : null;
    };
    p.history = p.events.filter((e) => e.name === "Sync").map((e) => ({ t: e.time, v: priceOf(e.args.reserve0, e.args.reserve1) }));
    // 24-hour volume in B: the input when B went in, the output when A went in.
    p.vol24 = 0;
    for (const e of p.events) {
      if (e.name !== "Swapped" || e.time < now - DAY) continue;
      p.vol24 += toNum(e.args.tokenIn === p.b ? e.args.amountIn : e.args.amountOut, B.decimals);
    }
    p.requestedAt = p.events.findLast((e) => e.name === "ListingRequested")?.time ?? null;
    p.decision = p.events.findLast((e) => e.name === "ListingRejected" || e.name === "PoolDelisted") ?? null;
    p.deposit = account ? depositOf(p, account, A, B) : null;
  }

  // Name copy: the token's symbol is the same as a token of a listed pool, but the address differs.
  const listedBySymbol = new Map();
  for (const p of pools.filter((p) => p.status === "listed")) {
    for (const tk of [tokens.get(p.a), tokens.get(p.b)]) {
      const key = tk.rawSymbol.trim().toUpperCase();
      if (!listedBySymbol.has(key)) listedBySymbol.set(key, []);
      if (!listedBySymbol.get(key).includes(tk.address)) listedBySymbol.get(key).push(tk.address);
    }
  }
  const ownColors = { [D.pollen]: "var(--t-pollen)", [D.nectar]: "var(--t-nectar)" };
  for (const tk of tokens.values()) {
    const same = listedBySymbol.get(tk.rawSymbol.trim().toUpperCase());
    tk.listed = !!same?.includes(tk.address);
    tk.copyOf = same && !tk.listed ? same[0] : null;
    tk.own = !!ownColors[tk.address];
    tk.color = tk.copyOf ? "var(--t-fake)" : ownColors[tk.address] ?? otherColor(tk.address);
  }
  for (const p of pools) p.copy = !!(tokens.get(p.a).copyOf || tokens.get(p.b).copyOf);

  return { pools, tokens, listedBySymbol, factoryOwner, registryOwner, divisor: Number(divisor ?? 0) };
}

const otherColor = (address) => OTHER_COLORS[parseInt(address.slice(-2), 16) % OTHER_COLORS.length];

// ---------- Math (the same formula and rounding as GardenPair) ----------

function amountOut(amountIn, reserveIn, reserveOut) {
  if (amountIn === 0n || reserveIn === 0n || reserveOut === 0n) return 0n;
  const withFee = amountIn * 997n;
  return (withFee * reserveOut) / (reserveIn * 1000n + withFee);
}
const protocolFee = (amountIn) => (state.data.divisor ? (amountIn * 3n) / 1000n / BigInt(state.data.divisor) : 0n);

const swapSides = (p) => (state.swapDir === 0 ? [tok(p.a), tok(p.b)] : [tok(p.b), tok(p.a)]);

function swapCalc(p, amountIn) {
  const [rIn, rOut] = state.swapDir === 0 ? [p.ra, p.rb] : [p.rb, p.ra];
  const [tin] = swapSides(p);
  const out = amountOut(amountIn, rIn, rOut);
  const proto = protocolFee(amountIn);
  const inN = toNum(amountIn, tin.decimals), rInN = toNum(rIn, tin.decimals);
  return {
    out, proto, fee: (amountIn * 3n) / 1000n, min: minOf(out),
    impact: (inN * 0.997) / (rInN + inN * 0.997), // how much worse the average price is than the current one (fee aside)
    after: state.swapDir === 0 ? [p.ra + amountIn - proto, p.rb - out] : [p.ra - out, p.rb + amountIn - proto],
  };
}

// A deposit: the pool's quoteAddLiquidity in token0/token1 order, then the LP tokens, as in addLiquidity.
function addCalc(p, amountA, amountB) {
  const [d0, d1] = p.flip ? [amountB, amountA] : [amountA, amountB];
  let a0, a1;
  if (p.r0 === 0n && p.r1 === 0n) {
    [a0, a1] = [d0, d1]; // empty pool: the first deposit's ratio sets the price
  } else if (p.r0 === 0n || p.r1 === 0n) {
    return null;
  } else {
    const optimal1 = (d0 * p.r1) / p.r0;
    [a0, a1] = optimal1 <= d1 ? [d0, optimal1] : [(d1 * p.r0) / p.r1, d1];
  }
  let lp;
  if (p.supply === 0n) {
    const root = sqrt(a0 * a1);
    lp = root > MINIMUM_LIQUIDITY ? root - MINIMUM_LIQUIDITY : 0n;
  } else {
    const l0 = (a0 * p.supply) / p.r0, l1 = (a1 * p.supply) / p.r1;
    lp = l0 < l1 ? l0 : l1;
  }
  const [a, b] = p.flip ? [a1, a0] : [a0, a1];
  const supplyAfter = p.supply + lp + (p.supply === 0n ? MINIMUM_LIQUIDITY : 0n);
  return { a, b, lp, minA: minOf(a), minB: minOf(b), share: supplyAfter > 0n ? Number(p.lp + lp) / Number(supplyAfter) : 0 };
}
function currentAdd(p) {
  const a = parseAmount(state.addA, tok(p.a).decimals), b = parseAmount(state.addB, tok(p.b).decimals);
  return a && b ? addCalc(p, a, b) : null;
}

function removeCalc(p) {
  const lp = state.rmPct === 100 ? p.lp : (p.lp * BigInt(state.rmPct)) / 100n;
  const x0 = p.supply > 0n ? (lp * p.r0) / p.supply : 0n, x1 = p.supply > 0n ? (lp * p.r1) / p.supply : 0n;
  const [a, b] = p.flip ? [x1, x0] : [x0, x1];
  return { lp, a, b, minA: minOf(a), minB: minOf(b) };
}

// ---------- Pieces ----------

const av = (tk, s = 28) => `<span class="av" style="--c:${tk.color};--s:${s}px">${tk.initials}</span>`;
const pairAv = (p, s = 30) => `<span class="pair">${av(tok(p.a), s)}${av(tok(p.b), s)}</span>`;
const pill = (tk) => `<span class="tpill">${av(tk, 24)}${tk.symbol}</span>`;
const badge = (cls, text) => `<span class="badge ${cls}">${text}</span>`;
const kv = (k, v, cls = "", sub = false) => `<div class="${sub ? "sub" : ""}"><span class="k">${k}</span><span class="v ${cls}">${v}</span></div>`;
const pairName = (p) => `${tok(p.a).symbol} / ${tok(p.b).symbol}`;
const connectBtn = () => `<button class="btn btn-primary" data-action="connect">${t("connect")}</button>`;
const explorerChip = (address) =>
  `<a class="chip mono" href="${CHAIN.explorer}/address/${address}" target="_blank" rel="noopener">${short(address)} ↗</a>`;

const visibleInListed = (p) => p.status === "listed" || imports.has(p.address);
const lpShareOfFee = () => (state.data.divisor ? 1 - 1 / state.data.divisor : 1);
const fee24 = (p) => p.vol24 * 0.003;
// Annualized yield from the 24-hour fees. Meaningless when the pool only holds the locked LP units (dust).
const apr = (p) => (p.supply > MINIMUM_LIQUIDITY && p.rbN > 0 ? (fee24(p) * lpShareOfFee() * 365) / (2 * p.rbN) : null);

function badges(p) {
  let s = "";
  if (p.status === "listed") s += badge("good", t("b_listed"));
  else if (p.status === "pending") s += badge("info", t("b_pending"));
  else if (p.status === "rejected") s += badge("bad", t("b_rejected"));
  else s += badge("warn", t("b_unlisted"));
  if (p.status !== "listed" && imports.has(p.address)) s += badge("neutral", t("b_mine"));
  if (p.copy) s += badge("bad", t("b_copy"));
  return `<span class="badges">${s}</span>`;
}

// ---------- Charts ----------

function niceStep(range, count) {
  const raw = range / count, mag = 10 ** Math.floor(Math.log10(raw)), n = raw / mag;
  return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * mag;
}
const axisFmt = (v) => (v >= 1000 ? Math.round(v).toLocaleString(locale()) : v > 0 && v < 1e-6 ? v.toExponential(1) : fmt(v));

// The point on the curve after the typed operation (reserves in whole tokens), or null.
function preview() {
  const p = P(), A = tok(p.a), B = tok(p.b);
  if (state.tab === "swap") {
    const amount = parseAmount(state.swapIn, swapSides(p)[0].decimals);
    if (!amount || p.ra === 0n || p.rb === 0n) return null;
    const c = swapCalc(p, amount);
    return c.out === 0n ? null : { kind: "swap", pt: [toNum(c.after[0], A.decimals), toNum(c.after[1], B.decimals)] };
  }
  if (state.tab === "add") {
    const c = currentAdd(p);
    return !c || c.lp === 0n ? null : { kind: "add", pt: [p.raN + toNum(c.a, A.decimals), p.rbN + toNum(c.b, B.decimals)] };
  }
  if (!state.account || p.lp === 0n) return null;
  const c = removeCalc(p);
  return { kind: "remove", pt: [p.raN - toNum(c.a, A.decimals), p.rbN - toNum(c.b, B.decimals)] };
}

function curveSvg(p, prev) {
  const W = 640, H = 340, L = 66, R = 22, T = 30, B = 42;
  const ta = tok(p.a), tb = tok(p.b);
  const [x0, y0] = [p.raN, p.rbN], k = x0 * y0, empty = k === 0;
  const xs = empty ? [] : [x0];
  let k2 = null;
  if (prev) {
    xs.push(prev.pt[0]);
    if (prev.kind !== "swap") k2 = prev.pt[0] * prev.pt[1];
  }
  const xMax = Math.max(...xs) * 2.0;
  // If the pool only holds dust (a few wei), the curve after a deposit is orders of magnitude bigger: the dust stays at the origin.
  const xLo = Math.max(Math.min(...xs) * 0.42, xMax * 0.01);
  const yMax = Math.max(k, k2 || 0) / xLo;
  const sx = (x) => L + (x / xMax) * (W - L - R), sy = (y) => T + (1 - y / yMax) * (H - T - B);
  const path = (kk, from, to) => {
    let d = "";
    const n = 90;
    for (let i = 0; i <= n; i++) {
      const x = from * Math.pow(to / from, i / n);
      d += (i ? "L" : "M") + sx(x).toFixed(1) + " " + sy(kk / x).toFixed(1);
    }
    return d;
  };
  let g = "";
  const stx = niceStep(xMax, 5), sty = niceStep(yMax, 5);
  // The tolerance is relative: next to dust (1e-15) an absolute 1e-12 would draw thousands of ticks.
  for (let v = 0; v <= xMax * (1 + 1e-9); v += stx) {
    const X = sx(v);
    g += `<line class="c-grid" x1="${X}" x2="${X}" y1="${T}" y2="${H - B}"/><text class="c-tick" x="${X}" y="${H - B + 16}" text-anchor="middle">${axisFmt(v)}</text>`;
  }
  for (let v = 0; v <= yMax * (1 + 1e-9); v += sty) {
    const Y = sy(v);
    g += `<line class="c-grid" x1="${L}" x2="${W - R}" y1="${Y}" y2="${Y}"/><text class="c-tick" x="${L - 8}" y="${Y + 4}" text-anchor="end">${axisFmt(v)}</text>`;
  }
  g += `<text class="c-axis" x="${L}" y="${T - 12}">${t("c_y", { sym: tb.symbol })}</text>`;
  g += `<text class="c-axis" x="${W - R}" y="${H - 6}" text-anchor="end">${t("c_x", { sym: ta.symbol })}</text>`;
  if (!empty) g += `<path class="c-curve" d="${path(k, xLo, xMax)}"/>`;

  const X0 = sx(x0), Y0 = sy(y0);
  let over = "", curBelow = false;
  const label = (X, Y, t1, t2, below) => {
    const right = X > W * 0.66, dx = right ? -14 : 14, anchor = right ? "end" : "start", dy = below ? 26 : -12;
    return `<text class="c-lbl" x="${X + dx}" y="${Y + dy}" text-anchor="${anchor}">${t1}</text><text class="c-sub" x="${X + dx}" y="${Y + dy + 15}" text-anchor="${anchor}">${t2}</text>`;
  };
  const pr = (x, y) => `1 ${ta.symbol} = ${fmt(y / x)} ${tb.symbol}`;
  if (prev) {
    const [x1, y1] = prev.pt, X1 = sx(x1), Y1 = sy(y1);
    if (prev.kind === "swap") {
      g += `<path class="c-move" d="${path(k, Math.min(x0, x1), Math.max(x0, x1))}"/>`;
    } else {
      const [rx, ry] = empty ? [x1, y1] : [x0, y0];
      const far = Math.max(x0, x1) * 1.35;
      g += `<line class="c-ray" x1="${sx(0)}" y1="${sy(0)}" x2="${sx(far)}" y2="${sy((far * ry) / rx)}"/>`;
      if (k2 > 0) g += `<path class="c-curve2" d="${path(k2, xLo, xMax)}"/>`;
    }
    // When the two points are close, the upper point's label goes above, the lower one's below.
    const close = !empty && Math.abs(Y1 - Y0) < 60 && Math.abs(X1 - X0) < 170;
    curBelow = close && Y1 < Y0;
    over += `<circle class="c-dot2" cx="${X1}" cy="${Y1}" r="6"/>` + label(X1, Y1, t(`c_after_${prev.kind}`), x1 > 0 && y1 > 0 ? pr(x1, y1) : t("c_empty"), close && !curBelow);
  }
  if (!empty) {
    g += `<line class="c-guide" x1="${X0}" x2="${X0}" y1="${Y0}" y2="${H - B}"/><line class="c-guide" x1="${L}" x2="${X0}" y1="${Y0}" y2="${Y0}"/>`;
    g += `<circle class="c-dot" cx="${X0}" cy="${Y0}" r="7"/>` + label(X0, Y0, t("c_now"), pr(x0, y0), curBelow);
  }
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${t("ch_curve")}">${g}${over}</svg>`;
}

// The price over the last 24 hours, as steps: it does not change between two Sync events.
function histSvg(p) {
  const W = 640, H = 300, L = 66, R = 22, T = 20, B = 36;
  const now = Date.now() / 1000, t0 = now - DAY;
  const points = p.history.filter((h) => h.v !== null && h.t !== null);
  const before = points.filter((h) => h.t <= t0).at(-1);
  const series = [...(before ? [{ t: t0, v: before.v }] : []), ...points.filter((h) => h.t > t0)];
  if (series.length === 0) return `<div class="empty"><p>${t("h_empty")}</p></div>`;
  const d = series.map((s) => ({ t: s.t, v: state.priceInv ? 1 / s.v : s.v }));
  let mn = Math.min(...d.map((x) => x.v)), mx = Math.max(...d.map((x) => x.v));
  const pad = (mx - mn) * 0.18 || mx * 0.05;
  mn -= pad;
  mx += pad;
  const sx = (time) => L + ((time - t0) / DAY) * (W - L - R), sy = (v) => T + (1 - (v - mn) / (mx - mn)) * (H - T - B);
  let g = "";
  const st = niceStep(mx - mn, 4);
  for (let v = Math.ceil(mn / st) * st; v <= mx; v += st) {
    const Y = sy(v);
    g += `<line class="c-grid" x1="${L}" x2="${W - R}" y1="${Y}" y2="${Y}"/><text class="c-tick" x="${L - 8}" y="${Y + 4}" text-anchor="end">${axisFmt(v)}</text>`;
  }
  [0, 6, 12, 18, 24].forEach((h) => {
    const text = h === 24 ? t("c_now") : t("ago_hour", { n: 24 - h });
    g += `<text class="c-tick" x="${sx(t0 + h * 3600)}" y="${H - B + 18}" text-anchor="${h === 0 ? "start" : h === 24 ? "end" : "middle"}">${text}</text>`;
  });
  let line = `M${sx(d[0].t).toFixed(1)} ${sy(d[0].v).toFixed(1)}`;
  for (const x of d.slice(1)) line += `H${sx(x.t).toFixed(1)}V${sy(x.v).toFixed(1)}`;
  line += `H${sx(now).toFixed(1)}`;
  g += `<path class="c-area" d="${line}V${H - B}H${sx(d[0].t).toFixed(1)}Z"/><path class="c-line" d="${line}"/>`;
  g += `<circle class="c-dot" cx="${sx(now)}" cy="${sy(d.at(-1).v)}" r="6"/>`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${t("ch_hist")}">${g}</svg>`;
}

function drawChart() {
  const p = P(), el = $("#chart");
  if (!el) return;
  const cap = $("#chart-caption"), leg = $("#legend"), A = tok(p.a), B = tok(p.b);
  if (state.chartTab === "hist") {
    el.innerHTML = histSvg(p);
    const [u, q] = state.priceInv ? [B, A] : [A, B];
    cap.innerHTML = t("cap_hist", { u: u.symbol, q: q.symbol });
    leg.hidden = true;
    return;
  }
  const prev = preview();
  leg.hidden = false;
  if (p.raN === 0 && !prev) {
    el.innerHTML = `<div class="empty"><p>${t("c_pool_empty")}</p></div>`;
    leg.innerHTML = "";
    cap.textContent = t("cap_empty");
    return;
  }
  el.innerHTML = curveSvg(p, prev);
  leg.innerHTML = (p.raN > 0 ? `<span><i class="l-now"></i>${t("c_now")}</span>` : "") + (prev ? (prev.kind === "swap"
    ? `<span><i class="l-next"></i>${t("c_after_swap")}</span><span><i class="l-move"></i>${t("lg_move")}</span>`
    : `<span><i class="l-next"></i>${t(`c_after_${prev.kind}`)}</span><span><i class="l-k2"></i>${t("lg_k2")}</span>`) : "");
  cap.textContent = t(prev ? `cap_${prev.kind}` : "cap_idle");
}

// ---------- Views ----------

function subnavHtml() {
  const link = (v, key) => `<a href="#${v}" class="${state.view === v || (v === "pools" && state.view === "pool") ? "active" : ""}">${t(key)}</a>`;
  return `<nav class="subnav">${link("pools", "v_pools")}${link("positions", "v_positions")}${isOwner() ? link("admin", "v_admin") : ""}</nav>`;
}

function poolsHtml() {
  const { pools, divisor } = state.data;
  let list = pools.filter(visibleInListed);
  if (state.filter === "pending") list = pools.filter((p) => p.status === "pending");
  if (state.filter === "all") list = pools;
  if (state.filter === "mine") list = state.account ? pools.filter((p) => p.lp > 0n) : [];
  const hidden = pools.length - pools.filter(visibleInListed).length;
  const rows = list.map((p) => {
    const A = tok(p.a), B = tok(p.b);
    return `
    <button class="prow" data-action="open-pool" data-id="${p.address}">
      <span class="c-pair">${pairAv(p)}<span><strong>${pairName(p)}</strong><small class="mono">${short(p.address)}</small></span></span>
      <span data-label="${t("col_status")}">${badges(p)}</span>
      <span class="c-res" data-label="${t("col_reserves")}"><span>${fmt(p.raN)} ${A.symbol}</span><span>${fmt(p.rbN)} ${B.symbol}</span></span>
      <span data-label="${t("col_price")}">${fmt(p.price)} <small>${B.symbol} / ${A.symbol}</small></span>
      <span data-label="${t("col_vol")}">${fmt(p.vol24)} <small>${B.symbol}</small></span>
      <span class="c-apr" data-label="${t("col_apr")}">${pct(apr(p))}</span>
    </button>`;
  }).join("");
  const empty = state.filter === "mine" && !state.account
    ? `<div class="empty"><p>${t("connect_mine")}</p>${connectBtn()}</div>`
    : `<div class="empty"><p>${t("no_pool")}</p></div>`;
  const seg = (f) => `<button data-action="filter" data-f="${f}" class="${state.filter === f ? "active" : ""}">${t(`f_${f}`)}</button>`;
  return `
  <div class="phead">
    <div><h1>${t("v_pools")}</h1><p>${t("pools_p", { factory: addrLink(D.factory), registry: addrLink(D.registry) })}</p></div>
    <div class="cta" style="margin:0">
      <div class="seg">${seg("listed")}${seg("pending")}${seg("all")}${seg("mine")}</div>
      <button class="btn btn-primary" data-action="new-pool">${t("new_pool_btn")}</button>
    </div>
  </div>
  <div class="strip">
    <div class="card"><small>${t("s_pools")}</small><b>${pools.length}</b></div>
    <div class="card"><small>${t("s_listed")}</small><b>${pools.filter((p) => p.status === "listed").length}</b></div>
    <div class="card"><small>${t("s_pending")}</small><b>${pools.filter((p) => p.status === "pending").length}</b></div>
    <div class="card"><small>${t("s_fee")}</small><b>${divisor ? t("fee_share", { n: divisor }) : t("fee_off")}</b></div>
  </div>
  <div class="card ptable">
    <div class="prow head"><span>${t("col_pair")}</span><span>${t("col_status")}</span><span>${t("col_reserves")}</span><span>${t("col_price")}</span><span>${t("col_vol")}</span><span>${t("col_apr")}</span></div>
    ${list.length ? rows : empty}
  </div>
  ${state.filter === "listed" && hidden ? `<p class="hidden-note">${t("hidden_note", { n: hidden })} <button class="link" data-action="filter" data-f="all">${t("show_all")}</button></p>` : ""}
  <div class="flow">
    <div class="card"><span class="n">1</span><b>${t("flow1_h")}</b><p>${t("flow1_p")}</p></div>
    <div class="card"><span class="n">2</span><b>${t("flow2_h")}</b><p>${t("flow2_p")}</p></div>
    <div class="card"><span class="n">3</span><b>${t("flow3_h")}</b><p>${t("flow3_p")}</p></div>
  </div>`;
}

function bannerHtml(p) {
  if (p.status === "listed") return "";
  const reason = p.decision ? quote(p.decision.args.reason) : "";
  const reqBtn = state.account && p.lp > 0n && p.status === "none"
    ? `<div class="b-actions"><button class="btn btn-sm" data-action="request" data-id="${p.address}">${t("bn_request_btn")}</button></div>` : "";
  const who = p.requester ? esc(walletLabel(p.requester)) : "";
  const statusLine = p.status === "pending" ? t("bn_pending_line", { who, when: ago(p.requestedAt) })
    : p.status === "rejected" ? t("bn_rejected_line", { reason }) : "";
  const banner = (cls, icon, head, body) => `<div class="banner ${cls} dbanner"><span class="b-ic">${icon}</span><div><strong>${head}</strong>${body}</div></div>`;
  if (p.copy) {
    const tk = tok(p.a).copyOf ? tok(p.a) : tok(p.b);
    return banner("bad", "!", t("bn_copy_h"),
      t("bn_copy_p", { sym: tk.symbol, addr: addrLink(tk.address, tk.address), listed: addrLink(tk.copyOf, tk.copyOf) }) + statusLine + reqBtn);
  }
  if (p.status === "pending") return banner("info", "i", t("bn_pending_h"), t("bn_pending_p", { who, when: ago(p.requestedAt) }));
  if (p.status === "rejected") return banner("warn", "!", t("bn_rejected_h"), t("bn_rejected_p", { reason }));
  const delisted = p.decision?.name === "PoolDelisted" ? t("bn_delisted", { reason }) : "";
  return banner("warn", "!", t("bn_unlisted_h"), t("bn_unlisted_p", { delisted }) + reqBtn);
}

function positionCard(p) {
  if (!state.account || p.lp === 0n) return "";
  const A = tok(p.a), B = tok(p.b);
  const share = Number(p.lp) / Number(p.supply), ua = p.raN * share, ub = p.rbN * share;
  let cmp = "";
  if (p.deposit && p.price !== null) {
    const now = ua * p.price + ub, hold = p.deposit.a * p.price + p.deposit.b, diff = now / hold - 1;
    cmp = `<div class="pos-cmp">
      <div><small>${t("pos_hold")}</small><b>${fmt(hold)} ${B.symbol}</b></div>
      <div><small>${t("pos_now")}</small><b>${fmt(now)} ${B.symbol}</b></div>
      <div><small>${t("pos_diff")}</small><b class="${diff >= 0 ? "good" : "bad"}">${diff >= 0 ? "+" : "−"}${pct(Math.abs(diff))}</b></div></div>
      <p class="muted small-p">${t("pos_note", { A: A.symbol, B: B.symbol, a: fmt(p.deposit.a), b: fmt(p.deposit.b) })}</p>`;
  }
  return `<section class="card pad"><h2>${t("pos_h")}</h2>
    <div class="pos-main">${pairAv(p, 34)}<div><b>${fmtT(p.lp, LP)} TGLP</b><small>${t("pos_share", { pct: pct(share) })}</small></div>
    <div class="pos-und"><span>${fmt(ua)} ${A.symbol}</span><span>${fmt(ub)} ${B.symbol}</span></div></div>${cmp}</section>`;
}

const ICON = { swap: "⇄", add: "+", remove: "−", collect: "◎", create: "★", request: "?", list: "✓", reject: "×", delist: "↓" };

// One event for the list: [kind, who, what] (HTML), or null.
function activity(p, e) {
  const A = tok(p.a), B = tok(p.b);
  const both = (x0, x1) => {
    const [a, b] = p.flip ? [x1, x0] : [x0, x1];
    return `${fmtT(a, A)} ${A.symbol} + ${fmtT(b, B)} ${B.symbol}`;
  };
  const who = (address) => esc(walletLabel(address));
  switch (e.name) {
    case "Swapped": {
      const tin = tok(e.args.tokenIn), tout = tin === A ? B : A;
      return ["swap", who(e.args.trader), `${fmtT(e.args.amountIn, tin)} ${tin.symbol} → ${fmtT(e.args.amountOut, tout)} ${tout.symbol}`];
    }
    case "LiquidityAdded": return ["add", who(e.args.provider), both(e.args.amount0, e.args.amount1)];
    case "LiquidityRemoved": return ["remove", who(e.args.provider), both(e.args.amount0, e.args.amount1)];
    case "ProtocolFeesCollected": return ["collect", who(e.args.to), both(e.args.amount0, e.args.amount1)];
    case "PoolCreated": return ["create", t("who_factory"), ""];
    case "ListingRequested": return ["request", who(e.args.requester), ""];
    case "ListingApproved": return ["list", t("who_operator"), ""];
    case "ListingRejected": return ["reject", t("who_operator"), t("reason_is", { reason: quote(e.args.reason) })];
    case "PoolDelisted": return ["delist", t("who_operator"), t("reason_is", { reason: quote(e.args.reason) })];
    default: return null; // Sync is only for the price history
  }
}

function actCard(p) {
  const items = p.events.map((e) => [e, activity(p, e)]).filter(([, a]) => a).reverse().slice(0, 8).map(([e, [kind, who, text]]) =>
    `<li><span class="act-ic ${kind}">${ICON[kind]}</span><span><b>${t(`k_${kind}`)}</b> · ${who}<small>${text}</small></span>` +
    `${txLink(e.tx, ago(e.time) || t("tx_view"))}</li>`).join("");
  return `<section class="card pad"><h2>${t("act_h")}</h2>${items ? `<ul class="act">${items}</ul>` : `<p class="muted">${t("act_none")}</p>`}</section>`;
}

function detailHtml() {
  const p = P(), A = tok(p.a), B = tok(p.b);
  const [u, q] = state.priceInv ? [B, A] : [A, B];
  const pv = p.price === null ? null : state.priceInv ? 1 / p.price : p.price;
  const seg = (c, key) => `<button data-action="chart" data-c="${c}" class="${state.chartTab === c ? "active" : ""}">${t(key)}</button>`;
  const tab = (tb) => `<button data-action="tab" data-t="${tb}" class="${state.tab === tb ? "active" : ""}">${t(`tab_${tb}`)}</button>`;
  return `
  <a class="btn btn-ghost back" href="#pools">${t("back")}</a>
  <div class="card dhead">
    <div class="dh-left">${pairAv(p, 44)}<div><h1>${pairName(p)}</h1>
      <div class="chips"><span class="chip">${t("fee_chip")}</span>${explorerChip(p.address)}${badges(p)}</div></div></div>
    <div class="dh-price"><div class="big">${fmt(pv)} <span>${q.symbol}</span></div>
      <button class="link" data-action="flip-price">${t("price_of", { sym: u.symbol })}</button></div>
    <div class="dh-stats">
      <div class="stat"><small>${t("st_liq")}</small><b>${fmt(2 * p.rbN)} ${B.symbol}</b><small>${t("st_value", { sym: B.symbol })}</small></div>
      <div class="stat"><small>${t("col_vol")}</small><b>${fmt(p.vol24)} ${B.symbol}</b></div>
      <div class="stat"><small>${t("st_fee")}</small><b>${fmt(fee24(p))} ${B.symbol}</b><small>${state.data.divisor ? t("st_lp_part", { pct: pct(lpShareOfFee()) }) : t("st_all_lp")}</small></div>
      <div class="stat"><small>${t("col_apr")}</small><b class="good">${pct(apr(p))}</b><small>${t("st_annual")}</small></div>
    </div>
  </div>
  ${bannerHtml(p)}
  <div class="dgrid">
    <div class="col">
      <section class="card pad">
        <div class="card-head">
          <div class="seg">${seg("curve", "ch_curve")}${seg("hist", "ch_hist")}</div>
          <span class="chip">${t("full_range")}</span>
        </div>
        <div class="chart-wrap" id="chart"></div>
        <div class="legend" id="legend"></div>
        <p class="chart-caption" id="chart-caption"></p>
        <details class="explain"><summary>${t("why_range_h")}</summary><p>${t("why_range_p")}</p></details>
      </section>
      ${positionCard(p)}
      ${actCard(p)}
    </div>
    <section class="card panel">
      <div class="ptabs">${tab("swap")}${tab("add")}${tab("remove")}</div>
      <div class="pbody" id="panel-body"></div>
    </section>
  </div>`;
}

const slipSeg = () => `<div class="seg">${[10, 50, 100].map((v) =>
  `<button data-action="slip" data-v="${v}" class="${state.slipBps === v ? "active" : ""}">${pct(v / 10000)}</button>`).join("")}</div>`;

// The panel's main button: label, its action, disabled or not. The label is already escaped text.
function setBtn(btn, label, action, disabled = false) {
  btn.innerHTML = label;
  btn.disabled = disabled;
  if (action) btn.dataset.action = action;
  else delete btn.dataset.action;
}
const balanceText = (tk) => (state.account ? fmtT(tk.balance, tk) : "–");

function swapHtml(p) {
  const [tin, tout] = swapSides(p);
  const maxBtn = state.account ? ` · <button class="link" data-action="max-swap">Max</button>` : "";
  return `
  <div class="abox"><div class="abox-top"><span>${t("sw_sell")}</span><span>${t("balance", { n: balanceText(tin) })}${maxBtn}</span></div>
    <div class="abox-main"><input id="swap-in" inputmode="decimal" autocomplete="off" placeholder="0" value="${esc(state.swapIn)}">${pill(tin)}</div></div>
  <button class="flipbtn" data-action="flip-swap" aria-label="${t("flip_aria")}">⇅</button>
  <div class="abox"><div class="abox-top"><span>${t("sw_get")}</span><span>${t("balance", { n: balanceText(tout) })}</span></div>
    <div class="abox-main"><output id="swap-out">0</output>${pill(tout)}</div></div>
  <div class="kv" id="swap-kv"></div>
  <div id="swap-warn"></div>
  <div class="slip"><span class="muted">${t("slippage")}</span>${slipSeg()}</div>
  ${p.status !== "listed" ? `<label class="ack"><input type="checkbox" id="ack" ${state.ack ? "checked" : ""}><span>${t("ack", { copy: p.copy ? t("ack_copy") : "" })}</span></label>` : ""}
  <button class="btn btn-primary btn-block" id="swap-btn"></button>
  <details class="explain"><summary>${t("sw_how_h")}</summary><p>${t("sw_how_p", { A: tok(p.a).symbol, B: tok(p.b).symbol })}</p></details>`;
}

function updateSwap() {
  const p = P(), [tin, tout] = swapSides(p), A = tok(p.a), B = tok(p.b);
  const amount = parseAmount(state.swapIn, tin.decimals);
  const c = amount ? swapCalc(p, amount) : null;
  $("#swap-out").textContent = c ? fmtT(c.out, tout) : "0";
  const rate = p.price === null ? "–" : state.swapDir === 0 ? `1 ${A.symbol} = ${fmt(p.price)} ${B.symbol}` : `1 ${B.symbol} = ${fmt(1 / p.price)} ${A.symbol}`;
  const divisor = state.data.divisor;
  $("#swap-kv").innerHTML =
    kv(t("sw_rate"), rate) +
    kv(t("sw_impact"), c ? "−" + pct(c.impact) : "–", c && c.impact > 0.05 ? "bad" : c && c.impact > 0.01 ? "warn" : "") +
    kv(t("sw_min", { pct: pct(state.slipBps / 10000) }), c ? `${fmtT(c.min, tout)} ${tout.symbol}` : "–") +
    kv(t("sw_fee"), c ? `${fmtT(c.fee, tin)} ${tin.symbol}` : "–") +
    (divisor ? kv(t("sw_proto", { n: divisor }), c ? `${fmtT(c.proto, tin)} ${tin.symbol}` : "–", "muted", true) : "");
  $("#swap-warn").innerHTML = c && c.impact > 0.05 ? `<p class="warnline">${t("sw_bigimpact")}</p>` : "";
  const btn = $("#swap-btn");
  if (!state.account) setBtn(btn, t("connect"), "connect");
  else if (!onRightChain()) setBtn(btn, t("switch_net"), "switch-net");
  else if (p.ra === 0n || p.rb === 0n) setBtn(btn, t("b_empty"), null, true);
  else if (!amount) setBtn(btn, t("b_amount"), null, true);
  else if (amount > tin.balance) setBtn(btn, t("b_nobal", { sym: tin.symbol }), null, true);
  else if (c.out === 0n) setBtn(btn, t("b_small"), null, true);
  else if (p.status !== "listed" && !state.ack) setBtn(btn, t("b_ack"), null, true);
  else if (p.allowance[tin.address] < amount) setBtn(btn, t("b_approve", { step: "1/2", sym: tin.symbol }), "approve-swap");
  else setBtn(btn, t("b_swap"), "do-swap");
  drawChart();
}

function addHtml(p) {
  const A = tok(p.a), B = tok(p.b), empty = p.r0 === 0n && p.r1 === 0n;
  const maxBtn = state.account ? ` · <button class="link" data-action="max-add">Max</button>` : "";
  return `
  <div class="abox"><div class="abox-top"><span>${A.name}</span><span>${t("balance", { n: balanceText(A) })}${maxBtn}</span></div>
    <div class="abox-main"><input id="add-a" inputmode="decimal" autocomplete="off" placeholder="0" value="${esc(state.addA)}">${pill(A)}</div></div>
  <div class="plus">+</div>
  <div class="abox"><div class="abox-top"><span>${B.name}</span><span>${t("balance", { n: balanceText(B) })}</span></div>
    <div class="abox-main"><input id="add-b" inputmode="decimal" autocomplete="off" placeholder="0" value="${esc(state.addB)}">${pill(B)}</div></div>
  <div class="ratio">
    <div class="ratio-lbl"><span>${A.symbol} <b>50%</b></span><span><b>50%</b> ${B.symbol}</span></div>
    <div class="ratio-bar"><span style="--c:${A.color}"></span><span style="--c:${B.color}"></span></div>
    <p class="muted small-p">${empty ? t("ad_ratio_empty") : t("ad_ratio", { A: A.symbol, B: B.symbol, price: fmt(p.price) })}</p>
  </div>
  <div class="kv" id="add-kv"></div>
  <ol class="steps" id="add-steps"></ol>
  <button class="btn btn-primary btn-block" id="add-btn"></button>`;
}

function updateAdd(src) {
  const p = P(), A = tok(p.a), B = tok(p.b);
  const empty = p.r0 === 0n && p.r1 === 0n;
  // In a non-empty pool the other field follows the current ratio, rounded down like the pool does.
  if (!empty && src === "a") {
    const a = parseAmount(state.addA, A.decimals);
    state.addB = a && p.ra > 0n ? exact((a * p.rb) / p.ra, B.decimals) : "";
    $("#add-b").value = state.addB;
  }
  if (!empty && src === "b") {
    const b = parseAmount(state.addB, B.decimals);
    state.addA = b && p.rb > 0n ? exact((b * p.ra) / p.rb, A.decimals) : "";
    $("#add-a").value = state.addA;
  }
  const c = currentAdd(p);
  const myShare = p.supply > 0n ? Number(p.lp) / Number(p.supply) : 0;
  $("#add-kv").innerHTML =
    kv(t("ad_lp"), c ? `${fmtT(c.lp, LP)} TGLP` : "–") +
    kv(t("ad_share"), c ? `${pct(myShare)} → ${pct(c.share)}` : pct(myShare)) +
    kv(t("ad_min", { pct: pct(state.slipBps / 10000) }), c ? `${fmtT(c.minA, A)} ${A.symbol} + ${fmtT(c.minB, B)} ${B.symbol}` : "–") +
    (empty && c ? kv(t("ad_start"), `1 ${A.symbol} = ${fmt(toNum(c.b, B.decimals) / toNum(c.a, A.decimals))} ${B.symbol}`) : "");
  const okA = c && p.allowance[p.a] >= c.a, okB = c && p.allowance[p.b] >= c.b;
  const steps = [[t("ad_step_approve", { sym: A.symbol }), okA], [t("ad_step_approve", { sym: B.symbol }), okB], [t("ad_step_add"), false]];
  let nowSet = false;
  $("#add-steps").innerHTML = steps.map(([text, done], i) => {
    let cls = done ? "done" : "";
    if (!done && !nowSet && c && state.account) {
      cls = "now";
      nowSet = true;
    }
    return `<li data-n="${i + 1}" class="${cls}">${text}</li>`;
  }).join("");
  const btn = $("#add-btn");
  if (!state.account) setBtn(btn, t("connect"), "connect");
  else if (!onRightChain()) setBtn(btn, t("switch_net"), "switch-net");
  else if (!c) setBtn(btn, t("b_amount"), null, true);
  else if (c.lp === 0n) setBtn(btn, t("b_small_dep"), null, true);
  else if (c.a > A.balance) setBtn(btn, t("b_nobal", { sym: A.symbol }), null, true);
  else if (c.b > B.balance) setBtn(btn, t("b_nobal", { sym: B.symbol }), null, true);
  else if (!okA) {
    setBtn(btn, t("b_approve", { step: "1/3", sym: A.symbol }), "approve-add");
    btn.dataset.k = "a";
  } else if (!okB) {
    setBtn(btn, t("b_approve", { step: "2/3", sym: B.symbol }), "approve-add");
    btn.dataset.k = "b";
  } else setBtn(btn, t("b_add"), "do-add");
  drawChart();
}

function removeHtml(p) {
  if (!state.account) return `<div class="empty"><p>${t("rm_connect")}</p>${connectBtn()}</div>`;
  if (p.lp === 0n) return `<div class="empty"><p>${t("rm_none")}</p><button class="btn" data-action="tab" data-t="add">${t("ad_step_add")}</button></div>`;
  return `
  <div class="rm-have"><span class="muted">${t("rm_have")}</span><b>${fmtT(p.lp, LP)} TGLP</b><span class="muted">${t("pos_share", { pct: pct(Number(p.lp) / Number(p.supply)) })}</span></div>
  <div class="rm-pct" id="rm-pct">${state.rmPct}%</div>
  <input type="range" id="rm-range" min="1" max="100" value="${state.rmPct}" aria-label="${t("rm_aria")}">
  <div class="quick">${[25, 50, 75, 100].map((v) => `<button class="btn btn-sm" data-action="rm-quick" data-v="${v}">${v === 100 ? t("rm_all") : v + "%"}</button>`).join("")}</div>
  <div class="kv" id="rm-kv"></div>
  <p class="pnote">${t("rm_note")}</p>
  <div class="slip"><span class="muted">${t("slippage")}</span>${slipSeg()}</div>
  <button class="btn btn-primary btn-block" id="rm-btn"></button>`;
}

function updateRemove() {
  const p = P();
  if (!state.account || p.lp === 0n) {
    drawChart();
    return;
  }
  const A = tok(p.a), B = tok(p.b), c = removeCalc(p);
  $("#rm-pct").textContent = state.rmPct + "%";
  $("#rm-kv").innerHTML = kv(t("rm_lp"), `${fmtT(c.lp, LP)} TGLP`) +
    kv(t("rm_get", { sym: A.symbol }), fmtT(c.a, A)) + kv(t("rm_get", { sym: B.symbol }), fmtT(c.b, B)) +
    kv(t("ad_min", { pct: pct(state.slipBps / 10000) }), `${fmtT(c.minA, A)} ${A.symbol} + ${fmtT(c.minB, B)} ${B.symbol}`);
  const btn = $("#rm-btn");
  if (!state.account) setBtn(btn, t("connect"), "connect");
  else if (!onRightChain()) setBtn(btn, t("switch_net"), "switch-net");
  else if (c.lp === 0n || c.a === 0n || c.b === 0n) setBtn(btn, t("b_small_rm"), null, true);
  else setBtn(btn, t("b_remove"), "do-remove");
  drawChart();
}

function renderPanel() {
  const p = P(), body = $("#panel-body");
  if (state.tab === "swap") {
    body.innerHTML = swapHtml(p);
    updateSwap();
  } else if (state.tab === "add") {
    body.innerHTML = addHtml(p);
    updateAdd();
  } else {
    body.innerHTML = removeHtml(p);
    updateRemove();
  }
}

function positionsHtml() {
  const head = `<div class="phead"><div><h1>${t("v_positions")}</h1><p>${t("pos_list_p")}</p></div></div>`;
  if (!state.account) return head + `<div class="card empty"><p>${t("pos_connect")}</p>${connectBtn()}</div>`;
  const mine = state.data.pools.filter((p) => p.lp > 0n);
  if (!mine.length) return head + `<div class="card empty"><p>${t("pos_empty")}</p><a class="btn" href="#pools">${t("pos_see")}</a></div>`;
  return head + `<div class="pos-grid">${mine.map((p) => {
    const A = tok(p.a), B = tok(p.b), share = Number(p.lp) / Number(p.supply);
    return `<div class="card pos-card">
      <div class="top">${pairAv(p, 36)}<div><b>${pairName(p)}</b>${badges(p)}</div></div>
      <div class="row"><span class="muted">${t("pos_lp")}</span><b>${fmtT(p.lp, LP)} TGLP</b></div>
      <div class="row"><span class="muted">${t("pos_sh")}</span><b>${pct(share)}</b></div>
      <div class="row"><span class="muted">${t("pos_in")}</span><b>${fmt(p.raN * share)} ${A.symbol} + ${fmt(p.rbN * share)} ${B.symbol}</b></div>
      <div class="btns"><button class="btn btn-sm" data-action="open-pool" data-id="${p.address}" data-t="add">${t("tab_add")}</button><button class="btn btn-sm" data-action="open-pool" data-id="${p.address}" data-t="remove">${t("tab_remove")}</button><button class="btn btn-sm btn-ghost" data-action="open-pool" data-id="${p.address}">${t("pos_open")}</button></div>
    </div>`;
  }).join("")}</div>`;
}

// Whether the connected wallet owns the factory or the registry. It only hides the menu item:
// the contracts check the permission themselves.
const isOwner = () => !!state.data && !!state.account &&
  (state.account === state.data.registryOwner || state.account === state.data.factoryOwner);

// Warnings about a pair's tokens for the decision: a name copy, or a token that is neither listed nor ours.
function tokenNotes(p) {
  return [tok(p.a), tok(p.b)].map((tk) => tk.copyOf
    ? `<div class="tnote bad">${t("tn_copy", { sym: tk.symbol, listed: short(tk.copyOf), addr: short(tk.address) })}</div>`
    : !tk.listed && !tk.own ? `<div class="tnote warn">${t("tn_unlisted", { sym: tk.symbol, addr: short(tk.address) })}</div>` : "").join("");
}

const adminRow = (p, details, actions) => `<div class="arow"><div class="arow-main">${pairAv(p)}<div><b>${pairName(p)}</b> ${p.copy ? badge("bad", t("b_copy")) : ""}
  <small>${addrLink(p.address)} · ${details}</small>${tokenNotes(p)}</div></div><div class="arow-actions">${actions}</div></div>`;

function adminHtml() {
  const { pools, divisor, registryOwner, factoryOwner } = state.data;
  const draft = state.divDraft ?? divisor;
  const lpShare = draft ? 1 - 1 / draft : 1;
  const reserves = (p) => `${fmt(p.raN)} ${tok(p.a).symbol} + ${fmt(p.rbN)} ${tok(p.b).symbol}`;
  const pending = pools.filter((p) => p.status === "pending"), listed = pools.filter((p) => p.status === "listed");
  const withFees = pools.filter((p) => p.fees0 > 0n || p.fees1 > 0n);
  const notice = isOwner() ? "" : `<div class="banner info admin-banner"><span class="b-ic">i</span><div><strong>${t("adm_not_owner_h")}</strong>${t("adm_not_owner_p")}</div></div>`;
  return `
  <div class="phead"><div><h1>${t("v_admin")}</h1><p>${t("adm_p", { reg: esc(nameOf(registryOwner)), fac: esc(nameOf(factoryOwner)) })}</p></div></div>
  ${notice}
  <div class="admin-grid">
    <section class="card pad"><h2>${t("adm_requests")}</h2>
      ${pending.map((p) => adminRow(p, `${t("adm_requested", { who: esc(walletLabel(p.requester)), when: ago(p.requestedAt) })} · ${reserves(p)}`,
        `<button class="btn btn-sm btn-primary" data-action="approve-listing" data-id="${p.address}">${t("adm_approve")}</button>` +
        `<button class="btn btn-sm btn-danger" data-action="reason" data-kind="reject" data-id="${p.address}">${t("adm_reject")}</button>`)).join("")
        || `<p class="muted">${t("adm_no_req")}</p>`}
    </section>
    <section class="card pad"><h2>${t("adm_listed")}</h2>
      ${listed.map((p) => adminRow(p, reserves(p),
        `<button class="btn btn-sm btn-danger" data-action="reason" data-kind="delist" data-id="${p.address}">${t("adm_delist")}</button>`)).join("")
        || `<p class="muted">${t("adm_no_listed")}</p>`}
    </section>
    <section class="card pad"><h2>${t("adm_fee_h")}</h2>
      <p class="muted small-p">${t("adm_fee_p")}</p>
      <div class="seg">${[0, 4, 5, 6, 7, 8, 9, 10].map((v) => `<button data-action="div" data-v="${v}" class="${draft === v ? "active" : ""}">${v ? "1/" + v : t("adm_fee_off")}</button>`).join("")}</div>
      <div class="fee-bar"><span class="lp" style="width:${lpShare * 100}%">${t("adm_lps", { pct: pct(0.003 * lpShare) })}</span>${draft ? `<span class="op" style="width:${(1 - lpShare) * 100}%">${pct(0.003 / draft)}</span>` : ""}</div>
      <div class="kv">${kv(t("adm_set_now"), divisor ? t("fee_share", { n: divisor }) : t("fee_off"))}${kv(t("adm_op_share"), draft ? pct(0.003 / draft) : "0%")}</div>
      <button class="btn btn-primary" data-action="set-div" ${draft === divisor ? "disabled" : ""}>${t("adm_set_btn", { n: draft })}</button>
    </section>
    <section class="card pad"><h2>${t("adm_fees_h")}</h2>
      ${withFees.map((p) => {
        const [fa, fb] = p.flip ? [p.fees1, p.fees0] : [p.fees0, p.fees1];
        return adminRow(p, `${fmtT(fa, tok(p.a))} ${tok(p.a).symbol} + ${fmtT(fb, tok(p.b))} ${tok(p.b).symbol}`,
          `<button class="btn btn-sm" data-action="collect" data-id="${p.address}">${t("adm_collect")}</button>`);
      }).join("") || `<p class="muted">${t("adm_no_fees")}</p>`}
      <p class="muted small-p">${t("adm_fees_note")}</p>
    </section>
  </div>`;
}

// Reject and delist: the reason only lives in the event, so it is asked for first.
function reasonModal(kind, p) {
  const reject = kind === "reject";
  openModal(`<h2>${t(reject ? "rs_reject_h" : "rs_delist_h")}</h2>
    <div class="mini-pool">${pairAv(p, 34)}<div class="grow"><b>${pairName(p)}</b>${badges(p)}<small class="mono">${p.address}</small></div></div>
    <p class="muted">${t(reject ? "rs_reject_p" : "rs_delist_p")}</p>
    <label class="field">${t("rs_reason")}<input id="reason" autocomplete="off" maxlength="200" value="${reject && p.copy ? esc(t("rs_default_copy")) : ""}"></label>
    <div class="actions"><button class="btn btn-primary" data-action="decide" data-kind="${kind}" data-id="${p.address}">${t(reject ? "rs_reject_btn" : "rs_delist_btn")}</button>
      <button class="btn btn-ghost" data-action="close-modal">${t("cancel")}</button></div>`);
  $("#reason").focus();
}

// ---------- Drawing ----------

function render() {
  const main = $("#main");
  if (!state.data) {
    main.innerHTML = `<p class="loading">${t("loading_chain")}</p>`;
    return;
  }
  if (state.view === "pool" && !P()) {
    main.innerHTML = subnavHtml() + `<a class="btn btn-ghost back" href="#pools">${t("back")}</a><div class="card empty"><p>${t("not_a_pool")}</p></div>`;
    return;
  }
  main.innerHTML = subnavHtml() + (state.view === "pool" ? detailHtml() : state.view === "positions" ? positionsHtml()
    : state.view === "admin" ? adminHtml() : poolsHtml());
  if (state.view === "pool") renderPanel();
}

// The view is in the address after # (#pools, #positions, #admin, #pool/0x…), so a reload keeps it.
function applyHash() {
  const [view, arg] = location.hash.slice(1).split("/");
  if (view === "pool" && ethers.isAddress(arg)) {
    const address = ethers.getAddress(arg);
    if (address !== state.poolAddr) {
      state.swapIn = state.addA = state.addB = "";
      state.ack = false;
      state.swapDir = 0;
      state.rmPct = 50;
    }
    state.poolAddr = address;
    state.view = "pool";
  } else {
    state.view = view === "positions" || view === "admin" ? view : "pools";
  }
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
  checkPrompt();
}

// ---------- Transactions ----------

// One parsed event from a receipt (say, the exact output of a swap), or null.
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
      // The chain may have moved on (another swap, say): fresh data, so a retry starts from the current state.
      reload().catch(console.error);
      throw err;
    } finally {
      busy = false;
    }
  };
}

// Before an approval: could you pay the pool (the operation does this transfer too), and would the operation
// itself pass apart from the allowance? So a wrong amount or a too strict limit shows up before the approval.
async function simulateBeforeApprove(token, p, amount, operation) {
  await contract(token.address, TOKEN_ABI).transfer.staticCall(p.address, amount, { from: state.account });
  try {
    await operation();
  } catch (err) {
    if (err.revert?.name !== "ERC20InsufficientAllowance") throw err;
  }
}

async function approve(token, p, amount, step) {
  const receipt = await send(t("lb_approve", { step, amount: fmtT(amount, token), sym: token.rawSymbol }),
    contract(token.address, TOKEN_ABI), "approve", [p.address, amount]);
  await reload();
  toast(esc(t("dn_approve", { amount: exact(amount, token.decimals), sym: token.rawSymbol })), receipt.hash, 12000);
}

// Deposit and withdrawal arguments in token0/token1 order, as the pool expects them.
const addArgs = (p, c) => (p.flip ? [c.b, c.a, c.minB, c.minA] : [c.a, c.b, c.minA, c.minB]);
const removeArgs = (p, c) => (p.flip ? [c.lp, c.minB, c.minA] : [c.lp, c.minA, c.minB]);

// ---------- Modal windows ----------

function openModal(html) {
  $("#modal-root").innerHTML = `<div class="modal-back" data-action="close-modal"><div class="modal" role="dialog" aria-modal="true">${html}</div></div>`;
}
function closeModal() {
  $("#modal-root").innerHTML = "";
}

// "Not now" only holds for this session (sessionStorage), per wallet and pool.
const DISMISS_KEY = "tg-lp-not-now";
function loadDismissed() {
  try {
    return new Set(JSON.parse(sessionStorage.getItem(DISMISS_KEY)) ?? []);
  } catch {
    return new Set();
  }
}
function saveSet(storage, key, set) {
  try {
    storage.setItem(key, JSON.stringify([...set]));
  } catch {
    // no storage: it lasts until the page reloads
  }
}

// After loading: if the wallet has an LP share in a pool that nobody requested and the registry has not
// decided on, ask what to do with it. A rejected pool cannot be requested again, so it is not asked about.
function checkPrompt() {
  if (!state.account || $("#modal-root").innerHTML) return;
  const dismissed = loadDismissed();
  const p = state.data.pools.find((p) => p.lp > 0n && p.status === "none" && !imports.has(p.address) && !dismissed.has(state.account + p.address));
  if (!p) return;
  openModal(`<h2>${t("pr_h")}</h2>
    <p>${t("pr_p", { who: esc(nameOf(state.account)) })}</p>
    <div class="mini-pool">${pairAv(p, 34)}<div class="grow"><b>${pairName(p)}</b>${badges(p)}<small class="mono">${p.address}</small></div>
      <div class="r"><b>${fmtT(p.lp, LP)}</b><small>TGLP</small></div></div>
    ${p.copy ? `<div class="banner bad"><span class="b-ic">!</span><div>${t("pr_copy")}</div></div>` : ""}
    <div class="actions">
      <button class="btn btn-primary" data-action="request" data-id="${p.address}">${t("pr_request")} <small>${t("pr_request_s")}</small></button>
      <button class="btn" data-action="import-local" data-id="${p.address}">${t("pr_local")} <small>${t("pr_local_s")}</small></button>
      <button class="btn btn-ghost" data-action="dismiss" data-id="${p.address}">${t("pr_later")}</button>
    </div>`);
}

function newPoolModal() {
  const pick = (address, symbol) => `<button class="link" data-action="np-pick" data-addr="${address}">${symbol}</button>`;
  openModal(`<h2>${t("np_h")}</h2>
    <p class="muted">${t("np_p")}</p>
    <label class="field">${t("np_a")}<input class="mono" id="np-a" autocomplete="off" spellcheck="false" placeholder="0x…"></label>
    <label class="field">${t("np_b")}<input class="mono" id="np-b" autocomplete="off" spellcheck="false" value="${D.pollen}"></label>
    <div class="picks">${pick(D.pollen, "POLLEN")}${pick(D.nectar, "NECTAR")}</div>
    <div class="np-check" id="np-check"><p class="muted">${t("np_enter")}</p></div>
    <p class="muted small-p">${t("np_note")}</p>
    <div class="actions"><button class="btn btn-primary" id="np-btn" data-action="create-pool" disabled>${t("np_btn")}</button>
      <button class="btn btn-ghost" data-action="close-modal">${t("cancel")}</button></div>`);
  $("#np-a").focus();
}

// One token in the new pool window: name, decimals, and whether we know it.
function tokenCheck(address, symbol, name, decimals) {
  if (symbol === null || decimals === null) {
    return { ok: false, html: `<div class="np-tok"><div><b class="mono">${short(address)}</b><div class="tnote bad">${t("np_bad_token")}</div></div></div>` };
  }
  const known = state.data.tokens.get(address);
  const same = state.data.listedBySymbol.get(symbol.trim().toUpperCase());
  const note = known?.listed || same?.includes(address) ? badge("good", t("np_listed_tok"))
    : same ? badge("bad", t("np_copy_tok")) + `<div class="tnote bad">${t("np_copy_note", { sym: esc(symbol), addr: short(same[0]) })}</div>`
    : badge("warn", t("np_unlisted_tok"));
  const look = { color: known?.color ?? (same ? "var(--t-fake)" : otherColor(address)), initials: esc(symbol.slice(0, 4)) };
  return {
    ok: true,
    html: `<div class="np-tok">${av(look)}<div><b>${esc(symbol)}</b> · ${esc(name ?? symbol)}<small>${t("np_decimals", { n: Number(decimals) })} · <span class="mono">${short(address)}</span></small>${note}</div></div>`,
  };
}

// The two addresses checked on chain: are they tokens, is there such a pool already, and what will the new
// pool's address be (the createPool dry run tells it without a transaction; with CREATE2 it is the real one).
let newPoolSeq = 0;
async function checkNewPool() {
  const seq = ++newPoolSeq;
  const box = $("#np-check"), btn = $("#np-btn");
  btn.disabled = true;
  state.newPool = null;
  const [ta, tb] = [$("#np-a").value.trim(), $("#np-b").value.trim()];
  if (!ethers.isAddress(ta) || !ethers.isAddress(tb)) {
    box.innerHTML = `<p class="muted">${t("np_enter")}</p>`;
    return;
  }
  const [a, b] = [ethers.getAddress(ta), ethers.getAddress(tb)];
  if (a === b) {
    box.innerHTML = `<p class="tnote bad">${t("np_same")}</p>`;
    return;
  }
  box.innerHTML = `<p class="muted">${t("np_checking")}</p>`;
  const [symA, nameA, decA, symB, nameB, decB, existing] = await readMany([
    [a, tokenI, "symbol"], [a, tokenI, "name"], [a, tokenI, "decimals"],
    [b, tokenI, "symbol"], [b, tokenI, "name"], [b, tokenI, "decimals"],
    [D.factory, factoryI, "getPool", [a, b]],
  ]);
  const checkA = tokenCheck(a, symA, nameA, decA), checkB = tokenCheck(b, symB, nameB, decB);
  let future = null;
  if (existing === ethers.ZeroAddress && checkA.ok && checkB.ok) {
    future = await contract(D.factory, FACTORY_ABI).createPool.staticCall(a, b, state.account ? { from: state.account } : {});
  }
  if (seq !== newPoolSeq) return; // the field changed meanwhile
  const [s0, s1] = a.toLowerCase() < b.toLowerCase() ? [symA, symB] : [symB, symA];
  box.innerHTML = checkA.html + checkB.html + `<div class="kv">${
    existing && existing !== ethers.ZeroAddress
      ? kv(t("np_exists"), `${t("np_yes", { addr: short(existing) })} · <button class="link" data-action="open-pool" data-id="${existing}">${t("np_open")}</button>`, "bad")
      : kv(t("np_exists"), t("np_no"), "good") +
        (future ? kv(t("np_future"), `<span class="mono">${short(future)}</span>`) + kv(t("np_order"), `${esc(s0)} / ${esc(s1)}`) : "")
  }</div>`;
  if (future) {
    state.newPool = { a, b };
    btn.disabled = false;
  }
}

// ---------- Actions ----------

const ACTIONS = {
  connect: connectWallet,
  "switch-net": ensureNetwork,
  filter(el) {
    state.filter = el.dataset.f;
    render();
  },
  "open-pool"(el) {
    closeModal(); // an existing pool can also be opened from the new pool window
    state.tab = el.dataset.t || "swap";
    go("#pool/" + el.dataset.id);
  },
  "flip-price"() {
    state.priceInv = !state.priceInv;
    render();
  },
  chart(el) {
    state.chartTab = el.dataset.c;
    render();
  },
  tab(el) {
    state.tab = el.dataset.t;
    render();
  },
  slip(el) {
    state.slipBps = Number(el.dataset.v);
    renderPanel();
  },
  "flip-swap"() {
    state.swapDir = 1 - state.swapDir;
    state.swapIn = "";
    renderPanel();
  },
  "max-swap"() {
    const tin = swapSides(P())[0];
    state.swapIn = tin.balance > 0n ? exact(tin.balance, tin.decimals) : "";
    renderPanel();
  },
  "max-add"() {
    const p = P(), A = tok(p.a), B = tok(p.b);
    // In an empty pool the ratio is free: field A gets the whole balance. Otherwise as much as the scarcer token allows.
    const fromB = p.rb > 0n ? (B.balance * p.ra) / p.rb : A.balance;
    const a = p.r0 === 0n && p.r1 === 0n ? A.balance : A.balance < fromB ? A.balance : fromB;
    state.addA = a > 0n ? exact(a, A.decimals) : "";
    renderPanel();
    updateAdd("a");
  },
  "rm-quick"(el) {
    state.rmPct = Number(el.dataset.v);
    $("#rm-range").value = state.rmPct;
    updateRemove();
  },

  // Swap in two steps: an allowance for exactly the input, then the swap with the slippage limit.
  "approve-swap": txAction(async () => {
    const p = P(), [tin] = swapSides(p), amount = parseAmount(state.swapIn, tin.decimals), c = swapCalc(p, amount);
    const pool = contract(p.address, PAIR_ABI);
    await simulateBeforeApprove(tin, p, amount, () => pool.swap.staticCall(tin.address, amount, c.min, { from: state.account }));
    await approve(tin, p, amount, "1/2");
  }),
  "do-swap": txAction(async () => {
    const p = P(), [tin, tout] = swapSides(p), amount = parseAmount(state.swapIn, tin.decimals), c = swapCalc(p, amount);
    const pool = contract(p.address, PAIR_ABI);
    // The pool computes the output from its reserves; below the limit it reverts (AmountBelowMinimum).
    await pool.swap.staticCall(tin.address, amount, c.min, { from: state.account });
    const receipt = await send(t("lb_swap", { amount: fmtT(amount, tin), sym: tin.rawSymbol, min: fmtT(c.min, tout), out: tout.rawSymbol }),
      pool, "swap", [tin.address, amount, c.min]);
    const event = findEvent(receipt, "Swapped", p.address); // the exact output and protocol fee
    state.swapIn = "";
    await reload();
    toast(esc(t("dn_swap", {
      in: exact(amount, tin.decimals), sym: tin.rawSymbol, out: exact(event.amountOut, tout.decimals), osym: tout.rawSymbol,
      fee: exact(event.protocolFee, tin.decimals),
    })), receipt.hash, 15000);
  }),

  // Deposit in three steps: two allowances (exactly the deposited amounts), then addLiquidity.
  "approve-add": txAction(async (el) => {
    const p = P(), c = currentAdd(p);
    const [token, amount, step] = el.dataset.k === "a" ? [tok(p.a), c.a, "1/3"] : [tok(p.b), c.b, "2/3"];
    const pool = contract(p.address, PAIR_ABI);
    await simulateBeforeApprove(token, p, amount, () => pool.addLiquidity.staticCall(...addArgs(p, c), { from: state.account }));
    await approve(token, p, amount, step);
  }),
  "do-add": txAction(async () => {
    const p = P(), A = tok(p.a), B = tok(p.b), c = currentAdd(p);
    const pool = contract(p.address, PAIR_ABI);
    await pool.addLiquidity.staticCall(...addArgs(p, c), { from: state.account });
    const receipt = await send(t("lb_add", { a: fmtT(c.a, A), A: A.rawSymbol, b: fmtT(c.b, B), B: B.rawSymbol }), pool, "addLiquidity", addArgs(p, c));
    const event = findEvent(receipt, "LiquidityAdded", p.address);
    const [a, b] = p.flip ? [event.amount1, event.amount0] : [event.amount0, event.amount1];
    state.addA = state.addB = "";
    await reload();
    toast(esc(t("dn_add", { a: exact(a, A.decimals), A: A.rawSymbol, b: exact(b, B.decimals), B: B.rawSymbol, lp: exact(event.liquidity, 18) })), receipt.hash, 15000);
  }),

  // Withdrawal: no allowance needed, the pool burns your own LP tokens.
  "do-remove": txAction(async () => {
    const p = P(), A = tok(p.a), B = tok(p.b), c = removeCalc(p);
    const pool = contract(p.address, PAIR_ABI);
    await pool.removeLiquidity.staticCall(...removeArgs(p, c), { from: state.account });
    const receipt = await send(t("lb_remove", { lp: fmtT(c.lp, LP) }), pool, "removeLiquidity", removeArgs(p, c));
    const event = findEvent(receipt, "LiquidityRemoved", p.address);
    const [a, b] = p.flip ? [event.amount1, event.amount0] : [event.amount0, event.amount1];
    await reload();
    toast(esc(t("dn_remove", { lp: exact(event.liquidity, 18), a: exact(a, A.decimals), A: A.rawSymbol, b: exact(b, B.decimals), B: B.rawSymbol })), receipt.hash, 15000);
  }),

  // Listing request in the registry. The registry itself checks that the pool is the factory's and that you hold LP.
  request: txAction(async (el) => {
    closeModal();
    const registry = contract(D.registry, REGISTRY_ABI);
    await registry.requestListing.staticCall(el.dataset.id, { from: state.account });
    const receipt = await send(t("lb_request"), registry, "requestListing", [el.dataset.id]);
    await reload();
    toast(esc(t("dn_request")), receipt.hash, 15000);
  }),
  "import-local"(el) {
    imports.add(el.dataset.id);
    saveSet(localStorage, importsKey(), imports);
    closeModal();
    render();
    toast(esc(t("dn_local")));
  },
  dismiss(el) {
    const dismissed = loadDismissed();
    dismissed.add(state.account + el.dataset.id);
    saveSet(sessionStorage, DISMISS_KEY, dismissed);
    closeModal();
  },
  "close-modal"(el, e) {
    // A click on the backdrop closes the window, a click inside it does not.
    if (el.classList.contains("modal-back") && e.target !== el) return;
    closeModal();
  },

  // New pool: the factory's createPool, no permission needed. Then the pool's page opens on the Add tab.
  "new-pool"() {
    if (state.data) newPoolModal();
  },
  "np-pick"(el) {
    $("#np-b").value = el.dataset.addr;
    return checkNewPool();
  },
  "create-pool": txAction(async () => {
    if (!state.account) {
      await connectWallet();
      return;
    }
    const { a, b } = state.newPool;
    const factory = contract(D.factory, FACTORY_ABI);
    await factory.createPool.staticCall(a, b, { from: state.account });
    closeModal();
    const receipt = await send(t("lb_create"), factory, "createPool", [a, b]);
    const event = findEvent(receipt, "PoolCreated", D.factory);
    await reload();
    state.tab = "add";
    go("#pool/" + event.pool);
    toast(esc(t("dn_create", { addr: event.pool })), receipt.hash, 15000);
  }),

  // Operations: the registry's decisions (registry owner) and the protocol fee (factory owner).
  "approve-listing": txAction(async (el) => {
    const registry = contract(D.registry, REGISTRY_ABI);
    await registry.approveListing.staticCall(el.dataset.id, { from: state.account });
    const receipt = await send(t("lb_approve_listing"), registry, "approveListing", [el.dataset.id]);
    await reload();
    toast(esc(t("dn_approve_listing")), receipt.hash, 15000);
  }),
  reason(el) {
    reasonModal(el.dataset.kind, state.data.pools.find((p) => p.address === el.dataset.id));
  },
  decide: txAction(async (el) => {
    const reason = $("#reason").value.trim();
    if (!reason) {
      toast(esc(t("rs_need")));
      return;
    }
    const reject = el.dataset.kind === "reject";
    const fn = reject ? "rejectListing" : "delist";
    const registry = contract(D.registry, REGISTRY_ABI);
    await registry[fn].staticCall(el.dataset.id, reason, { from: state.account });
    closeModal();
    const receipt = await send(t(reject ? "lb_reject" : "lb_delist"), registry, fn, [el.dataset.id, reason]);
    await reload();
    // quote() escapes the reason; the rest of the text is our own.
    toast(t(reject ? "dn_reject" : "dn_delist", { reason: quote(reason) }), receipt.hash, 15000);
  }),
  div(el) {
    state.divDraft = Number(el.dataset.v);
    render();
  },
  "set-div": txAction(async () => {
    const divisor = state.divDraft;
    const factory = contract(D.factory, FACTORY_ABI);
    await factory.setProtocolFeeDivisor.staticCall(divisor, { from: state.account });
    const receipt = await send(`setProtocolFeeDivisor(${divisor})`, factory, "setProtocolFeeDivisor", [divisor]);
    state.divDraft = null;
    await reload();
    toast(esc(t("dn_div", { what: divisor ? t("fee_share", { n: divisor }) : t("fee_off") })), receipt.hash, 15000);
  }),
  collect: txAction(async (el) => {
    const p = state.data.pools.find((x) => x.address === el.dataset.id), A = tok(p.a), B = tok(p.b);
    const pool = contract(p.address, PAIR_ABI);
    await pool.collectProtocolFees.staticCall(state.account, { from: state.account });
    const receipt = await send(t("lb_collect"), pool, "collectProtocolFees", [state.account]);
    const event = findEvent(receipt, "ProtocolFeesCollected", p.address);
    const [a, b] = p.flip ? [event.amount1, event.amount0] : [event.amount0, event.amount1];
    await reload();
    toast(esc(t("dn_collect", { a: exact(a, A.decimals), A: A.rawSymbol, b: exact(b, B.decimals), B: B.rawSymbol })), receipt.hash, 15000);
  }),
};

// ---------- Start ----------

async function start() {
  await initPage("lp", TEXTS);
  document.title = `${t("title")} · Tesseract Garden`;
  applyHash();
  render();
  D = await deployment();
  state.account = wallet.account;
  imports = loadImports();

  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-action]");
    if (!el || el.disabled) return;
    const action = ACTIONS[el.dataset.action];
    if (action) run(action)(el, e);
  });
  document.addEventListener("input", (e) => {
    const id = e.target.id;
    if (id === "swap-in") {
      state.swapIn = e.target.value;
      updateSwap();
    }
    if (id === "add-a") {
      state.addA = e.target.value;
      updateAdd("a");
    }
    if (id === "add-b") {
      state.addB = e.target.value;
      updateAdd("b");
    }
    if (id === "rm-range") {
      state.rmPct = Number(e.target.value);
      updateRemove();
    }
    if (id === "np-a" || id === "np-b") run(checkNewPool)();
  });
  document.addEventListener("change", (e) => {
    if (e.target.id === "ack") {
      state.ack = e.target.checked;
      updateSwap();
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeModal();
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
    imports = loadImports();
    state.data = null;
    closeModal();
    render();
    await reload();
  }));

  await reload();
}

run(start)();

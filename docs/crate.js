// Seed pod page: a provably fair loot crate (SeedPod). A pod costs POLLEN and grows 5 ERC-1155 specimens.
// Fair randomness with commit–reveal: the house commits hashes of its secrets in advance, the player opens a pod
// with a seed in the clear, then the house reveals the secret. If it does not reveal in time, the player gets the
// price back. The page recomputes every draw in the browser, exactly as the contract's draw() does.
// The house's secrets come from one master secret that lives only in the browser tab (never stored or sent).
import {
  initPage, provider, deployment, ethers, run, send, toast, esc, short, toNum, fmt, addrLink, txLink,
  connectWallet, ensureNetwork, wallet, onRightChain, errorFormats, errorText, $,
} from "./common.js";
import { CHAIN } from "./config.js";
import { t, getLang, locale } from "./i18n.js";

const TEXTS = {
  title: { en: "Seed pods", hu: "Magtokok" },
  v_pod: { en: "Seed pod", hu: "Magtok" },
  v_mine: { en: "My pods", hu: "Nyitásaim" },
  v_library: { en: "Collection", hu: "Gyűjtemény" },
  v_verify: { en: "Verify", hu: "Ellenőrzés" },
  v_house: { en: "House", hu: "Ház" },
  loading_chain: { en: "Loading from the chain…", hu: "Betöltés a láncról…" },
  err_pod: { en: "the seed pod contract does not answer.", hu: "a magtok-szerződés nem válaszol." },
  busy: { en: "Wait for the previous transaction first.", hu: "Előbb várd meg az előző tranzakciót." },

  ago_now: { en: "just now", hu: "most" },
  ago_min: { en: "{n} min ago", hu: "{n} perce" },
  ago_hour: { en: "{n} h ago", hu: "{n} órája" },
  ago_yesterday: { en: "yesterday", hu: "tegnap" },
  ago_day: { en: "{n} days ago", hu: "{n} napja" },
  within: { en: "within {n} min", hu: "{n} percen belül" },
  hours1: { en: "within an hour", hu: "egy órán belül" },
  gas_line: { en: "Estimated gas: ≈ {n}k (≈ {cost}).", hu: "Becsült gáz: ≈ {n} ezer (≈ {cost})." },

  // Rarity and families (the names are the contract's, in English)
  r0: { en: "Common", hu: "Common" },
  r1: { en: "Rare", hu: "Rare" },
  r2: { en: "Epic", hu: "Epic" },
  r3: { en: "Legendary", hu: "Legendary" },

  // Statuses
  st_revealed: { en: "Revealed", hu: "Felfedve" },
  st_refunded: { en: "Refunded", hu: "Visszatérítve" },
  st_expired: { en: "Expired, refundable", hu: "Lejárt, visszakérhető" },
  st_pending: { en: "Awaiting reveal · {left} left", hu: "Felfedésre vár · még {left}" },
  f_new: { en: "new", hu: "új" },
  f_pity: { en: "guaranteed", hu: "garancia" },

  // The pod
  h_pod: { en: "Seed pod", hu: "Magtok" },
  p_pod: {
    en: "A seed pod grows {n} specimens with 60/30/9/1% odds. Neither you nor the house knows the result in advance: the house's secret is already on chain as a hash, and you add the seed.",
    hu: "Egy magtokból {n} példány nő, 60/30/9/1% eséllyel. Az eredményt előre se te, se a ház nem tudja: a ház titka már a láncon van hash-ként, a magot pedig te adod hozzá.",
  },
  b_specimens: { en: "{n} specimens", hu: "{n} példány" },
  b_revealin: { en: "reveal {within}", hu: "felfedés {within}" },
  per_pod: { en: "/ pod", hu: "/ tok" },
  k_balance: { en: "Your balance", hu: "Egyenleged" },
  k_index: { en: "Your opening's number", hu: "A nyitásod sorszáma" },
  k_none_free: { en: "none free", hu: "nincs szabad" },
  k_hash: { en: "The house's committed hash", hu: "A ház lekötött hash-e" },
  k_free: { en: "Free hashes at the house", hu: "Szabad hash a háznál" },
  pcs: { en: "{n}", hu: "{n} db" },
  f_seed: { en: "Your seed (goes on chain in the clear)", hu: "A magod (nyíltan kerül a láncra)" },
  b_newseed: { en: "New seed", hu: "Új mag" },
  seed_help: {
    en: "Your browser drew it. You can type anything (0x + 64 hex digits). It need not be secret: you do not know the house's secret, so the seed cannot steer the result.",
    hu: "A böngésződ sorsolta. Átírhatod bármire (0x + 64 hexa jegy). Nem kell titokban tartanod: a ház titkát nem ismered, így a maggal nem tudod befolyásolni az eredményt.",
  },
  seed_err: { en: "0x and 64 hex digits (32 bytes).", hu: "0x és 64 hexa jegy kell (32 bájt)." },
  house_h: { en: "You are the house", hu: "Te vagy a ház" },
  house_p: {
    en: "The house knows its own secrets, so for itself it could pick a seed that gives a Legendary. The contract cannot rule this out (it could open from another wallet too), so the house's own pods are not fair draws.",
    hu: "A ház ismeri a saját titkait, így magának olyan magot választhatna, amelyik Legendaryt ad. Ezt a szerződés nem tudja kizárni (más tárcából is nyithatna), ezért a ház saját nyitásai nem számítanak tisztességes húzásnak.",
  },
  bl_wallet_h: { en: "No wallet connected", hu: "Nincs tárca csatlakoztatva" },
  bl_wallet_p: { en: "Connect one to open a pod.", hu: "Csatlakozz, és nyithatsz magtokot." },
  bl_nohash_h: { en: "Opening is not possible now", hu: "Most nem lehet nyitni" },
  bl_nohash_p0: {
    en: "The house has not committed any hash yet. Until it does, the contract refuses every opening (NoCommitment).",
    hu: "A ház még nem kötött le hash-t. Amíg nem teszi, a szerződés minden nyitást visszautasít (NoCommitment).",
  },
  bl_nohash_p: {
    en: "The house's committed hashes have run out. Until it adds new ones, the contract refuses every opening (NoCommitment).",
    hu: "A ház lekötött hash-ei elfogytak. Amíg nem tölt fel újakat, a szerződés minden nyitást visszautasít (NoCommitment).",
  },
  bl_exp_h: { en: "Your pod #{i} has expired", hu: "A #{i} tokod lejárt" },
  bl_exp_p: {
    en: "The house did not reveal it {within}. Get your {price} back first, then you can open a new one.",
    hu: "A ház {within} nem fedte fel. Előbb kérd vissza a {price}-t, utána nyithatsz újat.",
  },
  bl_wait_h: { en: "Your pod #{i} awaits the reveal", hu: "Felfedésre vár a #{i} tokod" },
  bl_wait_p: {
    en: "You can have one unrevealed pod at a time. {left} left until the deadline; after it you can get the price back.",
    hu: "Egyszerre egy felfedetlen tokod lehet. Még {left} van a határidőig, utána visszakérheted az árát.",
  },
  bl_go: { en: "To the pod", hu: "A tokhoz" },
  bl_bal_h: { en: "Not enough POLLEN", hu: "Nincs elég POLLEN" },
  bl_bal_p: { en: "A pod is {price}, you have {have} POLLEN.", hu: "Egy tok {price}, neked {have} POLLEN van." },
  st_appr: { en: "Allowance: the seed pod may take {price}", hu: "Engedély: a magtok elvehet {price}-t" },
  st_open: { en: "Opening: open(#{i}, seed). Your only signature for the pod", hu: "Nyitás: open(#{i}, mag). Ez az egyetlen aláírásod a tokért" },
  b_approve: { en: "Approve {price}", hu: "{price} engedélyezése" },
  b_open: { en: "Open a pod · {price}", hu: "Magtok nyitása · {price}" },
  ex1_h: { en: "Why can't the house cheat?", hu: "Miért nem tud csalni a ház?" },
  ex1_p: {
    en: "The house's secret is on chain as a hash before you open. You add the seed after. Until the seed is there, the house cannot know what you would get. When it sees it, the result is already decided: it cannot change it, only withhold it. Then after {timeout} you take your {price} back, and the house loses the income. Minting the specimens costs it nothing, so withholding is always worse for it.",
    hu: "A ház titka már a nyitásod előtt a láncon van, hash-ként. A magot te adod, utána. Amíg a mag nincs meg, a ház nem tudja, mit kapnál. Amikor meglátja, az eredmény már eldőlt: megváltoztatni nem tudja, legfeljebb visszatartani. Akkor {timeout} után visszakéred a {price}-t, a ház pedig elesik a bevételtől. A példányok kibocsátása neki semmibe sem kerül, így a visszatartás mindig rosszabb neki.",
  },
  ex2_h: { en: "Why name the number?", hu: "Miért kell megnevezni a sorszámot?" },
  ex2_p: {
    en: "Your opening says which committed hash it pairs with (now #{i}). If someone else takes this number first, even the house, your opening fails and you pay nothing. So the house cannot reshuffle who gets which secret.",
    hu: "A nyitásod megmondja, melyik lekötött hash-hez kér párt (most a #{i}-hoz). Ha közben valaki más elviszi ezt a sorszámot, akár maga a ház, a nyitásod nem megy át, és nem fizetsz. Így a ház nem tudja átrendezni, ki melyik titkot kapja.",
  },
  ex3_h: { en: "Why is the seed public?", hu: "Miért nyilvános a mag?" },
  ex3_p: {
    en: "A secret seed would need a second step from you, and whoever closed the page in between would lose the pod. With a public seed one signature is enough, and the house still cannot know the result before you open.",
    hu: "Egy titkos maghoz tőled is kellene egy második lépés, és aki közben bezárja az oldalt, elveszítené a tokot. Nyílt maggal egy aláírás elég, és a ház a nyitásod előtt így sem tudhatja az eredményt.",
  },
  fl1_h: { en: "The house commits", hu: "A ház leköt" },
  fl1_p: { en: "It uploads the hashes of its secrets in advance. After that it cannot swap a secret.", hu: "Előre feltölti a titkai hash-eit. Ezután a titkot már nem cserélheti le." },
  fl2_h: { en: "You open", hu: "Te nyitsz" },
  fl2_p: { en: "You send the {price}, the seed and the next number. One signature.", hu: "Elküldöd a {price}-t, a magot és a következő sorszámot. Egy aláírás." },
  fl3_h: { en: "The house reveals", hu: "A ház felfed" },
  fl3_p: { en: "It sends the secret {within}. The contract checks the hash and computes the {n} specimens.", hu: "{within} elküldi a titkot. A szerződés ellenőrzi a hash-t, és kiszámolja az {n} példányt." },
  fl4_h: { en: "Anyone can verify", hu: "Bárki ellenőrizheti" },
  fl4_p: { en: "From the secret and the seed the result can be recomputed. If the house does not reveal, you get the {price} back.", hu: "A titokból és a magból az eredmény újraszámolható. Ha a ház nem fed fel, visszakéred a {price}-t." },
  odds_h: { en: "Odds", hu: "Esélyek" },
  odds_sub: { en: "fixed in the contract", hu: "a szerződésben rögzítve" },
  o_rarity: { en: "Rarity", hu: "Ritkaság" },
  o_slot: { en: "Per slot", hu: "Helyenként" },
  o_kinds: { en: "Kinds", hu: "Fajta" },
  o_avg: { en: "Avg. / pod", hu: "Átlag / tok" },
  o_epic: { en: "At least one Epic or better", hu: "Legalább egy Epic vagy jobb" },
  o_leg: { en: "At least one Legendary", hu: "Legalább egy Legendary" },
  o_one: { en: "One given Legendary, per slot", hu: "Egy adott Legendary, helyenként" },
  o_note: { en: "Within a rarity every specimen is equally likely.", hu: "A ritkaságon belül minden példány egyforma eséllyel jön." },
  pity_h: { en: "Pity guarantee", hu: "Garancia (pity)" },
  pity_sub: { en: "on chain, per wallet", hu: "a láncon, tárcánként" },
  pity_name: { en: "{r} guarantee", hu: "{r}-garancia" },
  pity_next2: { en: "Your next pod is sure to bring an Epic.", hu: "A következő tokod garantáltan hoz Epicet." },
  pity_next3: { en: "Your next pod is sure to bring a Legendary.", hu: "A következő tokod garantáltan hoz Legendaryt." },
  pity_since: { en: "No {r} for {n} pods. ", hu: "{n} tok óta nincs {r}. " },
  pity_left: { en: "{left} more pods without one, and number {N} is guaranteed.", hu: "Még {left} {r} nélküli tok, és {art} {N}. garantált." },
  pity_note: {
    en: "When an Epic (or a Legendary) comes by itself, the counter resets. The guarantee lifts the 5th slot.",
    hu: "Ha magától jön Epic (vagy Legendary), a számláló nullázódik. A garancia az 5. helyet emeli fel.",
  },
  feed_h: { en: "Latest pods", hu: "Utolsó nyitások" },
  feed_sub: { en: "everyone's", hu: "mindenkié" },
  feed_best: { en: "best:", hu: "legjobb:" },
  feed_refunded: { en: "refunded", hu: "visszatérítve" },
  feed_wait: { en: "waiting · {ago}", hu: "vár · {ago}" },
  feed_none: { en: "Nobody has opened a pod yet.", hu: "Még senki nem nyitott magtokot." },

  // My pods
  h_mine: { en: "My pods", hu: "Nyitásaim" },
  p_mine: { en: "Your pods, the latest first.", hu: "A te tokjaid, a legújabb elöl." },
  mine_connect: { en: "Connect a wallet to see your pods.", hu: "Csatlakozz, és itt látod a tokjaidat." },
  mine_none: { en: "You have not opened a pod yet.", hu: "Még nem nyitottál magtokot." },
  go_pod: { en: "Open a pod", hu: "Magtok nyitása" },
  s_opened: { en: "Pods opened", hu: "Nyitás" },
  s_got: { en: "Specimens received", hu: "Kapott példány" },
  s_pity_e: { en: "Epic guarantee", hu: "Epic-garancia" },
  s_pity_l: { en: "Legendary guarantee", hu: "Legendary-garancia" },
  pod_n: { en: "Pod #{i}", hu: "#{i} tok" },
  details: { en: "Details", hu: "Részletek" },
  m_unseen: { en: "The house revealed it, you have not looked yet.", hu: "A ház felfedte, még nem nézted meg." },
  m_look: { en: "Show me", hu: "Megnézem" },
  m_refunded: { en: "The house did not reveal it {within}. The {price} came back {ago}.", hu: "A ház {within} nem fedte fel. A {price} visszajött {ago}." },
  m_expired: { en: "The deadline has passed.", hu: "A határidő lejárt." },
  m_wait: { en: "Waiting for the house's reveal. If it does not come within {left}, you can get the {price} back.", hu: "A ház felfedésére vár. Ha {left} alatt nem jön, visszakérheted a {price}-t." },
  b_refund: { en: "Get {price} back", hu: "{price} visszakérése" },
  b_refund_other: { en: "Send {price} back to the player", hu: "{price} visszaküldése a játékosnak" },

  // One pod
  back_mine: { en: "← My pods", hu: "← Nyitásaim" },
  sum_best: { en: "Best:", hu: "Legjobb:" },
  sum_new: { en: "{n} new in the collection", hu: "{n} új példány a gyűjteményben" },
  sum_dup: { en: "Only repeats", hu: "Csak ismétlődés" },
  sum_pity2: { en: "The 5th slot was lifted to Epic, because the {n} pods before brought no Epic.", hu: "Az 5. hely Epicre emelkedett, mert előtte {n} tokban nem jött Epic." },
  sum_pity3: { en: "The 5th slot was lifted to Legendary, because the {n} pods before brought no Legendary.", hu: "Az 5. hely Legendaryre emelkedett, mert előtte {n} tokban nem jött Legendary." },
  b_replay: { en: "Replay", hu: "Animáció újra" },
  b_verify: { en: "Verify", hu: "Ellenőrzés" },
  mismatch_h: { en: "Mismatch", hu: "Eltérés" },
  mismatch_p: {
    en: "The browser's recomputation gives other specimens than the event on chain. The specimens on chain are shown.",
    hu: "A böngésző újraszámolása más példányokat ad, mint a láncon lévő esemény. A láncon lévő példányok látszanak.",
  },
  o_refunded1: { en: "The house did not reveal this pod by the deadline. The {price} went back to {who} {ago}.", hu: "A ház a határidőig nem fedte fel ezt a tokot. A {price} visszament {who} tárcájába {ago}." },
  o_refunded2: { en: "Number #{i} is used up; the house can no longer reveal its secret.", hu: "A sorszám (#{i}) elhasználódott, a titkát a ház már nem fedheti fel." },
  o_exp_h: { en: "The deadline has passed", hu: "Lejárt a határidő" },
  o_exp_mine: { en: "The house did not reveal it {within}. You can get the {price} back.", hu: "A ház {within} nem fedte fel. Visszakérheted a {price}-t." },
  o_exp_other: {
    en: "The house did not reveal it {within}. The {price} is the player's; anyone can send the refund, the price always goes to the player.",
    hu: "A ház {within} nem fedte fel. A {price} a játékosé; a visszatérítést bárki elküldheti, az ár mindig a játékoshoz megy.",
  },
  o_wait_h: { en: "Awaiting the house's reveal", hu: "A ház felfedésére vár" },
  o_wait_mine: {
    en: "The result is already decided: the house's secret and your seed give it together. {left} left until the deadline, then you can get the price back. The page refreshes every 15 seconds.",
    hu: "Az eredmény már eldőlt: a ház titka és a te magod együtt adja. Még {left} van a határidőig, utána visszakérheted az árat. Az oldal 15 másodpercenként frissül.",
  },
  o_wait_other: {
    en: "The result is already decided: the house's secret and the player's seed give it together. {left} left until the deadline, then the player can get the price back.",
    hu: "Az eredmény már eldőlt: a ház titka és a játékos magja együtt adja. Még {left} van a határidőig, utána a játékos visszakérheti az árat.",
  },
  d_h: { en: "Data", hu: "Adatok" },
  d_player: { en: "Player", hu: "Játékos" },
  d_status: { en: "Status", hu: "Állapot" },
  d_opened: { en: "Opened", hu: "Nyitás" },
  d_revealed: { en: "Revealed", hu: "Felfedés" },
  d_refunded: { en: "Refunded", hu: "Visszatérítés" },
  d_deadline: { en: "Deadline", hu: "Határidő" },
  d_left: { en: "{left} left", hu: "még {left}" },
  d_over: { en: "passed", hu: "lejárt" },
  d_hash: { en: "Committed hash", hu: "Lekötött hash" },
  d_seed: { en: "Seed", hu: "Mag" },
  d_secret: { en: "The house's secret", hu: "A ház titka" },
  d_secret_never: { en: "never became public", hu: "soha nem lett nyilvános" },
  d_secret_not: { en: "not public yet", hu: "még nem nyilvános" },
  d_ce: { en: "Epic counter", hu: "Epic-számláló" },
  d_cl: { en: "Legendary counter", hu: "Legendary-számláló" },
  tx_word: { en: "transaction", hu: "tranzakció" },

  // Collection
  h_lib: { en: "Collection", hu: "Gyűjtemény" },
  p_lib: {
    en: "{owned} / {all} specimens unlocked, {total} pieces in all. A repeat is an ERC-1155 balance (×2, ×3).",
    hu: "{owned} / {all} példány feloldva, összesen {total} darab. Az ismétlődés ERC-1155 egyenleg (×2, ×3).",
  },
  p_lib_connect: { en: "Connect a wallet to see your own specimens highlighted.", hu: "Csatlakozz, és kiemelve látod a saját példányaidat." },
  lf_all: { en: "All", hu: "Mind" },
  lf_have: { en: "Owned", hu: "Megvan" },
  lf_miss: { en: "Missing", hu: "Hiányzik" },
  lib_unlocked: { en: "{n} unlocked", hu: "{n} feloldva" },
  lib_empty: { en: "No specimen in this filter.", hu: "Ebben a szűrésben nincs példány." },
  lib_note: {
    en: "The count is the ERC-1155 balance on chain (balanceOfBatch). The {n} specimens' names, rarity and family are on chain too (uri → data: JSON), so the explorer shows them by name.",
    hu: "A darabszám a lánc szerinti ERC-1155 egyenleg (balanceOfBatch). A {n} példány neve, ritkasága és családja a láncon is ott van (uri → data: JSON), így az explorer is névvel mutatja őket.",
  },

  // Verify
  h_ver: { en: "Verify", hu: "Ellenőrzés" },
  p_ver: {
    en: "The browser recomputes a pod's result from the data on chain, exactly as the contract does, and asks the contract's draw() function too. Change anything and see what changes.",
    hu: "A böngésző a láncon lévő adatokból újraszámolja a tok eredményét, pontosan úgy, ahogy a szerződés, és a szerződés draw() függvényét is megkérdezi. Írj át bármit, és nézd, mi változik.",
  },
  ver_none: { en: "No pod has been revealed yet, there is nothing to verify.", hu: "Még nincs felfedett tok, nincs mit ellenőrizni." },
  ver_miss_h: { en: "Pod #{i} cannot be verified", hu: "A #{i} tok nem ellenőrizhető" },
  ver_miss_none: { en: "There is no such pod; there have been {n} openings so far.", hu: "Ilyen tok nincs, eddig {n} nyitás volt." },
  ver_miss_ref: { en: "Refunded: the house did not reveal it by the deadline, its secret never became public.", hu: "Visszatérítve: a ház a határidőig nem fedte fel, a titka nem lett nyilvános." },
  ver_miss_wait: { en: "It still awaits the reveal, the house's secret is not public yet.", hu: "Még felfedésre vár, a ház titka még nem nyilvános." },
  ver_miss_shown: { en: " Below are the data of pod #{i}.", hu: " Lent a #{i} tok adatai látszanak." },
  vin_h: { en: "Input", hu: "Bemenet" },
  vin_sel: { en: "Revealed pod", hu: "Felfedett tok" },
  vin_sel_help: { en: "Picking one fills the fields from the chain (Opened and Revealed events).", hu: "Kiválasztva a láncról tölti ki a mezőket (Opened és Revealed esemény)." },
  vin_id: { en: "Number", hu: "Sorszám" },
  vin_secret: { en: "The house's secret", hu: "A ház titka" },
  vin_secret_help: { en: "It is in the Revealed event.", hu: "A Revealed eseményben van." },
  vin_seed: { en: "Seed", hu: "Mag" },
  vin_seed_help: { en: "It is in the Opened event.", hu: "Az Opened eseményben van." },
  vin_player: { en: "Player", hu: "Játékos" },
  vin_e: { en: "Epic counter before", hu: "Epic-számláló előtte" },
  vin_l: { en: "Legendary counter before", hu: "Legendary-számláló előtte" },
  vin_contract: { en: "Contract", hu: "Szerződés" },
  vin_pity: { en: "Guarantee", hu: "Garancia" },
  vin_pity_v: { en: "Epic {e}, Legendary {l}", hu: "Epic {e}, Legendary {l}" },
  ve_id: { en: "The number is a non-negative integer.", hu: "A sorszám nemnegatív egész szám." },
  ve_secret: { en: "The secret: 0x and 64 hex digits.", hu: "A titok: 0x és 64 hexa jegy." },
  ve_seed: { en: "The seed: 0x and 64 hex digits.", hu: "A mag: 0x és 64 hexa jegy." },
  ve_player: { en: "The player: a valid address.", hu: "A játékos: érvényes cím kell." },
  ve_counts: { en: "The counters are integers from 0 to 255.", hu: "A számlálók 0 és 255 közötti egészek." },
  vr_h: { en: "Result", hu: "Eredmény" },
  vr_bad: { en: "Invalid input", hu: "Hibás bemenet" },
  vr1_h: { en: "Does the secret belong to the committed hash?", hu: "A titok a lekötött hash-hez tartozik?" },
  vr1_k1: { en: "keccak256(secret)", hu: "keccak256(titok)" },
  vr1_k2: { en: "committed hash #{i}", hu: "lekötött hash #{i}" },
  vr1_none: { en: "no such number", hu: "nincs ilyen sorszám" },
  vr1_ok: { en: "✓ It matches. The house committed this secret before the opening.", hu: "✓ Egyezik. A ház ezt a titkot kötötte le a nyitás előtt." },
  vr1_no: { en: "✕ It does not match. The contract would refuse this secret (WrongSecret).", hu: "✕ Nem egyezik. A szerződés ezt a titkot visszautasítaná (WrongSecret)." },
  vr2_h: { en: "The random number", hu: "A véletlen szám" },
  vr2_k: { en: "rand = keccak256(secret, seed, number, player, contract, chainId)", hu: "rand = keccak256(titok, mag, sorszám, játékos, szerződés, chainId)" },
  vr3_h: { en: "The {n} slots", hu: "Az {n} hely" },
  vr3_slot: { en: "Slot", hu: "Hely" },
  vr3_w: { en: "w = keccak256(rand, slot)", hu: "w = keccak256(rand, hely)" },
  vr3_roll: { en: "Roll<br>w mod 10,000", hu: "Dobás<br>w mod 10 000" },
  vr3_r: { en: "Rarity", hu: "Ritkaság" },
  vr3_pick: { en: "Pick<br>(w / 10,000) mod kinds", hu: "Választás<br>(w / 10 000) mod fajta" },
  vr3_sp: { en: "Specimen", hu: "Példány" },
  vr3_note: { en: "Roll &lt; 6000: Common · &lt; 9000: Rare · &lt; 9900: Epic · otherwise Legendary.", hu: "Dobás &lt; 6000: Common · &lt; 9000: Rare · &lt; 9900: Epic · különben Legendary." },
  vr4_h: { en: "Guarantee", hu: "Garancia" },
  vr4_before: { en: "The counters before the opening: Epic {e}, Legendary {l}.", hu: "A számlálók a nyitás előtt: Epic {e}, Legendary {l}." },
  vr4_lift2: { en: " No Epic came by itself in this pod, and it is pod number {N} without one, so the 5th slot was lifted to Epic. The same w picks the specimen.", hu: " Ebben a tokban magától nem jött Epic, és ez {art} {N}. ilyen tok, ezért az 5. hely Epicre emelkedett. A példányt ugyanaz a w választja." },
  vr4_lift3: { en: " No Legendary came by itself in this pod, and it is pod number {N} without one, so the 5th slot was lifted to Legendary. The same w picks the specimen.", hu: " Ebben a tokban magától nem jött Legendary, és ez {art} {N}. ilyen tok, ezért az 5. hely Legendaryre emelkedett. A példányt ugyanaz a w választja." },
  vr4_none: { en: " No guarantee was needed.", hu: " Garancia nem kellett." },
  vr4_after: { en: " After: Epic {e}, Legendary {l}.", hu: " Utána: Epic {e}, Legendary {l}." },
  vr5_h: { en: "Comparison with the chain", hu: "Összevetés a lánccal" },
  vr5_ok: { en: "✓ The same {n} specimens as in the Revealed event of #{i}.", hu: "✓ Ugyanaz az {n} példány, mint a #{i} Revealed eseményében." },
  vr5_no: { en: "✕ It differs from the result of #{i} on chain ({ids}).", hu: "✕ Eltér a #{i} láncon lévő eredményétől ({ids})." },
  vr5_none: { en: "Pod #{i} is not revealed, there is no event to compare with.", hu: "A #{i} tok nincs felfedve, nincs eseménye, amivel összevethető." },
  vc_ask: { en: "Asking the contract's draw() function…", hu: "A szerződés draw() függvényét kérdezem…" },
  vc_ok: { en: "✓ The contract's draw() function (eth_call) gives the same.", hu: "✓ A szerződés draw() függvénye (eth_call) is ugyanezt adja." },
  vc_no: { en: "✕ The contract's draw() function gives something else: {ids}.", hu: "✕ A szerződés draw() függvénye mást ad: {ids}." },
  vc_err: { en: "The draw() call failed: {err}", hu: "A draw() hívás nem sikerült: {err}" },

  // The house
  h_house: { en: "House", hu: "Ház" },
  p_house: {
    en: "The house is the contract's owner ({who}). It commits the hashes of its secrets, reveals the pods and withdraws the income. Anyone who knows a secret could send the reveal, but only the house knows the secrets.",
    hu: "A ház a szerződés tulajdonosa ({who}). Ő köti le a titkai hash-eit, ő fedi fel a tokokat, és ő veszi ki a bevételt. A felfedést bárki elküldheti, aki ismeri a titkot, de a titkokat csak a ház tudja.",
  },
  ro_h: { en: "Read only", hu: "Csak olvasható" },
  ro_p: { en: "The house ({who}) uses this view. It sees the buttons, you see the numbers.", hu: "Ezt a nézetet a ház ({who}) használja. A gombokat ő látja, te a számokat." },
  ms_h: { en: "Master secret", hu: "Mestertitok" },
  ms_loaded: { en: "loaded in this tab", hu: "betöltve ebben a fülben" },
  ms_not: { en: "not loaded", hu: "nincs betöltve" },
  ms_p: {
    en: "Every secret of the house comes from it: secret_i = keccak256(master, i). The master secret lives only in this browser tab, it is never uploaded or stored, and a page reload loses it. If it is lost for good, the pending pods expire and the players take their price back.",
    hu: "A ház minden titka ebből számolódik: titok_i = keccak256(mestertitok, i). A mestertitok csak ebben a böngészőfülben él, sehová nem kerül fel, nem tárolódik, és az oldal újratöltésével elvész. Ha végleg elveszik, a függő tokok lejárnak, és a játékosok visszakérik az árukat.",
  },
  ms_new_p: {
    en: "A new master secret, in this tab. Save it now (in a password manager): after the commit every secret comes from it, and it cannot be recovered from anywhere else.",
    hu: "Új mestertitok, ebben a fülben. Mentsd el most (jelszókezelőbe): a lekötés után ebből jön minden titok, és máshonnan nem kapható vissza.",
  },
  ms_copy: { en: "Copy", hu: "Másolás" },
  ms_copied: { en: "The master secret is on the clipboard.", hu: "A mestertitok a vágólapon van." },
  ms_drop: { en: "Discard", hu: "Elvetés" },
  ms_saved: {
    en: "I have saved the master secret. I know that if it is lost, the pending pods expire and the players take their price back.",
    hu: "Elmentettem a mestertitkot. Tudom, hogy ha elveszik, a függő tokok lejárnak, és a játékosok visszakérik az árukat.",
  },
  ms_check: { en: "Check", hu: "Ellenőrzés" },
  ms_match: { en: "✓ matches committed hash #0", hu: "✓ egyezik a #0 lekötött hash-sel" },
  ms_nothing: { en: "no committed hash yet to compare with", hu: "még nincs lekötött hash, amivel összevethető" },
  ms_forget: { en: "Forget in this tab", hu: "Törlés a fülből" },
  ms_field: { en: "Master secret", hu: "Mestertitok" },
  ms_load: { en: "Load", hu: "Betöltés" },
  ms_bad: { en: "0x and 64 hex digits (32 bytes).", hu: "0x és 64 hexa jegy kell (32 bájt)." },
  ms_wrong: { en: "This is not the master secret: it does not give committed hash #0.", hu: "Ez nem a mestertitok: nem a #0 lekötött hash-t adja." },
  ms_can_new: { en: "There is no committed hash yet, so you can make a new master secret.", hu: "Még nincs lekötött hash, ezért új mestertitkot is készíthetsz." },
  ms_new: { en: "New master secret", hu: "Új mestertitok" },
  pend_h: { en: "Awaiting reveal", hu: "Felfedésre vár" },
  pend_n: { en: "{n} pods", hu: "{n} tok" },
  pend_none: { en: "No pending pod.", hu: "Nincs függő tok." },
  ph_no: { en: "Number", hu: "Sorszám" },
  ph_player: { en: "Player", hu: "Játékos" },
  ph_deadline: { en: "Deadline", hu: "Határidő" },
  pend_expired: { en: "expired", hu: "lejárt" },
  pend_left: { en: "{left} left", hu: "még {left}" },
  pend_refund_only: { en: "only a refund is possible now", hu: "már csak visszatéríteni lehet" },
  b_reveal: { en: "Reveal", hu: "Felfedés" },
  b_reveal_need: { en: "Load the master secret first", hu: "Előbb töltsd be a mestertitkot" },
  pend_note: {
    en: "Each reveal is a separate transaction. The contract checks that keccak256(secret) is the committed hash, computes the {n} specimens and credits them to the player. The credit does not call the player's contract, so it cannot reject a bad result.",
    hu: "Minden felfedés külön tranzakció. A szerződés ellenőrzi, hogy keccak256(titok) a lekötött hash, kiszámolja az {n} példányt, és a játékosnak jóváírja őket. A jóváírás nem hívja meg a játékos szerződését, így az nem dobhatja vissza a rossz eredményt.",
  },
  stock_h: { en: "Hash stock", hu: "Hash-készlet" },
  stock_range: { en: "numbers 0–{last}", hu: "sorszámok 0–{last}" },
  stock_empty: { en: "empty", hu: "üres" },
  stock_used: { en: "{n} used", hu: "{n} felhasználva" },
  stock_free: { en: "{n} free", hu: "{n} szabad" },
  stock_low_h: { en: "The stock is running low", hu: "Fogy a készlet" },
  stock_none_h: { en: "No committed hash", hu: "Nincs lekötött hash" },
  stock_out_h: { en: "The stock has run out", hu: "Elfogyott a készlet" },
  stock_low_p: { en: "Without a free hash nobody can open a pod until the house adds new ones.", hu: "Ha nincs szabad hash, senki nem nyithat tokot, amíg a ház nem tölt fel újakat." },
  b_commit: { en: "New batch: {n} hashes (#{a}–#{b})", hu: "Új köteg: {n} hash (#{a}–#{b})" },
  commit_need_m: { en: "To compute the hashes, load (or make) the master secret first.", hu: "A hash-ek kiszámolásához előbb töltsd be (vagy készítsd el) a mestertitkot." },
  commit_need_s: { en: "Tick that you have saved the master secret first.", hu: "Előbb jelöld be, hogy elmentetted a mestertitkot." },
  commit_note: { en: "commit({n} hashes). Only the hashes go up, not the secrets.", hu: "commit({n} hash). Csak a hash-ek mennek fel, a titkok nem." },
  rev_h: { en: "Income", hu: "Bevétel" },
  rev_bal: { en: "The contract's POLLEN balance", hu: "A szerződés POLLEN-egyenlege" },
  rev_res: { en: "Reserved for pending pods ({n})", hu: "Függő tokok fedezete ({n} db)" },
  rev_free: { en: "Withdrawable", hu: "Kivehető" },
  rev_out: { en: "Withdrawn so far", hu: "Eddig kivéve" },
  rev_note: { en: "The price of a pending pod stays in the contract until the reveal or the refund.", hu: "A függő tokok ára addig a szerződésben marad, amíg felfedés vagy visszatérítés nem jön." },
  b_withdraw: { en: "Withdraw {amount}", hu: "{amount} kivétele" },

  // Transactions
  lb_approve: { en: "Allowance of {price}", hu: "Engedély: {price}" },
  dn_approve: { en: "Allowance set: {price} for the seed pod. Next: the opening.", hu: "Az engedély kész: {price} a magtoknak. Következik a nyitás." },
  lb_open: { en: "Opening pod #{i}", hu: "A #{i} tok nyitása" },
  dn_open: { en: "Pod #{i} is open. Now the house reveals it {within}; until then the page refreshes every 15 seconds.", hu: "A #{i} tok nyitva. Most a ház fedi fel {within}; addig az oldal 15 másodpercenként frissül." },
  lb_reveal: { en: "Revealing pod #{i}", hu: "A #{i} tok felfedése" },
  dn_reveal: { en: "Pod #{i} revealed → {who}: {ids}.", hu: "A #{i} tok felfedve → {who}: {ids}." },
  lb_refund: { en: "Refund of pod #{i}", hu: "A #{i} tok visszatérítése" },
  dn_refund: { en: "The {price} of pod #{i} went back to {who}.", hu: "A #{i} tok {price}-je visszament: {who}." },
  lb_commit: { en: "Commit: {n} hashes (#{a}–#{b})", hu: "Lekötés: {n} hash (#{a}–#{b})" },
  dn_commit: { en: "Done: hashes #{a}–#{b} are on chain. The secrets stay in this tab only.", hu: "Kész: a #{a}–#{b} hash-ek a láncon vannak. A titkok csak ebben a fülben maradnak." },
  lb_withdraw: { en: "Withdrawing the income", hu: "A bevétel kivétele" },
  dn_withdraw: { en: "Done: {amount} to your wallet. The pending pods' price stayed in the contract.", hu: "Kész: {amount} a tárcádba került. A függő tokok fedezete a szerződésben maradt." },
  e_master: { en: "load the master secret first.", hu: "előbb töltsd be a mestertitkot." },
  e_saved: { en: "tick that you have saved the master secret first.", hu: "előbb jelöld be, hogy elmentetted a mestertitkot." },
  e_secret: { en: "the loaded master secret does not give the committed hash of #{i}.", hu: "a betöltött mestertitokból a #{i} titka nem a lekötött hash-t adja." },
  e_seed: { en: "the seed must be 0x and 64 hex digits.", hu: "a magnak 0x és 64 hexa jegynek kell lennie." },

  // The contract's errors (see errorText in common.js)
  hint_EmptyBatch: { en: "the batch is empty", hu: "a köteg üres" },
  hint_ZeroCommitment: { en: "hash #{index} is zero", hu: "a #{index} hash nulla" },
  hint_WrongIndex: { en: "someone opened meanwhile, the next number is #{expected} now; try again", hu: "közben más nyitott, a következő sorszám most #{expected}; próbáld újra" },
  hint_NoCommitment: { en: "the house has no free committed hash", hu: "a háznak nincs szabad lekötött hash-e" },
  hint_AlreadyPending: { en: "you already have a pod awaiting the reveal (#{index})", hu: "már van egy felfedésre váró tokod (#{index})" },
  hint_NotPending: { en: "pod #{index} is not awaiting a reveal", hu: "a #{index} tok nem vár felfedésre" },
  hint_RevealExpired: { en: "the deadline of pod #{index} has passed, only a refund is possible", hu: "a #{index} tok határideje lejárt, már csak visszatéríteni lehet" },
  hint_NotExpired: { en: "the deadline of pod #{index} has not passed yet", hu: "a #{index} tok határideje még nem járt le" },
  hint_WrongSecret: { en: "the secret does not belong to committed hash #{index}", hu: "a titok nem a #{index} lekötött hash-éhez tartozik" },
  hint_NothingToWithdraw: { en: "there is no withdrawable income", hu: "nincs kivehető bevétel" },
  hint_UnknownSpecimen: { en: "there is no specimen #{id}", hu: "nincs #{id} példány" },
};

const MULTICALL = "0xcA11bde05977b3631167028862bE2a173976CA11"; // the same address on every chain (on anvil: copied)
const SLOTS = 5;
const BATCH = 10; // the house commits this many hashes at once
const HEX32 = /^0x[0-9a-fA-F]{64}$/;
const DAY = 24 * 3600;
const STATUS = ["none", "pending", "revealed", "refunded"]; // the contract's Status enum

// The draw's bounds (w mod 10,000): below 6000 Common, below 9000 Rare, below 9900 Epic, otherwise Legendary.
// base: the ids before the rarity, n: its specimen count. Ids 1–8 Common, 9–14 Rare, 15–18 Epic, 19–20 Legendary.
const RAR = [{ bps: 6000, n: 8, base: 0 }, { bps: 3000, n: 6, base: 8 }, { bps: 900, n: 4, base: 14 }, { bps: 100, n: 2, base: 18 }];
const CUM = [6000, 9000, 9900, 10000];
const rarityOf = (id) => (id <= 8 ? 0 : id <= 14 ? 1 : id <= 18 ? 2 : 3);
// The 20 specimens and their families, as in the contract (specimen(id) returns the same).
const NAMES = [
  "Moss Bead", "Dew Sprout", "Ribbon Fern", "Puff Cap", "Thread Mold", "Lantern Spore", "Pebble Mite", "Dust Hopper",
  "Prism Lily", "Echo Fern", "Mirror Morel", "Ink Veil", "Reef Drifter", "Hollow Beetle",
  "Phase Orchid", "Folded Vine", "Void Mycelium", "Orbit Jelly",
  "Tesseract Bloom", "Hypercube Hydra",
];
const FAMILY_OF = "00011122001122001202";
const FAMILIES = ["Flora", "Fungi", "Fauna"];
const ICONS = [
  '<path d="M5 19c0-8 6-14 14-14 0 8-6 14-14 14Z"/><path d="M5 19l9-9M10 14h4M12 12V8"/>',
  '<path d="M3.5 12a8.5 7 0 0 1 17 0Z"/><path d="M9.5 12v6.5a2.5 2.5 0 0 0 5 0V12"/><circle cx="9" cy="8.5" r="1"/><circle cx="14.5" cy="7.5" r="1"/>',
  '<ellipse cx="12" cy="14.5" rx="5" ry="6"/><circle cx="12" cy="6.5" r="2"/><path d="M12 8.5v12M10.5 5 8.5 3M13.5 5l2-2M7 12H4M7 16.5H4.5M17 12h3M17 16.5h2.5"/>',
];

// Gas for the notes under the buttons (the wallet estimates the real limit).
const GAS = { approve: 50_000n, open: 190_000n, reveal: 230_000n, refund: 70_000n, commit: 290_000n, withdraw: 60_000n };

// Our own wallets get a name instead of a long address. The deployer (gardener) comes from the deployment file.
const DEMO_WALLETS = {
  "0x2C0dD12049d7ec7aA71Df4E4E3C47b9aF97719b9": "demo-1",
  "0xcF1790E29659A6b2e6f5648c6559b72D3E70B968": "demo-2",
};

const POD_EVENTS = [
  "event Committed(uint256 indexed firstIndex, uint256 count)",
  "event Opened(uint256 indexed index, address indexed player, bytes32 seed)",
  "event Revealed(uint256 indexed index, address indexed player, bytes32 secret, uint256[5] ids, uint8 sinceEpicBefore, uint8 sinceLegendaryBefore)",
  "event Refunded(uint256 indexed index, address indexed player)",
  "event Withdrawn(address indexed to, uint256 amount)",
];
const ERC20_ERRORS = [
  "error ERC20InsufficientBalance(address sender, uint256 balance, uint256 needed)",
  "error ERC20InsufficientAllowance(address spender, uint256 allowance, uint256 needed)",
];
const POD_ABI = [
  "function owner() view returns (address)",
  "function price() view returns (uint256)",
  "function revealTimeout() view returns (uint256)",
  "function pityEpic() view returns (uint8)",
  "function pityLegendary() view returns (uint8)",
  "function commitmentCount() view returns (uint256)",
  "function openingCount() view returns (uint256)",
  "function pendingCount() view returns (uint256)",
  "function freeBalance() view returns (uint256)",
  "function commitments(uint256 index) view returns (bytes32)",
  "function openings(uint256 index) view returns (address player, uint64 openedAt, uint8 status, bytes32 seed)",
  "function pendingOf(address player) view returns (uint256)",
  "function pity(address player) view returns (uint8 sinceEpic, uint8 sinceLegendary)",
  "function balanceOfBatch(address[] accounts, uint256[] ids) view returns (uint256[])",
  "function draw(bytes32 secret, bytes32 seed, uint256 index, address player, uint256 sinceEpic, uint256 sinceLegendary) view returns (uint256[5] ids)",
  "function commit(bytes32[] hashes)",
  "function open(uint256 index, bytes32 seed)",
  "function reveal(uint256 index, bytes32 secret) returns (uint256[5] ids)",
  "function refund(uint256 index)",
  "function withdraw() returns (uint256 amount)",
  ...POD_EVENTS,
  "error EmptyBatch()",
  "error ZeroCommitment(uint256 index)",
  "error WrongIndex(uint256 expected)",
  "error NoCommitment()",
  "error AlreadyPending(uint256 index)",
  "error NotPending(uint256 index)",
  "error RevealExpired(uint256 index)",
  "error NotExpired(uint256 index)",
  "error WrongSecret(uint256 index)",
  "error NothingToWithdraw()",
  "error UnknownSpecimen(uint256 id)",
  "error OwnableUnauthorizedAccount(address account)",
  "error SafeERC20FailedOperation(address token)",
  ...ERC20_ERRORS,
];
const TOKEN_ABI = [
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

const podI = new ethers.Interface(POD_ABI);
const tokenI = new ethers.Interface(TOKEN_ABI);
const multicallI = new ethers.Interface(MULTICALL_ABI);
const eventsI = new ethers.Interface(POD_EVENTS);
const multicall = new ethers.Contract(MULTICALL, MULTICALL_ABI, provider);

let D = null; // the deployment file: contract addresses and the start block

// The page state. `data` is the last load (see load). The master secret lives only here, in this tab's memory.
const state = {
  account: null,
  data: null,
  view: "pod", cur: null, colf: "all",
  seed: randomHex(),
  master: null, masterNew: false, masterSaved: false,
  vin: null, vMiss: null, animate: null,
};

// ---------- Helpers ----------

function randomHex() {
  return ethers.hexlify(crypto.getRandomValues(new Uint8Array(32)));
}
function nameOf(address) {
  const names = { [D.deployer]: "gardener", [D.seedPod]: "SeedPod", ...DEMO_WALLETS };
  return names[address] ?? null;
}
const walletLabel = (address) => (nameOf(address) ?? short(address)) + (address === state.account ? ` (${t("you")})` : "");
const whoHtml = (address) => addrLink(address, walletLabel(address));
const fmtP = (wei) => fmt(toNum(wei));
const priceText = () => `${fmtP(state.data.price)} POLLEN`;
const pct = (n, digits = 2) => (n * 100).toLocaleString(locale(), { maximumFractionDigits: digits }) + "%";
const mono = (text) => `<span class="mono">${esc(text)}</span>`;
const range = (n) => Array.from({ length: n }, (_, i) => i);
const badge = (cls, text) => `<span class="badge ${cls}">${text}</span>`;
const kv = (k, v, cls = "") => `<div><span class="k">${k}</span><span class="v ${cls}">${v}</span></div>`;
const banner = (cls, icon, title, body) => `<div class="banner ${cls}"><span class="b-ic">${icon}</span><div><strong>${title}</strong>${body}</div></div>`;
const connectBtn = (cls = "btn btn-primary btn-block") => `<button class="${cls}" data-action="connect">${t("connect")}</button>`;
// A main button's place: connect first, then the right network, then the button itself.
function actionBtn(html, cls = "btn btn-primary btn-block") {
  if (!state.account) return connectBtn(cls);
  if (!onRightChain()) return `<button class="${cls}" data-action="switch-net">${t("switch_net")}</button>`;
  return html;
}
const rName = (r) => t(`r${r}`);
const gasCost = (gas) => `${fmt(toNum(gas * (state.data?.basefee || 100_000_000n)))} ${CHAIN.currency.symbol}`;
const gasLine = (gas) => t("gas_line", { n: fmt(Number(gas) / 1000), cost: gasCost(gas) });
// The exact amount with the language's decimal mark (for "done" messages).
function exact(wei) {
  const text = ethers.formatUnits(wei, 18).replace(/\.0$/, "");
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
const dateText = (time) => (time ? new Date(time * 1000).toLocaleString(locale()) : "?");

// The chain's time: the block time read at loading, plus the time since. (On a local test chain the clock can be
// moved forward, so the computer's clock is not used for the deadlines.)
function now() {
  if (!state.data) return Date.now() / 1000;
  return state.data.chainNow + (Date.now() - state.data.loadedAt) / 1000;
}
const deadlineOf = (o) => o.openedAt + state.data.timeout;
const leftSec = (o) => deadlineOf(o) - now();
// The contract allows the reveal up to the deadline second, and the refund only after it.
const expired = (o) => leftSec(o) < 0;
function mmss(s) {
  const v = Math.max(0, Math.floor(s));
  const h = Math.floor(v / 3600), m = Math.floor((v % 3600) / 60), sec = String(v % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}
// A countdown the per-second tick keeps current.
const leftSpan = (o) => `<span data-left="${deadlineOf(o)}">${mmss(leftSec(o))}</span>`;
const within = () => (state.data.timeout === 3600 ? t("hours1") : t("within", { n: Math.round(state.data.timeout / 60) }));
const timeoutText = () => (getLang() === "hu" ? `${Math.round(state.data.timeout / 60)} perc` : `${Math.round(state.data.timeout / 60)} minutes`);
const art = (n) => (/^(1|5\d*)$/.test(String(n)) ? "az" : "a"); // Hungarian article: az 5., a 10.

// Which pods this wallet has already looked at (for the "new" flag and the flip animation), kept in the browser.
const seenKey = () => `pod-seen:${D.seedPod}:${state.account ?? "none"}`;
function seenSet() {
  try {
    return new Set(JSON.parse(localStorage.getItem(seenKey()) ?? "[]"));
  } catch {
    return new Set();
  }
}
function markSeen(index) {
  const seen = seenSet();
  if (seen.has(index)) return;
  seen.add(index);
  try {
    localStorage.setItem(seenKey(), JSON.stringify([...seen]));
  } catch {
    // no storage in private mode: we remember only during this page load
  }
}

const podC = () => new ethers.Contract(D.seedPod, POD_ABI, provider);
const isHouse = () => !!state.account && state.account === state.data.owner;
const myPending = () => (state.data.myPending > 0 ? state.data.openings[state.data.myPending - 1] ?? null : null);
const best = (o) => Math.max(...o.ids.map(rarityOf));

// Error arguments in readable form for the hint texts (see errorText in common.js).
const indexArg = ([index]) => ({ index: String(index) });
Object.assign(errorFormats, {
  ZeroCommitment: indexArg, AlreadyPending: indexArg, NotPending: indexArg, RevealExpired: indexArg,
  NotExpired: indexArg, WrongSecret: indexArg,
  WrongIndex: ([expected]) => ({ expected: String(expected) }),
  UnknownSpecimen: ([id]) => ({ id: String(id) }),
});

// ---------- The draw: exactly as the contract's draw() ----------

const coder = ethers.AbiCoder.defaultAbiCoder();
const kec = (types, values) => ethers.keccak256(coder.encode(types, values));
const secretOf = (master, i) => kec(["bytes32", "uint256"], [master, i]); // the house's i-th secret from its master
const commitOf = (secret) => kec(["bytes32"], [secret]); // the committed hash

// before: the player's two counters before the reveal ({ e, l }); rules: the two pity thresholds.
function draw(secret, seed, index, player, before, rules = state.data) {
  const rand = kec(["bytes32", "bytes32", "uint256", "address", "address", "uint256"], [secret, seed, index, player, D.seedPod, CHAIN.id]);
  const slots = range(SLOTS).map((k) => {
    const w = BigInt(kec(["bytes32", "uint256"], [rand, k]));
    const roll = Number(w % 10000n);
    const r = CUM.findIndex((c) => roll < c);
    const pick = Number((w / 10000n) % BigInt(RAR[r].n));
    return { k, w, roll, r, natR: r, pick, id: RAR[r].base + pick + 1, pity: null };
  });
  const hasE = slots.some((s) => s.r >= 2), hasL = slots.some((s) => s.r === 3), last = slots[SLOTS - 1];
  const lift = (r) => {
    const pick = Number((last.w / 10000n) % BigInt(RAR[r].n));
    Object.assign(last, { r, pick, id: RAR[r].base + pick + 1, pity: r });
  };
  if (!hasL && before.l + 1 >= rules.pityL) lift(3); // the 10th pod without a Legendary: the last slot is Legendary
  else if (!hasE && before.e + 1 >= rules.pityE) lift(2); // the 5th pod without an Epic: the last slot is Epic
  return { rand, slots, after: afterOf(slots.map((s) => s.id), before) };
}
// The counters after the reveal: zero if an Epic (or better) or a Legendary came, otherwise one more.
function afterOf(ids, before) {
  const gotE = ids.some((id) => rarityOf(id) >= 2), gotL = ids.some((id) => rarityOf(id) === 3);
  return { e: gotE ? 0 : before.e + 1, l: gotL ? 0 : before.l + 1 };
}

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

// The pod's events since the deployment, in one call. We ask the RPC directly, because ethers' Log object drops
// blockTimestamp, which the node does return.
async function getLogs() {
  const topics = [[]];
  eventsI.forEachEvent((event) => topics[0].push(event.topicHash));
  const logs = await provider.send("eth_getLogs", [{ address: D.seedPod, topics, fromBlock: ethers.toQuantity(D.startBlock), toBlock: "latest" }]);
  return logs.map((log) => {
    const parsed = eventsI.parseLog(log);
    return { name: parsed.name, args: parsed.args, time: log.blockTimestamp ? Number(log.blockTimestamp) : null, tx: log.transactionHash };
  });
}

// The whole state, read again: two Multicall3 calls and one eth_getLogs.
async function load(account) {
  const owner = account ?? ethers.ZeroAddress; // without a wallet the zero address's balances (0) keep the code simple
  const ids = range(NAMES.length).map((i) => i + 1);
  const P = D.seedPod;
  const [[own, price, timeout, pityE, pityL, nCommit, nOpen, nPending, free, podBal, chainNow, basefee, bal, allow, pend, myPity, held], logs] =
    await Promise.all([
      readMany([
        [P, podI, "owner"], [P, podI, "price"], [P, podI, "revealTimeout"], [P, podI, "pityEpic"], [P, podI, "pityLegendary"],
        [P, podI, "commitmentCount"], [P, podI, "openingCount"], [P, podI, "pendingCount"], [P, podI, "freeBalance"],
        [D.pollen, tokenI, "balanceOf", [P]],
        [MULTICALL, multicallI, "getCurrentBlockTimestamp"], [MULTICALL, multicallI, "getBasefee"],
        [D.pollen, tokenI, "balanceOf", [owner]], [D.pollen, tokenI, "allowance", [owner, P]],
        [P, podI, "pendingOf", [owner]], [P, podI, "pity", [owner]],
        [P, podI, "balanceOfBatch", [ids.map(() => owner), ids]],
      ]),
      getLogs(),
    ]);
  if (nCommit === null || price === null) throw new Error(t("err_pod"));
  const nc = Number(nCommit), no = Number(nOpen);
  const r = await readMany([...range(nc).map((i) => [P, podI, "commitments", [i]]), ...range(no).map((i) => [P, podI, "openings", [i]])]);

  const opened = new Map(), revealed = new Map(), refunded = new Map(), withdrawals = [];
  for (const e of logs) {
    const a = e.args;
    if (e.name === "Opened") opened.set(Number(a.index), e);
    else if (e.name === "Revealed") revealed.set(Number(a.index), e);
    else if (e.name === "Refunded") refunded.set(Number(a.index), e);
    else if (e.name === "Withdrawn") withdrawals.push(a.amount);
  }

  const data = {
    owner: own, price, timeout: Number(timeout), pityE: Number(pityE), pityL: Number(pityL),
    commits: r.slice(0, nc), pendingCount: Number(nPending), free: free ?? 0n, podBal: podBal ?? 0n,
    withdrawn: withdrawals.reduce((s, x) => s + x, 0n),
    chainNow: Number(chainNow ?? Math.floor(Date.now() / 1000)), loadedAt: Date.now(),
    basefee: basefee ?? 0n, bal: bal ?? 0n, allow: allow ?? 0n,
    myPending: Number(pend ?? 0n), myPity: { e: Number(myPity?.sinceEpic ?? 0), l: Number(myPity?.sinceLegendary ?? 0) },
    held: Array.from(held ?? ids.map(() => 0n), Number),
  };

  // The openings: the status from the contract, the secret, the specimens and the counters from the Revealed event.
  const got = new Map(); // per wallet, which specimens it already got from pods (for the "new" flag)
  data.openings = r.slice(nc).map((o, i) => {
    const op = opened.get(i), rv = revealed.get(i), rf = refunded.get(i);
    const x = {
      index: i, player: o?.player ?? ethers.ZeroAddress, openedAt: Number(o?.openedAt ?? 0), status: STATUS[Number(o?.status ?? 0)], seed: o?.seed ?? ethers.ZeroHash,
      openTx: op?.tx ?? null, revAt: rv?.time ?? null, revTx: rv?.tx ?? null, refAt: rf?.time ?? null, refTx: rf?.tx ?? null,
    };
    if (x.status === "revealed" && rv) {
      x.secret = rv.args.secret;
      x.ids = Array.from(rv.args.ids, Number);
      x.before = { e: Number(rv.args.sinceEpicBefore), l: Number(rv.args.sinceLegendaryBefore) };
      x.after = afterOf(x.ids, x.before);
      // Recomputed: so the page sees which slot came from the guarantee. If it ever differed, the chain's specimens stay.
      const d = draw(x.secret, x.seed, i, x.player, x.before, data);
      x.slots = d.slots;
      x.match = d.slots.every((s, k) => s.id === x.ids[k]);
      const mine = got.get(x.player) ?? new Set();
      x.isNew = x.ids.map((id) => !mine.has(id) && (mine.add(id), true));
      got.set(x.player, mine);
    } else if (x.status === "revealed") {
      x.status = "pending"; // the event is not indexed yet: shown as waiting until the next load
    }
    return x;
  });
  return data;
}

// ---------- Views ----------

function subnavHtml() {
  const v = state.view === "opening" ? "mine" : state.view;
  const link = (id) => `<a href="#${id}" class="${v === id ? "active" : ""}">${t(`v_${id}`)}</a>`;
  return `<nav class="subnav">${["pod", "mine", "library", "verify", "house"].map(link).join("")}</nav>`;
}

function statusBadge(o) {
  if (o.status === "revealed") return badge("good", t("st_revealed"));
  if (o.status === "refunded") return badge("neutral", t("st_refunded"));
  return expired(o) ? badge("bad", t("st_expired")) : badge("warn", t("st_pending", { left: leftSpan(o) }));
}

function spCard(id, { count = 0, dim = false, isNew = false, pity = null, mini = false } = {}) {
  const r = rarityOf(id), fam = Number(FAMILY_OF[id - 1]);
  const flags = (isNew ? `<span class="sp-flag new">${t("f_new")}</span>` : "") + (pity !== null ? `<span class="sp-flag pity">${t("f_pity")}</span>` : "");
  return `<div class="sp r${r}${dim ? " dim" : ""}${mini ? " mini" : ""}" title="#${id} ${esc(NAMES[id - 1])} · ${rName(r)} · ${FAMILIES[fam]}">
    <div class="sp-top"><span>#${id}</span>${mini ? "" : `<span class="sp-r">${rName(r)}</span>`}</div>
    <svg class="sp-ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[fam]}</svg>
    <b class="sp-name">${esc(NAMES[id - 1])}</b>
    ${mini ? "" : `<small class="sp-fam">${FAMILIES[fam]}</small>`}
    ${flags ? `<div class="sp-flags">${flags}</div>` : ""}
    ${count > 1 ? `<span class="sp-count">×${count}</span>` : ""}
  </div>`;
}
const minis = (o) => `<div class="minis">${o.ids.map((id, i) => spCard(id, { mini: true, pity: o.slots[i].pity, isNew: o.isNew[i] })).join("")}</div>`;

// ----- The pod -----

// What prevents opening now (a banner), or null.
function podBlock() {
  const d = state.data, next = d.openings.length;
  if (next >= d.commits.length) return banner("bad", "!", t("bl_nohash_h"), t(d.commits.length ? "bl_nohash_p" : "bl_nohash_p0"));
  if (!state.account) return banner("info", "i", t("bl_wallet_h"), t("bl_wallet_p"));
  const p = myPending();
  if (p) {
    const link = ` <a href="#opening/${p.index}">${t("bl_go")}</a>`;
    return expired(p)
      ? banner("bad", "!", t("bl_exp_h", { i: p.index }), t("bl_exp_p", { within: within(), price: priceText() }) + link)
      : banner("warn", "…", t("bl_wait_h", { i: p.index }), t("bl_wait_p", { left: leftSpan(p) }) + link);
  }
  if (d.bal < d.price) return banner("bad", "!", t("bl_bal_h"), t("bl_bal_p", { price: priceText(), have: fmtP(d.bal) }));
  return null;
}

const POD_ART = `<svg class="pod-art" viewBox="0 0 200 190" aria-hidden="true">
  <path d="M100 28c-4-12 2-22 14-24" fill="none" stroke="var(--accent)" stroke-width="5" stroke-linecap="round"/>
  <path d="M62 52c-10-14-30-14-36-4 14 2 26 4 36 4Z" fill="var(--accent-2)" opacity=".75"/>
  <path d="M100 26C150 46 176 104 152 150c-16 30-88 30-104 0C24 104 50 46 100 26Z" fill="var(--accent)"/>
  <path d="M100 34v140" stroke="var(--accent-ink)" stroke-width="3" opacity=".25"/>
  <circle cx="86" cy="64" r="11" fill="var(--r-c)" stroke="var(--accent-ink)" stroke-width="2"/>
  <circle cx="115" cy="86" r="11" fill="var(--r-r)" stroke="var(--accent-ink)" stroke-width="2"/>
  <circle cx="85" cy="108" r="11" fill="var(--r-c)" stroke="var(--accent-ink)" stroke-width="2"/>
  <circle cx="115" cy="130" r="11" fill="var(--r-e)" stroke="var(--accent-ink)" stroke-width="2"/>
  <circle cx="100" cy="154" r="12" fill="var(--r-l)" stroke="var(--accent-ink)" stroke-width="2"/>
</svg>`;

function viewPod() {
  const d = state.data, a = state.account, next = d.openings.length, blk = podBlock();
  const hasHash = next < d.commits.length, allowOk = d.allow >= d.price, seedOk = HEX32.test(state.seed);
  const price = priceText();
  const feed = d.openings.slice(-6).reverse().map((o) => `<div><span class="who"><a href="#opening/${o.index}">#${o.index}</a> · ${whoHtml(o.player)}</span><span>${
    o.status === "revealed" ? `<span class="muted">${t("feed_best")}</span> <span class="rdot rc${best(o)}"></span>${rName(best(o))}${best(o) === 3 ? "!" : ""}`
    : o.status === "refunded" ? `<span class="muted">${t("feed_refunded")}</span>` : `<span class="muted">${t("feed_wait", { ago: ago(o.openedAt) })}</span>`}</span></div>`).join("");
  const btn = !allowOk
    ? `<button class="btn btn-primary btn-block" data-action="approve" ${blk ? "disabled" : ""}>${t("b_approve", { price })}</button>`
    : `<button class="btn btn-primary btn-block" data-action="open" ${blk || !seedOk ? "disabled" : ""}>${t("b_open", { price })}</button>`;
  return `
  <div class="phead"><div><h1>${t("h_pod")}</h1><p>${t("p_pod", { n: SLOTS })}</p></div></div>
  <div class="lgrid">
    <div class="lmain">
      <div class="card card-pad">
        <div class="podbox">
          ${POD_ART}
          <div>
            <div class="badges">${badge("accent", t("b_specimens", { n: SLOTS }))} ${badge("neutral", t("b_revealin", { within: within() }))}</div>
            <div class="price">${price} <small class="muted">${t("per_pod")}</small></div>
            <div class="kv">
              ${a ? kv(t("k_balance"), `${fmtP(d.bal)} POLLEN`) : ""}
              ${kv(t("k_index"), hasHash ? `#${next}` : t("k_none_free"), hasHash ? "" : "bad")}
              ${hasHash ? kv(t("k_hash"), mono(d.commits[next])) : ""}
              ${kv(t("k_free"), t("pcs", { n: Math.max(0, d.commits.length - next) }))}
            </div>
            <label class="field">${t("f_seed")}
              <span class="inrow"><input class="mono" data-seed value="${esc(state.seed)}" spellcheck="false" autocomplete="off"><button class="btn btn-sm" data-action="newseed">${t("b_newseed")}</button></span>
              <span class="help">${t("seed_help")}</span>
              <span class="ferr" id="seederr">${seedOk ? "" : t("seed_err")}</span>
            </label>
          </div>
        </div>
        ${a && isHouse() ? banner("warn", "!", t("house_h"), t("house_p")) : ""}
        ${blk || ""}
        ${a ? `<ol class="steps">
          <li data-n="1" class="${allowOk ? "done" : "now"}">${t("st_appr", { price })}</li>
          <li data-n="2" class="${allowOk ? "now" : ""}">${t("st_open", { i: next })}</li>
        </ol>` : ""}
        <div style="${a ? "" : "margin-top:14px"}">${actionBtn(btn)}</div>
        ${a ? `<small style="margin-top:8px">${gasLine(allowOk ? GAS.open : GAS.approve + GAS.open)}</small>` : ""}
        <details class="explain"><summary>${t("ex1_h")}</summary><p>${t("ex1_p", { timeout: timeoutText(), price })}</p></details>
        <details class="explain"><summary>${t("ex2_h")}</summary><p>${t("ex2_p", { i: next })}</p></details>
        <details class="explain"><summary>${t("ex3_h")}</summary><p>${t("ex3_p")}</p></details>
      </div>
      <div class="flow">
        ${[1, 2, 3, 4].map((n) => {
          const w = within();
          const body = t(`fl${n}_p`, { price, n: SLOTS, within: n === 3 && getLang() === "hu" ? w[0].toUpperCase() + w.slice(1) : w });
          return `<div class="card"><span class="n">${n}</span><b>${t(`fl${n}_h`)}</b><p>${body}</p></div>`;
        }).join("")}
      </div>
    </div>
    <div class="lcol">
      <div class="card card-pad">
        <div class="card-head"><h2>${t("odds_h")}</h2><small>${t("odds_sub")}</small></div>
        <div class="oddbar">${RAR.map((r, i) => `<span class="rc${i}" style="width:${r.bps / 100}%"></span>`).join("")}</div>
        <table class="odds"><tr><th>${t("o_rarity")}</th><th>${t("o_slot")}</th><th>${t("o_kinds")}</th><th>${t("o_avg")}</th></tr>
          ${RAR.map((r, i) => `<tr><td><span class="rdot rc${i}"></span>${rName(i)}</td><td>${pct(r.bps / 1e4)}</td><td>${r.n}</td><td>${fmt((r.bps / 1e4) * SLOTS)}</td></tr>`).join("")}
        </table>
        <div class="kv">
          ${kv(t("o_epic"), pct(1 - 0.9 ** SLOTS))}
          ${kv(t("o_leg"), pct(1 - 0.99 ** SLOTS))}
          ${kv(t("o_one"), pct(0.01 / RAR[3].n, 3))}
        </div>
        <p class="note">${t("o_note")}</p>
      </div>
      ${a ? `<div class="card card-pad">
        <div class="card-head"><h2>${t("pity_h")}</h2><small>${t("pity_sub")}</small></div>
        ${pityBox(2, d.myPity.e, d.pityE)}
        ${pityBox(3, d.myPity.l, d.pityL)}
        <p class="note" style="margin-top:14px">${t("pity_note")}</p>
      </div>` : ""}
      <div class="card card-pad">
        <div class="card-head"><h2>${t("feed_h")}</h2><small>${t("feed_sub")}</small></div>
        ${feed ? `<div class="feed">${feed}</div>` : `<p class="note">${t("feed_none")}</p>`}
      </div>
    </div>
  </div>`;
}

function pityBox(r, cnt, N) {
  const segs = range(N).map((i) => `<span class="${i < cnt ? "on" : i === N - 1 ? "goal" : ""}"></span>`).join("");
  const txt = cnt >= N - 1 ? t(`pity_next${r}`)
    : (cnt ? t("pity_since", { n: cnt, r: rName(r) }) : "") + t("pity_left", { left: N - 1 - cnt, r: rName(r), N, art: art(N) });
  return `<div class="pity rc${r}"><div class="pity-head"><span><span class="rdot"></span>${t("pity_name", { r: rName(r) })}</span><span>${cnt} / ${N}</span></div>
    <div class="pity-segs" style="--n:${N}">${segs}</div><p>${txt}</p></div>`;
}

// ----- My pods -----

function viewMine() {
  const d = state.data, a = state.account;
  if (!a) return `<div class="phead"><div><h1>${t("h_mine")}</h1></div></div><div class="card empty"><p>${t("mine_connect")}</p>${connectBtn("btn btn-primary")}</div>`;
  const list = d.openings.filter((o) => o.player === a).reverse();
  const nrev = list.filter((o) => o.status === "revealed").length;
  const seen = seenSet(), price = priceText();
  const rows = list.map((o) => `<div class="orow">
      <div class="orow-head"><div><b>${t("pod_n", { i: o.index })}</b> <span class="muted">· ${ago(o.openedAt)}</span></div><div class="badges">${statusBadge(o)}<a class="btn btn-sm" href="#opening/${o.index}">${t("details")}</a></div></div>
      ${o.status === "revealed" ? (seen.has(o.index) ? minis(o) : `<p class="note">${badge("good", t("f_new"))} ${t("m_unseen")} <a class="btn btn-sm btn-primary" href="#opening/${o.index}">${t("m_look")}</a></p>`)
        : o.status === "refunded" ? `<p class="note">${t("m_refunded", { within: within(), price, ago: ago(o.refAt) })}</p>`
        : expired(o) ? `<p class="note">${t("m_expired")} ${actionBtn(`<button class="btn btn-sm btn-primary" data-action="refund" data-id="${o.index}">${t("b_refund", { price })}</button>`, "btn btn-sm btn-primary")}</p>`
        : `<p class="note">${t("m_wait", { left: leftSpan(o), price })}</p>`}
    </div>`).join("");
  return `<div class="phead"><div><h1>${t("h_mine")}</h1><p>${t("p_mine")}</p></div><a class="btn btn-primary" href="#pod">${t("go_pod")}</a></div>
    <div class="strip">
      <div class="card"><small>${t("s_opened")}</small><b>${list.length}</b></div>
      <div class="card"><small>${t("s_got")}</small><b>${nrev * SLOTS}</b></div>
      <div class="card"><small>${t("s_pity_e")}</small><b>${d.myPity.e} / ${d.pityE}</b></div>
      <div class="card"><small>${t("s_pity_l")}</small><b>${d.myPity.l} / ${d.pityL}</b></div>
    </div>
    <div class="card">${rows || `<div class="empty"><p>${t("mine_none")}</p><a class="btn btn-primary" href="#pod">${t("go_pod")}</a></div>`}</div>`;
}

// ----- One pod -----

function viewOpening() {
  const d = state.data, o = d.openings[state.cur], mine = o.player === state.account, price = priceText();
  let body;
  if (o.status === "revealed") {
    const anim = !seenSet().has(o.index) || state.animate === o.index;
    if (mine) markSeen(o.index);
    state.animate = null;
    const nNew = o.isNew.filter(Boolean).length, b = best(o), last = o.slots[SLOTS - 1];
    body = `<div class="reveal">${o.ids.map((id, i) => `<div class="flip${anim ? "" : " open"}" ${anim ? "data-anim" : ""} style="--d:${(i * 0.45).toFixed(2)}s">
        <div class="flip-in"><div class="flip-face"><div class="sp-back">?</div></div><div class="flip-face flip-front">${spCard(id, { pity: o.slots[i].pity, isNew: o.isNew[i] })}</div></div></div>`).join("")}</div>
      <div class="sumline ${anim ? "late" : ""}" style="--d:${anim ? "2.7s" : "0s"}">
        <span>${t("sum_best")} <b><span class="rdot rc${b}"></span>${rName(b)}</b></span>
        <span>${nNew ? t("sum_new", { n: nNew }) : t("sum_dup")}</span>
        ${last.pity !== null ? `<span>${badge("info", t("f_pity"))} ${t(`sum_pity${last.pity}`, { n: last.pity === 3 ? o.before.l : o.before.e })}</span>` : ""}
        <span class="grow"></span>
        <button class="btn btn-sm" data-action="replay" data-id="${o.index}">${t("b_replay")}</button>
        <a class="btn btn-sm" href="#verify/${o.index}">${t("b_verify")}</a>
      </div>
      ${o.match ? "" : banner("bad", "!", t("mismatch_h"), t("mismatch_p"))}`;
  } else if (o.status === "refunded") {
    body = `<div class="empty"><p>${t("o_refunded1", { price, who: whoHtml(o.player), ago: ago(o.refAt) })}</p><p class="muted">${t("o_refunded2", { i: o.index })}</p></div>`;
  } else {
    const refundBtn = state.account
      ? ` ${actionBtn(`<button class="btn btn-sm btn-primary" data-action="refund" data-id="${o.index}">${t(mine ? "b_refund" : "b_refund_other", { price })}</button>`, "btn btn-sm btn-primary")}`
      : "";
    body = `<div class="reveal waiting">${range(SLOTS).map((i) => `<div class="flip" style="--d:${(i * 0.2).toFixed(1)}s"><div class="flip-in"><div class="flip-face"><div class="sp-back">?</div></div></div></div>`).join("")}</div>
      ${expired(o)
        ? banner("bad", "!", t("o_exp_h"), t(mine ? "o_exp_mine" : "o_exp_other", { within: within(), price }) + refundBtn)
        : banner("info", "…", t("o_wait_h"), t(mine ? "o_wait_mine" : "o_wait_other", { left: leftSpan(o) }))}`;
  }
  const txOf = (time, tx) => `${dateText(time)}${tx ? ` · ${txLink(tx, t("tx_word"))}` : ""}`;
  const rows = [
    kv(t("d_player"), whoHtml(o.player)),
    kv(t("d_status"), statusBadge(o)),
    kv(t("d_opened"), txOf(o.openedAt, o.openTx)),
    o.status === "revealed" ? kv(t("d_revealed"), txOf(o.revAt, o.revTx))
      : o.status === "refunded" ? kv(t("d_refunded"), txOf(o.refAt, o.refTx))
      : kv(t("d_deadline"), `${dateText(deadlineOf(o))} (${expired(o) ? t("d_over") : t("d_left", { left: leftSpan(o) })})`),
    kv(t("d_hash"), mono(d.commits[o.index] ?? "")),
    kv(t("d_seed"), mono(o.seed)),
    o.status === "revealed" ? kv(t("d_secret"), mono(o.secret)) : kv(t("d_secret"), t(o.status === "refunded" ? "d_secret_never" : "d_secret_not"), "muted"),
    o.status === "revealed" ? kv(t("d_ce"), `${o.before.e} → ${o.after.e}`) : "",
    o.status === "revealed" ? kv(t("d_cl"), `${o.before.l} → ${o.after.l}`) : "",
  ].join("");
  return `<div class="phead"><div><a href="#mine">${t("back_mine")}</a><h1 style="margin-top:6px">${t("pod_n", { i: o.index })}</h1></div><div>${statusBadge(o)}</div></div>
    <div class="lmain"><div class="card card-pad">${body}</div><div class="card card-pad"><h2>${t("d_h")}</h2><div class="kv">${rows}</div></div></div>`;
}

// ----- Collection -----

function viewLibrary() {
  const d = state.data, a = state.account, h = a ? d.held : NAMES.map(() => 0), all = NAMES.length;
  const owned = h.filter((n) => n > 0).length, total = h.reduce((s, n) => s + n, 0);
  const show = (id) => !a || state.colf === "all" || (state.colf === "have" ? h[id - 1] : !h[id - 1]);
  const secs = RAR.map((r, ri) => {
    const ids = range(r.n).map((i) => r.base + i + 1);
    const cards = ids.filter(show);
    if (!cards.length) return "";
    const own = ids.filter((id) => h[id - 1]).length;
    return `<div class="raritysec"><h3><span class="rdot rc${ri}"></span>${rName(ri)} <small>${a ? `${own} / ${r.n}` : r.n}</small></h3>
      <div class="spgrid">${cards.map((id) => spCard(id, { count: h[id - 1], dim: !!a && !h[id - 1] })).join("")}</div></div>`;
  }).join("");
  const seg = [["all", "lf_all"], ["have", "lf_have"], ["miss", "lf_miss"]]
    .map(([k, key]) => `<button data-action="colf" data-f="${k}" class="${state.colf === k ? "active" : ""}">${t(key)}</button>`).join("");
  return `<div class="phead"><div><h1>${t("h_lib")}</h1><p>${a ? t("p_lib", { owned, all, total }) : t("p_lib_connect")}</p></div>${a ? `<div class="seg">${seg}</div>` : ""}</div>
    ${a ? `<div class="card card-pad" style="margin-bottom:16px"><div class="prog"><span style="width:${(owned / all) * 100}%"></span></div>
      <div class="proglab"><span>${t("lib_unlocked", { n: owned })}</span><span>${RAR.map((r, i) => `<span class="rdot rc${i}"></span>${range(r.n).filter((k) => h[r.base + k]).length}/${r.n}`).join(" &nbsp; ")}</span></div></div>` : ""}
    <div class="card card-pad">${secs || `<div class="empty"><p>${t("lib_empty")}</p></div>`}</div>
    <p class="note" style="margin-top:14px">${t("lib_note", { n: all })}</p>`;
}

// ----- Verify -----

function fillVerify(index) {
  const o = state.data.openings[index];
  state.vin = { id: String(index), secret: o.secret, seed: o.seed, player: o.player, e: String(o.before.e), l: String(o.before.l) };
}
// The input checked, or the list of its errors.
function parseVin() {
  const v = state.vin, d = state.data, errs = [];
  const id = Number(v.id), e = Number(v.e), l = Number(v.l);
  if (!(v.id !== "" && Number.isInteger(id) && id >= 0)) errs.push(t("ve_id"));
  if (!HEX32.test(v.secret)) errs.push(t("ve_secret"));
  if (!HEX32.test(v.seed)) errs.push(t("ve_seed"));
  if (!ethers.isAddress(v.player)) errs.push(t("ve_player"));
  if (!(v.e !== "" && v.l !== "" && Number.isInteger(e) && e >= 0 && e < 256 && Number.isInteger(l) && l >= 0 && l < 256)) errs.push(t("ve_counts"));
  if (errs.length) return { errs };
  return { id, secret: v.secret, seed: v.seed, player: ethers.getAddress(v.player.toLowerCase()), e, l, known: id < d.commits.length };
}

function viewVerify() {
  const d = state.data, rev = d.openings.filter((o) => o.status === "revealed");
  if (!rev.length) return `<div class="phead"><div><h1>${t("h_ver")}</h1></div></div><div class="card empty"><p>${t("ver_none")}</p></div>`;
  if (!state.vin) fillVerify(rev[rev.length - 1].index);
  const v = state.vin;
  const field = (k, label, help = "") => `<label class="field">${label}<input class="mono" data-vf="${k}" value="${esc(v[k])}" spellcheck="false" autocomplete="off">${help ? `<span class="help">${help}</span>` : ""}</label>`;
  return `<div class="phead"><div><h1>${t("h_ver")}</h1><p>${t("p_ver")}</p></div></div>
    ${state.vMiss === null ? "" : `<div style="margin-bottom:16px">${verifyMiss(state.vMiss, v.id)}</div>`}
    <div class="lgrid">
      <div class="card card-pad" id="vres">${vRes()}</div>
      <div class="card card-pad">
        <h2>${t("vin_h")}</h2>
        <label class="field">${t("vin_sel")}<select data-vsel>${rev.slice().reverse().map((o) => `<option value="${o.index}" ${String(o.index) === v.id ? "selected" : ""}>#${o.index} · ${esc(walletLabel(o.player))}</option>`).join("")}</select>
          <span class="help">${t("vin_sel_help")}</span></label>
        ${field("id", t("vin_id"))}
        ${field("secret", t("vin_secret"), t("vin_secret_help"))}
        ${field("seed", t("vin_seed"), t("vin_seed_help"))}
        ${field("player", t("vin_player"))}
        <div class="fgrid">${field("e", t("vin_e"))}${field("l", t("vin_l"))}</div>
        <div class="kv" style="margin-top:16px">${kv(t("vin_contract"), addrLink(D.seedPod))}${kv("chainId", CHAIN.id)}${kv(t("vin_pity"), t("vin_pity_v", { e: d.pityE, l: d.pityL }))}</div>
      </div>
    </div>`;
}

// When the pod asked for in the address is not revealed, say so. Otherwise the fields would silently show another pod.
function verifyMiss(index, shown) {
  const d = state.data, o = d.openings[index];
  const why = !o ? t("ver_miss_none", { n: d.openings.length }) : o.status === "refunded" ? t("ver_miss_ref") : t("ver_miss_wait");
  return banner("warn", "!", t("ver_miss_h", { i: index }), why + t("ver_miss_shown", { i: shown }));
}

function vRes() {
  const d = state.data, p = parseVin();
  if (p.errs) return `<h2>${t("vr_h")}</h2>${banner("bad", "!", t("vr_bad"), p.errs.map(esc).join(" "))}`;
  const ch = commitOf(p.secret), okC = p.known && ch === d.commits[p.id];
  const r = draw(p.secret, p.seed, p.id, p.player, { e: p.e, l: p.l });
  const o = d.openings[p.id], onChain = o?.status === "revealed" ? o.ids : null;
  const match = onChain && onChain.every((x, i) => x === r.slots[i].id);
  const ps = r.slots.find((s) => s.pity !== null);
  return `<h2>${t("vr_h")}</h2>
    <div class="vstep"><h3><span class="n">1</span>${t("vr1_h")}</h3>
      <div class="hexline"><span class="k">${t("vr1_k1")}</span><span class="mono">${ch}</span><span class="k">${t("vr1_k2", { i: p.id })}</span><span class="mono">${p.known ? d.commits[p.id] : t("vr1_none")}</span></div>
      <p class="${okC ? "ok" : "no"}" style="margin-top:8px">${t(okC ? "vr1_ok" : "vr1_no")}</p></div>
    <div class="vstep"><h3><span class="n">2</span>${t("vr2_h")}</h3>
      <div class="hexline"><span class="k">${t("vr2_k")}</span><span class="mono">${r.rand}</span></div></div>
    <div class="vstep"><h3><span class="n">3</span>${t("vr3_h", { n: SLOTS })}</h3>
      <div class="tablewrap"><table class="vt"><tr><th>${t("vr3_slot")}</th><th>${t("vr3_w")}</th><th>${t("vr3_roll")}</th><th>${t("vr3_r")}</th><th>${t("vr3_pick")}</th><th>${t("vr3_sp")}</th></tr>
        ${r.slots.map((s) => `<tr><td>${s.k + 1}.</td><td>${mono("0x" + s.w.toString(16).padStart(64, "0"))}</td><td>${s.roll}</td>
          <td><span class="rdot rc${s.natR}"></span>${rName(s.natR)}${s.pity !== null ? ` → <b>${rName(s.r)}</b>` : ""}</td><td>${s.pick} / ${RAR[s.r].n}</td><td>#${s.id} ${esc(NAMES[s.id - 1])}</td></tr>`).join("")}
      </table></div>
      <p class="note">${t("vr3_note")}</p></div>
    <div class="vstep"><h3><span class="n">4</span>${t("vr4_h")}</h3>
      <p>${t("vr4_before", { e: p.e, l: p.l })}${ps ? t(`vr4_lift${ps.pity}`, { N: ps.pity === 3 ? d.pityL : d.pityE, art: art(ps.pity === 3 ? d.pityL : d.pityE) }) : t("vr4_none")}${t("vr4_after", { e: r.after.e, l: r.after.l })}</p></div>
    <div class="vstep"><h3><span class="n">5</span>${t("vr5_h")}</h3>
      ${onChain ? `<p class="${match ? "ok" : "no"}" style="margin-bottom:10px">${match ? t("vr5_ok", { n: SLOTS, i: p.id }) : t("vr5_no", { i: p.id, ids: onChain.map((x) => "#" + x).join(", ") })}</p>`
        : `<p class="muted" style="margin-bottom:10px">${t("vr5_none", { i: p.id })}</p>`}
      <div id="vchain"></div>
      <div class="minis">${r.slots.map((s) => spCard(s.id, { mini: true, pity: s.pity })).join("")}</div></div>`;
}

// The contract's draw() with the same inputs (eth_call): does the chain compute the same?
let drawSeq = 0, drawTimer;
function chainDraw() {
  clearTimeout(drawTimer);
  drawTimer = setTimeout(run(async () => {
    const el = $("#vchain"), p = state.vin && parseVin();
    if (!el || !p || p.errs) return;
    const seq = ++drawSeq;
    el.innerHTML = `<p class="muted" style="margin-bottom:10px">${t("vc_ask")}</p>`;
    let html;
    try {
      const ids = Array.from(await podC().draw(p.secret, p.seed, p.id, p.player, p.e, p.l), Number);
      const mine = draw(p.secret, p.seed, p.id, p.player, { e: p.e, l: p.l }).slots.map((s) => s.id);
      html = ids.every((x, i) => x === mine[i])
        ? `<p class="ok" style="margin-bottom:10px">${t("vc_ok")}</p>`
        : `<p class="no" style="margin-bottom:10px">${t("vc_no", { ids: ids.map((x) => "#" + x).join(", ") })}</p>`;
    } catch (err) {
      html = `<p class="no" style="margin-bottom:10px">${t("vc_err", { err: esc(errorText(err)) })}</p>`;
    }
    if (seq === drawSeq && $("#vchain")) $("#vchain").innerHTML = html;
  }), 300);
}

// ----- The house -----

function masterCard() {
  const d = state.data, m = state.master;
  let body;
  if (m && state.masterNew && !d.commits.length) {
    body = `<p class="note">${t("ms_new_p")}</p>
      <div class="secretbox mono">${esc(m)}</div>
      <div class="inrow" style="margin-top:8px"><button class="btn btn-sm" data-action="copymaster">${t("ms_copy")}</button><button class="btn btn-sm" data-action="forget">${t("ms_drop")}</button></div>
      <label class="check"><input type="checkbox" data-saved ${state.masterSaved ? "checked" : ""}><span>${t("ms_saved")}</span></label>`;
  } else if (m) {
    body = `<div class="kv">${d.commits.length ? kv(t("ms_check"), t("ms_match"), "good") : kv(t("ms_check"), t("ms_nothing"), "muted")}</div>
      <button class="btn btn-sm" data-action="forget">${t("ms_forget")}</button>`;
  } else {
    body = `<label class="field">${t("ms_field")}<span class="inrow"><input type="password" class="mono" data-master spellcheck="false" autocomplete="off"><button class="btn btn-primary" data-action="loadmaster">${t("ms_load")}</button></span>
        <span class="ferr" id="merr"></span></label>
      ${d.commits.length ? "" : `<p class="note" style="margin-top:12px">${t("ms_can_new")} <button class="btn btn-sm" data-action="newmaster">${t("ms_new")}</button></p>`}`;
  }
  return `<div class="card card-pad">
    <div class="card-head"><h2>${t("ms_h")}</h2>${m ? badge("good", t("ms_loaded")) : badge("neutral", t("ms_not"))}</div>
    <p class="note">${t("ms_p")}</p>
    ${body}
  </div>`;
}

function viewHouse() {
  const d = state.data, house = isHouse(), next = d.openings.length, total = d.commits.length, free = total - next;
  const pend = d.openings.filter((o) => o.status === "pending");
  const reserved = BigInt(d.pendingCount) * d.price, m = state.master;
  const canCommit = !!m && (!state.masterNew || state.masterSaved || total > 0);
  const prow = (o) => `<div class="hrow"><span><a href="#opening/${o.index}">#${o.index}</a></span><span>${whoHtml(o.player)}<small>${ago(o.openedAt)}</small></span>
      <span>${expired(o) ? badge("bad", t("pend_expired")) : t("pend_left", { left: leftSpan(o) })}<small class="mono">${esc(t("d_seed"))} ${short(o.seed)}</small></span>
      <span>${expired(o) ? `<small>${t("pend_refund_only")}</small>`
        : house ? actionBtn(`<button class="btn btn-sm btn-primary" data-action="reveal" data-id="${o.index}" ${m ? "" : `disabled title="${esc(t("b_reveal_need"))}"`}>${t("b_reveal")}</button>`, "btn btn-sm btn-primary") : ""}</span></div>`;
  const ownerName = walletLabel(d.owner);
  return `<div class="phead"><div><h1>${t("h_house")}</h1><p>${t("p_house", { who: whoHtml(d.owner) })}</p></div></div>
    ${!house ? `<div style="margin-bottom:16px">${banner("info", "i", t("ro_h"), t("ro_p", { who: esc(ownerName) }))}</div>` : ""}
    <div class="lgrid">
      <div class="lmain">
        ${house ? masterCard() : ""}
        <div class="card card-pad">
          <div class="card-head"><h2>${t("pend_h")}</h2><small>${t("pend_n", { n: pend.length })}</small></div>
          ${pend.length ? `<div class="hrow head"><span>${t("ph_no")}</span><span>${t("ph_player")}</span><span>${t("ph_deadline")}</span><span></span></div>${pend.map(prow).join("")}`
            : `<p class="note">${t("pend_none")}</p>`}
          ${house && pend.length ? `<p class="note" style="margin-top:12px">${t("pend_note", { n: SLOTS })} ${gasLine(GAS.reveal)}</p>` : ""}
        </div>
      </div>
      <div class="lcol">
        <div class="card card-pad">
          <div class="card-head"><h2>${t("stock_h")}</h2><small>${total ? t("stock_range", { last: total - 1 }) : t("stock_empty")}</small></div>
          <div class="prog"><span style="width:${total ? (next / total) * 100 : 0}%"></span></div>
          <div class="proglab"><span>${t("stock_used", { n: next })}</span><span>${t("stock_free", { n: free })}</span></div>
          ${free < 3 ? banner("warn", "!", t(!total ? "stock_none_h" : free ? "stock_low_h" : "stock_out_h"), t("stock_low_p")) : ""}
          ${house ? `<div style="margin-top:14px">${actionBtn(`<button class="btn btn-block" data-action="commit" ${canCommit ? "" : "disabled"}>${t("b_commit", { n: BATCH, a: total, b: total + BATCH - 1 })}</button>`, "btn btn-block")}</div>
            <p class="note">${!m ? t("commit_need_m") : !canCommit ? t("commit_need_s") : `${t("commit_note", { n: BATCH })} ${gasLine(GAS.commit)}`}</p>` : ""}
        </div>
        <div class="card card-pad">
          <div class="card-head"><h2>${t("rev_h")}</h2></div>
          <div class="kv">
            ${kv(t("rev_bal"), `${fmtP(d.podBal)} POLLEN`)}
            ${kv(t("rev_res", { n: d.pendingCount }), `${fmtP(reserved)} POLLEN`, "muted")}
            ${kv(t("rev_free"), `${fmtP(d.free)} POLLEN`, d.free > 0n ? "good" : "")}
            ${kv(t("rev_out"), `${fmtP(d.withdrawn)} POLLEN`, "muted")}
          </div>
          <p class="note">${t("rev_note")}</p>
          ${house ? `<div style="margin-top:12px">${actionBtn(`<button class="btn btn-primary btn-block" data-action="withdraw" ${d.free > 0n ? "" : "disabled"}>${t("b_withdraw", { amount: `${fmtP(d.free)} POLLEN` })}</button>`)}</div>
            <small style="margin-top:8px">${gasLine(GAS.withdraw)}</small>` : ""}
        </div>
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
  if (state.view === "opening" && !state.data.openings[state.cur]) state.view = "mine";
  if (state.view === "verify") syncVerify();
  const views = { pod: viewPod, mine: viewMine, opening: viewOpening, library: viewLibrary, verify: viewVerify, house: viewHouse };
  main.innerHTML = subnavHtml() + views[state.view]();
  const anim = document.querySelectorAll(".flip[data-anim]");
  if (anim.length) requestAnimationFrame(() => requestAnimationFrame(() => anim.forEach((f) => f.classList.add("open"))));
  if (state.view === "verify") chainDraw();
}

// The view is in the address after # (#pod, #mine, #opening/<i>, #library, #verify/<i>, #house), so a reload keeps it.
function applyHash() {
  const [view, arg] = location.hash.slice(1).split("/");
  state.vMiss = null;
  if (view === "opening" && /^\d+$/.test(arg ?? "")) {
    state.view = "opening";
    state.cur = Number(arg);
  } else if (view === "verify") {
    state.view = "verify";
    state.vArg = /^\d+$/.test(arg ?? "") ? Number(arg) : null;
  } else state.view = ["mine", "library", "house"].includes(view) ? view : "pod";
}
// The pod asked for in #verify/<i> fills the fields once the data is there; a pod that is not revealed is named.
function syncVerify() {
  const i = state.vArg;
  if (i === null || i === undefined) return;
  state.vArg = null;
  const o = state.data.openings[i];
  if (o?.status === "revealed") return fillVerify(i);
  state.vMiss = i;
  const last = state.data.openings.findLast((x) => x.status === "revealed");
  if (last) fillVerify(last.index); // the banner names this pod, so its fields come fresh from the chain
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
  if (seq !== loadSeq) return; // a newer load started meanwhile: that one wins
  state.data = data;
  render();
}

// ---------- Transactions ----------

// One parsed event of the pod from a receipt, or null.
function findEvent(receipt, name) {
  for (const log of receipt.logs) {
    if (ethers.getAddress(log.address) !== D.seedPod) continue;
    try {
      const parsed = eventsI.parseLog(log);
      if (parsed?.name === name) return parsed.args;
    } catch {
      // not one of the pod's events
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

// Step 1: an allowance for exactly one pod. The opening is simulated first: if it has any other problem than the
// allowance (no hash, a pending pod), that shows now, and the wallet does not open for the allowance.
async function approveOpen() {
  const d = state.data;
  try {
    await podC().open.staticCall(d.openings.length, state.seed, { from: state.account });
  } catch (err) {
    if (!isAllowanceError(err)) throw err;
  }
  const token = new ethers.Contract(D.pollen, TOKEN_ABI, provider);
  const receipt = await send(t("lb_approve", { price: priceText() }), token, "approve", [D.seedPod, d.price]);
  await reload();
  toast(esc(t("dn_approve", { price: priceText() })), receipt.hash, 12000);
}

// Step 2: the opening with the next number and the seed in the field.
async function openPod() {
  if (!HEX32.test(state.seed)) throw new Error(t("e_seed"));
  const index = state.data.openings.length;
  const args = [index, state.seed];
  await podC().open.staticCall(...args, { from: state.account });
  const receipt = await send(t("lb_open", { i: index }), podC(), "open", args);
  const ev = findEvent(receipt, "Opened");
  const opened = ev ? Number(ev.index) : index;
  state.seed = randomHex(); // the next pod gets a new seed
  await reload();
  go(`#opening/${opened}`);
  toast(esc(t("dn_open", { i: opened, within: within() })), receipt.hash, 15000);
}

async function revealPod(el) {
  const index = Number(el.dataset.id), d = state.data, m = state.master;
  if (!m) throw new Error(t("e_master"));
  const secret = secretOf(m, index);
  if (commitOf(secret) !== d.commits[index]) throw new Error(t("e_secret", { i: index }));
  await podC().reveal.staticCall(index, secret, { from: state.account });
  const receipt = await send(t("lb_reveal", { i: index }), podC(), "reveal", [index, secret]);
  const ev = findEvent(receipt, "Revealed");
  await reload();
  const ids = ev ? Array.from(ev.ids, Number) : [];
  toast(esc(ev
    ? t("dn_reveal", { i: index, who: walletLabel(ev.player), ids: ids.map((id) => `#${id} ${NAMES[id - 1]} (${rName(rarityOf(id))})`).join(", ") })
    : t("tx_done", { label: t("lb_reveal", { i: index }) })), receipt.hash, 15000);
}

async function refundPod(el) {
  const index = Number(el.dataset.id);
  await podC().refund.staticCall(index, { from: state.account });
  const receipt = await send(t("lb_refund", { i: index }), podC(), "refund", [index]);
  const ev = findEvent(receipt, "Refunded");
  await reload();
  toast(esc(t("dn_refund", { i: index, price: priceText(), who: ev ? walletLabel(ev.player) : "?" })), receipt.hash, 15000);
}

async function commitBatch() {
  const d = state.data, m = state.master;
  if (!m) throw new Error(t("e_master"));
  if (state.masterNew && !state.masterSaved && !d.commits.length) throw new Error(t("e_saved"));
  const first = d.commits.length;
  const hashes = range(BATCH).map((i) => commitOf(secretOf(m, first + i)));
  await podC().commit.staticCall(hashes, { from: state.account });
  const receipt = await send(t("lb_commit", { n: BATCH, a: first, b: first + BATCH - 1 }), podC(), "commit", [hashes]);
  state.masterNew = false; // from now on the committed hashes can check it
  await reload();
  toast(esc(t("dn_commit", { a: first, b: first + BATCH - 1 })), receipt.hash, 15000);
}

async function withdrawFree() {
  await podC().withdraw.staticCall({ from: state.account });
  const receipt = await send(t("lb_withdraw"), podC(), "withdraw", []);
  const ev = findEvent(receipt, "Withdrawn");
  await reload();
  toast(esc(t("dn_withdraw", { amount: `${ev ? exact(ev.amount) : "?"} POLLEN` })), receipt.hash, 15000);
}

// ---------- Actions ----------

function liveSeed() {
  const ok = HEX32.test(state.seed);
  const err = $("#seederr");
  if (err) err.textContent = ok ? "" : t("seed_err");
  const b = $('[data-action="open"]');
  if (b) b.disabled = !ok || !!podBlock();
}

const ACTIONS = {
  connect: connectWallet,
  "switch-net": ensureNetwork,
  newseed() {
    state.seed = randomHex();
    const i = $("[data-seed]");
    if (i) i.value = state.seed;
    liveSeed();
  },
  colf(el) {
    state.colf = el.dataset.f;
    render();
  },
  replay(el) {
    state.animate = Number(el.dataset.id);
    render();
  },
  newmaster() {
    state.master = randomHex();
    state.masterNew = true;
    state.masterSaved = false;
    render();
  },
  async copymaster() {
    await navigator.clipboard.writeText(state.master);
    toast(esc(t("ms_copied")));
  },
  forget() {
    state.master = null;
    state.masterNew = false;
    state.masterSaved = false;
    render();
  },
  loadmaster() {
    const input = $("[data-master]"), value = input?.value.trim() ?? "", err = $("#merr");
    if (!HEX32.test(value)) {
      err.textContent = t("ms_bad");
      return;
    }
    const d = state.data;
    if (d.commits.length && commitOf(secretOf(value, 0)) !== d.commits[0]) {
      err.textContent = t("ms_wrong");
      return;
    }
    state.master = value.toLowerCase();
    state.masterNew = false;
    render();
  },
  approve: txAction(approveOpen),
  open: txAction(openPod),
  reveal: txAction(revealPod),
  refund: txAction(refundPod),
  commit: txAction(commitBatch),
  withdraw: txAction(withdrawFree),
};

// ---------- Start ----------

async function start() {
  await initPage("crate", TEXTS);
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
    if (e.target.matches("[data-seed]")) {
      state.seed = e.target.value.trim();
      liveSeed();
    } else if (e.target.matches("[data-vf]") && state.vin) {
      state.vin[e.target.dataset.vf] = e.target.value.trim();
      $("#vres").innerHTML = vRes();
      chainDraw();
    } else if (e.target.matches("[data-saved]")) {
      state.masterSaved = e.target.checked;
      render();
    }
  });
  document.addEventListener("change", (e) => {
    if (e.target.matches("[data-vsel]")) {
      fillVerify(Number(e.target.value));
      state.vMiss = null;
      render();
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.matches("[data-master]")) run(ACTIONS.loadmaster)();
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

  // Every second: the countdowns. When one runs out, the view is drawn again (the refund button appears).
  setInterval(() => {
    if (!state.data) return;
    let over = false;
    document.querySelectorAll("[data-left]").forEach((el) => {
      const left = Number(el.dataset.left) - now();
      if (left < 0) over = true;
      el.textContent = mmss(left);
    });
    if (over && !document.activeElement?.closest("#main input, #main select")) render();
  }, 1000);
  // Every 15 seconds, while a reveal is awaited here: fresh data (unless a transaction runs or a field is being typed in).
  setInterval(() => {
    const d = state.data;
    if (!d || busy || document.hidden || document.activeElement?.closest("#main input, #main select")) return;
    const waitingMine = ["pod", "mine", "opening"].includes(state.view) && myPending() !== null;
    const waitingHere = state.view === "opening" && d.openings[state.cur]?.status === "pending";
    const house = state.view === "house" && isHouse();
    if (waitingMine || waitingHere || house) reload().catch(console.error);
  }, 15000);

  await reload();
}

run(start)();

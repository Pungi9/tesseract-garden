// NFT page: the Garden Specimens collection (ERC-721) and what can be done with a specimen.
// Market: a fixed price in POLLEN, the NFT stays with the seller until the sale. Auction: English auction, the NFT
// in escrow, every bid at least 5% above the last. Staking: a staked NFT earns POLLEN every second, from a reward
// pool the owner funds for a period. The metadata of every specimen is on chain (a data: URI).
import {
  initPage, provider, deployment, ethers, run, send, toast, esc, short, toNum, fmt, addrLink,
  connectWallet, ensureNetwork, wallet, onRightChain, errorFormats, $,
} from "./common.js";
import { CHAIN } from "./config.js";
import { t, getLang, locale } from "./i18n.js";

const TEXTS = {
  title: { en: "NFT", hu: "NFT" },
  v_collection: { en: "Collection", hu: "Kollekció" },
  v_staking: { en: "Staking", hu: "Staking" },
  v_ops: { en: "Operations", hu: "Üzemeltetés" },
  loading_chain: { en: "Loading from the chain…", hu: "Betöltés a láncról…" },
  err_nft: { en: "the NFT contracts do not answer.", hu: "az NFT-szerződések nem válaszolnak." },
  busy: { en: "Wait for the previous transaction first.", hu: "Előbb várd meg az előző tranzakciót." },
  gas_line: { en: "Estimated gas: ≈ {n}k (≈ {cost}).", hu: "Becsült gáz: ≈ {n} ezer (≈ {cost})." },
  ago_now: { en: "just now", hu: "most" },
  ago_min: { en: "{n} min ago", hu: "{n} perce" },
  ago_hour: { en: "{n} h ago", hu: "{n} órája" },
  ago_yesterday: { en: "yesterday", hu: "tegnap" },
  ago_day: { en: "{n} days ago", hu: "{n} napja" },
  d_h: { en: "{d} d {h} h", hu: "{d} nap {h} óra" },
  per_day: { en: "{amount} / day", hu: "{amount} / nap" },

  h_collection: { en: "Garden Specimens", hu: "Garden Specimens" },
  p_collection: {
    en: "ERC-721 specimens with on-chain metadata. Sell one for POLLEN at a fixed price, put it up for auction with 5% bid steps, or stake it to earn POLLEN every second.",
    hu: "ERC-721 példányok, a metaadatuk a láncon van. Eladhatod őket POLLEN-ért fix áron, aukcióra teheted 5%-os licitlépcsővel, vagy stakelve másodpercenként POLLEN-t kapsz.",
  },
  ro_h: { en: "Read-only mode", hu: "Csak olvasás" },
  ro_p: { en: "Connect a wallet to buy, bid or stake. Everything else is live from the chain.", hu: "Vásárláshoz, licithez vagy stakeléshez csatlakoztass tárcát. Minden más élőben jön a láncról." },
  wn_h: { en: "Wrong network", hu: "Rossz hálózat" },
  wn_p: { en: "Your wallet is connected to another chain.", hu: "A tárcád másik láncra csatlakozik." },
  fl_all: { en: "All", hu: "Összes" },
  fl_sale: { en: "For sale", hu: "Eladó" },
  fl_auction: { en: "Auctions", hu: "Aukció" },
  fl_staked: { en: "Staked", hu: "Stakelt" },
  fl_mine: { en: "Mine", hu: "Saját" },
  shown: { en: "{n} / {total} shown", hu: "{n} / {total} látható" },
  empty: { en: "Nothing here yet.", hu: "Itt még nincs semmi." },
  empty_none: { en: "No specimen has been minted yet.", hu: "Még egyetlen példányt sem mintelt senki." },
  empty_mine: { en: "Connect a wallet to see your specimens.", hu: "A saját példányaidhoz csatlakoztass tárcát." },
  owner: { en: "Owner", hu: "Tulajdonos" },
  b_sale: { en: "For sale", hu: "Eladó" },
  b_auction: { en: "Auction", hu: "Aukció" },
  b_ended: { en: "Auction ended", hu: "Aukció lejárt" },
  b_staked: { en: "Staked", hu: "Stakelve" },
  b_idle: { en: "Not listed", hu: "Nincs meghirdetve" },
  k_price: { en: "Price", hu: "Ár" },
  k_top: { en: "Top bid", hu: "Legmagasabb licit" },
  k_start: { en: "Starting price", hu: "Kikiáltási ár" },
  k_ends: { en: "Ends in", hu: "Hátralévő idő" },
  k_ended: { en: "Ended", hu: "Lejárt" },
  k_next: { en: "Next bid from", hu: "Következő licit" },
  k_staker: { en: "Staked by", hu: "Stakelte" },
  no_bids: { en: "no bids yet", hu: "még nincs licit" },
  cue_buy: { en: "Buy", hu: "Megveszem" },
  cue_bid: { en: "Bid", hu: "Licitálok" },
  cue_settle: { en: "Settle", hu: "Lezárás" },
  cue_manage: { en: "Manage", hu: "Kezelés" },
  cue_details: { en: "Details", hu: "Részletek" },
  fam_Flora: { en: "Flora", hu: "Flóra" },
  fam_Fungi: { en: "Fungi", hu: "Gomba" },
  fam_Fauna: { en: "Fauna", hu: "Fauna" },

  st_h: { en: "Staking", hu: "Staking" },
  st_pool: { en: "Reward pool", hu: "Jutalomkeret" },
  st_count: { en: "Specimens staked", hu: "Stakelt példányok" },
  st_end: { en: "Period ends in", hu: "Az időszak vége" },
  st_over: { en: "ended {date}", hu: "lejárt: {date}" },
  st_never: { en: "not funded yet", hu: "még nincs feltöltve" },
  st_mine: { en: "Your rewards", hu: "Jutalmad" },
  st_open: { en: "Open staking", hu: "Staking megnyitása" },
  st_note: { en: "The pool is shared equally, second by second, among the staked specimens.", hu: "A keret másodpercenként egyenlően oszlik el a stakelt példányok között." },
  au_h: { en: "Ending soon", hu: "Hamarosan lezárul" },
  au_none: { en: "No auction is running.", hu: "Nincs futó aukció." },
  au_wait: { en: "Ended, waiting to be settled.", hu: "Lejárt, lezárásra vár." },
  au_open: { en: "Open auction", hu: "Aukció megnyitása" },
  feed_h: { en: "Recent activity", hu: "Legutóbbi események" },
  feed_none: { en: "No activity yet.", hu: "Még nem történt semmi." },

  // History lines
  ev_mint: { en: "Minted to {to}", hu: "Mintelve: {to}" },
  ev_transfer: { en: "Transferred: {from} → {to}", hu: "Átküldve: {from} → {to}" },
  ev_listed: { en: "Listed by {who} for {price}", hu: "Eladásra tette: {who}, {price}" },
  ev_cancelled: { en: "Listing cancelled by {who}", hu: "Hirdetés visszavonva: {who}" },
  ev_sold: { en: "Sold: {seller} → {buyer}, {price}", hu: "Eladva: {seller} → {buyer}, {price}" },
  ev_auction: { en: "Auction by {who}, from {price}", hu: "Aukció: {who}, kikiáltási ár {price}" },
  ev_bid: { en: "Bid by {who}: {amount}", hu: "Licit: {who}, {amount}" },
  ev_au_cancel: { en: "Auction cancelled by {who}", hu: "Aukció visszavonva: {who}" },
  ev_settled: { en: "Auction settled: {who} won for {amount}", hu: "Aukció lezárva: nyertes {who}, {amount}" },
  ev_settled0: { en: "Auction settled without bids, back to {who}", hu: "Aukció lezárva licit nélkül, vissza: {who}" },
  ev_staked: { en: "Staked by {who}", hu: "Stakelve: {who}" },
  ev_unstaked: { en: "Unstaked by {who}", hu: "Kivéve a stakingből: {who}" },
  ev_rescued: { en: "Sent back from staking to {who}", hu: "Visszaküldve a stakingből: {who}" },
  ev_funded: { en: "Staking funded: {amount} for {days}", hu: "Staking feltöltve: {amount}, {days}" },
  ev_claimed: { en: "Rewards claimed by {who}: {amount}", hu: "Jutalom felvéve: {who}, {amount}" },
  days_n: { en: "{n} days", hu: "{n} nap" },

  // One specimen
  back: { en: "← Collection", hu: "← Kollekció" },
  no_token_h: { en: "No such specimen", hu: "Nincs ilyen példány" },
  no_token_p: { en: "Specimen #{id} has not been minted.", hu: "A #{id} példányt még nem mintelték." },
  k_holder: { en: "Owner", hu: "Tulajdonos" },
  k_family: { en: "Family", hu: "Család" },
  k_tool: { en: "Generated with", hu: "Készült" },
  k_contract: { en: "Contract", hu: "Szerződés" },
  k_meta: { en: "Metadata", hu: "Metaadat" },
  meta_chain: { en: "on chain, {n} bytes", hu: "a láncon, {n} bájt" },
  meta_off: { en: "off chain", hu: "a láncon kívül" },
  meta_bad: { en: "unreadable", hu: "nem olvasható" },
  explorer_nft: { en: "View this NFT in the explorer", hu: "Az NFT megnyitása az explorerben" },
  hist_h: { en: "History", hu: "Előzmények" },
  hist_none: { en: "No events yet.", hu: "Még nincs esemény." },
  act_h: { en: "What you can do", hu: "Teendők" },
  act_ro: { en: "Connect a wallet to buy, bid or manage your specimen.", hu: "A vételhez, a licithez vagy a saját példányod kezeléséhez csatlakoztass tárcát." },
  m_sell: { en: "Fixed price", hu: "Fix ár" },
  m_auction: { en: "Auction", hu: "Aukció" },
  m_stake: { en: "Stake", hu: "Stakelés" },
  f_price: { en: "Price (POLLEN)", hu: "Ár (POLLEN)" },
  f_min: { en: "Starting price (POLLEN)", hu: "Kikiáltási ár (POLLEN)" },
  f_dur: { en: "Duration", hu: "Időtartam" },
  u_m: { en: "minutes", hu: "perc" },
  u_h: { en: "hours", hu: "óra" },
  u_d: { en: "days", hu: "nap" },
  f_bid: { en: "Your bid (POLLEN)", hu: "Licited (POLLEN)" },
  e_amount: { en: "Type an amount above 0.", hu: "Adj meg 0-nál nagyobb összeget." },
  e_dur: { en: "The duration must be between 5 minutes and 7 days.", hu: "Az időtartam 5 perc és 7 nap között lehet." },
  e_bid_low: { en: "The bid must be at least {min}.", hu: "A licit legalább {min} legyen." },
  e_bal: { en: "Your balance is only {bal}.", hu: "Az egyenleged csak {bal}." },
  help_sell: { en: "The NFT stays with you until someone buys it; the POLLEN goes straight to you.", hu: "Az NFT nálad marad, amíg valaki meg nem veszi; a POLLEN egyenesen hozzád kerül." },
  help_auction: { en: "The NFT moves into the auction contract. Every bid is at least 5% above the last, a bid in the last 5 minutes extends the deadline by 5 minutes. Without bids you can cancel it.", hu: "Az NFT az aukciós szerződésbe kerül. Minden licit legalább 5%-kal magasabb az előzőnél, az utolsó 5 percben érkező licit 5 perccel kitolja a határidőt. Licit nélkül visszavonhatod." },
  help_stake: { en: "The NFT moves into the staking contract and earns POLLEN every second while a reward period runs. You can take it out any time; the rewards stay claimable.", hu: "Az NFT a staking-szerződésbe kerül, és amíg fut a jutalmazási időszak, másodpercenként POLLEN-t kap. Bármikor kiveheted, a jutalom felvehető marad." },
  stake_nopool: { en: "No reward period is running right now, so a staked specimen earns nothing until the next funding.", hu: "Most nem fut jutalmazási időszak, ezért a stakelt példány a következő feltöltésig nem kap semmit." },
  s_appr_nft: { en: "Allow the {to} to move #{id}", hu: "Engedély a(z) {to} számára a #{id} mozgatására" },
  s_list: { en: "List #{id} for sale", hu: "A #{id} eladásra tétele" },
  s_create: { en: "Start the auction of #{id}", hu: "A #{id} aukciójának indítása" },
  s_appr: { en: "Allowance: {amount}", hu: "Engedély: {amount}" },
  s_buy: { en: "Buy #{id}", hu: "A #{id} megvétele" },
  s_bid: { en: "Bid on #{id}", hu: "Licit a #{id} példányra" },
  s_fund: { en: "Fund the reward pool", hu: "A jutalomkeret feltöltése" },
  b_appr_market: { en: "1/2: Approve the market", hu: "1/2: Engedély a piacnak" },
  b_appr_auction: { en: "1/2: Approve the auction", hu: "1/2: Engedély az aukciónak" },
  b_appr_amount: { en: "1/2: Approve {amount}", hu: "1/2: Engedély: {amount}" },
  b_list: { en: "List for sale", hu: "Eladásra teszem" },
  b_create: { en: "Start auction", hu: "Aukciót indítok" },
  b_stake: { en: "Stake", hu: "Stakelem" },
  b_buy: { en: "Buy for {price}", hu: "Megveszem: {price}" },
  b_bid: { en: "Bid {amount}", hu: "Licitálok: {amount}" },
  b_settle: { en: "Settle auction", hu: "Lezárom az aukciót" },
  b_cancel_list: { en: "Cancel listing", hu: "Visszavonom a hirdetést" },
  b_relist: { en: "Change price", hu: "Ár módosítása" },
  b_cancel_au: { en: "Cancel auction", hu: "Aukció visszavonása" },
  b_unstake: { en: "Unstake", hu: "Kiveszem" },
  b_min: { en: "Minimum", hu: "Minimum" },
  sale_mine: { en: "You are selling this specimen for {price}.", hu: "Ezt a példányt {price} áron árulod." },
  sale_bal_low: { en: "Your balance is {bal}, less than the price.", hu: "Az egyenleged {bal}, kevesebb az árnál." },
  stale_h: { en: "Your old listing is void", hu: "A régi hirdetésed érvénytelen" },
  stale_p: { en: "The NFT has moved since you listed it (or the market's approval is gone), so nobody can buy it. Cancel the listing, or list it again.", hu: "Az NFT a hirdetés óta máshová került (vagy a piac engedélye megszűnt), így senki sem veheti meg. Vond vissza a hirdetést, vagy hirdesd meg újra." },
  au_mine_bids: { en: "Your auction has a bid, so it can no longer be cancelled.", hu: "Az aukciódra már érkezett licit, ezért már nem vonható vissza." },
  au_mine_nobids: { en: "No bid yet: you can still cancel the auction, the NFT comes back to you.", hu: "Még nincs licit: visszavonhatod az aukciót, az NFT visszakerül hozzád." },
  au_lead: { en: "You lead", hu: "Te vezetsz" },
  au_refund: { en: "If someone outbids you, your bid comes back to your wallet at once.", hu: "Ha valaki túllicitál, a licited azonnal visszakerül a tárcádba." },
  help_bid: { en: "Every bid is at least 5% above the last, and a bid in the last 5 minutes extends the deadline by 5 minutes.", hu: "Minden licit legalább 5%-kal magasabb az előzőnél, és az utolsó 5 percben érkező licit 5 perccel kitolja a határidőt." },
  au_ended_p: { en: "The deadline has passed. Anyone can settle it: the NFT goes to the winner, the POLLEN to the seller.", hu: "A határidő lejárt. Bárki lezárhatja: az NFT a nyertesé lesz, a POLLEN az eladóé." },
  au_ended_p0: { en: "The deadline has passed without a bid. Settling sends the NFT back to the seller.", hu: "A határidő licit nélkül járt le. A lezárás visszaküldi az NFT-t az eladónak." },
  staked_mine: { en: "You staked this specimen. Unstaking sends it back to you; the rewards stay claimable on the Staking view.", hu: "Ezt a példányt te stakelted. A kivétel visszaküldi hozzád, a jutalom a Staking nézetben felvehető marad." },
  staked_other: { en: "Staked by {who}.", hu: "Stakelte: {who}." },
  idle_other: { en: "Not listed. The owner can sell it, put it up for auction or stake it.", hu: "Nincs meghirdetve. A tulajdonos eladhatja, aukcióra teheti vagy stakelheti." },
  stuck_p: { en: "This NFT sits in the staking contract without being staked (it arrived with a plain transfer). The contract owner can send it back.", hu: "Ez az NFT stakelés nélkül van a staking-szerződésben (egyszerű átküldéssel érkezett). A szerződés tulajdonosa visszaküldheti." },

  // Staking view
  h_staking: { en: "Staking", hu: "Staking" },
  p_staking: {
    en: "A staked specimen earns POLLEN every second. The owner funds a reward pool for a period, and the pool is shared equally among all staked specimens: whoever stakes half of them gets half.",
    hu: "A stakelt példány másodpercenként POLLEN-t kap. A tulajdonos egy időszakra feltölti a jutalomkeretet, és a keret egyenlően oszlik el a stakelt példányok között: akié a fele, az kapja a felét.",
  },
  sp_h: { en: "The reward pool", hu: "A jutalomkeret" },
  sp_rate: { en: "Pool per day", hu: "Napi keret" },
  sp_each: { en: "Per specimen per day", hu: "Példányonként naponta" },
  sp_left: { en: "Still to be paid out", hu: "Még kiosztásra vár" },
  sp_bal: { en: "POLLEN in the contract", hu: "POLLEN a szerződésben" },
  sp_note: { en: "While nobody stakes, that time's share is not paid to anyone (the contract's known limit).", hu: "Amíg senki sem stakel, az arra az időre jutó rész senkié sem lesz (a szerződés ismert korlátja)." },
  sm_h: { en: "Your staking", hu: "A te stakinged" },
  sm_count: { en: "Your staked specimens", hu: "Stakelt példányaid" },
  sm_earned: { en: "Claimable now", hu: "Most felvehető" },
  sm_day: { en: "Your share per day", hu: "Napi részed" },
  b_claim: { en: "Claim rewards", hu: "Jutalom felvétele" },
  sm_list_h: { en: "Staked by you", hu: "Általad stakelt példányok" },
  sm_none: { en: "You have no staked specimen.", hu: "Nincs stakelt példányod." },
  b_unstake_sel: { en: "Unstake selected ({n})", hu: "Kijelöltek kivétele ({n})" },
  sm_free_h: { en: "Ready to stake", hu: "Stakelhető példányaid" },
  sm_free_none: { en: "You have no specimen to stake. Listed specimens and ones on auction cannot be staked.", hu: "Nincs stakelhető példányod. Az eladásra tett és az aukción lévő példány nem stakelhető." },
  sm_free_note: { en: "Every specimen is staked with its own transaction (a safe transfer to the staking contract).", hu: "Minden példány külön tranzakcióval kerül a stakingbe (biztonságos átküldés a staking-szerződésnek)." },
  ex_h: { en: "How is the reward computed?", hu: "Hogyan számol a jutalom?" },
  ex_p: {
    en: "The contract keeps one running total: the reward per specimen so far. Every stake, unstake and claim settles the time elapsed, so your reward is the number of your staked specimens times the growth of that total since your last settlement. The page counts the same way, second by second.",
    hu: "A szerződés egyetlen futó összeget vezet: az eddigi jutalmat egy példányra vetítve. Minden stakelés, kivétel és felvétel elszámolja az eltelt időt, így a jutalmad a stakelt példányaid száma szorozva ennek az összegnek a növekedésével a legutóbbi elszámolásod óta. Az oldal ugyanígy számol, másodpercről másodpercre.",
  },

  // Operations view
  h_ops: { en: "Operations", hu: "Üzemeltetés" },
  p_ops: { en: "Minting and the staking reward pool. Only the contract owner ({who}) can use these; anyone can look.", hu: "Mintelés és a staking jutalomkerete. Csak a szerződés tulajdonosa ({who}) használhatja, megnézni bárki megnézheti." },
  ops_ro_h: { en: "Owner only", hu: "Csak a tulajdonosnak" },
  ops_ro_p: { en: "Your wallet is not the owner, so the buttons are disabled. With another wallet the contract rejects the call with OwnableUnauthorizedAccount.", hu: "A tárcád nem a tulajdonosé, ezért a gombok tiltva vannak. Más tárcával a szerződés OwnableUnauthorizedAccount hibával utasítja el a hívást." },
  mint_h: { en: "Mint a specimen", hu: "Példány mintelése" },
  mint_next: { en: "next: #{id}", hu: "következő: #{id}" },
  mint_p: { en: "The metadata is built here and goes on chain as a data: URI (base64 JSON), so the explorer always shows it. The image is a link.", hu: "A metaadat itt áll össze, és data: címként (base64 JSON) kerül a láncra, így az explorer mindig megmutatja. A kép link." },
  f_file: { en: "Fill from docs/specimens/<n>.json", hu: "Kitöltés a docs/specimens/<n>.json fájlból" },
  b_fill: { en: "Fill from file", hu: "Kitöltés a fájlból" },
  e_file: { en: "File specimens/{n}.json not found.", hu: "Nincs specimens/{n}.json fájl." },
  f_to: { en: "Recipient", hu: "Címzett" },
  f_name: { en: "Name", hu: "Név" },
  f_desc: { en: "Description (English, for the explorer)", hu: "Leírás (angolul, az explorer közönségének)" },
  f_fam: { en: "Family", hu: "Család" },
  f_img: { en: "Image URL (https://)", hu: "Kép címe (https://)" },
  f_ai: { en: "Generated with (empty: left out)", hu: "Készült (üresen kimarad)" },
  e_to: { en: "Not a valid address.", hu: "Nem érvényes cím." },
  e_name: { en: "The name is required.", hu: "A név kötelező." },
  e_img: { en: "The image URL must start with https://.", hu: "A kép címe https://-sel kezdődjön." },
  mint_size: { en: "Metadata {n} bytes, data: URI {m} characters.", hu: "Metaadat {n} bájt, data: cím {m} karakter." },
  mint_dup: { en: "Specimen #{id} already has this name.", hu: "A #{id} példánynak már ez a neve." },
  b_mint: { en: "Mint #{id}", hu: "Mintelés: #{id}" },
  fund_h: { en: "Fund the reward pool", hu: "A jutalomkeret feltöltése" },
  fund_p: { en: "The amount is spread evenly, second by second, over the duration. If a period is still running, its undistributed rest is added and the new period starts now.", hu: "Az összeg egyenletesen, másodpercenként oszlik el az időtartam alatt. Ha még fut egy időszak, a ki nem osztott maradéka hozzáadódik, és az új időszak most indul." },
  f_famt: { en: "Amount (POLLEN)", hu: "Összeg (POLLEN)" },
  f_fdays: { en: "Duration (days)", hu: "Időtartam (nap)" },
  e_days: { en: "Type a number of days above 0.", hu: "Adj meg 0-nál több napot." },
  fd_leftover: { en: "Rest of the current period", hu: "A mostani időszak maradéka" },
  fd_rate: { en: "New pool per day", hu: "Új napi keret" },
  fd_end: { en: "New period ends", hu: "Az új időszak vége" },
  fd_bal: { en: "Your POLLEN", hu: "POLLEN-egyenleged" },
  fd_nostake: { en: "Nobody is staking now: until the first stake, the pool's share for that time is lost. Stake a specimen first.", hu: "Most senki sem stakel: az első stakelésig az arra az időre jutó rész elvész. Előbb stakelj egy példányt." },
  b_fund: { en: "Fund {amount}", hu: "Feltöltés: {amount}" },

  // Transaction labels and done messages
  lb_appr_nft: { en: "Approving #{id} for the {to}", hu: "A #{id} engedélyezése: {to}" },
  lb_appr: { en: "Approving {amount}", hu: "Engedély: {amount}" },
  lb_list: { en: "Listing #{id}", hu: "A #{id} meghirdetése" },
  lb_cancel: { en: "Cancelling the listing of #{id}", hu: "A #{id} hirdetésének visszavonása" },
  lb_buy: { en: "Buying #{id}", hu: "A #{id} megvétele" },
  lb_create: { en: "Starting the auction of #{id}", hu: "A #{id} aukciójának indítása" },
  lb_bid: { en: "Bidding on #{id}", hu: "Licit a #{id} példányra" },
  lb_settle: { en: "Settling the auction of #{id}", hu: "A #{id} aukciójának lezárása" },
  lb_cancel_au: { en: "Cancelling the auction of #{id}", hu: "A #{id} aukciójának visszavonása" },
  lb_stake: { en: "Staking #{id}", hu: "A #{id} stakelése" },
  lb_unstake: { en: "Unstaking {ids}", hu: "Kivétel a stakingből: {ids}" },
  lb_claim: { en: "Claiming the rewards", hu: "A jutalom felvétele" },
  lb_fund: { en: "Funding the reward pool", hu: "A jutalomkeret feltöltése" },
  lb_mint: { en: "Minting #{id}", hu: "A #{id} mintelése" },
  dn_appr_nft: { en: "Approved. Next: {next}.", hu: "Engedélyezve. Következik: {next}." },
  dn_appr: { en: "Allowance of {amount} set. Next: {next}.", hu: "{amount} engedélyezve. Következik: {next}." },
  dn_list: { en: "#{id} is for sale for {price}.", hu: "A #{id} eladó, ára {price}." },
  dn_cancel: { en: "The listing of #{id} is cancelled.", hu: "A #{id} hirdetése visszavonva." },
  dn_buy: { en: "#{id} is yours, paid {price}.", hu: "A #{id} a tiéd, fizetve: {price}." },
  dn_create: { en: "The auction of #{id} has started, it ends {end}.", hu: "A #{id} aukciója elindult, vége: {end}." },
  dn_bid: { en: "Your bid of {amount} on #{id} leads.", hu: "A {amount} összegű licited vezet a #{id} példányon." },
  dn_settle: { en: "The auction of #{id} is settled: {who} got the NFT.", hu: "A #{id} aukciója lezárva: az NFT-t {who} kapta." },
  dn_cancel_au: { en: "The auction of #{id} is cancelled, the NFT is back with you.", hu: "A #{id} aukciója visszavonva, az NFT visszakerült hozzád." },
  dn_stake: { en: "#{id} is staked.", hu: "A #{id} stakelve." },
  dn_unstake: { en: "Back in your wallet: {ids}.", hu: "Visszakerült a tárcádba: {ids}." },
  dn_claim: { en: "Claimed {amount}.", hu: "Felvéve: {amount}." },
  dn_fund: { en: "The pool is funded with {amount}, the period ends {end}.", hu: "A keret feltöltve: {amount}, az időszak vége: {end}." },
  dn_mint: { en: "#{id} minted to {to}.", hu: "A #{id} mintelve: {to}." },

  // The contracts' errors, in words
  hint_NotTokenOwner: { en: "you do not own specimen #{id}", hu: "nem a tiéd a #{id} példány" },
  hint_MarketNotApproved: { en: "the market is not approved to move specimen #{id}", hu: "a piacnak nincs engedélye a #{id} példány mozgatására" },
  hint_ZeroPrice: { en: "the price must be more than 0", hu: "az ár legyen 0-nál több" },
  hint_NotListed: { en: "specimen #{id} is not for sale", hu: "a #{id} példány nem eladó" },
  hint_NotSeller: { en: "only the seller can do this (specimen #{id})", hu: "ezt csak az eladó teheti meg (#{id} példány)" },
  hint_PriceMismatch: { en: "the price has changed: you saw {expected}, it is now {actual}", hu: "az ár megváltozott: {expected} volt, most {actual}" },
  hint_SellerNoLongerOwner: { en: "the seller no longer holds specimen #{id}, so the listing is void", hu: "az eladónál már nincs meg a #{id} példány, ezért a hirdetés érvénytelen" },
  hint_InvalidDuration: { en: "the duration must be between 5 minutes and 7 days", hu: "az időtartam 5 perc és 7 nap között lehet" },
  hint_NoAuction: { en: "specimen #{id} has no auction", hu: "a #{id} példánynak nincs aukciója" },
  hint_AuctionEnded: { en: "the auction of #{id} ended at {end}", hu: "a #{id} aukciója lejárt: {end}" },
  hint_AuctionNotEnded: { en: "the auction of #{id} runs until {end}", hu: "a #{id} aukciója még fut, vége: {end}" },
  hint_SellerCannotBid: { en: "the seller cannot bid on their own auction", hu: "az eladó nem licitálhat a saját aukcióján" },
  hint_BidTooLow: { en: "the bid must be at least {minimum} (offered: {amount})", hu: "a licit legalább {minimum} legyen (ajánlat: {amount})" },
  hint_HasBids: { en: "the auction of #{id} already has a bid, so it cannot be cancelled", hu: "a #{id} aukciójára már érkezett licit, ezért nem vonható vissza" },
  hint_NotStaker: { en: "specimen #{id} is not staked by you", hu: "a #{id} példányt nem te stakelted" },
  hint_NoTokens: { en: "no specimen is selected", hu: "nincs kijelölt példány" },
  hint_NothingToClaim: { en: "there is no reward to claim yet", hu: "még nincs felvehető jutalom" },
  hint_ZeroAmount: { en: "the amount must be more than 0", hu: "az összeg legyen 0-nál több" },
  hint_ZeroDuration: { en: "the duration must be more than 0", hu: "az időtartam legyen 0-nál több" },
  hint_RewardRateZero: { en: "the amount is too small for this duration (the reward per second would be 0)", hu: "az összeg túl kevés ehhez az időtartamhoz (a másodpercenkénti jutalom 0 lenne)" },
  hint_ERC721NonexistentToken: { en: "there is no specimen #{id}", hu: "nincs #{id} példány" },
  hint_ERC721IncorrectOwner: { en: "specimen #{id} is not held by the sender", hu: "a #{id} példány nem a küldőnél van" },
  hint_ERC721InsufficientApproval: { en: "the contract is not approved to move specimen #{id}", hu: "a szerződésnek nincs engedélye a #{id} példány mozgatására" },
  hint_ERC721InvalidReceiver: { en: "{who} cannot receive NFTs (a contract without onERC721Received)", hu: "{who} nem tud NFT-t fogadni (onERC721Received nélküli szerződés)" },
};

// The images' IPFS folder (Pinata). The same files sit next to this page in specimens/, so the page loads them from here.
const IMAGES = "https://gateway.pinata.cloud/ipfs/bafybeie2vz6srcspzywhfr4efg267pbvngvlhmxss4cd2st75ntrihv6ou/";
const MULTICALL = "0xcA11bde05977b3631167028862bE2a173976CA11"; // the same address on every chain (on anvil: copied)
const DAY = 24 * 3600;
// The auction contract's constants: duration 5 minutes to 7 days.
const MIN_DURATION = 300, MAX_DURATION = 7 * DAY;
const UNITS = { m: 60, h: 3600, d: DAY };
const FAMILIES = ["Flora", "Fungi", "Fauna"];

// Gas for the notes under the buttons (the wallet estimates the real limit). Measured on anvil, with some room:
// approve 47-49k, list 42-79k, cancel 27k, buy 71k, auction 138-143k, bid 72-114k, settle 77k, cancel auction 72k,
// stake 132-163k, unstake 109k, claim 71k, fund 137k, mint 403-445k.
const GAS = {
  approveNft: 50_000n, approve: 50_000n, list: 80_000n, cancel: 40_000n, buy: 100_000n, create: 150_000n, bid: 120_000n,
  settle: 100_000n, cancelAu: 80_000n, stake: 170_000n, unstake: 120_000n, claim: 80_000n, fund: 150_000n, mint: 460_000n,
};

// Our own wallets get a name instead of a long address. The deployer (gardener) comes from the deployment file.
const DEMO_WALLETS = {
  "0x2C0dD12049d7ec7aA71Df4E4E3C47b9aF97719b9": "demo-1",
  "0xcF1790E29659A6b2e6f5648c6559b72D3E70B968": "demo-2",
};

const ERC20_ERRORS = [
  "error ERC20InsufficientBalance(address sender, uint256 balance, uint256 needed)",
  "error ERC20InsufficientAllowance(address spender, uint256 allowance, uint256 needed)",
  "error SafeERC20FailedOperation(address token)",
];
const ERC721_ERRORS = [
  "error ERC721NonexistentToken(uint256 tokenId)",
  "error ERC721IncorrectOwner(address sender, uint256 tokenId, address owner)",
  "error ERC721InsufficientApproval(address operator, uint256 tokenId)",
  "error ERC721InvalidReceiver(address receiver)",
  "error ERC721InvalidApprover(address approver)",
];
const SPEC_EVENTS = ["event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)"];
const MARKET_EVENTS = [
  "event Listed(uint256 indexed tokenId, address indexed seller, uint256 price)",
  "event Cancelled(uint256 indexed tokenId, address indexed seller)",
  "event Sold(uint256 indexed tokenId, address indexed seller, address indexed buyer, uint256 price)",
];
const AUCTION_EVENTS = [
  "event AuctionCreated(uint256 indexed tokenId, address indexed seller, uint256 minPrice, uint256 endTime)",
  "event BidPlaced(uint256 indexed tokenId, address indexed bidder, uint256 amount, uint256 endTime)",
  "event BidRefunded(uint256 indexed tokenId, address indexed bidder, uint256 amount)",
  "event AuctionCancelled(uint256 indexed tokenId, address indexed seller)",
  "event AuctionSettled(uint256 indexed tokenId, address indexed seller, address indexed winner, uint256 amount)",
];
const STAKING_EVENTS = [
  "event Staked(address indexed account, uint256 indexed tokenId)",
  "event Unstaked(address indexed account, uint256 indexed tokenId)",
  "event Claimed(address indexed account, uint256 amount)",
  "event Funded(uint256 amount, uint256 duration, uint256 rewardRate, uint256 periodFinish)",
  "event Rescued(uint256 indexed tokenId, address indexed to)",
];
const STAKING_ERRORS = [
  "error NotStakingCollection(address collection)",
  "error MintNotAccepted(uint256 tokenId)",
  "error NotStaker(address account, uint256 tokenId)",
  "error NoTokens()",
  "error NothingToClaim()",
  "error ZeroAmount()",
  "error ZeroDuration()",
  "error RewardRateZero()",
  "error NotRescuable(uint256 tokenId)",
  "error OwnableUnauthorizedAccount(address account)",
];
const SPEC_ABI = [
  "function owner() view returns (address)",
  "function ownerOf(uint256 tokenId) view returns (address)",
  "function tokenURI(uint256 tokenId) view returns (string)",
  "function getApproved(uint256 tokenId) view returns (address)",
  "function approve(address to, uint256 tokenId)",
  "function safeTransferFrom(address from, address to, uint256 tokenId)",
  "function safeMint(address to, string uri) returns (uint256)",
  ...SPEC_EVENTS,
  ...ERC721_ERRORS,
  ...STAKING_ERRORS, // a stake is a safe transfer: the staking contract's errors come back through the collection
];
const MARKET_ABI = [
  "function listings(uint256 tokenId) view returns (address seller, uint256 price)",
  "function list(uint256 tokenId, uint256 price)",
  "function cancel(uint256 tokenId)",
  "function buy(uint256 tokenId, uint256 expectedPrice)",
  ...MARKET_EVENTS,
  "error NotTokenOwner(address account, uint256 tokenId)",
  "error MarketNotApproved(uint256 tokenId)",
  "error ZeroPrice()",
  "error NotListed(uint256 tokenId)",
  "error NotSeller(address account, uint256 tokenId)",
  "error PriceMismatch(uint256 expected, uint256 actual)",
  "error SellerNoLongerOwner(address seller, uint256 tokenId)",
  ...ERC20_ERRORS,
  ...ERC721_ERRORS,
];
const AUCTION_ABI = [
  "function auctions(uint256 tokenId) view returns (address seller, uint256 endTime, uint256 minPrice, address highestBidder, uint256 highestBid)",
  "function minBid(uint256 tokenId) view returns (uint256)",
  "function createAuction(uint256 tokenId, uint256 minPrice, uint256 duration)",
  "function bid(uint256 tokenId, uint256 amount)",
  "function cancel(uint256 tokenId)",
  "function settle(uint256 tokenId)",
  ...AUCTION_EVENTS,
  "error NotTokenOwner(address account, uint256 tokenId)",
  "error ZeroPrice()",
  "error InvalidDuration(uint256 duration)",
  "error NoAuction(uint256 tokenId)",
  "error AuctionEnded(uint256 tokenId, uint256 endTime)",
  "error AuctionNotEnded(uint256 tokenId, uint256 endTime)",
  "error SellerCannotBid()",
  "error BidTooLow(uint256 minimum, uint256 amount)",
  "error NotSeller(address account, uint256 tokenId)",
  "error HasBids(uint256 tokenId)",
  ...ERC20_ERRORS,
  ...ERC721_ERRORS,
];
const STAKING_ABI = [
  "function owner() view returns (address)",
  "function periodFinish() view returns (uint256)",
  "function rewardRate() view returns (uint256)",
  "function rewardPerTokenStored() view returns (uint256)",
  "function lastUpdateTime() view returns (uint256)",
  "function totalStaked() view returns (uint256)",
  "function stakerOf(uint256 tokenId) view returns (address)",
  "function stakedCount(address account) view returns (uint256)",
  "function rewards(address account) view returns (uint256)",
  "function userRewardPerTokenPaid(address account) view returns (uint256)",
  "function unstake(uint256[] tokenIds)",
  "function claim()",
  "function fund(uint256 amount, uint256 duration)",
  ...STAKING_EVENTS,
  ...STAKING_ERRORS,
  ...ERC20_ERRORS,
  ...ERC721_ERRORS,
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

const specI = new ethers.Interface(SPEC_ABI);
const marketI = new ethers.Interface(MARKET_ABI);
const auctionI = new ethers.Interface(AUCTION_ABI);
const stakingI = new ethers.Interface(STAKING_ABI);
const tokenI = new ethers.Interface(TOKEN_ABI);
const multicallI = new ethers.Interface(MULTICALL_ABI);
const eventsI = new ethers.Interface([...SPEC_EVENTS, ...MARKET_EVENTS, ...AUCTION_EVENTS, ...STAKING_EVENTS]);
const multicall = new ethers.Contract(MULTICALL, MULTICALL_ABI, provider);

let D = null; // the deployment file: contract addresses and the start block

// The page state. `data` is the last load (see load). `f`: the form fields of the specimen view, `m`: the mint form.
const state = {
  account: null,
  data: null,
  view: "collection", cur: null, filter: "all",
  f: null, fFor: null, sel: new Set(),
  m: { to: "", name: "", desc: "", fam: "Flora", img: "", ai: "Google Gemini", file: "", fileErr: "" },
  fund: { amt: "", days: "" },
};

// ---------- Helpers ----------

function nameOf(address) {
  const names = { [D.deployer]: "gardener", [D.market]: "SpecimenMarket", [D.auction]: "SpecimenAuction", [D.staking]: "SpecimenStaking", ...DEMO_WALLETS };
  return names[address] ?? null;
}
const walletLabel = (address) => (nameOf(address) ?? short(address)) + (address === state.account ? ` (${t("you")})` : "");
const whoHtml = (address) => addrLink(address, walletLabel(address));
const P = (wei) => `${fmt(toNum(wei))} POLLEN`;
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
const gasCost = (gas) => `${fmt(toNum(gas * (state.data?.basefee || 100_000_000n)))} ${CHAIN.currency.symbol}`;
const gasLine = (gas) => t("gas_line", { n: fmt(Number(gas) / 1000), cost: gasCost(gas) });
// The exact amount with the language's decimal mark (for form fields and "done" messages).
function exact(wei) {
  const text = ethers.formatUnits(wei, 18).replace(/\.0$/, "");
  return getLang() === "hu" ? text.replace(".", ",") : text;
}
const exactP = (wei) => `${exact(wei)} POLLEN`;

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
// A plain positive number (durations): null if not one.
function numOrNull(text) {
  const clean = String(text).replace(/\s/g, "").replace(",", ".");
  if (!/^\d*\.?\d*$/.test(clean) || clean === "" || clean === ".") return null;
  const n = Number(clean);
  return n > 0 && isFinite(n) ? n : null;
}

// The chain's time: the block time read at loading, plus the time since (a local test chain's clock can be moved).
function now() {
  if (!state.data) return Date.now() / 1000;
  return state.data.chainNow + (Date.now() - state.data.loadedAt) / 1000;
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
const dateText = (time) => new Date(time * 1000).toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" });
// Time left: days and hours above a day, otherwise h:mm:ss or m:ss.
function leftText(s) {
  const v = Math.max(0, Math.floor(s));
  if (v >= DAY) return t("d_h", { d: Math.floor(v / DAY), h: Math.floor((v % DAY) / 3600) });
  const h = Math.floor(v / 3600), m = Math.floor((v % 3600) / 60), sec = String(v % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}
// A countdown the per-second tick keeps current.
const leftSpan = (end) => `<span data-left="${end}">${leftText(end - now())}</span>`;

const specC = () => new ethers.Contract(D.specimens, SPEC_ABI, provider);
const marketC = () => new ethers.Contract(D.market, MARKET_ABI, provider);
const auctionC = () => new ethers.Contract(D.auction, AUCTION_ABI, provider);
const stakingC = () => new ethers.Contract(D.staking, STAKING_ABI, provider);
const pollenC = () => new ethers.Contract(D.pollen, TOKEN_ABI, provider);
const from = () => ({ from: state.account });
const isOwner = () => !!state.account && (state.account === state.data.specOwner || state.account === state.data.stakingOwner);
const tokenOf = (id) => state.data.tokens[id - 1] ?? null;
const isAllowanceError = (err) => err.revert?.name === "ERC20InsufficientAllowance";

// Error arguments in readable form for the hint texts (see errorText in common.js).
const idArg = (i) => (args) => ({ id: String(args[i]) });
Object.assign(errorFormats, {
  NotTokenOwner: idArg(1), MarketNotApproved: idArg(0), NotListed: idArg(0), NotSeller: idArg(1),
  SellerNoLongerOwner: idArg(1), NoAuction: idArg(0), HasBids: idArg(0), NotStaker: idArg(1),
  ERC721NonexistentToken: idArg(0), ERC721IncorrectOwner: idArg(1), ERC721InsufficientApproval: idArg(1),
  PriceMismatch: ([expected, actual]) => ({ expected: P(expected), actual: P(actual) }),
  AuctionEnded: ([id, end]) => ({ id: String(id), end: dateText(Number(end)) }),
  AuctionNotEnded: ([id, end]) => ({ id: String(id), end: dateText(Number(end)) }),
  BidTooLow: ([minimum, amount]) => ({ minimum: P(minimum), amount: P(amount) }),
  ERC721InvalidReceiver: ([receiver]) => ({ who: walletLabel(receiver) }),
});

// ---------- Metadata ----------

// The metadata of a specimen is a data: URI on chain: { meta, bytes }, or null. Anything else (ipfs://, https://)
// is not read here.
function decodeMeta(uri) {
  const m = typeof uri === "string" ? uri.match(/^data:application\/json(;base64)?,([\s\S]*)$/) : null;
  if (!m) return null;
  try {
    const bytes = m[1] ? Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0)) : new TextEncoder().encode(decodeURIComponent(m[2]));
    const j = JSON.parse(new TextDecoder().decode(bytes));
    return j && typeof j === "object" ? { meta: j, bytes: bytes.length } : null;
  } catch {
    return null;
  }
}
const attrOf = (meta, type) => {
  const a = Array.isArray(meta?.attributes) ? meta.attributes.find((x) => x?.trait_type === type) : null;
  return a ? String(a.value) : null;
};
// Our own images are linked with their IPFS address, but they are the same files as next to this page: so they load
// from here, fast and on a local server too. Other https images load as they are.
function imgSrc(url) {
  if (typeof url !== "string") return null;
  if (url.startsWith(IMAGES)) return `specimens/${url.slice(IMAGES.length)}`;
  return url.startsWith("https://") ? url : null;
}
const CUBE = '<svg viewBox="0 0 40 40" aria-hidden="true"><rect x="2" y="2" width="36" height="36"/><rect x="11" y="11" width="18" height="18"/><path d="M2 2l9 9M38 2l-9 9M2 38l9-9M38 38l-9-9"/></svg>';
// The image over a drawn placeholder; if the image cannot load, it removes itself and the placeholder shows.
function artHtml(tk, { tag = true } = {}) {
  const src = imgSrc(tk.meta?.image);
  const img = src ? `<img src="${esc(src)}" alt="${esc(tk.name)}" loading="lazy" onerror="this.remove()">` : "";
  return `<div class="art">${CUBE}${img}${tag ? `<span class="idtag">#${tk.id}</span>` : ""}</div>`;
}
const famText = (fam) => (fam && FAMILIES.includes(fam) ? t(`fam_${fam}`) : esc(fam ?? "–"));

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

// The events of the collection, the market, the auction and the staking since the deployment, in one call.
// We ask the RPC directly, because ethers' Log object drops blockTimestamp, which the node does return.
async function getLogs() {
  const topics = [[]];
  eventsI.forEachEvent((event) => topics[0].push(event.topicHash));
  const logs = await provider.send("eth_getLogs", [{
    address: [D.specimens, D.market, D.auction, D.staking], topics, fromBlock: ethers.toQuantity(D.startBlock), toBlock: "latest",
  }]);
  return logs.map((log) => {
    const parsed = eventsI.parseLog(log);
    return { name: parsed.name, args: parsed.args, time: log.blockTimestamp ? Number(log.blockTimestamp) : null, tx: log.transactionHash };
  });
}

// The whole state, read again: two Multicall3 calls and one eth_getLogs.
async function load(account) {
  const me = account ?? ethers.ZeroAddress; // without a wallet the zero address's values (0) keep the code simple
  const S = D.staking;
  const [[specOwner, stakingOwner, finish, rate, stored, lastUpdate, total, myCount, myRewards, myPaid, chainNow, basefee,
    bal, allowMarket, allowAuction, allowStaking, poolBal], logs] = await Promise.all([
    readMany([
      [D.specimens, specI, "owner"], [S, stakingI, "owner"],
      [S, stakingI, "periodFinish"], [S, stakingI, "rewardRate"], [S, stakingI, "rewardPerTokenStored"], [S, stakingI, "lastUpdateTime"],
      [S, stakingI, "totalStaked"], [S, stakingI, "stakedCount", [me]], [S, stakingI, "rewards", [me]], [S, stakingI, "userRewardPerTokenPaid", [me]],
      [MULTICALL, multicallI, "getCurrentBlockTimestamp"], [MULTICALL, multicallI, "getBasefee"],
      [D.pollen, tokenI, "balanceOf", [me]], [D.pollen, tokenI, "allowance", [me, D.market]],
      [D.pollen, tokenI, "allowance", [me, D.auction]], [D.pollen, tokenI, "allowance", [me, S]],
      [D.pollen, tokenI, "balanceOf", [S]],
    ]),
    getLogs(),
  ]);
  if (specOwner === null || finish === null) throw new Error(t("err_nft"));

  // The tokens: numbered from 1, as many as were minted (a mint is a Transfer from the zero address).
  const n = logs.filter((e) => e.name === "Transfer" && e.args.from === ethers.ZeroAddress).reduce((mx, e) => Math.max(mx, Number(e.args.tokenId)), 0);
  const ids = range(n).map((i) => i + 1);
  const r = await readMany(ids.flatMap((id) => [
    [D.specimens, specI, "ownerOf", [id]], [D.specimens, specI, "tokenURI", [id]], [D.specimens, specI, "getApproved", [id]],
    [D.market, marketI, "listings", [id]], [D.auction, auctionI, "auctions", [id]], [S, stakingI, "stakerOf", [id]],
    [D.auction, auctionI, "minBid", [id]],
  ]));

  const data = {
    specOwner, stakingOwner,
    st: {
      finish: Number(finish), rate: rate ?? 0n, stored: stored ?? 0n, lastUpdate: Number(lastUpdate ?? 0), total: Number(total ?? 0n),
      myCount: Number(myCount ?? 0n), myRewards: myRewards ?? 0n, myPaid: myPaid ?? 0n, poolBal: poolBal ?? 0n,
    },
    chainNow: Number(chainNow ?? Math.floor(Date.now() / 1000)), loadedAt: Date.now(),
    basefee: basefee ?? 0n, bal: bal ?? 0n, allowMarket: allowMarket ?? 0n, allowAuction: allowAuction ?? 0n, allowStaking: allowStaking ?? 0n,
  };
  data.tokens = ids.map((id, i) => {
    const [owner, uri, approved, listing, auction, staker, minBid] = r.slice(i * 7, i * 7 + 7);
    const decoded = decodeMeta(uri), meta = decoded?.meta ?? null;
    const tk = {
      id, owner: owner ?? ethers.ZeroAddress, approved: approved ?? ethers.ZeroAddress, uri: uri ?? "", meta, metaBytes: decoded?.bytes ?? 0,
      name: typeof meta?.name === "string" && meta.name ? meta.name : `Specimen #${id}`,
      family: attrOf(meta, "Family"), tool: attrOf(meta, "Generated with"),
      listing: listing && listing.price > 0n ? { seller: listing.seller, price: listing.price } : null,
      auction: auction && auction.seller !== ethers.ZeroAddress
        ? { seller: auction.seller, end: Number(auction.endTime), minPrice: auction.minPrice, bidder: auction.highestBidder, top: auction.highestBid }
        : null,
      staker: staker && staker !== ethers.ZeroAddress ? staker : null,
      minBid: minBid ?? null,
    };
    // Who the specimen belongs to: the staker or the auction's seller while a contract holds it in escrow.
    tk.holder = tk.staker ?? tk.auction?.seller ?? tk.owner;
    // A listing is valid only while the seller still holds the NFT and the market may move it.
    tk.forSale = !!tk.listing && tk.owner === tk.listing.seller && tk.approved === D.market && !tk.staker && !tk.auction;
    tk.stale = !!tk.listing && !tk.forSale;
    tk.status = tk.staker ? "staked" : tk.auction ? "auction" : tk.forSale ? "sale" : tk.owner === D.staking ? "stuck" : "idle";
    return tk;
  });
  data.events = logs;
  return data;
}

// ---------- Staking math: exactly as the contract's views ----------

const E18 = 10n ** 18n;
function rewardPerToken(st, at) {
  if (st.total === 0) return st.stored;
  const applicable = BigInt(Math.max(st.lastUpdate, Math.min(at, st.finish)));
  return st.stored + ((applicable - BigInt(st.lastUpdate)) * st.rate * E18) / BigInt(st.total);
}
// What the wallet can claim at the chain time `at` (whole seconds, as the contract counts).
function earnedAt(at) {
  const st = state.data.st;
  return (BigInt(st.myCount) * (rewardPerToken(st, at) - st.myPaid)) / E18 + st.myRewards;
}
const running = () => now() < state.data.st.finish;
const poolPerDay = () => state.data.st.rate * BigInt(DAY);

// ---------- History ----------

// The events as lines. A transfer that another event of the same token and transaction already explains (a sale,
// a stake, an auction escrow) is left out; a mint always stays.
const NO_TOKEN = ["Claimed", "Funded"]; // the only events without a tokenId
function historyOf(events, tokenId = null) {
  const explained = new Set();
  for (const e of events) if (e.name !== "Transfer" && !NO_TOKEN.includes(e.name)) explained.add(`${e.tx}:${e.args.tokenId}`);
  const out = [];
  for (const e of events) {
    const a = e.args, id = NO_TOKEN.includes(e.name) ? null : Number(a.tokenId);
    if (tokenId !== null && id !== tokenId) continue;
    if (e.name === "BidRefunded") continue; // the next bid already says it
    if (e.name === "Transfer" && a.from !== ethers.ZeroAddress && explained.has(`${e.tx}:${a.tokenId}`)) continue;
    let html;
    switch (e.name) {
      case "Transfer": html = a.from === ethers.ZeroAddress ? t("ev_mint", { to: whoHtml(a.to) }) : t("ev_transfer", { from: whoHtml(a.from), to: whoHtml(a.to) }); break;
      case "Listed": html = t("ev_listed", { who: whoHtml(a.seller), price: P(a.price) }); break;
      case "Cancelled": html = t("ev_cancelled", { who: whoHtml(a.seller) }); break;
      case "Sold": html = t("ev_sold", { seller: whoHtml(a.seller), buyer: whoHtml(a.buyer), price: P(a.price) }); break;
      case "AuctionCreated": html = t("ev_auction", { who: whoHtml(a.seller), price: P(a.minPrice) }); break;
      case "BidPlaced": html = t("ev_bid", { who: whoHtml(a.bidder), amount: P(a.amount) }); break;
      case "AuctionCancelled": html = t("ev_au_cancel", { who: whoHtml(a.seller) }); break;
      case "AuctionSettled": html = a.winner === ethers.ZeroAddress ? t("ev_settled0", { who: whoHtml(a.seller) }) : t("ev_settled", { who: whoHtml(a.winner), amount: P(a.amount) }); break;
      case "Staked": html = t("ev_staked", { who: whoHtml(a.account) }); break;
      case "Unstaked": html = t("ev_unstaked", { who: whoHtml(a.account) }); break;
      case "Rescued": html = t("ev_rescued", { who: whoHtml(a.to) }); break;
      case "Funded": html = t("ev_funded", { amount: P(a.amount), days: t("days_n", { n: fmt(Number(a.duration) / DAY) }) }); break;
      case "Claimed": html = t("ev_claimed", { who: whoHtml(a.account), amount: P(a.amount) }); break;
      default: continue;
    }
    out.push({ id, html, time: e.time, tx: e.tx });
  }
  return out.reverse();
}
function feedHtml(lines, withToken) {
  if (!lines.length) return `<p class="note">${t(withToken ? "feed_none" : "hist_none")}</p>`;
  return `<div class="feed">${lines.map((l) => {
    const tk = l.id ? tokenOf(l.id) : null;
    const pre = withToken && tk ? `<a href="#token/${tk.id}">#${tk.id} ${esc(tk.name)}</a> · ` : "";
    const when = l.time ? `<a href="${CHAIN.explorer}/tx/${l.tx}" target="_blank" rel="noopener">${ago(l.time)}</a>` : `<a href="${CHAIN.explorer}/tx/${l.tx}" target="_blank" rel="noopener">tx</a>`;
    return `<div><span class="what">${pre}${l.html}</span><span class="when">${when}</span></div>`;
  }).join("")}</div>`;
}

// ---------- Views ----------

function subnavHtml() {
  const v = state.view === "token" ? "collection" : state.view;
  const ids = ["collection", "staking", ...(isOwner() || v === "ops" ? ["ops"] : [])];
  return `<nav class="subnav">${ids.map((id) => `<a href="#${id}" class="${v === id ? "active" : ""}">${t(`v_${id}`)}</a>`).join("")}</nav>`;
}
function walletBanner() {
  if (!state.account) return banner("info", "i", t("ro_h"), t("ro_p"));
  if (!onRightChain()) return banner("warn", "!", t("wn_h"), t("wn_p"));
  return "";
}
const balChips = () => (state.account ? `<div class="bal"><span class="chip">${P(state.data.bal)}</span></div>` : "");

function statusBadge(tk) {
  if (tk.status === "sale") return badge("good", t("b_sale"));
  if (tk.status === "auction") return now() >= tk.auction.end ? badge("warn", t("b_ended")) : badge("accent", t("b_auction"));
  if (tk.status === "staked") return badge("info", t("b_staked"));
  return badge("neutral", t("b_idle"));
}

// ----- Collection -----

function matches(tk) {
  const f = state.filter;
  if (f === "mine") return !!state.account && tk.holder === state.account;
  if (f === "all") return true;
  return tk.status === f;
}
function cardHtml(tk) {
  const mine = tk.holder === state.account;
  let rows = "", cue = t("cue_details");
  if (tk.status === "sale") {
    rows = kv(t("k_price"), P(tk.listing.price));
    if (!mine) cue = t("cue_buy");
  } else if (tk.status === "auction") {
    const a = tk.auction, ended = now() >= a.end;
    rows = kv(t(a.bidder === ethers.ZeroAddress ? "k_start" : "k_top"), P(a.bidder === ethers.ZeroAddress ? a.minPrice : a.top))
      + kv(t(ended ? "k_ended" : "k_ends"), ended ? "✓" : leftSpan(a.end));
    cue = ended ? t("cue_settle") : mine ? t("cue_details") : t("cue_bid");
  }
  if (mine && tk.status !== "auction") cue = t("cue_manage");
  return `<a class="card sp" href="#token/${tk.id}">
    ${artHtml(tk)}
    <div class="body">
      <div class="top"><h3>${esc(tk.name)}</h3>${badge("neutral", famText(tk.family))}</div>
      <div class="badges">${statusBadge(tk)}</div>
      ${rows ? `<div class="kv">${rows}</div>` : ""}
      <div class="own">${t("owner")}: <b>${esc(walletLabel(tk.holder))}</b></div>
      <span class="btn btn-sm btn-block cue">${cue}</span>
    </div>
  </a>`;
}

function stakingSummary() {
  const st = state.data.st;
  const end = st.finish === 0 ? t("st_never") : running() ? leftSpan(st.finish) : t("st_over", { date: dateText(st.finish) });
  return `<div class="card card-pad">
    <div class="card-head"><h2>${t("st_h")}</h2></div>
    <div class="kv">
      ${kv(t("st_pool"), running() ? t("per_day", { amount: P(poolPerDay()) }) : "–")}
      ${kv(t("st_count"), String(st.total))}
      ${kv(t("st_end"), end)}
      ${state.account ? kv(t("st_mine"), `<span data-earned>${P(earnedAt(Math.floor(now())))}</span>`, "good") : ""}
    </div>
    <a class="btn btn-block" href="#staking">${t("st_open")}</a>
    <p class="note">${t("st_note")}</p>
  </div>`;
}
function endingCard() {
  const auctions = state.data.tokens.filter((tk) => tk.status === "auction").sort((x, y) => x.auction.end - y.auction.end);
  const live = auctions.find((tk) => now() < tk.auction.end), tk = live ?? auctions[0];
  let body = `<p class="note">${t("au_none")}</p>`;
  if (tk) {
    const a = tk.auction, bids = a.bidder !== ethers.ZeroAddress;
    body = `<div class="auc"><div class="thumb">${artHtml(tk, { tag: false })}</div>
        <div><b>${esc(tk.name)} #${tk.id}</b><small>${t(bids ? "k_top" : "k_start")}: ${P(bids ? a.top : a.minPrice)}</small></div></div>
      ${live ? `<div class="kv">${kv(t("k_ends"), `<span class="count">${leftSpan(a.end)}</span>`)}${tk.minBid !== null ? kv(t("k_next"), P(tk.minBid)) : ""}</div>`
        : `<p class="note">${t("au_wait")}</p>`}
      <a class="btn btn-primary btn-block" href="#token/${tk.id}">${t("au_open")}</a>`;
  }
  return `<div class="card card-pad"><div class="card-head"><h2>${t("au_h")}</h2></div>${body}</div>`;
}

function viewCollection() {
  const d = state.data, list = d.tokens.filter(matches);
  const filters = ["all", "sale", "auction", "staked", "mine"].map((f) => `<button data-action="filter" data-f="${f}" class="${state.filter === f ? "active" : ""}">${t(`fl_${f}`)}</button>`).join("");
  const emptyText = !d.tokens.length ? t("empty_none") : state.filter === "mine" && !state.account ? t("empty_mine") : t("empty");
  return `<div class="phead"><div><h1>${t("h_collection")}</h1><p>${t("p_collection")}</p></div>${balChips()}</div>
    ${walletBanner()}
    <div class="lgrid" style="margin-top:16px">
      <div>
        <div class="toolbar"><div class="seg">${filters}</div><span class="muted" style="font-size:.84rem">${t("shown", { n: list.length, total: d.tokens.length })}</span></div>
        <div class="spgrid">${list.length ? list.map(cardHtml).join("") : `<div class="card empty">${emptyText}</div>`}</div>
      </div>
      <div class="lcol">
        ${stakingSummary()}
        ${endingCard()}
        <div class="card card-pad"><div class="card-head"><h2>${t("feed_h")}</h2></div>${feedHtml(historyOf(d.events).slice(0, 8), true)}</div>
      </div>
    </div>`;
}

// ----- One specimen -----

// The form fields belong to one specimen: opening another one starts them fresh.
function formFor(tk) {
  if (state.fFor === tk.id && state.f) return state.f;
  state.fFor = tk.id;
  state.f = { mode: "sell", price: "", min: "", dur: "1", unit: "d", bid: tk.minBid !== null ? exact(tk.minBid) : "" };
  return state.f;
}
const steps = (items) => `<ol class="steps">${items.map(([text, cls], i) => `<li data-n="${i + 1}" class="${cls}">${text}</li>`).join("")}</ol>`;

// The checks of the forms, shared by the drawing, the live update while typing and the transactions.
function checkSell() {
  const price = parseOrNull(state.f.price);
  return { price, err: price === null || price === 0n ? (state.f.price.trim() ? t("e_amount") : "") : "", ok: price !== null && price > 0n };
}
function checkAuction() {
  const min = parseOrNull(state.f.min), n = numOrNull(state.f.dur), dur = n === null ? null : Math.round(n * UNITS[state.f.unit]);
  const errMin = min === null || min === 0n ? (state.f.min.trim() ? t("e_amount") : "") : "";
  const errDur = dur === null || dur < MIN_DURATION || dur > MAX_DURATION ? t("e_dur") : "";
  return { min, dur, errMin, errDur, ok: !!min && min > 0n && !errDur };
}
function checkBid(tk) {
  const amount = parseOrNull(state.f.bid), d = state.data;
  let err = "";
  if (amount === null || amount === 0n) err = state.f.bid.trim() ? t("e_amount") : "";
  else if (tk.minBid !== null && amount < tk.minBid) err = t("e_bid_low", { min: P(tk.minBid) });
  else if (amount > d.bal) err = t("e_bal", { bal: P(d.bal) });
  return { amount, err, ok: !err && amount !== null && amount > 0n };
}

function ownerActions(tk) {
  const f = formFor(tk), d = state.data;
  const modes = ["sell", "auction", "stake"].map((m) => `<button data-action="mode" data-m="${m}" class="${f.mode === m ? "active" : ""}">${t(`m_${m}`)}</button>`).join("");
  let body;
  if (f.mode === "sell") {
    const c = checkSell(), appr = tk.approved === D.market;
    body = `<label class="field">${t("f_price")}<input data-f="price" inputmode="decimal" value="${esc(f.price)}" placeholder="0" autocomplete="off"><span class="ferr" id="err-price">${c.err}</span></label>
      ${steps([[t("s_appr_nft", { to: "SpecimenMarket", id: tk.id }), appr ? "done" : "now"], [t("s_list", { id: tk.id }), appr ? "now" : ""]])}
      ${actionBtn(`<button class="btn btn-primary btn-block" data-action="list" data-live="sell" ${c.ok ? "" : "disabled"}>${appr ? t("b_list") : t("b_appr_market")}</button>`)}
      <small style="margin-top:8px">${gasLine(appr ? GAS.list : GAS.approveNft + GAS.list)}</small>
      <p class="note">${t("help_sell")}</p>`;
  } else if (f.mode === "auction") {
    const c = checkAuction(), appr = tk.approved === D.auction;
    const units = ["m", "h", "d"].map((u) => `<option value="${u}" ${f.unit === u ? "selected" : ""}>${t(`u_${u}`)}</option>`).join("");
    body = `<div class="fgrid">
        <label class="field">${t("f_min")}<input data-f="min" inputmode="decimal" value="${esc(f.min)}" placeholder="0" autocomplete="off"><span class="ferr" id="err-min">${c.errMin}</span></label>
        <label class="field">${t("f_dur")}<span class="inrow"><input data-f="dur" inputmode="decimal" value="${esc(f.dur)}" autocomplete="off"><select data-f="unit">${units}</select></span><span class="ferr" id="err-dur">${c.errDur}</span></label>
      </div>
      ${steps([[t("s_appr_nft", { to: "SpecimenAuction", id: tk.id }), appr ? "done" : "now"], [t("s_create", { id: tk.id }), appr ? "now" : ""]])}
      ${actionBtn(`<button class="btn btn-primary btn-block" data-action="create" data-live="auction" ${c.ok ? "" : "disabled"}>${appr ? t("b_create") : t("b_appr_auction")}</button>`)}
      <small style="margin-top:8px">${gasLine(appr ? GAS.create : GAS.approveNft + GAS.create)}</small>
      <p class="note">${t("help_auction")}</p>`;
  } else {
    body = `${running() ? "" : banner("warn", "!", t("m_stake"), t("stake_nopool"))}
      <div style="margin-top:14px">${actionBtn(`<button class="btn btn-primary btn-block" data-action="stake" data-id="${tk.id}">${t("b_stake")}</button>`)}</div>
      <small style="margin-top:8px">${gasLine(GAS.stake)}</small>
      <p class="note">${t("help_stake")}</p>`;
  }
  return `<div class="seg modes">${modes}</div>${body}`;
}

function staleBox(tk) {
  if (!tk.stale || tk.listing.seller !== state.account) return "";
  return `${banner("warn", "!", t("stale_h"), t("stale_p"))}
    <div style="margin-top:10px">${actionBtn(`<button class="btn btn-block" data-action="cancel" data-id="${tk.id}">${t("b_cancel_list")}</button>`, "btn btn-block")}</div>`;
}

function actionsHtml(tk) {
  const me = state.account, d = state.data;
  if (!me) return `<p class="note">${t("act_ro")}</p><div style="margin-top:12px">${connectBtn()}</div>`;
  const f = formFor(tk);
  if (tk.status === "sale") {
    const price = tk.listing.price;
    if (tk.listing.seller === me) {
      const c = checkSell();
      return `<p class="note">${t("sale_mine", { price: P(price) })}</p>
        <label class="field">${t("f_price")}<input data-f="price" inputmode="decimal" value="${esc(f.price)}" placeholder="${esc(exact(price))}" autocomplete="off"><span class="ferr" id="err-price">${c.err}</span></label>
        <div class="inrow" style="margin-top:12px">${actionBtn(`<button class="btn btn-primary" data-action="list" data-live="sell" ${c.ok ? "" : "disabled"}>${t("b_relist")}</button>`, "btn btn-primary")}
          ${actionBtn(`<button class="btn" data-action="cancel" data-id="${tk.id}">${t("b_cancel_list")}</button>`, "btn")}</div>
        <small style="margin-top:8px">${gasLine(GAS.list)}</small>`;
    }
    const allowOk = d.allowMarket >= price, balOk = d.bal >= price;
    return `<div class="kv">${kv(t("k_price"), `<b>${P(price)}</b>`)}${kv(t("fd_bal"), P(d.bal), balOk ? "" : "bad")}</div>
      ${balOk ? "" : banner("bad", "!", t("cue_buy"), t("sale_bal_low", { bal: P(d.bal) }))}
      ${steps([[t("s_appr", { amount: P(price) }), allowOk ? "done" : "now"], [t("s_buy", { id: tk.id }), allowOk ? "now" : ""]])}
      ${actionBtn(`<button class="btn btn-primary btn-block" data-action="buy" data-id="${tk.id}" ${balOk ? "" : "disabled"}>${allowOk ? t("b_buy", { price: P(price) }) : t("b_appr_amount", { amount: P(price) })}</button>`)}
      <small style="margin-top:8px">${gasLine(allowOk ? GAS.buy : GAS.approve + GAS.buy)}</small>`;
  }
  if (tk.status === "auction") {
    const a = tk.auction, bids = a.bidder !== ethers.ZeroAddress, ended = now() >= a.end;
    const info = `<div class="kv">
        ${kv(t("k_start"), P(a.minPrice))}
        ${kv(t("k_top"), bids ? `${P(a.top)} · ${whoHtml(a.bidder)}${a.bidder === me ? badge("good lead-badge", t("au_lead")) : ""}` : t("no_bids"), bids ? "" : "muted")}
        ${kv(t(ended ? "k_ended" : "k_ends"), ended ? dateText(a.end) : `<span class="count">${leftSpan(a.end)}</span>`)}
        ${!ended && tk.minBid !== null ? kv(t("k_next"), P(tk.minBid)) : ""}
      </div>`;
    if (ended) {
      return `${info}<p class="note">${t(bids ? "au_ended_p" : "au_ended_p0")}</p>
        <div style="margin-top:12px">${actionBtn(`<button class="btn btn-primary btn-block" data-action="settle" data-id="${tk.id}">${t("b_settle")}</button>`)}</div>
        <small style="margin-top:8px">${gasLine(GAS.settle)}</small>`;
    }
    if (a.seller === me) {
      return `${info}<p class="note">${t(bids ? "au_mine_bids" : "au_mine_nobids")}</p>
        ${bids ? "" : `<div style="margin-top:12px">${actionBtn(`<button class="btn btn-block" data-action="cancel-au" data-id="${tk.id}">${t("b_cancel_au")}</button>`, "btn btn-block")}</div>
        <small style="margin-top:8px">${gasLine(GAS.cancelAu)}</small>`}`;
    }
    const c = checkBid(tk), amount = c.ok ? P(c.amount) : "…", allowOk = c.ok && d.allowAuction >= c.amount;
    return `${info}
      <label class="field">${t("f_bid")}<span class="inrow"><input data-f="bid" inputmode="decimal" value="${esc(f.bid)}" autocomplete="off"><button class="btn btn-sm" data-action="minbid">${t("b_min")}</button></span>
        <span class="help">${t("fd_bal")}: ${P(d.bal)}</span><span class="ferr" id="err-bid">${c.err}</span></label>
      ${steps([[`<span id="s-appr">${t("s_appr", { amount })}</span>`, allowOk ? "done" : "now"], [t("s_bid", { id: tk.id }), allowOk ? "now" : ""]])}
      ${actionBtn(`<button class="btn btn-primary btn-block" data-action="bid" data-id="${tk.id}" data-live="bid" ${c.ok ? "" : "disabled"}>${allowOk ? t("b_bid", { amount }) : t("b_appr_amount", { amount })}</button>`)}
      <small style="margin-top:8px">${gasLine(allowOk ? GAS.bid : GAS.approve + GAS.bid)}</small>
      <p class="note">${t("au_refund")} ${t("help_bid")}</p>`;
  }
  if (tk.status === "staked") {
    if (tk.staker === me) {
      return `<p class="note">${t("staked_mine")}</p>
        <div style="margin-top:12px">${actionBtn(`<button class="btn btn-primary btn-block" data-action="unstake" data-id="${tk.id}">${t("b_unstake")}</button>`)}</div>
        <small style="margin-top:8px">${gasLine(GAS.unstake)}</small>${staleBox(tk)}`;
    }
    return `<p class="note">${t("staked_other", { who: whoHtml(tk.staker) })}</p>`;
  }
  if (tk.status === "stuck") return `<p class="note">${t("stuck_p")}</p>`;
  if (tk.owner === me) return staleBox(tk) + ownerActions(tk);
  return `<p class="note">${t("idle_other")}</p>`;
}

function viewToken() {
  const tk = tokenOf(state.cur);
  if (!tk) {
    return `<div class="phead"><div><a class="back" href="#collection">${t("back")}</a><h1>${t("no_token_h")}</h1><p>${t("no_token_p", { id: state.cur })}</p></div></div>`;
  }
  const meta = tk.uri.startsWith("data:") ? (tk.meta ? t("meta_chain", { n: tk.metaBytes }) : t("meta_bad")) : t("meta_off");
  const holderRow = tk.staker ? kv(t("k_staker"), whoHtml(tk.staker)) : kv(t("k_holder"), whoHtml(tk.holder));
  return `<div class="phead"><div><a class="back" href="#collection">${t("back")}</a></div>${balChips()}</div>
    ${walletBanner()}
    <div class="tgrid" style="margin-top:16px">
      <div class="card bigart">${artHtml(tk)}</div>
      <div class="tcol">
        <div class="tinfo">
          <div class="badges">${badge("neutral", famText(tk.family))} ${statusBadge(tk)}</div>
          <h1>${esc(tk.name)} <span class="muted">#${tk.id}</span></h1>
          ${typeof tk.meta?.description === "string" ? `<p class="desc">${esc(tk.meta.description)}</p>` : ""}
          <div class="kv">
            ${holderRow}
            ${tk.tool ? kv(t("k_tool"), esc(tk.tool)) : ""}
            ${kv(t("k_contract"), addrLink(D.specimens, "GardenSpecimens (SPEC)"))}
            ${kv(t("k_meta"), meta)}
          </div>
          <a href="${CHAIN.explorer}/token/${D.specimens}/${tk.id}" target="_blank" rel="noopener">${t("explorer_nft")}</a>
        </div>
        <div class="card card-pad">
          <div class="card-head"><h2>${t("act_h")}</h2></div>
          ${actionsHtml(tk)}
        </div>
      </div>
    </div>
    <div class="card card-pad" style="margin-top:16px">
      <div class="card-head"><h2>${t("hist_h")}</h2></div>
      ${feedHtml(historyOf(state.data.events, tk.id), false)}
    </div>`;
}

// ----- Staking -----

function viewStaking() {
  const d = state.data, st = d.st, me = state.account, run_ = running();
  const end = st.finish === 0 ? t("st_never") : run_ ? `${leftSpan(st.finish)} <small>${dateText(st.finish)}</small>` : t("st_over", { date: dateText(st.finish) });
  const each = run_ && st.total > 0 ? P(poolPerDay() / BigInt(st.total)) : "–";
  const left = run_ ? P(BigInt(Math.max(0, Math.floor(st.finish - now()))) * st.rate) : "–";
  const poolCard = `<div class="card card-pad">
    <div class="card-head"><h2>${t("sp_h")}</h2></div>
    <div class="kv">
      ${kv(t("sp_rate"), run_ ? P(poolPerDay()) : "–")}
      ${kv(t("st_count"), String(st.total))}
      ${kv(t("sp_each"), each)}
      ${kv(t("st_end"), end)}
      ${kv(t("sp_left"), left, "muted")}
      ${kv(t("sp_bal"), P(st.poolBal), "muted")}
    </div>
    <p class="note">${t("sp_note")}</p>
    <details class="explain"><summary>${t("ex_h")}</summary><p>${t("ex_p")}</p></details>
  </div>`;
  if (!me) {
    return `<div class="phead"><div><h1>${t("h_staking")}</h1><p>${t("p_staking")}</p></div></div>${walletBanner()}
      <div class="lgrid" style="margin-top:16px"><div class="lmain">${poolCard}</div></div>`;
  }
  const staked = d.tokens.filter((tk) => tk.staker === me);
  const free = d.tokens.filter((tk) => tk.status === "idle" && tk.owner === me);
  for (const id of state.sel) if (!staked.some((tk) => tk.id === id)) state.sel.delete(id);
  const mineDay = run_ && st.total > 0 ? P((poolPerDay() * BigInt(st.myCount)) / BigInt(st.total)) : "–";
  const thumb = (tk) => `<div class="thumb sm">${artHtml(tk, { tag: false })}</div>`;
  const stakedRows = staked.map((tk) => `<label class="srow"><input type="checkbox" data-sel="${tk.id}" ${state.sel.has(tk.id) ? "checked" : ""}>${thumb(tk)}
      <span class="grow"><a href="#token/${tk.id}">${esc(tk.name)}</a> <span class="muted">#${tk.id}</span></span></label>`).join("");
  const freeRows = free.map((tk) => `<div class="srow">${thumb(tk)}<span class="grow"><a href="#token/${tk.id}">${esc(tk.name)}</a> <span class="muted">#${tk.id}</span></span>
      ${actionBtn(`<button class="btn btn-sm" data-action="stake" data-id="${tk.id}">${t("b_stake")}</button>`, "btn btn-sm")}</div>`).join("");
  const earned = earnedAt(Math.floor(now()));
  return `<div class="phead"><div><h1>${t("h_staking")}</h1><p>${t("p_staking")}</p></div>${balChips()}</div>
    ${walletBanner()}
    <div class="lgrid" style="margin-top:16px">
      <div class="lmain">
        <div class="card card-pad">
          <div class="card-head"><h2>${t("sm_h")}</h2></div>
          <div class="kv">
            ${kv(t("sm_count"), String(st.myCount))}
            ${kv(t("sm_earned"), `<b data-earned>${P(earned)}</b>`, "good")}
            ${kv(t("sm_day"), mineDay)}
          </div>
          ${actionBtn(`<button class="btn btn-primary btn-block" data-action="claim" ${earned > 0n ? "" : "disabled"}>${t("b_claim")}</button>`)}
          <small style="margin-top:8px">${gasLine(GAS.claim)}</small>
        </div>
        <div class="card card-pad">
          <div class="card-head"><h2>${t("sm_list_h")}</h2><small>${staked.length}</small></div>
          ${staked.length ? `${stakedRows}<div style="margin-top:12px">${actionBtn(`<button class="btn btn-block" data-action="unstake-sel" ${state.sel.size ? "" : "disabled"}>${t("b_unstake_sel", { n: state.sel.size })}</button>`, "btn btn-block")}</div>
            <small style="margin-top:8px">${gasLine(GAS.unstake)}</small>` : `<p class="note">${t("sm_none")}</p>`}
        </div>
        <div class="card card-pad">
          <div class="card-head"><h2>${t("sm_free_h")}</h2><small>${free.length}</small></div>
          ${free.length ? `${running() ? "" : banner("warn", "!", t("m_stake"), t("stake_nopool"))}${freeRows}<p class="note">${t("sm_free_note")} ${gasLine(GAS.stake)}</p>` : `<p class="note">${t("sm_free_none")}</p>`}
        </div>
      </div>
      <div class="lcol">${poolCard}</div>
    </div>`;
}

// ----- Operations -----

function mintJson() {
  const m = state.m;
  const attributes = [{ trait_type: "Family", value: m.fam }];
  if (m.ai.trim()) attributes.push({ trait_type: "Generated with", value: m.ai.trim() });
  return JSON.stringify({ name: m.name.trim(), description: m.desc.trim(), image: m.img.trim(), attributes });
}
function base64(text) {
  let s = "";
  new TextEncoder().encode(text).forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s);
}
const dataUri = (json) => `data:application/json;base64,${base64(json)}`;
function checkMint() {
  const m = state.m;
  const to = m.to.trim();
  const errTo = ethers.isAddress(to) ? "" : t("e_to");
  const errName = m.name.trim() ? "" : t("e_name");
  const errImg = m.img.trim() === "" || m.img.trim().startsWith("https://") ? "" : t("e_img");
  const dup = state.data.tokens.find((tk) => tk.name === m.name.trim());
  return { errTo, errName, errImg, dup, ok: !errTo && !errName && !errImg };
}
function mintPreview() {
  const json = mintJson(), src = imgSrc(state.m.img.trim());
  return `<div class="thumb"><div class="art">${CUBE}${src ? `<img src="${esc(src)}" alt="" onerror="this.remove()">` : ""}</div></div>
    <div><pre class="mono">${esc(json)}</pre><small style="margin-top:6px">${t("mint_size", { n: new TextEncoder().encode(json).length, m: dataUri(json).length })}</small></div>`;
}
function checkFund() {
  const f = state.fund, st = state.data.st;
  const amount = parseOrNull(f.amt), days = numOrNull(f.days);
  const dur = days === null ? null : Math.round(days * DAY);
  const at = Math.floor(now());
  const leftover = at < st.finish ? BigInt(st.finish - at) * st.rate : 0n;
  const rate = amount && dur ? (amount + leftover) / BigInt(dur) : 0n;
  let errAmt = amount === null || amount === 0n ? (f.amt.trim() ? t("e_amount") : "") : amount > state.data.bal ? t("e_bal", { bal: P(state.data.bal) }) : "";
  const errDays = days === null ? (f.days.trim() ? t("e_days") : "") : "";
  if (!errAmt && amount && dur && rate === 0n) errAmt = t("hint_RewardRateZero");
  return { amount, dur, leftover, rate, end: dur ? at + dur : null, errAmt, errDays, ok: !!amount && !!dur && !errAmt && !errDays && rate > 0n };
}
function fundFacts(c) {
  return `${kv(t("fd_leftover"), P(c.leftover), "muted")}
    ${kv(t("fd_rate"), c.ok ? P(c.rate * BigInt(DAY)) : "–")}
    ${kv(t("fd_end"), c.end ? dateText(c.end) : "–")}`;
}

function viewOps() {
  const d = state.data, st = d.st, me = state.account;
  const nextId = d.tokens.length + 1;
  const canMint = me === d.specOwner, canFund = me === d.stakingOwner;
  if (!state.m.to && me) state.m.to = me;
  if (!state.m.img) state.m.img = `${IMAGES}${nextId}.jpeg`;
  if (!state.m.file) state.m.file = String(nextId);
  const m = state.m, cm = checkMint(), cf = checkFund();
  const fams = FAMILIES.map((x) => `<option value="${x}" ${m.fam === x ? "selected" : ""}>${t(`fam_${x}`)}</option>`).join("");
  const allowOk = cf.ok && d.allowStaking >= cf.amount, amount = cf.ok ? P(cf.amount) : "…";
  return `<div class="phead"><div><h1>${t("h_ops")}</h1><p>${t("p_ops", { who: whoHtml(d.specOwner) })}</p></div>${balChips()}</div>
    ${walletBanner() || (!canMint && !canFund ? banner("info", "i", t("ops_ro_h"), t("ops_ro_p")) : "")}
    <div class="lgrid" style="margin-top:16px">
      <div class="lmain">
        <div class="card card-pad">
          <div class="card-head"><h2>${t("mint_h")}</h2>${badge("accent", t("mint_next", { id: nextId }))}</div>
          <p class="note">${t("mint_p")}</p>
          <label class="field">${t("f_file")}<span class="inrow"><input data-m="file" inputmode="numeric" value="${esc(m.file)}" autocomplete="off"><button class="btn" data-action="fill">${t("b_fill")}</button></span><span class="ferr" id="err-file">${esc(m.fileErr)}</span></label>
          <div class="fgrid">
            <label class="field">${t("f_name")}<input data-m="name" value="${esc(m.name)}" autocomplete="off"><span class="ferr" id="err-mname">${m.name ? cm.errName : ""}</span></label>
            <label class="field">${t("f_fam")}<select data-m="fam">${fams}</select></label>
          </div>
          <label class="field">${t("f_desc")}<textarea data-m="desc" rows="2">${esc(m.desc)}</textarea></label>
          <label class="field">${t("f_img")}<input data-m="img" class="mono" value="${esc(m.img)}" autocomplete="off"><span class="ferr" id="err-mimg">${cm.errImg}</span></label>
          <div class="fgrid">
            <label class="field">${t("f_to")}<input data-m="to" class="mono" value="${esc(m.to)}" autocomplete="off"><span class="ferr" id="err-mto">${m.to ? cm.errTo : ""}</span></label>
            <label class="field">${t("f_ai")}<input data-m="ai" value="${esc(m.ai)}" autocomplete="off"></label>
          </div>
          <div class="mprev" id="mprev">${mintPreview()}</div>
          <p class="note" id="mdup">${cm.dup ? t("mint_dup", { id: cm.dup.id }) : ""}</p>
          <div style="margin-top:12px">${actionBtn(`<button class="btn btn-primary btn-block" data-action="mint" data-live="mint" ${cm.ok && canMint ? "" : "disabled"}>${t("b_mint", { id: nextId })}</button>`)}</div>
          <small style="margin-top:8px">${gasLine(GAS.mint)}</small>
        </div>
      </div>
      <div class="lcol">
        <div class="card card-pad">
          <div class="card-head"><h2>${t("fund_h")}</h2></div>
          <div class="kv">
            ${kv(t("st_pool"), running() ? t("per_day", { amount: P(poolPerDay()) }) : "–")}
            ${kv(t("st_end"), st.finish === 0 ? t("st_never") : running() ? leftSpan(st.finish) : t("st_over", { date: dateText(st.finish) }))}
            ${kv(t("st_count"), String(st.total))}
            ${me ? kv(t("fd_bal"), P(d.bal)) : ""}
          </div>
          <p class="note">${t("fund_p")}</p>
          <label class="field">${t("f_famt")}<input data-fund="amt" inputmode="decimal" value="${esc(state.fund.amt)}" placeholder="0" autocomplete="off"><span class="ferr" id="err-famt">${cf.errAmt}</span></label>
          <label class="field">${t("f_fdays")}<input data-fund="days" inputmode="decimal" value="${esc(state.fund.days)}" placeholder="0" autocomplete="off"><span class="ferr" id="err-fdays">${cf.errDays}</span></label>
          <div class="kv" id="ffacts">${fundFacts(cf)}</div>
          ${st.total === 0 ? banner("warn", "!", t("m_stake"), t("fd_nostake")) : ""}
          ${steps([[`<span id="s-fappr">${t("s_appr", { amount })}</span>`, allowOk ? "done" : "now"], [t("s_fund"), allowOk ? "now" : ""]])}
          ${actionBtn(`<button class="btn btn-primary btn-block" data-action="fund" data-live="fund" ${cf.ok && canFund ? "" : "disabled"}>${allowOk ? t("b_fund", { amount }) : t("b_appr_amount", { amount })}</button>`)}
          <small style="margin-top:8px">${gasLine(allowOk ? GAS.fund : GAS.approve + GAS.fund)}</small>
        </div>
      </div>
    </div>`;
}

// While typing: only the checks, the texts that depend on the amount and the buttons change, so the field keeps focus.
function liveForm() {
  const set = (sel, html) => {
    const el = $(sel);
    if (el) el.innerHTML = html;
  };
  const btn = (live) => $(`[data-live="${live}"]`);
  if (state.view === "token") {
    const tk = tokenOf(state.cur), d = state.data;
    if (!tk || !state.f) return;
    if ($("#err-price")) {
      const c = checkSell();
      set("#err-price", c.err);
      if (btn("sell")) btn("sell").disabled = !c.ok;
    }
    if ($("#err-min")) {
      const c = checkAuction();
      set("#err-min", c.errMin);
      set("#err-dur", c.errDur);
      if (btn("auction")) btn("auction").disabled = !c.ok;
    }
    if ($("#err-bid")) {
      const c = checkBid(tk), amount = c.ok ? P(c.amount) : "…", allowOk = c.ok && d.allowAuction >= c.amount;
      set("#err-bid", c.err);
      set("#s-appr", t("s_appr", { amount }));
      const b = btn("bid");
      if (b) {
        b.disabled = !c.ok;
        b.textContent = allowOk ? t("b_bid", { amount }) : t("b_appr_amount", { amount });
      }
    }
  } else if (state.view === "ops") {
    const d = state.data, cm = checkMint(), cf = checkFund();
    set("#err-mname", state.m.name ? cm.errName : "");
    set("#err-mimg", cm.errImg);
    set("#err-mto", state.m.to ? cm.errTo : "");
    set("#mprev", mintPreview());
    set("#mdup", cm.dup ? t("mint_dup", { id: cm.dup.id }) : "");
    if (btn("mint")) btn("mint").disabled = !cm.ok || state.account !== d.specOwner;
    const amount = cf.ok ? P(cf.amount) : "…", allowOk = cf.ok && d.allowStaking >= cf.amount;
    set("#err-famt", cf.errAmt);
    set("#err-fdays", cf.errDays);
    set("#ffacts", fundFacts(cf));
    set("#s-fappr", t("s_appr", { amount }));
    const b = btn("fund");
    if (b) {
      b.disabled = !cf.ok || state.account !== d.stakingOwner;
      b.textContent = allowOk ? t("b_fund", { amount }) : t("b_appr_amount", { amount });
    }
  }
}

// ---------- Drawing ----------

function render() {
  const main = $("#main");
  if (!state.data) {
    main.innerHTML = `<p class="loading">${t("loading_chain")}</p>`;
    return;
  }
  const views = { collection: viewCollection, token: viewToken, staking: viewStaking, ops: viewOps };
  main.innerHTML = subnavHtml() + views[state.view]();
}

// The view is in the address after # (#collection, #token/<id>, #staking, #ops), so a reload keeps it.
function applyHash() {
  const [view, arg] = location.hash.slice(1).split("/");
  if (view === "token" && /^\d+$/.test(arg ?? "")) {
    state.view = "token";
    state.cur = Number(arg);
  } else state.view = ["staking", "ops"].includes(view) ? view : "collection";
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

// One parsed event of ours from a receipt, or null.
function findEvent(receipt, name) {
  const ours = [D.specimens, D.market, D.auction, D.staking];
  for (const log of receipt.logs) {
    if (!ours.includes(ethers.getAddress(log.address))) continue;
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

// Step 1 of a two-step action: the NFT approval for the market or the auction. The main call is simulated first:
// if it has any other problem than the missing approval, that shows now and the wallet does not open.
async function approveNft(tk, target, toName, simulate, okError, nextLabel) {
  try {
    await simulate();
  } catch (err) {
    if (err.revert?.name !== okError) throw err;
  }
  const receipt = await send(t("lb_appr_nft", { id: tk.id, to: toName }), specC(), "approve", [target, tk.id]);
  await reload();
  toast(esc(t("dn_appr_nft", { next: nextLabel })), receipt.hash, 12000);
}
// Step 1 of a POLLEN payment: an allowance for exactly this amount, after the same kind of simulation.
async function approvePollen(spender, amount, simulate, nextLabel) {
  try {
    await simulate();
  } catch (err) {
    if (!isAllowanceError(err)) throw err;
  }
  const receipt = await send(t("lb_appr", { amount: exactP(amount) }), pollenC(), "approve", [spender, amount]);
  await reload();
  toast(esc(t("dn_appr", { amount: exactP(amount), next: nextLabel })), receipt.hash, 12000);
}

async function listToken() {
  const tk = tokenOf(state.cur), c = checkSell();
  if (!c.ok) throw new Error(t("e_amount"));
  const args = [tk.id, c.price];
  const simulate = () => marketC().list.staticCall(...args, from());
  if (tk.approved !== D.market) return approveNft(tk, D.market, "SpecimenMarket", simulate, "MarketNotApproved", t("b_list"));
  await simulate();
  const receipt = await send(t("lb_list", { id: tk.id }), marketC(), "list", args);
  state.f.price = "";
  await reload();
  toast(esc(t("dn_list", { id: tk.id, price: exactP(c.price) })), receipt.hash, 12000);
}

async function cancelListing(el) {
  const id = Number(el.dataset.id);
  await marketC().cancel.staticCall(id, from());
  const receipt = await send(t("lb_cancel", { id }), marketC(), "cancel", [id]);
  await reload();
  toast(esc(t("dn_cancel", { id })), receipt.hash, 12000);
}

async function buyToken(el) {
  const tk = tokenOf(Number(el.dataset.id)), price = tk.listing.price;
  const args = [tk.id, price];
  const simulate = () => marketC().buy.staticCall(...args, from());
  if (state.data.allowMarket < price) return approvePollen(D.market, price, simulate, t("b_buy", { price: P(price) }));
  await simulate();
  const receipt = await send(t("lb_buy", { id: tk.id }), marketC(), "buy", args);
  await reload();
  toast(esc(t("dn_buy", { id: tk.id, price: exactP(price) })), receipt.hash, 15000);
}

async function createAuction() {
  const tk = tokenOf(state.cur), c = checkAuction();
  if (!c.ok) throw new Error(c.errDur || t("e_amount"));
  const args = [tk.id, c.min, c.dur];
  const simulate = () => auctionC().createAuction.staticCall(...args, from());
  if (tk.approved !== D.auction) return approveNft(tk, D.auction, "SpecimenAuction", simulate, "ERC721InsufficientApproval", t("b_create"));
  await simulate();
  const receipt = await send(t("lb_create", { id: tk.id }), auctionC(), "createAuction", args);
  const ev = findEvent(receipt, "AuctionCreated");
  await reload();
  toast(esc(t("dn_create", { id: tk.id, end: ev ? dateText(Number(ev.endTime)) : "?" })), receipt.hash, 15000);
}

async function placeBid(el) {
  const tk = tokenOf(Number(el.dataset.id)), c = checkBid(tk);
  if (!c.ok) throw new Error(c.err || t("e_amount"));
  const args = [tk.id, c.amount];
  const simulate = () => auctionC().bid.staticCall(...args, from());
  if (state.data.allowAuction < c.amount) return approvePollen(D.auction, c.amount, simulate, t("b_bid", { amount: P(c.amount) }));
  await simulate();
  const receipt = await send(t("lb_bid", { id: tk.id }), auctionC(), "bid", args);
  await reload();
  const next = tokenOf(tk.id);
  if (state.f && next?.minBid !== null && next?.minBid !== undefined) state.f.bid = exact(next.minBid);
  render();
  toast(esc(t("dn_bid", { id: tk.id, amount: exactP(c.amount) })), receipt.hash, 15000);
}

async function settleAuction(el) {
  const id = Number(el.dataset.id);
  await auctionC().settle.staticCall(id, from());
  const receipt = await send(t("lb_settle", { id }), auctionC(), "settle", [id]);
  const ev = findEvent(receipt, "AuctionSettled");
  await reload();
  const who = ev ? walletLabel(ev.winner === ethers.ZeroAddress ? ev.seller : ev.winner) : "?";
  toast(esc(t("dn_settle", { id, who })), receipt.hash, 15000);
}

async function cancelAuction(el) {
  const id = Number(el.dataset.id);
  await auctionC().cancel.staticCall(id, from());
  const receipt = await send(t("lb_cancel_au", { id }), auctionC(), "cancel", [id]);
  await reload();
  toast(esc(t("dn_cancel_au", { id })), receipt.hash, 12000);
}

// Staking is a safe transfer to the staking contract: one transaction, no approval.
async function stakeToken(el) {
  const id = Number(el.dataset.id);
  const args = [state.account, D.staking, id];
  await specC().safeTransferFrom.staticCall(...args, from());
  const receipt = await send(t("lb_stake", { id }), specC(), "safeTransferFrom", args);
  await reload();
  toast(esc(t("dn_stake", { id })), receipt.hash, 12000);
}

async function unstakeIds(ids) {
  const list = ids.map((id) => `#${id}`).join(", ");
  await stakingC().unstake.staticCall(ids, from());
  const receipt = await send(t("lb_unstake", { ids: list }), stakingC(), "unstake", [ids]);
  for (const id of ids) state.sel.delete(id);
  await reload();
  toast(esc(t("dn_unstake", { ids: list })), receipt.hash, 12000);
}

async function claimRewards() {
  await stakingC().claim.staticCall(from());
  const receipt = await send(t("lb_claim"), stakingC(), "claim", []);
  const ev = findEvent(receipt, "Claimed");
  await reload();
  toast(esc(t("dn_claim", { amount: ev ? exactP(ev.amount) : "?" })), receipt.hash, 15000);
}

async function fundPool() {
  const c = checkFund();
  if (!c.ok) throw new Error(c.errAmt || c.errDays || t("e_amount"));
  const args = [c.amount, c.dur];
  const simulate = () => stakingC().fund.staticCall(...args, from());
  if (state.data.allowStaking < c.amount) return approvePollen(D.staking, c.amount, simulate, t("b_fund", { amount: P(c.amount) }));
  await simulate();
  const receipt = await send(t("lb_fund"), stakingC(), "fund", args);
  const ev = findEvent(receipt, "Funded");
  state.fund = { amt: "", days: "" };
  await reload();
  toast(esc(t("dn_fund", { amount: exactP(c.amount), end: ev ? dateText(Number(ev.periodFinish)) : "?" })), receipt.hash, 15000);
}

async function mintToken() {
  const c = checkMint();
  if (!c.ok) throw new Error(c.errName || c.errTo || c.errImg);
  const to = ethers.getAddress(state.m.to.trim()), uri = dataUri(mintJson());
  const id = Number(await specC().safeMint.staticCall(to, uri, from()));
  const receipt = await send(t("lb_mint", { id }), specC(), "safeMint", [to, uri]);
  state.m = { to: "", name: "", desc: "", fam: "Flora", img: "", ai: "Google Gemini", file: "", fileErr: "" };
  await reload();
  go(`#token/${id}`);
  toast(esc(t("dn_mint", { id, to: walletLabel(to) })), receipt.hash, 15000);
}

// ---------- Actions ----------

const ACTIONS = {
  connect: connectWallet,
  "switch-net": ensureNetwork,
  filter(el) {
    state.filter = el.dataset.f;
    render();
  },
  mode(el) {
    if (state.f) state.f.mode = el.dataset.m;
    render();
  },
  minbid() {
    const tk = tokenOf(state.cur);
    if (!tk || tk.minBid === null || !state.f) return;
    state.f.bid = exact(tk.minBid);
    const input = $('[data-f="bid"]');
    if (input) input.value = state.f.bid;
    liveForm();
  },
  async fill() {
    const n = state.m.file.trim();
    state.m.fileErr = "";
    const r = /^\d+$/.test(n) ? await fetch(`specimens/${n}.json`, { cache: "no-cache" }).catch(() => null) : null;
    const j = r?.ok ? await r.json().catch(() => null) : null;
    if (!j) {
      state.m.fileErr = t("e_file", { n });
    } else {
      Object.assign(state.m, {
        name: String(j.name ?? ""), desc: String(j.description ?? ""), img: String(j.image ?? ""),
        fam: attrOf(j, "Family") ?? "Flora", ai: attrOf(j, "Generated with") ?? "",
      });
    }
    render();
  },
  list: txAction(listToken),
  cancel: txAction(cancelListing),
  buy: txAction(buyToken),
  create: txAction(createAuction),
  bid: txAction(placeBid),
  settle: txAction(settleAuction),
  "cancel-au": txAction(cancelAuction),
  stake: txAction(stakeToken),
  unstake: txAction((el) => unstakeIds([Number(el.dataset.id)])),
  "unstake-sel": txAction(() => unstakeIds([...state.sel].sort((a, b) => a - b))),
  claim: txAction(claimRewards),
  fund: txAction(fundPool),
  mint: txAction(mintToken),
};

// ---------- Start ----------

async function start() {
  await initPage("nft", TEXTS);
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
    const el = e.target;
    if (el.matches("[data-f]") && state.f) {
      state.f[el.dataset.f] = el.value;
      liveForm();
    } else if (el.matches("[data-m]")) {
      state.m[el.dataset.m] = el.value;
      liveForm();
    } else if (el.matches("[data-fund]")) {
      state.fund[el.dataset.fund] = el.value;
      liveForm();
    } else if (el.matches("[data-sel]")) {
      const id = Number(el.dataset.sel);
      if (el.checked) state.sel.add(id);
      else state.sel.delete(id);
      const b = $('[data-action="unstake-sel"]');
      if (b) {
        b.disabled = state.sel.size === 0;
        b.textContent = t("b_unstake_sel", { n: state.sel.size });
      }
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.matches('[data-m="file"]')) run(ACTIONS.fill)();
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
    state.sel.clear();
    state.m.to = "";
    render();
    await reload();
  }));

  const typing = () => document.activeElement?.closest("#main input, #main select, #main textarea");
  // Every second: the countdowns and the reward counters. When an auction runs out, the view is drawn again.
  setInterval(() => {
    if (!state.data) return;
    let over = false;
    document.querySelectorAll("[data-left]").forEach((el) => {
      const left = Number(el.dataset.left) - now();
      if (left < 0) over = true;
      el.textContent = leftText(left);
    });
    const earned = document.querySelectorAll("[data-earned]");
    if (earned.length) {
      const text = P(earnedAt(Math.floor(now())));
      earned.forEach((el) => (el.textContent = text));
    }
    if (over && !typing()) render();
  }, 1000);
  // Every 30 seconds: fresh data (bids from others), unless a transaction runs or a field is being typed in.
  setInterval(() => {
    if (!state.data || busy || document.hidden || typing()) return;
    reload().catch(console.error);
  }, 30000);

  await reload();
}

run(start)();

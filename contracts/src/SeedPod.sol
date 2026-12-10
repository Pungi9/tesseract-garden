// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC1155} from "@openzeppelin/contracts/token/ERC1155/ERC1155.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

/// @title Seed Pod
/// @notice A provably fair loot crate: a seed pod costs POLLEN and grows 5 specimens (ERC-1155), each Common, Rare,
///         Epic or Legendary with 60/30/9/1% odds, with a per-wallet pity guarantee.
/// @dev Fair randomness with commit–reveal:
///      1. the house (owner) commits hashes of its secrets in advance: keccak256(abi.encode(secret));
///      2. the player opens a pod: names the next index, gives a seed (in the clear) and pays;
///      3. the house reveals the secret before the deadline; the result is
///         rand = keccak256(abi.encode(secret, seed, index, player, this contract, chainId)).
///      If the house does not reveal in time, the player gets the price back. The house cannot change the result,
///      only withhold it, and that only costs it (minting is free for the house, but it refunds the price).
///      The reveal credits the specimens without calling the recipient (`_update`), so a player contract cannot
///      reject a bad result and then re-roll for free through the refund.
contract SeedPod is ERC1155, Ownable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    /// @notice State of an opening: none, waiting for reveal, revealed, refunded.
    enum Status {
        None,
        Pending,
        Revealed,
        Refunded
    }

    /// @notice An opening. Player, time and status fit in one storage slot.
    struct Opening {
        address player;
        uint64 openedAt;
        Status status;
        bytes32 seed;
    }

    /// @notice The two pity counters: revealed pods since the last Epic (or better), and since the last Legendary.
    struct Pity {
        uint8 sinceEpic;
        uint8 sinceLegendary;
    }

    string public constant name = "Seed Pod Specimens";
    string public constant symbol = "POD";

    uint256 public constant SLOTS = 5;
    uint256 public constant SPECIMEN_COUNT = 20;
    /// @notice Bounds of the roll (w mod 10,000): 0–5999 Common, 6000–8999 Rare, 9000–9899 Epic, 9900–9999 Legendary.
    uint256 public constant ROLL_RANGE = 10_000;
    uint256 public constant RARE_FROM = 6_000;
    uint256 public constant EPIC_FROM = 9_000;
    uint256 public constant LEGENDARY_FROM = 9_900;

    uint8 public constant COMMON = 0;
    uint8 public constant RARE = 1;
    uint8 public constant EPIC = 2;
    uint8 public constant LEGENDARY = 3;

    IERC20 public immutable pollen;
    /// @notice Price of one pod in POLLEN (wei).
    uint256 public immutable price;
    /// @notice Seconds the house has to reveal after an opening. After that only a refund is possible.
    uint256 public immutable revealTimeout;
    /// @notice The pity threshold: the n-th pod in a row without an Epic surely has an Epic.
    uint8 public immutable pityEpic;
    /// @notice The n-th pod in a row without a Legendary surely has a Legendary.
    uint8 public immutable pityLegendary;

    /// @notice The house's committed hashes, by index.
    bytes32[] public commitments;
    /// @notice The openings, by index (an opening's index = the index of its hash).
    Opening[] public openings;
    /// @notice A wallet's pending opening index + 1 (0 = no pending opening).
    mapping(address player => uint256) public pendingOf;
    mapping(address player => Pity) public pity;
    /// @notice Number of pending openings; this many times the price backs the refunds.
    uint256 public pendingCount;

    event Committed(uint256 indexed firstIndex, uint256 count);
    event Opened(uint256 indexed index, address indexed player, bytes32 seed);
    /// @dev The two counters are the values before the reveal; with them and the secret anyone can recompute the
    ///      5 specimens.
    event Revealed(
        uint256 indexed index,
        address indexed player,
        bytes32 secret,
        uint256[5] ids,
        uint8 sinceEpicBefore,
        uint8 sinceLegendaryBefore
    );
    event Refunded(uint256 indexed index, address indexed player);
    event Withdrawn(address indexed to, uint256 amount);

    error EmptyBatch();
    error ZeroCommitment(uint256 index);
    error WrongIndex(uint256 expected);
    error NoCommitment();
    error AlreadyPending(uint256 index);
    error NotPending(uint256 index);
    error RevealExpired(uint256 index);
    error NotExpired(uint256 index);
    error WrongSecret(uint256 index);
    error NothingToWithdraw();
    error UnknownSpecimen(uint256 id);

    constructor(address pollen_, uint256 price_, uint256 revealTimeout_, uint8 pityEpic_, uint8 pityLegendary_)
        ERC1155("")
        Ownable(msg.sender)
    {
        pollen = IERC20(pollen_);
        price = price_;
        revealTimeout = revealTimeout_;
        pityEpic = pityEpic_;
        pityLegendary = pityLegendary_;
    }

    // ---------------------------------------------------------------- the house

    /// @notice Commits new hashes from the next index on. House only.
    function commit(bytes32[] calldata hashes) external onlyOwner {
        if (hashes.length == 0) revert EmptyBatch();
        uint256 first = commitments.length;
        for (uint256 i; i < hashes.length; ++i) {
            if (hashes[i] == bytes32(0)) revert ZeroCommitment(first + i);
            commitments.push(hashes[i]);
        }
        emit Committed(first, hashes.length);
    }

    /// @notice Withdraws the free POLLEN to the house: the balance minus the price of the pending openings.
    function withdraw() external nonReentrant onlyOwner returns (uint256 amount) {
        amount = freeBalance();
        if (amount == 0) revert NothingToWithdraw();
        emit Withdrawn(msg.sender, amount);
        pollen.safeTransfer(msg.sender, amount);
    }

    // ---------------------------------------------------------------- the player

    /// @notice Opens a pod. `index` must be the next index: that way the house cannot shift which secret the
    ///         player gets by squeezing in an opening of its own (this call then reverts).
    function open(uint256 index, bytes32 seed) external nonReentrant {
        uint256 next = openings.length;
        if (index != next) revert WrongIndex(next);
        if (index >= commitments.length) revert NoCommitment();
        uint256 pending = pendingOf[msg.sender];
        if (pending != 0) revert AlreadyPending(pending - 1);

        openings.push(Opening(msg.sender, uint64(block.timestamp), Status.Pending, seed));
        pendingOf[msg.sender] = index + 1;
        ++pendingCount;
        emit Opened(index, msg.sender, seed);
        pollen.safeTransferFrom(msg.sender, address(this), price);
    }

    /// @notice Reveals the secret and credits the 5 specimens. Anyone who knows the secret can call it.
    function reveal(uint256 index, bytes32 secret) external nonReentrant returns (uint256[5] memory ids) {
        Opening storage o = _pending(index);
        if (block.timestamp > uint256(o.openedAt) + revealTimeout) revert RevealExpired(index);
        if (keccak256(abi.encode(secret)) != commitments[index]) revert WrongSecret(index);

        address player = o.player;
        Pity memory before = pity[player];
        ids = draw(secret, o.seed, index, player, before.sinceEpic, before.sinceLegendary);

        uint256[] memory idList = new uint256[](SLOTS);
        uint256[] memory values = new uint256[](SLOTS);
        bool gotEpic;
        bool gotLegendary;
        for (uint256 k; k < SLOTS; ++k) {
            idList[k] = ids[k];
            values[k] = 1;
            uint8 r = rarityOf(ids[k]);
            if (r >= EPIC) gotEpic = true;
            if (r == LEGENDARY) gotLegendary = true;
        }
        pity[player] = Pity(
            gotEpic ? uint8(0) : before.sinceEpic + 1, gotLegendary ? uint8(0) : before.sinceLegendary + 1
        );
        o.status = Status.Revealed;
        delete pendingOf[player];
        --pendingCount;

        emit Revealed(index, player, secret, ids, before.sinceEpic, before.sinceLegendary);
        // Mint without calling the recipient (see the contract description).
        _update(address(0), player, idList, values);
    }

    /// @notice Refund if the house did not reveal in time. Anyone can call it; the price goes to the player.
    function refund(uint256 index) external nonReentrant {
        Opening storage o = _pending(index);
        if (block.timestamp <= uint256(o.openedAt) + revealTimeout) revert NotExpired(index);

        address player = o.player;
        o.status = Status.Refunded;
        delete pendingOf[player];
        --pendingCount;
        emit Refunded(index, player);
        pollen.safeTransfer(player, price);
    }

    // ---------------------------------------------------------------- views

    function commitmentCount() external view returns (uint256) {
        return commitments.length;
    }

    function openingCount() external view returns (uint256) {
        return openings.length;
    }

    /// @notice POLLEN the house can withdraw: the balance minus the price of the pending openings.
    function freeBalance() public view returns (uint256) {
        uint256 balance = pollen.balanceOf(address(this));
        uint256 reserved = pendingCount * price;
        return balance > reserved ? balance - reserved : 0;
    }

    /// @notice The draw: the same one `reveal` uses. The two counters are the values before the reveal.
    /// @dev Per slot w = keccak256(abi.encode(rand, k)); the rarity comes from the roll w mod 10,000, the specimen
    ///      within the rarity from (w / 10,000) mod the number of specimens. Pity lifts the 5th slot, with the same
    ///      w; if both guarantees are due, Legendary wins.
    function draw(
        bytes32 secret,
        bytes32 seed,
        uint256 index,
        address player,
        uint256 sinceEpic,
        uint256 sinceLegendary
    ) public view returns (uint256[5] memory ids) {
        bytes32 rand = keccak256(abi.encode(secret, seed, index, player, address(this), block.chainid));
        bool hasEpic;
        bool hasLegendary;
        uint256 w;
        for (uint256 k; k < SLOTS; ++k) {
            w = uint256(keccak256(abi.encode(rand, k)));
            uint256 roll = w % ROLL_RANGE;
            uint8 r = roll < RARE_FROM ? COMMON : roll < EPIC_FROM ? RARE : roll < LEGENDARY_FROM ? EPIC : LEGENDARY;
            ids[k] = _pick(r, w);
            if (r >= EPIC) hasEpic = true;
            if (r == LEGENDARY) hasLegendary = true;
        }
        // Here w is the 5th slot's value.
        if (!hasLegendary && sinceLegendary + 1 >= pityLegendary) {
            ids[SLOTS - 1] = _pick(LEGENDARY, w);
        } else if (!hasEpic && sinceEpic + 1 >= pityEpic) {
            ids[SLOTS - 1] = _pick(EPIC, w);
        }
    }

    /// @notice A specimen's rarity from its id: 1–8 Common, 9–14 Rare, 15–18 Epic, 19–20 Legendary.
    function rarityOf(uint256 id) public pure returns (uint8) {
        if (id == 0 || id > SPECIMEN_COUNT) revert UnknownSpecimen(id);
        return id <= 8 ? COMMON : id <= 14 ? RARE : id <= 18 ? EPIC : LEGENDARY;
    }

    /// @notice A specimen's data: name, rarity and family (Flora, Fungi or Fauna).
    function specimen(uint256 id) public pure returns (string memory specimenName, uint8 rarity, string memory family) {
        rarity = rarityOf(id);
        specimenName = _field(NAMES, id - 1);
        family = _field(FAMILY_NAMES, uint8(FAMILIES[id - 1]) - 48);
    }

    /// @notice On-chain metadata: data:application/json;base64 JSON with name, description and attributes.
    function uri(uint256 id) public pure override returns (string memory) {
        (string memory specimenName, uint8 rarity, string memory family) = specimen(id);
        string memory rarityName = _rarityName(rarity);
        string memory json = string.concat(
            '{"name":"',
            specimenName,
            '","description":"Seed Pod specimen #',
            Strings.toString(id),
            ": ",
            rarityName,
            " ",
            family,
            '. Grown from a provably fair seed pod in Tesseract Garden on the Elysium testnet.","attributes":[{"trait_type":"Rarity","value":"',
            rarityName,
            '"},{"trait_type":"Family","value":"',
            family,
            '"}]}'
        );
        return string.concat("data:application/json;base64,", Base64.encode(bytes(json)));
    }

    // ---------------------------------------------------------------- internal

    function _pending(uint256 index) private view returns (Opening storage o) {
        if (index >= openings.length || openings[index].status != Status.Pending) revert NotPending(index);
        return openings[index];
    }

    function _pick(uint8 rarity, uint256 w) private pure returns (uint256) {
        uint256 base;
        uint256 count;
        if (rarity == COMMON) {
            (base, count) = (0, 8);
        } else if (rarity == RARE) {
            (base, count) = (8, 6);
        } else if (rarity == EPIC) {
            (base, count) = (14, 4);
        } else {
            (base, count) = (18, 2);
        }
        return base + (w / ROLL_RANGE) % count + 1;
    }

    function _rarityName(uint8 rarity) private pure returns (string memory) {
        if (rarity == COMMON) return "Common";
        if (rarity == RARE) return "Rare";
        if (rarity == EPIC) return "Epic";
        return "Legendary";
    }

    /// @dev The 20 specimens by rarity. The names are one "|"-separated string: far less code than a string
    ///      array, which keeps the contract small.
    bytes private constant NAMES =
        "Moss Bead|Dew Sprout|Ribbon Fern|Puff Cap|Thread Mold|Lantern Spore|Pebble Mite|Dust Hopper|"
        "Prism Lily|Echo Fern|Mirror Morel|Ink Veil|Reef Drifter|Hollow Beetle|"
        "Phase Orchid|Folded Vine|Void Mycelium|Orbit Jelly|" "Tesseract Bloom|Hypercube Hydra";
    /// @dev Family index per specimen: 0 Flora, 1 Fungi, 2 Fauna.
    bytes private constant FAMILIES = "00011122001122001202";
    bytes private constant FAMILY_NAMES = "Flora|Fungi|Fauna";

    /// @dev The n-th (0-based) element of a "|"-separated string.
    function _field(bytes memory blob, uint256 n) private pure returns (string memory) {
        uint256 start;
        uint256 found;
        for (uint256 i; i <= blob.length; ++i) {
            if (i == blob.length || blob[i] == "|") {
                if (found == n) {
                    bytes memory out = new bytes(i - start);
                    for (uint256 j; j < out.length; ++j) {
                        out[j] = blob[start + j];
                    }
                    return string(out);
                }
                ++found;
                start = i + 1;
            }
        }
        return "";
    }
}

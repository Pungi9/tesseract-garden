// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {LaunchToken} from "./LaunchToken.sol";

/// @notice The two factory functions the launcher uses.
interface ILaunchFactory {
    function getPool(address tokenA, address tokenB) external view returns (address pool);
    function createPool(address tokenA, address tokenB) external returns (address pool);
}

/// @notice The factory pool (GardenPair) functions the launcher uses.
interface ILaunchPair {
    function token0() external view returns (address);
    function getReserves() external view returns (uint256, uint256);
    function totalSupply() external view returns (uint256);
    function addLiquidity(uint256 amount0Desired, uint256 amount1Desired, uint256 amount0Min, uint256 amount1Min)
        external
        returns (uint256 amount0, uint256 amount1, uint256 liquidity);
    function removeLiquidity(uint256 liquidity, uint256 amount0Min, uint256 amount1Min)
        external
        returns (uint256 amount0, uint256 amount1);
    function swap(IERC20 tokenIn, uint256 amountIn, uint256 amountOutMin) external returns (uint256 amountOut);
}

/// @notice The one registry (PoolRegistry) function the launcher uses.
interface ILaunchRegistry {
    function requestListing(address pool) external;
}

/// @title Token Launcher
/// @notice Token launcher: in one transaction it creates a new token, opens a factory pool for it with the chosen
///         quote token, adds liquidity and keeps the LP token locked. On request it also makes a first buy,
///         pays out the creator's share and requests the pool's listing.
/// @dev No owner; the limits are constants. The creator can claim the fee growth of the locked LP (`claimFees`):
///      the "principal" recorded at launch, in √(x·y) units, stays locked. With a time lock the LP token goes
///      to the creator once the lock expires (`releaseLp`).
contract TokenLauncher is ReentrancyGuard {
    using SafeERC20 for IERC20;

    /// @notice Launch settings. `supply` is in whole tokens, every other amount in base units.
    struct LaunchParams {
        string name;
        string symbol;
        uint256 supply; // whole tokens; the token has 18 decimals
        address quoteToken; // the quote token (any ERC-20)
        uint256 quoteAmount; // quote tokens put into the pool; this sets the opening price
        uint16 creatorBps; // creator's share in basis points (100 = 1%)
        uint256 firstBuyAmount; // first buy amount in quote tokens, 0 = no first buy
        uint64 lockDuration; // 0 = forever, otherwise seconds
        string description;
        string image;
        string website;
        string x;
        string telegram;
    }

    /// @notice State of a launch.
    struct Launch {
        address creator;
        address token;
        address quoteToken;
        address pool;
        uint256 lockedLp; // LP locked at the launcher
        uint256 baseValue; // principal of the locked part in √(x·y) units, recorded at launch
        uint64 unlockAt; // 0 = locked forever
        bool released; // the LP is already with the creator
    }

    uint256 public constant MIN_SUPPLY = 1_000;
    uint256 public constant MAX_SUPPLY = 1_000_000_000;
    uint16 public constant MAX_CREATOR_BPS = 1_000; // 10%
    uint16 public constant MAX_FIRST_BUY_BPS = 500; // 5%
    uint64 public constant MIN_LOCK = 10 minutes;
    uint64 public constant MAX_LOCK = 365 days;
    uint256 public constant MAX_NAME_BYTES = 32;
    uint256 public constant MAX_SYMBOL_BYTES = 11;
    uint256 public constant MAX_DESCRIPTION_BYTES = 500;
    uint256 public constant MAX_LINK_BYTES = 200;
    uint16 private constant BPS = 10_000;

    ILaunchFactory public immutable factory;
    ILaunchRegistry public immutable registry;

    Launch[] public launches;
    mapping(address creator => uint256[] ids) private _launchIds;

    event Launched(
        uint256 indexed id,
        address indexed creator,
        address indexed token,
        address quoteToken,
        address pool,
        uint256 supply,
        uint256 creatorAmount,
        uint256 quoteAmount,
        uint256 firstBuyIn,
        uint256 firstBuyOut,
        uint64 unlockAt
    );
    /// @dev Name and symbol come from the token (`name()`, `symbol()`), so they are not in the event.
    event LaunchMetadata(
        uint256 indexed id, string description, string image, string website, string x, string telegram
    );
    event FeesClaimed(
        uint256 indexed id, address indexed creator, uint256 lpAmount, uint256 tokenAmount, uint256 quoteAmount
    );
    event LpReleased(uint256 indexed id, address indexed creator, uint256 lpAmount);

    error ZeroAddress();
    error InvalidName();
    error InvalidSymbol();
    error InvalidSupply(uint256 supply);
    error CreatorShareTooHigh(uint16 bps);
    error InvalidLockDuration(uint64 duration);
    error ZeroAmount();
    error MetadataTooLong();
    error QuoteTransferMismatch(uint256 expected, uint256 received);
    error FirstBuyTooLarge(uint256 amountOut, uint256 maximum);
    error InvalidLaunch(uint256 id);
    error NotCreator(uint256 id, address caller);
    error NothingToClaim(uint256 id);
    error LockedForever(uint256 id);
    error LockActive(uint256 id, uint64 unlockAt);
    error AlreadyReleased(uint256 id);

    constructor(address factory_, address registry_) {
        if (factory_ == address(0) || registry_ == address(0)) revert ZeroAddress();
        factory = ILaunchFactory(factory_);
        registry = ILaunchRegistry(registry_);
    }

    // ---------------------------------------------------------------- views

    function launchCount() external view returns (uint256) {
        return launches.length;
    }

    /// @notice A creator's launch ids, in time order.
    function launchesOf(address creator) external view returns (uint256[] memory) {
        return _launchIds[creator];
    }

    /// @notice How much fee can be claimed from the locked LP now: the LP to burn and the two token amounts.
    /// @dev V = √(x·y) · L / S is the locked part's current value. Whatever is above the principal is fee:
    ///      ΔL = L · (V − principal) / V. Withdrawal is proportional, so the remaining L − ΔL is worth exactly the principal.
    function claimable(uint256 id) public view returns (uint256 lpAmount, uint256 tokenAmount, uint256 quoteAmount) {
        Launch storage l = _get(id);
        if (l.released || l.lockedLp == 0) return (0, 0, 0);
        ILaunchPair pair = ILaunchPair(l.pool);
        (uint256 r0, uint256 r1) = pair.getReserves();
        uint256 supply = pair.totalSupply();
        uint256 value = Math.mulDiv(Math.sqrt(r0 * r1), l.lockedLp, supply);
        if (value <= l.baseValue) return (0, 0, 0);
        lpAmount = Math.mulDiv(l.lockedLp, value - l.baseValue, value);
        uint256 a0 = (lpAmount * r0) / supply;
        uint256 a1 = (lpAmount * r1) / supply;
        (tokenAmount, quoteAmount) = pair.token0() == l.token ? (a0, a1) : (a1, a0);
    }

    // ---------------------------------------------------------------- launch

    /// @notice Launches a new token. Approve `quoteAmount + firstBuyAmount` of the quote token to the launcher
    ///         first.
    function launch(LaunchParams calldata p) external nonReentrant returns (uint256 id, address token, address pool) {
        _validate(p);
        uint256 supplyWei = p.supply * 1e18;

        // 1. Pull the quote token and check the exact amount arrived (fee-on-transfer tokens stop here). This comes
        //    first, so a missing approval or balance fails before the expensive token deployment.
        _pullQuote(IERC20(p.quoteToken), p.quoteAmount + p.firstBuyAmount);
        // 2. The token: the whole supply is minted here, to the launcher.
        token = address(new LaunchToken(p.name, p.symbol, supplyWei, address(this)));
        // 3. The pool in the factory. The token's address is predictable, so someone may have opened its pool
        //    already. That pool is necessarily empty (nobody else can hold the token yet), so it is used as is.
        pool = factory.getPool(token, p.quoteToken);
        if (pool == address(0)) pool = factory.createPool(token, p.quoteToken);

        // 4. Liquidity: the supply minus the creator's share, and the opening value. The LP stays here.
        uint256 creatorAmount = (supplyWei * p.creatorBps) / BPS;
        uint256 lp = _addLiquidity(pool, token, p.quoteToken, supplyWei - creatorAmount, p.quoteAmount);

        // 5. First buy in the same transaction, at most 5% of the supply.
        uint256 firstBuyOut;
        if (p.firstBuyAmount > 0) firstBuyOut = _firstBuy(pool, p.quoteToken, p.firstBuyAmount, supplyWei);

        // 6. The creator's share and the first buy's tokens go to the creator.
        if (creatorAmount + firstBuyOut > 0) IERC20(token).safeTransfer(msg.sender, creatorAmount + firstBuyOut);

        // 7. Record: the locked LP, the principal in √(x·y) units, the end of the lock.
        id = launches.length;
        uint64 unlockAt = p.lockDuration == 0 ? 0 : uint64(block.timestamp) + p.lockDuration;
        launches.push(
            Launch({
                creator: msg.sender,
                token: token,
                quoteToken: p.quoteToken,
                pool: pool,
                lockedLp: lp,
                baseValue: _positionValue(pool, lp),
                unlockAt: unlockAt,
                released: false
            })
        );
        _launchIds[msg.sender].push(id);

        // 8. Listing request. The launcher holds LP, so it may request.
        registry.requestListing(pool);

        _emitLaunched(id, p, token, pool, creatorAmount, firstBuyOut, unlockAt);
    }

    // ---------------------------------------------------------------- creator actions

    /// @notice Claims the fee growth of the locked LP. The principal stays locked.
    function claimFees(uint256 id) external nonReentrant returns (uint256 tokenAmount, uint256 quoteAmount) {
        Launch storage l = _get(id);
        if (msg.sender != l.creator) revert NotCreator(id, msg.sender);
        if (l.released) revert AlreadyReleased(id);
        (uint256 lpAmount, uint256 t, uint256 q) = claimable(id);
        if (lpAmount == 0 || t == 0 || q == 0) revert NothingToClaim(id);

        l.lockedLp -= lpAmount;
        (uint256 a0, uint256 a1) = ILaunchPair(l.pool).removeLiquidity(lpAmount, 0, 0);
        (tokenAmount, quoteAmount) = ILaunchPair(l.pool).token0() == l.token ? (a0, a1) : (a1, a0);
        emit FeesClaimed(id, msg.sender, lpAmount, tokenAmount, quoteAmount);
        IERC20(l.token).safeTransfer(msg.sender, tokenAmount);
        IERC20(l.quoteToken).safeTransfer(msg.sender, quoteAmount);
    }

    /// @notice After the time lock expires, the LP token goes to the creator. From then on the position is theirs.
    function releaseLp(uint256 id) external nonReentrant {
        Launch storage l = _get(id);
        if (msg.sender != l.creator) revert NotCreator(id, msg.sender);
        if (l.unlockAt == 0) revert LockedForever(id);
        if (l.released) revert AlreadyReleased(id);
        if (block.timestamp < l.unlockAt) revert LockActive(id, l.unlockAt);

        uint256 amount = l.lockedLp;
        l.lockedLp = 0;
        l.released = true;
        emit LpReleased(id, msg.sender, amount);
        IERC20(l.pool).safeTransfer(msg.sender, amount);
    }

    // ---------------------------------------------------------------- internal

    function _get(uint256 id) private view returns (Launch storage) {
        if (id >= launches.length) revert InvalidLaunch(id);
        return launches[id];
    }

    function _validate(LaunchParams calldata p) private pure {
        uint256 nameLen = bytes(p.name).length;
        if (nameLen == 0 || nameLen > MAX_NAME_BYTES) revert InvalidName();
        bytes calldata sym = bytes(p.symbol);
        if (sym.length < 2 || sym.length > MAX_SYMBOL_BYTES) revert InvalidSymbol();
        for (uint256 i; i < sym.length; ++i) {
            bytes1 c = sym[i];
            bool ok = (c >= "A" && c <= "Z") || (c >= "0" && c <= "9");
            if (!ok) revert InvalidSymbol();
        }
        if (p.supply < MIN_SUPPLY || p.supply > MAX_SUPPLY) revert InvalidSupply(p.supply);
        if (p.creatorBps > MAX_CREATOR_BPS) revert CreatorShareTooHigh(p.creatorBps);
        if (p.lockDuration != 0 && (p.lockDuration < MIN_LOCK || p.lockDuration > MAX_LOCK)) {
            revert InvalidLockDuration(p.lockDuration);
        }
        if (p.quoteToken == address(0)) revert ZeroAddress();
        if (p.quoteAmount == 0) revert ZeroAmount();
        if (
            bytes(p.description).length > MAX_DESCRIPTION_BYTES || bytes(p.image).length > MAX_LINK_BYTES
                || bytes(p.website).length > MAX_LINK_BYTES || bytes(p.x).length > MAX_LINK_BYTES
                || bytes(p.telegram).length > MAX_LINK_BYTES
        ) revert MetadataTooLong();
    }

    function _pullQuote(IERC20 quote, uint256 amount) private {
        uint256 before = quote.balanceOf(address(this));
        quote.safeTransferFrom(msg.sender, address(this), amount);
        uint256 received = quote.balanceOf(address(this)) - before;
        if (received != amount) revert QuoteTransferMismatch(amount, received);
    }

    function _addLiquidity(address pool, address token, address quote, uint256 tokenAmount, uint256 quoteAmount)
        private
        returns (uint256 lp)
    {
        IERC20(token).forceApprove(pool, tokenAmount);
        IERC20(quote).forceApprove(pool, quoteAmount);
        (uint256 a0, uint256 a1) =
            ILaunchPair(pool).token0() == token ? (tokenAmount, quoteAmount) : (quoteAmount, tokenAmount);
        // Empty pool: it takes the whole deposit, so the minimum can be the deposit itself.
        (,, lp) = ILaunchPair(pool).addLiquidity(a0, a1, a0, a1);
    }

    function _firstBuy(address pool, address quote, uint256 amountIn, uint256 supplyWei)
        private
        returns (uint256 amountOut)
    {
        IERC20(quote).forceApprove(pool, amountIn);
        // The pool opened in this same transaction, so the output is known in advance: no slippage limit needed.
        amountOut = ILaunchPair(pool).swap(IERC20(quote), amountIn, 0);
        uint256 maximum = (supplyWei * MAX_FIRST_BUY_BPS) / BPS;
        if (amountOut > maximum) revert FirstBuyTooLarge(amountOut, maximum);
    }

    /// @dev Value of the locked part in √(x·y) units: √(r0 · r1) · lp / S.
    function _positionValue(address pool, uint256 lp) private view returns (uint256) {
        (uint256 r0, uint256 r1) = ILaunchPair(pool).getReserves();
        return Math.mulDiv(Math.sqrt(r0 * r1), lp, ILaunchPair(pool).totalSupply());
    }

    function _emitLaunched(
        uint256 id,
        LaunchParams calldata p,
        address token,
        address pool,
        uint256 creatorAmount,
        uint256 firstBuyOut,
        uint64 unlockAt
    ) private {
        emit Launched(
            id,
            msg.sender,
            token,
            p.quoteToken,
            pool,
            p.supply,
            creatorAmount,
            p.quoteAmount,
            p.firstBuyAmount,
            firstBuyOut,
            unlockAt
        );
        _emitMetadata(id, p);
    }

    /// @dev A separate function, so the many strings do not overflow the stack.
    function _emitMetadata(uint256 id, LaunchParams calldata p) private {
        emit LaunchMetadata(id, p.description, p.image, p.website, p.x, p.telegram);
    }
}

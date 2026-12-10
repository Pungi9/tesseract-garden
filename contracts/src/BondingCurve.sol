// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Errors} from "@openzeppelin/contracts/interfaces/draft-IERC6093.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {CurveToken} from "./CurveToken.sol";

/// @notice The two factory functions the curve uses.
interface ICurveFactory {
    function getPool(address tokenA, address tokenB) external view returns (address);
    function createPool(address tokenA, address tokenB) external returns (address);
}

/// @notice The two pool functions the curve uses (LP token transfers come from IERC20).
interface ICurvePair {
    function totalSupply() external view returns (uint256);
    function addLiquidity(uint256 amount0Desired, uint256 amount1Desired, uint256 amount0Min, uint256 amount1Min)
        external
        returns (uint256 amount0, uint256 amount1, uint256 liquidity);
}

/// @notice The one registry function the curve uses.
interface ICurveRegistry {
    function requestListing(address pool) external;
}

/// @title Bonding Curve
/// @notice Bonding-curve launcher: anyone can launch a token that can then be bought from and sold to the curve
///         for POLLEN. Once 500 POLLEN of net payments have accumulated, the curve is full and anyone can graduate
///         it: a factory pool then opens with the 500 POLLEN and the matching amount of tokens at the final price.
/// @dev One instance serves every token. The formula is x · y = k, where x is the curve's token reserve and
///      y = 200 POLLEN virtual reserve + R (the real net payments). Every rounding favours the curve, so x · y ≥ k
///      always holds, and the curve's POLLEN balance always covers every R and all unclaimed fees.
///      Fee: 1% of every trade, in POLLEN, accrued outside the reserves; 70% to the creator, 30% to the operator (owner).
///      At graduation the surplus tokens and the LP token go to the dead address (0x…dEaD).
contract BondingCurve is Ownable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    /// @notice Curve state: none (unknown token), active, full, graduated.
    enum Status {
        None,
        Active,
        Full,
        Graduated
    }

    /// @notice A token's curve data. The status and the pool fit in one storage slot.
    struct Curve {
        address creator;
        uint256 tokenReserve; // x: tokens held by the curve, wei
        uint256 pollenReserve; // R: real net payments, wei (without the virtual 200 POLLEN)
        Status status;
        address pool; // the pool's address after graduation
    }

    struct LaunchParams {
        string name;
        string symbol;
        uint256 firstBuy; // first buy in POLLEN (wei), 0 = none
        string description;
        string image;
        string website;
        string x;
        string telegram;
    }

    uint256 public constant TOTAL_SUPPLY = 1_000_000_000 ether;
    uint256 public constant VIRTUAL_POLLEN = 200 ether;
    uint256 public constant TARGET_POLLEN = 500 ether;
    uint256 public constant K = TOTAL_SUPPLY * VIRTUAL_POLLEN;
    uint256 public constant FEE_BPS = 100;
    uint256 public constant CREATOR_SHARE_BPS = 7_000;
    uint256 public constant BPS = 10_000;
    uint256 public constant MAX_NAME_BYTES = 32;
    uint256 public constant MAX_SYMBOL_BYTES = 11;
    uint256 public constant MAX_DESCRIPTION_BYTES = 500;
    uint256 public constant MAX_LINK_BYTES = 200;
    address public constant DEAD = 0x000000000000000000000000000000000000dEaD;

    IERC20 public immutable pollen;
    ICurveFactory public immutable factory;
    ICurveRegistry public immutable registry;

    /// @notice Upper limit of the first buy, in bps of the supply (500 = 5%). Affects later launches only.
    uint256 public maxFirstBuyBps = 500;

    mapping(address token => Curve) public curves;
    address[] public allTokens;
    /// @notice Unclaimed fees per address, in POLLEN (wei).
    mapping(address account => uint256) public fees;

    event CurveLaunched(address indexed token, address indexed creator, uint256 index);
    /// @dev Name and symbol come from the token (`name()`, `symbol()`), so they are not in the event.
    event LaunchMetadata(
        address indexed token, string description, string image, string website, string x, string telegram
    );
    /// @dev On a buy `pollenAmount` is the POLLEN collected (with fee), on a sell the POLLEN paid out (without fee).
    ///      The two reserves are the state after the trade.
    event Trade(
        address indexed token,
        address indexed trader,
        bool isBuy,
        uint256 pollenAmount,
        uint256 tokenAmount,
        uint256 fee,
        uint256 tokenReserve,
        uint256 pollenReserve
    );
    event Graduated(
        address indexed token,
        address indexed pool,
        address indexed caller,
        uint256 poolTokens,
        uint256 burnedTokens,
        uint256 liquidity
    );
    event FeesClaimed(address indexed account, uint256 amount);
    event MaxFirstBuyChanged(uint256 oldBps, uint256 newBps);

    error ZeroAddress();
    error InvalidName();
    error InvalidSymbol();
    error MetadataTooLong();
    error ZeroAmount();
    error UnknownToken(address token);
    error CurveNotActive(address token, Status status);
    error CurveNotFull(address token, Status status);
    error AmountBelowMinimum(uint256 minimum, uint256 actual);
    error FirstBuyTooLarge(uint256 amountOut, uint256 maximum);
    error InvalidBps(uint256 bps);
    error PoolNotEmpty(address pool);
    error NothingToClaim();

    constructor(address pollen_, address factory_, address registry_) Ownable(msg.sender) {
        if (pollen_ == address(0) || factory_ == address(0) || registry_ == address(0)) revert ZeroAddress();
        pollen = IERC20(pollen_);
        factory = ICurveFactory(factory_);
        registry = ICurveRegistry(registry_);
    }

    // ---------------------------------------------------------------- views

    function tokenCount() external view returns (uint256) {
        return allTokens.length;
    }

    /// @notice How many tokens the curve would give now for `pollenIn` POLLEN, how much of it would be collected
    ///         (the filling buy only collects the missing part), and how much of that is fee.
    function quoteBuy(address token, uint256 pollenIn)
        external
        view
        returns (uint256 tokensOut, uint256 pollenUsed, uint256 fee)
    {
        uint256 net;
        (tokensOut, pollenUsed, net,) = _quoteBuy(_activeCurve(token), pollenIn);
        fee = pollenUsed - net;
    }

    /// @notice How much POLLEN the curve would pay now for `tokensIn` tokens (without fee), and the fee.
    function quoteSell(address token, uint256 tokensIn) external view returns (uint256 pollenOut, uint256 fee) {
        (pollenOut, fee,) = _quoteSell(_activeCurve(token), tokensIn);
    }

    // ---------------------------------------------------------------- launch and trading

    /// @notice Launches a new token on the curve. With a first buy, approve POLLEN to the curve first; the tokens
    ///         bought cannot exceed `maxFirstBuyBps` of the supply.
    function launch(LaunchParams calldata p) external nonReentrant returns (address token) {
        _validate(p);
        if (p.firstBuy != 0) _checkCanPay(p.firstBuy);
        token = address(new CurveToken(p.name, p.symbol, TOTAL_SUPPLY));
        Curve storage c = curves[token];
        c.creator = msg.sender;
        c.tokenReserve = TOTAL_SUPPLY;
        c.status = Status.Active;
        allTokens.push(token);
        emit CurveLaunched(token, msg.sender, allTokens.length - 1);
        _emitMetadata(token, p);

        if (p.firstBuy != 0) {
            uint256 bought = _buy(token, c, p.firstBuy, 0);
            uint256 maximum = (TOTAL_SUPPLY * maxFirstBuyBps) / BPS;
            if (bought > maximum) revert FirstBuyTooLarge(bought, maximum);
        }
    }

    /// @notice Buy: tokens for at most `pollenIn` POLLEN. If the buy would fill the curve, it only collects the
    ///         missing part (plus fee) and the curve becomes full. Approve POLLEN to the curve first.
    function buy(address token, uint256 pollenIn, uint256 minTokensOut) external nonReentrant returns (uint256 tokensOut) {
        tokensOut = _buy(token, _activeCurve(token), pollenIn, minTokensOut);
    }

    /// @notice Sell: `tokensIn` tokens back to the curve for POLLEN. Approve the token to the curve first.
    function sell(address token, uint256 tokensIn, uint256 minPollenOut) external nonReentrant returns (uint256 pollenOut) {
        Curve storage c = _activeCurve(token);
        uint256 fee;
        uint256 gross;
        (pollenOut, fee, gross) = _quoteSell(c, tokensIn);
        if (pollenOut < minPollenOut) revert AmountBelowMinimum(minPollenOut, pollenOut);

        c.tokenReserve += tokensIn;
        c.pollenReserve -= gross;
        _splitFee(c.creator, fee);
        emit Trade(token, msg.sender, false, pollenOut, tokensIn, fee, c.tokenReserve, c.pollenReserve);
        IERC20(token).safeTransferFrom(msg.sender, address(this), tokensIn);
        pollen.safeTransfer(msg.sender, pollenOut);
    }

    // ---------------------------------------------------------------- graduation

    /// @notice Graduates a full curve; anyone can call it. The token opens and a factory pool opens (or an existing
    ///         empty pool is used) with 500 POLLEN and the tokens matching the final price. The leftover tokens and
    ///         the LP token go to the dead address, and the pool gets a listing request.
    function graduate(address token) external nonReentrant returns (address pool) {
        Curve storage c = curves[token];
        if (c.status != Status.Full) {
            if (c.status == Status.None) revert UnknownToken(token);
            revert CurveNotFull(token, c.status);
        }
        uint256 tokenReserve = c.tokenReserve;
        // Pool price (500 POLLEN / poolTokens) = the curve's final price (700 POLLEN / x), so poolTokens = x · 5/7.
        uint256 poolTokens = (tokenReserve * TARGET_POLLEN) / (VIRTUAL_POLLEN + TARGET_POLLEN);
        c.status = Status.Graduated;
        c.tokenReserve = 0;
        c.pollenReserve = 0;

        CurveToken(token).open();
        pool = factory.getPool(token, address(pollen));
        if (pool == address(0)) pool = factory.createPool(token, address(pollen));
        else if (ICurvePair(pool).totalSupply() != 0) revert PoolNotEmpty(pool);
        c.pool = pool;

        uint256 liquidity = _addLiquidity(pool, token, poolTokens);
        // The request must come before the LP is sent away (the registry only accepts requests from LP holders). If the
        // operator already decided about the pool, the request would revert: that must not block graduation.
        try registry.requestListing(pool) {} catch {}
        uint256 burned = tokenReserve - poolTokens;
        IERC20(token).safeTransfer(DEAD, burned);
        IERC20(pool).safeTransfer(DEAD, liquidity);
        emit Graduated(token, pool, msg.sender, poolTokens, burned, liquidity);
    }

    // ---------------------------------------------------------------- fees and operations

    /// @notice Claims all of the caller's accrued fees, from every token at once.
    function claimFees() external nonReentrant returns (uint256 amount) {
        amount = fees[msg.sender];
        if (amount == 0) revert NothingToClaim();
        fees[msg.sender] = 0;
        pollen.safeTransfer(msg.sender, amount);
        emit FeesClaimed(msg.sender, amount);
    }

    /// @notice Limit of the first buy, in bps of the supply: 0 = disabled, 10,000 = no limit. Owner only.
    function setMaxFirstBuy(uint256 bps) external onlyOwner {
        if (bps > BPS) revert InvalidBps(bps);
        emit MaxFirstBuyChanged(maxFirstBuyBps, bps);
        maxFirstBuyBps = bps;
    }

    // ---------------------------------------------------------------- internal

    function _activeCurve(address token) private view returns (Curve storage c) {
        c = curves[token];
        if (c.status != Status.Active) {
            if (c.status == Status.None) revert UnknownToken(token);
            revert CurveNotActive(token, c.status);
        }
    }

    function _buy(address token, Curve storage c, uint256 pollenIn, uint256 minTokensOut)
        private
        returns (uint256 tokensOut)
    {
        uint256 used;
        uint256 net;
        uint256 newTokenReserve;
        (tokensOut, used, net, newTokenReserve) = _quoteBuy(c, pollenIn);
        if (tokensOut < minTokensOut) revert AmountBelowMinimum(minTokensOut, tokensOut);

        c.tokenReserve = newTokenReserve;
        c.pollenReserve += net;
        if (c.pollenReserve == TARGET_POLLEN) c.status = Status.Full;
        _splitFee(c.creator, used - net);
        emit Trade(token, msg.sender, true, used, tokensOut, used - net, newTokenReserve, c.pollenReserve);
        pollen.safeTransferFrom(msg.sender, address(this), used);
        IERC20(token).safeTransfer(msg.sender, tokensOut);
    }

    /// @dev Fee: 1% of the payment, rounded down. The filling buy collects the missing part (missing) plus fee:
    ///      used = ⌈missing · 10,000 / 9,900⌉, fee = used − missing. The new token reserve is ⌈k / (V + R + net)⌉.
    function _quoteBuy(Curve storage c, uint256 pollenIn)
        private
        view
        returns (uint256 tokensOut, uint256 used, uint256 net, uint256 newTokenReserve)
    {
        if (pollenIn == 0) revert ZeroAmount();
        uint256 missing = TARGET_POLLEN - c.pollenReserve;
        uint256 closing = Math.mulDiv(missing, BPS, BPS - FEE_BPS, Math.Rounding.Ceil);
        if (pollenIn >= closing) {
            used = closing;
            net = missing;
        } else {
            used = pollenIn;
            net = pollenIn - (pollenIn * FEE_BPS) / BPS;
        }
        newTokenReserve = Math.ceilDiv(K, VIRTUAL_POLLEN + c.pollenReserve + net);
        tokensOut = c.tokenReserve - newTokenReserve;
    }

    /// @dev The new y = ⌈k / (x + tokensIn)⌉, the gross payout is y − new y, the fee is 1% of it rounded down.
    function _quoteSell(Curve storage c, uint256 tokensIn)
        private
        view
        returns (uint256 pollenOut, uint256 fee, uint256 gross)
    {
        if (tokensIn == 0) revert ZeroAmount();
        gross = VIRTUAL_POLLEN + c.pollenReserve - Math.ceilDiv(K, c.tokenReserve + tokensIn);
        fee = (gross * FEE_BPS) / BPS;
        pollenOut = gross - fee;
    }

    /// @dev The creator's share rounds down; the rest goes to the operator.
    /// @dev Fails early, with POLLEN's own errors, if the caller cannot pay `amount`. Checked before the token is
    ///      deployed, so an unpaid first buy wastes little gas. The buy itself may collect less (a filling buy).
    function _checkCanPay(uint256 amount) private view {
        uint256 allowance = pollen.allowance(msg.sender, address(this));
        if (allowance < amount) revert IERC20Errors.ERC20InsufficientAllowance(address(this), allowance, amount);
        uint256 balance = pollen.balanceOf(msg.sender);
        if (balance < amount) revert IERC20Errors.ERC20InsufficientBalance(msg.sender, balance, amount);
    }

    function _splitFee(address creator, uint256 fee) private {
        uint256 creatorFee = (fee * CREATOR_SHARE_BPS) / BPS;
        fees[creator] += creatorFee;
        fees[owner()] += fee - creatorFee;
    }

    function _addLiquidity(address pool, address token, uint256 poolTokens) private returns (uint256 liquidity) {
        pollen.forceApprove(pool, TARGET_POLLEN);
        IERC20(token).forceApprove(pool, poolTokens);
        (uint256 amount0, uint256 amount1) = token < address(pollen) ? (poolTokens, TARGET_POLLEN) : (TARGET_POLLEN, poolTokens);
        (,, liquidity) = ICurvePair(pool).addLiquidity(amount0, amount1, amount0, amount1);
    }

    function _validate(LaunchParams calldata p) private pure {
        uint256 nameLen = bytes(p.name).length;
        if (nameLen == 0 || nameLen > MAX_NAME_BYTES) revert InvalidName();
        bytes calldata sym = bytes(p.symbol);
        if (sym.length < 2 || sym.length > MAX_SYMBOL_BYTES) revert InvalidSymbol();
        for (uint256 i; i < sym.length; ++i) {
            bytes1 ch = sym[i];
            bool ok = (ch >= "A" && ch <= "Z") || (ch >= "0" && ch <= "9");
            if (!ok) revert InvalidSymbol();
        }
        if (
            bytes(p.description).length > MAX_DESCRIPTION_BYTES || bytes(p.image).length > MAX_LINK_BYTES
                || bytes(p.website).length > MAX_LINK_BYTES || bytes(p.x).length > MAX_LINK_BYTES
                || bytes(p.telegram).length > MAX_LINK_BYTES
        ) revert MetadataTooLong();
    }

    function _emitMetadata(address token, LaunchParams calldata p) private {
        emit LaunchMetadata(token, p.description, p.image, p.website, p.x, p.telegram);
    }
}

// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

/// @notice The two factory values the pool uses.
interface IGardenFactory {
    function owner() external view returns (address);
    function protocolFeeDivisor() external view returns (uint8);
}

/// @title Garden Pair
/// @notice A pool opened by the factory (GardenFactory) for any token pair: a constant-product x · y = k AMM in
///         the style of Uniswap V2, created by the factory and with an optional protocol fee. The pool itself
///         is the LP token; withdrawing liquidity burns it.
/// @dev Protocol fee: when the factory owner switches it on, 1/n (n = 4–10) of the 0.3% swap fee does not go
///      into the reserves but accrues separately, and only the factory owner can collect it. The trader gets the
///      same amount as without the fee; the difference comes out of the LPs' share. The owner cannot touch the reserves.
///      Simplifications: no router, no flash swaps, no price oracle and no deadline; fee-on-transfer tokens are
///      not supported, and tokens sent straight to the pool do not count towards the reserves.
contract GardenPair is ERC20, ReentrancyGuard {
    using SafeERC20 for IERC20;

    /// @notice On the first deposit this many LP units are locked forever at the DEAD address.
    uint256 public constant MINIMUM_LIQUIDITY = 1000;
    address public constant DEAD = 0x000000000000000000000000000000000000dEaD;

    /// @notice Fee: only 997/1000 of the input "works" in the formula, the remaining 0.3% is the fee.
    uint256 public constant FEE_NUMERATOR = 997;
    uint256 public constant FEE_DENOMINATOR = 1000;

    /// @notice The factory that created the pool. The pool asks it for the protocol fee and the owner.
    address public immutable factory;

    /// @notice The two tokens, sorted by address (token0 < token1). Fixed at creation.
    IERC20 public immutable token0;
    IERC20 public immutable token1;

    /// @notice The reserves in base units. Only the pool's own operations change them.
    uint256 public reserve0;
    uint256 public reserve1;

    /// @notice Protocol fee accrued and not yet collected, per token. Not part of the reserves.
    uint256 public protocolFees0;
    uint256 public protocolFees1;

    event LiquidityAdded(address indexed provider, uint256 amount0, uint256 amount1, uint256 liquidity);
    event LiquidityRemoved(address indexed provider, uint256 amount0, uint256 amount1, uint256 liquidity);
    event Swapped(
        address indexed trader, address indexed tokenIn, uint256 amountIn, uint256 amountOut, uint256 protocolFee
    );
    event Sync(uint256 reserve0, uint256 reserve1);
    event ProtocolFeesCollected(address indexed to, uint256 amount0, uint256 amount1);

    error InvalidTokenPair();
    error InvalidToken(address token);
    error ZeroAmount();
    error InsufficientLiquidity();
    error InsufficientLiquidityMinted();
    error InsufficientLiquidityBurned();
    error AmountBelowMinimum(address token, uint256 minimum, uint256 actual);
    error NotFactoryOwner(address caller);

    /// @dev Called by the factory, so `factory` is the caller's address.
    constructor(IERC20 token0_, IERC20 token1_) ERC20("Tesseract Garden LP", "TGLP") {
        if (address(token0_) == address(0) || address(token1_) == address(0) || address(token0_) == address(token1_)) {
            revert InvalidTokenPair();
        }
        factory = msg.sender;
        token0 = token0_;
        token1 = token1_;
    }

    /// @notice Both reserves in one call.
    function getReserves() external view returns (uint256, uint256) {
        return (reserve0, reserve1);
    }

    /// @notice Swap formula: out = in·0.997·y / (x + in·0.997), where x is the input reserve and y the output reserve.
    /// @dev Integer division rounds down, which always favours the pool.
    function getAmountOut(uint256 amountIn, uint256 reserveIn, uint256 reserveOut) public pure returns (uint256) {
        if (amountIn == 0) revert ZeroAmount();
        if (reserveIn == 0 || reserveOut == 0) revert InsufficientLiquidity();
        uint256 amountInWithFee = amountIn * FEE_NUMERATOR;
        return (amountInWithFee * reserveOut) / (reserveIn * FEE_DENOMINATOR + amountInWithFee);
    }

    /// @notice How much of the input would go to the protocol fee now: 1/n of the 0.3% fee, or 0 when it is off.
    /// @dev Rounds down, in the LPs' favour. Can be 0 for tiny inputs.
    function protocolFeeFor(uint256 amountIn) public view returns (uint256) {
        uint8 divisor = IGardenFactory(factory).protocolFeeDivisor();
        if (divisor == 0) return 0;
        return (amountIn * (FEE_DENOMINATOR - FEE_NUMERATOR)) / FEE_DENOMINATOR / divisor;
    }

    /// @notice How much the pool would give now for `amountIn` of `tokenIn`. The protocol fee does not change this.
    function quoteSwap(IERC20 tokenIn, uint256 amountIn) external view returns (uint256) {
        (uint256 reserveIn, uint256 reserveOut,) = _direction(tokenIn);
        return getAmountOut(amountIn, reserveIn, reserveOut);
    }

    /// @notice How much the pool would take now of the desired amounts (at the current ratio).
    function quoteAddLiquidity(uint256 amount0Desired, uint256 amount1Desired)
        public
        view
        returns (uint256 amount0, uint256 amount1)
    {
        // Empty pool: the first deposit's ratio sets the price.
        if (reserve0 == 0 && reserve1 == 0) return (amount0Desired, amount1Desired);

        uint256 amount1Optimal = (amount0Desired * reserve1) / reserve0;
        if (amount1Optimal <= amount1Desired) return (amount0Desired, amount1Optimal);
        uint256 amount0Optimal = (amount1Desired * reserve0) / reserve1;
        return (amount0Optimal, amount1Desired);
    }

    /// @notice Adds liquidity. The pool takes the amounts that match the current ratio; the rest stays in the wallet.
    /// @dev Approve both tokens to the pool first: approve(pool, amount).
    function addLiquidity(uint256 amount0Desired, uint256 amount1Desired, uint256 amount0Min, uint256 amount1Min)
        external
        nonReentrant
        returns (uint256 amount0, uint256 amount1, uint256 liquidity)
    {
        if (amount0Desired == 0 || amount1Desired == 0) revert ZeroAmount();
        (amount0, amount1) = quoteAddLiquidity(amount0Desired, amount1Desired);
        if (amount0 < amount0Min) revert AmountBelowMinimum(address(token0), amount0Min, amount0);
        if (amount1 < amount1Min) revert AmountBelowMinimum(address(token1), amount1Min, amount1);

        uint256 supply = totalSupply();
        if (supply == 0) {
            // First deposit: √(x · y), of which MINIMUM_LIQUIDITY is locked forever.
            liquidity = Math.sqrt(amount0 * amount1);
            if (liquidity <= MINIMUM_LIQUIDITY) revert InsufficientLiquidityMinted();
            liquidity -= MINIMUM_LIQUIDITY;
            _mint(DEAD, MINIMUM_LIQUIDITY);
        } else {
            // Later deposit: as many new LP units as the deposit's share of the reserves.
            liquidity = Math.min((amount0 * supply) / reserve0, (amount1 * supply) / reserve1);
            if (liquidity == 0) revert InsufficientLiquidityMinted();
        }

        _mint(msg.sender, liquidity);
        _update(reserve0 + amount0, reserve1 + amount1);
        emit LiquidityAdded(msg.sender, amount0, amount1, liquidity);
        token0.safeTransferFrom(msg.sender, address(this), amount0);
        token1.safeTransferFrom(msg.sender, address(this), amount1);
    }

    /// @notice Removes liquidity: the proportional share of the reserves comes back. The protocol fee is not part of
    ///         the reserves, so LPs get nothing from it.
    function removeLiquidity(uint256 liquidity, uint256 amount0Min, uint256 amount1Min)
        external
        nonReentrant
        returns (uint256 amount0, uint256 amount1)
    {
        if (liquidity == 0) revert ZeroAmount();
        uint256 supply = totalSupply();
        amount0 = (liquidity * reserve0) / supply;
        amount1 = (liquidity * reserve1) / supply;
        if (amount0 == 0 || amount1 == 0) revert InsufficientLiquidityBurned();
        if (amount0 < amount0Min) revert AmountBelowMinimum(address(token0), amount0Min, amount0);
        if (amount1 < amount1Min) revert AmountBelowMinimum(address(token1), amount1Min, amount1);

        _burn(msg.sender, liquidity);
        _update(reserve0 - amount0, reserve1 - amount1);
        emit LiquidityRemoved(msg.sender, amount0, amount1, liquidity);
        token0.safeTransfer(msg.sender, amount0);
        token1.safeTransfer(msg.sender, amount1);
    }

    /// @notice Swap: puts in `amountIn` of `tokenIn` and receives at least `amountOutMin` of the other token.
    /// @dev The protocol fee comes off the input and accrues next to the reserves. k still grows: at least 99.925%
    ///      of the input goes into the reserves, while the formula only counts 99.7%.
    function swap(IERC20 tokenIn, uint256 amountIn, uint256 amountOutMin)
        external
        nonReentrant
        returns (uint256 amountOut)
    {
        (uint256 reserveIn, uint256 reserveOut, bool zeroForOne) = _direction(tokenIn);
        IERC20 tokenOut = zeroForOne ? token1 : token0;

        amountOut = getAmountOut(amountIn, reserveIn, reserveOut);
        if (amountOut == 0) revert ZeroAmount();
        if (amountOut < amountOutMin) revert AmountBelowMinimum(address(tokenOut), amountOutMin, amountOut);

        uint256 protocolFee = protocolFeeFor(amountIn);
        if (zeroForOne) {
            protocolFees0 += protocolFee;
            _update(reserve0 + amountIn - protocolFee, reserve1 - amountOut);
        } else {
            protocolFees1 += protocolFee;
            _update(reserve0 - amountOut, reserve1 + amountIn - protocolFee);
        }
        emit Swapped(msg.sender, address(tokenIn), amountIn, amountOut, protocolFee);
        tokenIn.safeTransferFrom(msg.sender, address(this), amountIn);
        tokenOut.safeTransfer(msg.sender, amountOut);
    }

    /// @notice Collects the accrued protocol fee. Only the factory's current owner can call it.
    function collectProtocolFees(address to) external nonReentrant returns (uint256 amount0, uint256 amount1) {
        if (msg.sender != IGardenFactory(factory).owner()) revert NotFactoryOwner(msg.sender);
        amount0 = protocolFees0;
        amount1 = protocolFees1;
        if (amount0 == 0 && amount1 == 0) revert ZeroAmount();

        protocolFees0 = 0;
        protocolFees1 = 0;
        emit ProtocolFeesCollected(to, amount0, amount1);
        if (amount0 > 0) token0.safeTransfer(to, amount0);
        if (amount1 > 0) token1.safeTransfer(to, amount1);
    }

    /// @dev Direction of the swap: (input reserve, output reserve, whether token0 becomes token1).
    function _direction(IERC20 tokenIn) private view returns (uint256, uint256, bool) {
        if (address(tokenIn) == address(token0)) return (reserve0, reserve1, true);
        if (address(tokenIn) == address(token1)) return (reserve1, reserve0, false);
        revert InvalidToken(address(tokenIn));
    }

    function _update(uint256 newReserve0, uint256 newReserve1) private {
        reserve0 = newReserve0;
        reserve1 = newReserve1;
        emit Sync(newReserve0, newReserve1);
    }
}

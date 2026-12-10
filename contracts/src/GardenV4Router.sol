// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";
import {IPoolManager} from "v4-core/interfaces/IPoolManager.sol";
import {IUnlockCallback} from "v4-core/interfaces/callback/IUnlockCallback.sol";
import {StateLibrary} from "v4-core/libraries/StateLibrary.sol";
import {TickMath} from "v4-core/libraries/TickMath.sol";
import {SqrtPriceMath} from "v4-core/libraries/SqrtPriceMath.sol";
import {FullMath} from "v4-core/libraries/FullMath.sol";
import {FixedPoint96} from "v4-core/libraries/FixedPoint96.sol";
import {FixedPoint128} from "v4-core/libraries/FixedPoint128.sol";
import {PoolKey} from "v4-core/types/PoolKey.sol";
import {PoolId} from "v4-core/types/PoolId.sol";
import {Currency} from "v4-core/types/Currency.sol";
import {BalanceDelta} from "v4-core/types/BalanceDelta.sol";

/// @title Garden v4 Router
/// @notice A small router for any Uniswap v4 pool with ERC-20 tokens (no native HYPE): opening a pool together with
///         its first liquidity, adding and removing liquidity, exact-input swaps and quotes.
/// @dev Liquidity always covers the full price range (the lowest and highest ticks aligned to the tick spacing),
///      so the pool behaves like an x · y = constant pool.
///      In the PoolManager the positions belong to the router; the salt is the user's address, so everyone has their
///      own position and only they can remove it. On every modification the PoolManager also pays out the fees
///      accrued on the position. Every action runs inside one `unlock` call. The router moves tokens straight from
///      the user to the PoolManager (sync, transferFrom, settle), and the PoolManager sends the output to the user (take).
contract GardenV4Router is IUnlockCallback {
    using SafeERC20 for IERC20;
    using StateLibrary for IPoolManager;

    enum Action {
        Modify,
        Swap,
        Quote
    }

    IPoolManager public immutable poolManager;

    /// @notice Keys of the pools opened through the router, in creation order.
    PoolKey[] public pools;

    event PoolCreated(
        PoolId indexed id,
        address indexed creator,
        uint160 sqrtPriceX96,
        uint128 liquidity,
        uint256 amount0,
        uint256 amount1
    );
    /// @dev amount0, amount1: what the user paid in. fees0, fees1: the fees accrued on their position so far, which
    ///      the PoolManager paid out to them at the same time.
    event LiquidityAdded(
        PoolId indexed id,
        address indexed user,
        uint128 liquidity,
        uint256 amount0,
        uint256 amount1,
        uint256 fees0,
        uint256 fees1
    );
    /// @dev amount0, amount1: what the user received, including accrued fees.
    event LiquidityRemoved(PoolId indexed id, address indexed user, uint128 liquidity, uint256 amount0, uint256 amount1);
    event Swapped(PoolId indexed id, address indexed user, bool zeroForOne, uint256 amountIn, uint256 amountOut);

    error Expired();
    error NotPoolManager();
    error NativeNotSupported();
    error ZeroAmount();
    error PriceOutOfRange();
    error ZeroLiquidity();
    error PoolNotFound();
    error TooLittleReceived(uint256 minimum, uint256 received);
    error TooLittleAdded(uint256 minimum, uint256 added);
    error NotEnoughLiquidity(uint128 available, uint128 requested);
    /// @dev A quote comes back from `unlock` with this error (so the swap is reverted).
    error QuoteResult(uint256 amountOut);

    constructor(IPoolManager manager) {
        poolManager = manager;
    }

    // ------------------------------------------------------------------ actions

    /// @notice Opens a pool and adds the caller's first liquidity, in one transaction.
    /// @dev The opening price is the ratio of the two amounts: √P · 2⁹⁶ = ⌊√(amount1 · 2¹⁹² / amount0)⌋. L is the
    ///      smaller of the two amounts' liquidity, so the pool may take a few wei less than given.
    function createPool(PoolKey calldata key, uint256 amount0, uint256 amount1, uint256 deadline)
        external
        returns (uint128 liquidity)
    {
        _check(key, deadline);
        if (amount0 == 0 || amount1 == 0) revert ZeroAmount();
        // This way the product surely fits in 256 bits.
        if (amount1 / amount0 >= 1 << 64) revert PriceOutOfRange();
        uint160 sqrtPriceX96 = uint160(Math.sqrt(FullMath.mulDiv(amount1, 1 << 192, amount0)));
        (int24 tickLower, int24 tickUpper) = _range(key.tickSpacing);
        uint160 sqrtLower = TickMath.getSqrtPriceAtTick(tickLower);
        uint160 sqrtUpper = TickMath.getSqrtPriceAtTick(tickUpper);
        if (sqrtPriceX96 <= sqrtLower || sqrtPriceX96 >= sqrtUpper) revert PriceOutOfRange();

        poolManager.initialize(key, sqrtPriceX96);
        liquidity = _liquidityForAmounts(sqrtPriceX96, sqrtLower, sqrtUpper, amount0, amount1);
        if (liquidity == 0) revert ZeroLiquidity();
        (BalanceDelta delta,) = _modify(msg.sender, key, SafeCast.toInt256(liquidity));
        pools.push(key);

        emit PoolCreated(
            key.toId(),
            msg.sender,
            sqrtPriceX96,
            liquidity,
            uint256(int256(-delta.amount0())),
            uint256(int256(-delta.amount1()))
        );
    }

    /// @notice Adds liquidity at the current price, using at most the two given amounts. The tighter one is used
    ///         fully; of the other, only what the ratio needs is taken. If the price moved since the caller's
    ///         quote (e.g. a sandwich) and less than `amount0Min` or `amount1Min` would go in, the call reverts.
    function addLiquidity(
        PoolKey calldata key,
        uint256 amount0Max,
        uint256 amount1Max,
        uint256 amount0Min,
        uint256 amount1Min,
        uint256 deadline
    ) external returns (uint128 liquidity) {
        _check(key, deadline);
        (liquidity,,) = quoteAddLiquidity(key, amount0Max, amount1Max);
        if (liquidity == 0) revert ZeroLiquidity();
        (BalanceDelta delta, BalanceDelta fees) = _modify(msg.sender, key, SafeCast.toInt256(liquidity));
        // The PoolManager nets the accrued fees against the amount owed: the part paid in = fee − delta.
        uint256 amount0 = uint256(int256(fees.amount0() - delta.amount0()));
        uint256 amount1 = uint256(int256(fees.amount1() - delta.amount1()));
        if (amount0 < amount0Min) revert TooLittleAdded(amount0Min, amount0);
        if (amount1 < amount1Min) revert TooLittleAdded(amount1Min, amount1);
        emit LiquidityAdded(
            key.toId(),
            msg.sender,
            liquidity,
            amount0,
            amount1,
            uint256(int256(fees.amount0())),
            uint256(int256(fees.amount1()))
        );
    }

    /// @notice Removes (part of) the caller's liquidity. All fees accrued on the position come out too.
    function removeLiquidity(
        PoolKey calldata key,
        uint128 liquidity,
        uint256 amount0Min,
        uint256 amount1Min,
        uint256 deadline
    ) external returns (uint256 amount0, uint256 amount1) {
        _check(key, deadline);
        if (liquidity == 0) revert ZeroLiquidity();
        (uint128 available,,) = _positionInfo(key, msg.sender);
        if (available < liquidity) revert NotEnoughLiquidity(available, liquidity);

        (BalanceDelta delta,) = _modify(msg.sender, key, -SafeCast.toInt256(liquidity));
        amount0 = uint256(int256(delta.amount0()));
        amount1 = uint256(int256(delta.amount1()));
        if (amount0 < amount0Min) revert TooLittleReceived(amount0Min, amount0);
        if (amount1 < amount1Min) revert TooLittleReceived(amount1Min, amount1);

        emit LiquidityRemoved(key.toId(), msg.sender, liquidity, amount0, amount1);
    }

    /// @notice Exact-input swap. No price limit; the minimum output protects the trader.
    /// @dev The fee is set by the pool (the hook); the router does not know about it.
    function swapExactIn(
        PoolKey calldata key,
        bool zeroForOne,
        uint256 amountIn,
        uint256 amountOutMin,
        uint256 deadline
    ) external returns (uint256 amountOut) {
        _check(key, deadline);
        if (amountIn == 0) revert ZeroAmount();
        uint256 paid;
        (paid, amountOut) = abi.decode(
            poolManager.unlock(abi.encode(Action.Swap, msg.sender, key, zeroForOne, amountIn)), (uint256, uint256)
        );
        if (amountOut < amountOutMin) revert TooLittleReceived(amountOutMin, amountOut);
        emit Swapped(key.toId(), msg.sender, zeroForOne, paid, amountOut);
    }

    // ------------------------------------------------------------------ quotes and views

    /// @notice Exact quote: runs the swap inside `unlock`, then reverts it.
    /// @dev Not a view (it would write state), so call it with `eth_call`. It uses the current block's time, so the
    ///      hook's fee is included.
    function quoteExactIn(PoolKey calldata key, bool zeroForOne, uint256 amountIn)
        external
        returns (uint256 amountOut)
    {
        if (key.currency0.isAddressZero()) revert NativeNotSupported();
        if (amountIn == 0) revert ZeroAmount();
        try poolManager.unlock(abi.encode(Action.Quote, msg.sender, key, zeroForOne, amountIn)) {
            // Never reached: a quote always comes back as an error.
        } catch (bytes memory reason) {
            if (reason.length != 36 || bytes4(reason) != QuoteResult.selector) {
                assembly ("memory-safe") {
                    revert(add(reason, 32), mload(reason))
                }
            }
            assembly ("memory-safe") {
                amountOut := mload(add(reason, 36))
            }
        }
    }

    /// @notice How much liquidity at most these token amounts give at the current price, and how much the pool would take.
    /// @dev The pool rounds up, and so does this calculation.
    function quoteAddLiquidity(PoolKey calldata key, uint256 amount0Max, uint256 amount1Max)
        public
        view
        returns (uint128 liquidity, uint256 amount0, uint256 amount1)
    {
        (uint160 sqrtPriceX96, int24 tick,,) = poolManager.getSlot0(key.toId());
        if (sqrtPriceX96 == 0) revert PoolNotFound();
        (int24 tickLower, int24 tickUpper) = _range(key.tickSpacing);
        uint160 sqrtLower = TickMath.getSqrtPriceAtTick(tickLower);
        uint160 sqrtUpper = TickMath.getSqrtPriceAtTick(tickUpper);
        liquidity = _liquidityForAmounts(sqrtPriceX96, sqrtLower, sqrtUpper, amount0Max, amount1Max);
        if (tick < tickLower) {
            amount0 = SqrtPriceMath.getAmount0Delta(sqrtLower, sqrtUpper, liquidity, true);
        } else if (tick < tickUpper) {
            amount0 = SqrtPriceMath.getAmount0Delta(sqrtPriceX96, sqrtUpper, liquidity, true);
            amount1 = SqrtPriceMath.getAmount1Delta(sqrtLower, sqrtPriceX96, liquidity, true);
        } else {
            amount1 = SqrtPriceMath.getAmount1Delta(sqrtLower, sqrtUpper, liquidity, true);
        }
    }

    function poolCount() external view returns (uint256) {
        return pools.length;
    }

    /// @notice The pool's current price (√P · 2⁹⁶), tick and liquidity.
    function poolState(PoolKey calldata key) external view returns (uint160 sqrtPriceX96, int24 tick, uint128 liquidity) {
        PoolId id = key.toId();
        (sqrtPriceX96, tick,,) = poolManager.getSlot0(id);
        liquidity = poolManager.getLiquidity(id);
    }

    /// @notice The user's position: its liquidity and the fees accrued on it but not yet paid out.
    function position(PoolKey calldata key, address user)
        external
        view
        returns (uint128 liquidity, uint256 fees0, uint256 fees1)
    {
        uint256 last0;
        uint256 last1;
        (liquidity, last0, last1) = _positionInfo(key, user);
        (int24 tickLower, int24 tickUpper) = _range(key.tickSpacing);
        (uint256 inside0, uint256 inside1) = poolManager.getFeeGrowthInside(key.toId(), tickLower, tickUpper);
        // Fee growth may wrap around, so the subtraction is unchecked (as in the PoolManager).
        unchecked {
            fees0 = FullMath.mulDiv(inside0 - last0, liquidity, FixedPoint128.Q128);
            fees1 = FullMath.mulDiv(inside1 - last1, liquidity, FixedPoint128.Q128);
        }
    }

    // ------------------------------------------------------------------ PoolManager callback

    function unlockCallback(bytes calldata data) external returns (bytes memory) {
        if (msg.sender != address(poolManager)) revert NotPoolManager();
        Action action = abi.decode(data[:32], (Action));

        if (action == Action.Modify) {
            (, address user, PoolKey memory key, int256 liquidityDelta) =
                abi.decode(data, (Action, address, PoolKey, int256));
            (int24 tickLower, int24 tickUpper) = _range(key.tickSpacing);
            (BalanceDelta delta, BalanceDelta fees) = poolManager.modifyLiquidity(
                key,
                IPoolManager.ModifyLiquidityParams({
                    tickLower: tickLower,
                    tickUpper: tickUpper,
                    liquidityDelta: liquidityDelta,
                    salt: _salt(user)
                }),
                ""
            );
            _resolve(key.currency0, user, delta.amount0());
            _resolve(key.currency1, user, delta.amount1());
            return abi.encode(delta, fees);
        }

        (, address payer, PoolKey memory swapKey, bool zeroForOne, uint256 amountIn) =
            abi.decode(data, (Action, address, PoolKey, bool, uint256));
        BalanceDelta swapDelta = poolManager.swap(
            swapKey,
            IPoolManager.SwapParams({
                zeroForOne: zeroForOne,
                amountSpecified: -SafeCast.toInt256(amountIn),
                sqrtPriceLimitX96: zeroForOne ? TickMath.MIN_SQRT_PRICE + 1 : TickMath.MAX_SQRT_PRICE - 1
            }),
            ""
        );
        (int128 inDelta, int128 outDelta) =
            zeroForOne ? (swapDelta.amount0(), swapDelta.amount1()) : (swapDelta.amount1(), swapDelta.amount0());
        uint256 paid = uint256(int256(-inDelta));
        uint256 received = uint256(int256(outDelta));
        if (action == Action.Quote) revert QuoteResult(received);

        _resolve(zeroForOne ? swapKey.currency0 : swapKey.currency1, payer, inDelta);
        _resolve(zeroForOne ? swapKey.currency1 : swapKey.currency0, payer, outDelta);
        return abi.encode(paid, received);
    }

    // ------------------------------------------------------------------ helpers

    function _check(PoolKey calldata key, uint256 deadline) private view {
        if (block.timestamp > deadline) revert Expired();
        // Native HYPE is always currency0 (address 0 is the smallest).
        if (key.currency0.isAddressZero()) revert NativeNotSupported();
    }

    function _modify(address user, PoolKey memory key, int256 liquidityDelta)
        private
        returns (BalanceDelta delta, BalanceDelta fees)
    {
        (delta, fees) = abi.decode(
            poolManager.unlock(abi.encode(Action.Modify, user, key, liquidityDelta)), (BalanceDelta, BalanceDelta)
        );
    }

    /// @dev Negative delta: the user owes, so the router moves tokens from them to the PoolManager. Positive: the user's.
    function _resolve(Currency currency, address user, int128 amount) private {
        if (amount < 0) {
            poolManager.sync(currency);
            IERC20(Currency.unwrap(currency)).safeTransferFrom(user, address(poolManager), uint256(int256(-amount)));
            poolManager.settle();
        } else if (amount > 0) {
            poolManager.take(currency, user, uint256(int256(amount)));
        }
    }

    function _positionInfo(PoolKey calldata key, address user)
        private
        view
        returns (uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128)
    {
        (int24 tickLower, int24 tickUpper) = _range(key.tickSpacing);
        return poolManager.getPositionInfo(key.toId(), address(this), tickLower, tickUpper, _salt(user));
    }

    /// @dev The full price range aligned to the tick spacing (−887,220 … 887,220 for a spacing of 60).
    function _range(int24 tickSpacing) private pure returns (int24 tickLower, int24 tickUpper) {
        tickLower = TickMath.minUsableTick(tickSpacing);
        tickUpper = TickMath.maxUsableTick(tickSpacing);
    }

    function _salt(address user) private pure returns (bytes32) {
        return bytes32(uint256(uint160(user)));
    }

    /// @dev The largest liquidity the two amounts allow in the [sqrtLower, sqrtUpper] range (rounded down).
    function _liquidityForAmounts(
        uint160 sqrtPriceX96,
        uint160 sqrtLower,
        uint160 sqrtUpper,
        uint256 amount0,
        uint256 amount1
    ) private pure returns (uint128) {
        if (sqrtPriceX96 <= sqrtLower) return SafeCast.toUint128(_liquidity0(sqrtLower, sqrtUpper, amount0));
        if (sqrtPriceX96 >= sqrtUpper) return SafeCast.toUint128(_liquidity1(sqrtLower, sqrtUpper, amount1));
        uint256 l0 = _liquidity0(sqrtPriceX96, sqrtUpper, amount0);
        uint256 l1 = _liquidity1(sqrtLower, sqrtPriceX96, amount1);
        return SafeCast.toUint128(l0 < l1 ? l0 : l1);
    }

    /// @dev L = amount0 · (√a · √b / 2⁹⁶) / (√b − √a)
    function _liquidity0(uint160 sqrtA, uint160 sqrtB, uint256 amount0) private pure returns (uint256) {
        return FullMath.mulDiv(amount0, FullMath.mulDiv(sqrtA, sqrtB, FixedPoint96.Q96), sqrtB - sqrtA);
    }

    /// @dev L = amount1 · 2⁹⁶ / (√b − √a)
    function _liquidity1(uint160 sqrtA, uint160 sqrtB, uint256 amount1) private pure returns (uint256) {
        return FullMath.mulDiv(amount1, FixedPoint96.Q96, sqrtB - sqrtA);
    }
}

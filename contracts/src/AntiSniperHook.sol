// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IHooks} from "v4-core/interfaces/IHooks.sol";
import {IPoolManager} from "v4-core/interfaces/IPoolManager.sol";
import {Hooks} from "v4-core/libraries/Hooks.sol";
import {LPFeeLibrary} from "v4-core/libraries/LPFeeLibrary.sol";
import {PoolKey} from "v4-core/types/PoolKey.sol";
import {PoolId} from "v4-core/types/PoolId.sol";
import {BalanceDelta} from "v4-core/types/BalanceDelta.sol";
import {BeforeSwapDelta, BeforeSwapDeltaLibrary} from "v4-core/types/BeforeSwapDelta.sol";

/// @title Anti-Sniper Hook (Uniswap v4)
/// @notice A Uniswap v4 pool's fee starts at 50% when the pool opens and falls linearly to 0.3% over 10 minutes.
///         After that it stays at 0.3%. The fee goes to the LPs, in proportion to their liquidity.
/// @dev The PoolManager calls a hook according to the lowest 14 bits of its address. This hook has two bits set:
///      beforeInitialize (1 << 13) and beforeSwap (1 << 7), together 0x2080. The constructor checks its own address,
///      so the hook must be deployed with CREATE2 and a mined salt.
///      - beforeInitialize: only our router can open a pool, only with a dynamic fee and a tick spacing of 60. It
///        records the opening time. So with this hook a token pair can have only one pool.
///      - beforeSwap: returns the swap fee from the time elapsed since opening (with the fee-override flag).
///      The pool asks for the fee: whoever swaps through another router or directly at the PoolManager pays the same.
contract AntiSniperHook is IHooks {
    /// @notice The fee at the moment of opening, in pips (1,000,000 = 100%): 50%.
    uint24 public constant START_FEE = 500_000;
    /// @notice The fee after the window: 0.3%.
    uint24 public constant BASE_FEE = 3_000;
    /// @notice Length of the window in seconds: 10 minutes.
    uint256 public constant WINDOW = 600;
    /// @notice The pools' tick spacing. Together with the fee and the hook it pins one pool per token pair.
    int24 public constant TICK_SPACING = 60;

    IPoolManager public immutable poolManager;
    /// @notice Only this router can open pools (it adds liquidity in the same transaction).
    address public immutable router;

    /// @notice The pool's opening time (block time). 0 = no such pool.
    mapping(PoolId id => uint256) public startOf;

    error NotPoolManager();
    error OnlyRouter();
    error NotDynamicFee();
    error WrongTickSpacing();
    error UnknownPool();
    error HookNotImplemented();

    constructor(IPoolManager manager, address router_) {
        poolManager = manager;
        router = router_;
        Hooks.validateHookPermissions(
            IHooks(address(this)),
            Hooks.Permissions({
                beforeInitialize: true,
                afterInitialize: false,
                beforeAddLiquidity: false,
                afterAddLiquidity: false,
                beforeRemoveLiquidity: false,
                afterRemoveLiquidity: false,
                beforeSwap: true,
                afterSwap: false,
                beforeDonate: false,
                afterDonate: false,
                beforeSwapReturnDelta: false,
                afterSwapReturnDelta: false,
                afterAddLiquidityReturnDelta: false,
                afterRemoveLiquidityReturnDelta: false
            })
        );
    }

    modifier onlyPoolManager() {
        if (msg.sender != address(poolManager)) revert NotPoolManager();
        _;
    }

    // ------------------------------------------------------------------ views

    /// @notice The fee in pips when `elapsed` seconds have passed since opening.
    /// @dev 3,000 + ⌊497,000 · (600 − t) / 600⌋ if t < 600; 3,000 otherwise.
    function feeAt(uint256 elapsed) public pure returns (uint24) {
        if (elapsed >= WINDOW) return BASE_FEE;
        return BASE_FEE + uint24((uint256(START_FEE - BASE_FEE) * (WINDOW - elapsed)) / WINDOW);
    }

    /// @notice The pool's current fee in pips (at the current block's time).
    function currentFee(PoolId id) public view returns (uint24) {
        uint256 start = startOf[id];
        if (start == 0) revert UnknownPool();
        return feeAt(block.timestamp - start);
    }

    // ------------------------------------------------------------------ the two live hook points

    function beforeInitialize(address sender, PoolKey calldata key, uint160)
        external
        onlyPoolManager
        returns (bytes4)
    {
        if (sender != router) revert OnlyRouter();
        if (key.fee != LPFeeLibrary.DYNAMIC_FEE_FLAG) revert NotDynamicFee();
        if (key.tickSpacing != TICK_SPACING) revert WrongTickSpacing();
        startOf[key.toId()] = block.timestamp;
        return IHooks.beforeInitialize.selector;
    }

    function beforeSwap(address, PoolKey calldata key, IPoolManager.SwapParams calldata, bytes calldata)
        external
        view
        onlyPoolManager
        returns (bytes4, BeforeSwapDelta, uint24)
    {
        uint24 fee = currentFee(key.toId());
        return (IHooks.beforeSwap.selector, BeforeSwapDeltaLibrary.ZERO_DELTA, fee | LPFeeLibrary.OVERRIDE_FEE_FLAG);
    }

    // ------------------------------------------------------------------ the other hook points are off (their bits are 0)

    function afterInitialize(address, PoolKey calldata, uint160, int24) external pure returns (bytes4) {
        revert HookNotImplemented();
    }

    function beforeAddLiquidity(address, PoolKey calldata, IPoolManager.ModifyLiquidityParams calldata, bytes calldata)
        external
        pure
        returns (bytes4)
    {
        revert HookNotImplemented();
    }

    function afterAddLiquidity(
        address,
        PoolKey calldata,
        IPoolManager.ModifyLiquidityParams calldata,
        BalanceDelta,
        BalanceDelta,
        bytes calldata
    ) external pure returns (bytes4, BalanceDelta) {
        revert HookNotImplemented();
    }

    function beforeRemoveLiquidity(
        address,
        PoolKey calldata,
        IPoolManager.ModifyLiquidityParams calldata,
        bytes calldata
    ) external pure returns (bytes4) {
        revert HookNotImplemented();
    }

    function afterRemoveLiquidity(
        address,
        PoolKey calldata,
        IPoolManager.ModifyLiquidityParams calldata,
        BalanceDelta,
        BalanceDelta,
        bytes calldata
    ) external pure returns (bytes4, BalanceDelta) {
        revert HookNotImplemented();
    }

    function afterSwap(address, PoolKey calldata, IPoolManager.SwapParams calldata, BalanceDelta, bytes calldata)
        external
        pure
        returns (bytes4, int128)
    {
        revert HookNotImplemented();
    }

    function beforeDonate(address, PoolKey calldata, uint256, uint256, bytes calldata)
        external
        pure
        returns (bytes4)
    {
        revert HookNotImplemented();
    }

    function afterDonate(address, PoolKey calldata, uint256, uint256, bytes calldata)
        external
        pure
        returns (bytes4)
    {
        revert HookNotImplemented();
    }
}

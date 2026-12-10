// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test, Vm} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IPoolManager} from "v4-core/interfaces/IPoolManager.sol";
import {IHooks} from "v4-core/interfaces/IHooks.sol";
import {IUnlockCallback} from "v4-core/interfaces/callback/IUnlockCallback.sol";
import {Hooks} from "v4-core/libraries/Hooks.sol";
import {LPFeeLibrary} from "v4-core/libraries/LPFeeLibrary.sol";
import {CustomRevert} from "v4-core/libraries/CustomRevert.sol";
import {TickMath} from "v4-core/libraries/TickMath.sol";
import {Pool} from "v4-core/libraries/Pool.sol";
import {PoolKey} from "v4-core/types/PoolKey.sol";
import {PoolId} from "v4-core/types/PoolId.sol";
import {Currency} from "v4-core/types/Currency.sol";
import {BalanceDelta} from "v4-core/types/BalanceDelta.sol";
import {GardenV4Router} from "../src/GardenV4Router.sol";
import {AntiSniperHook} from "../src/AntiSniperHook.sol";
import {HookMiner} from "../script/HookMiner.sol";

interface IOwned {
    function owner() external view returns (address);
    function protocolFeeController() external view returns (address);
}

/// @dev Another way into the pool: swaps directly at the PoolManager, without our router.
contract DirectSwapper is IUnlockCallback {
    IPoolManager immutable manager;

    constructor(IPoolManager manager_) {
        manager = manager_;
    }

    function swap(PoolKey memory key, bool zeroForOne, uint256 amountIn) external returns (uint256 out) {
        return abi.decode(manager.unlock(abi.encode(key, zeroForOne, amountIn)), (uint256));
    }

    function unlockCallback(bytes calldata data) external returns (bytes memory) {
        (PoolKey memory key, bool zeroForOne, uint256 amountIn) = abi.decode(data, (PoolKey, bool, uint256));
        BalanceDelta d = manager.swap(
            key,
            IPoolManager.SwapParams(
                zeroForOne, -int256(amountIn), zeroForOne ? TickMath.MIN_SQRT_PRICE + 1 : TickMath.MAX_SQRT_PRICE - 1
            ),
            ""
        );
        (Currency cin, Currency cout) = zeroForOne ? (key.currency0, key.currency1) : (key.currency1, key.currency0);
        int128 out = zeroForOne ? d.amount1() : d.amount0();
        manager.sync(cin);
        IERC20(Currency.unwrap(cin)).transfer(address(manager), amountIn);
        manager.settle();
        manager.take(cout, address(this), uint128(out));
        return abi.encode(uint256(uint128(out)));
    }
}

contract GardenV4Test is Test {
    string constant POOL_MANAGER_ARTIFACT = "lib/v4-core/out/PoolManager.sol/PoolManager.json";

    // Fixed token addresses with ZETA's address below POLLEN's, so ZETA is currency0.
    // The planned round's numbers depend on this order.
    address constant POLLEN = 0xe18c6f04e0C6cc918F8c6F798c3499C4517F8640;
    address constant ZETA = 0xdE1181B5c6f83D84a68D3B21681bFAD2699aB0bD;

    // The three wallets' POLLEN in the planned round.
    uint256 constant T1_POLLEN = 89936553452391173222858;
    uint256 constant T2_POLLEN = 835389229620573707810;
    uint256 constant T3_POLLEN = 744635732441340109856;
    uint256 constant ZETA_SUPPLY = 1_000_000_000 ether;

    // Opening: 100,000,000 ZETA + 100 POLLEN (1 POLLEN = 1,000,000 ZETA).
    uint256 constant OPEN_ZETA = 100_000_000 ether;
    uint256 constant OPEN_POLLEN = 100 ether;
    uint256 constant T0 = 1_800_000_000;

    IPoolManager manager;
    GardenV4Router router;
    AntiSniperHook hook;
    IERC20 pollen = IERC20(POLLEN);
    IERC20 zeta = IERC20(ZETA);

    address t1 = makeAddr("gardener");
    address t2 = makeAddr("sniper");
    address t3 = makeAddr("trader");

    PoolKey key;
    PoolId id;

    function setUp() public {
        manager = IPoolManager(deployCode(POOL_MANAGER_ARTIFACT, abi.encode(t1)));
        router = new GardenV4Router(manager);
        bytes32 initCodeHash =
            keccak256(abi.encodePacked(type(AntiSniperHook).creationCode, abi.encode(manager, address(router))));
        (bytes32 salt, address predicted) = HookMiner.find(address(this), initCodeHash);
        hook = new AntiSniperHook{salt: salt}(manager, address(router));
        assertEq(address(hook), predicted);

        deployCodeTo("Pollen.sol:Pollen", POLLEN);
        deployCodeTo(
            "LaunchToken.sol:LaunchToken", abi.encode("Zeta", "ZETA", ZETA_SUPPLY, t1), ZETA
        );
        deal(POLLEN, address(this), 0);
        deal(POLLEN, t1, T1_POLLEN);
        deal(POLLEN, t2, T2_POLLEN);
        deal(POLLEN, t3, T3_POLLEN);

        key = PoolKey(Currency.wrap(ZETA), Currency.wrap(POLLEN), LPFeeLibrary.DYNAMIC_FEE_FLAG, 60, IHooks(address(hook)));
        id = key.toId();
        vm.warp(T0);
    }

    // ---------------------------------------------------------------- helpers

    function _create() internal returns (uint128 liquidity) {
        vm.startPrank(t1);
        zeta.approve(address(router), OPEN_ZETA);
        pollen.approve(address(router), OPEN_POLLEN);
        liquidity = router.createPool(key, OPEN_ZETA, OPEN_POLLEN, block.timestamp);
        vm.stopPrank();
    }

    function _swap(address user, bool zeroForOne, uint256 amountIn) internal returns (uint256 out) {
        vm.startPrank(user);
        IERC20(zeroForOne ? ZETA : POLLEN).approve(address(router), amountIn);
        out = router.swapExactIn(key, zeroForOne, amountIn, 0, block.timestamp);
        vm.stopPrank();
    }

    function _add(address user, uint256 max0, uint256 max1) internal returns (uint128 liquidity) {
        vm.startPrank(user);
        zeta.approve(address(router), max0);
        pollen.approve(address(router), max1);
        liquidity = router.addLiquidity(key, max0, max1, 0, 0, block.timestamp);
        vm.stopPrank();
    }

    function _remove(address user, uint128 liquidity) internal returns (uint256 a0, uint256 a1) {
        vm.prank(user);
        (a0, a1) = router.removeLiquidity(key, liquidity, 0, 0, block.timestamp);
    }

    function _liquidity(address user) internal view returns (uint128 liquidity) {
        (liquidity,,) = router.position(key, user);
    }

    /// @dev The PoolManager's hook error shape: WrappedError(hook, hook function, the hook's error, HookCallFailed).
    function _wrapped(bytes4 hookFunction, bytes4 hookError) internal view returns (bytes memory) {
        return abi.encodeWithSelector(
            CustomRevert.WrappedError.selector,
            address(hook),
            hookFunction,
            abi.encodeWithSelector(hookError),
            abi.encodeWithSelector(Hooks.HookCallFailed.selector)
        );
    }

    /// @dev The fee (pips) from the PoolManager's Swap event, for the latest swap.
    function _lastSwapFee(Vm.Log[] memory logs) internal pure returns (uint24 fee) {
        for (uint256 i; i < logs.length; ++i) {
            if (logs[i].topics[0] == IPoolManager.Swap.selector) {
                (,,,,, fee) = abi.decode(logs[i].data, (int128, int128, uint160, uint128, int24, uint24));
            }
        }
    }

    // ---------------------------------------------------------------- deployment and hook

    function test_Setup() public view {
        assertEq(uint160(address(hook)) & Hooks.ALL_HOOK_MASK, 0x2080);
        assertEq(address(hook.poolManager()), address(manager));
        assertEq(hook.router(), address(router));
        assertEq(address(router.poolManager()), address(manager));
        assertEq(IOwned(address(manager)).owner(), t1);
        assertEq(IOwned(address(manager)).protocolFeeController(), address(0));
        assertEq(hook.START_FEE(), 500_000);
        assertEq(hook.BASE_FEE(), 3_000);
        assertEq(hook.WINDOW(), 600);
        assertEq(hook.TICK_SPACING(), 60);
        assertLt(uint160(ZETA), uint160(POLLEN));
        assertEq(router.poolCount(), 0);
    }

    function test_Hook_AddressMustCarryFlags() public {
        // With a plain CREATE the address's lowest 14 bits are random (not 0x2080 here), so the constructor reverts.
        address next = vm.computeCreateAddress(address(this), vm.getNonce(address(this)));
        assertTrue(uint160(next) & Hooks.ALL_HOOK_MASK != 0x2080);
        vm.expectRevert(abi.encodeWithSelector(Hooks.HookAddressNotValid.selector, next));
        new AntiSniperHook(manager, address(router));
    }

    function test_Hook_FeeAt() public view {
        assertEq(hook.feeAt(0), 500_000);
        assertEq(hook.feeAt(1), 499_171);
        assertEq(hook.feeAt(10), 491_716);
        assertEq(hook.feeAt(30), 475_150);
        assertEq(hook.feeAt(60), 450_300);
        assertEq(hook.feeAt(120), 400_600);
        assertEq(hook.feeAt(300), 251_500);
        assertEq(hook.feeAt(480), 102_400);
        assertEq(hook.feeAt(599), 3_828);
        assertEq(hook.feeAt(600), 3_000);
        assertEq(hook.feeAt(1e12), 3_000);
    }

    function test_Hook_CurrentFeeFollowsClock() public {
        vm.expectRevert(AntiSniperHook.UnknownPool.selector);
        hook.currentFee(id);

        _create();
        assertEq(hook.startOf(id), T0);
        assertEq(hook.currentFee(id), 500_000);
        vm.warp(T0 + 30);
        assertEq(hook.currentFee(id), 475_150);
        vm.warp(T0 + 600);
        assertEq(hook.currentFee(id), 3_000);
    }

    function test_Hook_OnlyRouterCanOpen() public {
        // A pool with the hook cannot be opened directly at the PoolManager.
        vm.expectRevert(_wrapped(IHooks.beforeInitialize.selector, AntiSniperHook.OnlyRouter.selector));
        manager.initialize(key, TickMath.getSqrtPriceAtTick(0));
    }

    function test_Hook_RejectsStaticFeeAndOtherTickSpacing() public {
        vm.startPrank(t1);
        zeta.approve(address(router), OPEN_ZETA);
        pollen.approve(address(router), OPEN_POLLEN);

        PoolKey memory k = key;
        k.fee = 3000;
        vm.expectRevert(_wrapped(IHooks.beforeInitialize.selector, AntiSniperHook.NotDynamicFee.selector));
        router.createPool(k, OPEN_ZETA, OPEN_POLLEN, block.timestamp);

        k = key;
        k.tickSpacing = 10;
        vm.expectRevert(_wrapped(IHooks.beforeInitialize.selector, AntiSniperHook.WrongTickSpacing.selector));
        router.createPool(k, OPEN_ZETA, OPEN_POLLEN, block.timestamp);
        vm.stopPrank();
    }

    function test_Hook_OnlyPoolManagerCalls() public {
        vm.expectRevert(AntiSniperHook.NotPoolManager.selector);
        hook.beforeInitialize(address(router), key, TickMath.getSqrtPriceAtTick(0));

        IPoolManager.SwapParams memory p = IPoolManager.SwapParams(true, -1 ether, TickMath.MIN_SQRT_PRICE + 1);
        vm.expectRevert(AntiSniperHook.NotPoolManager.selector);
        hook.beforeSwap(address(router), key, p, "");

        vm.expectRevert(AntiSniperHook.HookNotImplemented.selector);
        hook.afterSwap(address(router), key, p, BalanceDelta.wrap(0), "");
    }

    // ---------------------------------------------------------------- the planned round, to the wei

    function test_PlannedRound() public {
        (uint128 l1, uint128 l3) = _roundUntilSell();
        _roundExits(l1, l3);
    }

    /// @dev Steps 1–12: opening, the sniper's buy, the trader's buy and liquidity, the sniper's sell.
    function _roundUntilSell() internal returns (uint128 l1, uint128 l3) {
        // 1–4. The gardener opens: 100,000,000 ZETA + 100 POLLEN.
        l1 = _create();
        assertEq(l1, 100000000000000000000005);
        (uint160 sqrtPriceX96, int24 tick, uint128 poolLiquidity) = router.poolState(key);
        assertEq(sqrtPriceX96, 79228162514264337593543950);
        assertEq(tick, -138163);
        assertEq(poolLiquidity, l1);
        assertEq(zeta.balanceOf(address(manager)), 99999999999999999999999566);
        assertEq(pollen.balanceOf(address(manager)), 99999999999999994565);
        assertEq(zeta.allowance(t1, address(router)), 434);
        assertEq(pollen.allowance(t1, address(router)), 5435);
        assertEq(router.poolCount(), 1);

        // 5. The sniper buys for 20 POLLEN 30 seconds after opening: the fee is 475,150 pips.
        vm.warp(T0 + 30);
        vm.recordLogs();
        uint256 sniped = _swap(t2, false, 20 ether);
        assertEq(_lastSwapFee(vm.getRecordedLogs()), 475_150);
        assertEq(sniped, 9499805424581662850575173);

        // 6–7. The trader buys for 20 POLLEN after the window (600 s): 0.3%.
        vm.warp(T0 + 600);
        vm.recordLogs();
        assertEq(_swap(t3, false, 20 ether), 13834831219928713806355263);
        assertEq(_lastSwapFee(vm.getRecordedLogs()), 3_000);

        // 8–10. The trader adds liquidity: 10 POLLEN, ZETA up to what is needed + 1%.
        (uint128 lq, uint256 need0, uint256 need1) =
            router.quoteAddLiquidity(key, 5936353717813543917990493, 10 ether);
        assertEq(lq, 7666536335548962653772);
        assertEq(need0, 5877577938429251403950985);
        assertEq(need1, 10 ether);
        l3 = _add(t3, 5936353717813543917990493, 10 ether);
        assertEq(l3, lq);
        assertEq(zeta.allowance(t3, address(router)), 58775779384292514039508);
        assertEq(pollen.allowance(t3, address(router)), 0);

        // 11–12. The sniper sells all its ZETA (t = 700).
        vm.warp(T0 + 700);
        assertEq(_swap(t2, true, sniped), 14455607048763517145);
    }

    /// @dev Steps 13–14 and the final state.
    function _roundExits(uint128 l1, uint128 l3) internal {
        // 13. The trader removes everything, with its fees.
        (uint128 liq3, uint256 fees0, uint256 fees1) = router.position(key, t3);
        assertEq(liq3, l3);
        assertGt(fees0, 0);
        assertEq(fees1, 0);
        (uint256 a0, uint256 a1) = _remove(t3, l3);
        assertEq(a0, 6554023990721856858229033);
        assertEq(a1, 8970669620629640500);

        // 14. The gardener removes half: all its fees so far come out too.
        (uint128 liq1, uint256 fees0t1, uint256 fees1t1) = router.position(key, t1);
        assertEq(liq1, l1);
        assertGt(fees0t1, fees0);
        assertGt(fees1t1, 0);
        (a0, a1) = _remove(t1, l1 / 2);
        assertEq(l1 / 2, 50000000000000000000002);
        assertEq(a0, 42757596402947773955777143);
        assertEq(a1, 68068361665303418458);
        (liq1, fees0t1, fees1t1) = router.position(key, t1);
        assertEq(liq1, 50000000000000000000003);
        assertEq(fees0t1, 0);
        assertEq(fees1t1, 0);

        // Final state.
        assertEq(zeta.balanceOf(t1), 942757596402947773955777577);
        assertEq(pollen.balanceOf(t1), 89904621814056476646751);
        assertEq(zeta.balanceOf(t2), 0);
        assertEq(pollen.balanceOf(t2), 829844836669337224955);
        assertEq(zeta.balanceOf(t3), 14511277272221319260633311);
        assertEq(pollen.balanceOf(t3), 723606402061969750356);
        assertEq(zeta.balanceOf(address(manager)), 42731126324830906783589112);
        assertEq(pollen.balanceOf(address(manager)), 58505361665303418462);
        (,, uint128 poolLiquidity) = router.poolState(key);
        assertEq(poolLiquidity, 50000000000000000000003);
        // Nothing is left at the router.
        assertEq(zeta.balanceOf(address(router)), 0);
        assertEq(pollen.balanceOf(address(router)), 0);
    }

    /// @dev The sniper table: this much ZETA for 20 POLLEN, t seconds after opening.
    function test_SniperTable() public {
        _create();
        uint256[6] memory t = [uint256(0), 10, 30, 60, 120, 300];
        uint256[6] memory expected = [
            uint256(9090909090909090909090949),
            9227628786024830963690367,
            9499805424581662850575173,
            9905039912067318954177752,
            10704718362681715898131999,
            13020788031660433156475686
        ];
        uint256 snap = vm.snapshotState();
        for (uint256 i; i < t.length; ++i) {
            vm.warp(T0 + t[i]);
            assertEq(_swap(t2, false, 20 ether), expected[i]);
            vm.revertToState(snap);
        }
    }

    function test_OtherWayPaysSameFee() public {
        _create();
        vm.warp(T0 + 30);
        uint256 snap = vm.snapshotState();
        uint256 viaRouter = _swap(t2, false, 20 ether);
        vm.revertToState(snap);

        DirectSwapper direct = new DirectSwapper(manager);
        vm.prank(t2);
        pollen.transfer(address(direct), 20 ether);
        assertEq(direct.swap(key, false, 20 ether), viaRouter);
    }

    // ---------------------------------------------------------------- router: opening

    function test_CreatePool_Errors() public {
        vm.startPrank(t1);
        zeta.approve(address(router), type(uint256).max);
        pollen.approve(address(router), type(uint256).max);

        vm.expectRevert(GardenV4Router.Expired.selector);
        router.createPool(key, OPEN_ZETA, OPEN_POLLEN, block.timestamp - 1);

        PoolKey memory native = key;
        native.currency0 = Currency.wrap(address(0));
        vm.expectRevert(GardenV4Router.NativeNotSupported.selector);
        router.createPool(native, OPEN_ZETA, OPEN_POLLEN, block.timestamp);

        vm.expectRevert(GardenV4Router.ZeroAmount.selector);
        router.createPool(key, 0, OPEN_POLLEN, block.timestamp);

        // Too expensive and too cheap prices (outside the full range, or the product would not fit).
        vm.expectRevert(GardenV4Router.PriceOutOfRange.selector);
        router.createPool(key, 1, 1 << 64, block.timestamp);
        vm.expectRevert(GardenV4Router.PriceOutOfRange.selector);
        router.createPool(key, 1 << 130, 1, block.timestamp);

        router.createPool(key, OPEN_ZETA, OPEN_POLLEN, block.timestamp);
        // One pool per token pair with the hook: the PoolManager rejects the second opening.
        vm.expectRevert(Pool.PoolAlreadyInitialized.selector);
        router.createPool(key, OPEN_ZETA, OPEN_POLLEN, block.timestamp);
        vm.stopPrank();
    }

    function test_CreatePool_Event() public {
        vm.startPrank(t1);
        zeta.approve(address(router), OPEN_ZETA);
        pollen.approve(address(router), OPEN_POLLEN);
        vm.expectEmit(address(router));
        emit GardenV4Router.PoolCreated(
            id,
            t1,
            79228162514264337593543950,
            100000000000000000000005,
            99999999999999999999999566,
            99999999999999994565
        );
        router.createPool(key, OPEN_ZETA, OPEN_POLLEN, block.timestamp);
        vm.stopPrank();
        (Currency c0, Currency c1, uint24 fee, int24 spacing, IHooks hooks) = router.pools(0);
        assertEq(Currency.unwrap(c0), ZETA);
        assertEq(Currency.unwrap(c1), POLLEN);
        assertEq(fee, LPFeeLibrary.DYNAMIC_FEE_FLAG);
        assertEq(spacing, 60);
        assertEq(address(hooks), address(hook));
    }

    // ---------------------------------------------------------------- router: liquidity

    function test_AddLiquidity_PaysAccruedFees() public {
        _create();
        vm.warp(T0 + 30);
        _swap(t2, false, 20 ether);

        // POLLEN fees accrued on the gardener's position. When it adds liquidity, the PoolManager pays these out too.
        (, uint256 fees0, uint256 fees1) = router.position(key, t1);
        assertEq(fees0, 0);
        assertGt(fees1, 9.5 ether);
        (uint128 lq, uint256 need0, uint256 need1) = router.quoteAddLiquidity(key, 1_000_000 ether, 1 ether);
        vm.startPrank(t1);
        zeta.approve(address(router), 1_000_000 ether);
        pollen.approve(address(router), 1 ether);
        vm.expectEmit(address(router));
        emit GardenV4Router.LiquidityAdded(id, t1, lq, need0, need1, fees0, fees1);
        router.addLiquidity(key, 1_000_000 ether, 1 ether, 0, 0, block.timestamp);
        vm.stopPrank();
        (, fees0, fees1) = router.position(key, t1);
        assertEq(fees0 + fees1, 0);
    }

    function test_AddLiquidity_Errors() public {
        vm.startPrank(t3);
        vm.expectRevert(GardenV4Router.PoolNotFound.selector);
        router.addLiquidity(key, 1 ether, 1 ether, 0, 0, block.timestamp);
        vm.stopPrank();

        _create();
        vm.startPrank(t3);
        vm.expectRevert(GardenV4Router.Expired.selector);
        router.addLiquidity(key, 1 ether, 1 ether, 0, 0, block.timestamp - 1);
        vm.expectRevert(GardenV4Router.ZeroLiquidity.selector);
        router.addLiquidity(key, 0, 1 ether, 0, 0, block.timestamp);
        vm.stopPrank();
    }

    function test_AddLiquidity_MinimumsStopSandwich() public {
        _create();
        vm.warp(T0 + 600);
        vm.prank(t1);
        zeta.transfer(t3, 10_000_000 ether);

        // The trader quotes at the current price and accepts at most 1% less of either token.
        (, uint256 need0, uint256 need1) = router.quoteAddLiquidity(key, 10_000_000 ether, 10 ether);
        uint256 min0 = need0 * 99 / 100;
        uint256 min1 = need1 * 99 / 100;
        vm.startPrank(t3);
        zeta.approve(address(router), need0);
        pollen.approve(address(router), need1);
        vm.stopPrank();

        // A front-runner pushes the price up right before the trader's transaction: at the new price the trader
        // would put in far less ZETA than quoted, so the minimum stops it.
        _swap(t2, false, 20 ether);
        (, uint256 now0,) = router.quoteAddLiquidity(key, need0, need1);
        assertLt(now0, min0);
        vm.expectRevert(abi.encodeWithSelector(GardenV4Router.TooLittleAdded.selector, min0, now0));
        vm.prank(t3);
        router.addLiquidity(key, need0, need1, min0, min1, block.timestamp);

        // With a fresh quote at the new price the same 1% tolerance goes through.
        (, need0, need1) = router.quoteAddLiquidity(key, need0, need1);
        vm.prank(t3);
        router.addLiquidity(key, need0, need1, need0 * 99 / 100, need1 * 99 / 100, block.timestamp);
        assertGt(_liquidity(t3), 0);
    }

    function test_RemoveLiquidity_Errors() public {
        uint128 l1 = _create();
        vm.startPrank(t2);
        // The sniper has no position: it cannot remove the gardener's.
        vm.expectRevert(abi.encodeWithSelector(GardenV4Router.NotEnoughLiquidity.selector, 0, 1));
        router.removeLiquidity(key, 1, 0, 0, block.timestamp);
        vm.stopPrank();

        vm.startPrank(t1);
        vm.expectRevert(
            abi.encodeWithSelector(GardenV4Router.NotEnoughLiquidity.selector, l1, l1 + 1)
        );
        router.removeLiquidity(key, l1 + 1, 0, 0, block.timestamp);
        vm.expectRevert(GardenV4Router.ZeroLiquidity.selector);
        router.removeLiquidity(key, 0, 0, 0, block.timestamp);
        vm.expectRevert(GardenV4Router.Expired.selector);
        router.removeLiquidity(key, l1, 0, 0, block.timestamp - 1);
        // The minimum protects: half gives slightly less than 50,000,000 ZETA.
        vm.expectRevert(
            abi.encodeWithSelector(
                GardenV4Router.TooLittleReceived.selector, 50_000_000 ether, 49999999999999999999999282
            )
        );
        router.removeLiquidity(key, l1 / 2, 50_000_000 ether, 0, block.timestamp);
        vm.stopPrank();
    }

    // ---------------------------------------------------------------- router: swap and quote

    function test_Swap_Errors() public {
        vm.startPrank(t2);
        pollen.approve(address(router), 20 ether);
        // No pool yet: the PoolManager's error comes back unchanged.
        vm.expectRevert(IPoolManager.PoolNotInitialized.selector);
        router.swapExactIn(key, false, 20 ether, 0, block.timestamp);
        vm.stopPrank();

        _create();
        vm.warp(T0 + 30);
        vm.startPrank(t2);
        vm.expectRevert(GardenV4Router.Expired.selector);
        router.swapExactIn(key, false, 20 ether, 0, block.timestamp - 1);
        vm.expectRevert(GardenV4Router.ZeroAmount.selector);
        router.swapExactIn(key, false, 0, 0, block.timestamp);
        vm.expectRevert(
            abi.encodeWithSelector(
                GardenV4Router.TooLittleReceived.selector, 10_000_000 ether, 9499805424581662850575173
            )
        );
        router.swapExactIn(key, false, 20 ether, 10_000_000 ether, block.timestamp);
        vm.stopPrank();
    }

    function test_Quote_MatchesSwapAndChangesNothing() public {
        vm.expectRevert(IPoolManager.PoolNotInitialized.selector);
        router.quoteExactIn(key, false, 20 ether);

        _create();
        vm.warp(T0 + 30);
        (uint160 before,,) = router.poolState(key);
        uint256 quoted = router.quoteExactIn(key, false, 20 ether);
        (uint160 afterQuote,,) = router.poolState(key);
        assertEq(afterQuote, before);
        assertEq(quoted, _swap(t2, false, 20 ether));

        vm.warp(T0 + 700);
        quoted = router.quoteExactIn(key, true, 1_000_000 ether);
        assertEq(quoted, _swap(t2, true, 1_000_000 ether));
    }

    function test_UnlockCallback_OnlyPoolManager() public {
        vm.expectRevert(GardenV4Router.NotPoolManager.selector);
        router.unlockCallback("");
    }

    // ---------------------------------------------------------------- fuzz

    function testFuzz_FeeNeverRisesAndStaysInRange(uint256 a, uint256 b) public view {
        a = bound(a, 0, 10_000);
        b = bound(b, a, 10_000);
        uint24 fa = hook.feeAt(a);
        assertGe(fa, hook.feeAt(b));
        assertLe(fa, 500_000);
        assertGe(hook.feeAt(b), 3_000);
    }

    /// @dev Buy, then sell right away: never more POLLEN comes out than went in.
    function testFuzz_RoundTripNeverProfits(uint256 amountIn, uint256 elapsed) public {
        _create();
        amountIn = bound(amountIn, 1e6, 700 ether);
        vm.warp(T0 + bound(elapsed, 0, 2_000));
        uint256 got = _swap(t2, false, amountIn);
        uint256 back = _swap(t2, true, got);
        assertLe(back, amountIn);
    }

    /// @dev After any swaps every LP can remove all its liquidity, and only dust stays at the PoolManager.
    function testFuzz_EveryoneCanExit(uint256 buy, uint256 sellPart, uint256 elapsed) public {
        uint128 l1 = _create();
        vm.prank(t1);
        zeta.transfer(t3, 10_000_000 ether);
        vm.warp(T0 + 600);
        uint128 l3 = _add(t3, 10_000_000 ether, 10 ether);
        vm.warp(T0 + 600 + bound(elapsed, 0, 1_000));
        uint256 got = _swap(t2, false, bound(buy, 1e6, 800 ether));
        _swap(t2, true, bound(sellPart, 1, got));

        _remove(t3, l3);
        _remove(t1, l1);
        assertEq(_liquidity(t1) + _liquidity(t3), 0);
        assertLt(zeta.balanceOf(address(manager)), 1e6);
        assertLt(pollen.balanceOf(address(manager)), 1e6);
    }
}

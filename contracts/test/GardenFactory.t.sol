// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Pollen} from "../src/Pollen.sol";
import {Nectar} from "../src/Nectar.sol";
import {GardenFactory} from "../src/GardenFactory.sol";
import {GardenPair} from "../src/GardenPair.sol";

contract GardenFactoryTest is Test {
    // The factory's and the pool's events, declared here too so the test can expect them.
    event PoolCreated(address indexed token0, address indexed token1, address pool, uint256 poolCount);
    event ProtocolFeeDivisorChanged(uint8 oldDivisor, uint8 newDivisor);
    event Swapped(
        address indexed trader, address indexed tokenIn, uint256 amountIn, uint256 amountOut, uint256 protocolFee
    );
    event ProtocolFeesCollected(address indexed to, uint256 amount0, uint256 amount1);

    Pollen pollen;
    Nectar nectar;
    GardenFactory factory;

    address operator = makeAddr("operator"); // factory owner and POLLEN holder
    address lp = makeAddr("lp"); // NECTAR deployer, opens the pool and provides liquidity
    address trader = makeAddr("trader"); // trader

    // The planned first pool: 1000 POLLEN and 1000 NECTAR, i.e. 1 NECTAR = 1 POLLEN.
    uint256 constant SEED = 1000 ether;
    uint256 constant TRADER_POLLEN = 860.4 ether;

    function setUp() public {
        vm.startPrank(operator);
        pollen = new Pollen();
        factory = new GardenFactory();
        pollen.transfer(lp, 2000 ether);
        pollen.transfer(trader, TRADER_POLLEN);
        vm.stopPrank();

        vm.prank(lp);
        nectar = new Nectar();
    }

    // Helper: lp opens the pool and funds it with the planned amounts.
    function _openPool() internal returns (GardenPair pool) {
        vm.startPrank(lp);
        pool = GardenPair(factory.createPool(address(pollen), address(nectar)));
        pollen.approve(address(pool), SEED);
        nectar.approve(address(pool), SEED);
        // Both amounts are equal, so it does not matter which token is token0.
        pool.addLiquidity(SEED, SEED, SEED, SEED);
        vm.stopPrank();

        vm.startPrank(trader);
        pollen.approve(address(pool), type(uint256).max);
        nectar.approve(address(pool), type(uint256).max);
        vm.stopPrank();
    }

    // Helper: the trader swaps `amountIn` and returns how much it received.
    function _swap(GardenPair pool, IERC20 tokenIn, uint256 amountIn) internal returns (uint256) {
        vm.prank(trader);
        return pool.swap(tokenIn, amountIn, 0);
    }

    function _setDivisor(uint8 divisor) internal {
        vm.prank(operator);
        factory.setProtocolFeeDivisor(divisor);
    }

    // The pool's reserves and accrued protocol fees in POLLEN/NECTAR order (whatever the address order is).
    function _state(GardenPair pool)
        internal
        view
        returns (uint256 reservePollen, uint256 reserveNectar, uint256 feesPollen, uint256 feesNectar)
    {
        (uint256 r0, uint256 r1) = pool.getReserves();
        bool pollenIs0 = address(pool.token0()) == address(pollen);
        (reservePollen, reserveNectar) = pollenIs0 ? (r0, r1) : (r1, r0);
        (feesPollen, feesNectar) =
            pollenIs0 ? (pool.protocolFees0(), pool.protocolFees1()) : (pool.protocolFees1(), pool.protocolFees0());
    }

    // --- Initial state ---

    function test_Constructor() public view {
        assertEq(factory.owner(), operator);
        assertEq(factory.protocolFeeDivisor(), 0);
        assertEq(factory.allPoolsLength(), 0);
    }

    function test_Gem() public view {
        assertEq(nectar.name(), "Nectar");
        assertEq(nectar.symbol(), "NECTAR");
        assertEq(nectar.totalSupply(), 1_000_000 ether);
        assertEq(nectar.balanceOf(lp), 1_000_000 ether);
    }

    // --- Opening a pool ---

    function test_AnyoneCanCreatePool() public {
        (address token0, address token1) =
            address(pollen) < address(nectar) ? (address(pollen), address(nectar)) : (address(nectar), address(pollen));

        // The trader opens it, not the owner: no permission needed.
        vm.expectEmit(true, true, false, false, address(factory));
        emit PoolCreated(token0, token1, address(0), 1);
        vm.prank(trader);
        address created = factory.createPool(address(pollen), address(nectar));

        GardenPair pool = GardenPair(created);
        assertEq(factory.getPool(address(pollen), address(nectar)), created);
        assertEq(factory.getPool(address(nectar), address(pollen)), created);
        assertEq(factory.allPools(0), created);
        assertEq(factory.allPoolsLength(), 1);
        assertEq(pool.factory(), address(factory));
        assertEq(address(pool.token0()), token0);
        assertEq(address(pool.token1()), token1);
        assertEq(pool.name(), "Tesseract Garden LP");
        assertEq(pool.symbol(), "TGLP");
        assertEq(pool.totalSupply(), 0);
    }

    function test_PoolAddressIsPredictable() public {
        (address token0, address token1) =
            address(pollen) < address(nectar) ? (address(pollen), address(nectar)) : (address(nectar), address(pollen));
        bytes32 salt = keccak256(abi.encode(token0, token1));
        bytes32 initCodeHash =
            keccak256(abi.encodePacked(type(GardenPair).creationCode, abi.encode(token0, token1)));
        address predicted = vm.computeCreate2Address(salt, initCodeHash, address(factory));

        // The address is known before creation, and the token order does not matter.
        vm.prank(lp);
        assertEq(factory.createPool(address(nectar), address(pollen)), predicted);
    }

    function test_RevertWhen_PoolExists() public {
        vm.prank(lp);
        address created = factory.createPool(address(pollen), address(nectar));

        vm.expectRevert(abi.encodeWithSelector(GardenFactory.PoolExists.selector, created));
        factory.createPool(address(pollen), address(nectar));
        vm.expectRevert(abi.encodeWithSelector(GardenFactory.PoolExists.selector, created));
        factory.createPool(address(nectar), address(pollen));
    }

    function test_RevertWhen_IdenticalTokens() public {
        vm.expectRevert(GardenFactory.IdenticalTokens.selector);
        factory.createPool(address(pollen), address(pollen));
    }

    function test_RevertWhen_ZeroAddress() public {
        vm.expectRevert(GardenFactory.ZeroAddress.selector);
        factory.createPool(address(pollen), address(0));
        vm.expectRevert(GardenFactory.ZeroAddress.selector);
        factory.createPool(address(0), address(pollen));
    }

    function test_CopycatGemGetsItsOwnPool() public {
        vm.prank(lp);
        address original = factory.createPool(address(pollen), address(nectar));

        // Same code, same name and symbol, but a different address: to the factory this is another token.
        vm.prank(trader);
        Nectar copycat = new Nectar();
        assertEq(copycat.name(), nectar.name());
        assertEq(copycat.symbol(), nectar.symbol());
        assertTrue(address(copycat) != address(nectar));

        vm.prank(trader);
        address copy = factory.createPool(address(pollen), address(copycat));
        assertTrue(copy != original);
        assertEq(factory.allPoolsLength(), 2);
    }

    // --- Setting the protocol fee ---

    function test_SetProtocolFeeDivisor() public {
        vm.expectEmit(address(factory));
        emit ProtocolFeeDivisorChanged(0, 4);
        _setDivisor(4);
        assertEq(factory.protocolFeeDivisor(), 4);

        _setDivisor(10);
        assertEq(factory.protocolFeeDivisor(), 10);

        // It can be switched off too.
        _setDivisor(0);
        assertEq(factory.protocolFeeDivisor(), 0);
    }

    function test_RevertWhen_NonOwnerSetsProtocolFee() public {
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, lp));
        vm.prank(lp);
        factory.setProtocolFeeDivisor(4);
    }

    function test_RevertWhen_ProtocolFeeDivisorOutOfRange() public {
        uint8[4] memory wrong = [1, 3, 11, 255];
        for (uint256 i = 0; i < wrong.length; i++) {
            vm.expectRevert(
                abi.encodeWithSelector(GardenFactory.InvalidProtocolFeeDivisor.selector, wrong[i])
            );
            vm.prank(operator);
            factory.setProtocolFeeDivisor(wrong[i]);
        }
    }

    // --- The planned round ---

    function test_PlannedRound() public {
        GardenPair pool = _openPool();
        uint256 lpShares = pool.balanceOf(lp);
        // √(1000e18 · 1000e18) = 1000e18, of which 1000 units stay locked.
        assertEq(lpShares, 1000 ether - 1000);

        // 1–2. Without protocol fee: there and back.
        assertEq(_swap(pool, pollen, 100 ether), 90_661_089_388_014_913_158);
        assertEq(_swap(pool, nectar, 90_661_089_388_014_913_158), 99_455_066_845_952_190_870);

        // 3. The operator switches it on: 1/4 of the swap fee.
        _setDivisor(4);

        // 4. 100 POLLEN → NECTAR: of the 0.3 POLLEN fee, 0.075 POLLEN goes to the protocol.
        vm.expectEmit(address(pool));
        emit Swapped(trader, address(pollen), 100 ether, 90_616_186_446_950_694_574, 0.075 ether);
        assertEq(_swap(pool, pollen, 100 ether), 90_616_186_446_950_694_574);

        // 5. Back: of the 0.271849 NECTAR fee, 0.067962 NECTAR goes to the protocol.
        assertEq(_swap(pool, nectar, 90_616_186_446_950_694_574), 99_448_262_342_871_572_962);

        (uint256 reservePollen, uint256 reserveNectar, uint256 feesPollen, uint256 feesNectar) = _state(pool);
        assertEq(feesPollen, 0.075 ether);
        assertEq(feesNectar, 67_962_139_835_213_020);
        assertEq(reservePollen, 1_001_021_670_811_176_236_168);
        assertEq(reserveNectar, 999_932_037_860_164_786_980);
        assertEq(pollen.balanceOf(trader), 859_303_329_188_823_763_832);
        assertEq(nectar.balanceOf(trader), 0);

        // 6. The operator collects the protocol fee.
        vm.prank(operator);
        pool.collectProtocolFees(operator);
        assertEq(pollen.balanceOf(operator), 10_000_000 ether - 2000 ether - TRADER_POLLEN + 0.075 ether);
        assertEq(nectar.balanceOf(operator), 67_962_139_835_213_020);

        // 7. The LP withdraws everything.
        uint256 lpPollenBefore = pollen.balanceOf(lp);
        uint256 lpNectarBefore = nectar.balanceOf(lp);
        vm.prank(lp);
        pool.removeLiquidity(lpShares, 0, 0);
        assertEq(pollen.balanceOf(lp) - lpPollenBefore, 1_001_021_670_811_176_235_166);
        assertEq(nectar.balanceOf(lp) - lpNectarBefore, 999_932_037_860_164_785_980);
    }

    function test_SameRoundWithoutProtocolFee() public {
        GardenPair pool = _openPool();
        uint256 lpShares = pool.balanceOf(lp);

        _swap(pool, pollen, 100 ether);
        _swap(pool, nectar, 90_661_089_388_014_913_158);
        _swap(pool, pollen, 100 ether);
        // Without the fee, swap 5 gives 0.006778 POLLEN more: swap 4's protocol fee stayed in the reserves this time.
        assertEq(_swap(pool, nectar, 90_616_186_446_950_694_574), 99_455_040_010_712_381_915);

        // Without the protocol fee the LP keeps the whole fee: 1001.089893 POLLEN and (minus 1000 wei) 1000 NECTAR.
        uint256 lpPollenBefore = pollen.balanceOf(lp);
        uint256 lpNectarBefore = nectar.balanceOf(lp);
        vm.prank(lp);
        pool.removeLiquidity(lpShares, 0, 0);
        assertEq(pollen.balanceOf(lp) - lpPollenBefore, 1_001_089_893_143_335_426_213);
        assertEq(nectar.balanceOf(lp) - lpNectarBefore, 1000 ether - 1000);
    }

    // --- How the protocol fee works ---

    function test_SwapOutputIsTheSameWithProtocolFee() public {
        GardenPair pool = _openPool();
        uint256 quoteWithout = pool.quoteSwap(pollen, 100 ether);
        _setDivisor(4);
        uint256 quoteWith = pool.quoteSwap(pollen, 100 ether);
        assertEq(quoteWith, quoteWithout);
        assertEq(_swap(pool, pollen, 100 ether), quoteWithout);
    }

    function test_ProtocolFeeIsKeptOutsideReserves() public {
        GardenPair pool = _openPool();
        _setDivisor(5);
        _swap(pool, pollen, 100 ether);
        _swap(pool, nectar, 50 ether);

        (uint256 reservePollen, uint256 reserveNectar, uint256 feesPollen, uint256 feesNectar) = _state(pool);
        // A fifth of the 0.3 POLLEN fee and a fifth of the 0.15 NECTAR fee.
        assertEq(feesPollen, 0.06 ether);
        assertEq(feesNectar, 0.03 ether);
        // Pool balance = reserves + protocol fee; not a single wei is lost.
        assertEq(pollen.balanceOf(address(pool)), reservePollen + feesPollen);
        assertEq(nectar.balanceOf(address(pool)), reserveNectar + feesNectar);
    }

    function test_ProtocolFeeRoundsDownOnDust() public {
        GardenPair pool = _openPool();
        _setDivisor(4);
        // 1000 wei · 0.3% / 4 = 0.75 wei, which rounds down to 0.
        assertEq(pool.protocolFeeFor(1000), 0);
        _swap(pool, pollen, 1000);
        (,, uint256 feesPollen,) = _state(pool);
        assertEq(feesPollen, 0);
    }

    function test_RevertWhen_NonOwnerCollects() public {
        GardenPair pool = _openPool();
        _setDivisor(4);
        _swap(pool, pollen, 100 ether);

        // The LP cannot collect it either, even though the fee came out of its share.
        vm.expectRevert(abi.encodeWithSelector(GardenPair.NotFactoryOwner.selector, lp));
        vm.prank(lp);
        pool.collectProtocolFees(lp);
    }

    function test_RevertWhen_NothingToCollect() public {
        GardenPair pool = _openPool();
        _swap(pool, pollen, 100 ether); // without protocol fee

        vm.expectRevert(GardenPair.ZeroAmount.selector);
        vm.prank(operator);
        pool.collectProtocolFees(operator);
    }

    function test_NewOwnerCollectsAfterOwnershipTransfer() public {
        GardenPair pool = _openPool();
        _setDivisor(4);
        _swap(pool, pollen, 100 ether);

        // The operator role can be handed over (factories often move from the deployer to another wallet).
        address newOperator = makeAddr("newOperator");
        vm.prank(operator);
        factory.transferOwnership(newOperator);

        vm.expectRevert(abi.encodeWithSelector(GardenPair.NotFactoryOwner.selector, operator));
        vm.prank(operator);
        pool.collectProtocolFees(operator);

        bool pollenIs0 = address(pool.token0()) == address(pollen);
        vm.expectEmit(address(pool));
        emit ProtocolFeesCollected(newOperator, pollenIs0 ? 0.075 ether : 0, pollenIs0 ? 0 : 0.075 ether);
        vm.prank(newOperator);
        pool.collectProtocolFees(newOperator);
        assertEq(pollen.balanceOf(newOperator), 0.075 ether);
    }

    function test_LpWithdrawalLeavesProtocolFeesInPool() public {
        GardenPair pool = _openPool();
        _setDivisor(4);
        _swap(pool, pollen, 100 ether);

        uint256 lpShares = pool.balanceOf(lp);
        vm.prank(lp);
        pool.removeLiquidity(lpShares, 0, 0);

        // The LP has left, the protocol fee stayed, and the operator can still collect it later.
        (,, uint256 feesPollen,) = _state(pool);
        assertEq(feesPollen, 0.075 ether);
        vm.prank(operator);
        pool.collectProtocolFees(operator);
        (uint256 reservePollen,,,) = _state(pool);
        // Only the part belonging to the 1000 LP units locked at DEAD is left in the pool.
        assertEq(pollen.balanceOf(address(pool)), reservePollen);
    }

    function testFuzz_KNeverDecreases(uint256 amountIn, uint8 divisorSeed, bool pollenIn) public {
        GardenPair pool = _openPool();
        vm.prank(lp);
        nectar.transfer(trader, 800 ether);
        amountIn = bound(amountIn, 1e9, 800 ether);
        uint8 divisor = uint8(bound(divisorSeed, 3, 10));
        _setDivisor(divisor == 3 ? 0 : divisor);

        (uint256 r0, uint256 r1) = pool.getReserves();
        uint256 kBefore = r0 * r1;
        _swap(pool, pollenIn ? IERC20(address(pollen)) : IERC20(address(nectar)), amountIn);
        (r0, r1) = pool.getReserves();
        assertGe(r0 * r1, kBefore);
    }
}

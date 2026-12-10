// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {stdStorage, StdStorage} from "forge-std/StdStorage.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Errors} from "@openzeppelin/contracts/interfaces/draft-IERC6093.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Pollen} from "../src/Pollen.sol";
import {GardenFactory} from "../src/GardenFactory.sol";
import {GardenPair} from "../src/GardenPair.sol";
import {PoolRegistry} from "../src/PoolRegistry.sol";
import {BondingCurve} from "../src/BondingCurve.sol";
import {CurveToken} from "../src/CurveToken.sol";

contract BondingCurveTest is Test {
    using stdStorage for StdStorage;

    address constant DEAD = 0x000000000000000000000000000000000000dEaD;

    Pollen pollen;
    GardenFactory factory;
    PoolRegistry registry;
    BondingCurve curve;

    // Roles in the planned round: operator runs the platform, creator launches, buyer trades.
    address operator = makeAddr("operator");
    address creator = makeAddr("creator");
    address buyer = makeAddr("buyer");
    address buyer2 = makeAddr("buyer2");
    address outsider = makeAddr("outsider"); // holds no POLLEN

    uint256 constant START_POLLEN = 5_000 ether;

    function setUp() public {
        vm.startPrank(operator);
        pollen = new Pollen();
        factory = new GardenFactory();
        factory.setProtocolFeeDivisor(4);
        registry = new PoolRegistry(address(factory));
        curve = new BondingCurve(address(pollen), address(factory), address(registry));
        pollen.transfer(creator, START_POLLEN);
        pollen.transfer(buyer, START_POLLEN);
        pollen.transfer(buyer2, START_POLLEN);
        vm.stopPrank();
    }

    // ---------------------------------------------------------------- helpers

    function _params(string memory name, string memory symbol, uint256 firstBuy)
        internal
        pure
        returns (BondingCurve.LaunchParams memory p)
    {
        p.name = name;
        p.symbol = symbol;
        p.firstBuy = firstBuy;
        p.description = "Test token on the curve";
        p.image = "https://example.com/delta.png";
        p.website = "https://example.com";
        p.x = "https://x.com/example";
        p.telegram = "";
    }

    function _launch(address who, uint256 firstBuy) internal returns (address token) {
        return _launchAs(who, "Delta", "DELTA", firstBuy);
    }

    function _launchAs(address who, string memory name, string memory symbol, uint256 firstBuy)
        internal
        returns (address token)
    {
        vm.startPrank(who);
        pollen.approve(address(curve), firstBuy);
        token = curve.launch(_params(name, symbol, firstBuy));
        vm.stopPrank();
    }

    function _buy(address who, address token, uint256 pollenIn) internal returns (uint256 tokensOut) {
        vm.startPrank(who);
        pollen.approve(address(curve), pollenIn);
        tokensOut = curve.buy(token, pollenIn, 0);
        vm.stopPrank();
    }

    function _sell(address who, address token, uint256 amount) internal returns (uint256 pollenOut) {
        vm.startPrank(who);
        IERC20(token).approve(address(curve), amount);
        pollenOut = curve.sell(token, amount, 0);
        vm.stopPrank();
    }

    function _state(address token)
        internal
        view
        returns (uint256 x, uint256 r, BondingCurve.Status status, address pool)
    {
        (, x, r, status, pool) = curve.curves(token);
    }

    function _fill(address token) internal {
        _buy(buyer, token, 1_000 ether);
    }

    function _expectLaunchRevert(BondingCurve.LaunchParams memory p, bytes memory err) internal {
        vm.startPrank(creator);
        pollen.approve(address(curve), p.firstBuy);
        vm.expectRevert(err);
        curve.launch(p);
        vm.stopPrank();
    }

    // ---------------------------------------------------------------- the planned round, to the wei

    function test_PlannedRound() public {
        uint256 op0 = pollen.balanceOf(operator);
        address delta = _roundCurveSteps();
        address pool = _roundGraduate(delta);
        _roundPoolAndClaims(delta, pool);

        // Final state.
        (uint256 tokenReserve, uint256 pollenReserve) = _poolReserves(GardenPair(pool), delta);
        assertEq(tokenReserve, 205_080_882_653061224489795918);
        assertEq(pollenReserve, 497_569225064790976642);
        assertEq(pollen.balanceOf(address(curve)), 49.5 ether);
        assertEq(pollen.balanceOf(operator), op0 - 470_857267236610726914);
        assertEq(pollen.balanceOf(creator), START_POLLEN - 6_079664363644973064);
        assertEq(pollen.balanceOf(buyer), START_POLLEN - 70_132293464535276664);
    }

    /// @dev Steps 1–7: launch, buy, sell, changing the limit, a second launch, the filling buy.
    function _roundCurveSteps() internal returns (address delta) {
        // 1. The creator launches DELTA with a 10 POLLEN first buy.
        delta = _launch(creator, 10 ether);
        assertEq(IERC20(delta).balanceOf(creator), 47_165_316_817532158170557408);
        (uint256 x, uint256 r,,) = _state(delta);
        assertEq(r, 9.9 ether);
        assertEq(x, 1e27 - 47_165_316_817532158170557408);

        // 2. The buyer buys for 50 POLLEN.
        assertEq(_buy(buyer, delta, 50 ether), 181_824_660_052167147920421774);
        (, r,,) = _state(delta);
        assertEq(r, 59.4 ether);

        // 3. The buyer sells half.
        uint256 half = 90_912_330_026083573960210887;
        (uint256 quoteOut, uint256 quoteFee) = curve.quoteSell(delta, half);
        assertEq(quoteFee, 273605369699552525);
        assertEq(_sell(buyer, delta, half), 27_086931600255699978);
        assertEq(quoteOut, 27_086931600255699978);
        (, r,,) = _state(delta);
        assertEq(r, 32_039463030044747497);

        // 4–6. The operator raises the limit to 20%, the buyer launches EPSILON with 50 POLLEN, the operator sets 5% again.
        vm.prank(operator);
        curve.setMaxFirstBuy(2_000);
        address epsilon = _launchAs(buyer, "Epsilon", "EPSILON", 50 ether);
        assertEq(IERC20(epsilon).balanceOf(buyer), 198_396_793_587174348697394789);
        vm.prank(operator);
        curve.setMaxFirstBuy(500);

        // 7. The operator buys until the curve is full: it pays exactly the "until full" amount.
        uint256 toClose = 472_687411080762881317;
        (uint256 qTokens, uint256 qUsed, uint256 qFee) = curve.quoteBuy(delta, toClose);
        assertEq(qUsed, toClose);
        assertEq(qFee, 4_726874110807628814);
        assertEq(_buy(operator, delta, toClose), 576_208_067_442098553583517419);
        assertEq(qTokens, 576_208_067_442098553583517419);
        BondingCurve.Status st;
        (x, r, st,) = _state(delta);
        assertEq(r, 500 ether);
        assertEq(x, 285_714_285_714285714285714286);
        assertEq(uint8(st), uint8(BondingCurve.Status.Full));
    }

    /// @dev Step 8: the buyer graduates the curve.
    function _roundGraduate(address delta) internal returns (address pool) {
        vm.prank(buyer);
        pool = curve.graduate(delta);
        GardenPair pair = GardenPair(pool);
        (uint256 tokenReserve, uint256 pollenReserve) = _poolReserves(pair, delta);
        assertEq(tokenReserve, 204_081_632_653061224489795918);
        assertEq(pollenReserve, 500 ether);
        assertEq(IERC20(delta).balanceOf(DEAD), 81_632_653_061224489795918368);
        assertEq(pair.balanceOf(DEAD), 319_438_282499969956628881 + pair.MINIMUM_LIQUIDITY());
        assertEq(pair.totalSupply(), pair.balanceOf(DEAD));
        assertEq(IERC20(delta).balanceOf(address(curve)), 0);
        (PoolRegistry.Status listing, address requester,) = registry.listings(pool);
        assertEq(uint8(listing), uint8(PoolRegistry.Status.Pending));
        assertEq(requester, address(curve));
    }

    /// @dev Steps 9–11: listing, a swap in the pool, fee claims.
    function _roundPoolAndClaims(address delta, address pool) internal {
        GardenPair pair = GardenPair(pool);
        // 9. The operator approves the listing.
        vm.prank(operator);
        registry.approveListing(pool);

        // 10. The buyer swaps 1,000,000 DELTA in the pool.
        vm.startPrank(buyer);
        IERC20(delta).approve(pool, 1_000_000 ether);
        assertEq(pair.swap(IERC20(delta), 1_000_000 ether, 0), 2_430774935209023358);
        vm.stopPrank();
        uint256 deltaProtocolFee = address(pair.token0()) == delta ? pair.protocolFees0() : pair.protocolFees1();
        assertEq(deltaProtocolFee, 750 ether);

        // 11. Fee claims.
        assertEq(_claim(creator), 3_920335636355026936);
        assertEq(_claim(operator), 1_830143844152154403);
        assertEq(_claim(buyer), 0.35 ether);
    }

    function _poolReserves(GardenPair pair, address token)
        internal
        view
        returns (uint256 tokenReserve, uint256 pollenReserve)
    {
        (uint256 r0, uint256 r1) = pair.getReserves();
        return address(pair.token0()) == token ? (r0, r1) : (r1, r0);
    }

    function _claim(address who) internal returns (uint256) {
        vm.prank(who);
        return curve.claimFees();
    }

    // ---------------------------------------------------------------- launch

    function test_Launch_SupplyAtCurve() public {
        vm.prank(creator);
        vm.expectEmit(false, true, false, true, address(curve));
        emit BondingCurve.CurveLaunched(address(0), creator, 0);
        address token = curve.launch(_params("Delta", "DELTA", 0));

        CurveToken t = CurveToken(token);
        assertEq(t.name(), "Delta");
        assertEq(t.symbol(), "DELTA");
        assertEq(t.totalSupply(), 1e27);
        assertEq(t.balanceOf(address(curve)), 1e27);
        assertEq(t.curve(), address(curve));
        assertFalse(t.opened());

        (address c, uint256 x, uint256 r, BondingCurve.Status st, address pool) = curve.curves(token);
        assertEq(c, creator);
        assertEq(x, 1e27);
        assertEq(r, 0);
        assertEq(uint8(st), uint8(BondingCurve.Status.Active));
        assertEq(pool, address(0));
        assertEq(curve.tokenCount(), 1);
        assertEq(curve.allTokens(0), token);
    }

    function test_Launch_FirstBuyAtCap() public {
        // 5% = 50,000,000 tokens. 10.632642211589580010 POLLEN still fits, 1 wei more does not.
        address token = _launch(creator, 10_632642211589580010);
        assertEq(IERC20(token).balanceOf(creator), 49_999_999_999999999997624999);

        vm.startPrank(creator);
        pollen.approve(address(curve), 10_632642211589580011);
        vm.expectPartialRevert(BondingCurve.FirstBuyTooLarge.selector);
        curve.launch(_params("Delta", "DELTA", 10_632642211589580011));
        vm.stopPrank();
    }

    function test_Launch_FirstBuyCapTable() public {
        vm.startPrank(operator);
        curve.setMaxFirstBuy(2_000);
        vm.stopPrank();
        address token = _launch(creator, 50_505050505050505050);
        assertEq(IERC20(token).balanceOf(creator), 200_000_000 ether);

        // Without a limit the whole curve can be bought: the filling buy only collects the missing part.
        vm.prank(operator);
        curve.setMaxFirstBuy(10_000);
        uint256 before = pollen.balanceOf(creator);
        address full = _launch(creator, 600 ether);
        assertEq(before - pollen.balanceOf(creator), 505_050505050505050506);
        assertEq(IERC20(full).balanceOf(creator), 714_285_714_285714285714285714);
        (,, BondingCurve.Status st,) = _state(full);
        assertEq(uint8(st), uint8(BondingCurve.Status.Full));
    }

    function test_Launch_FirstBuyDisabled() public {
        vm.prank(operator);
        curve.setMaxFirstBuy(0);
        vm.startPrank(creator);
        pollen.approve(address(curve), 1);
        vm.expectPartialRevert(BondingCurve.FirstBuyTooLarge.selector);
        curve.launch(_params("Delta", "DELTA", 1));
        vm.stopPrank();
        // Launching without a first buy still works.
        _launch(creator, 0);
    }

    function test_SetMaxFirstBuy_OnlyOwner() public {
        vm.prank(creator);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, creator));
        curve.setMaxFirstBuy(2_000);

        vm.prank(operator);
        vm.expectRevert(abi.encodeWithSelector(BondingCurve.InvalidBps.selector, 10_001));
        curve.setMaxFirstBuy(10_001);

        vm.expectEmit(address(curve));
        emit BondingCurve.MaxFirstBuyChanged(500, 2_000);
        vm.prank(operator);
        curve.setMaxFirstBuy(2_000);
        assertEq(curve.maxFirstBuyBps(), 2_000);
    }

    function test_Launch_InvalidParams() public {
        bytes memory nameErr = abi.encodeWithSelector(BondingCurve.InvalidName.selector);
        bytes memory symErr = abi.encodeWithSelector(BondingCurve.InvalidSymbol.selector);
        bytes memory metaErr = abi.encodeWithSelector(BondingCurve.MetadataTooLong.selector);

        _expectLaunchRevert(_params("", "DELTA", 0), nameErr);
        _expectLaunchRevert(_params("123456789012345678901234567890123", "DELTA", 0), nameErr);
        _expectLaunchRevert(_params("Delta", "D", 0), symErr);
        _expectLaunchRevert(_params("Delta", "DELTA1234567", 0), symErr);
        _expectLaunchRevert(_params("Delta", "Delta", 0), symErr);

        BondingCurve.LaunchParams memory p = _params("Delta", "DELTA", 0);
        p.description = string(new bytes(501));
        _expectLaunchRevert(p, metaErr);
        p = _params("Delta", "DELTA", 0);
        p.telegram = string(new bytes(201));
        _expectLaunchRevert(p, metaErr);
    }

    function test_Launch_FirstBuyUnpaidFailsBeforeTokenDeployment() public {
        // The first buy's allowance and balance are checked before the token is deployed, so an unpaid first
        // buy costs little gas. Same errors as POLLEN's own, so the frontend's hints still apply.
        BondingCurve.LaunchParams memory p = _params("Delta", "DELTA", 10 ether);
        uint256 used = _failingLaunchGas(creator, p);
        assertLt(used, 200_000); // deploying the token first would cost more than a million

        vm.prank(outsider);
        pollen.approve(address(curve), 10 ether);
        _failingLaunchGas(outsider, p);
    }

    /// @dev Launches as `who`, expects a revert with POLLEN's allowance or balance error, returns the gas used.
    function _failingLaunchGas(address who, BondingCurve.LaunchParams memory p) internal returns (uint256 used) {
        uint256 allowance = pollen.allowance(who, address(curve));
        bytes memory expected = allowance < p.firstBuy
            ? abi.encodeWithSelector(IERC20Errors.ERC20InsufficientAllowance.selector, address(curve), allowance, p.firstBuy)
            : abi.encodeWithSelector(
                IERC20Errors.ERC20InsufficientBalance.selector, who, pollen.balanceOf(who), p.firstBuy
            );
        vm.prank(who);
        uint256 before = gasleft();
        (bool ok, bytes memory err) = address(curve).call(abi.encodeCall(BondingCurve.launch, (p)));
        used = before - gasleft();
        assertFalse(ok);
        assertEq(err, expected);
    }

    // ---------------------------------------------------------------- buy and sell

    function test_Buy_FeeSplit() public {
        address token = _launch(creator, 0);
        (uint256 quoted, uint256 used, uint256 fee) = curve.quoteBuy(token, 100 ether);
        assertEq(used, 100 ether);
        assertEq(fee, 1 ether);

        vm.startPrank(buyer);
        pollen.approve(address(curve), 100 ether);
        vm.expectEmit(address(curve));
        emit BondingCurve.Trade(token, buyer, true, 100 ether, quoted, 1 ether, 1e27 - quoted, 99 ether);
        uint256 got = curve.buy(token, 100 ether, quoted);
        vm.stopPrank();

        assertEq(got, quoted);
        assertEq(got, 1e27 - _ceilDiv(2e47, 299 ether));
        assertEq(curve.fees(creator), 0.7 ether);
        assertEq(curve.fees(operator), 0.3 ether);
        assertEq(pollen.balanceOf(address(curve)), 100 ether);
    }

    function _ceilDiv(uint256 a, uint256 b) internal pure returns (uint256) {
        return (a + b - 1) / b;
    }

    function test_Buy_Slippage() public {
        address token = _launch(creator, 0);
        (uint256 quoted,,) = curve.quoteBuy(token, 10 ether);
        vm.startPrank(buyer);
        pollen.approve(address(curve), 10 ether);
        vm.expectRevert(abi.encodeWithSelector(BondingCurve.AmountBelowMinimum.selector, quoted + 1, quoted));
        curve.buy(token, 10 ether, quoted + 1);
        vm.stopPrank();
    }

    function test_Sell_Slippage() public {
        address token = _launch(creator, 0);
        uint256 got = _buy(buyer, token, 10 ether);
        (uint256 quoted,) = curve.quoteSell(token, got);
        vm.startPrank(buyer);
        IERC20(token).approve(address(curve), got);
        vm.expectRevert(abi.encodeWithSelector(BondingCurve.AmountBelowMinimum.selector, quoted + 1, quoted));
        curve.sell(token, got, quoted + 1);
        vm.stopPrank();
    }

    function test_SellAllBack_ReserveZero() public {
        address token = _launch(creator, 0);
        uint256 a = _buy(buyer, token, 123 ether);
        uint256 b = _buy(buyer2, token, 45 ether);
        _sell(buyer, token, a);
        _sell(buyer2, token, b);
        (uint256 x, uint256 r,,) = _state(token);
        assertEq(r, 0);
        assertEq(x, 1e27);
        assertEq(pollen.balanceOf(address(curve)), curve.fees(creator) + curve.fees(operator));
    }

    function test_Trade_Errors() public {
        address token = _launch(creator, 0);
        vm.startPrank(buyer);
        vm.expectRevert(abi.encodeWithSelector(BondingCurve.ZeroAmount.selector));
        curve.buy(token, 0, 0);
        vm.expectRevert(abi.encodeWithSelector(BondingCurve.ZeroAmount.selector));
        curve.sell(token, 0, 0);
        vm.expectRevert(abi.encodeWithSelector(BondingCurve.UnknownToken.selector, address(pollen)));
        curve.buy(address(pollen), 1 ether, 0);
        vm.expectRevert(abi.encodeWithSelector(BondingCurve.UnknownToken.selector, address(pollen)));
        curve.sell(address(pollen), 1 ether, 0);
        vm.stopPrank();
    }

    // ---------------------------------------------------------------- fuzz

    /// @dev After any sequence of buys and sells: x · y ≥ k, R ≤ 500 POLLEN, the curve's POLLEN = R + fees,
    ///      the curve's tokens = x.
    function testFuzz_CurveStaysSolvent(uint256[8] memory amounts, uint8 sellMask) public {
        address token = _launch(creator, 0);
        for (uint256 i; i < 8; ++i) {
            (,, BondingCurve.Status st,) = _state(token);
            if (st != BondingCurve.Status.Active) break;
            address who = i % 2 == 0 ? buyer : buyer2;
            uint256 bal = IERC20(token).balanceOf(who);
            if ((sellMask >> i) & 1 == 1 && bal != 0) {
                _sell(who, token, bound(amounts[i], 1, bal));
            } else {
                _buy(who, token, bound(amounts[i], 1, 200 ether));
            }
            _checkInvariants(token);
        }
    }

    /// @dev Buy, then sell all of it back: never more comes back than went in.
    function testFuzz_RoundTripNeverProfits(uint256 pollenIn, uint256 preBuy) public {
        address token = _launch(creator, 0);
        preBuy = bound(preBuy, 0, 400 ether);
        if (preBuy != 0) _buy(buyer2, token, preBuy);
        pollenIn = bound(pollenIn, 1, 100 ether);
        uint256 got = _buy(buyer, token, pollenIn);
        (,, BondingCurve.Status st,) = _state(token);
        vm.assume(st == BondingCurve.Status.Active);
        uint256 back = _sell(buyer, token, got);
        assertLe(back, pollenIn);
        _checkInvariants(token);
    }

    function _checkInvariants(address token) internal view {
        (uint256 x, uint256 r,,) = _state(token);
        assertGe(x * (200 ether + r), curve.K());
        assertLe(r, 500 ether);
        assertEq(pollen.balanceOf(address(curve)), r + curve.fees(creator) + curve.fees(operator));
        assertEq(IERC20(token).balanceOf(address(curve)), x);
    }

    // ---------------------------------------------------------------- the filling buy

    function test_ClosingBuy_PullsOnlyMissing() public {
        address token = _launch(creator, 0);
        uint256 before = pollen.balanceOf(buyer);
        uint256 got = _buy(buyer, token, 1_000 ether);
        assertEq(before - pollen.balanceOf(buyer), 505_050505050505050506);
        assertEq(got, 714_285_714_285714285714285714);
        (, uint256 r, BondingCurve.Status st,) = _state(token);
        assertEq(r, 500 ether);
        assertEq(uint8(st), uint8(BondingCurve.Status.Full));
        assertEq(curve.fees(creator) + curve.fees(operator), 5_050505050505050506);

        bytes memory err =
            abi.encodeWithSelector(BondingCurve.CurveNotActive.selector, token, BondingCurve.Status.Full);
        vm.startPrank(buyer);
        vm.expectRevert(err);
        curve.buy(token, 1 ether, 0);
        IERC20(token).approve(address(curve), 1 ether);
        vm.expectRevert(err);
        curve.sell(token, 1 ether, 0);
        vm.expectRevert(err);
        curve.quoteBuy(token, 1 ether);
        vm.stopPrank();
    }

    function test_ClosingBuy_EdgeAmounts() public {
        // 1 wei below the filling amount, the rounded-down fee makes the net exactly 500 POLLEN: it still fills up.
        address a = _launch(creator, 0);
        _buy(buyer, a, 505_050505050505050505);
        (, uint256 r, BondingCurve.Status st,) = _state(a);
        assertEq(r, 500 ether);
        assertEq(uint8(st), uint8(BondingCurve.Status.Full));

        // 2 wei below, 1 wei is missing: the curve stays open.
        address b = _launchAs(creator, "Beta", "BETA", 0);
        _buy(buyer, b, 505_050505050505050504);
        (, r, st,) = _state(b);
        assertEq(r, 500 ether - 1);
        assertEq(uint8(st), uint8(BondingCurve.Status.Active));
    }

    // ---------------------------------------------------------------- graduation

    function test_Graduate_ByAnyone() public {
        address token = _launch(creator, 0);
        _fill(token);
        (uint256 x,,,) = _state(token);
        uint256 poolTokens = x * 500 / 700;

        address stranger = makeAddr("stranger");
        vm.expectEmit(true, false, true, false, address(curve));
        emit BondingCurve.Graduated(token, address(0), stranger, poolTokens, x - poolTokens, 0);
        vm.prank(stranger);
        address pool = curve.graduate(token);

        GardenPair pair = GardenPair(pool);
        (uint256 tokenReserve, uint256 pollenReserve) = _poolReserves(pair, token);
        assertEq(tokenReserve, poolTokens);
        assertEq(pollenReserve, 500 ether);
        assertEq(IERC20(token).balanceOf(DEAD), x - poolTokens);
        assertEq(pair.balanceOf(DEAD), pair.totalSupply());
        assertEq(IERC20(token).balanceOf(address(curve)), 0);
        assertEq(pair.balanceOf(address(curve)), 0);
        assertEq(pollen.balanceOf(address(curve)), curve.fees(creator) + curve.fees(operator));
        assertTrue(CurveToken(token).opened());

        (uint256 x2, uint256 r2, BondingCurve.Status st, address p2) = _state(token);
        assertEq(x2, 0);
        assertEq(r2, 0);
        assertEq(uint8(st), uint8(BondingCurve.Status.Graduated));
        assertEq(p2, pool);
        assertEq(factory.getPool(token, address(pollen)), pool);
    }

    function test_Graduate_PreCreatedEmptyPool() public {
        address token = _launch(creator, 0);
        address pre = factory.createPool(token, address(pollen));
        _fill(token);
        assertEq(curve.graduate(token), pre);
        (uint256 tokenReserve, uint256 pollenReserve) = _poolReserves(GardenPair(pre), token);
        assertEq(pollenReserve, 500 ether);
        assertGt(tokenReserve, 0);
    }

    function test_Graduate_PoolDecidedByOperator() public {
        // The operator already listed the pre-created pool: the listing request would revert, graduation does not.
        address token = _launch(creator, 0);
        address pre = factory.createPool(token, address(pollen));
        vm.prank(operator);
        registry.approveListing(pre);
        _fill(token);
        assertEq(curve.graduate(token), pre);
        (PoolRegistry.Status listing,,) = registry.listings(pre);
        assertEq(uint8(listing), uint8(PoolRegistry.Status.Listed));
        assertEq(GardenPair(pre).balanceOf(address(curve)), 0);
    }

    function test_Graduate_PoolNotEmpty() public {
        address token = _launch(creator, 0);
        address pre = factory.createPool(token, address(pollen));
        // The token rule makes a real deposit impossible, so we write the storage directly.
        stdstore.target(pre).sig("totalSupply()").checked_write(uint256(1));
        _fill(token);
        vm.expectRevert(abi.encodeWithSelector(BondingCurve.PoolNotEmpty.selector, pre));
        curve.graduate(token);
    }

    function test_Graduate_Errors() public {
        address token = _launch(creator, 0);
        vm.expectRevert(
            abi.encodeWithSelector(BondingCurve.CurveNotFull.selector, token, BondingCurve.Status.Active)
        );
        curve.graduate(token);
        vm.expectRevert(abi.encodeWithSelector(BondingCurve.UnknownToken.selector, address(pollen)));
        curve.graduate(address(pollen));

        _fill(token);
        curve.graduate(token);
        vm.expectRevert(
            abi.encodeWithSelector(
                BondingCurve.CurveNotFull.selector, token, BondingCurve.Status.Graduated
            )
        );
        curve.graduate(token);
        vm.expectRevert(
            abi.encodeWithSelector(
                BondingCurve.CurveNotActive.selector, token, BondingCurve.Status.Graduated
            )
        );
        curve.buy(token, 1 ether, 0);
    }

    // ---------------------------------------------------------------- transfer rule

    function test_Transfer_Rules() public {
        address token = _launch(creator, 10 ether);
        IERC20 t = IERC20(token);
        bytes memory blocked =
            abi.encodeWithSelector(CurveToken.TransferToContractBlocked.selector, address(factory));

        vm.startPrank(creator);
        assertTrue(t.transfer(buyer, 1 ether)); // wallet to wallet
        vm.expectRevert(blocked);
        t.transfer(address(factory), 1 ether); // not to a contract
        assertTrue(t.transfer(address(curve), 1 ether)); // to the curve, yes (it stays stuck there and does not count towards the reserve)
        vm.stopPrank();
        (uint256 x,,,) = _state(token);
        assertEq(t.balanceOf(address(curve)), x + 1 ether);

        // transferFrom behaves the same: the recipient matters, not the caller.
        vm.prank(creator);
        t.approve(buyer, 1 ether);
        vm.prank(buyer);
        vm.expectRevert(blocked);
        t.transferFrom(creator, address(factory), 1 ether);
    }

    function test_Transfer_To7702Account() public {
        address token = _launch(creator, 10 ether);
        address smart = makeAddr("smart");
        vm.etch(smart, abi.encodePacked(hex"ef0100", address(factory)));
        assertEq(smart.code.length, 23);

        vm.prank(creator);
        assertTrue(IERC20(token).transfer(smart, 1 ether));
        // A 7702 account can buy from the curve too.
        vm.prank(operator);
        pollen.transfer(smart, 10 ether);
        assertGt(_buy(smart, token, 10 ether), 0);

        // 23-byte code that does not start with 0xef0100: a plain contract, blocked.
        address other = makeAddr("other");
        vm.etch(other, abi.encodePacked(hex"600100", address(factory)));
        vm.prank(creator);
        vm.expectRevert(abi.encodeWithSelector(CurveToken.TransferToContractBlocked.selector, other));
        IERC20(token).transfer(other, 1 ether);
    }

    function test_Transfer_ContractCannotBuyBeforeGraduation() public {
        address token = _launch(creator, 0);
        vm.prank(operator);
        pollen.transfer(address(this), 10 ether);
        pollen.approve(address(curve), 10 ether);
        vm.expectRevert(
            abi.encodeWithSelector(CurveToken.TransferToContractBlocked.selector, address(this))
        );
        curve.buy(token, 10 ether, 0);
    }

    function test_AddLiquidityBeforeGraduation_Reverts() public {
        address token = _launch(creator, 10 ether);
        address pool = factory.createPool(token, address(pollen));
        GardenPair pair = GardenPair(pool);
        vm.startPrank(creator);
        IERC20(token).approve(pool, 1_000_000 ether);
        pollen.approve(pool, 1 ether);
        (uint256 a0, uint256 a1) = address(pair.token0()) == token
            ? (uint256(1_000_000 ether), uint256(1 ether))
            : (uint256(1 ether), uint256(1_000_000 ether));
        vm.expectRevert(abi.encodeWithSelector(CurveToken.TransferToContractBlocked.selector, pool));
        pair.addLiquidity(a0, a1, 0, 0);
        vm.stopPrank();
    }

    function test_Transfer_AfterGraduation_ToContract() public {
        address token = _launch(creator, 10 ether);
        _fill(token);
        curve.graduate(token);
        vm.prank(creator);
        assertTrue(IERC20(token).transfer(address(factory), 1 ether));
    }

    function test_Open_OnlyCurve() public {
        address token = _launch(creator, 0);
        vm.prank(creator);
        vm.expectRevert(abi.encodeWithSelector(CurveToken.NotCurve.selector, creator));
        CurveToken(token).open();
    }

    // ---------------------------------------------------------------- fee claims

    function test_ClaimFees() public {
        address a = _launch(creator, 10 ether); // fee 0.1
        address b = _launchAs(buyer2, "Beta", "BETA", 0);
        _buy(buyer, a, 40 ether); // fee 0.4
        _buy(buyer, b, 20 ether); // fee 0.2

        assertEq(curve.fees(creator), 0.35 ether);
        assertEq(curve.fees(buyer2), 0.14 ether);
        assertEq(curve.fees(operator), 0.21 ether);

        uint256 before = pollen.balanceOf(operator);
        vm.expectEmit(address(curve));
        emit BondingCurve.FeesClaimed(operator, 0.21 ether);
        assertEq(_claim(operator), 0.21 ether);
        assertEq(pollen.balanceOf(operator) - before, 0.21 ether);
        assertEq(curve.fees(operator), 0);

        vm.prank(operator);
        vm.expectRevert(abi.encodeWithSelector(BondingCurve.NothingToClaim.selector));
        curve.claimFees();
        vm.prank(buyer);
        vm.expectRevert(abi.encodeWithSelector(BondingCurve.NothingToClaim.selector));
        curve.claimFees();
    }
}

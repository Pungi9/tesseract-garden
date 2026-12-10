// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test, console2} from "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Errors} from "@openzeppelin/contracts/interfaces/draft-IERC6093.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {Pollen} from "../src/Pollen.sol";
import {GardenFactory} from "../src/GardenFactory.sol";
import {GardenPair} from "../src/GardenPair.sol";
import {PoolRegistry} from "../src/PoolRegistry.sol";
import {TokenLauncher} from "../src/TokenLauncher.sol";
import {LaunchToken} from "../src/LaunchToken.sol";

/// @notice USDC look-alike with 6 decimals.
contract MockUSDC is ERC20 {
    constructor() ERC20("USDC", "USDC") {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

/// @notice Fee-on-transfer token: 1% of every transfer is burned. The launcher must reject it.
contract FeeToken is ERC20 {
    constructor() ERC20("Fee Token", "FEE") {
        _mint(msg.sender, 1_000_000 ether);
    }

    function _update(address from, address to, uint256 value) internal override {
        if (from != address(0) && to != address(0)) {
            uint256 fee = value / 100;
            super._update(from, address(0), fee);
            value -= fee;
        }
        super._update(from, to, value);
    }
}

contract TokenLauncherTest is Test {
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
    event LaunchMetadata(
        uint256 indexed id, string description, string image, string website, string x, string telegram
    );
    event FeesClaimed(
        uint256 indexed id, address indexed creator, uint256 lpAmount, uint256 tokenAmount, uint256 quoteAmount
    );
    event LpReleased(uint256 indexed id, address indexed creator, uint256 lpAmount);

    address constant DEAD = 0x000000000000000000000000000000000000dEaD;

    Pollen pollen;
    MockUSDC usdc;
    GardenFactory factory;
    PoolRegistry registry;
    TokenLauncher launcher;

    address operator = makeAddr("operator"); // owner of the factory and the registry
    address creator = makeAddr("creator"); // creator
    address buyer = makeAddr("buyer"); // buyer

    function setUp() public {
        vm.startPrank(operator);
        pollen = new Pollen();
        factory = new GardenFactory();
        factory.setProtocolFeeDivisor(4); // as on chain
        registry = new PoolRegistry(address(factory));
        launcher = new TokenLauncher(address(factory), address(registry));
        pollen.transfer(creator, 5_000 ether);
        pollen.transfer(buyer, 5_000 ether);
        vm.stopPrank();
        usdc = new MockUSDC();
        usdc.mint(operator, 1_000e6);
    }

    // ---------- Helpers ----------

    function _params(string memory name, string memory symbol, uint256 supply, address quote, uint256 quoteAmount)
        internal
        pure
        returns (TokenLauncher.LaunchParams memory p)
    {
        p.name = name;
        p.symbol = symbol;
        p.supply = supply;
        p.quoteToken = quote;
        p.quoteAmount = quoteAmount;
    }

    function _quick(uint256 quoteAmount) internal view returns (TokenLauncher.LaunchParams memory) {
        return _params("Alfa Token", "ALFA", 1_000_000, address(pollen), quoteAmount);
    }

    function _launch(address who, TokenLauncher.LaunchParams memory p)
        internal
        returns (uint256 id, address token, address pool)
    {
        vm.startPrank(who);
        IERC20(p.quoteToken).approve(address(launcher), p.quoteAmount + p.firstBuyAmount);
        (id, token, pool) = launcher.launch(p);
        vm.stopPrank();
    }

    function _expectLaunchRevert(address who, TokenLauncher.LaunchParams memory p, bytes memory err) internal {
        vm.startPrank(who);
        IERC20(p.quoteToken).approve(address(launcher), p.quoteAmount + p.firstBuyAmount);
        vm.expectRevert(err);
        launcher.launch(p);
        vm.stopPrank();
    }

    /// @dev Same formula as the frontend: at least this many quote tokens are needed for `out` tokens.
    function _amountIn(uint256 out, uint256 reserveIn, uint256 reserveOut) internal pure returns (uint256) {
        return (reserveIn * out * 1000) / ((reserveOut - out) * 997) + 1;
    }

    function _reserves(address pool, address token) internal view returns (uint256 tokenReserve, uint256 quoteReserve) {
        (uint256 r0, uint256 r1) = GardenPair(pool).getReserves();
        return address(GardenPair(pool).token0()) == token ? (r0, r1) : (r1, r0);
    }

    function _lockedLp(uint256 id) internal view returns (uint256 lp) {
        (,,,, lp,,,) = launcher.launches(id);
    }

    function _base(uint256 id) internal view returns (uint256 base) {
        (,,,,, base,,) = launcher.launches(id);
    }

    /// @dev The locked part's current value in √(x·y) units, computed the same way as in the contract.
    function _value(uint256 id) internal view returns (uint256) {
        (,,, address pool, uint256 lp,,,) = launcher.launches(id);
        (uint256 r0, uint256 r1) = GardenPair(pool).getReserves();
        return Math.mulDiv(Math.sqrt(r0 * r1), lp, GardenPair(pool).totalSupply());
    }

    function _swap(address who, address pool, IERC20 tokenIn, uint256 amountIn) internal returns (uint256 out) {
        vm.startPrank(who);
        tokenIn.approve(pool, amountIn);
        out = GardenPair(pool).swap(tokenIn, amountIn, 0);
        vm.stopPrank();
    }

    function _status(address pool) internal view returns (PoolRegistry.Status status, address requester) {
        (status, requester,) = registry.listings(pool);
    }

    function _checkLaunch(uint256 id, address token, address pool, uint256 lp) internal view {
        (address c, address tk, address q, address pl,,,,) = launcher.launches(id);
        assertEq(c, creator);
        assertEq(tk, token);
        assertEq(q, address(pollen));
        assertEq(pl, pool);
        (,,,, uint256 locked, uint256 base, uint64 unlockAt, bool released) = launcher.launches(id);
        assertEq(locked, lp);
        assertEq(base, _value(id));
        assertEq(unlockAt, 0);
        assertFalse(released);
    }

    // ---------- Initial state ----------

    function test_Constructor() public view {
        assertEq(address(launcher.factory()), address(factory));
        assertEq(address(launcher.registry()), address(registry));
        assertEq(launcher.launchCount(), 0);
    }

    function test_RevertWhen_ConstructorGetsZero() public {
        vm.expectRevert(TokenLauncher.ZeroAddress.selector);
        new TokenLauncher(address(0), address(registry));
        vm.expectRevert(TokenLauncher.ZeroAddress.selector);
        new TokenLauncher(address(factory), address(0));
    }

    // ---------- Launch ----------

    function test_QuickLaunch() public {
        uint256 pollenBefore = pollen.balanceOf(creator);
        (uint256 id, address token, address pool) = _launch(creator, _quick(500 ether));

        // The token: the whole supply is in the pool, nobody else holds any.
        LaunchToken t = LaunchToken(token);
        assertEq(t.name(), "Alfa Token");
        assertEq(t.symbol(), "ALFA");
        assertEq(t.decimals(), 18);
        assertEq(t.totalSupply(), 1_000_000 ether);
        assertEq(t.balanceOf(token == address(0) ? address(0) : pool), 1_000_000 ether);
        assertEq(t.balanceOf(creator), 0);
        assertEq(t.balanceOf(address(launcher)), 0);

        // The pool comes from the factory, and the deposit is exactly what was asked.
        assertEq(factory.getPool(token, address(pollen)), pool);
        (uint256 rt, uint256 rq) = _reserves(pool, token);
        assertEq(rt, 1_000_000 ether);
        assertEq(rq, 500 ether);
        assertEq(pollen.balanceOf(creator), pollenBefore - 500 ether);

        // The LP is at the launcher, 1000 units at DEAD.
        uint256 lp = Math.sqrt(1_000_000 ether * 500 ether) - 1000;
        assertEq(GardenPair(pool).balanceOf(address(launcher)), lp);
        assertEq(GardenPair(pool).balanceOf(DEAD), 1000);
        assertEq(GardenPair(pool).balanceOf(creator), 0);

        // The launch data.
        _checkLaunch(id, token, pool, lp);
        assertEq(launcher.launchCount(), 1);
        assertEq(launcher.launchesOf(creator).length, 1);

        // Listing request, the requester is the launcher.
        (PoolRegistry.Status st, address requester) = _status(pool);
        assertEq(uint8(st), uint8(PoolRegistry.Status.Pending));
        assertEq(requester, address(launcher));

        // No allowance left from the launcher to the pool.
        assertEq(IERC20(token).allowance(address(launcher), pool), 0);
        assertEq(pollen.allowance(address(launcher), pool), 0);
        assertEq(pollen.balanceOf(address(launcher)), 0);
    }

    function test_LaunchEmitsEvents() public {
        TokenLauncher.LaunchParams memory p = _quick(500 ether);
        p.description = "About";
        p.image = "https://gateway.pinata.cloud/ipfs/x";
        p.x = "https://x.com/alfa";
        address predictedToken = vm.computeCreateAddress(address(launcher), 1);

        vm.startPrank(creator);
        pollen.approve(address(launcher), 500 ether);
        vm.expectEmit(true, true, true, false, address(launcher));
        emit Launched(0, creator, predictedToken, address(pollen), address(0), 1_000_000, 0, 500 ether, 0, 0, 0);
        vm.expectEmit(true, false, false, true, address(launcher));
        emit LaunchMetadata(0, "About", "https://gateway.pinata.cloud/ipfs/x", "", "https://x.com/alfa", "");
        launcher.launch(p);
        vm.stopPrank();
    }

    function test_LaunchWithAllocationAndFirstBuy() public {
        TokenLauncher.LaunchParams memory p = _quick(500 ether);
        p.creatorBps = 500; // 5%
        uint256 poolTok = 950_000 ether;
        uint256 want = 20_000 ether; // 2%
        p.firstBuyAmount = _amountIn(want, 500 ether, poolTok);
        uint256 pollenBefore = pollen.balanceOf(creator);

        (uint256 id, address token, address pool) = _launch(creator, p);
        uint256 out = IERC20(token).balanceOf(creator) - 50_000 ether;
        assertGe(out, want);
        assertLt(out, want + 1e6); // one extra wei only gives a few wei more
        assertEq(pollen.balanceOf(creator), pollenBefore - 500 ether - p.firstBuyAmount);

        (uint256 rt, uint256 rq) = _reserves(pool, token);
        assertEq(rt, poolTok - out);
        uint256 protocolFee = (p.firstBuyAmount * 3) / 1000 / 4;
        assertEq(rq, 500 ether + p.firstBuyAmount - protocolFee);
        // The principal is recorded AFTER the first buy, so the first buy's fee cannot be claimed.
        assertEq(_base(id), _value(id));
        (uint256 lpAmount,,) = launcher.claimable(id);
        assertEq(lpAmount, 0);
    }

    function test_FirstBuyExactlyAtLimit() public {
        TokenLauncher.LaunchParams memory p = _quick(500 ether);
        // The largest input for which the output is still at most 5%.
        uint256 maxOut = 50_000 ether;
        uint256 amountIn = (500 ether * maxOut * 1000) / ((1_000_000 ether - maxOut) * 997);
        p.firstBuyAmount = amountIn;
        (, address token,) = _launch(creator, p);
        assertLe(IERC20(token).balanceOf(creator), maxOut);
    }

    function test_SixDecimalQuote() public {
        TokenLauncher.LaunchParams memory p = _params("Beta", "BETA", 10_000_000, address(usdc), 10e6);
        p.creatorBps = 500;
        p.firstBuyAmount = 100_000; // 0.1 USDC
        p.lockDuration = 10 minutes;
        (uint256 id, address token, address pool) = _launch(operator, p);
        (uint256 rt, uint256 rq) = _reserves(pool, token);
        assertEq(rq, 10e6 + 100_000 - (100_000 * 3) / 1000 / 4);
        assertEq(IERC20(token).balanceOf(operator), 500_000 ether + (9_500_000 ether - rt));
        (,,,,,, uint64 unlockAt,) = launcher.launches(id);
        assertEq(unlockAt, block.timestamp + 10 minutes);
    }

    function test_QuoteIsLaunchedToken() public {
        TokenLauncher.LaunchParams memory p = _quick(500 ether);
        p.firstBuyAmount = _amountIn(20_000 ether, 500 ether, 1_000_000 ether);
        (, address alfa,) = _launch(creator, p);

        TokenLauncher.LaunchParams memory q = _params("Gamma", "GAMMA", 1_000_000, alfa, 10_000 ether);
        (, address gamma, address pool) = _launch(creator, q);
        (uint256 rt, uint256 rq) = _reserves(pool, gamma);
        assertEq(rt, 1_000_000 ether);
        assertEq(rq, 10_000 ether);
    }

    function test_SameSymbolCanBeLaunchedTwice() public {
        (, address a,) = _launch(creator, _quick(500 ether));
        (, address b,) = _launch(buyer, _quick(10 ether));
        assertTrue(a != b);
        assertEq(LaunchToken(b).symbol(), "ALFA");
        assertEq(launcher.launchesOf(buyer)[0], 1);
    }

    // ---------- Launch: errors ----------

    function test_RevertWhen_NameInvalid() public {
        TokenLauncher.LaunchParams memory p = _quick(1 ether);
        p.name = "";
        _expectLaunchRevert(creator, p, abi.encodeWithSelector(TokenLauncher.InvalidName.selector));
        p.name = "Alpha Alpha Alpha Alpha Alpha 333"; // 33 bytes
        _expectLaunchRevert(creator, p, abi.encodeWithSelector(TokenLauncher.InvalidName.selector));
        p.name = unicode"Café Café Café Café Café Ca"; // 27 characters but 32 bytes: still fine
        _launch(creator, p);
    }

    function test_RevertWhen_SymbolInvalid() public {
        TokenLauncher.LaunchParams memory p = _quick(1 ether);
        string[6] memory bad = ["A", "ABCDEFGHIJKL", "alfa", "AL FA", unicode"ÁLFA", "AL-1"];
        for (uint256 i; i < bad.length; ++i) {
            p.symbol = bad[i];
            _expectLaunchRevert(creator, p, abi.encodeWithSelector(TokenLauncher.InvalidSymbol.selector));
        }
        p.symbol = "ABCDEFGHIJ1"; // 11 characters, letters and digits
        _launch(creator, p);
    }

    function test_RevertWhen_SupplyOutOfRange() public {
        TokenLauncher.LaunchParams memory p = _quick(1 ether);
        p.supply = 999;
        _expectLaunchRevert(creator, p, abi.encodeWithSelector(TokenLauncher.InvalidSupply.selector, 999));
        p.supply = 1_000_000_001;
        _expectLaunchRevert(
            creator, p, abi.encodeWithSelector(TokenLauncher.InvalidSupply.selector, 1_000_000_001)
        );
        p.supply = 1_000;
        _launch(creator, p);
        p.supply = 1_000_000_000;
        _launch(creator, p);
    }

    function test_RevertWhen_CreatorShareTooHigh() public {
        TokenLauncher.LaunchParams memory p = _quick(1 ether);
        p.creatorBps = 1001;
        _expectLaunchRevert(
            creator, p, abi.encodeWithSelector(TokenLauncher.CreatorShareTooHigh.selector, 1001)
        );
        p.creatorBps = 1000;
        (, address token,) = _launch(creator, p);
        assertEq(IERC20(token).balanceOf(creator), 100_000 ether);
    }

    function test_RevertWhen_LockDurationInvalid() public {
        TokenLauncher.LaunchParams memory p = _quick(1 ether);
        p.lockDuration = 10 minutes - 1;
        _expectLaunchRevert(
            creator, p, abi.encodeWithSelector(TokenLauncher.InvalidLockDuration.selector, 599)
        );
        p.lockDuration = 365 days + 1;
        _expectLaunchRevert(
            creator, p, abi.encodeWithSelector(TokenLauncher.InvalidLockDuration.selector, 365 days + 1)
        );
        p.lockDuration = 10 minutes;
        _launch(creator, p);
        p.lockDuration = 365 days;
        _launch(creator, p);
    }

    function test_RevertWhen_QuoteAmountZero() public {
        _expectLaunchRevert(creator, _quick(0), abi.encodeWithSelector(TokenLauncher.ZeroAmount.selector));
    }

    function test_RevertWhen_MetadataTooLong() public {
        TokenLauncher.LaunchParams memory p = _quick(1 ether);
        p.description = string(new bytes(501));
        _expectLaunchRevert(creator, p, abi.encodeWithSelector(TokenLauncher.MetadataTooLong.selector));
        p.description = string(new bytes(500));
        p.telegram = string(new bytes(201));
        _expectLaunchRevert(creator, p, abi.encodeWithSelector(TokenLauncher.MetadataTooLong.selector));
        p.telegram = string(new bytes(200));
        _launch(creator, p);
    }

    function test_RevertWhen_FirstBuyTooLarge() public {
        TokenLauncher.LaunchParams memory p = _quick(500 ether);
        uint256 maxOut = 50_000 ether;
        p.firstBuyAmount = _amountIn(maxOut + 1 ether, 500 ether, 1_000_000 ether);
        uint256 out = (p.firstBuyAmount * 997 * 1_000_000 ether) / (500 ether * 1000 + p.firstBuyAmount * 997);
        _expectLaunchRevert(
            creator, p, abi.encodeWithSelector(TokenLauncher.FirstBuyTooLarge.selector, out, maxOut)
        );
    }

    function test_RevertWhen_QuoteTakesTransferFee() public {
        vm.startPrank(creator);
        FeeToken fee = new FeeToken();
        vm.stopPrank();
        TokenLauncher.LaunchParams memory p = _params("Alfa", "ALFA", 1_000_000, address(fee), 100 ether);
        _expectLaunchRevert(
            creator,
            p,
            abi.encodeWithSelector(TokenLauncher.QuoteTransferMismatch.selector, 100 ether, 99 ether)
        );
    }

    function test_RevertWhen_NotApproved() public {
        vm.prank(creator);
        vm.expectRevert(
            abi.encodeWithSelector(IERC20Errors.ERC20InsufficientAllowance.selector, address(launcher), 0, 500 ether)
        );
        launcher.launch(_quick(500 ether));
    }

    function test_RevertWhen_QuoteIsWallet() public {
        TokenLauncher.LaunchParams memory p = _params("Alfa", "ALFA", 1_000_000, buyer, 1 ether);
        // A wallet address has no code: even the balance query reverts without data.
        vm.prank(creator);
        vm.expectRevert(bytes(""));
        launcher.launch(p);
    }

    function test_RevertWhen_QuoteIsZero() public {
        TokenLauncher.LaunchParams memory p = _params("Alfa", "ALFA", 1_000_000, address(0), 1 ether);
        vm.prank(creator);
        vm.expectRevert(TokenLauncher.ZeroAddress.selector);
        launcher.launch(p);
    }

    // ---------- Pre-created pool and early payment ----------

    function test_LaunchUsesPreCreatedEmptyPool() public {
        // The next token's address is predictable, so anyone can open its pool first. The launch must still
        // work and use that pool: it is necessarily empty, since nobody else can hold the new token yet.
        address predicted = vm.computeCreateAddress(address(launcher), vm.getNonce(address(launcher)));
        vm.prank(buyer);
        address early = factory.createPool(predicted, address(pollen));

        (, address token, address pool) = _launch(creator, _quick(500 ether));
        assertEq(token, predicted);
        assertEq(pool, early);
        (uint256 tokenReserve, uint256 quoteReserve) = _reserves(pool, token);
        assertEq(tokenReserve, 1_000_000 ether);
        assertEq(quoteReserve, 500 ether);
    }

    function test_MissingAllowanceFailsBeforeTokenDeployment() public {
        // The quote token is pulled before the token is deployed, so a missing approval costs little gas.
        TokenLauncher.LaunchParams memory p = _quick(500 ether);
        vm.prank(creator);
        uint256 before = gasleft();
        (bool ok, bytes memory err) = address(launcher).call(abi.encodeCall(TokenLauncher.launch, (p)));
        uint256 used = before - gasleft();
        assertFalse(ok);
        assertEq(
            err,
            abi.encodeWithSelector(IERC20Errors.ERC20InsufficientAllowance.selector, address(launcher), 0, 500 ether)
        );
        assertLt(used, 300_000); // deploying the token and the pool first would cost about 3 million
    }

    // ---------- Claiming fees ----------

    function test_NothingToClaimRightAfterLaunch() public {
        (uint256 id,,) = _launch(creator, _quick(500 ether));
        vm.prank(creator);
        vm.expectRevert(abi.encodeWithSelector(TokenLauncher.NothingToClaim.selector, id));
        launcher.claimFees(id);
    }

    function test_ClaimFeesAfterTrading() public {
        (uint256 id, address token, address pool) = _launch(creator, _quick(500 ether));
        uint256 got = _swap(buyer, pool, pollen, 50 ether);
        _swap(buyer, pool, IERC20(token), got / 2);

        uint256 base = _base(id);
        assertGt(_value(id), base);
        (uint256 lpAmount, uint256 tAmount, uint256 qAmount) = launcher.claimable(id);
        assertGt(lpAmount, 0);

        uint256 tBefore = IERC20(token).balanceOf(creator);
        uint256 qBefore = pollen.balanceOf(creator);
        uint256 lockedBefore = _lockedLp(id);
        vm.expectEmit(true, true, false, true, address(launcher));
        emit FeesClaimed(id, creator, lpAmount, tAmount, qAmount);
        vm.prank(creator);
        (uint256 t, uint256 q) = launcher.claimFees(id);

        assertEq(t, tAmount);
        assertEq(q, qAmount);
        assertEq(IERC20(token).balanceOf(creator) - tBefore, tAmount);
        assertEq(pollen.balanceOf(creator) - qBefore, qAmount);
        assertEq(_lockedLp(id), lockedBefore - lpAmount);
        // The rest is worth the principal. The pool rounds down on withdrawal, which favours the part that stays:
        // the value cannot drop below the principal and can stay above it by at most a 10^-15 ratio.
        assertGe(_value(id) + 1, base);
        assertApproxEqRel(_value(id), base, 1e3);
        assertEq(_base(id), base);

        vm.prank(creator);
        vm.expectRevert(abi.encodeWithSelector(TokenLauncher.NothingToClaim.selector, id));
        launcher.claimFees(id);
    }

    function test_RevertWhen_NotCreatorClaims() public {
        (uint256 id,, address pool) = _launch(creator, _quick(500 ether));
        _swap(buyer, pool, pollen, 50 ether);
        vm.prank(buyer);
        vm.expectRevert(abi.encodeWithSelector(TokenLauncher.NotCreator.selector, id, buyer));
        launcher.claimFees(id);
    }

    function test_RevertWhen_LaunchDoesNotExist() public {
        vm.expectRevert(abi.encodeWithSelector(TokenLauncher.InvalidLaunch.selector, 0));
        launcher.claimable(0);
        vm.prank(creator);
        vm.expectRevert(abi.encodeWithSelector(TokenLauncher.InvalidLaunch.selector, 7));
        launcher.claimFees(7);
    }

    function test_OtherLpDoesNotCreateFees() public {
        (uint256 id, address token, address pool) = _launch(creator, _quick(500 ether));
        uint256 got = _swap(buyer, pool, pollen, 10 ether);
        vm.prank(creator);
        launcher.claimFees(id);

        // Another LP adds and removes: this changes the locked part's fee by at most a rounding error.
        (uint256 rt, uint256 rq) = _reserves(pool, token);
        uint256 addT = got;
        uint256 addQ = (addT * rq) / rt + 1;
        vm.startPrank(buyer);
        IERC20(token).approve(pool, addT);
        pollen.approve(pool, addQ);
        bool tokenIs0 = address(GardenPair(pool).token0()) == token;
        (,, uint256 minted) = tokenIs0
            ? GardenPair(pool).addLiquidity(addT, addQ, 0, 0)
            : GardenPair(pool).addLiquidity(addQ, addT, 0, 0);
        GardenPair(pool).removeLiquidity(minted, 0, 0);
        vm.stopPrank();
        assertGe(_value(id) + 1, _base(id));
        assertApproxEqRel(_value(id), _base(id), 1e3);
    }

    /// @notice After any sequence of swaps: claiming never takes the locked part below the principal, and afterwards nothing is left to claim.
    function testFuzz_ClaimKeepsBase(uint96 buyIn, uint8 sellPct, uint8 rounds) public {
        (uint256 id, address token, address pool) = _launch(creator, _quick(500 ether));
        uint256 base = _base(id);
        rounds = uint8(bound(rounds, 1, 5));
        for (uint256 i; i < rounds; ++i) {
            uint256 amount = bound(uint256(buyIn) >> i, 1e12, 800 ether);
            uint256 got = _swap(buyer, pool, pollen, amount);
            uint256 back = (got * bound(sellPct, 1, 100)) / 100;
            if (back > 0) _swap(buyer, pool, IERC20(token), back);
        }
        assertGe(_value(id), base);
        (uint256 lpAmount, uint256 t, uint256 q) = launcher.claimable(id);
        if (lpAmount > 0 && t > 0 && q > 0) {
            vm.prank(creator);
            launcher.claimFees(id);
        }
        assertGe(_value(id) + 1, base);
        if (t > 0 && q > 0) assertApproxEqRel(_value(id), base, 1e3);
        assertEq(_base(id), base);
    }

    // ---------- Releasing the LP ----------

    function test_ReleaseAfterLock() public {
        TokenLauncher.LaunchParams memory p = _quick(500 ether);
        p.lockDuration = 10 minutes;
        (uint256 id,, address pool) = _launch(creator, p);
        uint256 locked = _lockedLp(id);
        uint64 unlockAt = uint64(block.timestamp + 10 minutes);

        vm.prank(creator);
        vm.expectRevert(abi.encodeWithSelector(TokenLauncher.LockActive.selector, id, unlockAt));
        launcher.releaseLp(id);

        vm.warp(unlockAt);
        vm.expectEmit(true, true, false, true, address(launcher));
        emit LpReleased(id, creator, locked);
        vm.prank(creator);
        launcher.releaseLp(id);
        assertEq(GardenPair(pool).balanceOf(creator), locked);
        assertEq(_lockedLp(id), 0);

        vm.startPrank(creator);
        vm.expectRevert(abi.encodeWithSelector(TokenLauncher.AlreadyReleased.selector, id));
        launcher.releaseLp(id);
        vm.expectRevert(abi.encodeWithSelector(TokenLauncher.AlreadyReleased.selector, id));
        launcher.claimFees(id);
        // The LP now belongs to the creator, who can also withdraw the liquidity.
        GardenPair(pool).removeLiquidity(locked, 0, 0);
        vm.stopPrank();
    }

    function test_RevertWhen_ReleasingForeverLock() public {
        (uint256 id,,) = _launch(creator, _quick(500 ether));
        vm.warp(block.timestamp + 400 days);
        vm.prank(creator);
        vm.expectRevert(abi.encodeWithSelector(TokenLauncher.LockedForever.selector, id));
        launcher.releaseLp(id);
    }

    function test_RevertWhen_NotCreatorReleases() public {
        TokenLauncher.LaunchParams memory p = _quick(500 ether);
        p.lockDuration = 10 minutes;
        (uint256 id,,) = _launch(creator, p);
        vm.warp(block.timestamp + 10 minutes);
        vm.prank(buyer);
        vm.expectRevert(abi.encodeWithSelector(TokenLauncher.NotCreator.selector, id, buyer));
        launcher.releaseLp(id);
    }

    // ---------- Working with the registry ----------

    function test_OperatorDecidesOnLaunchedPools() public {
        (,, address pool) = _launch(creator, _quick(500 ether));
        (,, address copy) = _launch(buyer, _quick(10 ether));
        vm.startPrank(operator);
        registry.approveListing(pool);
        registry.rejectListing(copy, "name copy");
        vm.stopPrank();
        (PoolRegistry.Status a,) = _status(pool);
        (PoolRegistry.Status b,) = _status(copy);
        assertEq(uint8(a), uint8(PoolRegistry.Status.Listed));
        assertEq(uint8(b), uint8(PoolRegistry.Status.Rejected));
    }

    // ---------- The planned round, to the wei ----------

    // Intermediate addresses of the round in storage, so the stack does not overflow.
    uint256 idA;
    uint256 idB;
    address alfa;
    address poolA;
    address poolB;
    address poolC;
    address poolCopy;

    function test_PlannedRound() public {
        // Starting balances as on chain: creator 1381.62 POLLEN, buyer 858.75 POLLEN.
        vm.prank(creator);
        pollen.transfer(operator, 5_000 ether - 1381.622051432955143657 ether);
        vm.prank(buyer);
        pollen.transfer(operator, 5_000 ether - 858.751528961041128099 ether);

        _roundAlfa();
        _roundTrade();
        _roundBetaGamma();
        _roundDecisions();
        _roundEnd();
    }

    // 1. creator, quick mode: ALFA/POLLEN, 500 POLLEN, first buy 2% (the frontend computes the amount from %).
    // 2. The operator approves the ALFA listing.
    function _roundAlfa() internal {
        TokenLauncher.LaunchParams memory a = _quick(500 ether);
        a.firstBuyAmount = _amountIn(20_000 ether, 500 ether, 1_000_000 ether);
        (idA, alfa, poolA) = _launch(creator, a);
        console2.log("1 ALFA first buy cost (POLLEN wei):", a.firstBuyAmount);
        console2.log("1 ALFA first buy (wei):", IERC20(alfa).balanceOf(creator));
        console2.log("1 ALFA locked LP (wei):", _lockedLp(idA));
        console2.log("1 ALFA principal (sqrt k):", _base(idA));
        vm.prank(operator);
        registry.approveListing(poolA);
    }

    // 3. The buyer buys for 50 POLLEN on the LP page, then sells half back. 4. The creator claims the fee.
    function _roundTrade() internal {
        uint256 got = _swap(buyer, poolA, pollen, 50 ether);
        uint256 back = _swap(buyer, poolA, IERC20(alfa), got / 2);
        console2.log("3 buyer gets ALFA (wei):", got);
        console2.log("3 buyer sells back ALFA (wei):", got / 2);
        console2.log("3 buyer gets back POLLEN (wei):", back);
        (uint256 lpAmount,,) = launcher.claimable(idA);
        vm.prank(creator);
        (uint256 feeT, uint256 feeQ) = launcher.claimFees(idA);
        console2.log("4 LP burned for fees (wei):", lpAmount);
        console2.log("4 fee ALFA (wei):", feeT);
        console2.log("4 fee POLLEN (wei):", feeQ);
    }

    // 5. The operator, custom mode: BETA/USDC, 10 million, 5% creator share, first buy 0.1 USDC, 10-minute lock.
    // 6. creator, quick mode: GAMMA paired with ALFA, 10,000 ALFA.
    function _roundBetaGamma() internal {
        TokenLauncher.LaunchParams memory b = _params("Beta Token", "BETA", 10_000_000, address(usdc), 10e6);
        b.creatorBps = 500;
        b.firstBuyAmount = 100_000;
        b.lockDuration = 10 minutes;
        address beta;
        (idB, beta, poolB) = _launch(operator, b);
        console2.log("5 BETA at operator (wei):", IERC20(beta).balanceOf(operator));
        console2.log("5 BETA locked LP (wei):", _lockedLp(idB));

        address gamma;
        (, gamma, poolC) = _launch(creator, _params("Gamma Token", "GAMMA", 1_000_000, alfa, 10_000 ether));
        (uint256 rg, uint256 ra) = _reserves(poolC, gamma);
        assertEq(rg, 1_000_000 ether);
        assertEq(ra, 10_000 ether);
    }

    // 7. buyer: a copy of ALFA's symbol, with 10 POLLEN. 8. operator: BETA and GAMMA listed, the copy rejected.
    function _roundDecisions() internal {
        (,, poolCopy) = _launch(buyer, _quick(10 ether));
        vm.startPrank(operator);
        registry.approveListing(poolB);
        registry.approveListing(poolC);
        registry.rejectListing(poolCopy, "name copy");
        vm.stopPrank();
    }

    // 9. After 10 minutes the operator withdraws BETA's LP. The final state.
    function _roundEnd() internal {
        vm.warp(block.timestamp + 10 minutes);
        uint256 lockedB = _lockedLp(idB);
        vm.prank(operator);
        launcher.releaseLp(idB);
        assertEq(GardenPair(poolB).balanceOf(operator), lockedB);

        console2.log("End: creator POLLEN (wei):", pollen.balanceOf(creator));
        console2.log("End: creator ALFA (wei):", IERC20(alfa).balanceOf(creator));
        console2.log("End: buyer POLLEN (wei):", pollen.balanceOf(buyer));
        console2.log("End: buyer ALFA (wei):", IERC20(alfa).balanceOf(buyer));
        (uint256 rA, uint256 rQ) = _reserves(poolA, alfa);
        console2.log("End: ALFA pool ALFA (wei):", rA);
        console2.log("End: ALFA pool POLLEN (wei):", rQ);
        console2.log("End: ALFA pool protocolFees0:", GardenPair(poolA).protocolFees0());
        console2.log("End: ALFA pool protocolFees1:", GardenPair(poolA).protocolFees1());
        assertEq(launcher.launchCount(), 4);
        assertEq(launcher.launchesOf(creator).length, 2);
    }
}

// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Pollen} from "../src/Pollen.sol";
import {Nectar} from "../src/Nectar.sol";
import {GardenFactory} from "../src/GardenFactory.sol";
import {GardenPair} from "../src/GardenPair.sol";
import {PoolRegistry} from "../src/PoolRegistry.sol";

contract PoolRegistryTest is Test {
    // The registry's events, declared here too so the test can expect them.
    event ListingRequested(address indexed pool, address indexed requester);
    event ListingApproved(address indexed pool);
    event ListingRejected(address indexed pool, string reason);
    event PoolDelisted(address indexed pool, string reason);

    Pollen pollen;
    Nectar nectar;
    Nectar nectarCopy; // stands for a NECTAR deployed a second time by mistake
    GardenFactory factory;
    PoolRegistry registry;
    GardenPair pool; // the NECTAR/POLLEN pool in the factory

    address operator = makeAddr("operator"); // owner of the factory and the registry
    address lp = makeAddr("lp"); // NECTAR holder and LP
    address trader = makeAddr("trader"); // trader

    function setUp() public {
        vm.startPrank(operator);
        pollen = new Pollen();
        factory = new GardenFactory();
        registry = new PoolRegistry(address(factory));
        pollen.transfer(lp, 2500 ether);
        pollen.transfer(trader, 860 ether);
        vm.stopPrank();

        vm.startPrank(lp);
        nectar = new Nectar();
        nectarCopy = new Nectar();
        pool = GardenPair(factory.createPool(address(nectar), address(pollen)));
        vm.stopPrank();
    }

    // Helper: adds liquidity given in NECTAR/POLLEN order, whatever the pool's token0/token1 order is.
    function _add(GardenPair p, IERC20 gem, uint256 gemAmount, uint256 pollenAmount) internal returns (uint256) {
        vm.startPrank(lp);
        gem.approve(address(p), gemAmount);
        pollen.approve(address(p), pollenAmount);
        bool gemIs0 = address(p.token0()) == address(gem);
        (uint256 a0, uint256 a1) = gemIs0 ? (gemAmount, pollenAmount) : (pollenAmount, gemAmount);
        (,, uint256 liquidity) = p.addLiquidity(a0, a1, a0, a1);
        vm.stopPrank();
        return liquidity;
    }

    // The pool's NECTAR and POLLEN reserves, whatever the address order is.
    function _reserves(GardenPair p, IERC20 gem) internal view returns (uint256 gemReserve, uint256 pollenReserve) {
        (uint256 r0, uint256 r1) = p.getReserves();
        return address(p.token0()) == address(gem) ? (r0, r1) : (r1, r0);
    }

    function _status(address p) internal view returns (PoolRegistry.Status status) {
        (status,,) = registry.listings(p);
    }

    function _expectInvalidStatus(address p, PoolRegistry.Status status) internal {
        vm.expectRevert(abi.encodeWithSelector(PoolRegistry.InvalidStatus.selector, p, status));
    }

    function _request() internal {
        _add(pool, nectar, 10 ether, 10 ether);
        vm.prank(lp);
        registry.requestListing(address(pool));
    }

    // ---------- Initial state ----------

    function test_Constructor() public view {
        assertEq(registry.owner(), operator);
        assertEq(registry.factory(), address(factory));
        assertEq(uint8(_status(address(pool))), uint8(PoolRegistry.Status.None));
    }

    function test_RevertWhen_FactoryIsZero() public {
        vm.expectRevert(PoolRegistry.ZeroAddress.selector);
        new PoolRegistry(address(0));
    }

    // ---------- Request ----------

    function test_LpCanRequest() public {
        _add(pool, nectar, 10 ether, 10 ether);
        vm.warp(1_800_000_000);
        vm.expectEmit(address(registry));
        emit ListingRequested(address(pool), lp);
        vm.prank(lp);
        registry.requestListing(address(pool));

        (PoolRegistry.Status status, address requester, uint64 updatedAt) = registry.listings(address(pool));
        assertEq(uint8(status), uint8(PoolRegistry.Status.Pending));
        assertEq(requester, lp);
        assertEq(updatedAt, 1_800_000_000);
    }

    function test_RevertWhen_RequesterHasNoLp() public {
        _add(pool, nectar, 10 ether, 10 ether);
        vm.expectRevert(
            abi.encodeWithSelector(PoolRegistry.NotLiquidityProvider.selector, address(pool), trader)
        );
        vm.prank(trader);
        registry.requestListing(address(pool));
    }

    function test_RevertWhen_EmptyPoolIsRequested() public {
        // In an empty pool nobody holds LP, so even the opener cannot request until it adds liquidity.
        vm.expectRevert(abi.encodeWithSelector(PoolRegistry.NotLiquidityProvider.selector, address(pool), lp));
        vm.prank(lp);
        registry.requestListing(address(pool));
    }

    function test_RevertWhen_RequestedTwice() public {
        _request();
        _expectInvalidStatus(address(pool), PoolRegistry.Status.Pending);
        vm.prank(lp);
        registry.requestListing(address(pool));
    }

    // ---------- Factory pools only ----------

    function test_RevertWhen_PoolIsManual() public {
        // A hand-deployed pool for the same two tokens. For this pair the factory returns its own pool,
        // not this one, so the registry rejects it.
        vm.prank(lp);
        GardenPair manual = new GardenPair(IERC20(address(nectar)), IERC20(address(pollen)));
        vm.expectRevert(abi.encodeWithSelector(PoolRegistry.NotFactoryPool.selector, address(manual)));
        vm.prank(lp);
        registry.requestListing(address(manual));
    }

    function test_RevertWhen_PoolIsFromAnotherFactory() public {
        // The same pair in a second factory: a proper pool with LP in it, but not from our factory.
        vm.prank(operator);
        GardenFactory other = new GardenFactory();
        GardenPair otherPool = GardenPair(other.createPool(address(nectar), address(pollen)));
        _add(otherPool, nectar, 10 ether, 10 ether);
        vm.expectRevert(abi.encodeWithSelector(PoolRegistry.NotFactoryPool.selector, address(otherPool)));
        vm.prank(lp);
        registry.requestListing(address(otherPool));
    }

    function test_RevertWhen_AddressIsWallet() public {
        address wallet = makeAddr("wallet");
        vm.expectRevert(abi.encodeWithSelector(PoolRegistry.NotFactoryPool.selector, wallet));
        vm.prank(lp);
        registry.requestListing(wallet);
    }

    function test_RevertWhen_AddressIsToken() public {
        // POLLEN has code, but no token0 function.
        vm.expectRevert(abi.encodeWithSelector(PoolRegistry.NotFactoryPool.selector, address(pollen)));
        vm.prank(lp);
        registry.requestListing(address(pollen));
    }

    // ---------- Approval ----------

    function test_OwnerApprovesRequest() public {
        _request();
        vm.expectEmit(address(registry));
        emit ListingApproved(address(pool));
        vm.prank(operator);
        registry.approveListing(address(pool));

        (PoolRegistry.Status status, address requester,) = registry.listings(address(pool));
        assertEq(uint8(status), uint8(PoolRegistry.Status.Listed));
        assertEq(requester, lp); // the requester is kept
    }

    function test_OwnerCanListWithoutRequest() public {
        // The owner can list an empty factory pool too, without a request. The requester is then the zero address.
        vm.prank(operator);
        registry.approveListing(address(pool));
        (PoolRegistry.Status status, address requester,) = registry.listings(address(pool));
        assertEq(uint8(status), uint8(PoolRegistry.Status.Listed));
        assertEq(requester, address(0));
    }

    function test_RevertWhen_OwnerListsNonFactoryPool() public {
        address wallet = makeAddr("wallet");
        vm.expectRevert(abi.encodeWithSelector(PoolRegistry.NotFactoryPool.selector, wallet));
        vm.prank(operator);
        registry.approveListing(wallet);
    }

    function test_RevertWhen_ApprovedTwice() public {
        _request();
        vm.startPrank(operator);
        registry.approveListing(address(pool));
        _expectInvalidStatus(address(pool), PoolRegistry.Status.Listed);
        registry.approveListing(address(pool));
        vm.stopPrank();
    }

    function test_RevertWhen_RequestingListedPool() public {
        _request();
        vm.prank(operator);
        registry.approveListing(address(pool));
        _expectInvalidStatus(address(pool), PoolRegistry.Status.Listed);
        vm.prank(lp);
        registry.requestListing(address(pool));
    }

    // ---------- Rejection ----------

    function test_OwnerRejectsRequest() public {
        _request();
        vm.expectEmit(address(registry));
        emit ListingRejected(address(pool), "name copy");
        vm.prank(operator);
        registry.rejectListing(address(pool), "name copy");
        assertEq(uint8(_status(address(pool))), uint8(PoolRegistry.Status.Rejected));
    }

    function test_RevertWhen_RejectingWithoutRequest() public {
        _expectInvalidStatus(address(pool), PoolRegistry.Status.None);
        vm.prank(operator);
        registry.rejectListing(address(pool), "");
    }

    function test_RevertWhen_RequestingAfterRejection() public {
        _request();
        vm.prank(operator);
        registry.rejectListing(address(pool), "nem");
        _expectInvalidStatus(address(pool), PoolRegistry.Status.Rejected);
        vm.prank(lp);
        registry.requestListing(address(pool));
    }

    function test_OwnerCanApproveAfterRejection() public {
        _request();
        vm.startPrank(operator);
        registry.rejectListing(address(pool), "nem");
        registry.approveListing(address(pool));
        vm.stopPrank();
        assertEq(uint8(_status(address(pool))), uint8(PoolRegistry.Status.Listed));
    }

    // ---------- Delisting ----------

    function test_DelistAndRequestAgain() public {
        _request();
        vm.prank(operator);
        registry.approveListing(address(pool));

        vm.expectEmit(address(registry));
        emit PoolDelisted(address(pool), "test");
        vm.prank(operator);
        registry.delist(address(pool), "test");
        (PoolRegistry.Status status, address requester, uint64 updatedAt) = registry.listings(address(pool));
        assertEq(uint8(status), uint8(PoolRegistry.Status.None));
        assertEq(requester, address(0));
        assertEq(updatedAt, 0);

        // A delisted pool can be requested again.
        vm.prank(lp);
        registry.requestListing(address(pool));
        assertEq(uint8(_status(address(pool))), uint8(PoolRegistry.Status.Pending));
    }

    function test_RevertWhen_DelistingUnlistedPool() public {
        _request();
        _expectInvalidStatus(address(pool), PoolRegistry.Status.Pending);
        vm.prank(operator);
        registry.delist(address(pool), "");
    }

    // ---------- Permissions ----------

    function test_RevertWhen_NonOwnerDecides() public {
        _request();
        vm.startPrank(lp);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, lp));
        registry.approveListing(address(pool));
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, lp));
        registry.rejectListing(address(pool), "");
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, lp));
        registry.delist(address(pool), "");
        vm.stopPrank();
    }

    function test_NewOwnerDecides() public {
        _request();
        vm.prank(operator);
        registry.transferOwnership(trader);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, operator));
        vm.prank(operator);
        registry.approveListing(address(pool));
        vm.prank(trader);
        registry.approveListing(address(pool));
        assertEq(uint8(_status(address(pool))), uint8(PoolRegistry.Status.Listed));
    }

    // ---------- The registry is only a flag ----------

    function test_UnlistedPoolStillTrades() public {
        // The pool never asks the registry: swaps work in an unlisted (even a rejected) pool.
        _request();
        vm.prank(operator);
        registry.rejectListing(address(pool), "nem");
        vm.startPrank(trader);
        pollen.approve(address(pool), 1 ether);
        uint256 out = pool.swap(IERC20(address(pollen)), 1 ether, 0);
        vm.stopPrank();
        assertGt(out, 0);
    }

    // ---------- The planned round, to the wei ----------

    function test_PlannedRound() public {
        // Starting state: dust left in the pool (1000 wei NECTAR, 1002 wei POLLEN), 1000 LP units at DEAD.
        // Built in two steps: a 1001 + 1003 wei deposit (1 LP belongs to lp), then its withdrawal.
        _add(pool, nectar, 1001, 1003);
        vm.prank(lp);
        pool.removeLiquidity(1, 0, 0);
        (uint256 gemReserve, uint256 pollenReserve) = _reserves(pool, nectar);
        assertEq(gemReserve, 1000);
        assertEq(pollenReserve, 1002);
        assertEq(pool.totalSupply(), 1000);
        vm.prank(operator);
        factory.setProtocolFeeDivisor(4);

        // 2. lp adds 1000 NECTAR and 1002 POLLEN: bound by the dust's ratio, 1 NECTAR = 1.002 POLLEN.
        assertEq(_add(pool, nectar, 1000 ether, 1002 ether), 1000 ether);

        // 3–4. Request and approval.
        vm.prank(lp);
        registry.requestListing(address(pool));
        vm.prank(operator);
        registry.approveListing(address(pool));

        // 5–6. The trader swaps 100 POLLEN for NECTAR, then all of it back.
        vm.startPrank(trader);
        pollen.approve(address(pool), 100 ether);
        uint256 gemOut = pool.swap(IERC20(address(pollen)), 100 ether, 90044022873740582743);
        assertEq(gemOut, 90496505400744304265);
        nectar.approve(address(pool), gemOut);
        uint256 pollenOut = pool.swap(IERC20(address(nectar)), gemOut, 98950958773356277445);
        assertEq(pollenOut, 99448199772217364267);
        vm.stopPrank();
        assertEq(pollen.balanceOf(trader), 860 ether - 551800227782635733);

        (gemReserve, pollenReserve) = _reserves(pool, nectar);
        assertEq(gemReserve, 999932127620949442772);
        assertEq(pollenReserve, 1002476800227782636735);

        // 7–8. lp opens a pool for the copied NECTAR and adds 100 + 100.
        vm.prank(lp);
        GardenPair copyPool = GardenPair(factory.createPool(address(nectarCopy), address(pollen)));
        uint256 copyLp = _add(copyPool, nectarCopy, 100 ether, 100 ether);
        assertEq(copyLp, 99999999999999999000);

        // 9–10. Request and rejection. The registry does not look at names; the decision is the operator's.
        vm.prank(lp);
        registry.requestListing(address(copyPool));
        vm.prank(operator);
        registry.rejectListing(address(copyPool), "name copy: not the listed NECTAR");
        assertEq(uint8(_status(address(copyPool))), uint8(PoolRegistry.Status.Rejected));

        // 11. lp withdraws everything from the copy pool.
        vm.prank(lp);
        (uint256 a0, uint256 a1) = copyPool.removeLiquidity(copyLp, 0, 0);
        assertEq(a0, 99999999999999999000);
        assertEq(a1, 99999999999999999000);

        // 12. The operator collects the protocol fee.
        uint256 gemBefore = nectar.balanceOf(operator);
        uint256 pollenBefore = pollen.balanceOf(operator);
        vm.prank(operator);
        pool.collectProtocolFees(operator);
        assertEq(nectar.balanceOf(operator) - gemBefore, 67872379050558228);
        assertEq(pollen.balanceOf(operator) - pollenBefore, 0.075 ether);

        // The listed pool stays listed, and lp's liquidity is still in it.
        assertEq(uint8(_status(address(pool))), uint8(PoolRegistry.Status.Listed));
        assertEq(pool.balanceOf(lp), 1000 ether);
    }
}

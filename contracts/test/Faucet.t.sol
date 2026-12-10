// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Pollen} from "../src/Pollen.sol";
import {Faucet} from "../src/Faucet.sol";

contract FaucetTest is Test {
    Pollen pollen;
    Faucet faucet;

    address gardener = makeAddr("gardener"); // deployer, funds the faucet
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");

    // The planned settings: 1000 POLLEN per address every 24 hours.
    uint256 constant AMOUNT = 1_000 ether;
    uint256 constant COOLDOWN = 24 hours;
    uint256 constant T0 = 1_800_000_000;

    function setUp() public {
        vm.warp(T0);
        vm.startPrank(gardener);
        pollen = new Pollen();
        faucet = new Faucet(pollen, AMOUNT, COOLDOWN);
        pollen.transfer(address(faucet), 5 * AMOUNT);
        vm.stopPrank();
    }

    function _claim(address who) internal {
        vm.prank(who);
        faucet.claim();
    }

    // --- Initial state ---

    function test_Constructor() public view {
        assertEq(address(faucet.token()), address(pollen));
        assertEq(faucet.amount(), AMOUNT);
        assertEq(faucet.cooldown(), COOLDOWN);
        assertEq(faucet.nextClaimAt(alice), 0);
    }

    function test_RevertWhen_ConstructorGetsZero() public {
        vm.expectRevert(Faucet.ZeroAddress.selector);
        new Faucet(IERC20(address(0)), AMOUNT, COOLDOWN);
        vm.expectRevert(Faucet.ZeroAmount.selector);
        new Faucet(pollen, 0, COOLDOWN);
    }

    // --- Claiming ---

    function test_Claim() public {
        vm.expectEmit(address(faucet));
        emit Faucet.Claimed(alice, AMOUNT);
        _claim(alice);

        assertEq(pollen.balanceOf(alice), AMOUNT);
        assertEq(pollen.balanceOf(address(faucet)), 4 * AMOUNT);
        assertEq(faucet.lastClaimAt(alice), T0);
        assertEq(faucet.nextClaimAt(alice), T0 + COOLDOWN);
    }

    function test_RevertWhen_ClaimingTooEarly() public {
        _claim(alice);

        vm.expectRevert(abi.encodeWithSelector(Faucet.TooEarly.selector, T0 + COOLDOWN));
        _claim(alice);

        // One second before the cooldown ends it is still too early; at the end it works again.
        vm.warp(T0 + COOLDOWN - 1);
        vm.expectRevert(abi.encodeWithSelector(Faucet.TooEarly.selector, T0 + COOLDOWN));
        _claim(alice);

        vm.warp(T0 + COOLDOWN);
        _claim(alice);
        assertEq(pollen.balanceOf(alice), 2 * AMOUNT);
        assertEq(faucet.nextClaimAt(alice), T0 + 2 * COOLDOWN);
    }

    function test_EachAddressHasItsOwnCooldown() public {
        _claim(alice);
        _claim(bob);
        assertEq(pollen.balanceOf(bob), AMOUNT);
    }

    function test_RevertWhen_Empty() public {
        // Five claims empty the faucet.
        for (uint160 i = 1; i <= 5; ++i) {
            _claim(address(i));
        }
        vm.expectRevert(Faucet.FaucetEmpty.selector);
        _claim(alice);

        // Anyone can refill it with a plain transfer.
        vm.prank(gardener);
        pollen.transfer(address(faucet), AMOUNT);
        _claim(alice);
        assertEq(pollen.balanceOf(alice), AMOUNT);
    }

    // --- Random input test (fuzz) ---

    /// However the claims are spread over time, one address never gets more than one amount per cooldown.
    function testFuzz_AtMostOnePerCooldown(uint256[8] memory gaps) public {
        vm.prank(gardener);
        pollen.transfer(address(faucet), 100 * AMOUNT);
        uint256 claims;
        for (uint256 i; i < gaps.length; ++i) {
            vm.warp(block.timestamp + bound(gaps[i], 0, 2 * COOLDOWN));
            vm.prank(alice);
            try faucet.claim() {
                ++claims;
            } catch {}
        }
        uint256 elapsed = block.timestamp - T0;
        assertEq(pollen.balanceOf(alice), claims * AMOUNT);
        assertLe(claims, elapsed / COOLDOWN + 1);
    }
}

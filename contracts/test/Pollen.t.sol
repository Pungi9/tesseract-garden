// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC20Errors} from "@openzeppelin/contracts/interfaces/draft-IERC6093.sol";
import {Pollen} from "../src/Pollen.sol";

contract PollenTest is Test {
    // The ERC-20 standard event, declared here so the test can expect it.
    event Transfer(address indexed from, address indexed to, uint256 value);

    Pollen token;

    // makeAddr: a deterministic test address from a name; traces show it under that name.
    address deployer = makeAddr("deployer");
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");

    function setUp() public {
        // vm.prank: the next call's sender (msg.sender) is the deployer.
        vm.prank(deployer);
        token = new Pollen();
    }

    // --- Initial state ---

    function test_Metadata() public view {
        assertEq(token.name(), "Pollen");
        assertEq(token.symbol(), "POLLEN");
        assertEq(token.decimals(), 18);
    }

    function test_InitialSupplyGoesToDeployer() public view {
        assertEq(token.totalSupply(), token.INITIAL_SUPPLY());
        assertEq(token.balanceOf(deployer), token.INITIAL_SUPPLY());
    }

    // --- Successful operations ---

    function test_Transfer() public {
        uint256 amount = 1_000 ether; // "ether" is just a 10^18 multiplier here: 1000 POLLEN

        // Expect the next call to emit exactly this Transfer event.
        vm.expectEmit(address(token));
        emit Transfer(deployer, alice, amount);

        vm.prank(deployer);
        token.transfer(alice, amount);

        assertEq(token.balanceOf(alice), amount);
        assertEq(token.balanceOf(deployer), token.INITIAL_SUPPLY() - amount);
    }

    function test_ApproveAndTransferFrom() public {
        // The deployer allows alice to move 500 POLLEN on its behalf.
        vm.prank(deployer);
        token.approve(alice, 500 ether);
        assertEq(token.allowance(deployer, alice), 500 ether);

        // Alice sends 200 of it from the deployer's balance to bob.
        vm.prank(alice);
        token.transferFrom(deployer, bob, 200 ether);

        assertEq(token.balanceOf(bob), 200 ether);
        assertEq(token.allowance(deployer, alice), 300 ether);
    }

    // --- Failing operations: each must revert with the given error ---

    function test_RevertWhen_TransferExceedsBalance() public {
        // Alice has a zero balance but tries to send 1 unit.
        vm.expectRevert(abi.encodeWithSelector(IERC20Errors.ERC20InsufficientBalance.selector, alice, 0, 1));
        vm.prank(alice);
        token.transfer(bob, 1);
    }

    function test_RevertWhen_TransferFromWithoutAllowance() public {
        vm.expectRevert(abi.encodeWithSelector(IERC20Errors.ERC20InsufficientAllowance.selector, alice, 0, 1));
        vm.prank(alice);
        token.transferFrom(deployer, alice, 1);
    }

    function test_RevertWhen_TransferFromExceedsAllowance() public {
        vm.prank(deployer);
        token.approve(alice, 100);

        vm.expectRevert(abi.encodeWithSelector(IERC20Errors.ERC20InsufficientAllowance.selector, alice, 100, 101));
        vm.prank(alice);
        token.transferFrom(deployer, alice, 101);
    }

    function test_RevertWhen_TransferToZeroAddress() public {
        vm.expectRevert(abi.encodeWithSelector(IERC20Errors.ERC20InvalidReceiver.selector, address(0)));
        vm.prank(deployer);
        token.transfer(address(0), 1);
    }
}

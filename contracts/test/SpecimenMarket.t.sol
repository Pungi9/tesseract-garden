// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC20Errors} from "@openzeppelin/contracts/interfaces/draft-IERC6093.sol";
import {GardenSpecimens} from "../src/GardenSpecimens.sol";
import {Pollen} from "../src/Pollen.sol";
import {SpecimenMarket} from "../src/SpecimenMarket.sol";

contract SpecimenMarketTest is Test {
    // The market's events, declared here too so the test can expect them.
    event Listed(uint256 indexed tokenId, address indexed seller, uint256 price);
    event Cancelled(uint256 indexed tokenId, address indexed seller);
    event Sold(uint256 indexed tokenId, address indexed seller, address indexed buyer, uint256 price);

    GardenSpecimens nft;
    Pollen pollen;
    SpecimenMarket market;

    address deployer = makeAddr("deployer");
    address alice = makeAddr("alice"); // seller: owns NFT #1
    address bob = makeAddr("bob"); // buyer: holds 1000 POLLEN
    address carol = makeAddr("carol"); // holds neither an NFT nor POLLEN

    uint256 constant PRICE = 100 ether; // 100 POLLEN: POLLEN has 18 decimals, like ether

    function setUp() public {
        // Same setup as on chain: the deployer creates all three contracts.
        vm.startPrank(deployer);
        nft = new GardenSpecimens();
        pollen = new Pollen();
        market = new SpecimenMarket(nft, pollen);
        nft.safeMint(alice, "ipfs://test-cid/1.json");
        pollen.transfer(bob, 1000 ether);
        vm.stopPrank();
    }

    // Helper: alice approves the market for #1 and lists it for `price` POLLEN.
    function _listAsAlice(uint256 price) internal {
        vm.startPrank(alice);
        nft.approve(address(market), 1);
        market.list(1, price);
        vm.stopPrank();
    }

    // --- Initial state ---

    function test_Constructor() public view {
        assertEq(address(market.nft()), address(nft));
        assertEq(address(market.token()), address(pollen));
    }

    // --- Successful operations ---

    function test_List() public {
        vm.prank(alice);
        nft.approve(address(market), 1);

        vm.expectEmit(address(market));
        emit Listed(1, alice, PRICE);

        vm.prank(alice);
        market.list(1, PRICE);

        // A public mapping's getter returns the struct fields as separate values.
        (address seller, uint256 price) = market.listings(1);
        assertEq(seller, alice);
        assertEq(price, PRICE);
        // The NFT stays with alice after listing.
        assertEq(nft.ownerOf(1), alice);
    }

    function test_ListAgainUpdatesPrice() public {
        _listAsAlice(PRICE);

        vm.prank(alice);
        market.list(1, 2 * PRICE);

        (, uint256 price) = market.listings(1);
        assertEq(price, 2 * PRICE);
    }

    function test_Buy() public {
        _listAsAlice(PRICE);

        // The buyer approves exactly the price to the market.
        vm.prank(bob);
        pollen.approve(address(market), PRICE);

        vm.expectEmit(address(market));
        emit Sold(1, alice, bob, PRICE);

        vm.prank(bob);
        market.buy(1, PRICE);

        assertEq(nft.ownerOf(1), bob);
        assertEq(pollen.balanceOf(alice), PRICE);
        assertEq(pollen.balanceOf(bob), 1000 ether - PRICE);
        // The allowance is used up and the listing is deleted.
        assertEq(pollen.allowance(bob, address(market)), 0);
        (address seller, uint256 price) = market.listings(1);
        assertEq(seller, address(0));
        assertEq(price, 0);
        // Nothing is left at the market.
        assertEq(pollen.balanceOf(address(market)), 0);
        assertEq(nft.balanceOf(address(market)), 0);
    }

    function test_Cancel() public {
        _listAsAlice(PRICE);

        vm.expectEmit(address(market));
        emit Cancelled(1, alice);

        vm.prank(alice);
        market.cancel(1);

        (address seller,) = market.listings(1);
        assertEq(seller, address(0));
    }

    // --- Failing operations: each must revert with the given error ---

    function test_RevertWhen_NonOwnerLists() public {
        vm.expectRevert(abi.encodeWithSelector(SpecimenMarket.NotTokenOwner.selector, bob, 1));
        vm.prank(bob);
        market.list(1, PRICE);
    }

    function test_RevertWhen_ListingWithoutApproval() public {
        vm.expectRevert(abi.encodeWithSelector(SpecimenMarket.MarketNotApproved.selector, 1));
        vm.prank(alice);
        market.list(1, PRICE);
    }

    function test_RevertWhen_PriceIsZero() public {
        vm.prank(alice);
        nft.approve(address(market), 1);

        vm.expectRevert(SpecimenMarket.ZeroPrice.selector);
        vm.prank(alice);
        market.list(1, 0);
    }

    function test_RevertWhen_BuyingUnlistedToken() public {
        vm.expectRevert(abi.encodeWithSelector(SpecimenMarket.NotListed.selector, 1));
        vm.prank(bob);
        market.buy(1, PRICE);
    }

    function test_RevertWhen_BuyingCancelledListing() public {
        _listAsAlice(PRICE);
        vm.prank(alice);
        market.cancel(1);

        vm.prank(bob);
        pollen.approve(address(market), PRICE);

        vm.expectRevert(abi.encodeWithSelector(SpecimenMarket.NotListed.selector, 1));
        vm.prank(bob);
        market.buy(1, PRICE);
    }

    function test_RevertWhen_PriceChanged() public {
        _listAsAlice(PRICE);
        // Bob saw the 100 POLLEN price, but alice raised it to 200 in the meantime.
        vm.prank(alice);
        market.list(1, 2 * PRICE);

        // Bob approved plenty, yet he does not pay more than what he saw.
        vm.prank(bob);
        pollen.approve(address(market), 1000 ether);

        vm.expectRevert(abi.encodeWithSelector(SpecimenMarket.PriceMismatch.selector, PRICE, 2 * PRICE));
        vm.prank(bob);
        market.buy(1, PRICE);
    }

    function test_RevertWhen_AllowanceTooLow() public {
        _listAsAlice(PRICE);

        vm.prank(bob);
        pollen.approve(address(market), PRICE - 1);

        // POLLEN's error: the market (spender) has an allowance of PRICE - 1, but PRICE is needed.
        vm.expectRevert(
            abi.encodeWithSelector(IERC20Errors.ERC20InsufficientAllowance.selector, address(market), PRICE - 1, PRICE)
        );
        vm.prank(bob);
        market.buy(1, PRICE);

        // Because of the revert, the NFT did not move either.
        assertEq(nft.ownerOf(1), alice);
    }

    function test_RevertWhen_BalanceTooLow() public {
        _listAsAlice(PRICE);

        // Carol has no POLLEN; an allowance alone is not enough.
        vm.prank(carol);
        pollen.approve(address(market), PRICE);

        vm.expectRevert(abi.encodeWithSelector(IERC20Errors.ERC20InsufficientBalance.selector, carol, 0, PRICE));
        vm.prank(carol);
        market.buy(1, PRICE);
    }

    function test_RevertWhen_NonSellerCancels() public {
        _listAsAlice(PRICE);

        vm.expectRevert(abi.encodeWithSelector(SpecimenMarket.NotSeller.selector, bob, 1));
        vm.prank(bob);
        market.cancel(1);
    }

    function test_RevertWhen_SellerTransferredToken() public {
        _listAsAlice(PRICE);
        // After listing, alice hands the NFT over some other way.
        vm.prank(alice);
        nft.transferFrom(alice, carol, 1);

        vm.prank(bob);
        pollen.approve(address(market), PRICE);

        vm.expectRevert(abi.encodeWithSelector(SpecimenMarket.SellerNoLongerOwner.selector, alice, 1));
        vm.prank(bob);
        market.buy(1, PRICE);
    }
}

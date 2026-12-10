// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC721Errors} from "@openzeppelin/contracts/interfaces/draft-IERC6093.sol";
import {GardenSpecimens} from "../src/GardenSpecimens.sol";
import {Pollen} from "../src/Pollen.sol";
import {SpecimenAuction} from "../src/SpecimenAuction.sol";

/// @dev A bidder contract that cannot receive NFTs (it has no onERC721Received).
contract BidderWithoutReceiver {
    function bid(SpecimenAuction auction, IERC20 token, uint256 tokenId, uint256 amount) external {
        token.approve(address(auction), amount);
        auction.bid(tokenId, amount);
    }
}

contract SpecimenAuctionTest is Test {
    // The auction's events, declared here too so the test can expect them.
    event AuctionCreated(uint256 indexed tokenId, address indexed seller, uint256 minPrice, uint256 endTime);
    event BidPlaced(uint256 indexed tokenId, address indexed bidder, uint256 amount, uint256 endTime);
    event BidRefunded(uint256 indexed tokenId, address indexed bidder, uint256 amount);
    event AuctionCancelled(uint256 indexed tokenId, address indexed seller);
    event AuctionSettled(uint256 indexed tokenId, address indexed seller, address indexed winner, uint256 amount);

    GardenSpecimens nft;
    Pollen pollen;
    SpecimenAuction auction;

    address deployer = makeAddr("deployer");
    address alice = makeAddr("alice"); // seller: owns #1
    address bob = makeAddr("bob"); // bidder
    address carol = makeAddr("carol"); // bidder

    // The planned live test: 100 POLLEN minimum price, 20 minutes.
    uint256 constant MIN_PRICE = 100 ether;
    uint256 constant DURATION = 20 minutes;

    function setUp() public {
        vm.startPrank(deployer);
        nft = new GardenSpecimens();
        pollen = new Pollen();
        auction = new SpecimenAuction(nft, pollen);
        nft.safeMint(alice, "ipfs://test-cid/1.json");
        pollen.transfer(bob, 1000 ether);
        pollen.transfer(carol, 1000 ether);
        vm.stopPrank();

        // For simplicity the bidders approve without limit. On chain the frontend approves exactly the bid.
        vm.prank(bob);
        pollen.approve(address(auction), type(uint256).max);
        vm.prank(carol);
        pollen.approve(address(auction), type(uint256).max);
    }

    // Helper: alice approves #1 and puts it up for auction.
    function _create() internal returns (uint256 endTime) {
        vm.startPrank(alice);
        nft.approve(address(auction), 1);
        auction.createAuction(1, MIN_PRICE, DURATION);
        vm.stopPrank();
        return block.timestamp + DURATION;
    }

    function _bid(address bidder, uint256 amount) internal {
        vm.prank(bidder);
        auction.bid(1, amount);
    }

    function _endTime() internal view returns (uint256 endTime) {
        (, endTime,,,) = auction.auctions(1);
    }

    // --- Initial state ---

    function test_Constructor() public view {
        assertEq(address(auction.nft()), address(nft));
        assertEq(address(auction.token()), address(pollen));
    }

    // --- Start ---

    function test_CreateAuction() public {
        vm.prank(alice);
        nft.approve(address(auction), 1);

        vm.expectEmit(address(auction));
        emit AuctionCreated(1, alice, MIN_PRICE, block.timestamp + DURATION);
        vm.prank(alice);
        auction.createAuction(1, MIN_PRICE, DURATION);

        // The NFT is in escrow.
        assertEq(nft.ownerOf(1), address(auction));
        (address seller, uint256 endTime, uint256 minPrice, address highestBidder, uint256 highestBid) =
            auction.auctions(1);
        assertEq(seller, alice);
        assertEq(endTime, block.timestamp + DURATION);
        assertEq(minPrice, MIN_PRICE);
        assertEq(highestBidder, address(0));
        assertEq(highestBid, 0);
        assertEq(auction.minBid(1), MIN_PRICE);
    }

    function test_RevertWhen_CreateByNonOwner() public {
        vm.expectRevert(abi.encodeWithSelector(SpecimenAuction.NotTokenOwner.selector, bob, 1));
        vm.prank(bob);
        auction.createAuction(1, MIN_PRICE, DURATION);
    }

    function test_RevertWhen_CreateWithZeroPrice() public {
        vm.expectRevert(SpecimenAuction.ZeroPrice.selector);
        vm.prank(alice);
        auction.createAuction(1, 0, DURATION);
    }

    function test_RevertWhen_CreateWithInvalidDuration() public {
        vm.startPrank(alice);
        vm.expectRevert(abi.encodeWithSelector(SpecimenAuction.InvalidDuration.selector, 4 minutes));
        auction.createAuction(1, MIN_PRICE, 4 minutes);
        vm.expectRevert(abi.encodeWithSelector(SpecimenAuction.InvalidDuration.selector, 8 days));
        auction.createAuction(1, MIN_PRICE, 8 days);
        vm.stopPrank();
    }

    function test_RevertWhen_CreateWithoutApprove() public {
        // SPEC's error: the auction has no approval for the NFT.
        vm.expectRevert(abi.encodeWithSelector(IERC721Errors.ERC721InsufficientApproval.selector, address(auction), 1));
        vm.prank(alice);
        auction.createAuction(1, MIN_PRICE, DURATION);
    }

    // --- Bid ---

    function test_FirstBid() public {
        _create();
        vm.expectEmit(address(auction));
        emit BidPlaced(1, bob, MIN_PRICE, _endTime());
        _bid(bob, MIN_PRICE);

        assertEq(pollen.balanceOf(address(auction)), MIN_PRICE);
        assertEq(pollen.balanceOf(bob), 1000 ether - MIN_PRICE);
        // The next bid is at least 5% more: 105 POLLEN.
        assertEq(auction.minBid(1), 105 ether);
    }

    function test_OutbidRefundsPreviousBidder() public {
        _create();
        _bid(bob, 100 ether);

        vm.expectEmit(address(auction));
        emit BidRefunded(1, bob, 100 ether);
        _bid(carol, 110 ether);

        // bob got his 100 back at once; the contract holds only carol's bid.
        assertEq(pollen.balanceOf(bob), 1000 ether);
        assertEq(pollen.balanceOf(carol), 890 ether);
        assertEq(pollen.balanceOf(address(auction)), 110 ether);
        (,,, address highestBidder, uint256 highestBid) = auction.auctions(1);
        assertEq(highestBidder, carol);
        assertEq(highestBid, 110 ether);
        assertEq(auction.minBid(1), 115.5 ether);
    }

    function test_HighestBidderCanRaise() public {
        _create();
        _bid(bob, 100 ether);
        _bid(bob, 105 ether);
        assertEq(pollen.balanceOf(bob), 1000 ether - 105 ether);
        assertEq(pollen.balanceOf(address(auction)), 105 ether);
    }

    function test_EarlyBidKeepsDeadline() public {
        uint256 endTime = _create();
        vm.warp(endTime - 6 minutes);
        _bid(bob, MIN_PRICE);
        assertEq(_endTime(), endTime);
    }

    function test_LateBidExtendsDeadline() public {
        uint256 endTime = _create();
        // 1 minute before the end: the deadline becomes 5 minutes after the bid.
        vm.warp(endTime - 1 minutes);
        _bid(bob, MIN_PRICE);
        assertEq(_endTime(), endTime + 4 minutes);

        // Bidding still works after the original deadline, as long as the new one has not passed.
        vm.warp(endTime + 3 minutes);
        _bid(carol, 105 ether);
        assertEq(_endTime(), endTime + 8 minutes);
    }

    function test_RevertWhen_BidBelowMinimum() public {
        _create();
        vm.expectRevert(abi.encodeWithSelector(SpecimenAuction.BidTooLow.selector, MIN_PRICE, 99 ether));
        _bid(bob, 99 ether);
    }

    function test_RevertWhen_BidBelowIncrement() public {
        _create();
        _bid(bob, 100 ether);
        vm.expectRevert(abi.encodeWithSelector(SpecimenAuction.BidTooLow.selector, 105 ether, 104 ether));
        _bid(carol, 104 ether);
    }

    function test_RevertWhen_SellerBids() public {
        _create();
        vm.expectRevert(SpecimenAuction.SellerCannotBid.selector);
        _bid(alice, MIN_PRICE);
    }

    function test_RevertWhen_BidAfterEnd() public {
        uint256 endTime = _create();
        vm.warp(endTime);
        vm.expectRevert(abi.encodeWithSelector(SpecimenAuction.AuctionEnded.selector, 1, endTime));
        _bid(bob, MIN_PRICE);
    }

    function test_RevertWhen_BidWithoutAuction() public {
        vm.expectRevert(abi.encodeWithSelector(SpecimenAuction.NoAuction.selector, 1));
        _bid(bob, MIN_PRICE);
    }

    function test_SmallestIncrementIsOneUnit() public {
        // For tiny bids 5% would round to 0; rounding up means at least 1 unit more is required.
        vm.startPrank(alice);
        nft.approve(address(auction), 1);
        auction.createAuction(1, 10, DURATION);
        vm.stopPrank();
        _bid(bob, 10);
        assertEq(auction.minBid(1), 11);
    }

    // --- Settle ---

    function test_SettleWithBids() public {
        uint256 endTime = _create();
        _bid(bob, 100 ether);
        _bid(carol, 110 ether);
        vm.warp(endTime);

        vm.expectEmit(address(auction));
        emit AuctionSettled(1, alice, carol, 110 ether);
        // Anyone can settle; here an outsider (the deployer).
        vm.prank(deployer);
        auction.settle(1);

        assertEq(nft.ownerOf(1), carol);
        assertEq(pollen.balanceOf(alice), 110 ether);
        assertEq(pollen.balanceOf(address(auction)), 0);
        (address seller,,,,) = auction.auctions(1);
        assertEq(seller, address(0));
    }

    function test_SettleWithoutBidsReturnsNft() public {
        uint256 endTime = _create();
        vm.warp(endTime);
        vm.expectEmit(address(auction));
        emit AuctionSettled(1, alice, address(0), 0);
        auction.settle(1);
        assertEq(nft.ownerOf(1), alice);
    }

    function test_RevertWhen_SettleBeforeEnd() public {
        uint256 endTime = _create();
        vm.warp(endTime - 1);
        vm.expectRevert(abi.encodeWithSelector(SpecimenAuction.AuctionNotEnded.selector, 1, endTime));
        auction.settle(1);
    }

    function test_RevertWhen_SettleTwice() public {
        uint256 endTime = _create();
        vm.warp(endTime);
        auction.settle(1);
        vm.expectRevert(abi.encodeWithSelector(SpecimenAuction.NoAuction.selector, 1));
        auction.settle(1);
    }

    function test_WinnerCanAuctionAgain() public {
        uint256 endTime = _create();
        _bid(bob, 100 ether);
        vm.warp(endTime);
        auction.settle(1);

        vm.startPrank(bob);
        nft.approve(address(auction), 1);
        auction.createAuction(1, 200 ether, DURATION);
        vm.stopPrank();
        assertEq(nft.ownerOf(1), address(auction));
    }

    function test_WinnerWithoutReceiverDoesNotBlockSettle() public {
        // The winner is a contract that cannot receive NFTs. Thanks to the plain transferFrom, settling still
        // works and the seller gets paid. (With safeTransferFrom everything would be stuck here.)
        BidderWithoutReceiver contractBidder = new BidderWithoutReceiver();
        vm.prank(deployer);
        pollen.transfer(address(contractBidder), 100 ether);
        uint256 endTime = _create();
        contractBidder.bid(auction, pollen, 1, 100 ether);
        vm.warp(endTime);

        auction.settle(1);
        assertEq(nft.ownerOf(1), address(contractBidder));
        assertEq(pollen.balanceOf(alice), 100 ether);
    }

    // --- Cancel ---

    function test_CancelWithoutBids() public {
        _create();
        vm.expectEmit(address(auction));
        emit AuctionCancelled(1, alice);
        vm.prank(alice);
        auction.cancel(1);
        assertEq(nft.ownerOf(1), alice);
    }

    function test_RevertWhen_CancelWithBids() public {
        _create();
        _bid(bob, MIN_PRICE);
        vm.expectRevert(abi.encodeWithSelector(SpecimenAuction.HasBids.selector, 1));
        vm.prank(alice);
        auction.cancel(1);
    }

    function test_RevertWhen_CancelByNonSeller() public {
        _create();
        vm.expectRevert(abi.encodeWithSelector(SpecimenAuction.NotSeller.selector, bob, 1));
        vm.prank(bob);
        auction.cancel(1);
    }

    // --- Random input test (fuzz) ---

    /// However many bids come in turn, the contract always holds exactly the highest bid,
    /// and the bidders' POLLEN plus the contract's stays constant (nobody wins or loses by bidding).
    function testFuzz_BalanceEqualsHighestBid(uint256[8] memory raises) public {
        _create();
        for (uint256 i = 0; i < raises.length; i++) {
            uint256 amount = auction.minBid(1) + bound(raises[i], 0, 20 ether);
            address bidder = i % 2 == 0 ? bob : carol;
            if (pollen.balanceOf(bidder) < amount) break;
            _bid(bidder, amount);

            (,,,, uint256 highestBid) = auction.auctions(1);
            assertEq(pollen.balanceOf(address(auction)), highestBid);
            assertEq(pollen.balanceOf(bob) + pollen.balanceOf(carol) + highestBid, 2000 ether);
        }
    }
}

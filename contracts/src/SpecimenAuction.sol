// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

/// @title Specimen Auction
/// @notice Open ("English") auction: SPEC NFTs for POLLEN. Bids go up, and after the deadline the highest bid
///         wins. The NFT is held in escrow here for the auction, the bids' POLLEN is held here too, and an
///         outbid bidder gets their bid back immediately.
/// @dev Rules: the first bid is at least the minimum price, every further bid is at least 5% above the previous
///      one; the seller cannot bid; a bid in the last 5 minutes pushes the deadline out by 5 minutes. Without bids
///      the seller can cancel the auction. After the deadline anyone can settle it.
contract SpecimenAuction is ReentrancyGuard {
    using SafeERC20 for IERC20;

    struct Auction {
        address seller; // zero address when there is no auction
        uint256 endTime; // Unix time, seconds
        uint256 minPrice; // POLLEN in base units (1 POLLEN = 10^18)
        address highestBidder; // zero address while there is no bid
        uint256 highestBid;
    }

    uint256 public constant MIN_DURATION = 5 minutes;
    uint256 public constant MAX_DURATION = 7 days;
    /// @notice If less than this is left before the deadline, a bid moves the deadline to this long after the bid.
    ///         That way a last-second bid still leaves the others time to answer.
    uint256 public constant EXTENSION = 5 minutes;
    uint256 public constant MIN_INCREMENT_PERCENT = 5;

    /// @notice The collection (SPEC) and the payment token (POLLEN). Fixed at deployment.
    IERC721 public immutable nft;
    IERC20 public immutable token;

    /// @notice tokenId => auction. An NFT can have only one auction at a time, because the NFT is in escrow.
    mapping(uint256 tokenId => Auction) public auctions;

    event AuctionCreated(uint256 indexed tokenId, address indexed seller, uint256 minPrice, uint256 endTime);
    event BidPlaced(uint256 indexed tokenId, address indexed bidder, uint256 amount, uint256 endTime);
    event BidRefunded(uint256 indexed tokenId, address indexed bidder, uint256 amount);
    event AuctionCancelled(uint256 indexed tokenId, address indexed seller);
    event AuctionSettled(uint256 indexed tokenId, address indexed seller, address indexed winner, uint256 amount);

    error NotTokenOwner(address account, uint256 tokenId);
    error ZeroPrice();
    error InvalidDuration(uint256 duration);
    error NoAuction(uint256 tokenId);
    error AuctionEnded(uint256 tokenId, uint256 endTime);
    error AuctionNotEnded(uint256 tokenId, uint256 endTime);
    error SellerCannotBid();
    error BidTooLow(uint256 minimum, uint256 amount);
    error NotSeller(address account, uint256 tokenId);
    error HasBids(uint256 tokenId);

    constructor(IERC721 nft_, IERC20 token_) {
        nft = nft_;
        token = token_;
    }

    /// @notice The smallest acceptable next bid: the minimum price for the first bid, after that the highest
    ///         bid + 5%, rounded up, so it is always at least 1 unit more.
    function minBid(uint256 tokenId) public view returns (uint256) {
        Auction storage a = auctions[tokenId];
        if (a.seller == address(0)) revert NoAuction(tokenId);
        if (a.highestBidder == address(0)) return a.minPrice;
        return a.highestBid + Math.ceilDiv(a.highestBid * MIN_INCREMENT_PERCENT, 100);
    }

    /// @notice Starts an auction: NFT `tokenId` can be bid on for `duration` seconds, for at least `minPrice` POLLEN.
    /// @dev The owner must approve first: nft.approve(auction, tokenId). The NFT moves here into escrow.
    function createAuction(uint256 tokenId, uint256 minPrice, uint256 duration) external nonReentrant {
        if (nft.ownerOf(tokenId) != msg.sender) revert NotTokenOwner(msg.sender, tokenId);
        if (minPrice == 0) revert ZeroPrice();
        if (duration < MIN_DURATION || duration > MAX_DURATION) revert InvalidDuration(duration);

        uint256 endTime = block.timestamp + duration;
        auctions[tokenId] = Auction(msg.sender, endTime, minPrice, address(0), 0);
        emit AuctionCreated(tokenId, msg.sender, minPrice, endTime);
        nft.transferFrom(msg.sender, address(this), tokenId);
    }

    /// @notice Bid `amount` POLLEN on the auction of `tokenId`. The previous highest bidder is refunded at once.
    ///         The highest bidder can raise too: they get their old bid back.
    /// @dev The bidder must approve the amount first: token.approve(auction, amount).
    ///      Refunding here is safe because an ERC-20 transfer does not call the recipient, so one bidder cannot
    ///      block the others' bids. With the native coin (HYPE) this would need a separate withdrawal (pull).
    function bid(uint256 tokenId, uint256 amount) external nonReentrant {
        Auction storage a = auctions[tokenId];
        if (a.seller == address(0)) revert NoAuction(tokenId);
        if (block.timestamp >= a.endTime) revert AuctionEnded(tokenId, a.endTime);
        if (msg.sender == a.seller) revert SellerCannotBid();
        uint256 minimum = minBid(tokenId);
        if (amount < minimum) revert BidTooLow(minimum, amount);

        address previousBidder = a.highestBidder;
        uint256 previousBid = a.highestBid;
        a.highestBidder = msg.sender;
        a.highestBid = amount;
        if (a.endTime - block.timestamp < EXTENSION) a.endTime = block.timestamp + EXTENSION;
        emit BidPlaced(tokenId, msg.sender, amount, a.endTime);
        if (previousBidder != address(0)) emit BidRefunded(tokenId, previousBidder, previousBid);

        // Own state first, token transfers after ("checks-effects-interactions").
        token.safeTransferFrom(msg.sender, address(this), amount);
        if (previousBidder != address(0)) token.safeTransfer(previousBidder, previousBid);
    }

    /// @notice Cancel: seller only, and only while there is no bid. The NFT goes back to the seller.
    function cancel(uint256 tokenId) external nonReentrant {
        Auction memory a = auctions[tokenId];
        if (a.seller != msg.sender) revert NotSeller(msg.sender, tokenId);
        if (a.highestBidder != address(0)) revert HasBids(tokenId);

        delete auctions[tokenId];
        emit AuctionCancelled(tokenId, msg.sender);
        nft.transferFrom(address(this), msg.sender, tokenId);
    }

    /// @notice Settles the auction after the deadline; anyone can call it. The NFT goes to the winner, the POLLEN
    ///         to the seller. Without bids the NFT goes back to the seller.
    /// @dev The NFT leaves with a plain transferFrom, not safeTransferFrom: a winner contract that cannot receive
    ///      NFTs must not be able to block the settlement, and with it the seller's payout.
    function settle(uint256 tokenId) external nonReentrant {
        Auction memory a = auctions[tokenId];
        if (a.seller == address(0)) revert NoAuction(tokenId);
        if (block.timestamp < a.endTime) revert AuctionNotEnded(tokenId, a.endTime);

        delete auctions[tokenId];
        emit AuctionSettled(tokenId, a.seller, a.highestBidder, a.highestBid);
        if (a.highestBidder == address(0)) {
            nft.transferFrom(address(this), a.seller, tokenId);
        } else {
            nft.transferFrom(address(this), a.highestBidder, tokenId);
            token.safeTransfer(a.seller, a.highestBid);
        }
    }
}

// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";

/// @title Specimen Market
/// @notice Fixed-price market: SPEC NFTs for POLLEN. The market holds nothing: the NFT stays with the seller
///         until the sale, and the POLLEN goes straight from the buyer to the seller.
contract SpecimenMarket {
    // SafeERC20 also reverts when a token returns false instead of reverting.
    // POLLEN (OpenZeppelin ERC20) reverts anyway, but this is the usual safe form.
    using SafeERC20 for IERC20;

    struct Listing {
        address seller;
        uint256 price; // POLLEN in base units (1 POLLEN = 10^18)
    }

    /// @notice The collection (SPEC) and the payment token (POLLEN). Fixed at deployment.
    IERC721 public immutable nft;
    IERC20 public immutable token;

    /// @notice tokenId => listing. Without a listing the seller is the zero address and the price is 0.
    mapping(uint256 tokenId => Listing) public listings;

    event Listed(uint256 indexed tokenId, address indexed seller, uint256 price);
    event Cancelled(uint256 indexed tokenId, address indexed seller);
    event Sold(uint256 indexed tokenId, address indexed seller, address indexed buyer, uint256 price);

    error NotTokenOwner(address account, uint256 tokenId);
    error MarketNotApproved(uint256 tokenId);
    error ZeroPrice();
    error NotListed(uint256 tokenId);
    error NotSeller(address account, uint256 tokenId);
    error PriceMismatch(uint256 expected, uint256 actual);
    error SellerNoLongerOwner(address seller, uint256 tokenId);

    constructor(IERC721 nft_, IERC20 token_) {
        nft = nft_;
        token = token_;
    }

    /// @notice Lists NFT `tokenId` for `price` POLLEN. Calling it again updates the price.
    /// @dev The owner must first approve the market for this NFT: nft.approve(market, tokenId).
    ///      That way, at listing time, the market is sure it can hand the NFT over to a buyer.
    function list(uint256 tokenId, uint256 price) external {
        if (nft.ownerOf(tokenId) != msg.sender) revert NotTokenOwner(msg.sender, tokenId);
        if (nft.getApproved(tokenId) != address(this)) revert MarketNotApproved(tokenId);
        if (price == 0) revert ZeroPrice();

        listings[tokenId] = Listing(msg.sender, price);
        emit Listed(tokenId, msg.sender, price);
    }

    /// @notice Cancels the listing. Only the seller can call it.
    /// @dev The market's NFT approval stays, but without a listing the market never moves the NFT.
    function cancel(uint256 tokenId) external {
        if (listings[tokenId].seller != msg.sender) revert NotSeller(msg.sender, tokenId);

        delete listings[tokenId];
        emit Cancelled(tokenId, msg.sender);
    }

    /// @notice Buys NFT `tokenId`. `expectedPrice` is the price the buyer saw: if the seller changed it in the
    ///         meantime, the purchase does not happen.
    /// @dev The buyer must first approve the price to the market: token.approve(market, price).
    function buy(uint256 tokenId, uint256 expectedPrice) external {
        Listing memory listing = listings[tokenId];
        if (listing.price == 0) revert NotListed(tokenId);
        if (listing.price != expectedPrice) revert PriceMismatch(expectedPrice, listing.price);
        // If the seller got rid of the NFT some other way, the old listing is no longer valid.
        if (nft.ownerOf(tokenId) != listing.seller) revert SellerNoLongerOwner(listing.seller, tokenId);

        // Delete the listing first, then call other contracts. safeTransferFrom calls the buyer if it is a
        // contract; if it called buy again from there, the listing would already be gone.
        delete listings[tokenId];
        emit Sold(tokenId, listing.seller, msg.sender, listing.price);

        // Both move in one transaction: if either reverts, neither happens.
        token.safeTransferFrom(msg.sender, listing.seller, listing.price);
        nft.safeTransferFrom(listing.seller, msg.sender, tokenId);
    }
}

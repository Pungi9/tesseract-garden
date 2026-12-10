// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {ERC721URIStorage} from "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// @title Garden Specimens (SPEC)
/// @notice ERC-721 collection. Only the owner (the deployer) can mint, and every token gets its own metadata URI
///         at mint time (e.g. ipfs://<CID>).
contract GardenSpecimens is ERC721URIStorage, Ownable {
    /// @dev The next tokenId to mint. Numbering starts at 1, so the first NFT is #1.
    uint256 private _nextTokenId = 1;

    constructor() ERC721("Garden Specimens", "SPEC") Ownable(msg.sender) {}

    /// @notice Mints a new NFT to `to` with metadata URI `uri`. Owner only.
    /// @dev _safeMint rejects a contract that cannot receive NFTs, so a token cannot get stuck at an address
    ///      that has no way to move it out.
    function safeMint(address to, string memory uri) public onlyOwner returns (uint256) {
        uint256 tokenId = _nextTokenId++;
        _safeMint(to, tokenId);
        _setTokenURI(tokenId, uri);
        return tokenId;
    }
}

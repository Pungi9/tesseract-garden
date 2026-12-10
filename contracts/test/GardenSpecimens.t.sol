// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC721Errors} from "@openzeppelin/contracts/interfaces/draft-IERC6093.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {GardenSpecimens} from "../src/GardenSpecimens.sol";

contract GardenSpecimensTest is Test {
    // The ERC-721 Transfer event. Unlike ERC-20, the third field is indexed too,
    // so events can be filtered by tokenId.
    event Transfer(address indexed from, address indexed to, uint256 indexed tokenId);

    GardenSpecimens nft;

    address deployer = makeAddr("deployer");
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");

    // Made-up metadata URI: the contract does not check it, it only stores it.
    string constant URI_1 = "ipfs://test-cid/1.json";

    function setUp() public {
        vm.prank(deployer);
        nft = new GardenSpecimens();
    }

    // Helper: the deployer mints NFT #1 to alice.
    function _mintToAlice() internal {
        vm.prank(deployer);
        nft.safeMint(alice, URI_1);
    }

    // --- Initial state ---

    function test_Metadata() public view {
        assertEq(nft.name(), "Garden Specimens");
        assertEq(nft.symbol(), "SPEC");
        assertEq(nft.owner(), deployer);
    }

    // --- Successful operations ---

    function test_SafeMint() public {
        // A mint is a Transfer event too, only the sender is the zero address.
        vm.expectEmit(address(nft));
        emit Transfer(address(0), alice, 1);

        vm.prank(deployer);
        uint256 tokenId = nft.safeMint(alice, URI_1);

        assertEq(tokenId, 1);
        assertEq(nft.ownerOf(1), alice);
        assertEq(nft.balanceOf(alice), 1);
        assertEq(nft.tokenURI(1), URI_1);
    }

    function test_TokenIdsIncrease() public {
        // vm.startPrank: every call until stopPrank is sent by the deployer.
        vm.startPrank(deployer);
        assertEq(nft.safeMint(alice, URI_1), 1);
        assertEq(nft.safeMint(bob, "ipfs://test-cid/2.json"), 2);
        vm.stopPrank();

        assertEq(nft.tokenURI(2), "ipfs://test-cid/2.json");
    }

    function test_TransferFrom() public {
        _mintToAlice();

        vm.prank(alice);
        nft.transferFrom(alice, bob, 1);

        assertEq(nft.ownerOf(1), bob);
        assertEq(nft.balanceOf(alice), 0);
        assertEq(nft.balanceOf(bob), 1);
    }

    function test_ApproveAndTransferFrom() public {
        _mintToAlice();

        // Alice allows bob to move NFT #1.
        vm.prank(alice);
        nft.approve(bob, 1);
        assertEq(nft.getApproved(1), bob);

        vm.prank(bob);
        nft.transferFrom(alice, bob, 1);

        assertEq(nft.ownerOf(1), bob);
        // A transfer clears the approval; it does not carry over to the new owner.
        assertEq(nft.getApproved(1), address(0));
    }

    // --- Failing operations: each must revert with the given error ---

    function test_RevertWhen_NonOwnerMints() public {
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice));
        vm.prank(alice);
        nft.safeMint(alice, URI_1);
    }

    function test_RevertWhen_TransferringSomeoneElsesToken() public {
        _mintToAlice();

        // Bob tries to take alice's NFT without approval.
        vm.expectRevert(abi.encodeWithSelector(IERC721Errors.ERC721InsufficientApproval.selector, bob, 1));
        vm.prank(bob);
        nft.transferFrom(alice, bob, 1);
    }

    function test_RevertWhen_TokenDoesNotExist() public {
        vm.expectRevert(abi.encodeWithSelector(IERC721Errors.ERC721NonexistentToken.selector, 99));
        nft.tokenURI(99);
    }

    function test_RevertWhen_SafeMintToNonReceiverContract() public {
        // The NFT contract itself cannot receive NFTs (it has no onERC721Received),
        // so _safeMint rejects it.
        vm.expectRevert(abi.encodeWithSelector(IERC721Errors.ERC721InvalidReceiver.selector, address(nft)));
        vm.prank(deployer);
        nft.safeMint(address(nft), URI_1);
    }
}

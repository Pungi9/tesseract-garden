// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {GardenSpecimens} from "../src/GardenSpecimens.sol";

/// @notice Mints the first Garden Specimens: #1-#5 to the deployer, #6-#7 to demo-1. The metadata of specimen n is
///         docs/specimens/<n>.json; it goes on chain as a data: URI (base64), because the block explorer always
///         opens on-chain metadata but often fails on ipfs:// links. The image is an https link to the images' IPFS
///         folder through the Pinata gateway.
///         Specimen #8 is minted on the NFT page (Operations view), so the page's mint form is used for real too.
///         Run once, from contracts/, with the deployer's wallet (the collection's owner):
///         forge script script/MintSpecimens.s.sol --rpc-url elysium --account gardener --broadcast --slow
///         A second run stops at once: token #1 already exists.
/// @dev On a local anvil chain (31337) #6-#7 go to anvil's second default account instead of demo-1, so the
///      local tests can act with them.
contract MintSpecimens is Script {
    uint256 constant COUNT = 7;
    uint256 constant FIRST_TO_DEMO = 6;
    address constant DEMO_1 = 0x2C0dD12049d7ec7aA71Df4E4E3C47b9aF97719b9;
    address constant ANVIL_1 = 0x70997970C51812dc3A010C7d01b50e0d17dc79C8;

    function run() external {
        string memory root = string.concat(vm.projectRoot(), "/../docs/");
        string memory json = vm.readFile(string.concat(root, "deployments/", vm.toString(block.chainid), ".json"));
        GardenSpecimens specimens = GardenSpecimens(vm.parseJsonAddress(json, ".specimens"));

        // ownerOf reverts for a token that does not exist yet; if #1 has an owner, the mint already ran.
        try specimens.ownerOf(1) returns (address) {
            revert("Already minted: token #1 exists");
        } catch {}

        address demo = block.chainid == 31337 ? ANVIL_1 : DEMO_1;
        vm.startBroadcast();
        (, address deployer,) = vm.readCallers();
        for (uint256 n = 1; n <= COUNT; n++) {
            string memory metadata = vm.readFile(string.concat(root, "specimens/", vm.toString(n), ".json"));
            string memory uri = string.concat("data:application/json;base64,", vm.toBase64(metadata));
            uint256 tokenId = specimens.safeMint(n < FIRST_TO_DEMO ? deployer : demo, uri);
            require(tokenId == n, "Unexpected token id");
        }
        vm.stopBroadcast();

        console.log("Minted #1-#5 to", deployer);
        console.log("Minted #6-#7 to", demo);
    }
}

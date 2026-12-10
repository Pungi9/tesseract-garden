// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @title Nectar (NECTAR)
/// @notice A second test token, paired with POLLEN in the factory pools. Fixed supply: everything is minted to
///         the deployer, there is no later minting. Anyone could deploy another token with the same name: a token
///         is identified by its address, not by its name.
contract Nectar is ERC20 {
    /// @notice 1,000,000 NECTAR with 18 decimals.
    uint256 public constant INITIAL_SUPPLY = 1_000_000 * 10 ** 18;

    constructor() ERC20("Nectar", "NECTAR") {
        _mint(msg.sender, INITIAL_SUPPLY);
    }
}

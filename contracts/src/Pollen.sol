// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @title Pollen (POLLEN)
/// @notice The garden's main test token: market prices, auction bids, staking rewards, seed pod price, faucet.
///         Fixed supply: everything is minted to the deployer, there is no later minting.
contract Pollen is ERC20 {
    /// @notice 10,000,000 POLLEN with 18 decimals (1 POLLEN = 10^18 base units).
    uint256 public constant INITIAL_SUPPLY = 10_000_000 * 10 ** 18;

    constructor() ERC20("Pollen", "POLLEN") {
        _mint(msg.sender, INITIAL_SUPPLY);
    }
}

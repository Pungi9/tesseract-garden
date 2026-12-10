// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @title Launch Token
/// @notice The token the launcher (TokenLauncher) creates for every launch.
/// @dev Deliberately simple: the whole supply is minted once, at creation, to `to` (the launcher). No owner,
///      no later minting, no transfer fee. 18 decimals, the ERC-20 default.
contract LaunchToken is ERC20 {
    constructor(string memory name_, string memory symbol_, uint256 supply, address to) ERC20(name_, symbol_) {
        _mint(to, supply);
    }
}

// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/// @title Faucet
/// @notice Hands out a fixed amount of a test token (POLLEN) to each address, once per cooldown (24 hours).
/// @dev No owner: anyone can refill it with a plain token transfer. Anyone can also claim again from new
///      addresses; on a testnet that is acceptable.
contract Faucet {
    using SafeERC20 for IERC20;

    /// @notice The token handed out, the amount per claim and the cooldown in seconds. Fixed at deployment.
    IERC20 public immutable token;
    uint256 public immutable amount;
    uint256 public immutable cooldown;

    /// @notice Time of each address's last claim (block time). 0 = never claimed.
    mapping(address account => uint256) public lastClaimAt;

    event Claimed(address indexed account, uint256 amount);

    error ZeroAddress();
    error ZeroAmount();
    error TooEarly(uint256 nextClaimAt);
    error FaucetEmpty();

    constructor(IERC20 token_, uint256 amount_, uint256 cooldown_) {
        if (address(token_) == address(0)) revert ZeroAddress();
        if (amount_ == 0) revert ZeroAmount();
        token = token_;
        amount = amount_;
        cooldown = cooldown_;
    }

    /// @notice When `account` can claim next. 0 = it has never claimed, so it can claim now.
    function nextClaimAt(address account) public view returns (uint256) {
        uint256 last = lastClaimAt[account];
        return last == 0 ? 0 : last + cooldown;
    }

    /// @notice Sends `amount` tokens to the caller, at most once per cooldown.
    function claim() external {
        uint256 next = nextClaimAt(msg.sender);
        if (block.timestamp < next) revert TooEarly(next);
        if (token.balanceOf(address(this)) < amount) revert FaucetEmpty();

        lastClaimAt[msg.sender] = block.timestamp;
        emit Claimed(msg.sender, amount);
        token.safeTransfer(msg.sender, amount);
    }
}

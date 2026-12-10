// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @title Curve Token
/// @notice The token of the bonding-curve launcher (BondingCurve). The whole supply belongs to the curve at creation.
///         No owner, no later minting, no transfer fee.
/// @dev Until the curve graduates (`open()`), the token cannot be sent to an address with code, except the curve
///      and EIP-7702 accounts. So nobody can seed a pool with this token before graduation, and the curve can open
///      the pool at its own price. Wallet-to-wallet transfers work before graduation too.
contract CurveToken is ERC20 {
    /// @notice The curve that created the token. Only it can open the token.
    address public immutable curve;

    /// @notice True once the curve has graduated: from then on the token can be sent anywhere.
    bool public opened;

    event Opened();

    error NotCurve(address caller);
    error TransferToContractBlocked(address to);

    constructor(string memory name_, string memory symbol_, uint256 supply) ERC20(name_, symbol_) {
        curve = msg.sender;
        _mint(msg.sender, supply);
    }

    /// @notice Opens the token at graduation: from then on it can be sent to contracts too. Curve only.
    function open() external {
        if (msg.sender != curve) revert NotCurve(msg.sender);
        opened = true;
        emit Opened();
    }

    /// @dev Before opening, the recipient must be an address without code, the curve, or a 7702 account.
    function _update(address from, address to, uint256 value) internal override {
        if (!opened && to != curve && to.code.length != 0 && !_isDelegatedAccount(to)) {
            revert TransferToContractBlocked(to);
        }
        super._update(from, to, value);
    }

    /// @dev EIP-7702 account: its code is exactly 23 bytes, 0xef0100 + the delegate contract's address. A contract
    ///      cannot be deployed with code starting with 0xef (EIP-3541), so this pattern only occurs on 7702 accounts.
    function _isDelegatedAccount(address account) private view returns (bool) {
        if (account.code.length != 23) return false;
        return bytes3(account.code) == 0xef0100;
    }
}

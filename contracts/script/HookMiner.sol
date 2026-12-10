// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Hooks} from "v4-core/libraries/Hooks.sol";

/// @notice Finds a salt for the hook: a CREATE2 address whose lowest 14 bits are exactly the hook's flag bits.
library HookMiner {
    /// @notice The hook's two flags: beforeInitialize (1 << 13) and beforeSwap (1 << 7), together 0x2080.
    uint160 internal constant FLAGS = Hooks.BEFORE_INITIALIZE_FLAG | Hooks.BEFORE_SWAP_FLAG;

    /// @param deployer the address that runs CREATE2 (the CREATE2 deployer in a script, the test contract in tests)
    /// @param initCodeHash hash of the hook's creation code with its constructor arguments
    function find(address deployer, bytes32 initCodeHash) internal pure returns (bytes32 salt, address hook) {
        for (uint256 i;; ++i) {
            salt = bytes32(i);
            hook = address(uint160(uint256(keccak256(abi.encodePacked(bytes1(0xff), deployer, salt, initCodeHash)))));
            if (uint160(hook) & Hooks.ALL_HOOK_MASK == FLAGS) return (salt, hook);
        }
    }
}

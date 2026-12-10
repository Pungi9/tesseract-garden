// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {GardenPair} from "./GardenPair.sol";

/// @title Garden Factory
/// @notice Pool factory in the style of Uniswap V2: anyone can open a pool for any two tokens, one per pair.
///         The factory owner is the operator. The owner cannot disable a pool or touch the liquidity, but can
///         switch the protocol fee on and off, for all pools at once, and collects it.
/// @dev Pools are created with CREATE2, salted with the sorted token pair. A pool's address depends only on the
///      factory address, the pair and the pool code, so it can be computed before creation.
contract GardenFactory is Ownable {
    /// @notice The protocol fee is 1/n of the swap fee, where n is between 4 and 10 (as in Uniswap V3), or 0 = off.
    uint8 public constant MIN_PROTOCOL_FEE_DIVISOR = 4;
    uint8 public constant MAX_PROTOCOL_FEE_DIVISOR = 10;

    /// @notice The protocol fee divisor (n). Starts at 0, i.e. no protocol fee.
    uint8 public protocolFeeDivisor;

    /// @notice The pool of a pair, in both token orders. Zero address if there is none.
    mapping(address => mapping(address => address)) public getPool;
    /// @notice All pools, in creation order.
    address[] public allPools;

    event PoolCreated(address indexed token0, address indexed token1, address pool, uint256 poolCount);
    event ProtocolFeeDivisorChanged(uint8 oldDivisor, uint8 newDivisor);

    error IdenticalTokens();
    error ZeroAddress();
    error PoolExists(address pool);
    error InvalidProtocolFeeDivisor(uint8 divisor);

    constructor() Ownable(msg.sender) {}

    function allPoolsLength() external view returns (uint256) {
        return allPools.length;
    }

    /// @notice Opens a pool for two tokens. No permission needed, anyone can call it. The pool starts empty.
    function createPool(address tokenA, address tokenB) external returns (address pool) {
        if (tokenA == tokenB) revert IdenticalTokens();
        (address token0, address token1) = tokenA < tokenB ? (tokenA, tokenB) : (tokenB, tokenA);
        if (token0 == address(0)) revert ZeroAddress();
        if (getPool[token0][token1] != address(0)) revert PoolExists(getPool[token0][token1]);

        bytes32 salt = keccak256(abi.encode(token0, token1));
        pool = address(new GardenPair{salt: salt}(IERC20(token0), IERC20(token1)));
        getPool[token0][token1] = pool;
        getPool[token1][token0] = pool;
        allPools.push(pool);
        emit PoolCreated(token0, token1, pool, allPools.length);
    }

    /// @notice Sets the protocol fee: 0 = off, 4–10 = 1/n of the swap fee. Applies to every pool immediately.
    function setProtocolFeeDivisor(uint8 divisor) external onlyOwner {
        if (divisor != 0 && (divisor < MIN_PROTOCOL_FEE_DIVISOR || divisor > MAX_PROTOCOL_FEE_DIVISOR)) {
            revert InvalidProtocolFeeDivisor(divisor);
        }
        emit ProtocolFeeDivisorChanged(protocolFeeDivisor, divisor);
        protocolFeeDivisor = divisor;
    }
}

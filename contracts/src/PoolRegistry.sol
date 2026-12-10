// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// @notice The one factory function the registry uses.
interface IPoolFactory {
    function getPool(address tokenA, address tokenB) external view returns (address);
}

/// @notice The three pool functions the registry uses.
interface IListedPool {
    function token0() external view returns (address);
    function token1() external view returns (address);
    function balanceOf(address account) external view returns (uint256);
}

/// @title Pool Registry
/// @notice Listing contract: which of the factory's pools the operator (the owner) has approved.
///         The factory is open, anyone can open a pool in it. This contract only records which pools the
///         frontend shows as "listed". It has no effect on the pools: an unlisted pool works just the same.
/// @dev States: none → requested (by an LP) → listed or rejected (the owner decides).
///      The owner can list without a request, and after a rejection too. After delisting the pool is "none" again.
///      The reason for a rejection or delisting is only in the event; the contract does not store it.
contract PoolRegistry is Ownable {
    enum Status {
        None,
        Pending,
        Listed,
        Rejected
    }

    /// @notice A pool's listing data. The three fields fit in one storage slot.
    struct Listing {
        Status status;
        address requester; // who requested it; 0 if the owner listed it without a request
        uint64 updatedAt; // time of the last change (block time)
    }

    /// @notice The factory whose pools the registry knows. Fixed at deployment.
    address public immutable factory;

    /// @notice Listing data per pool address.
    mapping(address => Listing) public listings;

    event ListingRequested(address indexed pool, address indexed requester);
    event ListingApproved(address indexed pool);
    event ListingRejected(address indexed pool, string reason);
    event PoolDelisted(address indexed pool, string reason);

    error ZeroAddress();
    error NotFactoryPool(address pool);
    error NotLiquidityProvider(address pool, address caller);
    error InvalidStatus(address pool, Status status);

    constructor(address factory_) Ownable(msg.sender) {
        if (factory_ == address(0)) revert ZeroAddress();
        factory = factory_;
    }

    /// @notice Listing request. Only an LP-token holder of the pool can request, and only while there is no
    ///         decision about the pool yet (not requested, listed or rejected).
    function requestListing(address pool) external {
        Listing storage listing = listings[pool];
        if (listing.status != Status.None) revert InvalidStatus(pool, listing.status);
        _requireFactoryPool(pool);
        if (IListedPool(pool).balanceOf(msg.sender) == 0) revert NotLiquidityProvider(pool, msg.sender);

        listing.status = Status.Pending;
        listing.requester = msg.sender;
        listing.updatedAt = uint64(block.timestamp);
        emit ListingRequested(pool, msg.sender);
    }

    /// @notice Approval: the pool becomes listed. Works without a request and after a rejection, but only for factory pools.
    function approveListing(address pool) external onlyOwner {
        Listing storage listing = listings[pool];
        if (listing.status == Status.Listed) revert InvalidStatus(pool, listing.status);
        // Requested and rejected pools were already checked by the request.
        if (listing.status == Status.None) _requireFactoryPool(pool);

        listing.status = Status.Listed;
        listing.updatedAt = uint64(block.timestamp);
        emit ListingApproved(pool);
    }

    /// @notice Rejection. Only for requested pools. The requester cannot ask again; the owner can still list it.
    function rejectListing(address pool, string calldata reason) external onlyOwner {
        Listing storage listing = listings[pool];
        if (listing.status != Status.Pending) revert InvalidStatus(pool, listing.status);

        listing.status = Status.Rejected;
        listing.updatedAt = uint64(block.timestamp);
        emit ListingRejected(pool, reason);
    }

    /// @notice Delisting. The pool and its liquidity remain, and the pool can be requested again.
    function delist(address pool, string calldata reason) external onlyOwner {
        Listing storage listing = listings[pool];
        if (listing.status != Status.Listed) revert InvalidStatus(pool, listing.status);

        delete listings[pool];
        emit PoolDelisted(pool, reason);
    }

    /// @dev A pool is a factory pool if the factory returns exactly this address for the pool's two tokens.
    ///      The tokens are read from the pool. If it has no such function (or no code), that is NotFactoryPool too.
    ///      If a contract returns garbage, the call reverts without a message.
    function _requireFactoryPool(address pool) private view {
        if (pool.code.length == 0) revert NotFactoryPool(pool);
        try IListedPool(pool).token0() returns (address token0) {
            try IListedPool(pool).token1() returns (address token1) {
                if (IPoolFactory(factory).getPool(token0, token1) == pool) return;
            } catch {}
        } catch {}
        revert NotFactoryPool(pool);
    }
}

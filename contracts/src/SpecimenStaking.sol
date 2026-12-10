// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {IERC721Receiver} from "@openzeppelin/contracts/token/ERC721/IERC721Receiver.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title Specimen Staking
/// @notice NFT staking: whoever stakes a SPEC NFT earns POLLEN, modelled on Synthetix StakingRewards.
///         The owner funds a reward pool for a period (e.g. 7000 POLLEN for 7 days), which is spread evenly,
///         second by second, over the staked NFTs. Every NFT has the same weight: whoever owns half of the
///         staked NFTs gets half of the reward.
/// @dev Staking: the owner sends the NFT here with SPEC.safeTransferFrom(owner, staking, tokenId), in a single
///      transaction, without an approve. SPEC then calls onERC721Received, and that is where the staker is recorded.
///      A plain transferFrom does not call onERC721Received, so an NFT sent that way is not staked; the owner can
///      send it back with `rescue`. Known limit: while nobody is staking, the reward for that time stays in the
///      contract and belongs to no one.
contract SpecimenStaking is IERC721Receiver, Ownable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    /// @notice The stakeable collection (SPEC) and the reward token (POLLEN). Fixed at deployment.
    IERC721 public immutable nft;
    IERC20 public immutable rewardToken;

    /// @notice End of the current period (Unix time, seconds) and the reward per second, for all NFTs together.
    uint256 public periodFinish;
    uint256 public rewardRate;

    /// @notice The accumulator: total reward per single NFT so far, scaled by 10^18 so the division keeps the
    ///         fractional part. Updated whenever someone stakes, unstakes or claims.
    uint256 public rewardPerTokenStored;
    uint256 public lastUpdateTime;

    /// @notice Per staker: the accumulator value at their last settlement, and the reward earned but not claimed.
    mapping(address account => uint256) public userRewardPerTokenPaid;
    mapping(address account => uint256) public rewards;

    /// @notice Who staked a given NFT (zero address if it is not staked), and how many NFTs each account has staked.
    mapping(uint256 tokenId => address) public stakerOf;
    mapping(address account => uint256) public stakedCount;
    uint256 public totalStaked;

    event Staked(address indexed account, uint256 indexed tokenId);
    event Unstaked(address indexed account, uint256 indexed tokenId);
    event Claimed(address indexed account, uint256 amount);
    event Funded(uint256 amount, uint256 duration, uint256 rewardRate, uint256 periodFinish);
    event Rescued(uint256 indexed tokenId, address indexed to);

    error NotStakingCollection(address collection);
    error MintNotAccepted(uint256 tokenId);
    error NotStaker(address account, uint256 tokenId);
    error NoTokens();
    error NothingToClaim();
    error ZeroAmount();
    error ZeroDuration();
    error RewardRateZero();
    error NotRescuable(uint256 tokenId);

    constructor(IERC721 nft_, IERC20 rewardToken_) Ownable(msg.sender) {
        nft = nft_;
        rewardToken = rewardToken_;
    }

    /// @dev Before every state change, settles the time elapsed so far: updates the accumulator and `account`'s
    ///      reward. The owner's funding calls it with the zero address, which only updates the accumulator.
    modifier updateReward(address account) {
        rewardPerTokenStored = rewardPerToken();
        lastUpdateTime = lastTimeRewardApplicable();
        if (account != address(0)) {
            rewards[account] = earned(account);
            userRewardPerTokenPaid[account] = rewardPerTokenStored;
        }
        _;
    }

    /// @notice Rewards run until the earlier of now and the end of the period.
    function lastTimeRewardApplicable() public view returns (uint256) {
        return block.timestamp < periodFinish ? block.timestamp : periodFinish;
    }

    /// @notice The accumulator's current value: the stored value plus the per-NFT share since the last update.
    /// @dev While nobody is staking the accumulator does not grow: nobody earns for that time.
    function rewardPerToken() public view returns (uint256) {
        if (totalStaked == 0) return rewardPerTokenStored;
        return rewardPerTokenStored + ((lastTimeRewardApplicable() - lastUpdateTime) * rewardRate * 1e18) / totalStaked;
    }

    /// @notice How much `account` can claim now: its number of staked NFTs times the accumulator's growth since
    ///         its last settlement, plus the settled but unclaimed part.
    function earned(address account) public view returns (uint256) {
        return (stakedCount[account] * (rewardPerToken() - userRewardPerTokenPaid[account])) / 1e18 + rewards[account];
    }

    /// @notice Staking: SPEC calls this when someone sends an NFT here with safeTransferFrom. The staker is the previous owner.
    /// @dev Only SPEC may call it: NFTs from other collections are rejected, so a caller cannot fake a staker either.
    function onERC721Received(address, address from, uint256 tokenId, bytes calldata)
        external
        nonReentrant
        updateReward(from)
        returns (bytes4)
    {
        if (msg.sender != address(nft)) revert NotStakingCollection(msg.sender);
        // A mint has no previous owner (the zero address); such an NFT would be stuck here.
        if (from == address(0)) revert MintNotAccepted(tokenId);

        stakerOf[tokenId] = from;
        stakedCount[from] += 1;
        totalStaked += 1;
        emit Staked(from, tokenId);
        return IERC721Receiver.onERC721Received.selector;
    }

    /// @notice Unstakes the listed NFTs and sends them back to their staker. Rewards are not claimed; they stay.
    function unstake(uint256[] calldata tokenIds) external nonReentrant updateReward(msg.sender) {
        if (tokenIds.length == 0) revert NoTokens();

        // All checks and own state first, NFT transfers after ("checks-effects-interactions").
        for (uint256 i = 0; i < tokenIds.length; i++) {
            uint256 tokenId = tokenIds[i];
            if (stakerOf[tokenId] != msg.sender) revert NotStaker(msg.sender, tokenId);
            delete stakerOf[tokenId];
            emit Unstaked(msg.sender, tokenId);
        }
        stakedCount[msg.sender] -= tokenIds.length;
        totalStaked -= tokenIds.length;

        for (uint256 i = 0; i < tokenIds.length; i++) {
            nft.safeTransferFrom(address(this), msg.sender, tokenIds[i]);
        }
    }

    /// @notice Claims all rewards earned so far. The NFTs stay staked and keep earning.
    function claim() external nonReentrant updateReward(msg.sender) {
        uint256 reward = rewards[msg.sender];
        if (reward == 0) revert NothingToClaim();

        rewards[msg.sender] = 0;
        emit Claimed(msg.sender, reward);
        rewardToken.safeTransfer(msg.sender, reward);
    }

    /// @notice Funds the reward pool: `amount` POLLEN spread evenly over `duration` seconds. Owner only.
    ///         If a period is still running, its undistributed rest is added and the new period starts now.
    /// @dev The contract must be approved first: rewardToken.approve(staking, amount).
    ///      Because of integer division a few base units of the pool (at most duration - 1) stay undistributed.
    function fund(uint256 amount, uint256 duration) external nonReentrant onlyOwner updateReward(address(0)) {
        if (amount == 0) revert ZeroAmount();
        if (duration == 0) revert ZeroDuration();

        uint256 leftover = block.timestamp < periodFinish ? (periodFinish - block.timestamp) * rewardRate : 0;
        uint256 newRate = (amount + leftover) / duration;
        if (newRate == 0) revert RewardRateZero();

        rewardRate = newRate;
        lastUpdateTime = block.timestamp;
        periodFinish = block.timestamp + duration;
        emit Funded(amount, duration, newRate, block.timestamp + duration);
        rewardToken.safeTransferFrom(msg.sender, address(this), amount);
    }

    /// @notice Sends out an NFT that arrived with a plain transferFrom and so was never staked. Owner only.
    ///         Staked NFTs cannot be touched: only their staker can unstake them.
    function rescue(uint256 tokenId, address to) external onlyOwner {
        if (stakerOf[tokenId] != address(0) || nft.ownerOf(tokenId) != address(this)) revert NotRescuable(tokenId);
        emit Rescued(tokenId, to);
        nft.transferFrom(address(this), to, tokenId);
    }
}

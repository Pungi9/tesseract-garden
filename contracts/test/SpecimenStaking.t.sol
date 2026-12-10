// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IERC20Errors} from "@openzeppelin/contracts/interfaces/draft-IERC6093.sol";
import {GardenSpecimens} from "../src/GardenSpecimens.sol";
import {Pollen} from "../src/Pollen.sol";
import {SpecimenStaking} from "../src/SpecimenStaking.sol";

contract SpecimenStakingTest is Test {
    // The staking events, declared here too so the test can expect them.
    event Staked(address indexed account, uint256 indexed tokenId);
    event Unstaked(address indexed account, uint256 indexed tokenId);
    event Claimed(address indexed account, uint256 amount);
    event Funded(uint256 amount, uint256 duration, uint256 rewardRate, uint256 periodFinish);

    GardenSpecimens nft;
    Pollen pollen;
    SpecimenStaking staking;

    address deployer = makeAddr("deployer"); // owner, funds the reward pool
    address alice = makeAddr("alice"); // owns #1, #2, #3
    address bob = makeAddr("bob"); // owns #4, #5, #6

    // The planned reward pool: 7000 POLLEN for 7 days, i.e. 1000 POLLEN a day for all NFTs together.
    uint256 constant AMOUNT = 7000 ether;
    uint256 constant DURATION = 7 days;
    // 7000 POLLEN / 604,800 seconds, rounded down: about 0.01157 POLLEN per second.
    uint256 constant RATE = 11_574_074_074_074_074;

    function setUp() public {
        vm.startPrank(deployer);
        nft = new GardenSpecimens();
        pollen = new Pollen();
        staking = new SpecimenStaking(nft, pollen);
        for (uint256 i = 1; i <= 6; i++) {
            nft.safeMint(i <= 3 ? alice : bob, "ipfs://test-cid/x.json");
        }
        pollen.approve(address(staking), type(uint256).max);
        vm.stopPrank();
    }

    // Helper: the owner sends the NFT to the staking contract, as the frontend does on chain.
    function _stake(address account, uint256 tokenId) internal {
        vm.prank(account);
        nft.safeTransferFrom(account, address(staking), tokenId);
    }

    function _unstake(address account, uint256 tokenId) internal {
        uint256[] memory ids = new uint256[](1);
        ids[0] = tokenId;
        vm.prank(account);
        staking.unstake(ids);
    }

    function _fund() internal {
        vm.prank(deployer);
        staking.fund(AMOUNT, DURATION);
    }

    // --- Initial state ---

    function test_Constructor() public view {
        assertEq(address(staking.nft()), address(nft));
        assertEq(address(staking.rewardToken()), address(pollen));
        assertEq(staking.owner(), deployer);
        assertEq(staking.totalStaked(), 0);
        assertEq(staking.periodFinish(), 0);
    }

    // --- Stake and unstake ---

    function test_StakeWithSafeTransfer() public {
        vm.expectEmit(address(staking));
        emit Staked(alice, 1);
        _stake(alice, 1);

        assertEq(nft.ownerOf(1), address(staking));
        assertEq(staking.stakerOf(1), alice);
        assertEq(staking.stakedCount(alice), 1);
        assertEq(staking.totalStaked(), 1);
    }

    function test_UnstakeReturnsNfts() public {
        _stake(alice, 1);
        _stake(alice, 2);

        uint256[] memory ids = new uint256[](2);
        ids[0] = 1;
        ids[1] = 2;
        vm.expectEmit(address(staking));
        emit Unstaked(alice, 1);
        vm.expectEmit(address(staking));
        emit Unstaked(alice, 2);
        vm.prank(alice);
        staking.unstake(ids);

        assertEq(nft.ownerOf(1), alice);
        assertEq(nft.ownerOf(2), alice);
        assertEq(staking.stakerOf(1), address(0));
        assertEq(staking.stakedCount(alice), 0);
        assertEq(staking.totalStaked(), 0);
    }

    function test_SameNftCanBeStakedAgain() public {
        _stake(alice, 1);
        _unstake(alice, 1);
        _stake(alice, 1);
        assertEq(staking.stakerOf(1), alice);
        assertEq(staking.totalStaked(), 1);
    }

    // --- Rewards ---

    function test_FundSetsRate() public {
        vm.expectEmit(address(staking));
        emit Funded(AMOUNT, DURATION, RATE, block.timestamp + DURATION);
        _fund();

        assertEq(staking.rewardRate(), RATE);
        assertEq(staking.periodFinish(), block.timestamp + DURATION);
        assertEq(pollen.balanceOf(address(staking)), AMOUNT);
    }

    function test_SingleStakerGetsWholePool() public {
        _fund();
        _stake(alice, 1);
        vm.warp(block.timestamp + DURATION);

        // The whole pool except the rounding remainder: 7000 POLLEN - 44,800 base units.
        assertEq(staking.earned(alice), RATE * DURATION);
        assertEq(AMOUNT - RATE * DURATION, 44_800);

        vm.expectEmit(address(staking));
        emit Claimed(alice, RATE * DURATION);
        vm.prank(alice);
        staking.claim();
        assertEq(pollen.balanceOf(alice), RATE * DURATION);
        assertEq(staking.earned(alice), 0);
    }

    function test_ProportionalSplit() public {
        // Same ratio as in the planned live test: bob has two NFTs, alice one.
        _fund();
        _stake(bob, 4);
        _stake(bob, 5);
        _stake(alice, 2);

        // About 6.94 POLLEN is due over 10 minutes: 2/3 to bob, 1/3 to alice.
        vm.warp(block.timestamp + 10 minutes);
        assertEq(staking.earned(bob), 4_629_629_629_629_629_600);
        assertEq(staking.earned(alice), 2_314_814_814_814_814_800);

        // About 1000 POLLEN in total over one day.
        vm.warp(block.timestamp + 1 days - 10 minutes);
        assertEq(staking.earned(bob), 666_666_666_666_666_662_400);
        assertEq(staking.earned(alice), 333_333_333_333_333_331_200);
    }

    function test_EnterAndExitMidPeriod() public {
        uint256 start = block.timestamp;
        _fund();
        _stake(alice, 1); // day 0: alice alone
        vm.warp(start + 2 days);
        _stake(bob, 4); // day 2: two stakers, half each
        vm.warp(start + 4 days);
        _unstake(alice, 1); // day 4: bob alone
        vm.warp(start + 7 days);

        // alice: 2 full days + 2 half days = 3 days' worth; bob: 2 half days + 3 full days = 4 days' worth.
        assertEq(staking.earned(alice), 3 * RATE * 1 days);
        assertEq(staking.earned(bob), 4 * RATE * 1 days);
    }

    function test_UnstakeKeepsRewardButStopsEarning() public {
        _fund();
        _stake(alice, 1);
        vm.warp(block.timestamp + 1 days);
        _unstake(alice, 1);

        // Unstaking does not claim the reward, it only settles it.
        assertEq(pollen.balanceOf(alice), 0);
        assertEq(staking.rewards(alice), RATE * 1 days);

        // Without NFTs the reward stops growing, but it can still be claimed later.
        vm.warp(block.timestamp + 1 days);
        assertEq(staking.earned(alice), RATE * 1 days);
        vm.prank(alice);
        staking.claim();
        assertEq(pollen.balanceOf(alice), RATE * 1 days);
    }

    function test_NoRewardAfterPeriodEnds() public {
        _fund();
        _stake(alice, 1);
        vm.warp(block.timestamp + DURATION + 30 days);
        assertEq(staking.earned(alice), RATE * DURATION);
    }

    function test_TimeWithoutStakersIsLost() public {
        _fund();
        // Nobody stakes on the first day: nobody earns for that day.
        vm.warp(block.timestamp + 1 days);
        _stake(alice, 1);
        vm.warp(block.timestamp + DURATION);

        assertEq(staking.earned(alice), RATE * 6 days);
        vm.prank(alice);
        staking.claim();
        // About 1000 POLLEN stays in the contract, and no function can take it out.
        assertEq(pollen.balanceOf(address(staking)), AMOUNT - RATE * 6 days);
    }

    function test_FundAgainAddsLeftover() public {
        uint256 start = block.timestamp;
        _fund();
        _stake(alice, 1);
        vm.warp(start + 3 days);

        // Another 7000 POLLEN on day 3: the undistributed 4 days are added and a new 7-day period starts.
        _fund();
        uint256 newRate = (AMOUNT + 4 days * RATE) / DURATION;
        assertEq(staking.rewardRate(), newRate);
        assertEq(staking.periodFinish(), start + 3 days + DURATION);

        vm.warp(start + 3 days + DURATION);
        assertEq(staking.earned(alice), 3 days * RATE + DURATION * newRate);
        assertLe(staking.earned(alice), 2 * AMOUNT);
    }

    // --- Errors ---

    function test_RevertWhen_OtherCollectionSendsNft() public {
        GardenSpecimens other = new GardenSpecimens();
        other.safeMint(alice, "ipfs://other/1.json");

        // SPEC bubbles up the staking error, so we see this one, not the generic ERC721InvalidReceiver.
        vm.expectRevert(abi.encodeWithSelector(SpecimenStaking.NotStakingCollection.selector, address(other)));
        vm.prank(alice);
        other.safeTransferFrom(alice, address(staking), 1);
    }

    function test_RevertWhen_MintedDirectlyIntoStaking() public {
        vm.expectRevert(abi.encodeWithSelector(SpecimenStaking.MintNotAccepted.selector, 7));
        vm.prank(deployer);
        nft.safeMint(address(staking), "ipfs://test-cid/7.json");
    }

    function test_RevertWhen_CalledDirectly() public {
        // Calling it directly cannot fake a staker either.
        vm.expectRevert(abi.encodeWithSelector(SpecimenStaking.NotStakingCollection.selector, bob));
        vm.prank(bob);
        staking.onERC721Received(bob, bob, 4, "");
    }

    function test_RevertWhen_UnstakeOthersNft() public {
        _stake(alice, 1);
        vm.expectRevert(abi.encodeWithSelector(SpecimenStaking.NotStaker.selector, bob, 1));
        _unstake(bob, 1);
    }

    function test_RevertWhen_UnstakeNotStakedNft() public {
        vm.expectRevert(abi.encodeWithSelector(SpecimenStaking.NotStaker.selector, bob, 4));
        _unstake(bob, 4);
    }

    function test_RevertWhen_UnstakeEmptyList() public {
        vm.expectRevert(SpecimenStaking.NoTokens.selector);
        vm.prank(alice);
        staking.unstake(new uint256[](0));
    }

    function test_RevertWhen_ClaimNothing() public {
        _stake(alice, 1); // no reward without a funded pool
        vm.warp(block.timestamp + 1 days);
        vm.expectRevert(SpecimenStaking.NothingToClaim.selector);
        vm.prank(alice);
        staking.claim();
    }

    function test_RevertWhen_FundByNonOwner() public {
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, bob));
        vm.prank(bob);
        staking.fund(AMOUNT, DURATION);
    }

    function test_RevertWhen_FundWithoutApprove() public {
        vm.prank(deployer);
        pollen.approve(address(staking), 0);
        vm.expectRevert(
            abi.encodeWithSelector(IERC20Errors.ERC20InsufficientAllowance.selector, address(staking), 0, AMOUNT)
        );
        vm.prank(deployer);
        staking.fund(AMOUNT, DURATION);
    }

    function test_RevertWhen_FundZero() public {
        vm.startPrank(deployer);
        vm.expectRevert(SpecimenStaking.ZeroAmount.selector);
        staking.fund(0, DURATION);
        vm.expectRevert(SpecimenStaking.ZeroDuration.selector);
        staking.fund(AMOUNT, 0);
        // Fewer base units than seconds: the rate would round down to 0.
        vm.expectRevert(SpecimenStaking.RewardRateZero.selector);
        staking.fund(DURATION - 1, DURATION);
        vm.stopPrank();
    }

    // --- Plain transferFrom and rescue ---

    function test_PlainTransferFromGetsStuck() public {
        // transferFrom does not call onERC721Received: the NFT arrives, but it gets no staker.
        vm.prank(alice);
        nft.transferFrom(alice, address(staking), 1);

        assertEq(nft.ownerOf(1), address(staking));
        assertEq(staking.stakerOf(1), address(0));
        assertEq(staking.totalStaked(), 0);
        vm.expectRevert(abi.encodeWithSelector(SpecimenStaking.NotStaker.selector, alice, 1));
        _unstake(alice, 1);
    }

    function test_OwnerRescuesStuckNft() public {
        vm.prank(alice);
        nft.transferFrom(alice, address(staking), 1);

        vm.expectEmit(address(staking));
        emit SpecimenStaking.Rescued(1, alice);
        vm.prank(deployer);
        staking.rescue(1, alice);
        assertEq(nft.ownerOf(1), alice);
    }

    function test_RevertWhen_RescuingStakedNft() public {
        // The owner can never touch a staked NFT: only its staker can unstake it.
        _stake(alice, 1);
        vm.expectRevert(abi.encodeWithSelector(SpecimenStaking.NotRescuable.selector, 1));
        vm.prank(deployer);
        staking.rescue(1, deployer);
        assertEq(staking.stakerOf(1), alice);
        assertEq(nft.ownerOf(1), address(staking));
    }

    function test_RevertWhen_RescuingNftNotHeld() public {
        vm.expectRevert(abi.encodeWithSelector(SpecimenStaking.NotRescuable.selector, 1));
        vm.prank(deployer);
        staking.rescue(1, deployer);
    }

    function test_RevertWhen_NonOwnerRescues() public {
        vm.prank(alice);
        nft.transferFrom(alice, address(staking), 1);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, bob));
        vm.prank(bob);
        staking.rescue(1, bob);
    }

    // --- Random input test (fuzz) ---

    /// However they enter and leave, rewards paid plus rewards due never exceed the pool.
    function testFuzz_NeverPaysMoreThanFunded(uint256 amount, uint256 t1, uint256 t2, uint256 t3, uint256 t4) public {
        amount = bound(amount, DURATION, AMOUNT);
        t1 = bound(t1, 0, 10 days);
        t2 = bound(t2, 0, 10 days);
        t3 = bound(t3, 0, 10 days);
        t4 = bound(t4, 0, 10 days);

        vm.prank(deployer);
        staking.fund(amount, DURATION);
        vm.warp(block.timestamp + t1);
        _stake(alice, 1);
        vm.warp(block.timestamp + t2);
        _stake(bob, 4);
        _stake(bob, 5);
        vm.warp(block.timestamp + t3);
        _unstake(alice, 1);
        if (staking.earned(alice) > 0) {
            vm.prank(alice);
            staking.claim();
        }
        vm.warp(block.timestamp + t4);

        uint256 paid = pollen.balanceOf(alice);
        uint256 owed = staking.earned(alice) + staking.earned(bob);
        assertLe(paid + owed, amount);
        assertEq(pollen.balanceOf(address(staking)), amount - paid);
    }
}

// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IERC20Errors, IERC1155Errors} from "@openzeppelin/contracts/interfaces/draft-IERC6093.sol";
import {IERC1155} from "@openzeppelin/contracts/token/ERC1155/IERC1155.sol";
import {IERC1155MetadataURI} from "@openzeppelin/contracts/token/ERC1155/extensions/IERC1155MetadataURI.sol";
import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {Pollen} from "../src/Pollen.sol";
import {SeedPod} from "../src/SeedPod.sol";

/// @dev A cheating player contract: rejects every ERC-1155 credit. If the reveal called it, the reveal would fail,
///      the deadline would pass, and the refund would give it a free re-roll.
contract RejectingPlayer {
    function play(SeedPod pod, uint256 index, bytes32 seed) external {
        pod.pollen().approve(address(pod), pod.price());
        pod.open(index, seed);
    }

    function onERC1155Received(address, address, uint256, uint256, bytes calldata) external pure returns (bytes4) {
        revert("no thanks");
    }

    function onERC1155BatchReceived(address, address, uint256[] calldata, uint256[] calldata, bytes calldata)
        external
        pure
        returns (bytes4)
    {
        revert("no thanks");
    }
}

/// @dev A contract without an ERC-1155 receiver function.
contract PlainPlayer {
    function play(SeedPod pod, uint256 index, bytes32 seed) external {
        pod.pollen().approve(address(pod), pod.price());
        pod.open(index, seed);
    }
}

contract SeedPodTest is Test {
    /// Fixed pod and player addresses, so the worked example can be recomputed outside Solidity (e.g. with cast).
    address constant POD_ADDR = 0x5EEd00000000000000000000000000000000900d;
    address constant DEMO1 = 0xDE00000000000000000000000000000000000001;
    bytes32 constant MASTER = 0x1111111111111111111111111111111111111111111111111111111111111111;
    bytes32 constant SEED22 = 0x2222222222222222222222222222222222222222222222222222222222222222;
    uint256 constant PRICE = 10 ether;
    uint256 constant TIMEOUT = 3600;
    uint256 constant START_POLLEN = 1_000 ether;

    Pollen pollen;
    SeedPod pod;

    // Roles: house = gardener (owner), p2 = demo-1 (fixed address for the worked example), p3 = demo-2.
    address house = makeAddr("house");
    address p2 = DEMO1;
    address p3 = makeAddr("demo-2");
    address stranger = makeAddr("stranger");

    enum Want {
        NoEpic,
        EpicNotLegendary,
        NoLegendary
    }

    function setUp() public {
        vm.chainId(99801);
        vm.warp(1_765_000_000);
        vm.prank(house);
        pollen = new Pollen();
        vm.prank(house);
        deployCodeTo(
            "SeedPod.sol:SeedPod",
            abi.encode(address(pollen), PRICE, TIMEOUT, uint8(5), uint8(10)),
            POD_ADDR
        );
        pod = SeedPod(POD_ADDR);
        vm.startPrank(house);
        pollen.transfer(p2, START_POLLEN);
        pollen.transfer(p3, START_POLLEN);
        vm.stopPrank();
    }

    // ---------------------------------------------------------------- helpers

    function _secret(uint256 i) internal pure returns (bytes32) {
        return keccak256(abi.encode(MASTER, i));
    }

    function _commit(uint256 n) internal {
        uint256 first = pod.commitmentCount();
        bytes32[] memory h = new bytes32[](n);
        for (uint256 i; i < n; ++i) {
            h[i] = keccak256(abi.encode(_secret(first + i)));
        }
        vm.prank(house);
        pod.commit(h);
    }

    function _open(address who, bytes32 seed) internal returns (uint256 index) {
        index = pod.openingCount();
        vm.startPrank(who);
        pollen.approve(address(pod), PRICE);
        pod.open(index, seed);
        vm.stopPrank();
    }

    function _reveal(uint256 index) internal returns (uint256[5] memory) {
        vm.prank(house);
        return pod.reveal(index, _secret(index));
    }

    /// The result without pity ("natural").
    function _natural(uint256 index, address who, bytes32 seed) internal view returns (uint256[5] memory) {
        return pod.draw(_secret(index), seed, index, who, 0, 0);
    }

    function _flags(uint256[5] memory ids) internal pure returns (bool epic, bool legendary) {
        for (uint256 k; k < 5; ++k) {
            if (ids[k] >= 15) epic = true;
            if (ids[k] >= 19) legendary = true;
        }
    }

    /// Finds a seed whose natural result has the wanted shape.
    function _seedFor(uint256 index, address who, Want want) internal view returns (bytes32 seed) {
        for (uint256 n;; ++n) {
            seed = keccak256(abi.encode("seed", who, index, n));
            (bool e, bool l) = _flags(_natural(index, who, seed));
            if (want == Want.NoEpic && !e) return seed;
            if (want == Want.EpicNotLegendary && e && !l) return seed;
            if (want == Want.NoLegendary && !l) return seed;
        }
    }

    function _play(address who, Want want) internal returns (uint256[5] memory) {
        uint256 index = pod.openingCount();
        _open(who, _seedFor(index, who, want));
        return _reveal(index);
    }

    function _pity(address who) internal view returns (uint256 e, uint256 l) {
        (uint8 a, uint8 b) = pod.pity(who);
        return (a, b);
    }

    /// Strips the "data:application/json;base64," prefix and decodes the base64.
    function _decodeUri(string memory u) internal pure returns (string memory) {
        bytes memory b = bytes(u);
        uint256 prefix = bytes("data:application/json;base64,").length;
        bytes memory body = new bytes(b.length - prefix);
        for (uint256 i; i < body.length; ++i) {
            body[i] = b[prefix + i];
        }
        return string(Base64.decode(string(body)));
    }

    function _total(address who) internal view returns (uint256 sum) {
        for (uint256 id = 1; id <= 20; ++id) {
            sum += pod.balanceOf(who, id);
        }
    }

    // ---------------------------------------------------------------- basics

    function test_Setup() public view {
        assertEq(address(pod), POD_ADDR);
        assertEq(pod.owner(), house);
        assertEq(address(pod.pollen()), address(pollen));
        assertEq(pod.price(), PRICE);
        assertEq(pod.revealTimeout(), TIMEOUT);
        assertEq(pod.pityEpic(), 5);
        assertEq(pod.pityLegendary(), 10);
        assertEq(pod.name(), "Seed Pod Specimens");
        assertEq(pod.symbol(), "POD");
        assertTrue(pod.supportsInterface(type(IERC1155).interfaceId));
        assertTrue(pod.supportsInterface(type(IERC1155MetadataURI).interfaceId));
        assertEq(pod.commitmentCount(), 0);
        assertEq(pod.openingCount(), 0);
    }

    /// Worked example: master secret 0x11…11, seed 0x22…22, demo-1, index 0, the fixed pod address, chainId 99801.
    /// The expected ids were computed independently with cast keccak / cast abi-encode.
    function test_WorkedExample() public {
        _commit(1);
        assertEq(_secret(0), 0x5c75bb376affa44a4f06c8a768453c2f7945122a65eb322a0dd3cc2edcbd6f0a);
        assertEq(pod.commitments(0), 0x4c088608f4c0c77fc936011a0572adc0ed5b41f7a72f9d6760edcc0a77dfa374);
        _open(p2, SEED22);

        uint256[5] memory want = [uint256(17), 9, 1, 15, 4];
        vm.expectEmit(true, true, false, true, POD_ADDR);
        emit SeedPod.Revealed(0, p2, _secret(0), want, 0, 0);
        uint256[5] memory ids = _reveal(0);
        for (uint256 k; k < 5; ++k) {
            assertEq(ids[k], want[k]);
            assertEq(pod.balanceOf(p2, want[k]), 1);
        }
        assertEq(_total(p2), 5);
        (uint256 e, uint256 l) = _pity(p2);
        assertEq(e, 0); // there was an Epic
        assertEq(l, 1);

        // Had the counters been 4 (Epic) or 9 (Legendary) before, the 5th slot would be lifted.
        uint256[5] memory liftE = pod.draw(_secret(0), SEED22, 0, p2, 4, 0);
        uint256[5] memory liftL = pod.draw(_secret(0), SEED22, 0, p2, 0, 9);
        uint256[5] memory both = pod.draw(_secret(0), SEED22, 0, p2, 4, 9);
        for (uint256 k; k < 4; ++k) {
            assertEq(liftE[k], want[k]);
            assertEq(liftL[k], want[k]);
        }
        assertEq(liftE[4], want[4]); // no Epic lift: the pod already has an Epic
        assertEq(liftL[4], 20); // Hypercube Hydra
        assertEq(both[4], 20); // Legendary wins
    }

    /// Many pods without pity: the rarity shares are in the expected band, and every specimen shows up.
    function test_Distribution() public view {
        uint256[4] memory byRarity;
        uint256[21] memory byId;
        for (uint256 n; n < 2000; ++n) {
            uint256[5] memory ids = pod.draw(
                keccak256(abi.encode("secret", n)), keccak256(abi.encode("seed", n)), n, address(uint160(n + 1)), 0, 0
            );
            for (uint256 k; k < 5; ++k) {
                ++byId[ids[k]];
                ++byRarity[pod.rarityOf(ids[k])];
            }
        }
        // 10,000 slots; expected 6000 / 3000 / 900 / 100, tolerance about 4 standard deviations.
        assertApproxEqAbs(byRarity[0], 6000, 200);
        assertApproxEqAbs(byRarity[1], 3000, 185);
        assertApproxEqAbs(byRarity[2], 900, 115);
        assertApproxEqAbs(byRarity[3], 100, 40);
        // Within a rarity the specimens come up about equally (expected: 750, 500, 225, 50).
        for (uint256 id = 1; id <= 20; ++id) {
            if (id <= 8) assertApproxEqAbs(byId[id], 750, 105);
            else if (id <= 14) assertApproxEqAbs(byId[id], 500, 90);
            else if (id <= 18) assertApproxEqAbs(byId[id], 225, 60);
            else assertApproxEqAbs(byId[id], 50, 28);
            assertGt(byId[id], 0);
        }
    }

    // ---------------------------------------------------------------- pity

    function test_Pity_EpicAtFifth() public {
        _commit(10);
        for (uint256 i; i < 4; ++i) {
            (bool e,) = _flags(_play(p3, Want.NoEpic));
            assertFalse(e);
        }
        (uint256 se, uint256 sl) = _pity(p3);
        assertEq(se, 4);
        assertEq(sl, 4);

        uint256 index = pod.openingCount();
        bytes32 seed = _seedFor(index, p3, Want.NoEpic);
        uint256[5] memory nat = _natural(index, p3, seed);
        _open(p3, seed);
        uint256[5] memory ids = _reveal(index);
        for (uint256 k; k < 4; ++k) {
            assertEq(ids[k], nat[k]);
        }
        assertLe(nat[4], 14);
        assertGe(ids[4], 15);
        assertLe(ids[4], 18);
        (se, sl) = _pity(p3);
        assertEq(se, 0);
        assertEq(sl, 5);
    }

    function test_Pity_NaturalEpicResets() public {
        _commit(5);
        _play(p3, Want.NoEpic);
        _play(p3, Want.NoEpic);
        (uint256 se, uint256 sl) = _pity(p3);
        assertEq(se, 2);
        assertEq(sl, 2);
        _play(p3, Want.EpicNotLegendary);
        (se, sl) = _pity(p3);
        assertEq(se, 0);
        assertEq(sl, 3);
    }

    /// Five pods without an Epic (the 5th gets one), four more, then the 10th: both guarantees are due,
    /// and Legendary wins.
    function test_Pity_LegendaryAtTenth_BothDue() public {
        _commit(10);
        uint256[5] memory ids;
        for (uint256 i; i < 5; ++i) {
            ids = _play(p3, Want.NoEpic);
        }
        assertGe(ids[4], 15); // the 5th pod got an Epic
        assertLe(ids[4], 18);
        (uint256 se, uint256 sl) = _pity(p3);
        assertEq(se, 0);
        assertEq(sl, 5);
        for (uint256 i; i < 4; ++i) {
            _play(p3, Want.NoEpic);
        }
        (se, sl) = _pity(p3);
        assertEq(se, 4);
        assertEq(sl, 9);
        ids = _play(p3, Want.NoEpic);
        assertGe(ids[4], 19);
        (se, sl) = _pity(p3);
        assertEq(se, 0);
        assertEq(sl, 0);
    }

    function test_Pity_PerPlayer_RefundDoesNotCount() public {
        _commit(5);
        _play(p3, Want.NoEpic);
        _play(p3, Want.NoEpic);
        _play(p2, Want.EpicNotLegendary);
        (uint256 se, uint256 sl) = _pity(p3);
        assertEq(se, 2);
        assertEq(sl, 2);
        (se, sl) = _pity(p2);
        assertEq(se, 0);
        assertEq(sl, 1);

        uint256 index = _open(p3, keccak256("refunded"));
        vm.warp(block.timestamp + TIMEOUT + 1);
        pod.refund(index);
        (se, sl) = _pity(p3);
        assertEq(se, 2);
        assertEq(sl, 2);
    }

    // ---------------------------------------------------------------- opening

    function test_Open_Errors() public {
        vm.startPrank(p2);
        pollen.approve(address(pod), PRICE);
        vm.expectRevert(SeedPod.NoCommitment.selector);
        pod.open(0, SEED22);
        vm.stopPrank();

        _commit(2);
        vm.startPrank(p2);
        vm.expectRevert(abi.encodeWithSelector(SeedPod.WrongIndex.selector, 0));
        pod.open(1, SEED22);

        pollen.approve(address(pod), PRICE - 1);
        vm.expectRevert(
            abi.encodeWithSelector(IERC20Errors.ERC20InsufficientAllowance.selector, POD_ADDR, PRICE - 1, PRICE)
        );
        pod.open(0, SEED22);

        pollen.approve(address(pod), PRICE);
        vm.expectEmit(true, true, false, true, POD_ADDR);
        emit SeedPod.Opened(0, p2, SEED22);
        pod.open(0, SEED22);
        assertEq(pollen.balanceOf(POD_ADDR), PRICE);
        assertEq(pollen.balanceOf(p2), START_POLLEN - PRICE);
        assertEq(pod.pendingOf(p2), 1);
        assertEq(pod.pendingCount(), 1);
        (address player, uint64 openedAt, SeedPod.Status status, bytes32 seed) = pod.openings(0);
        assertEq(player, p2);
        assertEq(openedAt, block.timestamp);
        assertEq(uint8(status), uint8(SeedPod.Status.Pending));
        assertEq(seed, SEED22);

        pollen.approve(address(pod), PRICE);
        vm.expectRevert(abi.encodeWithSelector(SeedPod.AlreadyPending.selector, 0));
        pod.open(1, SEED22);
        vm.stopPrank();
    }

    /// The house takes the player's index: the player's opening reverts; it gets no other secret and pays nothing.
    function test_Open_FrontRunByHouse() public {
        _commit(2);
        vm.startPrank(house);
        pollen.approve(address(pod), PRICE);
        pod.open(0, keccak256("house front-runs"));
        vm.stopPrank();

        vm.startPrank(p2);
        pollen.approve(address(pod), PRICE);
        vm.expectRevert(abi.encodeWithSelector(SeedPod.WrongIndex.selector, 1));
        pod.open(0, SEED22);
        vm.stopPrank();
        assertEq(pollen.balanceOf(p2), START_POLLEN);
    }

    // ---------------------------------------------------------------- reveal

    function test_Reveal_Errors() public {
        _commit(3);
        _open(p2, SEED22);
        vm.expectRevert(abi.encodeWithSelector(SeedPod.WrongSecret.selector, 0));
        pod.reveal(0, _secret(1));
        vm.expectRevert(abi.encodeWithSelector(SeedPod.NotPending.selector, 7));
        pod.reveal(7, _secret(7));
        _reveal(0);
        vm.expectRevert(abi.encodeWithSelector(SeedPod.NotPending.selector, 0));
        pod.reveal(0, _secret(0));

        // Exactly at the deadline it still works, one second later it does not.
        uint256 i1 = _open(p2, SEED22);
        vm.warp(block.timestamp + TIMEOUT);
        _reveal(i1);
        uint256 i2 = _open(p3, SEED22);
        vm.warp(block.timestamp + TIMEOUT + 1);
        vm.expectRevert(abi.encodeWithSelector(SeedPod.RevealExpired.selector, i2));
        pod.reveal(i2, _secret(i2));
    }

    function test_Reveal_ByAnyone() public {
        _commit(1);
        _open(p2, SEED22);
        vm.prank(stranger);
        pod.reveal(0, _secret(0));
        assertEq(_total(p2), 5);
        assertEq(_total(stranger), 0);
        assertEq(pod.pendingOf(p2), 0);
        assertEq(pod.pendingCount(), 0);
    }

    /// The reveal does not call the recipient: a rejecting contract and one without a receiver both get the specimens.
    function test_Reveal_ContractPlayersStillGetTokens() public {
        _commit(2);
        RejectingPlayer rejecting = new RejectingPlayer();
        PlainPlayer plain = new PlainPlayer();
        vm.startPrank(house);
        pollen.transfer(address(rejecting), PRICE);
        pollen.transfer(address(plain), PRICE);
        vm.stopPrank();

        rejecting.play(pod, 0, SEED22);
        plain.play(pod, 1, SEED22);
        uint256[5] memory a = _reveal(0);
        uint256[5] memory b = _reveal(1);
        assertEq(_total(address(rejecting)), 5);
        assertEq(_total(address(plain)), 5);

        // A normal transfer still checks the recipient.
        _commit(1);
        uint256[5] memory c = _play(p2, Want.NoLegendary);
        vm.startPrank(p2);
        vm.expectRevert("no thanks");
        pod.safeTransferFrom(p2, address(rejecting), c[0], 1, "");
        vm.expectRevert(abi.encodeWithSelector(IERC1155Errors.ERC1155InvalidReceiver.selector, address(plain)));
        pod.safeTransferFrom(p2, address(plain), c[0], 1, "");
        pod.safeTransferFrom(p2, p3, c[0], 1, "");
        vm.stopPrank();
        assertEq(pod.balanceOf(p3, c[0]), 1);
        a;
        b;
    }

    // ---------------------------------------------------------------- refund

    function test_Refund() public {
        _commit(3);
        uint256 index = _open(p2, SEED22);
        vm.warp(block.timestamp + TIMEOUT);
        vm.expectRevert(abi.encodeWithSelector(SeedPod.NotExpired.selector, index));
        pod.refund(index);

        vm.warp(block.timestamp + 1);
        vm.expectEmit(true, true, false, false, POD_ADDR);
        emit SeedPod.Refunded(index, p2);
        vm.prank(stranger);
        pod.refund(index);
        assertEq(pollen.balanceOf(p2), START_POLLEN);
        assertEq(pollen.balanceOf(POD_ADDR), 0);
        assertEq(pod.pendingOf(p2), 0);
        assertEq(pod.pendingCount(), 0);
        (,, SeedPod.Status status,) = pod.openings(index);
        assertEq(uint8(status), uint8(SeedPod.Status.Refunded));

        vm.expectRevert(abi.encodeWithSelector(SeedPod.NotPending.selector, index));
        pod.refund(index);
        vm.expectRevert(abi.encodeWithSelector(SeedPod.NotPending.selector, index));
        pod.reveal(index, _secret(index));

        // The index is used up; the next opening is number 1.
        assertEq(_open(p2, SEED22), 1);
    }

    // ---------------------------------------------------------------- the house

    function test_Withdraw() public {
        _commit(3);
        _play(p2, Want.NoLegendary);
        uint256 pending = _open(p3, SEED22);
        assertEq(pollen.balanceOf(POD_ADDR), 2 * PRICE);
        assertEq(pod.freeBalance(), PRICE);

        vm.prank(p2);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, p2));
        pod.withdraw();

        uint256 before = pollen.balanceOf(house);
        vm.expectEmit(true, false, false, true, POD_ADDR);
        emit SeedPod.Withdrawn(house, PRICE);
        vm.prank(house);
        assertEq(pod.withdraw(), PRICE);
        assertEq(pollen.balanceOf(house), before + PRICE);
        assertEq(pollen.balanceOf(POD_ADDR), PRICE);
        assertEq(pod.freeBalance(), 0);
        vm.prank(house);
        vm.expectRevert(SeedPod.NothingToWithdraw.selector);
        pod.withdraw();

        // The pending pod's price stayed in; the refund is covered.
        vm.warp(block.timestamp + TIMEOUT + 1);
        pod.refund(pending);
        assertEq(pollen.balanceOf(p3), START_POLLEN);
        assertEq(pollen.balanceOf(POD_ADDR), 0);
    }

    function test_Commit_Errors() public {
        bytes32[] memory h = new bytes32[](2);
        h[0] = keccak256(abi.encode(_secret(0)));
        h[1] = keccak256(abi.encode(_secret(1)));

        vm.prank(p2);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, p2));
        pod.commit(h);

        vm.startPrank(house);
        vm.expectRevert(SeedPod.EmptyBatch.selector);
        pod.commit(new bytes32[](0));
        bytes32[] memory bad = new bytes32[](2);
        bad[0] = h[0];
        vm.expectRevert(abi.encodeWithSelector(SeedPod.ZeroCommitment.selector, 1));
        pod.commit(bad);

        vm.expectEmit(true, false, false, true, POD_ADDR);
        emit SeedPod.Committed(0, 2);
        pod.commit(h);
        vm.expectEmit(true, false, false, true, POD_ADDR);
        emit SeedPod.Committed(2, 2);
        pod.commit(h);
        vm.stopPrank();
        assertEq(pod.commitmentCount(), 4);
    }

    // ---------------------------------------------------------------- metadata

    function test_Metadata() public {
        string[20] memory names = [
            string("Moss Bead"), "Dew Sprout", "Ribbon Fern", "Puff Cap", "Thread Mold", "Lantern Spore",
            "Pebble Mite", "Dust Hopper",
            "Prism Lily", "Echo Fern", "Mirror Morel", "Ink Veil", "Reef Drifter", "Hollow Beetle",
            "Phase Orchid", "Folded Vine", "Void Mycelium", "Orbit Jelly",
            "Tesseract Bloom", "Hypercube Hydra"
        ];
        string[3] memory families = [string("Flora"), "Fungi", "Fauna"];
        string[4] memory rarityNames = [string("Common"), "Rare", "Epic", "Legendary"];
        uint8[20] memory familyOf = [uint8(0), 0, 0, 1, 1, 1, 2, 2, 0, 0, 1, 1, 2, 2, 0, 0, 1, 2, 0, 2];
        for (uint256 id = 1; id <= 20; ++id) {
            (string memory n, uint8 r, string memory f) = pod.specimen(id);
            assertEq(n, names[id - 1]);
            assertEq(f, families[familyOf[id - 1]]);
            assertEq(r, id <= 8 ? 0 : id <= 14 ? 1 : id <= 18 ? 2 : 3);

            // The decoded uri is valid JSON with the same name, rarity and family.
            string memory json = _decodeUri(pod.uri(id));
            assertEq(vm.parseJsonString(json, ".name"), names[id - 1]);
            assertEq(vm.parseJsonString(json, ".attributes[0].value"), rarityNames[r]);
            assertEq(vm.parseJsonString(json, ".attributes[1].value"), f);
        }

        string memory json15 =
            '{"name":"Phase Orchid","description":"Seed Pod specimen #15: Epic Flora. Grown from a provably fair seed pod in Tesseract Garden on the Elysium testnet.","attributes":[{"trait_type":"Rarity","value":"Epic"},{"trait_type":"Family","value":"Flora"}]}';
        assertEq(vm.parseJsonString(json15, ".name"), "Phase Orchid");
        assertEq(pod.uri(15), string.concat("data:application/json;base64,", Base64.encode(bytes(json15))));

        vm.expectRevert(abi.encodeWithSelector(SeedPod.UnknownSpecimen.selector, 0));
        pod.uri(0);
        vm.expectRevert(abi.encodeWithSelector(SeedPod.UnknownSpecimen.selector, 21));
        pod.specimen(21);
    }

    // ---------------------------------------------------------------- the planned round

    /// The planned live round, to the wei in POLLEN. The specimens are random; only their count is checked.
    function test_PlannedRound() public {
        uint256 h0 = pollen.balanceOf(house);
        _commit(10); // 1.
        assertEq(pod.commitmentCount(), 10);

        _open(p2, keccak256("demo-1 #0")); // 2.
        assertEq(pollen.balanceOf(POD_ADDR), 10 ether);
        _reveal(0); // 3.
        assertEq(pod.freeBalance(), 10 ether);
        _open(p3, keccak256("demo-2 #1")); // 4.
        _reveal(1); // 5.
        assertEq(pod.freeBalance(), 20 ether);
        _open(p2, keccak256("demo-1 #2")); // 6.
        uint256 openedAt3 = block.timestamp + 60;
        vm.warp(openedAt3);
        _open(p3, keccak256("demo-2 #3")); // 7.
        _reveal(2); // 8.
        assertEq(pollen.balanceOf(POD_ADDR), 40 ether);
        assertEq(pod.freeBalance(), 30 ether);

        vm.warp(openedAt3 + TIMEOUT + 1);
        vm.prank(p3);
        pod.refund(3); // 9.
        assertEq(pollen.balanceOf(POD_ADDR), 30 ether);
        _open(p2, keccak256("demo-1 #4")); // 10.
        _reveal(4); // 11.
        assertEq(pod.freeBalance(), 40 ether);
        vm.prank(house);
        pod.withdraw(); // 12.

        assertEq(pollen.balanceOf(house), h0 + 40 ether);
        assertEq(pollen.balanceOf(p2), START_POLLEN - 30 ether);
        assertEq(pollen.balanceOf(p3), START_POLLEN - 10 ether);
        assertEq(pollen.balanceOf(POD_ADDR), 0);
        assertEq(pod.openingCount(), 5);
        assertEq(pod.pendingCount(), 0);
        assertEq(_total(p2), 15);
        assertEq(_total(p3), 5);
    }

    // ---------------------------------------------------------------- fuzz

    function testFuzz_DrawIsValid(
        bytes32 secret,
        bytes32 seed,
        uint256 index,
        address player,
        uint8 sinceEpic,
        uint8 sinceLegendary
    ) public view {
        uint256[5] memory ids = pod.draw(secret, seed, index, player, sinceEpic, sinceLegendary);
        uint256[5] memory nat = pod.draw(secret, seed, index, player, 0, 0);
        for (uint256 k; k < 5; ++k) {
            assertGe(ids[k], 1);
            assertLe(ids[k], 20);
            if (k < 4) assertEq(ids[k], nat[k]);
        }
        (bool e, bool l) = _flags(ids);
        (bool ne, bool nl) = _flags(nat);
        if (sinceLegendary >= 9) assertTrue(l);
        if (sinceEpic >= 4) assertTrue(e);
        if (ids[4] != nat[4]) {
            // It can only differ because of pity, and only upwards.
            assertTrue((!nl && sinceLegendary >= 9) || (!ne && sinceEpic >= 4));
            assertGt(ids[4], nat[4]);
        }
    }

    /// Random action sequence with three wallets: the pod's POLLEN always covers the pending openings.
    function testFuzz_AlwaysSolvent(uint8[16] memory actions) public {
        _commit(20);
        address[3] memory players = [p2, p3, stranger];
        vm.prank(house);
        pollen.transfer(stranger, START_POLLEN);
        for (uint256 i; i < actions.length; ++i) {
            address who = players[(actions[i] / 4) % 3];
            uint256 a = actions[i] % 4;
            uint256 pending = pod.pendingOf(who);
            if (a == 0 && pending == 0 && pod.openingCount() < 20) {
                _open(who, keccak256(abi.encode(i)));
            } else if (a == 1 && pending != 0) {
                (, uint64 openedAt,,) = pod.openings(pending - 1);
                if (block.timestamp <= openedAt + TIMEOUT) _reveal(pending - 1);
                else pod.refund(pending - 1);
            } else if (a == 2) {
                vm.warp(block.timestamp + 1801);
            } else if (pod.freeBalance() > 0) {
                vm.prank(house);
                pod.withdraw();
            }
            assertEq(pollen.balanceOf(POD_ADDR), pod.pendingCount() * PRICE + pod.freeBalance());
            assertGe(pollen.balanceOf(POD_ADDR), pod.pendingCount() * PRICE);
        }
    }
}

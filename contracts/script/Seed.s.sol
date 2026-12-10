// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IHooks} from "v4-core/interfaces/IHooks.sol";
import {LPFeeLibrary} from "v4-core/libraries/LPFeeLibrary.sol";
import {PoolKey} from "v4-core/types/PoolKey.sol";
import {Currency} from "v4-core/types/Currency.sol";
import {GardenFactory} from "../src/GardenFactory.sol";
import {GardenPair} from "../src/GardenPair.sol";
import {PoolRegistry} from "../src/PoolRegistry.sol";
import {TokenLauncher} from "../src/TokenLauncher.sol";
import {BondingCurve} from "../src/BondingCurve.sol";
import {GardenV4Router} from "../src/GardenV4Router.sol";

/// @notice Demo data after Deploy.s.sol, so the pages have something to show: fills the faucet, opens a listed
///         NECTAR/POLLEN pool, launches one token with the launcher and one on the bonding curve, and opens the
///         NECTAR/POLLEN Uniswap v4 pool with the anti-sniper hook. Reads the addresses from
///         docs/deployments/<chainId>.json. Run once, from contracts/, with the deployer's wallet:
///         forge script script/Seed.s.sol --rpc-url elysium --account gardener --broadcast --slow
///         A second run stops at once: the faucet is no longer empty.
/// @dev NFTs and staking rewards come later, with the NFT images; the seed pod's commitments are made by the house
///      on the seed pod page, because its master secret must never be in a script or a file.
contract Seed is Script {
    uint256 constant FAUCET_FILL = 2_000_000 ether;
    // NECTAR/POLLEN in both pools at the same price: 1 NECTAR = 10 POLLEN.
    uint256 constant V2_NECTAR = 100_000 ether;
    uint256 constant V2_POLLEN = 1_000_000 ether;
    uint256 constant V4_NECTAR = 10_000 ether;
    uint256 constant V4_POLLEN = 100_000 ether;
    // Launcher token: 1,000,000 THISTLE against 10,000 POLLEN, 5% to the creator, LP locked for 30 days.
    uint256 constant THISTLE_SUPPLY = 1_000_000;
    uint256 constant THISTLE_POLLEN = 10_000 ether;
    uint16 constant THISTLE_CREATOR_BPS = 500;
    uint64 constant THISTLE_LOCK = 30 days;
    // Curve token: a small first buy (4.7% of the supply; the curve allows at most 5%), the rest stays on the
    // curve for visitors.
    uint256 constant CLOVER_FIRST_BUY = 10 ether;

    // Kept in storage rather than as locals, to stay clear of "stack too deep".
    IERC20 pollen;
    IERC20 nectar;
    address faucet;
    GardenFactory factory;
    PoolRegistry registry;
    TokenLauncher launcher;
    BondingCurve curve;
    GardenV4Router v4Router;
    address hook;

    function run() external {
        string memory path =
            string.concat(vm.projectRoot(), "/../docs/deployments/", vm.toString(block.chainid), ".json");
        string memory json = vm.readFile(path);
        pollen = IERC20(vm.parseJsonAddress(json, ".pollen"));
        nectar = IERC20(vm.parseJsonAddress(json, ".nectar"));
        faucet = vm.parseJsonAddress(json, ".faucet");
        factory = GardenFactory(vm.parseJsonAddress(json, ".factory"));
        registry = PoolRegistry(vm.parseJsonAddress(json, ".registry"));
        launcher = TokenLauncher(vm.parseJsonAddress(json, ".launcher"));
        curve = BondingCurve(vm.parseJsonAddress(json, ".curve"));
        v4Router = GardenV4Router(vm.parseJsonAddress(json, ".v4Router"));
        hook = vm.parseJsonAddress(json, ".antiSniperHook");
        require(pollen.balanceOf(faucet) == 0, "Already seeded: the faucet is not empty");

        vm.startBroadcast();
        // 1. Faucet: 2,000 claims of 1,000 POLLEN.
        pollen.transfer(faucet, FAUCET_FILL);
        console.log("Faucet POLLEN:", pollen.balanceOf(faucet));
        _v2Pool();
        _launch();
        _curve();
        _v4Pool();
        vm.stopBroadcast();
    }

    /// 2. NECTAR/POLLEN pool with liquidity, listed in the registry.
    function _v2Pool() private {
        GardenPair pair = GardenPair(factory.createPool(address(nectar), address(pollen)));
        nectar.approve(address(pair), V2_NECTAR);
        pollen.approve(address(pair), V2_POLLEN);
        (uint256 a0, uint256 a1) =
            address(pair.token0()) == address(nectar) ? (V2_NECTAR, V2_POLLEN) : (V2_POLLEN, V2_NECTAR);
        pair.addLiquidity(a0, a1, a0, a1);
        registry.requestListing(address(pair));
        registry.approveListing(address(pair));
        console.log("NECTAR/POLLEN pool:", address(pair));
    }

    /// 3. Launcher: THISTLE/POLLEN. The launcher requests the listing itself; it stays pending for review.
    function _launch() private {
        pollen.approve(address(launcher), THISTLE_POLLEN);
        (, address thistle, address thistlePool) = launcher.launch(
            TokenLauncher.LaunchParams({
                name: "Thistle",
                symbol: "THISTLE",
                supply: THISTLE_SUPPLY,
                quoteToken: address(pollen),
                quoteAmount: THISTLE_POLLEN,
                creatorBps: THISTLE_CREATOR_BPS,
                firstBuyAmount: 0,
                lockDuration: THISTLE_LOCK,
                description: "Demo token of Tesseract Garden, launched with the token launcher.",
                image: "",
                website: "",
                x: "",
                telegram: ""
            })
        );
        console.log("THISTLE:", thistle);
        console.log("THISTLE/POLLEN pool:", thistlePool);
    }

    /// 4. Bonding curve: CLOVER, open until 500 POLLEN is raised.
    function _curve() private {
        pollen.approve(address(curve), CLOVER_FIRST_BUY);
        address clover = curve.launch(
            BondingCurve.LaunchParams({
                name: "Clover",
                symbol: "CLOVER",
                firstBuy: CLOVER_FIRST_BUY,
                description: "Demo token of Tesseract Garden on the bonding curve.",
                image: "",
                website: "",
                x: "",
                telegram: ""
            })
        );
        console.log("CLOVER:", clover);
    }

    /// 5. Uniswap v4: NECTAR/POLLEN with the anti-sniper hook (dynamic fee, tick spacing 60).
    function _v4Pool() private {
        bool nectarFirst = address(nectar) < address(pollen);
        PoolKey memory key = PoolKey({
            currency0: Currency.wrap(nectarFirst ? address(nectar) : address(pollen)),
            currency1: Currency.wrap(nectarFirst ? address(pollen) : address(nectar)),
            fee: LPFeeLibrary.DYNAMIC_FEE_FLAG,
            tickSpacing: 60,
            hooks: IHooks(hook)
        });
        nectar.approve(address(v4Router), V4_NECTAR);
        pollen.approve(address(v4Router), V4_POLLEN);
        (uint256 v0, uint256 v1) = nectarFirst ? (V4_NECTAR, V4_POLLEN) : (V4_POLLEN, V4_NECTAR);
        uint128 liquidity = v4Router.createPool(key, v0, v1, block.timestamp + 1 hours);
        console.log("v4 NECTAR/POLLEN liquidity:", liquidity);
    }
}

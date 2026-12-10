// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, VmSafe, console} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {IPoolManager} from "v4-core/interfaces/IPoolManager.sol";
import {Pollen} from "../src/Pollen.sol";
import {Nectar} from "../src/Nectar.sol";
import {GardenSpecimens} from "../src/GardenSpecimens.sol";
import {SpecimenMarket} from "../src/SpecimenMarket.sol";
import {SpecimenAuction} from "../src/SpecimenAuction.sol";
import {SpecimenStaking} from "../src/SpecimenStaking.sol";
import {GardenFactory} from "../src/GardenFactory.sol";
import {PoolRegistry} from "../src/PoolRegistry.sol";
import {TokenLauncher} from "../src/TokenLauncher.sol";
import {BondingCurve} from "../src/BondingCurve.sol";
import {SeedPod} from "../src/SeedPod.sol";
import {Faucet} from "../src/Faucet.sol";
import {GardenV4Router} from "../src/GardenV4Router.sol";
import {AntiSniperHook} from "../src/AntiSniperHook.sol";
import {HookMiner} from "./HookMiner.sol";

/// @notice Deploys every Tesseract Garden contract in one run and writes their addresses to
///         docs/deployments/<chainId>.json, where the pages read them. The deployer owns everything.
/// @dev Build the PoolManager once first (v4-core's own settings: solc 0.8.26, via-IR):
///      cd lib/v4-core && forge build src/PoolManager.sol && cd ../..
///      Run once, from contracts/:
///      forge script script/Deploy.s.sol --rpc-url elysium --account gardener --broadcast --slow \
///        --verify --verifier blockscout --verifier-url https://testnet.elysium.kinetiq.xyz/api/
///      A second run stops at once: the addresses file of this chain already exists.
///      (https://elysium.kinetiq.xyz/api/ is the mainnet explorer since the mainnet launch; it does not know
///      testnet contracts.)
contract Deploy is Script {
    /// The PoolManager from v4-core's own build: byte for byte Uniswap's official artifact.
    string constant POOL_MANAGER_ARTIFACT = "lib/v4-core/out/PoolManager.sol/PoolManager.json";
    /// forge sends `new X{salt: ...}` through this CREATE2 deployer (present on Elysium and on anvil).
    address constant CREATE2_DEPLOYER = 0x4e59b44847b379578588920cA78FbF26c0B4956C;

    uint256 constant POD_PRICE = 10 ether;
    uint256 constant POD_REVEAL_TIMEOUT = 1 hours;
    uint8 constant POD_PITY_EPIC = 5;
    uint8 constant POD_PITY_LEGENDARY = 10;
    uint256 constant FAUCET_AMOUNT = 1_000 ether;
    uint256 constant FAUCET_COOLDOWN = 24 hours;

    // Kept in storage rather than as locals, to stay clear of "stack too deep".
    address deployer;
    uint256 startBlock;
    Pollen pollen;
    Nectar nectar;
    GardenSpecimens specimens;
    SpecimenMarket market;
    SpecimenAuction auction;
    SpecimenStaking staking;
    GardenFactory factory;
    PoolRegistry registry;
    TokenLauncher launcher;
    BondingCurve curve;
    SeedPod seedPod;
    Faucet faucet;
    IPoolManager poolManager;
    GardenV4Router v4Router;
    AntiSniperHook hook;

    function run() external {
        string memory path = deploymentsPath();
        require(!vm.exists(path), string.concat("Already deployed on this chain, see ", path));

        startBlock = block.number;
        vm.startBroadcast();
        (, deployer,) = vm.readCallers();

        // Tokens and the NFT side.
        pollen = new Pollen();
        nectar = new Nectar();
        specimens = new GardenSpecimens();
        market = new SpecimenMarket(IERC721(address(specimens)), IERC20(address(pollen)));
        auction = new SpecimenAuction(IERC721(address(specimens)), IERC20(address(pollen)));
        staking = new SpecimenStaking(IERC721(address(specimens)), IERC20(address(pollen)));

        // Pools and launchers.
        factory = new GardenFactory();
        registry = new PoolRegistry(address(factory));
        launcher = new TokenLauncher(address(factory), address(registry));
        curve = new BondingCurve(address(pollen), address(factory), address(registry));

        // Seed pod and faucet.
        seedPod = new SeedPod(address(pollen), POD_PRICE, POD_REVEAL_TIMEOUT, POD_PITY_EPIC, POD_PITY_LEGENDARY);
        faucet = new Faucet(IERC20(address(pollen)), FAUCET_AMOUNT, FAUCET_COOLDOWN);

        // Uniswap v4: PoolManager (owned by the deployer), router, then the hook at a mined address whose low bits
        // are exactly the hook's permission flags.
        bytes memory managerCode = abi.encodePacked(vm.getCode(POOL_MANAGER_ARTIFACT), abi.encode(deployer));
        address managerAddress;
        assembly ("memory-safe") {
            managerAddress := create(0, add(managerCode, 0x20), mload(managerCode))
        }
        require(managerAddress != address(0), "PoolManager deployment failed");
        poolManager = IPoolManager(managerAddress);
        v4Router = new GardenV4Router(poolManager);
        bytes32 initCodeHash =
            keccak256(abi.encodePacked(type(AntiSniperHook).creationCode, abi.encode(poolManager, address(v4Router))));
        (bytes32 salt, address predicted) = HookMiner.find(CREATE2_DEPLOYER, initCodeHash);
        hook = new AntiSniperHook{salt: salt}(poolManager, address(v4Router));
        require(address(hook) == predicted, "Hook is not at the mined address");
        vm.stopBroadcast();

        // A dry run (no --broadcast) only simulates, so it must not leave an addresses file behind.
        if (vm.isContext(VmSafe.ForgeContext.ScriptBroadcast)) {
            vm.writeJson(_json(), path);
            console.log("Addresses written to", path);
        } else {
            console.log("Dry run: no addresses file written");
        }
        _log();
    }

    /// @notice docs/deployments/<chainId>.json, seen from contracts/.
    function deploymentsPath() public view returns (string memory) {
        return string.concat(vm.projectRoot(), "/../docs/deployments/", vm.toString(block.chainid), ".json");
    }

    function _json() private returns (string memory json) {
        string memory k = "deployment";
        vm.serializeUint(k, "chainId", block.chainid);
        vm.serializeUint(k, "startBlock", startBlock);
        vm.serializeAddress(k, "deployer", deployer);
        vm.serializeAddress(k, "pollen", address(pollen));
        vm.serializeAddress(k, "nectar", address(nectar));
        vm.serializeAddress(k, "specimens", address(specimens));
        vm.serializeAddress(k, "market", address(market));
        vm.serializeAddress(k, "auction", address(auction));
        vm.serializeAddress(k, "staking", address(staking));
        vm.serializeAddress(k, "factory", address(factory));
        vm.serializeAddress(k, "registry", address(registry));
        vm.serializeAddress(k, "launcher", address(launcher));
        vm.serializeAddress(k, "curve", address(curve));
        vm.serializeAddress(k, "seedPod", address(seedPod));
        vm.serializeAddress(k, "faucet", address(faucet));
        vm.serializeAddress(k, "poolManager", address(poolManager));
        vm.serializeAddress(k, "v4Router", address(v4Router));
        json = vm.serializeAddress(k, "antiSniperHook", address(hook));
    }

    function _log() private view {
        console.log("chainId:", block.chainid);
        console.log("deployer:", deployer);
        console.log("startBlock:", startBlock);
        console.log("Pollen:", address(pollen));
        console.log("Nectar:", address(nectar));
        console.log("GardenSpecimens:", address(specimens));
        console.log("SpecimenMarket:", address(market));
        console.log("SpecimenAuction:", address(auction));
        console.log("SpecimenStaking:", address(staking));
        console.log("GardenFactory:", address(factory));
        console.log("PoolRegistry:", address(registry));
        console.log("TokenLauncher:", address(launcher));
        console.log("BondingCurve:", address(curve));
        console.log("SeedPod:", address(seedPod));
        console.log("Faucet:", address(faucet));
        console.log("PoolManager:", address(poolManager));
        console.log("GardenV4Router:", address(v4Router));
        console.log("AntiSniperHook:", address(hook));
    }
}

// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IDurianEntropy} from "../IDurianEntropy.sol";

interface IChestConsumer {
    function onRandomness(uint256 id, uint256 rng) external;
}

// Independent test stand-in for the public Durian interface.
contract TestnetEntropy is IDurianEntropy {
    struct Request {
        bytes32 seed;
        address consumer;
        uint64 targetBlock;
        uint32 callbackGas;
        bool fulfilled;
        bytes32 sealedHash;
    }

    uint256 private lastId;
    uint256 private constant TEST_FEE = 1e14;
    mapping(uint256 => Request) private requests;
    mapping(uint256 => uint256) public results;

    event CallbackFailed(uint256 indexed id);

    constructor() {
        require(block.chainid == 25925 || block.chainid == 31337, "test chains only");
    }

    function fee(uint32) external pure returns (uint256) { return TEST_FEE; }

    function sealedHash(uint256 id) external view returns (bytes32) { return requests[id].sealedHash; }

    function requestCallback(bytes32 seed, address consumer, uint32 callbackGas)
        external payable returns (uint256 id)
    {
        require(msg.value == TEST_FEE, "wrong fee");
        id = ++lastId;
        requests[id] = Request(seed, consumer, uint64(block.number + 1), callbackGas, false, bytes32(0));
    }

    function status(uint256 id) public view returns (uint8) {
        Request storage item = requests[id];
        if (item.targetBlock == 0) return 0;
        if (item.fulfilled) return 4;
        if (item.sealedHash != bytes32(0)) return 2;
        if (block.number <= item.targetBlock) return 1;
        if (block.number > item.targetBlock + 256) return 3;
        return 2;
    }

    function seal(uint256 id) public {
        require(status(id) == 2, "request not ready");
        Request storage item = requests[id];
        if (item.sealedHash == bytes32(0)) item.sealedHash = blockhash(item.targetBlock);
    }

    function reveal(uint256 id) external returns (uint256 rng) {
        seal(id);
        Request storage item = requests[id];
        item.fulfilled = true;
        rng = uint256(keccak256(abi.encode(item.sealedHash, item.seed, id, item.consumer)));
        results[id] = rng;
        try IChestConsumer(item.consumer).onRandomness{gas: item.callbackGas}(id, rng) {}
        catch { emit CallbackFailed(id); }
    }
}

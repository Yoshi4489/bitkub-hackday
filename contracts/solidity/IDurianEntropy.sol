// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

interface IDurianEntropy {
    function fee(uint32 callbackGas) external view returns (uint256);
    function requestCallback(bytes32 seed, address consumer, uint32 callbackGas) external payable returns (uint256);
    function status(uint256 id) external view returns (uint8);
    function results(uint256 id) external view returns (uint256);
    function sealedHash(uint256 id) external view returns (bytes32);
    function seal(uint256 id) external;
    function reveal(uint256 id) external returns (uint256);
}

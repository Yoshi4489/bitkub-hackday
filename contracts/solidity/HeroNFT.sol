// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {ERC721Enumerable} from "@openzeppelin/contracts/token/ERC721/extensions/ERC721Enumerable.sol";

contract HeroNFT is ERC721Enumerable {
    address public immutable game;
    uint256 private nextTokenId;
    mapping(uint256 => uint8) public heroType;
    mapping(address => mapping(uint8 => uint256)) public heroCount;

    error OnlyGame();

    constructor() ERC721("Night Market Duel Heroes", "NMDH") {
        game = msg.sender;
    }

    function mint(address player, uint8 kind) external returns (uint256 tokenId) {
        if (msg.sender != game) revert OnlyGame();
        tokenId = ++nextTokenId;
        heroType[tokenId] = kind;
        // KUB Wallet accounts may lack an ERC721 receiver. The game mints only to the requesting account.
        _mint(player, tokenId);
    }

    function _update(address to, uint256 tokenId, address auth) internal override returns (address from) {
        from = super._update(to, tokenId, auth);
        if (from == to) return from;
        uint8 kind = heroType[tokenId];
        if (from != address(0)) --heroCount[from][kind];
        if (to != address(0)) ++heroCount[to][kind];
    }
}

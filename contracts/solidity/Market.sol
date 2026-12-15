// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

contract Market is ReentrancyGuard {
    struct Listing { address seller; uint256 price; }

    IERC721 public immutable heroNFT;
    address public immutable treasury;
    uint256 public constant FEE_BPS = 500;
    mapping(uint256 => Listing) public listings;
    mapping(address => uint256) public pending;

    event Listed(uint256 indexed tokenId, address indexed seller, uint256 price);
    event Bought(uint256 indexed tokenId, address indexed seller, address indexed buyer, uint256 price);
    event Cancelled(uint256 indexed tokenId);
    event Withdrawn(address indexed recipient, uint256 amount);

    error InvalidListing();
    error WrongPayment();
    error NoPayout();
    error TransferFailed();

    constructor(address heroNFT_, address treasury_) {
        if (heroNFT_.code.length == 0 || treasury_ == address(0)) revert InvalidListing();
        heroNFT = IERC721(heroNFT_);
        treasury = treasury_;
    }

    function list(uint256 tokenId, uint256 priceKUB) external nonReentrant {
        if (priceKUB == 0 || listings[tokenId].seller != address(0)) revert InvalidListing();
        heroNFT.transferFrom(msg.sender, address(this), tokenId);
        listings[tokenId] = Listing(msg.sender, priceKUB);
        emit Listed(tokenId, msg.sender, priceKUB);
    }

    function buy(uint256 tokenId) external payable nonReentrant {
        Listing memory listing = listings[tokenId];
        if (listing.seller == address(0) || listing.seller == msg.sender) revert InvalidListing();
        if (msg.value != listing.price) revert WrongPayment();
        delete listings[tokenId];
        uint256 fee = listing.price / (10_000 / FEE_BPS);
        pending[listing.seller] += listing.price - fee;
        pending[treasury] += fee;
        heroNFT.transferFrom(address(this), msg.sender, tokenId);
        emit Bought(tokenId, listing.seller, msg.sender, listing.price);
    }

    function cancel(uint256 tokenId) external nonReentrant {
        if (listings[tokenId].seller != msg.sender) revert InvalidListing();
        delete listings[tokenId];
        heroNFT.transferFrom(address(this), msg.sender, tokenId);
        emit Cancelled(tokenId);
    }

    function withdraw() external nonReentrant {
        uint256 amount = pending[msg.sender];
        if (amount == 0) revert NoPayout();
        pending[msg.sender] = 0;
        (bool paid,) = payable(msg.sender).call{value: amount}("");
        if (!paid) revert TransferFailed();
        emit Withdrawn(msg.sender, amount);
    }
}

// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// Fixed-price listings and timed English auctions for hero NFTs, both paid in KUB.
/// The hero is held in escrow while listed or auctioned. Money only moves by pull payment
/// (`pending` + `withdraw`), so a bidder or seller that cannot receive a transfer never blocks anyone.
contract Market is ReentrancyGuard {
    struct Listing { address seller; uint256 price; }
    struct Auction { address seller; uint64 end; uint256 startPrice; address highBidder; uint256 highBid; }

    IERC721 public immutable heroNFT;
    address public immutable treasury;
    uint256 public constant FEE_BPS = 500;
    uint256 public constant MIN_DURATION = 5 minutes;
    uint256 public constant MAX_DURATION = 7 days;
    uint256 public constant BID_STEP_BPS = 500; // each bid must beat the last by at least 5%
    uint256 public constant SNIPE_WINDOW = 2 minutes; // a bid this close to the end pushes the end out
    mapping(uint256 => Listing) public listings;
    mapping(address => uint256) public pending;
    uint256[] private activeTokens;
    mapping(uint256 => uint256) private listingIndex;
    mapping(uint256 => Auction) public auctions;
    uint256[] private activeAuctions;
    mapping(uint256 => uint256) private auctionIndex;

    event Listed(uint256 indexed tokenId, address indexed seller, uint256 price);
    event Bought(uint256 indexed tokenId, address indexed seller, address indexed buyer, uint256 price);
    event Cancelled(uint256 indexed tokenId);
    event Withdrawn(address indexed recipient, uint256 amount);
    event AuctionCreated(uint256 indexed tokenId, address indexed seller, uint256 startPrice, uint64 end);
    event Bid(uint256 indexed tokenId, address indexed bidder, uint256 amount, uint64 end);
    event AuctionSettled(uint256 indexed tokenId, address indexed seller, address indexed winner, uint256 price);
    event AuctionCancelled(uint256 indexed tokenId);

    error InvalidListing();
    error WrongPayment();
    error NoPayout();
    error TransferFailed();
    error InvalidAuction();
    error AuctionEnded();
    error AuctionRunning();
    error BidTooLow();
    error HasBids();

    constructor(address heroNFT_, address treasury_) {
        if (heroNFT_.code.length == 0 || treasury_ == address(0)) revert InvalidListing();
        heroNFT = IERC721(heroNFT_);
        treasury = treasury_;
    }

    function list(uint256 tokenId, uint256 priceKUB) external nonReentrant {
        if (priceKUB == 0 || listings[tokenId].seller != address(0) || auctions[tokenId].seller != address(0)) revert InvalidListing();
        heroNFT.transferFrom(msg.sender, address(this), tokenId);
        listings[tokenId] = Listing(msg.sender, priceKUB);
        listingIndex[tokenId] = activeTokens.length;
        activeTokens.push(tokenId);
        emit Listed(tokenId, msg.sender, priceKUB);
    }

    function buy(uint256 tokenId) external payable nonReentrant {
        Listing memory listing = listings[tokenId];
        if (listing.seller == address(0) || listing.seller == msg.sender) revert InvalidListing();
        if (msg.value != listing.price) revert WrongPayment();
        _removeListing(tokenId);
        uint256 fee = listing.price / (10_000 / FEE_BPS);
        pending[listing.seller] += listing.price - fee;
        pending[treasury] += fee;
        heroNFT.transferFrom(address(this), msg.sender, tokenId);
        emit Bought(tokenId, listing.seller, msg.sender, listing.price);
    }

    function cancel(uint256 tokenId) external nonReentrant {
        if (listings[tokenId].seller != msg.sender) revert InvalidListing();
        _removeListing(tokenId);
        heroNFT.transferFrom(address(this), msg.sender, tokenId);
        emit Cancelled(tokenId);
    }

    // ---- auctions ----

    function createAuction(uint256 tokenId, uint256 startPrice, uint256 duration) external nonReentrant {
        if (startPrice == 0 || duration < MIN_DURATION || duration > MAX_DURATION) revert InvalidAuction();
        if (listings[tokenId].seller != address(0) || auctions[tokenId].seller != address(0)) revert InvalidAuction();
        heroNFT.transferFrom(msg.sender, address(this), tokenId);
        uint64 end = uint64(block.timestamp + duration);
        auctions[tokenId] = Auction(msg.sender, end, startPrice, address(0), 0);
        auctionIndex[tokenId] = activeAuctions.length;
        activeAuctions.push(tokenId);
        emit AuctionCreated(tokenId, msg.sender, startPrice, end);
    }

    function bid(uint256 tokenId) external payable nonReentrant {
        Auction storage a = auctions[tokenId];
        if (a.seller == address(0) || a.seller == msg.sender) revert InvalidAuction();
        if (block.timestamp >= a.end) revert AuctionEnded();
        uint256 minimum = a.highBidder == address(0) ? a.startPrice : a.highBid + _max(a.highBid * BID_STEP_BPS / 10_000, 1);
        if (msg.value < minimum) revert BidTooLow();
        if (a.highBidder != address(0)) pending[a.highBidder] += a.highBid; // the outbid bidder is refunded by withdraw()
        a.highBidder = msg.sender;
        a.highBid = msg.value;
        if (a.end - block.timestamp < SNIPE_WINDOW) a.end = uint64(block.timestamp + SNIPE_WINDOW);
        emit Bid(tokenId, msg.sender, msg.value, a.end);
    }

    /// Anyone can settle once the auction has ended: the winner gets the hero, the seller gets the price minus the fee.
    function settle(uint256 tokenId) external nonReentrant {
        Auction memory a = auctions[tokenId];
        if (a.seller == address(0)) revert InvalidAuction();
        if (block.timestamp < a.end) revert AuctionRunning();
        _removeAuction(tokenId);
        if (a.highBidder == address(0)) {
            heroNFT.transferFrom(address(this), a.seller, tokenId); // nobody bid
        } else {
            uint256 fee = a.highBid / (10_000 / FEE_BPS);
            pending[a.seller] += a.highBid - fee;
            pending[treasury] += fee;
            heroNFT.transferFrom(address(this), a.highBidder, tokenId);
        }
        emit AuctionSettled(tokenId, a.seller, a.highBidder, a.highBid);
    }

    /// The seller can pull the hero back only while nobody has bid.
    function cancelAuction(uint256 tokenId) external nonReentrant {
        Auction memory a = auctions[tokenId];
        if (a.seller != msg.sender) revert InvalidAuction();
        if (a.highBidder != address(0)) revert HasBids();
        _removeAuction(tokenId);
        heroNFT.transferFrom(address(this), msg.sender, tokenId);
        emit AuctionCancelled(tokenId);
    }

    function auctionCount() external view returns (uint256) { return activeAuctions.length; }
    function auctionAt(uint256 position) external view returns (uint256) { return activeAuctions[position]; }

    function withdraw() external nonReentrant {
        uint256 amount = pending[msg.sender];
        if (amount == 0) revert NoPayout();
        pending[msg.sender] = 0;
        (bool paid,) = payable(msg.sender).call{value: amount}("");
        if (!paid) revert TransferFailed();
        emit Withdrawn(msg.sender, amount);
    }

    function listingCount() external view returns (uint256) { return activeTokens.length; }
    function listingAt(uint256 position) external view returns (uint256) { return activeTokens[position]; }

    function _max(uint256 a, uint256 b) private pure returns (uint256) { return a > b ? a : b; }

    function _removeAuction(uint256 tokenId) private {
        uint256 position = auctionIndex[tokenId];
        uint256 last = activeAuctions[activeAuctions.length - 1];
        activeAuctions[position] = last;
        auctionIndex[last] = position;
        activeAuctions.pop();
        delete auctionIndex[tokenId];
        delete auctions[tokenId];
    }

    function _removeListing(uint256 tokenId) private {
        uint256 position = listingIndex[tokenId];
        uint256 last = activeTokens[activeTokens.length - 1];
        activeTokens[position] = last;
        listingIndex[last] = position;
        activeTokens.pop();
        delete listingIndex[tokenId];
        delete listings[tokenId];
    }
}

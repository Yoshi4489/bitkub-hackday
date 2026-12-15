// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {HeroNFT} from "./HeroNFT.sol";
import {IDurianEntropy} from "./IDurianEntropy.sol";
import {Leaderboard} from "./Leaderboard.sol";

contract NightMarket is Ownable, ReentrancyGuard {
    using SafeERC20 for IERC20;
    using Leaderboard for Leaderboard.Board;

    uint8 public constant MAX_CHESTS = 5;
    uint8 public constant MAX_BATCH = 20;
    uint32 public constant CALLBACK_GAS = 250_000;
    IERC20 public immutable usdt;
    IDurianEntropy public immutable entropy;
    HeroNFT public immutable heroNFT;

    struct Price { uint256 kub; uint256 usdt; }
    struct Chest { address player; uint8 heroId; bool opened; }

    Price public accountPrice;
    uint256 public entropyReserve;
    uint256 public kubRevenue;
    mapping(uint8 => Price) public heroPrices;
    mapping(address => bool) public hasAccount;
    mapping(address => uint32) public trophies;
    mapping(address => uint8) public chests;
    mapping(address => mapping(bytes32 => bool)) public submitted;
    mapping(uint256 => Chest) public chestRequests;
    mapping(address => uint8[8]) private decks;
    mapping(address => bool) private savedDeck;
    address[] private players;
    Leaderboard.Board private leaderboard;

    event AccountCreated(address indexed player, bool paidInUSDT);
    event MatchSubmitted(address indexed player, bytes32 indexed replayHash, address indexed opponent, bool won, uint32 score);
    event DefenseDeckSaved(address indexed player, uint8[8] heroIds);
    event ChestRequested(address indexed player, uint256 indexed requestId);
    event ChestOpened(address indexed player, uint256 indexed requestId, uint8 heroId, uint256 tokenId);
    event HeroPurchased(address indexed player, uint8 indexed heroId, uint256 tokenId, bool paidInUSDT);

    error AccountExists();
    error NoAccount();
    error WrongPayment();
    error InvalidResult();
    error InvalidOpponent();
    error InvalidDeck();
    error HeroUnavailable();
    error NoChest();
    error EntropyUnderfunded();
    error InvalidRequest();
    error ChestPending();
    error UnauthorizedEntropy();
    error TransferFailed();
    error DependencyHasNoCode();

    constructor(address usdt_, address entropy_, address owner_, uint256 kubFee, uint256 usdtFee) Ownable(owner_) {
        if (usdt_.code.length == 0 || entropy_.code.length == 0) revert DependencyHasNoCode();
        usdt = IERC20(usdt_);
        entropy = IDurianEntropy(entropy_);
        heroNFT = new HeroNFT();
        accountPrice = Price(kubFee, usdtFee);
    }

    modifier onlyPlayer() {
        if (!hasAccount[msg.sender]) revert NoAccount();
        _;
    }

    function starterHeroIds() external pure returns (uint8[6] memory) {
        return [uint8(0), 1, 2, 3, 4, 7];
    }

    function createAccount(bool payInUSDT) external payable nonReentrant {
        _createAccount(payInUSDT);
    }

    function createAccountKUB() external payable nonReentrant {
        _createAccount(false);
    }

    function createAccountUSDT() external nonReentrant {
        _createAccount(true);
    }

    function _createAccount(bool payInUSDT) private {
        if (hasAccount[msg.sender]) revert AccountExists();
        hasAccount[msg.sender] = true;
        players.push(msg.sender);
        leaderboard.add(msg.sender);
        _takePayment(accountPrice, payInUSDT);
        emit AccountCreated(msg.sender, payInUSDT);
    }

    function hasHero(address player, uint8 heroId) public view returns (bool) {
        return (hasAccount[player] && (heroId <= 4 || heroId == 7)) || heroNFT.heroCount(player, heroId) != 0;
    }

    function playerCount() external view returns (uint256) { return players.length; }
    function playerAt(uint256 position) external view returns (address) { return players[position]; }

    function setDefenseDeck(uint8[8] calldata heroIds) external onlyPlayer {
        if (!_ownsDeck(msg.sender, heroIds)) revert InvalidDeck();
        decks[msg.sender] = heroIds;
        savedDeck[msg.sender] = true;
        emit DefenseDeckSaved(msg.sender, heroIds);
    }

    function getDefenseDeck(address player) external view returns (uint8[8] memory) { return decks[player]; }
    function defenseDeck(address player) external view returns (uint8[8] memory) { return decks[player]; }

    function hasDefenseDeck(address player) public view returns (bool) {
        return savedDeck[player] && _ownsDeck(player, decks[player]);
    }

    function _ownsDeck(address player, uint8[8] memory heroIds) private view returns (bool) {
        for (uint256 i; i < heroIds.length; ++i) {
            if (!hasHero(player, heroIds[i])) return false;
        }
        return true;
    }

    function submitResult(bytes32 replayHash, bool won, address opponent) external onlyPlayer {
        _submit(replayHash, won, opponent);
        leaderboard.update(trophies, msg.sender);
    }

    function submitMatches(bytes32[] calldata hashes, bool[] calldata wins, address[] calldata opponents)
        external onlyPlayer
    {
        uint256 length = hashes.length;
        if (length == 0 || length > MAX_BATCH || length != wins.length || length != opponents.length) {
            revert InvalidResult();
        }
        for (uint256 i; i < length; ++i) _submit(hashes[i], wins[i], opponents[i]);
        leaderboard.update(trophies, msg.sender);
    }

    // The MVP accepts self-reported match outcomes and publishes replay hashes for off-chain inspection.
    function _submit(bytes32 replayHash, bool won, address opponent) private {
        if (replayHash == bytes32(0) || submitted[msg.sender][replayHash]) revert InvalidResult();
        bool pvp = opponent != address(0);
        if (pvp && (opponent == msg.sender || !hasDefenseDeck(opponent))) revert InvalidOpponent();
        submitted[msg.sender][replayHash] = true;
        uint32 score = trophies[msg.sender];
        if (won) {
            score += pvp ? 40 : 30;
            if (chests[msg.sender] < MAX_CHESTS) ++chests[msg.sender];
        } else {
            score = score > 20 ? score - 20 : 0;
        }
        trophies[msg.sender] = score;
        emit MatchSubmitted(msg.sender, replayHash, opponent, won, score);
    }

    function getLeaderboard() external view returns (address[10] memory, uint32[10] memory) {
        return leaderboard.topTen(trophies);
    }

    function topTen() external view returns (address[10] memory, uint32[10] memory) {
        return leaderboard.topTen(trophies);
    }

    function getChestFee() public view returns (uint256) { return entropy.fee(CALLBACK_GAS); }

    function fundEntropy() external payable {
        entropyReserve += msg.value;
    }

    function openChest() external onlyPlayer nonReentrant returns (uint256 requestId) {
        if (chests[msg.sender] == 0) revert NoChest();
        uint256 fee = getChestFee();
        if (fee > entropyReserve) revert EntropyUnderfunded();
        --chests[msg.sender];
        entropyReserve -= fee;
        bytes32 seed = keccak256(abi.encode(msg.sender, block.number, chests[msg.sender]));
        requestId = entropy.requestCallback{value: fee}(seed, address(this), CALLBACK_GAS);
        chestRequests[requestId].player = msg.sender;
        emit ChestRequested(msg.sender, requestId);
    }

    function onRandomness(uint256 requestId, uint256 rng) external {
        if (msg.sender != address(entropy)) revert UnauthorizedEntropy();
        _award(requestId, _rollHero(rng));
    }

    function settleChest(uint256 requestId) external nonReentrant {
        uint8 state = entropy.status(requestId);
        if (state == 4) _award(requestId, _rollHero(entropy.results(requestId)));
        else if (state == 3) _award(requestId, 0);
        else revert ChestPending();
    }

    function _award(uint256 requestId, uint8 heroId) private {
        Chest storage request = chestRequests[requestId];
        if (request.player == address(0) || request.opened) revert InvalidRequest();
        request.opened = true;
        request.heroId = heroId;
        uint256 tokenId = heroNFT.mint(request.player, heroId);
        emit ChestOpened(request.player, requestId, heroId, tokenId);
    }

    function _rollHero(uint256 rng) private pure returns (uint8) {
        uint256 roll = rng % 100;
        uint256 pick = rng / 100;
        if (roll < 60) return uint8(pick % 4);
        if (roll < 88) return 4 + uint8(pick % 4);
        if (roll < 98) return 8 + uint8(pick % 2);
        return 10 + uint8(pick % 2);
    }

    function buyHero(uint8 heroId, bool payInUSDT) external payable onlyPlayer nonReentrant {
        Price memory price = heroPrices[heroId];
        if ((payInUSDT ? price.usdt : price.kub) == 0) revert HeroUnavailable();
        _takePayment(price, payInUSDT);
        uint256 tokenId = heroNFT.mint(msg.sender, heroId);
        emit HeroPurchased(msg.sender, heroId, tokenId, payInUSDT);
    }

    function setPrices(uint256 kubFee, uint256 usdtFee) external onlyOwner {
        accountPrice = Price(kubFee, usdtFee);
    }

    function setHeroPrice(uint8 heroId, uint256 kubPrice, uint256 usdtPrice) external onlyOwner {
        if (heroId < 4 || heroId > 9) revert HeroUnavailable();
        heroPrices[heroId] = Price(kubPrice, usdtPrice);
    }

    function withdraw() external onlyOwner nonReentrant {
        uint256 nativeAmount = kubRevenue;
        kubRevenue = 0;
        uint256 tokenAmount = usdt.balanceOf(address(this));
        address recipient = owner();
        if (tokenAmount != 0) usdt.safeTransfer(recipient, tokenAmount);
        if (nativeAmount != 0) {
            (bool paid,) = payable(recipient).call{value: nativeAmount}("");
            if (!paid) revert TransferFailed();
        }
    }

    function _takePayment(Price memory price, bool payInUSDT) private {
        if (payInUSDT) {
            if (msg.value != 0) revert WrongPayment();
            if (price.usdt != 0) usdt.safeTransferFrom(msg.sender, address(this), price.usdt);
        } else {
            if (msg.value != price.kub) revert WrongPayment();
            kubRevenue += msg.value;
        }
    }
}

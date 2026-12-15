// Auction: bid on other players' heroes, or put one of yours up for sale (timed English auction on
// Market.sol). Everything here is real chain data through the connected wallet's adapter: end times,
// bids and balances come from the contract, and the clock follows the chain's block time so
// anti-sniping extensions show up. The market holds a hero while it is for sale; outbid bids and
// sale proceeds are collected with Withdraw (pull payments, which KUB Wallet smart accounts need).
// There is no text input in Phaser, so bids and prices use steppers and chips.
import Phaser from 'phaser';
import { chain as network } from '../chain/config';
import { publicClient } from '../chain/contracts';
import { AUCTION_MIN_SECONDS } from '../game/chainApi';
import { DURATIONS, cancelAuction, formatKub, loadAuctions, placeBid, settleAuction, startAuction, withdrawProceeds, type AuctionView, type Step } from '../game/market';
import { connectPlayer, marketAction, player, playerChain } from '../store/player';
import { errorText } from '../ui/walletErrors';
import { C, MUTED, TEXT, W, button, fadeIn, header, heroCard, label, showPlayerChanges, toast, withWallet } from '../ui/ui';
import { tabs } from '../ui/brass';

const PAGE = 5;
const POLL_MS = 15_000; // AGENTS.md: never poll the RPC faster than every 12 s
const KUB = 10n ** 18n;
const PRICES = [KUB / 10n, KUB / 2n, KUB, 2n * KUB, 5n * KUB];
const RARITY_COLOR: Record<string, number> = { common: 0x9a9388, rare: 0x6fb1c9, epic: 0xb783d6, legendary: 0xedbe73 };
const kubText = (wei: bigint) => formatKub(wei, 18).replace(' KUB', ''); // exact, for parseKub

const clock = (s: number) => {
  if (s <= 0) return 'Ended';
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}:${String(s % 60).padStart(2, '0')}`;
};

export class Auction extends Phaser.Scene {
  private tab: 'browse' | 'sell' = 'browse';
  private auctions: AuctionView[] = [];
  private pendingKub = 0n;
  private balance: bigint | null = null;
  private skew = 0; // chain time minus this device's clock, in seconds
  private state: 'idle' | 'loading' | 'ready' | 'error' = 'idle';
  private error = '';
  private loadId = 0;
  private wallet = player.address;
  private page = 0;
  private sellPage = 0;
  private timers: { text: Phaser.GameObjects.Text; a: AuctionView; ended: boolean }[] = [];
  private modal: Phaser.GameObjects.GameObject[] = [];
  private sell = { tokenId: null as bigint | null, price: KUB, duration: 3600 };

  constructor() {
    super('Auction');
  }

  create() {
    fadeIn(this);
    this.tab = 'browse';
    this.page = 0;
    this.modal = [];
    this.auctions = [];
    this.state = 'idle';
    this.wallet = player.address;
    this.sell = { tokenId: null, price: KUB, duration: 3600 };
    this.render();
    showPlayerChanges(this, () => {
      if (this.wallet !== player.address) { // wallet switched, disconnected or on the wrong network
        this.wallet = player.address;
        this.auctions = [];
        this.state = 'idle';
        this.closeModal();
        this.sell.tokenId = null;
        void this.readChain();
      }
      if (!this.modal.length) this.render();
    });
    this.time.addEvent({ delay: POLL_MS, loop: true, callback: () => { if (!player.busy && !this.modal.length) void this.readChain(); } });
    void this.readChain();
  }

  private now = () => Math.floor(Date.now() / 1000) + this.skew;

  /** Read auctions, balances and the chain clock. `quiet` keeps the list on screen while refreshing. */
  private async readChain(quiet = true) {
    const me = player.address;
    if (!me) return;
    const id = ++this.loadId;
    if (!quiet || this.state === 'idle' || this.state === 'error') { this.state = 'loading'; if (!this.modal.length) this.render(); }
    try {
      const market = playerChain();
      const [stamp, pending, balance] = await Promise.all([market.chainTime(), market.pending(me), publicClient.getBalance({ address: me })]);
      this.skew = stamp - Math.floor(Date.now() / 1000);
      const auctions = await loadAuctions(market, stamp);
      if (id !== this.loadId || me !== player.address) return; // a newer read or another wallet took over
      Object.assign(this, { auctions, pendingKub: pending, balance, state: 'ready', error: '' });
    } catch (e) {
      if (id !== this.loadId) return;
      Object.assign(this, { state: 'error', error: errorText(e) });
    }
    if (this.scene.isActive() && !this.modal.length && !player.busy) this.render();
  }

  // ---------------------------------------------------------------- layout

  private render() {
    this.children.removeAll(true);
    this.timers = [];
    header(this, 'Auction', `Bid on heroes · 5% fee when sold · ${network.name}`);

    const busy = player.busy;
    const tab = (x: number, text: string, t: 'browse' | 'sell') =>
      button(this, x, 170, text, () => { this.tab = t; this.render(); }, { w: 200, h: 66, size: 26, color: this.tab === t ? C.accent : C.panelLight });
    tab(120, 'Browse', 'browse');
    tab(335, 'Sell a hero', 'sell');
    if (this.pendingKub > 0n) {
      button(this, 590, 170, `Withdraw ${formatKub(this.pendingKub, 3)}`, () => this.withdraw(), { w: 240, h: 66, size: 20, color: C.good, enabled: !busy });
    }

    if (!player.address) {
      label(this, W / 2, 440, 'Connect a wallet to bid or sell', 30);
      label(this, W / 2, 490, player.error || 'Auctions are live on the KUB chain', 22, player.error ? '#ff9d8a' : MUTED);
      button(this, W / 2, 580, 'Connect wallet', () => this.connect(), { w: 420, enabled: !busy });
    } else if (this.state === 'error') {
      label(this, W / 2, 440, 'Could not load auctions', 30);
      label(this, W / 2, 495, this.error, 22, '#ff9d8a', 560);
      button(this, W / 2, 590, 'Try again', () => void this.readChain(false), { w: 360 });
    } else if (this.state !== 'ready') {
      label(this, W / 2, 500, 'Loading auctions from KUB…', 28, MUTED);
    } else if (this.tab === 'browse') this.renderBrowse();
    else this.renderSell();

    tabs(this, 'Auction');
  }

  private async connect() {
    await withWallet(this, connectPlayer, 'Connecting wallet…');
    if (this.scene.isActive()) void this.readChain(false);
  }

  private renderBrowse() {
    if (!this.auctions.length) {
      label(this, W / 2, 480, 'No auctions right now', 32);
      label(this, W / 2, 535, 'Put one of your heroes up under "Sell a hero"', 22, MUTED);
      return;
    }
    const pages = Math.ceil(this.auctions.length / PAGE);
    this.page = Math.min(this.page, pages - 1);
    this.auctions.slice(this.page * PAGE, this.page * PAGE + PAGE).forEach((a, i) => this.row(a, 285 + i * 160));
    if (pages > 1) {
      button(this, 150, 1100, '◀', () => { this.page = (this.page + pages - 1) % pages; this.render(); }, { w: 130, h: 56, size: 26, color: C.panelLight });
      label(this, W / 2, 1100, `Page ${this.page + 1} of ${pages}`, 22, MUTED);
      button(this, 570, 1100, '▶', () => { this.page = (this.page + 1) % pages; this.render(); }, { w: 130, h: 56, size: 26, color: C.panelLight });
    }
  }

  private row(a: AuctionView, y: number) {
    const left = Math.max(0, a.end - this.now());
    const ended = left <= 0;
    const busy = player.busy;
    this.add.rectangle(W / 2, y, W - 40, 148, C.panel).setStrokeStyle(4, RARITY_COLOR[a.rarity] ?? C.panelLight);
    const key = `hero_${a.heroType}`;
    if (this.textures.exists(key)) this.add.image(95, y, key).setDisplaySize(110, 110);
    else this.add.circle(95, y, 45, C.brass);
    label(this, 160, y - 44, a.heroName, 28).setOrigin(0, 0.5);
    label(this, 160, y - 8, a.leading ? `★ You lead · ${a.bidText}` : a.highBidder ? `Top bid ${a.bidText}` : `Start ${formatKub(a.startPrice)}`, 22, a.leading ? '#ffd37a' : TEXT, 280).setOrigin(0, 0.5);
    const t = label(this, 160, y + 28, clock(left), 26, left < 60 ? '#ff9d8a' : MUTED).setOrigin(0, 0.5);
    this.timers.push({ text: t, a, ended });
    label(this, 160, y + 56, a.mine ? 'Your hero' : ended ? 'Waiting to be settled' : `Next bid ${a.minBidText}`, 18, MUTED, 280).setOrigin(0, 0.5);

    const bx = 590;
    if (ended) button(this, bx, y, 'Settle', () => this.settle(a), { w: 170, h: 70, size: 26, color: C.good, enabled: !busy });
    else if (a.mine && !a.highBidder) button(this, bx, y, 'Cancel', () => this.cancel(a), { w: 170, h: 70, size: 26, color: C.rival, enabled: !busy });
    else if (a.mine) label(this, bx, y, 'Has bids', 24, MUTED, 160);
    else button(this, bx, y, a.leading ? 'Raise' : 'Bid', () => this.openBid(a), { w: 170, h: 70, size: 28, enabled: !busy });
  }

  update() {
    if (!this.timers.length) return;
    const now = this.now();
    for (const t of this.timers) {
      const left = Math.max(0, t.a.end - now);
      t.text.setText(clock(left)).setColor(left < 60 ? '#ff9d8a' : MUTED);
      if (left === 0 && !t.ended) { t.ended = true; if (!this.modal.length && !player.busy) this.render(); } // Bid becomes Settle
    }
  }

  // ---------------------------------------------------------------- actions

  /** One wallet action: overlay while confirming, wait for the chain, refresh, then say what happened. */
  private async act(run: Parameters<typeof marketAction<Step>>[0], done: (r: Step) => string) {
    const r = await withWallet(this, () => marketAction(run), 'Confirm in your wallet, then wait for the network…');
    if (!this.scene.isActive()) return;
    await this.readChain(true); // chain data after the confirmed transaction
    this.render();
    if (r) toast(this, r.ok ? done(r) : r.cancelled ? 'Wallet request cancelled.' : r.reason, 1100);
  }

  private settle = (a: AuctionView) => this.act((m) => settleAuction(m, a, this.now()),
    () => a.leading ? `You won ${a.heroName}! Find it in Team.` : a.highBidder ? 'Settled: hero sent to the winner' : 'Settled: hero returned to the seller');
  private cancel = (a: AuctionView) => this.act((m) => cancelAuction(m, a), () => 'Auction cancelled, hero returned');
  private withdraw = () => this.act((m) => withdrawProceeds(m), () => 'Withdrawn to your wallet');

  private closeModal() {
    this.modal.forEach((o) => o.destroy());
    this.modal = [];
  }

  /** Bid dialog: step the amount up or down from the minimum, then place it. */
  private openBid(a: AuctionView) {
    let amount = a.minBid;
    const step = a.minBid / 20n > KUB / 100n ? a.minBid / 20n : KUB / 100n;
    const shade = this.add.rectangle(W / 2, 640, W, 1280, 0x000000, 0.75).setDepth(2000).setInteractive();
    const panel = this.add.rectangle(W / 2, 600, 600, 560, C.panel).setStrokeStyle(4, C.brass).setDepth(2001);
    const parts: Phaser.GameObjects.GameObject[] = [shade, panel];
    const put = <T extends Phaser.GameObjects.GameObject>(o: T) => { (o as unknown as Phaser.GameObjects.Components.Depth).setDepth(2002); parts.push(o); return o; };
    put(label(this, W / 2, 375, `Bid on ${a.heroName}`, 34));
    put(label(this, W / 2, 425, a.highBidder ? `Top bid ${a.bidText}` : `Start price ${formatKub(a.startPrice)}`, 24, MUTED));
    const amt = put(label(this, W / 2, 525, '', 54, '#ffd37a'));
    const warn = put(label(this, W / 2, 595, '', 22, '#ff9d8a', 520));
    let place: Phaser.GameObjects.Container | null = null;
    const paint = () => {
      amt.setText(formatKub(amount, 4));
      const short = this.balance !== null && this.balance < amount;
      warn.setText(short ? `Your wallet has ${formatKub(this.balance ?? 0n, 3)}: not enough for this bid` : this.balance !== null ? `Wallet balance ${formatKub(this.balance, 3)}` : '');
      warn.setColor(short ? '#ff9d8a' : '#b9a98a');
      place?.destroy();
      parts.splice(parts.indexOf(place as never), 1);
      place = put(button(this, 250, 790, 'Place bid', go, { w: 250, h: 80, size: 28, color: C.good, enabled: !short }));
    };
    const go = () => {
      this.closeModal();
      void this.act((m) => placeBid(m, a, kubText(amount), this.now()), () => 'Bid placed');
    };
    put(button(this, 160, 525, '−', () => { amount = amount - step < a.minBid ? a.minBid : amount - step; paint(); }, { w: 100, h: 100, size: 52, color: C.panelLight }));
    put(button(this, 560, 525, '+', () => { amount += step; paint(); }, { w: 100, h: 100, size: 52, color: C.panelLight }));
    put(label(this, W / 2, 668, `Minimum ${a.minBidText}. If someone outbids you, your bid comes back through Withdraw.`, 20, MUTED, 520));
    put(label(this, W / 2, 718, 'A bid in the last 2 minutes extends the auction by 2 minutes.', 20, MUTED, 520));
    put(button(this, 480, 790, 'Close', () => this.closeModal(), { w: 190, h: 80, size: 26, color: C.panelLight }));
    this.modal = parts;
    paint();
  }

  // ---------------------------------------------------------------- sell

  private renderSell() {
    const heroes = player.heroes; // the NFTs in your wallet (starter heroes are not NFTs)
    if (!heroes.length) {
      label(this, W / 2, 470, 'You have no heroes to sell', 32);
      label(this, W / 2, 530, 'Starter heroes cannot be sold. Win ranked matches and open chests in the Shop to find more.', 22, MUTED, 560);
      return;
    }
    const busy = player.busy;
    const pages = Math.ceil(heroes.length / 8);
    this.sellPage = Math.min(this.sellPage, pages - 1);
    label(this, W / 2, 255, pages > 1 ? `1. Pick a hero (page ${this.sellPage + 1} of ${pages})` : '1. Pick a hero', 26);
    if (pages > 1) {
      button(this, 60, 255, '◀', () => { this.sellPage = (this.sellPage + pages - 1) % pages; this.render(); }, { w: 80, h: 50, size: 24, color: C.panelLight });
      button(this, 660, 255, '▶', () => { this.sellPage = (this.sellPage + 1) % pages; this.render(); }, { w: 80, h: 50, size: 24, color: C.panelLight });
    }
    const shown = heroes.slice(this.sellPage * 8, this.sellPage * 8 + 8);
    shown.forEach((h, i) => {
      heroCard(this, 90 + (i % 4) * 180, 365 + Math.floor(i / 4) * 175, h.heroType, {
        w: 150, h: 160, selected: this.sell.tokenId === h.tokenId, dim: this.sell.tokenId !== null && this.sell.tokenId !== h.tokenId,
        onClick: () => { this.sell.tokenId = h.tokenId; this.render(); },
      });
    });
    const base = 365 + Math.ceil(shown.length / 4) * 175 + 20;
    label(this, W / 2, base, '2. Start price', 26);
    PRICES.forEach((p, i) => button(this, 80 + i * 140, base + 60, formatKub(p, 2).replace(' KUB', ''), () => { this.sell.price = p; this.render(); }, { w: 126, h: 62, size: 22, color: this.sell.price === p ? C.accent : C.panelLight }));
    label(this, W / 2, base + 135, '3. Duration', 26);
    DURATIONS.forEach((d, i) => button(this, 120 + i * 240, base + 195, d.label, () => { this.sell.duration = d.seconds; this.render(); }, { w: 220, h: 62, size: 24, color: this.sell.duration === d.seconds ? C.accent : C.panelLight }));
    const ready = this.sell.tokenId !== null && !busy;
    button(this, W / 2, base + 295, this.sell.tokenId !== null ? `Start auction at ${formatKub(this.sell.price, 2)}` : 'Pick a hero first', () => this.startSell(), { w: 560, h: 80, size: 26, color: C.good, enabled: ready });
    label(this, W / 2, base + 360, `The market holds your hero until it ends (min ${AUCTION_MIN_SECONDS / 60} min). First sale asks your wallet to approve the market. Cancel any time before the first bid.`, 18, MUTED, 620);
  }

  private startSell() {
    const id = this.sell.tokenId;
    if (id === null) return;
    const { price, duration } = this.sell;
    this.sell.tokenId = null;
    this.tab = 'browse';
    void this.act((m) => startAuction(m, id, kubText(price), duration), () => 'Auction started');
  }
}

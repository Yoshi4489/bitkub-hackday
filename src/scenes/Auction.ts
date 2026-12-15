// Auction: bid on other players' heroes, or put one of yours up for sale (timed English auction).
// The hero is held by the market while it is for sale; losing bids come back through "Withdraw".
// No text input in Phaser, so bids and prices use steppers and chips.
import Phaser from 'phaser';
import { AUCTION_MIN_SECONDS, type GameChain } from '../game/chainApi';
import { DURATIONS, cancelAuction, formatKub, loadAuctions, placeBid, settleAuction, startAuction, withdrawProceeds, type AuctionView, type Step } from '../game/market';
import { chain } from '../store/chain-stub';
import { openMarket, syncOut } from '../store/marketMock';
import { C, MUTED, TEXT, W, button, fadeIn, header, heroCard, label, tabBar, toast, withWallet } from '../ui/ui';

const PAGE = 5;
const KUB = 10n ** 18n;
const PRICES = [KUB / 10n, KUB / 2n, KUB, 2n * KUB, 5n * KUB];
const RARITY_COLOR: Record<string, number> = { common: 0x9a9388, rare: 0x6fb1c9, epic: 0xb783d6, legendary: 0xedbe73 };

const clock = (s: number) => {
  if (s <= 0) return 'Ended';
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}:${String(s % 60).padStart(2, '0')}`;
};

export class Auction extends Phaser.Scene {
  private market: GameChain | null = null;
  private tab: 'browse' | 'sell' = 'browse';
  private auctions: AuctionView[] = [];
  private pendingKub = 0n;
  private page = 0;
  private timers: { text: Phaser.GameObjects.Text; a: AuctionView; ended: boolean }[] = [];
  private modal: Phaser.GameObjects.GameObject[] = [];
  private sell = { tokenId: null as bigint | null, price: KUB, duration: 3600 };
  private mine: { tokenId: bigint; heroType: number }[] = [];
  private loaded = false;

  constructor() {
    super('Auction');
  }

  create() {
    fadeIn(this);
    this.tab = 'browse';
    this.page = 0;
    this.loaded = false;
    this.modal = [];
    this.sell = { tokenId: null, price: KUB, duration: 3600 };
    this.render();
    this.reload();
  }

  private now = () => Math.floor(Date.now() / 1000);

  private async reload() {
    this.market = await openMarket();
    const me = this.market.account();
    this.auctions = await loadAuctions(this.market, this.now());
    this.pendingKub = me ? await this.market.pending(me) : 0n;
    this.mine = me ? await this.market.ownedHeroes(me) : [];
    this.loaded = true;
    if (this.scene.isActive()) this.render();
  }

  // ---------------------------------------------------------------- layout

  private render() {
    this.children.removeAll(true);
    this.timers = [];
    this.modal = [];
    header(this, 'Auction', 'Bid on heroes · 5% fee when sold');

    const tab = (x: number, text: string, t: 'browse' | 'sell') =>
      button(this, x, 170, text, () => { this.tab = t; this.render(); }, { w: 200, h: 66, size: 26, color: this.tab === t ? C.accent : C.panelLight });
    tab(120, 'Browse', 'browse');
    tab(335, 'Sell a hero', 'sell');
    if (this.pendingKub > 0n) {
      button(this, 590, 170, `Withdraw ${formatKub(this.pendingKub, 3)}`, () => this.withdraw(), { w: 240, h: 66, size: 20, color: C.good });
    }

    if (!chain.account) {
      label(this, W / 2, 470, 'Connect a wallet to bid or sell', 30);
      button(this, W / 2, 570, 'Connect wallet', async () => { await withWallet(this, () => chain.connect(), 'Connecting wallet…'); this.reload(); }, { w: 420 });
    } else if (!this.loaded) {
      label(this, W / 2, 500, 'Loading auctions…', 28, MUTED);
    } else if (this.tab === 'browse') this.renderBrowse();
    else this.renderSell();

    tabBar(this, 'Auction');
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
    const ended = a.secondsLeft <= 0;
    this.add.rectangle(W / 2, y, W - 40, 148, C.panel).setStrokeStyle(4, RARITY_COLOR[a.rarity] ?? C.panelLight);
    const key = `hero_${a.heroType}`;
    if (this.textures.exists(key)) this.add.image(95, y, key).setDisplaySize(110, 110);
    else this.add.circle(95, y, 45, C.brass);
    label(this, 160, y - 44, a.heroName, 28).setOrigin(0, 0.5);
    label(this, 160, y - 8, a.leading ? `★ You lead · ${a.bidText}` : a.highBidder ? `Top bid ${a.bidText}` : `Start ${formatKub(a.startPrice)}`, 22, a.leading ? '#ffd37a' : TEXT, 280).setOrigin(0, 0.5);
    const t = label(this, 160, y + 28, clock(a.secondsLeft), 26, a.secondsLeft < 60 ? '#ff9d8a' : MUTED).setOrigin(0, 0.5);
    this.timers.push({ text: t, a, ended });
    label(this, 160, y + 56, a.mine ? 'Your hero' : `Next bid ${a.minBidText}`, 18, MUTED, 280).setOrigin(0, 0.5);

    const bx = 590;
    if (ended) button(this, bx, y, 'Settle', () => this.settle(a), { w: 170, h: 70, size: 26, color: C.good });
    else if (a.mine && !a.highBidder) button(this, bx, y, 'Cancel', () => this.cancel(a), { w: 170, h: 70, size: 26, color: C.rival });
    else if (a.mine) label(this, bx, y, 'Has bids', 24, MUTED, 160);
    else button(this, bx, y, a.leading ? 'Raise' : 'Bid', () => this.openBid(a), { w: 170, h: 70, size: 28 });
  }

  update() {
    if (!this.timers.length) return;
    const now = this.now();
    for (const t of this.timers) {
      const left = Math.max(0, t.a.end - now);
      t.text.setText(clock(left)).setColor(left < 60 ? '#ff9d8a' : MUTED);
      if (left === 0 && !t.ended && !this.modal.length) this.reload(); // swap Bid for Settle
    }
  }

  // ---------------------------------------------------------------- actions

  private async run(fn: () => Promise<Step>, done: string) {
    const r = await withWallet(this, fn);
    if (!r) return;
    syncOut();
    await this.reload(); // re-renders, so toast after it
    toast(this, r.ok ? done : r.cancelled ? 'Cancelled. Nothing was sent.' : r.reason, 1100);
  }

  private settle = (a: AuctionView) => this.run(() => settleAuction(this.market!, a, this.now()), a.highBidder ? 'Settled: hero and payout sent' : 'Settled: hero returned');
  private cancel = (a: AuctionView) => this.run(() => cancelAuction(this.market!, a), 'Auction cancelled, hero returned');
  private withdraw = () => this.run(async () => withdrawProceeds(this.market!), 'Withdrawn to your wallet');

  /** Bid dialog: step the amount up or down from the minimum, then place it. */
  private openBid(a: AuctionView) {
    let amount = a.minBid;
    const step = a.minBid / 20n > KUB / 100n ? a.minBid / 20n : KUB / 100n;
    const shade = this.add.rectangle(W / 2, 640, W, 1280, 0x000000, 0.75).setDepth(2000).setInteractive();
    const panel = this.add.rectangle(W / 2, 600, 600, 520, C.panel).setStrokeStyle(4, C.brass).setDepth(2001);
    const parts: Phaser.GameObjects.GameObject[] = [shade, panel];
    const put = <T extends Phaser.GameObjects.GameObject>(o: T) => { (o as unknown as Phaser.GameObjects.Components.Depth).setDepth(2002); parts.push(o); return o; };
    put(label(this, W / 2, 400, `Bid on ${a.heroName}`, 34));
    put(label(this, W / 2, 452, a.highBidder ? `Top bid ${a.bidText}` : `Start price ${formatKub(a.startPrice)}`, 24, MUTED));
    const amt = put(label(this, W / 2, 560, '', 54, '#ffd37a'));
    const render = () => amt.setText(formatKub(amount, 4));
    render();
    put(button(this, 160, 560, '−', () => { amount = amount - step < a.minBid ? a.minBid : amount - step; render(); }, { w: 100, h: 100, size: 52, color: C.panelLight }));
    put(button(this, 560, 560, '+', () => { amount += step; render(); }, { w: 100, h: 100, size: 52, color: C.panelLight }));
    put(label(this, W / 2, 640, `Minimum ${a.minBidText}. If someone outbids you, your bid comes back through Withdraw.`, 20, MUTED, 500));
    put(label(this, W / 2, 690, 'A bid in the last 2 minutes extends the auction by 2 minutes.', 20, MUTED, 500));
    put(button(this, 250, 780, 'Place bid', () => {
      parts.forEach((o) => o.destroy());
      this.modal = [];
      this.run(() => placeBid(this.market!, a, formatKub(amount, 18).replace(' KUB', ''), this.now()), 'Bid placed');
    }, { w: 250, h: 80, size: 28, color: C.good }));
    put(button(this, 480, 780, 'Close', () => { parts.forEach((o) => o.destroy()); this.modal = []; }, { w: 190, h: 80, size: 26, color: C.panelLight }));
    this.modal = parts;
  }

  // ---------------------------------------------------------------- sell

  private renderSell() {
    if (!this.mine.length) {
      label(this, W / 2, 470, 'You have no heroes to sell', 32);
      label(this, W / 2, 530, 'Starter heroes cannot be sold. Win ranked matches and open chests to find more.', 22, MUTED, 560);
      return;
    }
    label(this, W / 2, 255, '1. Pick a hero', 26);
    this.mine.forEach((h, i) => {
      heroCard(this, 90 + (i % 4) * 180, 365 + Math.floor(i / 4) * 175, h.heroType, {
        w: 150, h: 160, selected: this.sell.tokenId === h.tokenId, dim: this.sell.tokenId !== null && this.sell.tokenId !== h.tokenId,
        onClick: () => { this.sell.tokenId = h.tokenId; this.render(); },
      });
    });
    const base = 365 + Math.ceil(this.mine.length / 4) * 175 + 20;
    label(this, W / 2, base, '2. Start price', 26);
    PRICES.forEach((p, i) => button(this, 80 + i * 140, base + 60, formatKub(p, 2).replace(' KUB', ''), () => { this.sell.price = p; this.render(); }, { w: 126, h: 62, size: 22, color: this.sell.price === p ? C.accent : C.panelLight }));
    label(this, W / 2, base + 135, '3. Duration', 26);
    DURATIONS.forEach((d, i) => button(this, 120 + i * 240, base + 195, d.label, () => { this.sell.duration = d.seconds; this.render(); }, { w: 220, h: 62, size: 24, color: this.sell.duration === d.seconds ? C.accent : C.panelLight }));
    const ready = this.sell.tokenId !== null;
    button(this, W / 2, base + 295, ready ? `Start auction at ${formatKub(this.sell.price, 2)}` : 'Pick a hero first', () => this.startSell(), { w: 560, h: 80, size: 26, color: C.good, enabled: ready });
    label(this, W / 2, base + 360, `The market holds your hero until it ends (min ${AUCTION_MIN_SECONDS / 60} min). Cancel any time before the first bid.`, 18, MUTED, 600);
  }

  private async startSell() {
    const id = this.sell.tokenId;
    if (id === null) return;
    const r = await withWallet(this, () => startAuction(this.market!, id, formatKub(this.sell.price, 18).replace(' KUB', ''), this.sell.duration));
    if (!r) return;
    if (!r.ok) return void toast(this, r.cancelled ? 'Cancelled. Nothing was sent.' : r.reason, 1100);
    syncOut();
    this.sell.tokenId = null;
    this.tab = 'browse';
    await this.reload();
    toast(this, 'Auction started', 1100);
  }
}

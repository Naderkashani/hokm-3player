// حکم سه‌نفره — نسخهٔ تک‌فایلی برای بارگذاری آسان با گوشی
const SUITS = ["S", "H", "D", "C"];
const TRUMP_SUIT = "S";
const MAX_CHAT_MESSAGES = 100;
const MAX_CHAT_LENGTH = 500;

export function createDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (let rank = 2; rank <= 14; rank++) {
      deck.push({ id: `${suit}${rank}`, suit, rank });
    }
  }
  return deck;
}

export function shuffle(cards, rng = Math.random) {
  const result = [...cards];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function sortHand(hand) {
  const suitOrder = { S: 0, H: 1, D: 2, C: 3 };
  return [...hand].sort((a, b) => suitOrder[a.suit] - suitOrder[b.suit] || b.rank - a.rank);
}

export function removedCount(handSize) {
  return 52 - 3 * handSize;
}

export function dealRound(handSize, rng = Math.random) {
  if (!Number.isInteger(handSize) || handSize < 1 || handSize > 17) {
    throw new Error("invalid hand size");
  }
  const deck = shuffle(createDeck(), rng);
  const removed = deck.slice(0, removedCount(handSize));
  const inPlay = deck.slice(removed.length);
  const hands = [[], [], []];
  inPlay.forEach((card, index) => hands[index % 3].push(card));
  return { hands: hands.map(sortHand), removed };
}

export function rolesForDealer(dealerSeat) {
  return {
    dealerSeat,
    firstBidderSeat: (dealerSeat + 1) % 3,
    leaderSeat: (dealerSeat + 2) % 3,
    bidOrder: [(dealerSeat + 1) % 3, (dealerSeat + 2) % 3, dealerSeat],
  };
}

export function forbiddenDealerBid(handSize, firstBid, secondBid) {
  const value = handSize - firstBid - secondBid;
  return value >= 0 && value <= handSize ? value : null;
}

export function legalCards(hand, currentTrick) {
  if (!currentTrick?.length) return [...hand];
  const ledSuit = currentTrick[0].card.suit;
  const following = hand.filter((card) => card.suit === ledSuit);
  return following.length ? following : [...hand];
}

export function trickWinnerSeat(currentTrick) {
  if (!currentTrick?.length) throw new Error("empty trick");
  const ledSuit = currentTrick[0].card.suit;
  let winner = currentTrick[0];
  for (const play of currentTrick.slice(1)) {
    const card = play.card;
    const best = winner.card;
    const cardIsTrump = card.suit === TRUMP_SUIT;
    const bestIsTrump = best.suit === TRUMP_SUIT;
    if (
      (cardIsTrump && !bestIsTrump) ||
      (cardIsTrump === bestIsTrump && card.suit === best.suit && card.rank > best.rank) ||
      (!bestIsTrump && card.suit === ledSuit && best.suit !== ledSuit)
    ) {
      winner = play;
    }
  }
  return winner.seat;
}

export function scoreRound(bid, tricks) {
  if (tricks === bid) return bid + 10;
  if (bid > tricks) return tricks;
  return -tricks;
}

export function createRoomState(code) {
  return {
    code,
    phase: "lobby",
    players: [],
    hostSeat: 0,
    roundIndex: 0,
    handSize: 17,
    dealerSeat: null,
    firstBidderSeat: null,
    leaderSeat: null,
    currentTurnSeat: null,
    bidTurnIndex: 0,
    hands: [[], [], []],
    removed: [],
    bids: [null, null, null],
    tricksTaken: [0, 0, 0],
    currentTrick: [],
    trickLeaderSeat: null,
    lastTrick: null,
    history: [],
    winnerSeats: [],
    chat: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

function touch(state) {
  state.updatedAt = Date.now();
  return state;
}

export function addPlayer(state, name) {
  if (state.phase !== "lobby") throw new Error("بازی شروع شده است");
  if (state.players.length >= 3) throw new Error("اتاق پر است");
  const cleanName = String(name || "").trim().replace(/\s+/g, " ").slice(0, 24);
  if (!cleanName) throw new Error("نام را وارد کنید");
  if (state.players.some((p) => p.name.toLocaleLowerCase("fa") === cleanName.toLocaleLowerCase("fa"))) {
    throw new Error("این نام قبلاً در اتاق هست");
  }
  const player = { seat: state.players.length, name: cleanName, score: 0 };
  state.players.push(player);
  return touch(state), player;
}

export function addChatMessage(state, seat, text, now = Date.now()) {
  const player = state.players.find((p) => p.seat === seat);
  if (!player) throw new Error("فقط بازیکن‌های اتاق می‌توانند پیام بفرستند");
  const cleanText = String(text ?? "").trim();
  if (!cleanText) throw new Error("پیام خالی است");
  if (cleanText.length > MAX_CHAT_LENGTH) throw new Error("پیام بیش از حد طولانی است");
  if (!Array.isArray(state.chat)) state.chat = [];
  const message = { seat, name: player.name, text: cleanText, at: now };
  state.chat.push(message);
  if (state.chat.length > MAX_CHAT_MESSAGES) {
    state.chat = state.chat.slice(-MAX_CHAT_MESSAGES);
  }
  touch(state);
  return message;
}

function setupRound(state, rng) {
  state.handSize = 17 - state.roundIndex;
  const roles = rolesForDealer(state.dealerSeat);
  state.firstBidderSeat = roles.firstBidderSeat;
  state.leaderSeat = roles.leaderSeat;
  state.bidTurnIndex = 0;
  state.currentTurnSeat = roles.bidOrder[0];
  state.trickLeaderSeat = roles.leaderSeat;
  const dealt = dealRound(state.handSize, rng);
  state.hands = dealt.hands;
  state.removed = dealt.removed;
  state.bids = [null, null, null];
  state.tricksTaken = [0, 0, 0];
  state.currentTrick = [];
  state.lastTrick = null;
  state.phase = "bidding";
  return touch(state);
}

export function startGame(state, rng = Math.random) {
  if (state.phase !== "lobby") throw new Error("بازی قبلاً شروع شده است");
  if (state.players.length !== 3) throw new Error("برای شروع باید هر سه بازیکن حاضر باشند");
  state.roundIndex = 0;
  state.dealerSeat = Math.floor(rng() * 3);
  state.history = [];
  state.winnerSeats = [];
  state.players.forEach((p) => { p.score = 0; });
  return setupRound(state, rng);
}

export function placeBid(state, seat, value) {
  if (state.phase !== "bidding") throw new Error("الآن نوبت اعلام عدد نیست");
  const { bidOrder } = rolesForDealer(state.dealerSeat);
  if (bidOrder[state.bidTurnIndex] !== seat) throw new Error("نوبت اعلام عدد شما نیست");
  if (!Number.isInteger(value) || value < 0 || value > state.handSize) {
    throw new Error("عدد اعلامی معتبر نیست");
  }
  if (seat === state.dealerSeat) {
    const others = state.bids.filter((bid, i) => i !== seat);
    if (value === forbiddenDealerBid(state.handSize, others[0], others[1])) {
      throw new Error("مجموع عددها نباید برابر تعداد دست‌ها شود");
    }
  }
  state.bids[seat] = value;
  state.bidTurnIndex += 1;
  if (state.bidTurnIndex >= 3) {
    state.phase = "playing";
    state.currentTurnSeat = state.leaderSeat;
    state.trickLeaderSeat = state.leaderSeat;
  } else {
    state.currentTurnSeat = bidOrder[state.bidTurnIndex];
  }
  return touch(state);
}

export function playCard(state, seat, cardId) {
  if (state.phase !== "playing") throw new Error("الآن نوبت بازی کردن کارت نیست");
  if (state.currentTurnSeat !== seat) throw new Error("نوبت شما نیست");
  const hand = state.hands[seat];
  const cardIndex = hand.findIndex((card) => card.id === cardId);
  if (cardIndex < 0) throw new Error("این کارت در دست شما نیست");
  const card = hand[cardIndex];
  if (!legalCards(hand, state.currentTrick).some((legal) => legal.id === cardId)) {
    throw new Error("اگر از خال اول دارید، باید همان خال را بازی کنید");
  }

  hand.splice(cardIndex, 1);
  state.currentTrick.push({ seat, card });

  if (state.currentTrick.length < 3) {
    state.currentTurnSeat = (seat + 1) % 3;
    return touch(state);
  }

  const winnerSeat = trickWinnerSeat(state.currentTrick);
  state.tricksTaken[winnerSeat] += 1;
  state.lastTrick = {
    plays: state.currentTrick,
    winnerSeat,
    leaderSeat: state.trickLeaderSeat,
  };
  state.currentTrick = [];
  state.trickLeaderSeat = winnerSeat;
  state.currentTurnSeat = winnerSeat;

  if (state.hands.every((h) => h.length === 0)) {
    finishRound(state);
  }
  return touch(state);
}

function finishRound(state) {
  const scores = state.players.map((player, seat) => scoreRound(state.bids[seat], state.tricksTaken[seat]));
  scores.forEach((score, seat) => { state.players[seat].score += score; });
  state.history.push({
    round: state.roundIndex + 1,
    handSize: state.handSize,
    dealerSeat: state.dealerSeat,
    firstBidderSeat: state.firstBidderSeat,
    leaderSeat: state.leaderSeat,
    bids: [...state.bids],
    tricksTaken: [...state.tricksTaken],
    scores,
    totals: state.players.map((p) => p.score),
  });
  state.currentTurnSeat = null;
  if (state.handSize === 1) {
    state.phase = "finished";
    const best = Math.max(...state.players.map((p) => p.score));
    state.winnerSeats = state.players.filter((p) => p.score === best).map((p) => p.seat);
  } else {
    state.phase = "roundEnd";
  }
}

export function nextRound(state, rng = Math.random) {
  if (state.phase !== "roundEnd") throw new Error("دست بعدی هنوز آماده نیست");
  state.roundIndex += 1;
  state.dealerSeat = (state.dealerSeat + 1) % 3;
  return setupRound(state, rng);
}

export function rematch(state, rng = Math.random) {
  if (state.phase !== "finished") throw new Error("بازی هنوز تمام نشده است");
  state.roundIndex = 0;
  state.dealerSeat = Math.floor(rng() * 3);
  state.history = [];
  state.winnerSeats = [];
  state.players.forEach((p) => { p.score = 0; });
  return setupRound(state, rng);
}

export function publicState(state, viewerSeat, connectedSeats = []) {
  const connected = new Set(connectedSeats);
  const legal = viewerSeat == null || state.phase !== "playing" || state.currentTurnSeat !== viewerSeat
    ? []
    : legalCards(state.hands[viewerSeat], state.currentTrick).map((card) => card.id);
  let forbiddenBid = null;
  if (state.phase === "bidding" && viewerSeat === state.dealerSeat && state.bidTurnIndex === 2) {
    const others = state.bids.filter((bid, i) => i !== viewerSeat);
    forbiddenBid = forbiddenDealerBid(state.handSize, others[0], others[1]);
  }
  return {
    code: state.code,
    phase: state.phase,
    hostSeat: state.hostSeat,
    viewerSeat,
    players: state.players.map((p) => ({
      seat: p.seat,
      name: p.name,
      score: p.score,
      connected: connected.has(p.seat),
      cardCount: state.hands[p.seat]?.length || 0,
    })),
    round: state.roundIndex + 1,
    handSize: state.handSize,
    removedCount: state.phase === "lobby" ? 0 : removedCount(state.handSize),
    dealerSeat: state.dealerSeat,
    firstBidderSeat: state.firstBidderSeat,
    leaderSeat: state.leaderSeat,
    currentTurnSeat: state.currentTurnSeat,
    bidOrder: state.dealerSeat == null ? [] : rolesForDealer(state.dealerSeat).bidOrder,
    bids: [...state.bids],
    forbiddenBid,
    tricksTaken: [...state.tricksTaken],
    hand: viewerSeat == null ? [] : state.hands[viewerSeat],
    legalCardIds: legal,
    currentTrick: state.currentTrick,
    trickLeaderSeat: state.trickLeaderSeat,
    lastTrick: state.lastTrick,
    history: state.history,
    winnerSeats: state.winnerSeats,
    chat: Array.isArray(state.chat) ? state.chat.slice(-MAX_CHAT_MESSAGES) : [],
    updatedAt: state.updatedAt,
  };
}

const PAGE_HTML = "<!doctype html>\n<html lang=\"fa\" dir=\"rtl\">\n<head>\n  <meta charset=\"utf-8\">\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1, viewport-fit=cover\">\n  <meta name=\"theme-color\" content=\"#073b2d\">\n  <title>حکم سه‌نفره</title>\n  <style>\n:root {\n  color-scheme: dark;\n  --bg: #041f18;\n  --panel: #0b3529;\n  --panel-2: #104635;\n  --felt: #08704f;\n  --felt-2: #05543c;\n  --gold: #f4c95d;\n  --text: #f7f3e8;\n  --muted: #bdd2c8;\n  --red: #d93636;\n  --line: rgba(255,255,255,.16);\n  font-family: Tahoma, Arial, sans-serif;\n}\n* { box-sizing: border-box; }\nbody {\n  margin: 0;\n  min-height: 100vh;\n  background: radial-gradient(circle at 50% -10%, #17664d, var(--bg) 58%);\n  color: var(--text);\n}\nbutton, input { font: inherit; }\nbutton { cursor: pointer; }\nbutton:disabled { cursor: not-allowed; opacity: .45; }\n.shell { width: min(1040px, 100%); margin: 0 auto; padding: 16px 12px 36px; }\n.topbar { display: flex; justify-content: space-between; align-items: center; gap: 16px; margin: 4px 2px 16px; }\n.topbar h1 { margin: 0; font-size: clamp(28px, 6vw, 44px); }\n.topbar p { margin: 4px 0 0; color: var(--muted); }\n.connection { padding: 7px 12px; border: 1px solid var(--line); border-radius: 999px; background: rgba(0,0,0,.22); white-space: nowrap; }\n.connection.online { color: #9ff0bd; }\n.connection.offline { color: #ffb4a8; }\n.panel { background: linear-gradient(145deg, var(--panel-2), var(--panel)); border: 1px solid var(--line); border-radius: 20px; padding: 18px; box-shadow: 0 18px 45px rgba(0,0,0,.28); }\n.entry { max-width: 520px; margin: 24px auto; display: grid; gap: 14px; }\n.entry h2, .score-panel h2 { margin: 0 0 4px; }\nlabel { display: grid; gap: 7px; color: var(--muted); }\ninput { width: 100%; border: 1px solid var(--line); border-radius: 12px; padding: 13px 14px; background: rgba(0,0,0,.25); color: var(--text); outline: none; }\ninput:focus { border-color: var(--gold); box-shadow: 0 0 0 3px rgba(244,201,93,.18); }\n.primary, .secondary, .small { border: 0; border-radius: 12px; padding: 13px 16px; font-weight: 700; }\n.primary { background: var(--gold); color: #2d2104; }\n.secondary { background: #e8f2ed; color: #073b2d; }\n.small { padding: 9px 12px; background: rgba(255,255,255,.13); color: var(--text); }\n.small.ghost { background: transparent; border: 1px solid var(--line); }\n.divider { display: flex; align-items: center; gap: 12px; color: var(--muted); }\n.divider::before, .divider::after { content: \"\"; height: 1px; background: var(--line); flex: 1; }\n.hint { margin: 0; color: var(--muted); line-height: 1.9; font-size: 14px; }\n.hidden { display: none !important; }\n.room-line { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 12px 16px; }\n.room-line > div { display: flex; align-items: center; gap: 10px; margin-inline-end: auto; }\n.room-line span { color: var(--muted); }\n.room-line strong { font-size: 24px; letter-spacing: 2px; color: var(--gold); }\n.status { margin: 14px 2px; padding: 13px 16px; border-radius: 14px; background: rgba(244,201,93,.14); border: 1px solid rgba(244,201,93,.35); line-height: 1.9; text-align: center; font-weight: 700; }\n.table-wrap { border: 1px solid rgba(255,255,255,.18); border-radius: 28px; padding: 14px; background: linear-gradient(160deg, rgba(255,255,255,.08), rgba(0,0,0,.18)); box-shadow: inset 0 0 0 8px rgba(80,45,18,.35), 0 20px 50px rgba(0,0,0,.3); }\n.opponents { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 10px; }\n.opponent { min-height: 82px; border: 1px solid var(--line); border-radius: 16px; padding: 10px; background: rgba(0,0,0,.22); text-align: center; }\n.opponent.turn { border-color: var(--gold); box-shadow: 0 0 0 2px rgba(244,201,93,.25); }\n.opponent .name { font-weight: 800; }\n.opponent .meta { color: var(--muted); font-size: 13px; margin-top: 5px; line-height: 1.7; }\n.card-backs { display: flex; justify-content: center; margin-top: 7px; direction: ltr; }\n.mini-back { width: 18px; height: 26px; margin-left: -8px; border-radius: 4px; border: 1px solid #d8e5df; background: repeating-linear-gradient(45deg, #8b1e2d 0 4px, #64121f 4px 8px); }\n.felt { position: relative; min-height: 230px; border-radius: 24px; background: radial-gradient(circle, var(--felt), var(--felt-2) 72%); border: 1px solid rgba(255,255,255,.18); display: grid; place-items: center; padding: 34px 12px 18px; overflow: hidden; }\n.trump { position: absolute; top: 10px; inset-inline-start: 14px; color: #ffe6a3; font-weight: 800; }\n.trick { display: flex; justify-content: center; align-items: flex-start; gap: clamp(8px, 4vw, 34px); min-height: 132px; direction: ltr; }\n.played { text-align: center; }\n.played .who { margin-top: 7px; direction: rtl; font-size: 13px; color: #eef8f2; max-width: 92px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }\n.empty-slot { width: 76px; height: 108px; border: 2px dashed rgba(255,255,255,.28); border-radius: 10px; display: grid; place-items: center; color: rgba(255,255,255,.55); direction: rtl; font-size: 13px; }\n.last-trick { min-height: 24px; color: #d9eee3; font-size: 14px; text-align: center; }\n.card { position: relative; width: 76px; height: 108px; flex: 0 0 auto; border: 1px solid #cfd8d2; border-radius: 10px; background: linear-gradient(145deg, #fff, #edf1ee); color: #17211c; box-shadow: 0 8px 18px rgba(0,0,0,.28); direction: ltr; }\n.card.red { color: var(--red); }\n.card .corner { position: absolute; top: 6px; left: 7px; display: grid; justify-items: center; line-height: 1; font-weight: 900; }\n.card .corner.bottom { top: auto; left: auto; bottom: 6px; right: 7px; transform: rotate(180deg); }\n.card .pip { position: absolute; inset: 0; display: grid; place-items: center; font-size: 42px; }\n.card .rank-name { position: absolute; bottom: 7px; left: 0; right: 0; text-align: center; font-size: 11px; font-weight: 700; direction: rtl; }\n.bid-panel, .action-panel { margin-top: 12px; padding: 14px; border-radius: 16px; background: rgba(0,0,0,.25); border: 1px solid var(--line); text-align: center; }\n.bid-panel h3, .action-panel h3 { margin: 0 0 10px; }\n.bid-buttons { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }\n.bid-buttons button { min-width: 46px; height: 46px; border-radius: 50%; border: 1px solid var(--line); background: #eef6f1; color: #073b2d; font-weight: 900; }\n.bid-buttons button:not(:disabled):hover { background: var(--gold); }\n.hand-title { display: flex; justify-content: space-between; margin: 16px 4px 8px; color: var(--muted); }\n.hand { display: flex; overflow-x: auto; padding: 18px 8px 12px; direction: ltr; scrollbar-width: thin; }\n.hand .card { margin-left: -28px; transition: transform .16s ease, box-shadow .16s ease; }\n.hand .card:first-child { margin-left: 0; }\n.hand .card.playable { transform: translateY(-12px); box-shadow: 0 0 0 3px var(--gold), 0 14px 24px rgba(0,0,0,.35); }\n.hand .card.playable:hover { transform: translateY(-18px); }\n.hand .card.not-playable { filter: saturate(.65) brightness(.82); }\n.score-panel { margin-top: 16px; }\n.table-scroll { overflow-x: auto; }\ntable { width: 100%; border-collapse: collapse; min-width: 640px; }\nth, td { padding: 11px 9px; border-bottom: 1px solid var(--line); text-align: center; }\nth { color: var(--gold); }\ntr.me td { background: rgba(244,201,93,.1); }\n.badge { display: inline-block; margin: 2px; padding: 3px 7px; border-radius: 999px; background: rgba(255,255,255,.12); font-size: 12px; }\n.dot { display: inline-block; width: 9px; height: 9px; border-radius: 50%; background: #ff8d7e; margin-inline-end: 5px; }\n.dot.on { background: #65e58d; }\ndetails { margin-top: 14px; }\nsummary { cursor: pointer; color: var(--gold); font-weight: 700; }\n.history { display: grid; gap: 8px; margin-top: 10px; }\n.history-row { padding: 10px; border: 1px solid var(--line); border-radius: 12px; line-height: 1.9; background: rgba(0,0,0,.16); }\n.chat-panel { margin-top: 16px; }\n.chat-panel h2 { margin: 0 0 12px; }\n.chat-messages { display: grid; gap: 8px; max-height: 320px; overflow-y: auto; padding: 4px 2px; }\n.chat-message { padding: 9px 12px; border: 1px solid var(--line); border-radius: 14px; background: rgba(0,0,0,.18); line-height: 1.8; overflow-wrap: anywhere; }\n.chat-message.me { background: rgba(244,201,93,.14); border-color: rgba(244,201,93,.35); }\n.chat-message .chat-name { color: var(--gold); font-weight: 800; margin-inline-end: 6px; }\n.chat-empty { color: var(--muted); text-align: center; padding: 12px; }\n.chat-form { display: flex; gap: 8px; margin-top: 12px; }\n.chat-form input { flex: 1; }\n.chat-form button { flex: 0 0 auto; }\n.toast { position: fixed; left: 50%; bottom: 22px; transform: translate(-50%, 80px); max-width: min(92vw, 560px); padding: 12px 16px; border-radius: 12px; background: #fff3f0; color: #711b12; box-shadow: 0 14px 35px rgba(0,0,0,.35); opacity: 0; transition: .25s ease; z-index: 10; text-align: center; }\n.toast.show { transform: translate(-50%, 0); opacity: 1; }\n@media (max-width: 560px) {\n  .shell { padding-inline: 8px; }\n  .table-wrap { padding: 9px; border-radius: 20px; }\n  .felt { min-height: 205px; }\n  .card { width: 66px; height: 94px; }\n  .empty-slot { width: 66px; height: 94px; }\n  .card .pip { font-size: 36px; }\n  .hand .card { margin-left: -31px; }\n  .opponent { min-height: 76px; padding: 8px 5px; }\n}\n</style>\n</head>\n<body>\n  <main class=\"shell\">\n    <header class=\"topbar\">\n      <div>\n        <h1>حکم سه‌نفره</h1>\n        <p>حکم همیشه پیک ♠ است</p>\n      </div>\n      <div id=\"connection\" class=\"connection offline\">قطع</div>\n    </header>\n\n    <section id=\"entry\" class=\"panel entry\">\n      <h2>ورود به بازی</h2>\n      <label>\n        نام شما\n        <input id=\"name\" maxlength=\"24\" autocomplete=\"nickname\" placeholder=\"مثلاً نادر\">\n      </label>\n      <button id=\"create\" class=\"primary\">ساخت اتاق و گرفتن کد دعوت</button>\n      <div class=\"divider\"><span>یا</span></div>\n      <label>\n        کد دعوت\n        <input id=\"room-code\" maxlength=\"10\" dir=\"ltr\" autocomplete=\"off\" placeholder=\"ABC234\">\n      </label>\n      <button id=\"join\" class=\"secondary\">ورود به اتاق</button>\n      <p class=\"hint\">اگر وسط بازی قطع شدید، با همین دستگاه و کد اتاق برگردید؛ جای شما حفظ می‌شود.</p>\n    </section>\n\n    <section id=\"game\" class=\"hidden\">\n      <div class=\"room-line panel\">\n        <div>\n          <span>کد دعوت</span>\n          <strong id=\"code\" dir=\"ltr\"></strong>\n        </div>\n        <button id=\"copy\" class=\"small\">کپی لینک دعوت</button>\n        <button id=\"leave\" class=\"small ghost\">خروج از صفحه</button>\n      </div>\n\n      <div id=\"status\" class=\"status\"></div>\n\n      <section class=\"table-wrap\" aria-label=\"میز بازی\">\n        <div id=\"opponents\" class=\"opponents\"></div>\n        <div class=\"felt\">\n          <div class=\"trump\">حکم: پیک ♠</div>\n          <div id=\"trick\" class=\"trick\"></div>\n          <div id=\"last-trick\" class=\"last-trick\"></div>\n        </div>\n        <div id=\"bid-panel\" class=\"bid-panel hidden\"></div>\n        <div id=\"action-panel\" class=\"action-panel hidden\"></div>\n        <div class=\"hand-title\">\n          <strong>کارت‌های شما</strong>\n          <span id=\"hand-count\"></span>\n        </div>\n        <div id=\"hand\" class=\"hand\" aria-label=\"کارت‌های شما\"></div>\n      </section>\n\n      <section class=\"panel score-panel\">\n        <h2>جدول حدس و امتیاز</h2>\n        <div class=\"table-scroll\">\n          <table>\n            <thead>\n              <tr>\n                <th>بازیکن</th><th>نقش</th><th>حدس</th><th>دست گرفته</th><th>امتیاز کل</th><th>وضعیت</th>\n              </tr>\n            </thead>\n            <tbody id=\"score-body\"></tbody>\n          </table>\n        </div>\n        <details id=\"history-box\">\n          <summary>سابقهٔ دست‌های قبلی</summary>\n          <div id=\"history\" class=\"history\"></div>\n        </details>\n      </section>\n\n      <section class=\"panel chat-panel\" aria-label=\"چت اتاق\">\n        <h2>چت اتاق</h2>\n        <div id=\"chat-messages\" class=\"chat-messages\" aria-live=\"polite\"></div>\n        <form id=\"chat-form\" class=\"chat-form\">\n          <input id=\"chat-input\" maxlength=\"500\" autocomplete=\"off\" placeholder=\"پیامت رو بنویس…\">\n          <button id=\"chat-send\" class=\"primary\" type=\"submit\">ارسال</button>\n        </form>\n      </section>\n    </section>\n  </main>\n  <div id=\"toast\" class=\"toast\" role=\"status\" aria-live=\"polite\"></div>\n  <script>\nconst $ = (selector) => document.querySelector(selector);\nconst entryEl = $(\"#entry\");\nconst gameEl = $(\"#game\");\nconst nameEl = $(\"#name\");\nconst codeEl = $(\"#room-code\");\nconst connectionEl = $(\"#connection\");\nconst toastEl = $(\"#toast\");\n\nlet session = null;\nlet state = null;\nlet socket = null;\nlet reconnectTimer = null;\nlet pingTimer = null;\nlet intentionalClose = false;\nlet lastChatSignature = \"\";\n\nconst suitSymbols = { S: \"♠\", H: \"♥\", D: \"♦\", C: \"♣\" };\nconst suitNames = { S: \"پیک\", H: \"دل\", D: \"خشت\", C: \"گشنیز\" };\nconst rankLabels = { 11: \"J\", 12: \"Q\", 13: \"K\", 14: \"A\" };\nconst rankNames = { 11: \"سرباز\", 12: \"بی‌بی\", 13: \"شاه\", 14: \"آس\" };\n\nfunction escapeHtml(value) {\n  return String(value ?? \"\").replace(/[&<>\"']/g, (char) => ({\n    \"&\": \"&amp;\", \"<\": \"&lt;\", \">\": \"&gt;\", '\"': \"&quot;\", \"'\": \"&#39;\",\n  })[char]);\n}\n\nfunction toast(message) {\n  toastEl.textContent = message;\n  toastEl.classList.add(\"show\");\n  clearTimeout(toast.timer);\n  toast.timer = setTimeout(() => toastEl.classList.remove(\"show\"), 4200);\n}\n\nfunction setConnection(online, text) {\n  connectionEl.className = `connection ${online ? \"online\" : \"offline\"}`;\n  connectionEl.textContent = text;\n}\n\nfunction storageKey(code) {\n  return `hokm-3player:${code}`;\n}\n\nfunction saveSession() {\n  if (!session) return;\n  localStorage.setItem(storageKey(session.code), JSON.stringify(session));\n  localStorage.setItem(\"hokm-3player:last\", session.code);\n  const url = new URL(location.href);\n  url.searchParams.set(\"room\", session.code);\n  history.replaceState(null, \"\", url);\n}\n\nfunction loadSaved(code) {\n  try {\n    return JSON.parse(localStorage.getItem(storageKey(code)) || \"null\");\n  } catch {\n    return null;\n  }\n}\n\nasync function api(path, body) {\n  const response = await fetch(path, {\n    method: \"POST\",\n    headers: { \"content-type\": \"application/json\" },\n    body: JSON.stringify(body),\n  });\n  const data = await response.json().catch(() => ({}));\n  if (!response.ok) throw new Error(data.error || \"درخواست ناموفق بود\");\n  return data;\n}\n\nasync function createRoom() {\n  const name = nameEl.value.trim();\n  if (!name) return toast(\"اول نامتان را وارد کنید\");\n  try {\n    const data = await api(\"/api/rooms\", { name });\n    session = { code: data.code, token: data.token, name, seat: data.seat };\n    saveSession();\n    enterGame(data.state);\n  } catch (error) {\n    toast(error.message);\n  }\n}\n\nasync function joinRoom(codeValue = codeEl.value, useSaved = true) {\n  const code = String(codeValue || \"\").trim().toUpperCase();\n  const saved = useSaved ? loadSaved(code) : null;\n  const name = nameEl.value.trim() || saved?.name || \"\";\n  if (!code) return toast(\"کد دعوت را وارد کنید\");\n  if (!name && !saved?.token) return toast(\"نامتان را وارد کنید\");\n  try {\n    const data = await api(`/api/rooms/${encodeURIComponent(code)}/join`, {\n      name,\n      token: saved?.token || \"\",\n    });\n    session = { code: data.code, token: data.token, name: name || saved.name, seat: data.seat };\n    nameEl.value = session.name;\n    codeEl.value = session.code;\n    saveSession();\n    enterGame(data.state);\n  } catch (error) {\n    toast(error.message);\n  }\n}\n\nfunction enterGame(initialState) {\n  entryEl.classList.add(\"hidden\");\n  gameEl.classList.remove(\"hidden\");\n  if (initialState) render(initialState);\n  connect();\n}\n\nfunction connect() {\n  if (!session) return;\n  intentionalClose = false;\n  clearTimeout(reconnectTimer);\n  if (socket && socket.readyState <= WebSocket.OPEN) socket.close();\n  setConnection(false, \"در حال اتصال…\");\n  const protocol = location.protocol === \"https:\" ? \"wss:\" : \"ws:\";\n  socket = new WebSocket(`${protocol}//${location.host}/api/rooms/${encodeURIComponent(session.code)}/ws`);\n  socket.addEventListener(\"open\", () => {\n    setConnection(true, \"متصل\");\n    socket.send(JSON.stringify({ type: \"auth\", token: session.token }));\n    clearInterval(pingTimer);\n    pingTimer = setInterval(() => {\n      if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: \"ping\" }));\n    }, 25000);\n  });\n  socket.addEventListener(\"message\", (event) => {\n    const data = JSON.parse(event.data);\n    if (data.type === \"state\") render(data.state);\n    if (data.type === \"error\") toast(data.error);\n  });\n  socket.addEventListener(\"close\", () => {\n    clearInterval(pingTimer);\n    setConnection(false, \"قطع؛ تلاش دوباره…\");\n    if (!intentionalClose && session) reconnectTimer = setTimeout(connect, 1600);\n  });\n  socket.addEventListener(\"error\", () => socket.close());\n}\n\nfunction send(data) {\n  if (!socket || socket.readyState !== WebSocket.OPEN) return toast(\"اتصال قطع است؛ چند لحظه صبر کنید\");\n  socket.send(JSON.stringify(data));\n}\n\nfunction playerName(seat) {\n  return state?.players.find((p) => p.seat === seat)?.name || \"بازیکن\";\n}\n\nfunction roles(seat) {\n  const result = [];\n  if (!state || state.phase === \"lobby\") return result;\n  if (seat === state.dealerSeat) result.push(\"پخش‌کننده\");\n  if (seat === state.firstBidderSeat) result.push(\"اولین اعلام‌کننده\");\n  if (seat === state.leaderSeat) result.push(\"شروع‌کننده\");\n  if (seat === state.hostSeat) result.push(\"سازندهٔ اتاق\");\n  return result;\n}\n\nfunction statusText() {\n  if (!state) return \"\";\n  const me = state.viewerSeat;\n  if (state.phase === \"lobby\") {\n    return state.players.length < 3\n      ? `منتظر بازیکن هستیم؛ ${state.players.length} از ۳ نفر وارد شده‌اند. کد دعوت را برای دو نفر دیگر بفرستید.`\n      : me === state.hostSeat\n        ? \"هر سه بازیکن حاضرند؛ بازی را شروع کنید.\"\n        : \"هر سه بازیکن حاضرند؛ منتظر شروع بازی توسط سازندهٔ اتاق هستیم.\";\n  }\n  const roundInfo = `دست ${state.round} از ۱۷؛ هر نفر ${state.handSize} کارت دارد و ${state.removedCount} کارت بیرون مانده است.`;\n  if (state.phase === \"bidding\") {\n    return `${roundInfo} ${state.currentTurnSeat === me ? \"نوبت شماست؛ چند دست می‌گیرید؟\" : `نوبت اعلام عدد ${playerName(state.currentTurnSeat)} است.`}`;\n  }\n  if (state.phase === \"playing\") {\n    return `${roundInfo} ${state.currentTurnSeat === me ? \"نوبت شماست؛ یک کارت بازی کنید.\" : `نوبت ${playerName(state.currentTurnSeat)} است.`}`;\n  }\n  if (state.phase === \"roundEnd\") return `دست ${state.round} تمام شد. نتیجه در جدول آمده است.`;\n  if (state.phase === \"finished\") {\n    const winners = state.winnerSeats.map(playerName).join(\" و \");\n    return state.winnerSeats.length > 1 ? `بازی تمام شد؛ ${winners} با امتیاز برابر برنده شدند.` : `بازی تمام شد؛ برنده ${winners} است.`;\n  }\n  return roundInfo;\n}\n\nfunction cardHtml(card, options = {}) {\n  const red = card.suit === \"H\" || card.suit === \"D\";\n  const rank = rankLabels[card.rank] || card.rank;\n  const name = rankNames[card.rank] || card.rank;\n  const tag = options.button ? \"button\" : \"div\";\n  const attrs = options.button\n    ? `type=\"button\" data-card=\"${card.id}\" ${options.disabled ? \"disabled\" : \"\"}`\n    : \"\";\n  return `<${tag} class=\"card ${red ? \"red\" : \"\"} ${options.className || \"\"}\" ${attrs} aria-label=\"${name} ${suitNames[card.suit]}\">\n    <span class=\"corner\"><span>${rank}</span><span>${suitSymbols[card.suit]}</span></span>\n    <span class=\"pip\">${suitSymbols[card.suit]}</span>\n    <span class=\"rank-name\">${name} ${suitNames[card.suit]}</span>\n    <span class=\"corner bottom\"><span>${rank}</span><span>${suitSymbols[card.suit]}</span></span>\n  </${tag}>`;\n}\n\nfunction render(nextState) {\n  state = nextState;\n  $(\"#code\").textContent = state.code;\n  $(\"#status\").textContent = statusText();\n\n  const opponents = state.players.filter((p) => p.seat !== state.viewerSeat);\n  $(\"#opponents\").innerHTML = opponents.map((player) => `\n    <div class=\"opponent ${state.currentTurnSeat === player.seat ? \"turn\" : \"\"}\">\n      <div class=\"name\">${escapeHtml(player.name)}</div>\n      <div class=\"meta\">\n        ${roles(player.seat).join(\"، \") || \"بازیکن\"}<br>\n        حدس: ${state.bids[player.seat] ?? \"—\"} | گرفته: ${state.tricksTaken[player.seat]} | امتیاز: ${player.score}<br>\n        <span class=\"dot ${player.connected ? \"on\" : \"\"}\"></span>${player.connected ? \"متصل\" : \"قطع\"}\n      </div>\n      <div class=\"card-backs\">${\"<span class='mini-back'></span>\".repeat(Math.min(player.cardCount, 17))}</div>\n    </div>`).join(\"\") || `<div class=\"opponent\">منتظر بازیکن…</div>`;\n\n  const trickEl = $(\"#trick\");\n  if (state.currentTrick.length) {\n    trickEl.innerHTML = state.currentTrick.map((play) => `\n      <div class=\"played\">${cardHtml(play.card)}<div class=\"who\">${escapeHtml(playerName(play.seat))}</div></div>`).join(\"\");\n  } else if (state.phase === \"playing\" || state.phase === \"roundEnd\" || state.phase === \"finished\") {\n    trickEl.innerHTML = `<div class=\"empty-slot\">منتظر کارت<br>${escapeHtml(playerName(state.currentTurnSeat ?? state.trickLeaderSeat))}</div>`;\n  } else {\n    trickEl.innerHTML = `<div class=\"empty-slot\">${state.phase === \"lobby\" ? \"میز بازی\" : \"مرحلهٔ اعلام عدد\"}</div>`;\n  }\n\n  $(\"#last-trick\").textContent = state.lastTrick\n    ? `دست قبلی را ${playerName(state.lastTrick.winnerSeat)} گرفت.`\n    : \"\";\n\n  renderBidPanel();\n  renderActionPanel();\n\n  const legal = new Set(state.legalCardIds);\n  $(\"#hand-count\").textContent = state.hand.length ? `${state.hand.length} کارت` : \"\";\n  $(\"#hand\").innerHTML = state.hand.map((card) => {\n    const playable = legal.has(card.id);\n    return cardHtml(card, {\n      button: true,\n      disabled: !playable,\n      className: playable ? \"playable\" : \"not-playable\",\n    });\n  }).join(\"\") || `<p class=\"hint\">هنوز کارتی پخش نشده است.</p>`;\n  document.querySelectorAll(\"[data-card]\").forEach((button) => {\n    button.addEventListener(\"click\", () => send({ type: \"play\", cardId: button.dataset.card }));\n  });\n\n  $(\"#score-body\").innerHTML = state.players.map((player) => `\n    <tr class=\"${player.seat === state.viewerSeat ? \"me\" : \"\"}\">\n      <td><strong>${escapeHtml(player.name)}</strong>${player.seat === state.viewerSeat ? \" (شما)\" : \"\"}</td>\n      <td>${roles(player.seat).map((role) => `<span class=\"badge\">${role}</span>`).join(\"\") || \"—\"}</td>\n      <td>${state.bids[player.seat] ?? \"—\"}</td>\n      <td>${state.tricksTaken[player.seat]}</td>\n      <td><strong>${player.score}</strong></td>\n      <td><span class=\"dot ${player.connected ? \"on\" : \"\"}\"></span>${state.currentTurnSeat === player.seat ? \"نوبت اوست\" : player.connected ? \"متصل\" : \"قطع\"}</td>\n    </tr>`).join(\"\");\n\n  $(\"#history\").innerHTML = state.history.length\n    ? [...state.history].reverse().map((round) => `\n      <div class=\"history-row\">\n        <strong>دست ${round.round}</strong> (${round.handSize} کارت)<br>\n        ${state.players.map((player) => `${escapeHtml(player.name)}: حدس ${round.bids[player.seat]}، گرفته ${round.tricksTaken[player.seat]}، امتیاز دست ${round.scores[player.seat]}، مجموع ${round.totals[player.seat]}`).join(\" | \")}\n      </div>`).join(\"\")\n    : `<p class=\"hint\">هنوز دستی تمام نشده است.</p>`;\n\n  renderChat();\n}\n\nfunction renderChat() {\n  const box = $(\"#chat-messages\");\n  if (!box) return;\n  const messages = Array.isArray(state.chat) ? state.chat : [];\n  const signature = messages.length\n    ? `${messages.length}:${messages[messages.length - 1].at}:${messages[messages.length - 1].seat}`\n    : \"empty\";\n  if (signature === lastChatSignature) return;\n  const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;\n  lastChatSignature = signature;\n  box.innerHTML = messages.length\n    ? messages.map((message) => `\n      <div class=\"chat-message ${message.seat === state.viewerSeat ? \"me\" : \"\"}\">\n        <span class=\"chat-name\">${escapeHtml(message.name)}</span><span>${escapeHtml(message.text)}</span>\n      </div>`).join(\"\")\n    : `<div class=\"chat-empty\">هنوز پیامی نیست؛ اولین پیام رو بفرست.</div>`;\n  if (nearBottom || messages[messages.length - 1]?.seat === state.viewerSeat) {\n    box.scrollTop = box.scrollHeight;\n  }\n}\n\nfunction renderBidPanel() {\n  const panel = $(\"#bid-panel\");\n  if (state.phase !== \"bidding\" || state.currentTurnSeat !== state.viewerSeat) {\n    panel.classList.add(\"hidden\");\n    panel.innerHTML = \"\";\n    return;\n  }\n  panel.classList.remove(\"hidden\");\n  const buttons = [];\n  for (let value = 0; value <= state.handSize; value++) {\n    const forbidden = value === state.forbiddenBid;\n    buttons.push(`<button type=\"button\" data-bid=\"${value}\" ${forbidden ? \"disabled title='این عدد ممنوع است'\" : \"\"}>${value}</button>`);\n  }\n  panel.innerHTML = `\n    <h3>چند دست می‌گیرید؟</h3>\n    ${state.forbiddenBid != null ? `<p class=\"hint\">عدد ${state.forbiddenBid} برای شما ممنوع است، چون مجموع حدس‌ها برابر تعداد دست‌ها می‌شود.</p>` : \"\"}\n    <div class=\"bid-buttons\">${buttons.join(\"\")}</div>`;\n  panel.querySelectorAll(\"[data-bid]\").forEach((button) => {\n    button.addEventListener(\"click\", () => send({ type: \"bid\", value: Number(button.dataset.bid) }));\n  });\n}\n\nfunction renderActionPanel() {\n  const panel = $(\"#action-panel\");\n  const isHost = state.viewerSeat === state.hostSeat;\n  let html = \"\";\n  if (state.phase === \"lobby\" && state.players.length === 3) {\n    html = isHost\n      ? `<h3>هر سه نفر حاضرند</h3><button id=\"start\" class=\"primary\">شروع بازی</button>`\n      : `<h3>منتظر شروع بازی هستیم</h3>`;\n  } else if (state.phase === \"roundEnd\") {\n    const last = state.history[state.history.length - 1];\n    html = `<h3>نتیجهٔ دست ${last.round}</h3>\n      <p>${state.players.map((p) => `${escapeHtml(p.name)}: ${last.scores[p.seat]} امتیاز`).join(\" | \")}</p>\n      ${isHost ? `<button id=\"next\" class=\"primary\">شروع دست بعدی</button>` : `<p class=\"hint\">منتظر سازندهٔ اتاق برای دست بعدی هستیم.</p>`}`;\n  } else if (state.phase === \"finished\") {\n    html = `<h3>پایان بازی</h3>\n      <p>${state.players.map((p) => `${escapeHtml(p.name)}: ${p.score}`).join(\" | \")}</p>\n      ${isHost ? `<button id=\"rematch\" class=\"primary\">بازی تازه با همین سه نفر</button>` : `<p class=\"hint\">سازندهٔ اتاق می‌تواند بازی تازه را شروع کند.</p>`}`;\n  }\n  panel.classList.toggle(\"hidden\", !html);\n  panel.innerHTML = html;\n  $(\"#start\")?.addEventListener(\"click\", () => send({ type: \"start\" }));\n  $(\"#next\")?.addEventListener(\"click\", () => send({ type: \"nextRound\" }));\n  $(\"#rematch\")?.addEventListener(\"click\", () => send({ type: \"rematch\" }));\n}\n\n$(\"#chat-form\").addEventListener(\"submit\", (event) => {\n  event.preventDefault();\n  const input = $(\"#chat-input\");\n  const text = input.value.trim();\n  if (!text) return;\n  if (!socket || socket.readyState !== WebSocket.OPEN) return toast(\"اتصال قطع است؛ چند لحظه صبر کنید\");\n  send({ type: \"chat\", text: text.slice(0, 500) });\n  input.value = \"\";\n  input.focus();\n});\n$(\"#create\").addEventListener(\"click\", createRoom);\n$(\"#join\").addEventListener(\"click\", () => joinRoom());\n$(\"#copy\").addEventListener(\"click\", async () => {\n  const url = new URL(location.href);\n  url.searchParams.set(\"room\", session.code);\n  try {\n    await navigator.clipboard.writeText(url.toString());\n    toast(\"لینک دعوت کپی شد\");\n  } catch {\n    toast(`کد دعوت: ${session.code}`);\n  }\n});\n$(\"#leave\").addEventListener(\"click\", () => {\n  intentionalClose = true;\n  clearTimeout(reconnectTimer);\n  socket?.close();\n  session = null;\n  state = null;\n  lastChatSignature = \"\";\n  gameEl.classList.add(\"hidden\");\n  entryEl.classList.remove(\"hidden\");\n  setConnection(false, \"قطع\");\n});\n\nconst params = new URLSearchParams(location.search);\nconst initialCode = (params.get(\"room\") || localStorage.getItem(\"hokm-3player:last\") || \"\").toUpperCase();\nif (initialCode) {\n  codeEl.value = initialCode;\n  const saved = loadSaved(initialCode);\n  if (saved?.name) nameEl.value = saved.name;\n  if (saved?.token) joinRoom(initialCode, true);\n}\n</script>\n</body>\n</html>\n";


const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function secureRandom() {
  const values = new Uint32Array(1);
  crypto.getRandomValues(values);
  return values[0] / 4294967296;
}

function randomCode(length = 6) {
  const values = new Uint8Array(length);
  crypto.getRandomValues(values);
  return [...values].map((value) => CODE_ALPHABET[value % CODE_ALPHABET.length]).join("");
}

function randomToken() {
  const values = new Uint8Array(32);
  crypto.getRandomValues(values);
  return btoa(String.fromCharCode(...values)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

async function hashToken(token) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(token)));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: { "cache-control": "no-store" },
  });
}

async function readJson(request) {
  const text = await request.text();
  if (text.length > 4096) throw new Error("درخواست بیش از حد بزرگ است");
  return text ? JSON.parse(text) : {};
}

export class GameRoom {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.record = null;
  }

  async load() {
    if (!this.record) this.record = await this.ctx.storage.get("record");
    return this.record;
  }

  async save() {
    await this.ctx.storage.put("record", this.record);
  }

  connectedSeats() {
    const seats = [];
    for (const socket of this.ctx.getWebSockets()) {
      if (socket.readyState !== WebSocket.OPEN) continue;
      const attachment = socket.deserializeAttachment();
      if (attachment?.authed && Number.isInteger(attachment.seat)) seats.push(attachment.seat);
    }
    return [...new Set(seats)];
  }

  stateFor(seat) {
    return publicState(this.record.game, seat, this.connectedSeats());
  }

  broadcast() {
    if (!this.record) return;
    for (const socket of this.ctx.getWebSockets()) {
      if (socket.readyState !== WebSocket.OPEN) continue;
      const attachment = socket.deserializeAttachment();
      if (!attachment?.authed) continue;
      try {
        socket.send(JSON.stringify({ type: "state", state: this.stateFor(attachment.seat) }));
      } catch {
        // The close handler will refresh presence for the remaining players.
      }
    }
  }

  async issueToken(seat) {
    const token = randomToken();
    this.record.tokenHashes[seat] = await hashToken(token);
    await this.save();
    return token;
  }

  async fetch(request) {
    const url = new URL(request.url);
    try {
      if (url.pathname === "/init" && request.method === "POST") return await this.init(request);
      if (url.pathname === "/join" && request.method === "POST") return await this.join(request);
      if (url.pathname === "/ws") return await this.websocket(request);
      return json({ error: "یافت نشد" }, 404);
    } catch (error) {
      return json({ error: error?.message || "خطای سرور" }, 400);
    }
  }

  async init(request) {
    if (await this.load()) return json({ error: "این کد قبلاً ساخته شده است", collision: true }, 409);
    const body = await readJson(request);
    const code = String(body.code || "").toUpperCase();
    const game = createRoomState(code);
    const player = addPlayer(game, body.name);
    this.record = { game, tokenHashes: [] };
    const token = await this.issueToken(player.seat);
    return json({ code, seat: player.seat, token, state: this.stateFor(player.seat) }, 201);
  }

  async join(request) {
    const record = await this.load();
    if (!record) return json({ error: "اتاقی با این کد پیدا نشد" }, 404);
    const body = await readJson(request);
    const game = record.game;

    if (body.token) {
      const hash = await hashToken(body.token);
      const seat = record.tokenHashes.findIndex((saved) => saved && saved === hash);
      if (seat >= 0 && game.players[seat]) {
        return json({ code: game.code, seat, token: body.token, state: this.stateFor(seat) });
      }
    }

    const cleanName = String(body.name || "").trim().replace(/\s+/g, " ").slice(0, 24);
    const existing = game.players.find(
      (player) => player.name.toLocaleLowerCase("fa") === cleanName.toLocaleLowerCase("fa"),
    );
    if (existing) {
      if (this.connectedSeats().includes(existing.seat)) {
        return json({ error: "این بازیکن همین حالا وصل است؛ برای برگشت از همان مرورگر یا دستگاه قبلی استفاده کنید" }, 409);
      }
      const token = await this.issueToken(existing.seat);
      return json({ code: game.code, seat: existing.seat, token, state: this.stateFor(existing.seat) });
    }

    const player = addPlayer(game, cleanName);
    const token = await this.issueToken(player.seat);
    this.broadcast();
    return json({ code: game.code, seat: player.seat, token, state: this.stateFor(player.seat) });
  }

  async websocket(request) {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return json({ error: "اتصال لحظه‌ای لازم است" }, 426);
    }
    if (!(await this.load())) return json({ error: "اتاق پیدا نشد" }, 404);
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ authed: false, seat: null });
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(socket, message) {
    try {
      if (typeof message !== "string" || message.length > 4096) throw new Error("پیام معتبر نیست");
      const data = JSON.parse(message);
      await this.load();
      if (!this.record) throw new Error("اتاق پیدا نشد");

      if (data.type === "auth") {
        const hash = await hashToken(data.token || "");
        const seat = this.record.tokenHashes.findIndex((saved) => saved && saved === hash);
        if (seat < 0) throw new Error("نشست شما معتبر نیست؛ دوباره وارد اتاق شوید");
        socket.serializeAttachment({ authed: true, seat });
        socket.send(JSON.stringify({ type: "state", state: this.stateFor(seat) }));
        this.broadcast();
        return;
      }

      const attachment = socket.deserializeAttachment();
      if (!attachment?.authed) throw new Error("ابتدا وارد اتاق شوید");
      const seat = attachment.seat;
      const game = this.record.game;

      if (data.type === "ping") {
        socket.send(JSON.stringify({ type: "pong", at: Date.now() }));
        return;
      }
      if (data.type === "chat") {
        addChatMessage(game, seat, data.text);
        await this.save();
        this.broadcast();
        return;
      }
      if (data.type === "start") {
        if (seat !== game.hostSeat) throw new Error("فقط سازندهٔ اتاق می‌تواند بازی را شروع کند");
        startGame(game, secureRandom);
      } else if (data.type === "bid") {
        placeBid(game, seat, data.value);
      } else if (data.type === "play") {
        playCard(game, seat, String(data.cardId || ""));
      } else if (data.type === "nextRound") {
        if (seat !== game.hostSeat) throw new Error("فقط سازندهٔ اتاق می‌تواند دست بعدی را شروع کند");
        nextRound(game, secureRandom);
      } else if (data.type === "rematch") {
        if (seat !== game.hostSeat) throw new Error("فقط سازندهٔ اتاق می‌تواند بازی تازه را شروع کند");
        rematch(game, secureRandom);
      } else {
        throw new Error("دستور ناشناخته است");
      }

      await this.save();
      this.broadcast();
    } catch (error) {
      try {
        socket.send(JSON.stringify({ type: "error", error: error?.message || "خطای سرور" }));
      } catch {}
    }
  }

  async webSocketClose() {
    await this.load();
    this.broadcast();
  }

  async webSocketError() {
    await this.load();
    this.broadcast();
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") return json({ ok: true });

    if (url.pathname === "/api/rooms" && request.method === "POST") {
      const body = await readJson(request).catch(() => ({}));
      for (let attempt = 0; attempt < 8; attempt++) {
        const code = randomCode();
        const stub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName(code));
        const response = await stub.fetch("https://room/init", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ code, name: body.name }),
        });
        if (response.status !== 409) return response;
      }
      return json({ error: "ساخت کد اتاق ناموفق بود؛ دوباره تلاش کنید" }, 503);
    }

    const roomMatch = url.pathname.match(/^\/api\/rooms\/([A-Za-z0-9]{4,10})\/(join|ws)$/);
    if (roomMatch) {
      const code = roomMatch[1].toUpperCase();
      const stub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName(code));
      if (roomMatch[2] === "ws") return stub.fetch("https://room/ws", request);
      if (request.method !== "POST") return json({ error: "روش درخواست معتبر نیست" }, 405);
      return stub.fetch("https://room/join", request);
    }

    if (url.pathname.startsWith("/api/")) return json({ error: "یافت نشد" }, 404);
    return new Response(PAGE_HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
  },
};

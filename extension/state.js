// 대화방 하나의 상태와 규칙. 화면도 저장소도 모른다.
//
// State { items, quests, titles, pending, dismissed, seenCandidates }
//   pending         유저가 아직 받지 않은 후보
//   dismissed       유저가 넘긴 후보의 key. 다시 묻지 않는다.
//   seenCandidates  이미 센 단서의 key (같은 장면을 두 번 세지 않는다)
const SubQuestState = (() => {
  const { isSameThing, deliverAction, isReported, isApproved, isClosed, isRejected } = typeof require === 'undefined' ? SubQuestDetector : require('./detector.js');
  const DEFAULT_REWARDS = {
    메인: '이야기를 이끈 자', 서브: '곁길을 걷는 자', 약속: '약속을 지킨 사람', 수집: '단서 수집가',
  };
  const COLLECT_TOTAL = 3;
  const ORDER_SHEET = '의뢰서';

  const create = (saved) => ({
    items: [], quests: [], titles: [], pending: [], dismissed: [], seenCandidates: [], ...saved,
  });
  const findQuest = (state, id) => state.quests.find((q) => q.id === id);

  // 배달할 물건을 아직 받지 못한 퀘스트인지
  const needsItem = (state, quest) => Boolean(quest.uses) && quest.status !== '완료' &&
    !state.items.some((i) => i.questId === quest.id);
  const wantedItems = (state) =>
    state.quests.filter((q) => needsItem(state, q)).map((q) => q.uses.split(' ').pop());

  // 직접 추가해 제목뿐인 퀘스트. 캐릭터가 설명하면 내용을 채울 수 있다.
  const isBare = (quest) => quest.status !== '완료' && quest.total === 1 && !quest.doneSignals.length;

  function isKnown(state, c) {
    if (c.type === 'item' && wantedItems(state).includes(c.kind)) {
      return [...state.items, ...state.pending].some((i) => i.kind === c.kind);
    }
    if (state.dismissed.includes(c.key)) return true;
    // 끝난 의뢰의 의뢰서는 새 의뢰서와 다른 물건이다.
    const items = state.items.filter((i) => !(i.used && i.orderId));
    // "낡은 열쇠"를 안다면 그냥 "열쇠"는 같은 물건으로 본다.
    if (c.type === 'item') {
      if (items.some((i) => i.id === c.key) || state.pending.some((p) => p.key === c.key)) return true;
      // 창고 퀘스트가 이미 있다면 "창고 열쇠"도 가진 열쇠를 다르게 부른 것이다.
      const label = c.name.slice(0, -c.kind.length).trim();
      const samePlace = label && c.quest?.title.includes(label) && findQuest(state, c.quest.key);
      return Boolean(c.name === c.kind || samePlace) &&
        [...items, ...state.pending].some((i) => i.kind === c.kind);
    }
    const quest = findQuest(state, c.quest.key);
    if (c.type === 'clue') return state.seenCandidates.includes(c.key) || Boolean(quest && (quest.ready || quest.status === '완료'));
    return Boolean(quest && !isBare(quest)) || state.pending.some((p) => p.quest?.key === c.quest.key);
  }

  // 처음 보는 후보만 쌓고, 새로 쌓인 후보를 돌려준다.
  function addCandidates(state, candidates) {
    return candidates
      // 단서는 장면이 다르면 새 단서다.
      .map((c) => (c.type === 'clue' ? { ...c, key: `${c.key}|${c.scene}` } : c))
      // 이미 가진 물건을 전해 달라는 말이면 퀘스트만 새로 띄운다.
      .map((c) => (c.type === 'item' && c.quest?.uses && isKnown(state, c)
        ? { type: 'quest', key: c.quest.key, scene: c.scene, quest: c.quest } : c))
      .filter((c) => {
        // 알림을 놓쳤을 수 있으니, 아직 받지 않은 퀘스트를 다시 말하면 한 번 더 알린다.
        if (c.type === 'quest' && state.pending.some((p) => p.key === c.key)) return true;
        if (isKnown(state, c)) return false;
        if (c.type === 'clue') state.seenCandidates.push(c.key);
        state.pending.push(c);
        return true;
      });
  }

  const dropPending = (state, key) => {
    state.pending = state.pending.filter((c) => c.key !== key);
  };

  function dismiss(state, key) {
    dropPending(state, key);
    state.dismissed.push(key);
  }

  function pushQuest(state, { key, ...quest }) {
    const existing = findQuest(state, key);
    if (existing) return isBare(existing) && quest.doneSignals.length ? Object.assign(existing, quest, { type: existing.type }) : null;
    const added = { id: key, ...quest, progress: 0, status: '진행 중', ready: false };
    state.quests.push(added);
    return added;
  }

  // 전해 줄 물건과 의뢰서를 퀘스트와 잇는다. 어느 쪽을 먼저 받아도 된다.
  function linkItems(state) {
    for (const quest of state.quests) {
      if (!needsItem(state, quest)) continue;
      const item = state.items.find((i) => !i.questId && isSameThing(i, quest.uses));
      if (item) Object.assign(item, { questId: quest.id, action: deliverAction(item.name, quest) });
    }
    // 의뢰서는 배달할 물건과 헷갈리지 않게 orderId로 따로 잇는다.
    // ponytail: 의뢰서에 적힌 내용은 모르므로 가장 최근 의뢰와 잇는다. 여러 의뢰를 함께 진행하면 틀릴 수 있다.
    const sheet = state.items.find((i) => i.kind === ORDER_SHEET && !i.used && !i.questId && !findQuest(state, i.orderId));
    const order = state.quests.findLast((q) => q.commission && q.status !== '완료' && !state.items.some((i) => i.orderId === q.id));
    if (sheet && order) sheet.orderId = order.id;
  }

  function addItem(state, { key, type, quest, ...item }) {
    if (state.items.some((i) => i.id === key)) return null;
    const added = { id: key, ...item, ...(quest && { questId: quest.key }), obtainedAt: Date.now() };
    state.items.push(added);
    linkItems(state);
    return added;
  }

  function accept(state, key) {
    const candidate = state.pending.find((c) => c.key === key);
    if (!candidate) return {};
    dropPending(state, key);
    const item = candidate.type === 'item' ? addItem(state, candidate) : null;
    const quest = candidate.quest ? pushQuest(state, candidate.quest) : null;
    // 새 의뢰에는 새 의뢰서가 따라온다. 전에 넘겼더라도 다시 묻는다.
    if (quest?.commission) state.dismissed = state.dismissed.filter((k) => !k.endsWith(ORDER_SHEET));
    if (candidate.type === 'clue') advance(state, candidate.quest.key);
    linkItems(state);
    return { item, quest };
  }

  function addQuest(state, { title, type }) {
    return pushQuest(state, {
      key: `quest:${title}`, title, type, goal: title,
      total: type === '수집' ? COLLECT_TOTAL : 1,
      hintKeywords: title.split(/\s+/), doneSignals: [], rewardTitle: DEFAULT_REWARDS[type],
    });
  }

  function advance(state, id) {
    const quest = findQuest(state, id);
    if (!quest || quest.status === '완료') return;
    quest.progress = Math.min(quest.progress + 1, quest.total);
    quest.ready = quest.progress === quest.total;
  }

  // 완료 신호가 나온 퀘스트를 완료 후보로 올린다. 확정은 유저가 한다.
  // 의뢰는 유저가 끝냈다고 말해도 보고로만 기억하고, 상대가 인정해야 완료 후보가 된다.
  function markReady(state, text, isQuestDone, said = '') {
    const isOnly = state.quests.filter((q) => q.commission && q.status !== '완료').length === 1;
    const isDone = (q) => {
      const done = isQuestDone(`${said}\n${text}`, q);
      if (!q.commission) return done;
      if (done || isReported(said, q, isOnly)) q.reported = true;
      return !isRejected(text) && (isQuestDone(text, q) || isClosed(text, said, q, isOnly) || Boolean(q.reported && isApproved(text, q)));
    };
    const ready = state.quests.filter((q) => q.status !== '완료' && !q.ready && !needsItem(state, q) && isDone(q));
    for (const quest of ready) quest.ready = true;
    return ready;
  }

  function postpone(state, id) {
    Object.assign(findQuest(state, id), { ready: false, reported: false });
  }

  function complete(state, id) {
    const quest = findQuest(state, id);
    if (!quest || quest.status === '완료') return null;
    Object.assign(quest, { status: '완료', ready: false, progress: quest.total });
    // 이 퀘스트를 준 아이템은 제 몫을 다했다. 기록으로 남기고 표시만 한다.
    for (const item of state.items) {
      if (item.questId === id) item.used = true;
      if (item.orderId === id) {
        // 다음 의뢰서가 같은 이름으로 들어올 수 있게 id를 비켜 준다.
        Object.assign(item, { used: true, id: `${item.id}|${state.titles.length}` });
      }
    }
    const title = { title: quest.rewardTitle, quest: quest.title, at: Date.now() };
    state.titles.push(title);
    return title;
  }

  // 지우고, 원래 자리로 되돌리는 함수를 돌려준다.
  function remove(state, list, id) {
    const index = state[list].findIndex((entry) => entry.id === id);
    const [removed] = state[list].splice(index, 1);
    // 퀘스트를 지우면 묶여 있던 의뢰서를 남은 의뢰와 다시 묶는다.
    const sheet = state.items.find((i) => i.orderId === id && !i.used);
    linkItems(state);
    return () => {
      state[list].splice(index, 0, removed);
      if (sheet && !sheet.used) sheet.orderId = id;
    };
  }

  const badgeCount = (state) => state.pending.length + state.quests.filter((q) => q.ready).length;

  return {
    create, addCandidates, dismiss, accept, addItem, addQuest, advance,
    markReady, needsItem, wantedItems, postpone, complete, remove, badgeCount,
  };
})();

if (typeof module !== 'undefined') module.exports = SubQuestState;

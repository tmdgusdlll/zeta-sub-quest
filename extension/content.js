// 감지 엔진, 상태, 화면을 제타 대화방에 연결한다.
(() => {
  const SCAN_DELAY = 600;
  const FILL_TIMEOUT = 1000;
  const S = SubQuestState;

  // 데모 페이지에는 chrome.storage가 없어 localStorage를 쓴다.
  // ponytail: 같은 방을 두 탭에서 열면 나중에 저장한 쪽이 남는다. 문제가 되면 storage.onChanged로 합친다.
  const extensionStorage = globalThis.chrome?.storage?.local;
  const storage = {
    async load(key) {
      if (extensionStorage) return (await extensionStorage.get(key))[key];
      return JSON.parse(localStorage.getItem(key) || 'null') || undefined;
    },
    async save(key, value) {
      if (extensionStorage) await extensionStorage.set({ [key]: value });
      else localStorage.setItem(key, JSON.stringify(value));
    },
  };

  let current = null; // { id, state, tracker }
  let opening = null;
  let timer = null;

  const commit = () => {
    ui.render(current.state);
    storage.save(`room:${current.id}`, current.state).catch(() => {
      ui.toast({ title: '저장하지 못했어요', body: '페이지를 새로고침한 뒤 다시 시도해 주세요.' });
    });
  };

  const removeWithUndo = (list, id, name) => {
    const room = current;
    const undo = S.remove(room.state, list, id);
    commit();
    ui.toast({
      title: `「${name}」 삭제함`, action: '되돌리기',
      onAction: () => {
        if (current !== room) return;
        undo();
        commit();
      },
    });
  };

  const actions = {
    accept(key) {
      const { item, quest } = S.accept(current.state, key);
      commit();
      const delivery = item && current.state.quests.find((q) => q.uses && q.id === item.questId);
      if (item) {
        ui.toast({ title: `「${item.name}」 획득`, body: delivery && `다음 단계: ${delivery.useAction.replace('건넨다', '건네기')}` });
      }
      if (quest) ui.toast({ title: `새 퀘스트: ${quest.title}` });
    },
    dismiss(key) {
      S.dismiss(current.state, key);
      commit();
    },
    use(item) {
      const fail = () => ui.toast({ title: '입력창을 찾지 못했어요', body: item.action });
      chat.fill(item.action, (ok) => (ok ? ui.afterUse() : fail()));
    },
    complete(id) {
      const title = S.complete(current.state, id);
      if (!title) return;
      commit();
      ui.celebrate(title);
    },
    postpone(id) {
      S.postpone(current.state, id);
      commit();
    },
    advance(id) {
      S.advance(current.state, id);
      commit();
    },
    addItem(name) {
      const added = S.addItem(current.state, SubQuestDetector.describeItem(name));
      commit();
      return Boolean(added);
    },
    addQuest(quest) {
      const added = S.addQuest(current.state, quest);
      commit();
      return Boolean(added);
    },
    removeItem: (item) => removeWithUndo('items', item.id, item.name),
    removeQuest: (quest) => removeWithUndo('quests', quest.id, quest.title),
  };
  const ui = createSubQuestUI(actions);

  // 획득은 캐릭터 답장만 본다. 완료와 "의뢰 맡을게"는 유저가 방금 한 말도 함께 본다.
  function handleReply(text, said) {
    const { state } = current;
    const wanted = S.wantedItems(state);
    const ready = S.markReady(state, `${said}\n${text}`, SubQuestDetector.isQuestDone);
    const found = SubQuestDetector.detect(text, wanted);
    const candidates = S.addCandidates(state, [
      ...found,
      // 캐릭터가 설명한 의뢰가 더 자세하므로, 거기 없을 때만 유저의 말을 쓴다.
      ...SubQuestDetector.detectTaken(said).filter((c) => !found.some((f) => f.quest?.key === c.key)),
      // 기다리던 물건은 유저가 "받는다"고 한 말로도 얻는다.
      ...SubQuestDetector.detect(said, wanted).filter((c) => c.type === 'item' && wanted.includes(c.kind)),
    ]);
    if (!ready.length && !candidates.length) return;
    commit();
    for (const quest of ready) {
      ui.toast({
        key: quest.id, title: `완료 후보: ${quest.title}`, body: '목표를 이룬 것 같아요.', action: '완료하기',
        onAction: () => actions.complete(quest.id),
      });
    }
    for (const c of candidates) {
      ui.toast({
        key: c.key,
        title: c.type === 'quest' ? `퀘스트 후보: ${c.quest.title}` : `「${c.name}」 획득 후보`,
        body: c.scene, action: '받기', onAction: () => actions.accept(c.key),
      });
    }
  }

  // 제타는 새로고침 없이 방을 옮겨 다니므로, 화면이 바뀔 때마다 방을 확인한다.
  async function syncRoom() {
    const id = SubQuestZeta.roomId();
    if (id === (current?.id ?? null) || id === opening) return;
    current = null;
    opening = id;
    ui.hide();
    if (!id) return;
    const saved = await storage.load(`room:${id}`);
    if (opening !== id) return; // 불러오는 사이 다른 방으로 옮겼다.
    opening = null;
    current = { id, state: S.create(saved), tracker: createReplyTracker() };
    ui.render(current.state);
    ui.show();
    scheduleScan();
  }

  function onBlocks(blocks) {
    if (!current || SubQuestZeta.roomId() !== current.id) return;
    const { replies, said, waiting } = current.tracker.scan(blocks);
    if (replies.length) handleReply(replies.join('\n'), said.join('\n'));
    if (waiting) scheduleScan();
  }

  function scheduleScan() {
    timer ??= setTimeout(() => {
      timer = null;
      chat.scan();
    }, SCAN_DELAY);
  }

  const onArm = () => current?.tracker.arm();

  // 제타: 대화 iframe 안의 frame.js와 메시지를 주고받는다.
  function connectFrame() {
    let onFilled = null;
    const send = (message) => chrome.runtime.sendMessage(message).catch(() => {});
    chrome.runtime.onMessage.addListener((message) => {
      if (message.type === 'blocks') onBlocks(message.blocks);
      if (message.type === 'arm') onArm();
      if (message.type === 'filled') onFilled?.(message.ok);
    });
    return {
      scan: () => send({ type: 'scan' }),
      fill(text, done) {
        const timeout = setTimeout(() => onFilled(false), FILL_TIMEOUT);
        onFilled = (ok) => {
          clearTimeout(timeout);
          onFilled = null;
          done(ok);
        };
        SubQuestZeta.focusFrame();
        send({ type: 'fill', text });
      },
    };
  }

  // 데모: 대화가 같은 페이지에 있어 직접 읽는다.
  function connectPage() {
    for (const type of ['pointerdown', 'keydown']) {
      document.addEventListener(type, (event) => {
        if (!ui.contains(event.target)) onArm();
      }, true);
    }
    new MutationObserver(scheduleScan)
      .observe(document.body, { childList: true, characterData: true, subtree: true });
    return {
      scan: () => onBlocks(SubQuestZeta.readBlocks()),
      fill: (text, done) => done(SubQuestZeta.fillInput(text)),
    };
  }

  const chat = extensionStorage ? connectFrame() : connectPage();
  new MutationObserver(syncRoom).observe(document.body, { childList: true, subtree: true });

  syncRoom();
})();

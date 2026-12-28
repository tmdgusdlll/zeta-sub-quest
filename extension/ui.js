// 화면: 플로팅 버튼, 패널, 토스트, 완료 연출.
// Shadow DOM 안에 그려 제타 스타일과 서로 영향을 주지 않는다.
// 대화에서 온 글은 항상 textContent로만 넣는다.
const createSubQuestUI = (actions) => {
  const TABS = ['퀘스트', '인벤토리', '칭호'];
  const QUEST_TYPES = ['메인', '서브', '약속', '수집'];
  const ICONS = {
    열쇠: '🗝️', 편지: '✉️', 쪽지: '✉️', 사진: '🖼️', 일기장: '📔', 수첩: '📔', 마법서: '📖', 상자: '📦', 소포: '📦', 의뢰서: '📜', 수령증: '🧾',
    시계: '🕰️', 회중시계: '🕰️', 반지: '💍', 목걸이: '📿', 팔찌: '📿', 꽃다발: '💐', 꽃: '🌹', 선물: '🎁',
    초콜릿: '🍫', 지도: '🗺️', 암호문: '📜', 부적: '📜', 약병: '🧪', 물약: '🧪', 손전등: '🔦',
    단검: '🗡️', 성검: '⚔️', 지팡이: '🪄', 수정구슬: '🔮',
  };
  const TOAST_MS = 3000;
  const ACTION_TOAST_MS = 7000;
  const MAX_TOASTS = 3;

  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    [hidden] { display: none !important; }
    .root {
      --bg: #1c1c1f; --raised: #27272b; --line: #38383e; --text: #f4f4f5; --muted: #a8a8b0; --gold: #f0c264;
      font: 14px/1.5 "Pretendard Variable", Pretendard, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif;
      color: var(--text); word-break: keep-all; overflow-wrap: anywhere;
    }
    button, input, select { font: inherit; color: inherit; }
    button { cursor: pointer; border: 0; border-radius: 8px; padding: 7px 12px; background: var(--line); }
    button:hover { filter: brightness(1.15); }
    :focus-visible { outline: 2px solid var(--gold); outline-offset: 2px; }
    .primary { background: var(--gold); color: #221a08; font-weight: 600; }
    .quiet { background: none; color: var(--muted); padding: 7px 8px; }
    h2, h3, p, ul { margin: 0; padding: 0; }
    .muted { color: var(--muted); font-size: 13px; }

    .fab {
      position: fixed; right: 20px; bottom: 96px; z-index: 2147483000; width: 52px; height: 52px; padding: 0;
      border-radius: 50%; border: 1px solid var(--line); background: var(--bg); font-size: 22px;
      box-shadow: 0 6px 20px rgb(0 0 0 / .4);
    }
    .badge {
      position: absolute; top: -4px; right: -4px; min-width: 20px; height: 20px; padding: 0 5px; border-radius: 10px;
      background: var(--gold); color: #221a08; font-size: 12px; font-weight: 700; line-height: 20px;
    }

    .panel {
      position: fixed; right: 20px; bottom: 160px; z-index: 2147483000; display: flex; flex-direction: column;
      width: min(360px, calc(100vw - 40px)); height: min(560px, calc(100vh - 184px));
      background: var(--bg); border: 1px solid var(--line); border-radius: 16px; overflow: hidden;
      box-shadow: 0 16px 48px rgb(0 0 0 / .5);
    }
    .head { display: flex; align-items: center; justify-content: space-between; padding: 14px 10px 6px 16px; }
    .head h2 { font-size: 16px; }
    .tabs { display: flex; gap: 4px; padding: 0 12px; border-bottom: 1px solid var(--line); }
    .tabs button { background: none; border-radius: 0; color: var(--muted); border-bottom: 2px solid transparent; padding: 8px; }
    .tabs [aria-selected="true"] { color: var(--text); border-color: var(--gold); font-weight: 600; }
    .body { flex: 1; overflow-y: auto; padding: 12px; outline-offset: -2px; }
    .body h3 { font-size: 13px; color: var(--muted); font-weight: 600; margin: 16px 2px 8px; }
    .body h3:first-child { margin-top: 0; }

    .card { background: var(--raised); border-radius: 12px; padding: 12px; margin-bottom: 8px; }
    .card.found { box-shadow: inset 0 0 0 1px var(--gold); }
    .card strong { font-weight: 600; }
    .row { display: flex; align-items: center; gap: 6px; }
    .row .grow { flex: 1; min-width: 0; }
    .actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
    .type { font-size: 12px; padding: 1px 7px; border-radius: 6px; background: var(--line); white-space: nowrap; }
    progress { width: 100%; height: 6px; margin-top: 8px; accent-color: var(--gold); }
    summary { cursor: pointer; color: var(--muted); font-size: 13px; margin-top: 8px; width: fit-content; }
    .done { opacity: .65; }
    .steps { list-style: none; margin-top: 8px; font-size: 13px; }

    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .item { --rare: #8d8d97; display: flex; flex-direction: column; margin: 0; border-top: 3px solid var(--rare); }
    .item[data-rarity="희귀"] { --rare: #6aa9ff; }
    .item[data-rarity="전설"] { --rare: #f0a03c; }
    .item .icon { font-size: 26px; line-height: 1.3; }
    .item .rarity { color: var(--rare); font-size: 12px; font-weight: 600; }
    .item .scene { flex: 1; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }

    form { display: flex; gap: 6px; padding: 10px 12px; border-top: 1px solid var(--line); }
    input, select { background: var(--raised); border: 1px solid var(--line); border-radius: 8px; padding: 7px 8px; min-width: 0; }
    input { flex: 1; }
    input::placeholder { color: var(--muted); }

    .toasts {
      position: fixed; left: 50%; bottom: 96px; z-index: 2147483001; transform: translateX(-50%);
      display: flex; flex-direction: column; gap: 8px; width: min(380px, calc(100vw - 168px)); pointer-events: none;
    }
    .toast {
      display: flex; align-items: center; gap: 10px; padding: 11px 12px 11px 14px; pointer-events: auto;
      background: var(--raised); border: 1px solid var(--line); border-radius: 12px; box-shadow: 0 8px 24px rgb(0 0 0 / .45);
      animation: rise .22s ease-out;
    }
    .toast .muted { display: -webkit-box; -webkit-line-clamp: 1; -webkit-box-orient: vertical; overflow: hidden; }
    .toast button { white-space: nowrap; }

    .celebrate {
      position: fixed; inset: 0; z-index: 2147483002; display: grid; place-content: center; text-align: center;
      background: rgb(0 0 0 / .6); pointer-events: none; animation: celebrate 3s ease-out both;
    }
    .celebrate .label { color: var(--gold); font-weight: 600; }
    .celebrate .reward { font-size: 28px; font-weight: 700; margin: 4px 16px; animation: pop .45s cubic-bezier(.2, .9, .3, 1.2) both; }

    @keyframes rise { from { opacity: 0; transform: translateY(8px); } }
    @keyframes pop { from { opacity: 0; transform: scale(.85); } }
    @keyframes celebrate { 0%, 100% { opacity: 0; } 8%, 80% { opacity: 1; } }
    @media (max-width: 480px) {
      .toasts { left: 16px; transform: none; width: calc(100vw - 104px); }
    }
    @media (prefers-reduced-motion: reduce) {
      .toast, .celebrate .reward { animation: none; }
    }
  `;

  // h('button', { class, onclick }, ...자식). 빈 값은 건너뛴다.
  const h = (tag, props = {}, ...children) => {
    const el = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (key.startsWith('on')) el[key] = value;
      else if (value === true) el.setAttribute(key, '');
      else if (value !== false && value != null) el.setAttribute(key, value);
    }
    el.append(...children.flat().filter((c) => c != null && c !== false));
    return el;
  };
  const button = (label, onclick, cls, name) =>
    h('button', { type: 'button', class: cls, onclick, 'aria-label': name }, label);

  let state = null;
  let tab = TABS[0];

  // ── 뼈대 ──────────────────────────────────────────────
  const badge = h('span', { class: 'badge', hidden: true });
  const fab = h('button', { type: 'button', class: 'fab', 'aria-expanded': 'false', onclick: () => toggle() }, '🎒', badge);
  const tabButtons = TABS.map((name) => h('button', {
    type: 'button', role: 'tab', 'aria-controls': 'body', onclick: () => selectTab(name),
  }, name));
  const body = h('div', { class: 'body', id: 'body', role: 'tabpanel', tabindex: '-1' });

  // 입력하던 글이 사라지지 않도록 폼은 다시 그리지 않는다.
  const questTitle = h('input', { placeholder: '직접 추가할 목표', 'aria-label': '퀘스트 목표', maxlength: '60', required: true });
  const questType = h('select', { 'aria-label': '퀘스트 종류' }, QUEST_TYPES.map((t) => h('option', {}, t)));
  const itemName = h('input', { placeholder: '직접 추가할 아이템', 'aria-label': '아이템 이름', maxlength: '30', required: true });
  const makeForm = (input, extra, add) => h('form', {
    onsubmit: (event) => {
      event.preventDefault();
      const value = input.value.trim().replace(/\s+/g, ' ');
      if (!value) return;
      if (add(value)) input.value = '';
      else toast({ title: '이미 있어요', body: value });
    },
  }, extra, input, h('button', { class: 'primary' }, '추가'));
  const forms = {
    퀘스트: makeForm(questTitle, questType, (title) => actions.addQuest({ title, type: questType.value })),
    인벤토리: makeForm(itemName, null, (name) => actions.addItem(name)),
  };

  const panel = h('section', { class: 'panel', hidden: true, role: 'dialog', 'aria-label': '서브 퀘스트' },
    h('div', { class: 'head' }, h('h2', {}, '서브 퀘스트'), button('닫기', () => toggle(false), 'quiet')),
    h('div', { class: 'tabs', role: 'tablist' }, tabButtons),
    body, Object.values(forms));
  const toasts = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });
  const root = h('div', { class: 'root', hidden: true }, panel, fab, toasts);

  const host = h('div', { id: 'sub-quest-root' });
  host.attachShadow({ mode: 'open' }).append(h('style', {}, CSS), root);
  document.documentElement.append(host);
  // 패널에서 누른 키가 제타 단축키로 새지 않게 한다.
  for (const type of ['keydown', 'keyup', 'keypress']) {
    host.addEventListener(type, (event) => {
      if (type === 'keydown' && event.key === 'Escape' && !panel.hidden) toggle(false);
      event.stopPropagation();
    });
  }

  function toggle(open = panel.hidden, focus = true) {
    panel.hidden = !open;
    fab.setAttribute('aria-expanded', String(open));
    if (focus) (open ? tabButtons[TABS.indexOf(tab)] : fab).focus();
  }

  function selectTab(name) {
    tab = name;
    renderBody();
  }

  // ── 목록 ──────────────────────────────────────────────
  const candidateCard = (c) => h('article', { class: 'card found' },
    h('div', { class: 'row' },
      h('span', { class: 'type' }, { item: '아이템', clue: '단서', quest: c.quest?.type }[c.type]),
      h('strong', { class: 'grow' }, c.name || c.quest.title)),
    h('p', { class: 'muted' }, c.scene),
    h('div', { class: 'actions' },
      button('받기', () => actions.accept(c.key), 'primary'),
      button('넘기기', () => actions.dismiss(c.key), 'quiet')));

  // 배달 퀘스트는 물건을 받는 단계와 전하는 단계로 나눠 보여 준다.
  const stepList = (q, needsItem) => h('ul', { class: 'steps' },
    h('li', { class: needsItem ? '' : 'done' }, `${needsItem ? '○' : '✓'} ${q.source ? `${q.source}에서 ` : ''}${q.uses} 받기`),
    h('li', { class: q.status === '완료' ? 'done' : '' },
      `${q.status === '완료' ? '✓' : '○'} ${q.useAction.replace('건넨다', '건네기')}`));

  const questCard = (q) => {
    const done = q.status === '완료';
    const needsItem = SubQuestState.needsItem(state, q);
    const hint = needsItem ? `*${q.source ? `${q.source}에서 ` : ''}${SubQuestDetector.withJosa(q.uses)} 받는다*` : q.hint;
    return h('article', { class: `card ${q.ready ? 'found' : ''} ${done ? 'done' : ''}` },
      h('div', { class: 'row' },
        h('span', { class: 'type' }, q.type),
        h('strong', { class: 'grow' }, q.title),
        button('삭제', () => actions.removeQuest(q), 'quiet', `${q.title} 삭제`)),
      q.goal !== q.title && h('p', { class: 'muted' }, q.goal),
      q.uses && stepList(q, needsItem),
      q.total > 1 && h('div', {},
        h('progress', { max: q.total, value: q.progress, 'aria-label': `${q.title} 진행도` }),
        h('p', { class: 'muted' }, `${q.progress} / ${q.total}`)),
      !done && q.hintKeywords.length > 0 && h('details', {},
        h('summary', {}, '힌트'),
        hint && h('p', { class: 'muted' }, `이렇게 이어가 보세요: ${hint}`),
        h('p', { class: 'muted' }, `꺼내면 좋은 말: ${q.hintKeywords.join(', ')}`)),
      !done && q.ready && h('p', {}, '목표를 이룬 것 같아요. 완료할까요?'),
      !done && h('div', { class: 'actions' },
        button('완료하기', () => actions.complete(q.id), q.ready ? 'primary' : ''),
        q.ready && button('아직이에요', () => actions.postpone(q.id), 'quiet'),
        !q.ready && q.total > 1 && button('+1', () => actions.advance(q.id), '', `${q.title} 진행도 올리기`)));
  };

  // 어떤 의뢰의 의뢰서인지 이름에 함께 보여 준다. orderId는 "quest:약초 모으기" 모양이다.
  const itemLabel = (item) => (item.orderId ? `${item.orderId.replace(/^quest:/, '')} ${item.name}` : item.name);

  const itemCard = (item) => h('article', { class: `card item ${item.used ? 'done' : ''}`, 'data-rarity': item.rarity },
    h('span', { class: 'icon', 'aria-hidden': 'true' }, ICONS[item.kind] || '✨'),
    h('div', { class: 'row' },
      h('span', { class: 'rarity grow' }, item.rarity),
      item.used && h('span', { class: 'type' }, '사용함')),
    h('strong', {}, itemLabel(item)),
    h('p', { class: 'muted scene', title: item.scene }, item.scene || '직접 추가함'),
    h('div', { class: 'actions' },
      button('사용하기', () => actions.use(item), item.used ? '' : 'primary', `${itemLabel(item)} 사용하기`),
      button('삭제', () => actions.removeItem(item), 'quiet', `${itemLabel(item)} 삭제`)));

  const section = (title, cards) => (cards.length ? [h('h3', {}, title), ...cards] : []);
  const empty = (text) => h('p', { class: 'muted' }, text);

  const VIEWS = {
    퀘스트: () => {
      const doing = state.quests.filter((q) => q.status !== '완료');
      const done = state.quests.filter((q) => q.status === '완료');
      if (!state.quests.length) return [empty('아직 퀘스트가 없어요. 대화에서 목표나 약속이 나오면 여기에 알려 드려요.')];
      return [...section('진행 중', doing.map(questCard)), ...section('완료', done.map(questCard))];
    },
    인벤토리: () => (state.items.length
      ? [h('div', { class: 'grid' }, state.items.map(itemCard))]
      : [empty('아직 아이템이 없어요. 캐릭터가 무언가를 건네면 여기에 알려 드려요.')]),
    칭호: () => (state.titles.length
      ? state.titles.map((t) => h('article', { class: 'card' },
        h('strong', {}, `「${t.title}」`), h('p', { class: 'muted' }, `${t.quest} 완료`)))
      : [empty('퀘스트를 완료하면 칭호를 받아요.')]),
  };

  function renderBody() {
    TABS.forEach((name, i) => tabButtons[i].setAttribute('aria-selected', String(name === tab)));
    for (const [name, form] of Object.entries(forms)) form.hidden = name !== tab;
    const hadFocus = body.contains(host.shadowRoot.activeElement);
    body.replaceChildren(...section('새로 발견', state.pending.map(candidateCard)), ...VIEWS[tab]());
    if (hadFocus) body.focus({ preventScroll: true });
  }

  function render(next) {
    state = next;
    const count = SubQuestState.badgeCount(state);
    badge.textContent = count;
    badge.hidden = count === 0;
    fab.setAttribute('aria-label', count ? `서브 퀘스트, 확인할 것 ${count}개` : '서브 퀘스트');
    const open = [...state.pending.map((c) => c.key), ...state.quests.filter((q) => q.ready).map((q) => q.id)];
    for (const el of [...toasts.children]) if (el.dataset.key && !open.includes(el.dataset.key)) el.remove();
    renderBody();
  }

  // ── 알림과 연출 ───────────────────────────────────────
  // key를 주면, 패널에서 먼저 처리했을 때 토스트도 함께 사라진다.
  function toast({ key, title, body: text, action, onAction }) {
    const el = h('div', { class: 'toast', 'data-key': key },
      h('div', { style: 'flex: 1; min-width: 0' }, h('strong', {}, title), text && h('p', { class: 'muted' }, text)),
      action && button(action, () => { el.remove(); onAction(); }, 'primary'));
    for (const old of [...toasts.children]) if (key && old.dataset.key === key) old.remove();
    toasts.append(el);
    while (toasts.children.length > MAX_TOASTS) toasts.firstChild.remove();
    // 읽거나 누르려는 중이면 사라지지 않는다.
    const expire = () => (el.matches(':hover, :focus-within') ? setTimeout(expire, 1000) : el.remove());
    setTimeout(expire, action ? ACTION_TOAST_MS : TOAST_MS);
  }

  function celebrate({ title, quest }) {
    const el = h('div', { class: 'celebrate', role: 'status' },
      h('p', { class: 'label' }, '퀘스트 완료'),
      h('p', { class: 'reward' }, `「${title}」`),
      h('p', {}, quest));
    root.append(el);
    setTimeout(() => el.remove(), 3000);
  }

  return {
    render, toast, celebrate,
    show: () => { root.hidden = false; },
    hide: () => {
      root.hidden = true;
      toasts.replaceChildren();
      toggle(false, false);
    },
    // 좁은 화면에서는 패널이 입력창을 가리므로 접는다. 포커스는 입력창에 둔다.
    afterUse: () => { if (innerWidth < 1200) toggle(false, false); },
    contains: (node) => node === host,
  };
};

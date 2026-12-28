// 제타 화면과 닿는 부분을 모두 모은 곳. 제타가 바뀌면 이 파일만 고친다.
const SubQuestZeta = (() => {
  // 제타는 대화를 다른 주소의 iframe(frame.pingpong.ai) 안에 그린다.
  // frame.js가 그 안에서 대화를 읽고, content.js가 바깥 페이지에서 방과 화면을 맡는다.
  const SELECTORS = {
    room: '[data-chat-body]',
    frame: '[data-chat-room] iframe',
    input: 'textarea:not([readonly]):not([disabled]), [contenteditable="true"]',
    // 대화 내용이 아닌 영역
    ignore: 'button, input, textarea, select, [contenteditable="true"], header, nav, footer, script, style, [role="dialog"], [data-chat-top]',
  };
  const ROOM_PATH = /^\/(?:[a-z]{2}(?:-[a-z]+)?\/)?rooms\/([^/]+)\/?$/i;

  const isVisible = (el) => el.getClientRects().length > 0;
  const roomElement = () => document.querySelector(SELECTORS.room);

  // 대화방이 아니면 null. 데모 페이지는 <html data-sub-quest-room>으로 방을 알려 준다.
  const roomId = () =>
    location.pathname.match(ROOM_PATH)?.[1] || document.documentElement.dataset.subQuestRoom || null;

  // 말풍선의 클래스 이름에 기대지 않고 위치로 유저를 구분한다: 오른쪽에 붙어 있으면 유저다.
  function isRightAligned(rect, room) {
    const left = rect.left - room.left;
    const right = room.right - rect.right;
    // 왼쪽 여백은 유저 72px 이상, 캐릭터 46px, 지문 41px이다.
    return left >= 60 && left > right + 20 && right < room.width * 0.25;
  }

  // 기울인 지문을 *지문*으로 되돌려 대사와 구분한다.
  const joinText = (nodes) => nodes
    .map((n) => (n.parentElement.closest('em') ? `*${n.data}*` : n.data))
    .join('').replace(/\*\*/g, '').trim();

  // 대화방의 글을 위에서 아래 순서로 읽는다: [{ text, user }]
  function readBlocks() {
    const room = roomElement();
    if (!room) return [];
    const blocks = new Map();
    const walker = document.createTreeWalker(room, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (!node.data.trim() || node.parentElement.closest(SELECTORS.ignore)) continue;
      let block = node.parentElement;
      while (block !== room && getComputedStyle(block).display.startsWith('inline')) block = block.parentElement;
      if (!blocks.has(block)) blocks.set(block, []);
      blocks.get(block).push(node);
    }
    const roomRect = room.getBoundingClientRect();
    return [...blocks].filter(([block]) => isVisible(block)).map(([block, nodes]) => {
      const range = document.createRange();
      range.setStartBefore(nodes[0]);
      range.setEndAfter(nodes[nodes.length - 1]);
      const textRect = range.getBoundingClientRect();
      return {
        text: joinText(nodes),
        user: isRightAligned(block.getBoundingClientRect(), roomRect) || isRightAligned(textRect, roomRect),
        top: textRect.top,
      };
    }).sort((a, b) => a.top - b.top);
  }

  // 입력창에 문장을 넣고 포커스를 준다. 쓰던 글이 있으면 뒤에 붙인다.
  function fillInput(text) {
    const input = [...document.querySelectorAll(SELECTORS.input)].filter(isVisible).pop();
    if (!input) return false;
    input.focus();
    if (input.isContentEditable) {
      getSelection().selectAllChildren(input);
      getSelection().collapseToEnd();
      return document.execCommand('insertText', false, input.textContent.trim() ? ` ${text}` : text);
    }
    const value = input.value.trim() ? `${input.value.trimEnd()} ${text}` : text;
    // React가 값 변화를 알아채도록 기본 setter로 넣고 input 이벤트를 낸다.
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.setSelectionRange(value.length, value.length);
    return true;
  }

  // iframe 안 입력창에 커서를 두려면 바깥에서 iframe을 먼저 포커스해야 한다.
  const focusFrame = () => document.querySelector(SELECTORS.frame)?.focus();

  return { roomId, readBlocks, fillInput, focusFrame, isRightAligned };
})();

if (typeof module !== 'undefined') module.exports = SubQuestZeta;

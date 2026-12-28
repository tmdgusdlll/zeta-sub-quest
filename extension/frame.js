// 제타 대화 iframe 안에서 돈다. 대화를 읽어 바깥 페이지로 보내고, 입력창을 채운다.
(() => {
  if (window === window.top) return;
  const SCAN_DELAY = 600;
  let timer = null;

  const send = (message) => chrome.runtime.sendMessage(message).catch(() => {});
  const sendBlocks = () => {
    timer = null;
    send({ type: 'blocks', blocks: SubQuestZeta.readBlocks() });
  };

  chrome.runtime.onMessage.addListener((message) => {
    if (message.type === 'scan') sendBlocks();
    if (message.type === 'fill') send({ type: 'filled', ok: SubQuestZeta.fillInput(message.text) });
  });

  new MutationObserver(() => { timer ??= setTimeout(sendBlocks, SCAN_DELAY); })
    .observe(document.body, { childList: true, characterData: true, subtree: true });

  for (const type of ['pointerdown', 'keydown']) {
    document.addEventListener(type, () => send({ type: 'arm' }), true);
  }
  sendBlocks();
})();

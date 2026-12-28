// 같은 탭의 바깥 페이지와 대화 iframe 사이에서 메시지를 전달한다.
chrome.runtime.onMessage.addListener((message, sender) => {
  if (sender.tab) chrome.tabs.sendMessage(sender.tab.id, message).catch(() => {});
});

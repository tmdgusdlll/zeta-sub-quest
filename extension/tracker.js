// 화면에서 읽은 글 목록을 보고 "새로 끝난 캐릭터 답장"만 골라낸다.
// 제타는 답장을 글자 단위로 흘려 보내고, 위로 스크롤하면 옛 대화를 불러온다.
const createReplyTracker = () => {
  const MAX_WAIT = 8; // 계속 바뀌는 글이 있어도 이만큼만 기다린다.
  const seen = new Set();
  let armed = false;
  let previous = new Set();
  let waited = 0;
  let said = []; // 다음 답장과 함께 내보낼 유저의 말

  // blocks: 위에서 아래 순서의 [{ text, user }]
  function scan(blocks) {
    const known = blocks.map((b) => seen.has(b.text));
    const totalKnown = known.filter(Boolean).length;
    let above = 0;
    const fresh = [];
    blocks.forEach(({ text, user }, i) => {
      if (known[i]) {
        above++;
        return;
      }
      // 아래에 아는 글이 더 많으면 스크롤로 불러온 옛 대화다.
      const isOld = above < totalKnown - above;
      if (armed && user && !isOld) said.push(text);
      if (!armed || user || isOld) seen.add(text);
      else fresh.push(text);
    });

    const stable = fresh.filter((text) => previous.has(text));
    previous = new Set(fresh);
    if (stable.length < fresh.length && ++waited < MAX_WAIT) return { replies: [], said: [], waiting: true };
    waited = 0;
    stable.forEach((text) => seen.add(text));
    // 전에 한 말을 똑같이 다시 했을 수 있으니, 새 답장 바로 위가 유저의 말이면 함께 내보낸다.
    const first = blocks.findIndex((b) => !b.user && stable.includes(b.text));
    const asked = blocks[first - 1];
    if (asked?.user && !said.includes(asked.text)) said.push(asked.text);
    const result = { replies: stable, said: stable.length ? said : [], waiting: stable.length < fresh.length };
    if (stable.length) said = [];
    return result;
  }

  // 유저가 화면을 조작하기 전에 보이는 글은 모두 지난 대화로 친다.
  // 아직 대화가 다 그려지지 않았다면 조작을 무시한다.
  return { scan, arm: () => { armed ||= seen.size > 0; } };
};

if (typeof module !== 'undefined') module.exports = createReplyTracker;

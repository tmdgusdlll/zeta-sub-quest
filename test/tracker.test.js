// 새 답장 판별 테스트. 실행: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const createReplyTracker = require('../extension/tracker.js');

const bot = (text) => ({ text, user: false });
const user = (text) => ({ text, user: true });
// 기존 대화를 본 뒤 유저가 조작을 시작한 상태
const started = (...blocks) => {
  const tracker = createReplyTracker();
  tracker.scan(blocks);
  tracker.arm();
  return tracker;
};

test('대화방을 열 때 이미 있던 메시지는 새 답장이 아니다', () => {
  const tracker = createReplyTracker();
  assert.deepEqual(tracker.scan([bot('a')]).replies, []);
  assert.deepEqual(tracker.scan([bot('a'), bot('b')]).replies, []);
});

test('새 답장은 글자가 더 바뀌지 않을 때 한 번만 나온다', () => {
  const tracker = started(bot('a'));
  assert.deepEqual(tracker.scan([bot('a'), bot('이 열')]), { replies: [], said: [], waiting: true });
  assert.deepEqual(tracker.scan([bot('a'), bot('이 열쇠 받아')]), { replies: [], said: [], waiting: true });
  assert.deepEqual(tracker.scan([bot('a'), bot('이 열쇠 받아')]), { replies: ['이 열쇠 받아'], said: [], waiting: false });
  assert.deepEqual(tracker.scan([bot('a'), bot('이 열쇠 받아')]), { replies: [], said: [], waiting: false });
});

test('지문과 대사가 나뉜 답장은 함께 나온다', () => {
  const tracker = started(bot('a'));
  tracker.scan([bot('a'), bot('서재를 본다'), bot('이 열')]);
  const blocks = [bot('a'), bot('서재를 본다'), bot('이 열쇠 받아')];
  assert.deepEqual(tracker.scan(blocks).replies, []);
  assert.deepEqual(tracker.scan(blocks).replies, ['서재를 본다', '이 열쇠 받아']);
});

test('유저 메시지는 답장이 아니다', () => {
  const tracker = started(bot('a'));
  tracker.scan([bot('a'), user('편지 받아')]);
  assert.deepEqual(tracker.scan([bot('a'), user('편지 받아')]).replies, []);
});

test('위로 스크롤해 불러온 옛 메시지는 무시한다', () => {
  const tracker = started(bot('제목'), bot('x'), bot('y'), bot('z'));
  const blocks = [bot('제목'), bot('옛날'), bot('x'), bot('y'), bot('z')];
  tracker.scan(blocks);
  assert.deepEqual(tracker.scan(blocks).replies, []);
});

test('메시지 아래에 고정 문구가 있어도 새 답장을 찾는다', () => {
  const tracker = started(bot('a'), bot('안내 문구'));
  const blocks = [bot('a'), bot('새 답장'), bot('안내 문구')];
  tracker.scan(blocks);
  assert.deepEqual(tracker.scan(blocks).replies, ['새 답장']);
});

test('계속 바뀌는 글자가 있어도 답장을 무한정 기다리지 않는다', () => {
  const tracker = started(bot('a'));
  const replies = [];
  for (let i = 0; i < 30; i++) replies.push(...tracker.scan([bot('a'), bot('새 답장'), bot(`광고 ${i}초`)]).replies);
  assert.deepEqual(replies, ['새 답장']);
});

test('유저가 한 말은 다음 답장과 함께 한 번만 나온다', () => {
  const tracker = started(bot('a'));
  const sent = [bot('a'), user('문이 열렸다')];
  assert.deepEqual(tracker.scan(sent).said, []);
  const blocks = [...sent, bot('어두워요')];
  tracker.scan(blocks);
  const result = tracker.scan(blocks);
  assert.deepEqual([result.replies, result.said], [['어두워요'], ['문이 열렸다']]);
  const next = [...blocks, bot('조심해요')];
  tracker.scan(next);
  assert.deepEqual(tracker.scan(next).said, []);
});

test('전에 한 말을 똑같이 다시 해도 새 답장과 함께 내보낸다', () => {
  const tracker = createReplyTracker();
  const old = [{ text: '완료했어', user: true }, { text: '네?', user: false }];
  tracker.scan(old);
  tracker.arm();
  const now = [...old, { text: '완료했어', user: true }, { text: '잘하셨어요.', user: false }];
  tracker.scan(now);
  const { replies, said } = tracker.scan(now);
  assert.deepEqual([replies, said], [['잘하셨어요.'], ['완료했어']]);
});

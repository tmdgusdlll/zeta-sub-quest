// 대화방 상태 테스트. 실행: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const { detect, isQuestDone, describeItem } = require('../extension/detector.js');
const S = require('../extension/state.js');

const KEY_LINE = '*서재 쪽을 돌아보며* 이 낡은 열쇠, 네가 갖고 있어.';
const receive = (state, text) => S.addCandidates(state, detect(text));

test('열쇠 시나리오: 획득 → 퀘스트 생성 → 완료 후보 → 칭호', () => {
  const state = S.create();
  const [candidate] = receive(state, KEY_LINE);
  assert.equal(S.badgeCount(state), 1);

  const { item, quest } = S.accept(state, candidate.key);
  assert.equal(item.name, '낡은 열쇠');
  assert.ok(item.obtainedAt);
  assert.equal(quest.title, '잠긴 서재 열기');
  assert.equal(quest.status, '진행 중');
  assert.equal(state.pending.length, 0);

  const ready = S.markReady(state, '*끼익, 서재 문이 열린다*', isQuestDone);
  assert.deepEqual(ready.map((q) => q.title), ['잠긴 서재 열기']);
  assert.equal(quest.status, '진행 중');
  assert.equal(S.badgeCount(state), 1);

  S.complete(state, quest.id);
  assert.equal(quest.status, '완료');
  assert.deepEqual(state.titles.map((t) => t.title), ['서재의 비밀을 연 자']);
  assert.equal(S.badgeCount(state), 0);
});

test('같은 후보는 다른 답장에 또 나와도 다시 뜨지 않는다', () => {
  const state = S.create();
  receive(state, KEY_LINE);
  assert.deepEqual(receive(state, KEY_LINE), []);
  S.dismiss(state, state.pending[0].key);
  assert.deepEqual(receive(state, KEY_LINE), []);
  assert.equal(state.items.length, 0);
});

test('이미 아는 아이템을 짧게 부르면 새 후보로 보지 않는다', () => {
  const state = S.create();
  receive(state, KEY_LINE);
  assert.deepEqual(receive(state, '이 열쇠 받아.'), []);
  assert.equal(receive(state, '녹슨 열쇠 받아.').length, 1);
});

test('이미 있는 퀘스트와 같은 목표는 후보로 뜨지 않는다', () => {
  const state = S.create();
  S.accept(state, receive(state, KEY_LINE)[0].key);
  assert.deepEqual(receive(state, '서재 문을 열어야 해.'), []);
});

test('단서는 확정할 때마다 진행도가 오르고, 다 모으면 완료 후보가 된다', () => {
  const state = S.create();
  const lines = ['바닥에서 편지 조각을 발견했다.', '책 사이에서 편지 조각을 찾았다.', '난로 옆에서 편지 조각을 주웠다.'];
  for (const line of lines) S.accept(state, receive(state, line)[0].key);
  const [quest] = state.quests;
  assert.equal(state.quests.length, 1);
  assert.equal(quest.progress, 3);
  assert.equal(quest.ready, true);
  assert.equal(S.badgeCount(state), 1);
  assert.deepEqual(receive(state, '창가에서 편지 조각을 발견했다.'), []);
});

test('같은 장면의 단서를 두 번 세지 않는다', () => {
  const state = S.create();
  assert.equal(receive(state, '바닥에서 편지 조각을 발견했다.').length, 1);
  assert.deepEqual(receive(state, '바닥에서 편지 조각을 발견했다.'), []);
});

test('완료 후보를 미루면 진행 중으로 남고, 다음 신호에 다시 뜬다', () => {
  const state = S.create();
  const { quest } = S.accept(state, receive(state, KEY_LINE)[0].key);
  S.markReady(state, '서재 문이 열린다', isQuestDone);
  assert.deepEqual(S.markReady(state, '서재 문이 열린다', isQuestDone), []);
  S.postpone(state, quest.id);
  assert.equal(quest.ready, false);
  assert.equal(S.markReady(state, '서재 문이 열린다', isQuestDone).length, 1);
});

test('수동으로 아이템과 퀘스트를 추가하고 바로 완료할 수 있다', () => {
  const state = S.create();
  assert.equal(S.addItem(state, describeItem('녹슨 열쇠')).action, '*녹슨 열쇠로 문을 연다*');
  assert.equal(S.addItem(state, describeItem('녹슨 열쇠')), null);

  const quest = S.addQuest(state, { title: '범인 밝히기', type: '메인' });
  assert.equal(quest.total, 1);
  assert.equal(S.addQuest(state, { title: '범인 밝히기', type: '메인' }), null);
  S.complete(state, quest.id);
  assert.equal(quest.progress, 1);
  assert.equal(state.titles.length, 1);
});

test('두 번 완료해도 칭호는 하나다', () => {
  const state = S.create();
  const quest = S.addQuest(state, { title: '범인 밝히기', type: '메인' });
  S.complete(state, quest.id);
  assert.equal(S.complete(state, quest.id), null);
  assert.equal(state.titles.length, 1);
});

test('삭제한 것은 되돌릴 수 있다', () => {
  const state = S.create();
  S.addItem(state, describeItem('편지'));
  S.addItem(state, describeItem('반지'));
  const undo = S.remove(state, 'items', 'item:편지');
  assert.deepEqual(state.items.map((i) => i.name), ['반지']);
  undo();
  assert.deepEqual(state.items.map((i) => i.name), ['편지', '반지']);
});

test('저장했다 불러와도 그대로이고, 저장된 값이 없으면 빈 상태다', () => {
  const state = S.create();
  receive(state, KEY_LINE);
  assert.deepEqual(S.create(JSON.parse(JSON.stringify(state))), state);
  assert.deepEqual(S.create(undefined).items, []);
});

test('사전에 없는 이름도 설명을 만든다', () => {
  assert.deepEqual(describeItem('우산'), {
    key: 'item:우산', name: '우산', kind: '기타', rarity: '일반', action: '*우산을 꺼내 보여준다*',
  });
  assert.equal(describeItem('전설의 목걸이').rarity, '전설');
});

test('다른 장소의 열쇠는 새 후보지만, 이미 받은 열쇠를 장소로 부르면 아니다', () => {
  const state = S.create();
  S.accept(state, receive(state, '녹슨 열쇠를 건넸다. 창고 열어 보세요.')[0].key);
  assert.deepEqual(receive(state, '창고 열쇠를 밀어 내밀었다.'), []);
  assert.deepEqual(receive(state, '지하실 열쇠를 건넸다.').map((c) => c.name), ['지하실 열쇠']);
});

test('퀘스트를 완료하면 그 퀘스트를 준 아이템만 사용함이 되고, 인벤토리에는 남는다', () => {
  const state = S.create();
  const { item, quest } = S.accept(state, receive(state, KEY_LINE)[0].key);
  const letter = S.addItem(state, describeItem('편지'));
  S.markReady(state, '서재 문이 열린다', isQuestDone);
  assert.ok(!item.used);
  S.complete(state, quest.id);
  assert.equal(item.used, true);
  assert.ok(!letter.used);
  assert.equal(state.items.length, 2);
});

test('이미 가진 편지를 전해 달라고 하면 그 편지와 퀘스트를 잇는다', () => {
  for (const line of ['편지를 길드장에게 전해 주세요.', '이 편지를 길드장에게 전해 주세요.']) {
    const state = S.create();
    const { item } = S.accept(state, receive(state, '낡은 편지를 건넸다.')[0].key);
    const [candidate, ...rest] = receive(state, line);
    assert.equal(rest.length, 0, line);
    assert.equal(candidate.type, 'quest', line);
    const { quest } = S.accept(state, candidate.key);
    assert.equal(item.action, '*낡은 편지를 길드장에게 건넨다*');
    S.complete(state, quest.id);
    assert.equal(item.used, true);
  }
});

test('퀘스트를 먼저 받고 물건을 나중에 받아도 잇는다', () => {
  const state = S.create();
  const { quest } = S.accept(state, receive(state, '편지를 길드장에게 전해 주세요.')[0].key);
  const { item } = S.accept(state, receive(state, '편지를 건넸다.')[0].key);
  S.complete(state, quest.id);
  assert.equal(item.used, true);
});

const ORDER = '북쪽 상점가에 있는 약초원에서, 마력 증폭용 희귀 초본 세 묶음을 받아서, 길드 약제실까지 운반해달라는 의뢰예요.';
const withOrder = () => {
  const state = S.create();
  const { quest } = S.accept(state, receive(state, ORDER)[0].key);
  return { state, quest };
};
const hear = (state, text) => S.addCandidates(state, detect(text, S.wantedItems(state)));

test('배달 퀘스트는 물건을 받은 뒤에야 완료 후보가 된다', () => {
  const { state, quest } = withOrder();
  assert.equal(quest.source, '약초원');
  assert.equal(S.needsItem(state, quest), true);
  assert.deepEqual(S.markReady(state, '길드 약제실에 도착했다.', isQuestDone), []);

  const [candidate, ...rest] = hear(state, '약초원 주인이 초본 세 묶음을 건넸다.');
  assert.equal(rest.length, 0);
  assert.equal(candidate.name, '초본');
  const { item } = S.accept(state, candidate.key);
  assert.equal(item.action, '*초본을 약제실에 건넨다*');
  assert.equal(S.needsItem(state, quest), false);

  assert.deepEqual(S.markReady(state, '약초원 주인이 초본을 건넸다.', isQuestDone), []);
  assert.equal(S.markReady(state, '길드 약제실에 도착했다.', isQuestDone).length, 1);
  S.complete(state, quest.id);
  assert.equal(item.used, true);
});

test('기다리던 물건은 "받았다"는 말로도 잡고, 부탁이나 가정은 잡지 않는다', () => {
  for (const line of ['*약초원에서 초본을 받는다*', '초본을 챙겼다.', '여기 초본이에요. 받으세요.']) {
    assert.deepEqual(hear(withOrder().state, line).map((c) => c.name), ['초본'], line);
  }
  for (const line of ['초본을 주세요.', '아직 초본을 못 받았어요.', '초본을 받으시면 약제실로 가세요.', '초본을 건네주면 돼요.', ORDER]) {
    assert.deepEqual(hear(withOrder().state, line).filter((c) => c.type === 'item'), [], line);
  }
});

test('넘겼던 물건도 퀘스트에 필요하면 다시 뜨고, 직접 추가해도 이어진다', () => {
  const { state } = withOrder();
  S.dismiss(state, hear(state, '초본을 건넸다.')[0].key);
  assert.equal(hear(state, '초본을 건넸다.').length, 1);

  const other = withOrder();
  S.addItem(other.state, describeItem('초본'));
  assert.equal(S.needsItem(other.state, other.quest), false);
});

const AGAIN = '*천천히, 또박또박* 북쪽 상점가, 약초원에서, 마력 증폭용 희귀 초본 세 묶음을 받아서, 길드 약제실까지 운반해달라는 의뢰예요. *눈을 가늘게 뜨며* …이번엔 진짜 됐죠?';

test('삭제한 퀘스트와 아이템은 다시 나오면 후보로 뜬다', () => {
  const { state, quest } = withOrder();
  assert.deepEqual(receive(state, AGAIN), []);
  S.remove(state, 'quests', quest.id);
  assert.deepEqual(receive(state, AGAIN).map((c) => c.quest.title), ['초본 배달하기']);

  const other = S.create();
  const { item } = S.accept(other, receive(other, '편지를 건넸다.')[0].key);
  S.remove(other, 'items', item.id);
  assert.equal(receive(other, '편지를 건넸다.').length, 1);
});

test('삭제를 되돌리면 같은 후보가 다시 뜨지 않는다', () => {
  const { state, quest } = withOrder();
  S.remove(state, 'quests', quest.id)();
  assert.deepEqual(receive(state, AGAIN), []);
});

test('예전 버전이 남긴 기억은 후보를 막지 않는다', () => {
  const state = S.create({ seenCandidates: ['quest:초본 배달하기'] });
  assert.equal(receive(state, AGAIN).length, 1);
});

test('넘긴 퀘스트는 저장했다 불러와도 다시 뜨지 않는다', () => {
  const state = S.create();
  S.dismiss(state, receive(state, AGAIN)[0].key);
  assert.deepEqual(receive(S.create(JSON.parse(JSON.stringify(state))), AGAIN), []);
});

test('아직 받지 않은 퀘스트를 다시 말하면 한 번 더 알리되, 쌓이지는 않는다', () => {
  const state = S.create();
  receive(state, AGAIN);
  assert.equal(receive(state, AGAIN).length, 1);
  assert.equal(state.pending.length, 1);
});

test('직접 추가한 퀘스트를 캐릭터가 설명하면 받아서 내용을 채운다', () => {
  const state = S.create();
  const manual = S.addQuest(state, { title: '초본 배달하기', type: '메인' });
  const { quest } = S.accept(state, receive(state, AGAIN)[0].key);
  assert.equal(state.quests.length, 1);
  assert.equal(quest, manual);
  assert.deepEqual([quest.type, quest.source, quest.uses, quest.status], ['메인', '약초원', '초본', '진행 중']);
  assert.deepEqual(receive(state, AGAIN), []);
});

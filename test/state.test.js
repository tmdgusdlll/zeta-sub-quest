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

const HUNT = '고블린 다섯 마리를 토벌해 주세요.';
const SHEET = '벨페가 의뢰서를 건넸다.';
const take = (state, text) => receive(state, text).map((c) => S.accept(state, c.key));

test('의뢰 퀘스트를 완료하면 의뢰서도 사용함이 된다 (받는 순서는 상관없다)', () => {
  for (const lines of [[HUNT, SHEET], [SHEET, HUNT], [`${HUNT} ${SHEET}`]]) {
    const state = S.create();
    lines.forEach((line) => take(state, line));
    const [sheet] = state.items;
    assert.ok(!sheet.used);
    S.complete(state, state.quests[0].id);
    assert.equal(sheet.used, true, lines.join(' / '));
  }
});

test('의뢰서를 받았다고 배달할 물건을 받은 것은 아니다', () => {
  const { state, quest } = withOrder();
  take(state, SHEET);
  assert.equal(S.needsItem(state, quest), true);
  assert.deepEqual(S.markReady(state, '길드 약제실에 도착했다.', isQuestDone), []);
});

test('의뢰가 아닌 퀘스트를 완료해도 의뢰서는 그대로다', () => {
  const state = S.create();
  take(state, SHEET);
  const [{ quest }] = take(state, KEY_LINE);
  S.complete(state, quest.id);
  assert.ok(!state.items.find((i) => i.kind === '의뢰서').used);
});

test('쓴 의뢰서가 있어도 다음 의뢰서를 받고, 하나만 골라 지울 수 있다', () => {
  const state = S.create();
  take(state, HUNT);
  take(state, SHEET);
  assert.deepEqual(receive(state, SHEET), []);
  S.complete(state, state.quests[0].id);
  take(state, '약초를 세 개만 모아다 주세요.');
  take(state, SHEET);
  assert.deepEqual(state.items.map((i) => Boolean(i.used)), [true, false]);
  S.complete(state, state.quests[1].id);
  assert.deepEqual(state.items.map((i) => Boolean(i.used)), [true, true]);
  S.remove(state, 'items', state.items[1].id);
  assert.equal(state.items.length, 1);
});

test('의뢰서를 한 번 넘겼어도 새 의뢰를 받으면 다시 받을 수 있다', () => {
  const state = S.create();
  S.dismiss(state, receive(state, SHEET)[0].key);
  assert.deepEqual(receive(state, SHEET), []);
  take(state, HUNT);
  assert.equal(receive(state, SHEET).length, 1);
});

test('의뢰서가 묶인 퀘스트를 지우면 남은 의뢰와 다시 묶고, 되돌리면 원래대로 묶는다', () => {
  const state = S.create();
  take(state, '약초를 세 개만 모아다 주세요.');
  take(state, HUNT);
  take(state, SHEET);
  const [herb, hunt] = state.quests;
  assert.equal(state.items[0].orderId, hunt.id);
  const undo = S.remove(state, 'quests', hunt.id);
  assert.equal(state.items[0].orderId, herb.id);
  undo();
  assert.equal(state.items[0].orderId, hunt.id);
});

const REPORT = "약초를 모은다 '은빛 이끼'와 '달빛 풀'을 각각 열다섯 줌씩 채집 완료했어 확인해봐.";
const herbQuest = () => {
  const state = S.create();
  const [{ quest }] = take(state, '약초 채집 의뢰가 있어요.');
  return { state, quest, reply: (text, said) => S.markReady(state, text, isQuestDone, said).length };
};

test('의뢰는 내가 끝냈다고 해도 상대가 인정해야 완료 후보가 된다', () => {
  const { reply, quest } = herbQuest();
  assert.equal(reply('잘하셨어요.', '안녕'), 0); // 보고하기 전의 칭찬
  assert.equal(reply('장부를 넘기던 손이 멈췄다.', REPORT), 0);
  assert.equal(quest.reported, true);
  assert.equal(reply('양이 조금 부족하네요. 수고는 하셨어요.', '여기'), 0);
  assert.equal(reply('잘하셨어요!', '다시 가져왔어'), 1);
});

test('실제 제타 답장처럼 보고한 턴에 바로 인정하면 완료 후보가 된다', () => {
  const { reply } = herbQuest();
  assert.equal(reply('채집 자체는 까다롭지 않았지만, 양이 문제였다.\n현이가 내민 채집물을 받아 들고, 코를 가까이 대어 냄새를 맡았다.\n상태 좋네요. 양도 딱 맞고.', REPORT), 1);
});

test('되묻는 말은 인정이 아니고, 상대가 먼저 완료했다고 하면 보고가 없어도 된다', () => {
  assert.equal(herbQuest().reply('약초 채집 완료했다고요?', REPORT), 0);
  assert.equal(herbQuest().reply('약초 채집 완료했네요.', ''), 1);
});

test('아직이라고 미루면 다시 보고해야 한다', () => {
  const { state, quest, reply } = herbQuest();
  reply('수고하셨어요.', REPORT);
  S.postpone(state, quest.id);
  assert.equal(reply('고마워요.', ''), 0);
});

test('의뢰가 아닌 퀘스트는 내 행동만으로도 완료 후보가 된다', () => {
  const state = S.create();
  take(state, KEY_LINE);
  assert.equal(S.markReady(state, '먼지 냄새가 났다.', isQuestDone, '*서재 문을 열었다*').length, 1);
});

const readyAfter = (ask, said, text) => {
  const state = S.create();
  take(state, ask);
  return S.markReady(state, text, isQuestDone, said).length === 1;
};
const HERB_ASK = '약초 채집 의뢰가 있어요.';
const HUNT_ASK = '고블린 토벌 의뢰가 있어요.';

test('여러 말투의 보고를 알아듣는다', () => {
  for (const [ask, said] of [
    [HERB_ASK, '채집 완료했어'], [HERB_ASK, '은빛 이끼랑 달빛 풀 채집 완료했어'], [HERB_ASK, '약초 다 모아왔어'],
    [HERB_ASK, '약초 가져왔어'], [HERB_ASK, '약초 구해왔어'], [HERB_ASK, '약초 다 캐왔어'], [HERB_ASK, '의뢰 완료했어'],
    [HERB_ASK, '다 했어 확인해줘'], [HERB_ASK, '*약초를 건넨다*'], [HERB_ASK, '약초 여기 있어'],
    [HUNT_ASK, '고블린 다 잡았어'], [HUNT_ASK, '고블린 해치웠어'], [HUNT_ASK, '고블린 처리했어'], [HUNT_ASK, '토벌 끝났어'],
    [HUNT_ASK, '고블린을 전부 쓰러트렸어'], [HUNT_ASK, '고블린 죽였어'],
  ]) assert.equal(readyAfter(ask, said, '잘하셨어요.'), true, said);
  for (const said of ['안녕', '아직 다 못 했어', '약초 채집 완료하면 뭐 줘?', '편지 여기 있어', '약초는 어디 있어?']) {
    assert.equal(readyAfter(HERB_ASK, said, '잘하셨어요.'), false, said);
  }
});

test('여러 말투의 인정을 알아듣고, 돌려보내는 말은 거른다', () => {
  for (const text of ['나쁘지 않네요.', '확인했습니다.', '의뢰 완료 도장을 찍었다.', '여기 보상 금화 열 닢이에요.', '정확하네요.',
    '이상 없네요.', '좋네요.', '대단한데요?', '수고하셨어요. 아직 안 쉬셨죠?']) {
    assert.equal(readyAfter(HERB_ASK, '채집 완료했어', text), true, text);
  }
  for (const text of ['장부를 확인했다.', '상태가 좋지 않네요.', '양이 모자라네요. 수고는 하셨어요.', '아직 안 끝났어요.', '벨페가 고개를 갸웃했다.']) {
    assert.equal(readyAfter(HERB_ASK, '채집 완료했어', text), false, text);
  }
});

test('의뢰가 여럿이면 말한 의뢰만 보고한 것으로 본다', () => {
  const state = S.create();
  take(state, HERB_ASK);
  take(state, HUNT_ASK);
  assert.equal(S.markReady(state, '잘하셨어요.', isQuestDone, '의뢰 완료했어').length, 0);
  assert.deepEqual(S.markReady(state, '잘하셨어요.', isQuestDone, '고블린 다 잡았어').map((q) => q.title), ['고블린 처치하기']);
});

test('상대가 완료라고 못 박으면 보고를 못 알아들었어도 완료 후보가 된다', () => {
  const REPLY = `*채집물을 접수대 위에 내려놓으며* 네, 완료예요.
*벨페가 의뢰서에 '완료' 도장을 꾹 찍었다. 찍는 힘이 좀 셌는지, 도장 자국이 종이를 뚫을 기세로 선명하게 박혔다. 벨페가 의뢰서를 탁, 하고 접어 한쪽에 쌓아두었다.*
보상금은 은화 여덟 닢이에요. *서랍에서 은화를 꺼내 접수대 위에 찰랑찰랑 늘어놓으며*
*건너편에서 쾅, 하는 소리가 또 울렸다. "비켜라 이 자식아!" 하고 고함쳤다.*
*은화를 톡톡 두드리며* 현이 씨, 다음은요?`;
  assert.equal(readyAfter(HERB_ASK, '그럼 약초 모으기 의뢰는 완료된거지?', REPLY), true);
  for (const text of [REPLY, '네, 완료예요.', '의뢰 완료됐습니다.', "의뢰서에 '완료' 도장을 찍었다."]) {
    assert.equal(readyAfter(HERB_ASK, '응', text), true, text);
  }
  for (const text of ['의뢰가 완료되면 보상을 드릴게요.', '완료하셨어요?', '아직 완료된 게 아니에요.', '지난번 의뢰는 완료됐어요.', '보상금은 은화 여덟 닢이에요.']) {
    assert.equal(readyAfter(HERB_ASK, '응', text), false, text);
  }
});

test('의뢰가 여럿이면 상대가 완료라고 해도 대화에 이름이 나온 의뢰만 완료 후보가 된다', () => {
  const state = S.create();
  take(state, HERB_ASK);
  take(state, HUNT_ASK);
  assert.equal(S.markReady(state, '네, 완료예요.', isQuestDone, '응').length, 0);
  assert.deepEqual(S.markReady(state, '네, 완료예요.', isQuestDone, '약초 의뢰는 된 거지?').map((q) => q.title), ['약초 모으기']);
});

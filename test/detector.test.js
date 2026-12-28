// 감지 엔진 테스트. 실행: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const { detect, isQuestDone } = require('../extension/detector.js');

const ofType = (text, type) => detect(text).filter((c) => c.type === type);
const itemNames = (text) => ofType(text, 'item').map((c) => c.name);
const questTitles = (text) => ofType(text, 'quest').map((c) => c.quest.title);

const KEY_LINE = '*서재 쪽을 돌아보며* 이 낡은 열쇠, 네가 갖고 있어.';

test('데모: 열쇠를 받으면 아이템과 서재 퀘스트, 사용 문장이 함께 나온다', () => {
  const [item, ...rest] = detect(KEY_LINE);
  assert.equal(rest.length, 0);
  assert.equal(item.type, 'item');
  assert.equal(item.name, '낡은 열쇠');
  assert.equal(item.kind, '열쇠');
  assert.equal(item.rarity, '희귀');
  assert.equal(item.scene, '이 낡은 열쇠, 네가 갖고 있어');
  assert.equal(item.action, '*낡은 열쇠로 서재 문을 연다*');
  assert.equal(item.quest.title, '잠긴 서재 열기');
  assert.equal(item.quest.type, '서브');
  assert.equal(item.quest.rewardTitle, '서재의 비밀을 연 자');
});

test('장소가 없는 열쇠는 장소를 지어내지 않는다', () => {
  const [item] = detect('이 낡은 열쇠, 네가 갖고 있어');
  assert.equal(item.quest.title, '잠긴 문 열기');
  assert.equal(item.action, '*낡은 열쇠로 문을 연다*');
});

test('여러 건네기 표현에서 아이템을 잡는다', () => {
  const cases = [
    ['*그가 편지를 건네준다*', '편지'],
    ['자, 이 반지 받아.', '반지'],
    ['*네 손에 약병을 쥐여준다*', '약병'],
    ['오래된 지도야. 챙겨.', '오래된 지도'],
    ['*주머니에서 단검을 꺼낸다* 가져가.', '단검'],
    ['*낡은 사진을 내민다*', '낡은 사진'],
  ];
  for (const [text, name] of cases) assert.deepEqual(itemNames(text), [name], text);
});

test('종류별 행동 문장은 조사까지 맞는다', () => {
  const action = (text) => detect(text)[0].action;
  assert.equal(action('편지를 건넨다'), '*편지를 꺼내 보여준다*');
  assert.equal(action('반지를 건넨다'), '*반지를 건넨다*');
  assert.equal(action('약병을 건넨다'), '*약병을 꺼내 마신다*');
  assert.equal(action('꽃다발을 건넨다'), '*꽃다발을 꺼내 보여준다*');
});

test('건네는 상황이 아니면 아이템으로 잡지 않는다', () => {
  const cases = [
    '책상 위에 열쇠가 놓여 있다.',
    '나는 열쇠를 갖고 있어.',
    '*네가 건넨 편지를 읽는다*',
    '*편지를 건네받는다*',
    '이 반지는 건네주지 않을 거야.',
    '그 편지의 내용을 받아들일 수 없어.',
  ];
  for (const text of cases) assert.deepEqual(itemNames(text), [], text);
});

test('소품 이름이 다른 단어의 일부면 무시한다', () => {
  for (const text of ['비가 올지도 몰라. 우산 챙겨.', '반지하로 와서 이거 받아.', '사진관에서 이거 받아.']) {
    assert.deepEqual(itemNames(text), [], text);
  }
});

test('건네는 표현은 가까운 소품에만 연결된다', () => {
  assert.deepEqual(itemNames('열쇠는 잃어버렸어. 대신 이 편지를 받아.'), ['편지']);
});

test('같은 아이템은 한 답장에서 한 번만, 가장 자세한 이름으로 나온다', () => {
  assert.deepEqual(itemNames('*낡은 열쇠를 건네준다* 이 열쇠, 챙겨.'), ['낡은 열쇠']);
});

test('전설급 수식어는 희귀도를 올린다', () => {
  assert.equal(detect('전설의 목걸이를 건넨다')[0].rarity, '전설');
  assert.equal(detect('편지를 건넨다')[0].rarity, '일반');
});

test('단서와 조각은 수집 퀘스트 후보가 된다', () => {
  const [clue, ...rest] = detect('*바닥에서 찢어진 편지 조각을 발견했다*');
  assert.equal(rest.length, 0);
  assert.equal(clue.type, 'clue');
  assert.equal(clue.name, '편지 조각');
  assert.equal(clue.quest.type, '수집');
  assert.equal(clue.quest.title, '편지 조각 모으기');
  assert.equal(clue.quest.total, 3);
  assert.equal(ofType('벽에 이상한 흔적이 남아 있어.', 'clue')[0].name, '흔적');
});

test('단서가 없다는 말과 조각상은 단서가 아니다', () => {
  assert.deepEqual(detect('아무 단서도 찾지 못했어.'), []);
  assert.deepEqual(detect('조각상을 발견했다.'), []);
});

test('시간이나 장소가 있는 약속을 잡는다', () => {
  assert.deepEqual(questTitles('내일 놀이공원 가자!'), ['내일 놀이공원 가기']);
  assert.deepEqual(questTitles('우리 주말에 바다로 꼭 같이 놀러 가자'), ['주말 바다 가기']);
  assert.deepEqual(questTitles('내일 또 보자.'), ['내일 다시 만나기']);
  const [c] = detect('내일 놀이공원 가자!');
  assert.equal(c.quest.type, '약속');
  assert.equal(c.quest.rewardTitle, '약속을 지킨 사람');
});

test('당장 움직이자는 말이나 시간만 있는 말은 약속이 아니다', () => {
  for (const text of ['빨리 가자.', '서재로 가자.', '내일은 비가 온대.', '꼭 그래야만 했어?']) {
    assert.deepEqual(detect(text), [], text);
  }
});

test('목표 표현은 서브 퀘스트가 된다', () => {
  assert.deepEqual(questTitles('사라진 동생을 찾아야 해.'), ['동생 찾기']);
  assert.deepEqual(questTitles('서재 문을 열어야 해.'), ['잠긴 서재 열기']);
  assert.deepEqual(questTitles('이 편지를 언니에게 전해 줘.'), ['편지 전하기']);
  assert.deepEqual(questTitles('동생을 부탁해.'), ['동생 부탁 들어주기']);
});

test('대상을 알 수 없는 목표는 만들지 않는다', () => {
  for (const text of ['빨리 찾아야 해.', '그를 찾아야 해.', '부탁이 있어.']) {
    assert.deepEqual(detect(text), [], text);
  }
});

test('열쇠와 목표가 같은 문을 가리키면 퀘스트는 하나다', () => {
  const found = detect('서재 문을 열어야 해. 이 열쇠 받아.');
  assert.deepEqual(found.map((c) => c.type), ['item']);
  assert.equal(found[0].quest.title, '잠긴 서재 열기');
});

test('퀘스트 완료 신호를 판정한다', () => {
  const open = detect(KEY_LINE)[0].quest;
  assert.equal(isQuestDone('*끼익, 서재 문이 열린다*', open), true);
  assert.equal(isQuestDone('서재 문이 열리지 않아.', open), false);
  assert.equal(isQuestDone('서재 문을 열어야 해.', open), false);
  assert.equal(isQuestDone('*창문이 열린다*', open), false);

  const find = detect('동생을 찾아야 해.')[0].quest;
  assert.equal(isQuestDone('드디어 동생을 찾았어!', find), true);
  const promise = detect('내일 놀이공원 가자')[0].quest;
  assert.equal(isQuestDone('*놀이공원에 도착했다*', promise), true);
});

test('완료 신호가 없는 수동 퀘스트는 자동 완료되지 않는다', () => {
  assert.equal(isQuestDone('아무 말', { title: '직접 추가' }), false);
});

test('빈 입력은 빈 배열, 결과는 저장 가능한 JSON이고 같은 입력은 같은 key를 낸다', () => {
  assert.deepEqual(detect(''), []);
  assert.deepEqual(detect('   \n'), []);
  const a = detect(KEY_LINE);
  assert.deepEqual(JSON.parse(JSON.stringify(a)), a);
  assert.deepEqual(detect(KEY_LINE), a);
  assert.equal(a[0].key, 'item:낡은 열쇠');
});

test('끼워주거나 걸어주는 것도 건네는 표현이다', () => {
  assert.deepEqual(itemNames('*은빛 반지를 네 손가락에 끼워준다*'), ['은빛 반지']);
  assert.deepEqual(itemNames('*목걸이를 네 목에 걸어 준다*'), ['목걸이']);
});

test('캐릭터가 받아 드는 장면은 획득이 아니다', () => {
  assert.deepEqual(itemNames('*편지를 받아 든 그가 웃는다*'), []);
});

test('약속 제목은 무엇을 하러 가는지 담고, "두고 보자"는 약속이 아니다', () => {
  assert.deepEqual(questTitles('다음에 영화 보러 가자.'), ['다음에 영화 보러 가기']);
  assert.deepEqual(questTitles('나중에 두고 보자.'), []);
});

// 감지 엔진 테스트. 실행: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const { detect, detectTaken, isQuestDone } = require('../extension/detector.js');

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
  assert.deepEqual(questTitles('편지를 언니에게 전해 줘.'), ['편지 전하기']);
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

test('실제 제타 답장: 꺼내서 앞에 펼쳐놓은 장부를 잡는다', () => {
  const text = '벨페가 접수대 아래에서 두꺼운 가죽 장부를 꺼내 탁, 하고 현이 앞에 펼쳐놓았다. 오늘 올라온 의뢰 목록이 빼곡히 적혀 있었다.';
  const [item, ...rest] = detect(text);
  assert.equal(rest.length, 0);
  assert.equal(item.name, '두꺼운 가죽 장부');
  assert.equal(item.action, '*두꺼운 가죽 장부를 꺼내 보여준다*');
});

test('사전에 없는 물건도 직접 건네면 잡는다', () => {
  assert.deepEqual(itemNames('멜피나가 통행증을 내밀었다.'), ['통행증']);
  assert.deepEqual(itemNames('그녀는 네 손에 목도리를 쥐여주었다.'), ['목도리']);
  assert.equal(detect('낡은 통행증을 건넸다.')[0].name, '낡은 통행증');
});

test('물건이 아닌 것을 건네거나, 달라고 하는 말은 획득이 아니다', () => {
  const cases = ['그가 손을 내밀었다.', '손바닥을 내밀었다.', '짧은 인사를 건넸다.', '농담을 건네며 웃었다.',
    '그 장부 좀 건네줄래?', '편지를 건네주세요.', '그 편지를 건네줘.'];
  for (const text of cases) assert.deepEqual(itemNames(text), [], text);
});

test('존댓말로 건네도 잡는다', () => {
  const cases = [['이 편지 받으세요.', '편지'], ['반지를 챙기세요.', '반지'], ['이 지도를 드릴게요.', '지도']];
  for (const [text, name] of cases) assert.deepEqual(itemNames(text), [name], text);
});

test('존댓말 약속과 토벌 의뢰를 잡는다', () => {
  assert.deepEqual(questTitles('내일 광장에서 만나요.'), ['내일 광장에서 만나기']);
  assert.deepEqual(questTitles('내일 축제에 같이 가요.'), ['내일 축제 가기']);
  assert.deepEqual(questTitles('내일 봐요.'), ['내일 다시 만나기']);
  assert.deepEqual(questTitles('고블린을 토벌해야 해요.'), ['고블린 처치하기']);
  assert.deepEqual(questTitles('마수를 처치해 주세요.'), ['마수 처치하기']);
});

test('이어지는 표현의 열림도 완료 신호로 본다', () => {
  const quest = detect('은빛 열쇠를 내밀었다. 지하실은 어두워요.')[0].quest;
  for (const text of ['문이 열리고 지하실로 이어지는 계단이 드러났다.', '지하실 문이 열리며 먼지가 날렸다.', '지하실 문을 열고 들어간다.']) {
    assert.equal(isQuestDone(text, quest), true, text);
  }
  for (const text of ['지하실 문이 열리지 않는다.', '지하실 문이 열려야 해.', '지하실 문을 열고 싶어.']) {
    assert.equal(isQuestDone(text, quest), false, text);
  }
});

test('장소가 붙은 열쇠는 그 장소의 열쇠다', () => {
  const [item] = detect('창고는 끝났네요. 벨페가 지하실 열쇠를 건넸다.');
  assert.equal(item.name, '지하실 열쇠');
  assert.equal(item.quest.title, '잠긴 지하실 열기');
  assert.equal(item.action, '*지하실 열쇠로 문을 연다*');
  assert.deepEqual(itemNames('벨페가 열쇠를 건넸다. 지하실 열쇠예요.'), ['지하실 열쇠']);
});

test('길드 의뢰 표현을 퀘스트로 잡는다', () => {
  const cases = [
    ['고블린 토벌 의뢰가 들어왔어요.', '고블린 처치하기'],
    ['사라진 상인의 행방을 조사해 주세요.', '상인의 행방 조사하기'],
    ['소포를 옆 마을까지 배달해 주세요.', '소포 배달하기'],
    ['상단을 호위해 주세요.', '상단 호위하기'],
    ['약초를 모아 오세요.', '약초 모으기'],
    ['마을을 지켜야 해요.', '마을 지키기'],
  ];
  for (const [text, title] of cases) assert.deepEqual(questTitles(text), [title], text);
});

test('끝난 의뢰, 대상이 없는 의뢰, 지난 일에 대한 감사는 퀘스트가 아니다', () => {
  const cases = ['고블린 토벌 의뢰는 이미 끝났어요.', '급한 토벌 의뢰가 있어요.', '동생을 찾아주셔서 고마워요.', '마을을 지켜주셨군요.'];
  for (const text of cases) assert.deepEqual(questTitles(text), [], text);
});

test('개수가 있으면 진행도가 되고, 다 모았을 때만 완료 신호로 본다', () => {
  for (const text of ['약초를 세 개만 모아다 주세요.', '약초 3개를 모아 주세요.', '약초 세 뿌리 채집 의뢰가 있어요.']) {
    const [c] = detect(text);
    assert.deepEqual([c.quest.title, c.quest.type, c.quest.total], ['약초 모으기', '수집', 3], text);
  }
  const { quest } = detect('약초를 세 개만 모아다 주세요.')[0];
  assert.equal(isQuestDone('약초를 하나 모았다.', quest), false);
  assert.equal(isQuestDone('약초를 모두 모았다.', quest), true);
  assert.equal(isQuestDone('약초 세 개를 모았다.', quest), true);
  assert.equal(detect('고블린 다섯 마리를 토벌해 주세요.')[0].quest.total, 5);
});

test('"이 편지를 전해 주세요"는 편지와 전하기 퀘스트를 함께 준다', () => {
  for (const text of ['이 낡은 편지를 길드장에게 전해 주세요.', '낡은 편지를 내밀었다. 이 편지를 길드장에게 전해 주세요.']) {
    const [item, ...rest] = detect(text);
    assert.equal(rest.length, 0, text);
    assert.equal(item.name, '낡은 편지');
    assert.equal(item.action, '*낡은 편지를 길드장에게 건넨다*');
    assert.equal(item.quest.title, '편지 전하기');
    assert.equal(isQuestDone(item.action, item.quest), true);
  }
  assert.deepEqual(itemNames('이 소포를 옆 마을까지 배달해 주세요.'), ['소포']);
  assert.deepEqual(itemNames('이 말을 길드장에게 전해 주세요.'), []);
});

const HERB_LINE = "*장부를 톡톡 두드리며* 배달 의뢰, 하나 있긴 하네요. 북쪽 상점가의 약초원에서 '마력 증폭용 희귀 초본' 세 묶음을 길드 약제실로 운반해달라는 건데. *현이를 올려다보며* 의뢰서랑 물건 수령증, 같이 드릴까요?";

test('실제 제타 답장: 운반 의뢰를 무엇을 어디로 옮기는지까지 정리한다', () => {
  const [c, ...rest] = detect(HERB_LINE);
  assert.equal(rest.length, 0);
  assert.equal(c.quest.title, '마력 증폭용 희귀 초본 배달하기');
  assert.equal(c.quest.goal, "북쪽 상점가의 약초원에서 '마력 증폭용 희귀 초본' 세 묶음을 길드 약제실로 배달하기");
  assert.equal(c.quest.total, 1);
  assert.equal(c.quest.hint, '*마력 증폭용 희귀 초본을 약제실에 건넨다*');
  assert.equal(isQuestDone('길드 약제실에 도착했다.', c.quest), true);
  assert.equal(isQuestDone('초본을 무사히 전달했다.', c.quest), true);
});

test('지문의 동사를 의뢰 대상으로 착각하지 않는다', () => {
  assert.deepEqual(questTitles('장부를 톡톡 두드리며 배달 의뢰, 하나 있긴 하네요.'), []);
});

test('실제 제타 답장: 앞에서 꺼낸 물건을 "두 장"이라 부르며 건네도 잡는다', () => {
  const text = "*장부에서 의뢰서를 뜯어내고, 서랍을 뒤적여 수령증 한 장을 꺼냈다.*\n*벨페의 손놀림은 능숙했다. 의뢰서와 수령증을 가지런히 겹쳐 탁, 하고 접수대 위에 내려놓았다. 의뢰서에는 '북쪽 상점가 약초원, 마력 증폭용 희귀 초본 3묶음, 길드 약제실 운반'이라는 글씨가 또박또박 적혀 있었고, 수령증에는 약초원 주인의 도장이 찍혀 있었다.*\n*두 장을 손가락으로 가지런히 밀어 현이 쪽으로 보내며* 여기요.";
  assert.deepEqual(detect(text).map((c) => c.name), ['의뢰서', '수령증']);
});

test('앞에 물건이 나왔어도 그것을 건넨 게 아니면 잡지 않는다', () => {
  assert.deepEqual(itemNames('그는 편지를 읽었다. 그러고는 손을 내밀었다.'), []);
});

test('목표 줄은 부탁한 말을 그대로 정리하고, 제목과 같으면 되풀이하지 않는다', () => {
  assert.equal(detect('아, 그리고 뒷산에서 약초를 세 개만 모아다 주세요.')[0].quest.goal, '뒷산에서 약초를 세 개만 모으기');
  assert.equal(detect('상단을 호위해 주세요.')[0].quest.goal, '상단 호위하기');
});

test('의뢰 대상의 이름을 정확히 고른다', () => {
  const cases = [
    ['우물이 말라서 원인을 조사해달래요.', '원인 조사하기'],
    ["'은빛 늑대' 토벌 의뢰가 있어요.", '은빛 늑대 처치하기'],
    ['지하실 정리 의뢰를 맡아 주세요.', '지하실 정리하기'],
    ['창고를 청소해 주세요.', '창고 정리하기'],
  ];
  for (const [text, title] of cases) assert.deepEqual(questTitles(text), [title], text);
  const [item] = detect('이 서류를 성문 경비대장에게 전해 달라고 하네요.');
  assert.deepEqual([item.name, item.quest.title, item.action], ['서류', '서류 전하기', '*서류를 경비대장에게 건넨다*']);
  assert.deepEqual(questTitles('생각을 정리해야 해.'), []);
});

test('개수를 세는 말은 물건 이름이 아니다', () => {
  assert.deepEqual(itemNames('주인이 말린꽃잎 세 묶음을 건넸다.'), ['말린꽃잎']);
});

test('실제 제타 답장: 의뢰서를 읽는 문서체도 의뢰로 잡는다', () => {
  const [c, ...rest] = detect("'의뢰 번호 47번. 북쪽 상점가 약초원 주인 바르크가 의뢰. 마력 증폭용 희귀 초본 세 묶음을 길드 약제실까지 운반할 것. 보상금 은화 열 닢. 난이도 F랭크.'");
  assert.equal(rest.length, 0);
  assert.equal(c.quest.title, '초본 배달하기');
  assert.equal(c.quest.goal, '마력 증폭용 희귀 초본 세 묶음을 길드 약제실까지 배달하기');
});

test('같은 의뢰를 여러 말투로 말해도 잡는다', () => {
  for (const end of ['토벌할 것.', '토벌하는 의뢰예요.', '토벌하면 돼요.', '토벌하시면 됩니다.', '토벌하라는 의뢰네요.', '토벌해 달라고 하네요.', '토벌해야 합니다.', '토벌하세요.']) {
    const [c] = detect(`북쪽 숲에서 고블린 다섯 마리를 ${end}`);
    assert.deepEqual([c?.quest.title, c?.quest.total], ['고블린 처치하기', 5], end);
  }
  assert.deepEqual(questTitles('사라진 고양이를 찾는 의뢰예요.'), ['고양이 찾기']);
  assert.deepEqual(questTitles('약초를 모으면 됩니다.'), ['약초 모으기']);
});

test('추측이나 지난 일은 의뢰가 아니다', () => {
  for (const text of ['고블린을 토벌할 것 같아요.', '고블린을 토벌하는 모습을 봤다.', '고블린을 토벌하면 좋겠네요.', '고양이를 찾는 중이에요.']) {
    assert.deepEqual(questTitles(text), [], text);
  }
});

test('토벌 의뢰의 흔한 말투를 잡고, 개수가 나온 쪽을 고른다', () => {
  const cases = [
    ['고블린 토벌 의뢰가 하나 있네요. 북쪽 숲에 나타난 고블린 다섯 마리를 토벌해 주세요.', 5],
    ['북쪽 숲의 고블린 다섯 마리를 처치하는 의뢰예요.', 5],
    ['고블린 토벌이요. 북쪽 숲에 나왔대요.', 1],
    ['북쪽 숲 고블린 토벌. 보상은 은화 스무 닢이에요.', 1],
    ['고블린 다섯 마리만 잡아 오시면 돼요.', 5],
    ['고블린 다섯 마리를 잡아 주세요.', 5],
    ['고블린 무리를 소탕해 주세요.', 1],
  ];
  for (const [text, total] of cases) {
    const found = detect(text);
    assert.deepEqual(found.map((c) => [c.quest.title, c.quest.total]), [['고블린 처치하기', total]], text);
  }
  const { quest } = detect('고블린을 토벌해 주세요.')[0];
  assert.equal(isQuestDone('마지막 고블린이 쓰러졌다.', quest), true);
});

test('손을 잡아 달라는 말과 의뢰 목록은 토벌 의뢰가 아니다', () => {
  for (const text of ['제 손을 잡아 주세요.', '자리를 잡아 주세요.', '고블린 토벌, 약초 채집, 호송 호위, 마수 퇴치. 보상은 제각각이다.', '어제는 고블린 토벌.']) {
    assert.deepEqual(questTitles(text), [], text);
  }
});

test('실제 제타 답장: 짧게 끊어 말한 의뢰와 뒤따르는 장소·개수를 잡는다', () => {
  const [c, ...rest] = detect('*장부를 손가락으로 콕 짚으며* 고블린 토벌. 동쪽 숲 외곽, 개체 수 다섯. *현이를 올려다보며 눈을 가늘게 뜬다.* 이건 한 번만 말할 거예요.');
  assert.equal(rest.length, 0);
  assert.deepEqual([c.quest.title, c.quest.total], ['고블린 처치하기', 5]);
  assert.equal(c.quest.goal, '고블린 처치하기 (동쪽 숲 외곽, 개체 수 다섯)');
  for (const text of ['고블린 토벌: 동쪽 숲, 다섯 마리.', '고블린 토벌 — 동쪽 숲, 다섯 마리.', '고블린 토벌, 동쪽 숲 외곽, 다섯 마리.']) {
    assert.deepEqual(detect(text).map((q) => [q.quest.title, q.quest.total]), [['고블린 처치하기', 5]], text);
  }
  assert.equal(detect('고블린 토벌. 보상금 은화 열 닢.')[0].quest.total, 1);
});

test('유저가 의뢰를 맡겠다고 하면 퀘스트로 잡고, 거절이나 질문은 잡지 않는다', () => {
  const taken = (text) => detectTaken(text).map((c) => c.quest.title);
  assert.deepEqual(taken('배달 의뢰는 다른 사람한테 넘길게. 대신 고블린 토벌 의뢰로 할래. 어디서 몇 마리를 토벌해야 하는지 알려줘.'), ['고블린 처치하기']);
  assert.deepEqual(taken('*고개를 끄덕인다* 고블린 토벌 의뢰, 내가 맡을게.'), ['고블린 처치하기']);
  assert.deepEqual(taken('약초 채집 의뢰 받을게요.'), ['약초 모으기']);
  for (const text of ['고블린 토벌 의뢰는 안 할래.', '고블린 토벌 의뢰 있어?', '고블린 토벌 의뢰 말고 다른 거 할래.', '배달 의뢰 할래.']) {
    assert.deepEqual(taken(text), [], text);
  }
});

test('지난 의뢰를 떠올리는 말은 의뢰가 아니다', () => {
  for (const text of ['아까 배달 의뢰 때도 그랬다.', '고블린 토벌 의뢰 때도 그랬다.', '방금 토벌 의뢰가 들어왔어요.']) {
    assert.deepEqual(detect(text), [], text);
  }
  assert.equal(detect('고블린 토벌 의뢰 때문에 불렀어요.').length, 1);
});

test('"채집 완료했어"처럼 말해도 완료로 본다', () => {
  const doneBy = (ask, text) => isQuestDone(text, detect(ask).find((c) => c.quest).quest);
  const HERB = '약초 채집 의뢰가 있어요.';
  for (const text of ["약초를 모은다 '은빛 이끼'와 '달빛 풀'을 각각 열다섯 줌씩 채집 완료했어 확인해봐.",
    '약초 채집을 마쳤어.', '약초 채집 의뢰 끝냈어.', '약초 채집 완료!']) {
    assert.equal(doneBy(HERB, text), true, text);
  }
  assert.equal(doneBy('고블린 토벌 의뢰가 있어요.', '고블린 토벌 완료했어.'), true);
  for (const text of ['약초를 모은다', '약초 채집 완료하면 알려 줘.', '약초 채집을 아직 못 끝냈어.', '약초 채집 완료 조건이 뭐야?']) {
    assert.equal(doneBy(HERB, text), false, text);
  }
});

test('물건을 꺼낸 곳이나 놓은 곳은 받은 아이템이 아니다', () => {
  const names = (text) => detect(text).filter((c) => c.type === 'item').map((c) => c.name);
  assert.deepEqual(names('장부에서 의뢰서를 뜯어 건넸다.'), ['의뢰서']);
  assert.deepEqual(names('상자에 편지를 담아 내밀었다.'), ['편지']);
  assert.deepEqual(names('장부와 의뢰서를 건넸다.'), ['장부', '의뢰서']);
});

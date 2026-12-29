// 감지 엔진: detect(text) → 후보[]
//
// DOM도 저장소도 모르는 순수 함수다. 지금은 사전·패턴 기반이고,
// 같은 형태의 후보를 돌려주기만 하면 LLM 추출로 바꿔 끼울 수 있다.
//
// 후보
//   { type: 'item',  key, name, kind, rarity, scene, action, quest? }
//   { type: 'clue',  key, name, scene, quest }   같은 key가 또 나오면 수집 진행도로 센다
//   { type: 'quest', key, scene, quest }
// quest
//   { key, title, type, goal, total, hintKeywords, doneSignals, rewardTitle }
//   doneSignals는 저장할 수 있게 정규식 문자열로 둔다. 전부 나오면 완료 후보다.
const SubQuestDetector = (() => {
  // ── 사전 ──────────────────────────────────────────────
  // action의 {n}은 아이템 이름. 생략하면 "꺼내 보여준다"를 쓴다.
  const ITEMS_BY_GENRE = {
    common: {
      편지: {}, 사진: {}, 일기장: {}, 수첩: {}, 쪽지: {}, 상자: {}, 손수건: {},
      책: {}, 장부: {}, 서류: {}, 계약서: {}, 의뢰서: {}, 수령증: {}, 통행증: {}, 소포: {}, 동전: {}, 금화: {},
      시계: {}, 회중시계: { rarity: '희귀' },
      열쇠: { rarity: '희귀' },
    },
    romance: {
      반지: { rarity: '희귀', action: '{n}를 건넨다' },
      목걸이: { rarity: '희귀' }, 팔찌: {}, 꽃다발: {}, 꽃: {}, 선물: {}, 초콜릿: {},
    },
    mystery: {
      지도: { rarity: '희귀' }, 암호문: { rarity: '희귀' },
      약병: { action: '{n}을 꺼내 마신다' }, 손전등: { action: '{n}을 켠다' },
    },
    fantasy: {
      물약: { rarity: '희귀', action: '{n}을 꺼내 마신다' },
      단검: { rarity: '희귀', action: '{n}을 뽑아 든다' },
      성검: { rarity: '전설', action: '{n}을 뽑아 든다' },
      지팡이: { rarity: '희귀', action: '{n}를 치켜든다' },
      부적: { rarity: '희귀' }, 수정구슬: { rarity: '희귀' }, 마법서: { rarity: '전설' },
    },
  };
  const ITEMS = Object.assign({}, ...Object.values(ITEMS_BY_GENRE));

  const LEGENDARY = ['전설의', '고대의', '고대', '봉인된', '저주받은'];
  const MODIFIERS = [
    ...LEGENDARY, '낡은', '오래된', '두꺼운', '묵직한', '가죽', '작은', '커다란', '녹슨', '찢어진', '빛바랜', '접힌',
    '빛나는', '수상한', '이상한', '신비한', '비밀', '마법의', '붉은', '푸른', '검은', '하얀',
    '은빛', '금빛', '황금', '은', '금',
  ];
  const PLACES = [
    '서재', '다락방', '지하실', '금고', '창고', '온실', '별장', '저택', '감옥', '성문',
    '연구실', '도서관', '음악실', '교실', '옥상', '비밀의 방',
  ];

  // ── 한국어 패턴 ───────────────────────────────────────
  // 긴 단어부터 맞춰야 "회중시계"가 "시계"로 잘리지 않는다.
  const oneOf = (words) => [...words].sort((a, b) => b.length - a.length).join('|');
  const HEAD = '(?<![가-힣])';
  // 단어 뒤가 조사이거나 단어의 끝일 때만 인정한다 (반지하, 사진관, 조각상 제외).
  const TAIL =
    '(?=(?:을|를|이|가|은|는|도|와|과|로|으로|의|만|랑|이랑|하고|에|에서|부터|까지|야|이야|다|이다|예요|이에요|입니다)?(?![가-힣]))';
  const NOUN = oneOf(Object.keys(ITEMS));
  const CLUE = '단서|흔적|조각|기록';

  // "지하실 열쇠"처럼 장소도 이름의 일부로 본다.
  // "장부에서 뜯어", "상자에 담아"는 꺼낸 곳이나 놓은 곳이라 뺀다.
  const itemPattern = (nouns) => new RegExp(
    `${HEAD}((?:(?:${oneOf([...MODIFIERS, ...PLACES])})\\s+){0,2})(${nouns})${TAIL}(?!에서?(?![가-힣]))(?!의?\\s*(?:${CLUE}))(?!\\s*(?:몰라|모르|모른))`, 'g');
  const CLUE_RE = new RegExp(`${HEAD}(?:(${NOUN})의?\\s*)?(${CLUE})${TAIL}`, 'g');
  const PLACE_RE = new RegExp(`${HEAD}(${oneOf(PLACES)})`);

  // 유저에게 건네는 표현. "건넨 편지", "건네받다", "받아들이다"는 제외한다.
  const GIVE_RE = new RegExp([
    '건넨다', '건넸(?!던)', '건네(?!받|지|주지|준(?!다)|줬던|줄래|줘|주세|주시|주겠|주면|면|달라)',
    '쥐[여어]\\s*(?:준다|주며|주었|줬|줄게)', '(?:끼워|걸어)\\s*(?:준다|주며|줬|줄게)', '내민다', '내밀며', '내밀었',
    `${HEAD}받아(?![가-힣]|\\s*(?:든|들))`, `${HEAD}받아(?:줘|요|둬)`,
    '챙겨(?!야|\\s*왔)', '가져가(?!지|던)', `${HEAD}가져(?![가-힣])`,
    `${HEAD}줄게`, '선물이야', '선물할게', '앞에\\s*(?:펼쳐|내려|올려|밀어)\\s*놓(?:았|는다|으며)', '쪽으로\\s*(?:보내|밀어|건네)', '맡길게', '받으(?:세요|시(?!면|고|는|던|려|었)|십시오|렴)', '챙기(?:세요|시|십시오|렴)', '드릴게', '드립니다', '맡아\\s*(?:줘|둬)',
    '(?:네가|니가|너가|당신이|그대가)\\s*(?:갖고|가지고|지니고)\\s*있어',
  ].join('|'));
  // 물건이 직접 오가는 표현. 이때는 사전에 없는 물건도 목적어로 잡는다.
  const HANDOVER_RE = new RegExp('건넨다|건넸(?!던)|건네(?:준다|주었|줬(?!던)|며|드)|내민다|내밀며|내밀었|쥐[여어]\\s*(?:준다|주며|주었|줬)'
    + '|앞에\\s*(?:펼쳐|내려|올려|밀어)\\s*놓(?:았|는다|으며)');
  const OBJECT_RE = new RegExp(`${HEAD}((?:(?:${oneOf(MODIFIERS)})\\s+){0,2})([가-힣]{2,})[을를](?![가-힣])`, 'g');
  const NOT_THING_RE = /^(?:손.*|팔.*|인사|시선|눈길|고개|얼굴|미소|한마디|농담|질문|대답|이야기|위로|조언|제안|도움|마음|사과|악수|축하|칭찬|이름|무언가|그것|이것)$/;
  // 퀘스트 때문에 기다리던 물건이면 "받았다"는 말도 획득으로 본다.
  const RECEIVED_RE = /받았|받는다|받아\s*(?:든|들)|건네받|챙겼|챙긴다/;
  const FOUND_RE = /발견|찾았|찾아냈|보인다|보여|남아|떨어져|주웠|줍는다/;
  const NEGATIVE_RE = /없|못|않/;

  const TIME_RE = /내일|모레|주말|다음\s?주|오늘\s?밤|오늘\s?저녁|이따가?|나중에|언젠가|다음에|크리스마스/;
  const TIME_WORD_RE = /^(?:내일|모레|주말|다음|주|오늘|밤|저녁|아침|점심|이따|나중|언젠가|크리스마스|\d+시)/;
  // [어미, 앞말, 제목에 쓸 동사, 완료 신호]
  const PROMISE_VERBS = [
    [/^(.*)(?:가자|갈래|데려갈게)$|^(?:가요|갈까요|갑시다|가시죠)$/, '가기', '도착|왔다|왔어|왔네|들어섰|들어선다'],
    [/^(.*)(?:만나자|만날래|기다릴게|만나요|만날까요|만납시다|기다릴게요)$/, '만나기', '만났|기다리고 있'],
    [/^(.*)보자$|^(?:봐요|봅시다|뵈어요|봬요)$/, '보기', '봤|보았'],
    [/^(.*)먹자$/, '먹기', '먹었'],
    [/^(.*)하자$/, '하기', '했'],
  ];
  const OPENED = '열렸|열린다|열었|열리(?:고|며|자|더니|면서)|열려(?!야|면)|열고(?!\\s*싶)';
  const DELIVERED = '전했|전달했|건넸|건넨다|건네(?:고|며|자|준다|주었|줬)';
  // "~해야 해", "~해 줘", "~해 주세요". "찾아주셔서 고마워요"처럼 지난 일은 뺀다.
  const ASK = '(?:야|다?줘(?!서)|다?주(?!셔|셨|었|신|며|고)|달[라래])';
  const FETCH = `(?:${ASK}|다?오세요|다?와)`;
  // [부탁하는 말, 제목에 쓸 동사, 완료 신호, 칭호]
  const STEM_RE = /^(?:찾아|열어|전해|구해|모아|지켜|잡아|부탁|[가-힣]{2}해)/;
  // 힌트로 보여 줄 행동. {n}은 "편지를"처럼 조사까지 붙은 대상이다.
  const HINTS = {
    찾기: '{n} 찾아 나선다', 구하기: '{n} 구하러 간다', 모으기: '{n} 모은다', 지키기: '{n} 지킨다',
    호위하기: '{n} 호위한다', 처치하기: '{n} 향해 무기를 든다', 조사하기: '{n} 조사한다', 정리하기: '{n} 정리한다',
  };
  const COUNTABLE_RE = /^(?:모으기|구하기|찾기|처치하기)$/;
  const GOAL_VERBS = [
    [`찾아${ASK}`, '찾기', '찾았|찾아냈|발견했', '끝내 찾아낸 자'],
    [`열어${ASK}`, '열기', OPENED, '닫힌 것을 연 자'],
    [`전해${ASK}`, '전하기', DELIVERED, '마음을 전한 자'],
    [`(?:배달|운반)해${ASK}`, '배달하기', `${DELIVERED}|배달했|운반했|도착`, '믿음직한 배달부'],
    [`구해${FETCH}`, '구하기', '구했|구해냈', '구원자'],
    [`(?:모아|채집해|수집해)${FETCH}`, '모으기', '모았|모였|채집했|수집했', '부지런한 수집가'],
    [`지켜${ASK}`, '지키기', '지켰|지켜냈', '끝까지 지킨 자'],
    [`(?:호위|호송)해${ASK}`, '호위하기', '호위했|호송했|지켜냈|도착', '든든한 호위'],
    [`(?:토벌|처치|퇴치|소탕|사냥)해${ASK}|잡아${FETCH}`, '처치하기', '토벌했|처치했|퇴치했|소탕했|사냥했|쓰러뜨렸|쓰러졌|쓰러진다|물리쳤', '위협을 물리친 자'],
    [`(?:조사|수색)해${ASK}`, '조사하기', '조사했|알아냈|밝혀냈|밝혀졌|찾았|찾아냈', '진실에 다가선 자'],
    [`(?:정리|청소)해${ASK}`, '정리하기', '정리했|청소했|치웠|깨끗', '말끔한 일꾼'],
    ['부탁(?:해|할게|드려|드립니다)', '부탁 들어주기', '고마워|고맙', '부탁을 들어준 사람'],
  ].map(([pattern, ...rest]) => [new RegExp(`^${pattern}`), ...rest]);
  // "고블린 토벌 의뢰가 들어왔어요"
  const COMMISSION_RE = /([가-힣_]+)\s+(토벌|처치|퇴치|소탕|사냥|조사|수색|배달|운반|호위|호송|채집|수집|정리|청소)\s*의뢰/;
  // "고블린 토벌이요", 보상 얘기와 함께 나온 "고블린 토벌."
  const JOB_RE = /([가-힣_]+)\s+(토벌|처치|퇴치|소탕|사냥|조사|수색|배달|운반|호위|호송|채집|수집)(이요|이에요|입니다|이네요)?[\s'’)]*$/;
  const COMMISSION_OVER_RE = /끝났|끝난|끝냈|마쳤|완료|취소|거절|실패|없|의뢰\s*때(?!문)/;
  const NOT_TARGET_RE = /(?:한|운|른|던|는|온|며|면서|어서|아서|더니|지만|는데|네요|어요)$|^(?:아까|방금|어제|저번|지난번|예전|그때|그|지금|혹시|다음|이번|첫|오늘|새|길드|긴급|특별|단순)$/;
  const NUMBERS = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10 };
  const COUNT = `(?<![가-힣\\d])((${oneOf(Object.keys(NUMBERS))}|[1-9]\\d?)\\s*(?:개|마리|송이|장|병|뿌리|포기|자루|권|닢|가지|묶음|다발))(?:만|정도|쯤|씩)?[을를]?(?![가-힣])`;
  const COUNT_RE = new RegExp(COUNT);
  // "개체 수 다섯"처럼 단위 없이 말한 개수
  const TALLY = { ...NUMBERS, 하나: 1, 둘: 2, 셋: 3, 넷: 4 };
  const TALLY_RE = new RegExp(`(?:개체\\s*수|마릿수|수량|총)[는은]?\\s*((${oneOf(Object.keys(TALLY))}|[1-9]\\d?))`);
  // 유저가 의뢰를 맡겠다고 하는 말
  const TAKE_RE = /의뢰.*(?:할래|할게|하겠|맡을게|맡겠|받을게|받겠|수락)/;
  const REFUSE_RE = /(?:^|\s)(?:안|못)\s|말고|취소|거절|넘길|넘기/;
  // 앞에서 말한 물건을 다시 가리키는 말: "두 장을", "이걸"
  const POINTING_RE = new RegExp(`${COUNT}|${HEAD}[이그](?:거|걸|것)`);
  const INTERJECTION_RE = /^(?:(?:아|음|어|자|저|저기|그리고|그럼|그런데|근데|혹시)[,\s]+)+/;
  // 전해 달라고 해도 물건은 아닌 것
  const MESSAGE_RE = /^(?:말|말씀|소식|안부|뜻|진심|감사|부탁)$/;
  const FILLER_RE = /^(?:꼭|같이|함께|또|다시|우리|놀러|둘이|둘이서|한번|반드시|빨리|어서|좀|먼저|제발|약속해|[가-힣]+(?:에게|한테|께))$/;
  const PRONOUN_RE = /^(?:나|너|저|그|그녀|이것|그것|저것|이거|그거|이걸|그걸|우리|뭔가|무언가)$/;

  const escapeRe = (word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  // "운반할 것", "토벌하는 의뢰예요", "찾으면 돼요"를 모두 "~해야"로 바꿔 한 가지 모양으로 다룬다.
  const TASK = '(?:의뢰|일이|일입|임무|퀘스트)';
  const DO_RE = new RegExp('(토벌|처치|퇴치|소탕|사냥|배달|운반|호위|호송|채집|수집|조사|수색|정리|청소)'
    + `(?:할\\s*것(?=[\\s'’)]*$)|(?:하는|하라는)\\s*(?=${TASK})|하(?:시)?면\\s*(?=돼|됩|되)|하세요|하십시오|하셔야)`, 'g');
  const VERB_RES = [
    [/찾(?:을\s*것(?=[\s'’)]*$)|(?:는|으라는)\s*(?=의뢰|일이|일입|임무)|으(?:시)?면\s*(?=돼|됩|되)|으세요)/g, '찾아야 '],
    [/모(?:을\s*것(?=[\s'’)]*$)|으(?:는|라는)\s*(?=의뢰|일이|일입|임무)|으(?:시)?면\s*(?=돼|됩|되)|으세요)/g, '모아야 '],
    [/전(?:할\s*것(?=[\s'’)]*$)|하(?:는|라는)\s*(?=의뢰|일이|일입|임무)|하(?:시)?면\s*(?=돼|됩|되))/g, '전해야 '],
    [/구(?:할\s*것(?=[\s'’)]*$)|하(?:는|라는)\s*(?=의뢰|일이|일입|임무)|하(?:시)?면\s*(?=돼|됩|되))/g, '구해야 '],
    [/지(?:킬\s*것(?=[\s'’)]*$)|키(?:는|라는)\s*(?=의뢰|일이|일입|임무)|키(?:시)?면\s*(?=돼|됩|되))/g, '지켜야 '],
  ];
  const normalizeAsk = (scene) =>
    VERB_RES.reduce((text, [pattern, ask]) => text.replace(pattern, ask), scene
      .replace(DO_RE, '$1해야 ')
      .replace(/오(?:시)?면\s*(?=돼|됩|되)/g, '오세요 ')
      .replace(/([가-힣])\s*(?:무리|떼)(?=[를을])/g, '$1'));

  // "채집 완료했어", "토벌을 마쳤다"를 모두 "~했"으로 바꿔 완료 신호와 맞춘다.
  const FINISHED_RE = new RegExp('(토벌|처치|퇴치|소탕|사냥|배달|운반|호위|호송|채집|수집|조사|정리|청소)[을를]?\\s*(?:(?:의뢰|임무)[을를]?\\s*)?(?:다\\s*)?'
    + '(?:완료(?:했|됐|되었|(?=\\s*(?:[.!~*\\n]|$)))|마쳤|끝냈|끝났)', 'g');

  // 유저가 일을 끝냈다고 보고하는 말
  const REPORT_RE = /(?:완료|완수)(?:했|됐|되었|된|(?=\s*$))|끝냈|끝났|마쳤|마무리했|해냈|다\s*했|성공했|처리했|해결했|해치웠|잡았|잡아\s*왔|죽였|무찔렀|물리쳤|쓰러[뜨트]렸|(?:모아|구해|캐|찾아|채집해)\s*왔|다\s*(?:모았|구했|캤|찾았)/;
  // 물건을 내보이는 말. 다른 물건일 수 있어 의뢰한 물건의 이름이 함께 나와야 한다.
  const SHOW_RE = /가져\s*왔|가지고\s*왔|갖고\s*왔|들고\s*왔|여기\s*있|여기요|건넨다|건넸|건네며|내민다|내밀|제출|올려놓|내려놓|보여\s*(?:준다|줬)/;
  const NOT_YET_RE = /아직|못|안\s|않|없|다면|으면|하면/;

  // 맡긴 사람이 일을 인정하는 말과, 아직 덜 됐다고 돌려보내는 말
  const APPROVE_RE = new RegExp('잘\\s*(?:하셨|했|해냈|해내셨|해\\s*(?:주셨|줬)|가져오)|수고|고생\\s*(?:했|하셨|많)|완벽|훌륭|대단[하한해]|상태[가도는]?\\s*(?:아주\\s*)?좋|딱\\s*맞'
    + '|좋(?:네|아요|습니다|군)|정확하|제대로|합격|통과|빠르시?네|역시|고마워|고맙|감사|도장|완료|완수'
    + '|확인(?:했(?:습니다|어요?(?![가-힣]))|됐|되었|\\s*끝)|보상|보수|사례금');
  // 보고가 없었어도 의뢰가 끝났다고 못 박는 말. 되묻는 말과 지난 의뢰 이야기는 뺀다.
  const CLOSED_RE = /완료(?:예요|에요|이에요|입니다|네요|됐|되었|했|하셨|\s*처리)|완료['’"”]?\s*도장/;
  const NOT_CLOSED_RE = /아까|지난|저번|이전|완료(?:됐|되었|했|하셨)(?!네)[가-힣]*\s*\?/;
  // 부정어가 들어 있지만 인정하는 말
  const PRAISE_RE = /나쁘지\s*않|(?:문제|이상|손색|흠잡을\s*데|부족함)[은이가도]?\s*없/;
  const REJECT_RE = /부족(?!함[은이]?\s*없|하지\s*않)|모자라(?!지\s*않)|아직\s*(?:안\s*(?:됐|되|끝|모|찼)|못|멀었|남|덜|아니)|가짜|거짓말|다고(?:요)?\s*\?/;

  // ── 도우미 ────────────────────────────────────────────
  // 받침이 있으면 "을", 없으면 "를"
  const objectJosa = (word) => ((word.charCodeAt(word.length - 1) - 0xac00) % 28 > 0 ? '을' : '를');
  const withJosa = (word) => `${word}${objectJosa(word)}`;
  const splitSentences = (text) =>
    text.split(/[.!?~…\n"“”*]+|:\s|\s[—–-]\s/).map((s) => s.trim()).filter(Boolean);
  const splitWords = (sentence) =>
    sentence
      .replace(/(찾아다?|구해다?|모아다?|잡아다?|열어|전해|지켜|(?:토벌|처치|퇴치|소탕|사냥|배달|운반|호위|호송|채집|수집|조사|수색|정리|청소)해)\s+(?=줘|주|달라|달래|오세요|와)/g, '$1')
      .split(/[^가-힣a-zA-Z0-9_]+/).filter(Boolean);
  // ponytail: 형태소 분석 없이 끝 글자만 뗀다. 오탐이 거슬리면 LLM 추출로 교체.
  const stripPlaceJosa = (word) => word.replace(/(?<=.)(?:에서|으로|에|로|을|를)$/, '');

  // index 앞에서 부사·"누구에게"를 건너뛴 첫 단어의 위치
  const objectIndex = (words, index) => {
    let i = index - 1;
    while (i >= 0 && FILLER_RE.test(words[i])) i--;
    return i;
  };

  const makeQuest = (type, title, goal, extra) => ({
    key: `quest:${title}`, title, type, goal, total: 1, ...extra,
  });

  const openQuest = (place) => makeQuest('서브', `잠긴 ${place || '문'} 열기`, `${place ? `${place} ` : ''}문을 열고 안을 확인한다`, {
    hintKeywords: [place || '문', '열쇠', '문을 연다'],
    doneSignals: [place || `${HEAD}문`, `${OPENED}|들어섰|들어선다|들어갔`],
    rewardTitle: `${place || '닫힌 문'}의 비밀을 연 자`,
  });

  const itemQuest = (kind, place) => {
    if (kind === '열쇠') return openQuest(place);
    if (kind === '지도') {
      return makeQuest('서브', '지도가 가리키는 곳 찾기', '지도에 표시된 장소를 찾아간다', {
        hintKeywords: ['지도', '표시', '길'],
        doneSignals: ['지도', '도착|찾았|발견했'],
        rewardTitle: '길을 찾아낸 자',
      });
    }
    return undefined;
  };

  const itemAction = (kind, name, place) => {
    if (kind === '열쇠') return `*${name}로 ${place && !name.includes(place) ? `${place} ` : ''}문을 연다*`;
    const template = ITEMS[kind]?.action || `{n}${objectJosa(kind)} 꺼내 보여준다`;
    return `*${template.replace('{n}', name)}*`;
  };

  const rarityOf = (name, kind) =>
    LEGENDARY.some((word) => name.startsWith(`${word} `)) ? '전설' : ITEMS[kind]?.rarity || '일반';

  // "손을 내밀었다", "인사를 건넸다"
  const givesNoThing = (scene) => {
    const object = scene.slice(0, scene.search(GIVE_RE)).match(/[가-힣]+(?=[을를](?![가-힣]))/g)?.pop();
    return Boolean(object && NOT_THING_RE.test(object));
  };

  // ── 종류별 감지 ───────────────────────────────────────
  const findItems = (sentences, place, wanted) => {
    const itemRe = itemPattern([NOUN, ...wanted.map(escapeRe)].join('|'));
    const mentions = sentences.map((s) => [...s.matchAll(itemRe)].map((m) => ({
      kind: m[2], name: `${m[1]}${m[2]}`.replace(/\s+/g, ' '),
    })));
    const found = new Map();
    sentences.forEach((scene, i) => {
      // "낡은 열쇠야. 받아."처럼 다음 문장에서 건네는 경우도 본다.
      const received = RECEIVED_RE.test(scene) && !NEGATIVE_RE.test(scene) &&
        mentions[i].some((m) => wanted.includes(m.kind));
      const given = received || GIVE_RE.test(scene) ||
        (i + 1 < sentences.length && !mentions[i + 1].length && GIVE_RE.test(sentences[i + 1]) && !givesNoThing(sentences[i + 1]));
      if (!given) return;
      // "두 장을 내 쪽으로 보내며"처럼 가리키기만 하면 바로 앞에서 말한 물건을 찾는다.
      const pointsBack = !mentions[i].length && GIVE_RE.test(scene) && POINTING_RE.test(scene);
      const from = pointsBack ? [i - 1, i - 2, i - 3].find((k) => mentions[k]?.length) ?? i : i;
      for (const { kind } of mentions[from]) {
        if (found.has(kind)) continue;
        // 같은 답장 안에서 가장 자세히 부른 이름을 쓴다.
        const name = mentions.flat().filter((m) => m.kind === kind)
          .reduce((best, m) => (m.name.length > best.length ? m.name : best), kind);
        const itemPlace = PLACES.find((p) => name.includes(p)) || place;
        const quest = itemQuest(kind, itemPlace);
        found.set(kind, {
          type: 'item', key: `item:${name}`, name, kind,
          rarity: rarityOf(name, kind),
          scene: sentences[from], action: itemAction(kind, name, itemPlace), ...(quest && { quest }),
        });
      }
    });
    // 사전에 없는 물건: 건네는 말 바로 앞의 목적어를 본다.
    sentences.forEach((scene, i) => {
      const plain = scene.replace(new RegExp(`[을를]?\\s*${COUNT}`), '를 ');
      const handover = mentions[i].length ? null : plain.match(HANDOVER_RE);
      if (!handover || new RegExp(CLUE).test(scene)) return;
      const object = [...plain.slice(0, handover.index).matchAll(OBJECT_RE)].pop();
      if (!object || NOT_THING_RE.test(object[2])) return;
      const name = `${object[1]}${object[2]}`.replace(/\s+/g, ' ');
      if (!found.has(object[2])) found.set(object[2], { type: 'item', ...describeItem(name), scene });
    });
    return [...found.values()];
  };

  const findClues = (scene) => {
    if (NEGATIVE_RE.test(scene) || !(FOUND_RE.test(scene) || GIVE_RE.test(scene))) return [];
    return [...scene.matchAll(CLUE_RE)].map((m) => {
      const name = m[1] ? `${m[1]} ${m[2]}` : m[2];
      return {
        type: 'clue', key: `clue:${name}`, name, scene,
        quest: makeQuest('수집', `${name} 모으기`, `흩어진 ${name}${objectJosa(name)} 모은다`, {
          total: 3, hintKeywords: [name, '주변을 살핀다'], doneSignals: [], rewardTitle: '단서 수집가',
        }),
      };
    });
  };

  const findPromise = (scene) => {
    if (/두고\s*보자/.test(scene)) return [];
    const words = splitWords(scene);
    const time = (scene.match(TIME_RE) || [''])[0];
    for (let i = 0; i < words.length; i++) {
      for (const [pattern, verb, done] of PROMISE_VERBS) {
        const match = words[i].match(pattern);
        if (!match) continue;
        const attached = match[1] || '';
        let object = FILLER_RE.test(attached) ? '' : attached;
        let what = object && `${object}${verb}`;
        if (!object) {
          const at = objectIndex(words, i);
          // "영화 보러 가자"는 "영화 보러"까지가 목적이다.
          const purpose = at > 0 && /.러$/.test(words[at]) && !TIME_WORD_RE.test(words[at - 1]);
          const word = purpose ? words[at - 1] : words[at];
          if (word && !TIME_WORD_RE.test(word)) {
            object = stripPlaceJosa(word);
            what = `${verb === '만나기' ? word : object} ${purpose ? `${words[at]} ` : ''}${verb}`;
          }
        }
        if (!object && time && /^(?:보기|만나기)$/.test(verb)) what = '다시 만나기';
        // "서재로 가자"처럼 당장 움직이자는 말은 약속이 아니다.
        if (!what || !(time || /약속|꼭/.test(scene))) continue;
        const title = `${time} ${what}`.trim();
        return [makeQuest('약속', title, `약속: ${title}`, {
          hintKeywords: [time, object, '약속'].filter(Boolean),
          doneSignals: object ? [object, done] : [],
          rewardTitle: '약속을 지킨 사람',
        })];
      }
    }
    return [];
  };

  // "이 낡은 편지를 길드장에게 전해 주세요" → 어떤 물건을, 지금 건네는지, 어디에 쓰는지
  const deliveryOf = (words, at, object) => {
    if (NOT_THING_RE.test(object) || MESSAGE_RE.test(object)) return {};
    let first = at;
    while (MODIFIERS.includes(words[first - 1])) first--;
    const receiver = words.find((w) => /.(?:에게|한테|께)$/.test(w));
    const place = words.slice(at + 1).find((w) => /.(?:까지|으로|로)$/.test(w))?.replace(/(?:까지|으로|로)$/, '');
    const source = words.slice(0, at).findLast((w) => /.에서$/.test(w))?.replace(/에서$/, '');
    const target = receiver || (place && `${place}에`);
    return {
      uses: object, place, source,
      destination: receiver?.replace(/(?:에게|한테|께)$/, '') || place,
      useAction: `${target ? `${target} ` : ''}건넨다`,
      given: words[first - 1] === '이' && [...words.slice(first, at), object].join(' '),
    };
  };

  // 부탁한 말에서 동사 앞까지를 그대로 써서 "어디서 무엇을 어디로"가 남게 한다.
  const goalOf = (scene, end, title, action) => {
    const goal = `${scene.slice(0, end).trim().replace(INTERJECTION_RE, '')} ${action}`;
    const same = goal.replace(/[을를]? /g, '') === title.replace(/ /g, '');
    return same || end <= 0 || goal.length > 80 ? title : goal;
  };

  const makeGoal = ([, action, done, rewardTitle], { scene, end, object, owner = '', count, place, source, destination, uses, useAction }) => {
    const title = `${owner}${object} ${action}`;
    const counted = count && COUNTABLE_RE.test(action);
    const target = `${object}${objectJosa(object)}`;
    const hint = useAction ? `${target} ${useAction}` : HINTS[action]?.replace('{n}', target);
    const thing = escapeRe(object.split(' ').pop());
    // 배달은 받는 곳이 함께 나와야 한다. 물건을 받을 때의 "건넸다"와 구분하기 위해서다.
    const delivered = destination && [
      `${destination}[\\s\\S]*(?:${done})|(?:${done})[\\s\\S]*${destination}|${thing}[\\s\\S]*(?:전했|전달했|배달했|운반했)`,
    ];
    return makeQuest(action === '모으기' ? '수집' : '서브', title, goalOf(scene, end, title, action), {
      total: counted ? TALLY[count[2]] || Number(count[2]) : 1,
      hintKeywords: [object, place].filter(Boolean),
      // 긴 이름은 끝 단어로 줄여 부르는 일이 많다. 여러 개를 모을 때는 하나 얻은 것을 완료로 보지 않는다.
      doneSignals: delivered || [thing, done,
        ...(counted ? [`${HEAD}다\\s|모두|전부|마지막|${count[1]}`] : [])],
      // 누군가 맡긴 일이라는 표시. 의뢰서와 묶을 때 쓴다.
      commission: true,
      rewardTitle, ...(hint && { hint: `*${hint}*` }), ...(uses && { uses, useAction, source }),
    });
  };

  // [{ quest, given }]. given은 부탁하면서 함께 건넨 물건의 이름
  // next: 바로 다음 문장. "고블린 토벌. 동쪽 숲 외곽, 개체 수 다섯."처럼 설명이 따라올 수 있다.
  const findGoals = (sentence, text, next = '') => {
    let scene = normalizeAsk(sentence);
    let detail = next.length <= 40 && !/(?:[다요죠네까지래아어며고]|보상.*)$/.test(next) ? next : '';
    // "고블린 토벌, 동쪽 숲, 다섯 마리": 다른 일이 섞이지 않고 개수가 있으면 의뢰 하나다.
    const [head, ...tail] = scene.split(/,\s*/);
    if (tail.length && JOB_RE.test(head) && COUNT_RE.test(tail.join(', ')) && !tail.some((part) => JOB_RE.test(part))) {
      scene = head;
      detail = tail.join(', ');
    }
    const countIn = (part) => part.match(COUNT_RE) || part.match(TALLY_RE);
    const detailCount = countIn(detail);
    const count = countIn(scene) || detailCount;
    const plain = scene
      // 따옴표로 묶은 이름은 한 단어로 다룬다.
      .replace(/['‘]([^'‘’]{2,30})['’]/g, (_, name) => name.trim().replace(/\s+/g, '_'))
      // "약초 세 개만" → "약초를"
      .replace(new RegExp(`[을를]?\\s*${COUNT}`), '를 ');
    const nameOf = (word) => word.replace(/(?<=.)[을를]$/, '').replace(/_/g, ' ');

    const job = scene.includes(',') ? null : plain.match(JOB_RE);
    const commission = plain.match(COMMISSION_RE) || ((job?.[3] || detailCount || /보상|난이도/.test(text) || /^\S+\s+\S+$/.test(plain.trim())) && job);
    if (commission && !COMMISSION_OVER_RE.test(plain) && !NOT_TARGET_RE.test(commission[1])) {
      const verb = GOAL_VERBS.find(([pattern]) => pattern.test(`${commission[2]}해야`));
      const end = scene.search(new RegExp(`${commission[2]}\\s*(?:의뢰|이|입|[\\s'’)]*$)`));
      const quest = makeGoal(verb, { scene, end, object: nameOf(commission[1]).replace(/(?<=.)의$/, ''), count });
      if (job && detail) quest.goal += ` (${detail})`;
      return [{ quest }];
    }

    const words = splitWords(plain);
    return words.flatMap((word, i) => {
      const verb = GOAL_VERBS.find(([pattern]) => pattern.test(word));
      let at = objectIndex(words, i);
      if (!verb || at < 0) return [];
      // "소포를 옆 마을까지 배달해"처럼 목적지가 사이에 끼면 그 앞의 목적어를 찾는다.
      // 전해 줄 때는 "성문 경비대장에게"처럼 받는 사람을 꾸미는 말도 건너뛴다.
      const delivers = /^(?:전하기|배달하기)$/.test(verb[1]);
      if (/.(?:까지|으로|로|에)$/.test(words[at]) || (delivers && !/.[을를]$/.test(words[at]))) {
        const before = words.slice(0, at).findLastIndex((w) => /.[을를]$/.test(w));
        if (before >= 0) at = before;
      }
      const object = words[at] === '마을' ? '마을' : nameOf(words[at]);
      const known = object === '마을' || object in ITEMS || PLACES.includes(object);
      if ((object === words[at] && !known) || PRONOUN_RE.test(object)) return [];
      if (/^(?:생각|마음|감정|상황|머리|자리|중심|균형|기회|날짜|손|팔|손목|팔짱)$/.test(object)) return [];

      const [, action] = verb;
      if (action === '열기') {
        const place = [object, words[at - 1]].find((w) => PLACES.includes(w));
        if (object === '문' || place) return [{ quest: openQuest(place) }];
      }
      const owner = /^(?:조사하기|찾기)$/.test(action) && /.의$/.test(words[at - 1] || '') && !/^(?:나|너|저|그|그녀|우리|당신)의$/.test(words[at - 1])
        ? `${words[at - 1]} ` : '';
      const end = scene.lastIndexOf(word.match(STEM_RE)[0]);
      const { given, ...delivery } = delivers ? deliveryOf(words, at, object) : {};
      return [{ quest: makeGoal(verb, { scene, end, object, owner, count, ...delivery }), given }];
    });
  };

  // 이름이 "낡은 편지"여도 "편지"와 같은 물건으로 본다.
  const isSameThing = (item, thing) => item.name === thing || item.name.endsWith(` ${thing}`) || thing.endsWith(` ${item.name}`);
  const deliverAction = (name, quest) => `*${name}${objectJosa(name)} ${quest.useAction}*`;

  // ── 공개 함수 ─────────────────────────────────────────
  // wanted: 퀘스트에 필요해 기다리는 물건 이름. 사전에 없어도 아이템으로 알아본다.
  function detect(text, wanted = []) {
    const sentences = splitSentences(text);
    const place = (text.match(PLACE_RE) || [])[1];

    const items = findItems(sentences, place, wanted);
    const quests = sentences.flatMap((scene, i) =>
      [...findPromise(scene).map((quest) => ({ quest })), ...findGoals(scene, text, sentences[i + 1])].map((found) => ({ ...found, scene })));

    // 전해 달라는 물건은 그 퀘스트와 한 묶음이다.
    for (const { quest, given, scene } of quests) {
      if (!quest.uses) continue;
      let item = items.find((c) => !c.quest && isSameThing(c, quest.uses));
      if (!item && given) items.push(item = { type: 'item', ...describeItem(given), scene });
      if (item) Object.assign(item, { quest, action: deliverAction(item.name, quest) });
    }

    const candidates = [
      ...items,
      ...sentences.flatMap(findClues),
      ...quests.map(({ quest, scene }) => ({ type: 'quest', key: quest.key, scene, quest })),
    ];

    // 같은 의뢰를 두 번 말하면 개수나 설명이 더 자세한 쪽을 앞세운다.
    const detail = (c) => (c.type === 'quest' ? c.quest.total * 1000 + c.quest.goal.length : 0);
    const best = (c) => candidates.filter((other) => other.key === c.key).reduce((a, b) => (detail(b) > detail(a) ? b : a));

    // 아이템에 딸린 퀘스트와 같은 목표가 따로 또 뜨지 않게 한다.
    const seen = new Set();
    return candidates.filter((c) => {
      if (seen.has(c.key)) return false;
      seen.add(c.key);
      if (c.quest) seen.add(c.quest.key);
      return true;
    }).map((c) => (c.type === 'quest' ? best(c) : c));
  }

  // 유저가 "고블린 토벌 의뢰 맡을게"라고 한 말에서 퀘스트를 찾는다. 캐릭터의 말투와 상관없이 잡힌다.
  function detectTaken(text) {
    return splitSentences(text)
      .filter((scene) => TAKE_RE.test(scene) && COMMISSION_RE.test(scene) && !REFUSE_RE.test(scene))
      .flatMap((scene) => findGoals(scene, scene).map(({ quest }) => ({ type: 'quest', key: quest.key, scene, quest })));
  }

  // 퀘스트 완료 신호가 답장에 모두 나왔는지 본다. 확정은 유저가 한다.
  function isQuestDone(text, quest) {
    const signals = quest.doneSignals || [];
    const said = text.replace(FINISHED_RE, '$1했');
    return signals.length > 0 && signals.every((signal) => new RegExp(signal).test(said));
  }

  // 유저의 말이 이 의뢰를 끝냈다는 보고인지 본다.
  // isOnly: 진행 중인 의뢰가 하나뿐이면 "의뢰 완료했어"처럼 이름을 빼도 그 의뢰로 본다.
  function isReported(said, quest, isOnly) {
    const [thing, done] = quest.uses ? [quest.uses.split(' ').pop()] : quest.doneSignals;
    const named = Boolean(thing) && new RegExp(thing).test(said);
    const reports = splitSentences(said).filter((s) => !NOT_YET_RE.test(s));
    const sameWork = Boolean(done) && reports.some((s) => new RegExp(done).test(s.replace(FINISHED_RE, '$1했')));
    return reports.some((s) => (REPORT_RE.test(s) && (named || sameWork || isOnly)) || (SHOW_RE.test(s) && named));
  }

  // 유저가 보고한 의뢰를 답장이 인정하는지 본다. 배달은 물건을 받아 드는 것도 인정이다.
  function isApproved(text, quest) {
    return splitSentences(text).some((s) => PRAISE_RE.test(s) || !NEGATIVE_RE.test(s) &&
      (APPROVE_RE.test(s) || (Boolean(quest.uses) && s.includes(quest.uses.split(' ').pop()) && RECEIVED_RE.test(s))));
  }
  // 답장이 의뢰를 끝냈다고 못 박는지 본다. 어떤 의뢰인지는 오간 말에 나온 이름으로 가린다.
  function isClosed(text, said, quest, isOnly) {
    const thing = quest.uses ? quest.uses.split(' ').pop() : quest.doneSignals[0];
    if (!isOnly && !(thing && new RegExp(thing).test(`${said}\n${text}`))) return false;
    return (text.match(/[^.!?\n]+[.!?]*/g) || []).some((s) => CLOSED_RE.test(s) && !NOT_CLOSED_RE.test(s) && !NOT_YET_RE.test(s));
  }
  const isRejected = (text) => REJECT_RE.test(text);

  // 유저가 직접 적은 이름으로 아이템을 만든다. 사전에 없으면 '기타'로 둔다.
  function describeItem(name) {
    const kind = Object.keys(ITEMS).sort((a, b) => b.length - a.length).find((k) => name.endsWith(k));
    return {
      key: `item:${name}`, name, kind: kind || '기타', rarity: rarityOf(name, kind),
      action: kind ? itemAction(kind, name) : `*${name}${objectJosa(name)} 꺼내 보여준다*`,
    };
  }

  return { detect, detectTaken, isQuestDone, isReported, isApproved, isClosed, isRejected, describeItem, isSameThing, deliverAction, withJosa };
})();

// 브라우저에서는 전역으로, node 테스트에서는 모듈로 쓴다.
if (typeof module !== 'undefined') module.exports = SubQuestDetector;

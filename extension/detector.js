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
      책: {}, 장부: {}, 서류: {}, 계약서: {}, 의뢰서: {}, 동전: {}, 금화: {},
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
  const ITEM_RE = new RegExp(
    `${HEAD}((?:(?:${oneOf([...MODIFIERS, ...PLACES])})\\s+){0,2})(${NOUN})${TAIL}(?!의?\\s*(?:${CLUE}))(?!\\s*(?:몰라|모르|모른))`, 'g');
  const CLUE_RE = new RegExp(`${HEAD}(?:(${NOUN})의?\\s*)?(${CLUE})${TAIL}`, 'g');
  const PLACE_RE = new RegExp(`${HEAD}(${oneOf(PLACES)})`);

  // 유저에게 건네는 표현. "건넨 편지", "건네받다", "받아들이다"는 제외한다.
  const GIVE_RE = new RegExp([
    '건넨다', '건넸(?!던)', '건네(?!받|지|주지|준(?!다)|줬던|줄래|줘|주세|주시|주겠|달라)',
    '쥐[여어]\\s*(?:준다|주며|주었|줬|줄게)', '(?:끼워|걸어)\\s*(?:준다|주며|줬|줄게)', '내민다', '내밀며', '내밀었',
    `${HEAD}받아(?![가-힣]|\\s*(?:든|들))`, `${HEAD}받아(?:줘|요|둬)`,
    '챙겨(?!야|\\s*왔)', '가져가(?!지|던)', `${HEAD}가져(?![가-힣])`,
    `${HEAD}줄게`, '선물이야', '선물할게', '앞에\\s*(?:펼쳐|내려|올려|밀어)\\s*놓(?:았|는다|으며)', '맡길게', '받으(?:세요|시|십시오|렴)', '챙기(?:세요|시|십시오|렴)', '드릴게', '드립니다', '맡아\\s*(?:줘|둬)',
    '(?:네가|니가|너가|당신이|그대가)\\s*(?:갖고|가지고|지니고)\\s*있어',
  ].join('|'));
  // 물건이 직접 오가는 표현. 이때는 사전에 없는 물건도 목적어로 잡는다.
  const HANDOVER_RE = new RegExp('건넨다|건넸(?!던)|건네(?:준다|주었|줬(?!던)|며|드)|내민다|내밀며|내밀었|쥐[여어]\\s*(?:준다|주며|주었|줬)'
    + '|앞에\\s*(?:펼쳐|내려|올려|밀어)\\s*놓(?:았|는다|으며)');
  const OBJECT_RE = new RegExp(`${HEAD}((?:(?:${oneOf(MODIFIERS)})\\s+){0,2})([가-힣]{2,})[을를](?![가-힣])`, 'g');
  const NOT_THING_RE = /^(?:손.*|팔.*|인사|시선|눈길|고개|얼굴|미소|한마디|농담|질문|대답|이야기|위로|조언|제안|도움|마음|사과|악수|축하|칭찬|이름|무언가|그것|이것)$/;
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
  const GOAL_VERBS = [
    [/^찾아(?:야|줘|주)/, '찾기', '찾았|찾아냈|발견했', '끝내 찾아낸 자'],
    [/^열어(?:야|줘|주)/, '열기', OPENED, '닫힌 것을 연 자'],
    [/^전해(?:야|줘|주)/, '전하기', '전했|건넸|전달했', '마음을 전한 자'],
    [/^구해(?:야|줘|주)/, '구하기', '구했|구해냈', '구원자'],
    [/^지켜(?:야|줘|주)/, '지키기', '지켰|지켜냈', '끝까지 지킨 자'],
    [/^(?:토벌|처치|퇴치)해(?:야|줘|주)/, '처치하기', '토벌했|처치했|퇴치했|쓰러뜨렸|물리쳤', '위협을 물리친 자'],
    [/^부탁(?:해|할게|드려|드립니다)/, '부탁 들어주기', '고마워|고맙', '부탁을 들어준 사람'],
  ];
  const FILLER_RE = /^(?:꼭|같이|함께|또|다시|우리|놀러|둘이|둘이서|한번|반드시|빨리|어서|좀|먼저|제발|약속해|[가-힣]+(?:에게|한테|께))$/;
  const PRONOUN_RE = /^(?:나|너|저|그|그녀|이것|그것|저것|이거|그거|이걸|그걸|우리|뭔가|무언가)$/;

  // ── 도우미 ────────────────────────────────────────────
  // 받침이 있으면 "을", 없으면 "를"
  const objectJosa = (word) => ((word.charCodeAt(word.length - 1) - 0xac00) % 28 > 0 ? '을' : '를');
  const splitSentences = (text) =>
    text.split(/[.!?~…\n"“”*]+/).map((s) => s.trim()).filter(Boolean);
  const splitWords = (sentence) =>
    sentence
      .replace(/(찾아|열어|전해|구해|지켜|토벌해|처치해|퇴치해)\s+(?=줘|주)/g, '$1')
      .split(/[^가-힣a-zA-Z0-9]+/).filter(Boolean);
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
    const template = ITEMS[kind].action || `{n}${objectJosa(kind)} 꺼내 보여준다`;
    return `*${template.replace('{n}', name)}*`;
  };

  const rarityOf = (name, kind) =>
    LEGENDARY.some((word) => name.startsWith(`${word} `)) ? '전설' : ITEMS[kind]?.rarity || '일반';

  // ── 종류별 감지 ───────────────────────────────────────
  const findItems = (sentences, place) => {
    const mentions = sentences.map((s) => [...s.matchAll(ITEM_RE)].map((m) => ({
      kind: m[2], name: `${m[1]}${m[2]}`.replace(/\s+/g, ' '),
    })));
    const found = new Map();
    sentences.forEach((scene, i) => {
      // "낡은 열쇠야. 받아."처럼 다음 문장에서 건네는 경우도 본다.
      const given = GIVE_RE.test(scene) ||
        (i + 1 < sentences.length && !mentions[i + 1].length && GIVE_RE.test(sentences[i + 1]));
      if (!given) return;
      for (const { kind } of mentions[i]) {
        if (found.has(kind)) continue;
        // 같은 답장 안에서 가장 자세히 부른 이름을 쓴다.
        const name = mentions.flat().filter((m) => m.kind === kind)
          .reduce((best, m) => (m.name.length > best.length ? m.name : best), kind);
        const itemPlace = PLACES.find((p) => name.includes(p)) || place;
        const quest = itemQuest(kind, itemPlace);
        found.set(kind, {
          type: 'item', key: `item:${name}`, name, kind,
          rarity: rarityOf(name, kind),
          scene, action: itemAction(kind, name, itemPlace), ...(quest && { quest }),
        });
      }
    });
    // 사전에 없는 물건: 건네는 말 바로 앞의 목적어를 본다.
    sentences.forEach((scene, i) => {
      const handover = mentions[i].length ? null : scene.match(HANDOVER_RE);
      if (!handover || new RegExp(CLUE).test(scene)) return;
      const object = [...scene.slice(0, handover.index).matchAll(OBJECT_RE)].pop();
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

  const findGoals = (scene) => {
    const words = splitWords(scene);
    return words.flatMap((word, i) => {
      const verb = GOAL_VERBS.find(([pattern]) => pattern.test(word));
      const at = objectIndex(words, i);
      if (!verb || at < 0) return [];
      const object = words[at].replace(/(?<=.)[을를]$/, '');
      const known = object in ITEMS || PLACES.includes(object);
      if ((object === words[at] && !known) || PRONOUN_RE.test(object)) return [];

      const [, action, done, rewardTitle] = verb;
      if (action === '열기') {
        const place = [object, words[at - 1]].find((w) => PLACES.includes(w));
        if (object === '문' || place) return [openQuest(place)];
      }
      const title = `${object} ${action}`;
      return [makeQuest('서브', title, title, {
        hintKeywords: [object, action], doneSignals: [object, done], rewardTitle,
      })];
    });
  };

  // ── 공개 함수 ─────────────────────────────────────────
  function detect(text) {
    const sentences = splitSentences(text);
    const place = (text.match(PLACE_RE) || [])[1];

    const candidates = [
      ...findItems(sentences, place),
      ...sentences.flatMap(findClues),
      ...sentences.flatMap((scene) =>
        [...findPromise(scene), ...findGoals(scene)].map((quest) => ({ type: 'quest', key: quest.key, scene, quest }))),
    ];

    // 아이템에 딸린 퀘스트와 같은 목표가 따로 또 뜨지 않게 한다.
    const seen = new Set();
    return candidates.filter((c) => {
      if (seen.has(c.key)) return false;
      seen.add(c.key);
      if (c.quest) seen.add(c.quest.key);
      return true;
    });
  }

  // 퀘스트 완료 신호가 답장에 모두 나왔는지 본다. 확정은 유저가 한다.
  function isQuestDone(text, quest) {
    const signals = quest.doneSignals || [];
    return signals.length > 0 && signals.every((signal) => new RegExp(signal).test(text));
  }

  // 유저가 직접 적은 이름으로 아이템을 만든다. 사전에 없으면 '기타'로 둔다.
  function describeItem(name) {
    const kind = Object.keys(ITEMS).sort((a, b) => b.length - a.length).find((k) => name.endsWith(k));
    return {
      key: `item:${name}`, name, kind: kind || '기타', rarity: rarityOf(name, kind),
      action: kind ? itemAction(kind, name) : `*${name}${objectJosa(name)} 꺼내 보여준다*`,
    };
  }

  return { detect, isQuestDone, describeItem };
})();

// 브라우저에서는 전역으로, node 테스트에서는 모듈로 쓴다.
if (typeof module !== 'undefined') module.exports = SubQuestDetector;

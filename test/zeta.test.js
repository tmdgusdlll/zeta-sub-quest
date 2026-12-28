// 말풍선 위치 판정 테스트. 좌표는 실제 제타 대화방 스크린샷에서 쟀다.
const test = require('node:test');
const assert = require('node:assert/strict');
const { isRightAligned } = require('../extension/zeta.js');

const room = { left: 0, right: 736, width: 736 };

test('오른쪽에 붙은 말풍선만 유저 메시지다', () => {
  assert.equal(isRightAligned({ left: 263, right: 707 }, room), true);
  assert.equal(isRightAligned({ left: 46, right: 552 }, room), false);
});

test('화면 폭을 채우는 지문은 유저 메시지가 아니다', () => {
  assert.equal(isRightAligned({ left: 41, right: 731 }, room), false);
});

test('폭을 거의 채우는 긴 유저 메시지도 유저 메시지다', () => {
  const wide = { left: 0, right: 768, width: 768 };
  assert.equal(isRightAligned({ left: 72, right: 722 }, wide), true);
  assert.equal(isRightAligned({ left: 46, right: 696 }, wide), false);
});

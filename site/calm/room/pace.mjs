// 그림이 버거운 기기에서는 결을 성기게 해서 움직임을 지킨다. 많이 버거우면 곧바로, 조금 버거우면 잠깐 지켜본 뒤에 낮춘다.
// 두 번 낮췄는데도 빠르기가 그대로면 그림 탓이 아니라 기기가 장수를 묶어 둔 것이다(아이폰의 저전력 모드). 그때는 처음 결로 되돌린다.
export class Pace {
  constructor() {
    this.quality = 1;
    this.settled = false;
    this.slow = 0.016;
    this.seen = 0;
    this.last = 0;
    this.same = 0;
  }

  /** 한 장이 걸린 시간을 적는다. 결을 바꿔야 하면 true */
  tick(gap) {
    this.seen += 1;
    if (this.settled || gap > 1.5) return false;
    this.slow += (Math.min(gap, 0.2) - this.slow) * (this.seen > 30 ? 0.025 : 0.07);
    if (!(this.slow > 0.07 || (this.seen > 45 && this.slow > 0.024))) return false;
    this.same = this.last && this.slow > this.last * 0.88 ? this.same + 1 : 0;
    if (this.quality < 0.42 || this.same > 1) {
      this.settled = true;
      if (this.same < 2 || this.slow > 0.05) return false;
      this.quality = 1;
      return true;
    }
    this.last = this.slow;
    this.quality *= this.slow > 0.05 ? 0.62 : 0.8;
    this.slow = 0.016;
    this.seen = 0;
    return true;
  }
}

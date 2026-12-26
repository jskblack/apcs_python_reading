// 難度：id 對應 questions.js 裡每題的 level
const LEVELS = [
  { id: "basic", name: "一般" },
  { id: "hard", name: "困難" },
  { id: "complex", name: "複雜" },
];
// 測驗區多一份模擬測驗：三種難度混合抽題。mix 是每種難度抽幾題，加起來要等於 EXAM.count，不夠的會從其他難度補
const MOCK = { id: "mock", name: "模擬測驗", mix: { basic: 10, hard: 10, complex: 10 } };
// 測驗：每次抽幾題、幾分鐘。題庫不足時，題數和時間會按比例減少
const EXAM = { count: 30, minutes: 90 };
// 照正式時間規則時：開始滿幾分鐘才能提早交卷、結束前幾分鐘起不能提早交卷
const EARLY = { after: 30, before: 10 };
// 參考級分：分數達到左邊的數字，就是右邊的級分
const GRADES = [[90, 5], [70, 4], [50, 3], [30, 2], [0, 1]];
// 練習時每看幾題要輸入一次驗證碼，0 是不用
const GATE = 20;

# Spec: 台灣空軍空戰小遊戲 — V1

國防科技期末報告(第六組 SU-35)第 03 章「戰鬥機遊戲」用。全班掃 QR code,用手機玩。

## Objective
手機瀏覽器 3D 單人空戰遊戲。玩家選一架台灣空軍戰機,從機後第三人稱視角,在 3 分鐘內打完三波敵機,最後一波是 SU-35 Boss。

- 使用者:國防科技課同學與老師,多數用手機,第一次玩,現場同時掃碼。
- 成功:掃碼後 10 秒內開始玩;一般手機維持 30 fps 以上;一場玩完看到結算畫面;可重玩。

## Assumptions
1. 純前端靜態網站,沒有後端、帳號、排行榜。
2. 手機現代瀏覽器(iOS Safari 16+、Android Chrome),支援 WebGL。
3. 部署在 GitHub Pages(HTTPS,iOS 傾斜感測器授權需要 HTTPS)。
4. 3D 模型用程式拼出的低面數機身,不使用外部模型檔。
5. 簡報示範用電腦,所以鍵盤也要能玩。

## 玩法
- **選機**(3 架,數值為遊戲平衡用,不代表真實性能):
  | 機型 | 特色 | 速度 | 轉向 | 血量 | 飛彈 |
  |---|---|---|---|---|---|
  | F-16V 戰隼 | 均衡 | 中 | 中 | 100 | 8 |
  | 幻象 2000-5 | 三角翼、快 | 高 | 中低 | 80 | 8 |
  | F-CK-1 經國號 | 靈活 | 中低 | 高 | 90 | 6 |
- **三波**:第 1 波 3 架、第 2 波 4 架(較快、較會閃)、第 3 波 SU-35 Boss(高血量、發射飛彈)加 2 架護航。
- **武器**:機砲(按住連發,無限)、飛彈(對準後自動鎖定,數量有限)、加力(消耗加力條,自動回復)。
- **敵方武器**:機砲與追蹤飛彈;飛彈有壽命與轉向上限,可靠急轉閃避。HUD 顯示來襲警告。
- **勝負**:三波全滅為勝;血量歸零為敗。結算顯示擊落數、用時、分數、評等,可重玩或換機。
- **SU-35 彩蛋**:Boss 出現時彈出簡報內容的小檔案(蘇愷航空集團設計、4++ 世代、高機動、強雷達、遠程作戰)。

## 畫面
機後追焰鏡頭(延遲跟隨、加力時視野拉寬)、機翼尾跡、飛彈煙跡、火球爆炸、海面、雲、台灣海峽到中央山脈的地形、霧、日光。HUD:準星、鎖定框、畫面外敵機箭頭、雷達、血量、飛彈、速度、高度、波次、分數。

## 操控
- **觸控(預設)**:畫面任意處拖曳 = 浮動搖桿轉向;右下按鈕:機砲、飛彈、加力。
- **傾斜**:設定中開啟,iOS 會跳感測器授權。由 beta/gamma 換成重力向量計算(避開歐拉角在手機立直時的 180 度跳變)。左右 = 右緣比左緣低的角度(asin),以重力為準不需校正;前後 = 螢幕在上下平面的後仰角(atan2,平放時仍連續,往兩邊翻可分辨),上緣往上翻為拉高,以開局握持角度為水平。死區 4 度、26 度滿幅、70 ms 平滑;9 度內的偏移,水平基準以 4 秒時間常數跟上。左下有傾斜指示器與「重設水平」。
- **鍵盤**:方向鍵或 WASD 轉向、空白鍵機砲、F 飛彈、Shift 加力、P 暫停。
- 支援橫放與直放,建議橫放(直放時顯示一次提示)。

## Tech Stack
- 純 HTML + CSS + ES modules,無打包流程。
- three.js 0.187.0,打包成單檔 `js/three.min.js` 隨站台提供(不靠 CDN,教室網路差也能載入)。
- Web Audio 即時合成音效(無音檔)。

## Commands
```
Dev:   python -m http.server 8000 --directory air-combat   (開 http://localhost:8000)
Test:  node --test air-combat/tests
Debug: http://localhost:8000/?debug   (略過選單、可無敵,暴露 window.__game)
```

## Project Structure
```
air-combat/
  index.html        頁面骨架(選單、HUD、結算)
  css/style.css
  js/main.js        進入點、遊戲迴圈、狀態機
  js/logic.js       純邏輯(鎖定判斷、波次、評分、傾斜換算),可用 node 測試
  js/models.js      程式拼出的各機型與 SU-35
  js/world.js       天空、海、地形、雲
  js/entities.js    玩家、敵機 AI、子彈、飛彈
  js/fx.js          尾跡、爆炸、粒子
  js/input.js       觸控、傾斜、鍵盤
  js/hud.js         HUD 與雷達
  js/audio.js       合成音效
  js/three.min.js
  tests/logic.test.mjs
  SPEC.md  README.md
```

## Code Style
ES modules、2 空格縮排、單引號、camelCase;常數集中在檔案頂端;不寫多餘抽象。

```js
export function inLockCone(fwd, toTarget, maxAngleRad) {
  return fwd.angleTo(toTarget) <= maxAngleRad;
}
```

## Testing Strategy
- `logic.js` 的純函式用 `node --test` 做單元測試(鎖定錐判斷、波次推進、評分、傾斜換算)。
- 其餘靠瀏覽器實測:用 `?debug` 驗證載入無錯誤、各機型可開局、三波可進行、勝敗結算、手機尺寸(橫放與直放)排版、FPS。
- `tests/autopilot.js`:在瀏覽器用 `__game.sim()` 快轉,自動駕駛打完整局,檢查三種機型都能過關(平衡調整的依據)。
- 真機項目(傾斜感測器、iOS 授權、實際幀率)無法在開發環境驗證,列為待使用者實測。

## Boundaries
- Always: 手機優先;載入失敗時顯示錯誤訊息;遊戲邏輯與畫面分離。
- Ask first: 新增外部依賴、建立 GitHub repo 或推送、修改簡報檔。
- Never: 收集個資、放外部追蹤腳本、用 CDN 載入關鍵資源、使用不明來源模型。

## Success Criteria
1. 首次載入(含 three.js)gzip 後小於 1 MB。
2. 開啟頁面到可按「出擊」小於 3 秒(一般 4G)。
3. 三種機型都能完整打完三波並看到勝利或失敗結算。
4. 觸控、傾斜、鍵盤三種操控可用(傾斜待真機)。
5. 瀏覽器 console 無錯誤。
6. 自動降畫質後在中階手機維持 30 fps 以上(待真機)。
7. `node --test` 全數通過。

## Out of Scope (Deferred)
- 連線對戰、帳號、排行榜:需要後端,現場網路風險高。
- GTA 級寫實畫質與外部高模:檔案過大。
- 知識問答模式:不在需求內,只留 Boss 彩蛋。
- 熱誘彈(flare)、更多機型(F-5、AT-3)、更多關卡:V2。
- 離線 PWA:V2。

## Open Questions
- 簡報頁是否由我把 QR code 圖插進去?(會修改你的 pptx,先問。)
- ~~專案資料夾放哪裡?~~ 已定:程式碼推到使用者的 GitHub 公開 repo `q7m3`,由 GitHub Pages 提供網址。

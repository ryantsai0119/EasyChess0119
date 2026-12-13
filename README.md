# EasyCube · 3D 魔術方塊解法

這個 GitHub Pages 網址（原 EasyChess／青銅前線）改成 **EasyCube**：用手動上色、拍照或錄影設定方塊狀態，在瀏覽器算出解法，並用 **Three.js 3D 模型**逐步示範。

線上：https://ryantsai0119.github.io/EasyChess0119/

## 功能

- **尺寸**：右側可切換 3×3／4×4（拍照／錄影框線與讀色格數會跟著變）
- **手動**：六面色格上色（中心色鎖定，對齊標準握法）
- **拍照**：開鏡頭擷取或上傳照片，依尺寸抽樣 9／16 格顏色
- **錄影**：錄一段後停在某一幀再讀色
- **3D**：可旋轉縮放；解法可逐步／連續播放
- **解法**：3×3 用 Kociemba（`cubejs`）；4×4 打亂後可反解逐步還原

## 握法

白心朝上、綠心朝自己 → 紅右、橘左、藍後、黃下。

## 本機

需用 HTTP（ES modules + Worker，勿直接雙擊 `file://`）：

```bash
python -m http.server 8765
```

開啟 http://localhost:8765/

## 技術

- `js/cube-state.js` — facelet 狀態與轉面
- `js/cube3d.js` — Three.js 26 小塊與動畫
- `js/solver-worker.js` — cubejs worker
- `js/color-detect.js` — 影像九宮格取色
- `vendor/` — three.js r160、cubejs 1.3.2

## 尺寸

右側「尺寸」可切換 **3×3**／**4×4**。4×4 請先「隨機打亂」再「開始解」（依打亂公式反解逐步還原）。

# Gambit Analyzer (Chrome uzantısı)

chess.com/analysis səhifəsində daşa klik edəndə həmin daşın bütün gedişlərini
Brilliant / Best / Excellent / Good / Inaccuracy / Mistake / Blunder / Miss
kimi qiymətləndirir. Hər iki rəng üçün işləyir (klik etdiyin daşın rəngi hərəkət edən tərəf sayılır).

## Quraşdırma
1. Bu qovluğa iki fayl əlavə et:
   - `chess.js` — chess.js **0.13.4** (qlobal `Chess` verən versiya)
   - `stockfish.js` — Stockfish-in tək fayllı (single-thread) Web Worker versiyası
     (wasm faylı da varsa, onu eyni qovluğa at; ad fərqlidirsə `offscreen.js`-də `ENGINE_FILE`-ı dəyiş)
2. Chrome-da `chrome://extensions` aç, "Developer mode"-u yandır.
3. "Load unpacked" ilə bu qovluğu seç.
4. chess.com-da analiz lövhəsini (və ya botla oyunu, bitmiş oyunu) aç, daşa klik et.

## Qeydlər
- Aktiv olduğu yerlər: analiz, botla oyun, kitabxana/açılış səhifələri və bitmiş oyunlar. Bitməmiş canlı oyunda söndürülüb.
- Castling/en passant hüquqları DOM-dan oxunmur, təxmini tapılır.
- `content.js`-də `DEPTH` dəyərini artırsan nəticə dəqiqləşir, amma yavaşlayır.
- Brilliant və Miss chess.com-un öz alqoritmindən fərqli ola bilər.

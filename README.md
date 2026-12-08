# SF18/19 Board Assistant (RU)

[English repository (sf18-19-board-assistant)](https://github.com/mamamamamak/sf18-19-board-assistant)

Локальное Chrome MV3-расширение для **Chess.com** и **Lichess** на базе однопоточных WASM-сборок **Stockfish 18** и **Stockfish 19**.

## Возможности (v1.3.0 Full Stable)
- **Новый 3-вкладочный UI (`SF18/19 Cockpit`)** — `Основное` / `Движок` / `Pro-лаб`, пресеты и палитра цвета стрелки
- **Stockfish 18 & 19 WASM** офлайн в offscreen-воркере
- **Chess.com & Lichess** — SVG-оверлей, оценка, автоход, режим пули
- **Хьюманайзер** (`UCI_LimitStrength` + `UCI_Elo`, `MultiPV` вариативность и задержки)
- **Pro-лаб**: 2/3 стрелки, ответ соперника, шкала оценки (Eval Bar), подсветка клеток, стриминг глубины, эндшпиль глубина 14, звук при мате, авто-премув, хоткеи `Alt+X` / `Alt+M`

## Установка
1. Скачай `chess-ext-v1.3.0-full.zip` из [Releases](https://github.com/mamamamamak/sf18-19-board-assistant-ru/releases) (Stockfish 18 и 19 WASM уже внутри).
2. Распакуй, открой `chrome://extensions`, включи **Developer mode**, нажми **Load unpacked** и выбери `chess-ext`.

# SF18/19 Board Assistant (RU)

[English repository (sf18-19-board-assistant)](https://github.com/mamamamamak/sf18-19-board-assistant)

Локальное Chrome MV3-расширение для **Chess.com** и **Lichess** на базе однопоточных WASM-сборок **Stockfish 18** и **Stockfish 19**.

## Возможности
- **Stockfish 18 & 19 WASM** (однопоточные сборки в offscreen-воркере)
- **Chess.com & Lichess** (SVG-оверлей, оценка позиции, выбор цвета стрелки, автоход, режим пули)
- **Humanizer** (`UCI_LimitStrength` + `UCI_Elo`, `MultiPV` вариативность и задержки)
- **Beta Lab (`v1.2.1-beta`)** — `MultiPV` 3 стрелки, вертикальный Eval Bar, подсветка клеток, стриминг глубины, эндшпиль-турбо, звук при мате, авто-премув (бета), хоткеи `Alt+X` / `Alt+M`

## Установка (готовый архив с движками)
1. Перейди в [Releases](https://github.com/mamamamamak/sf18-19-board-assistant-ru/releases) и скачай любой `*-full.zip`:
   - **v1.2.1-beta** (`chess-ext-v1.2.1-beta-full.zip`) — бета с выбором цвета стрелки и Beta Lab
   - **v1.2.1-alpha** (`chess-ext-v1.2.1-alpha-full.zip`) — альфа-версия
   - **v1.2.0** (`chess-ext-v1.2.0-full.zip`) — стабильный UI
   - **v1.1.0** (`chess-ext-v1.1.0-full.zip`) — версия с локальным сайтом `chess-site/`
2. Распакуй архив — `stockfish-18-single.wasm` и `stockfish-19-single.wasm` уже внутри `chess-ext/engine/`.
3. Открой `chrome://extensions`, включи **Developer mode**, нажми **Load unpacked** и выбери папку `chess-ext`.

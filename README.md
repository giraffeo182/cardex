# Cardex

A light, fast Pokémon card dex for the phone. Browse every set or every Pokémon, filter by rarity, sort by price, search every card, and open any card for a big picture and its prices by condition.

Add it to your home screen (Share → Add to Home Screen on iPhone, or Install app on Android) and it opens full screen like an app.

- `index.html`: the page and its styles
- `app.js`: everything it does
- `changelog.json`: Cardex's version history, newest first, shown on its What's new page. Add an entry at the top for every change
- `sw.js`: keeps the app on the phone so it opens instantly and offline

The card data isn't in this branch. It's on the `data` branch (`dex.json` with every card, plus `cond/<set>.json` with prices by condition), rebuilt by `build_dex.py` in PokeSniper and replaced as a single commit each time, so daily prices never grow the repo. Card pictures are TCGplayer's and Pokémon sprites are PokeAPI's.

To try it on a PC: run `python build_dex.py` in PokeSniper (it writes `data/` here), then serve this folder, for example `python -m http.server 8791`, and open http://localhost:8791.

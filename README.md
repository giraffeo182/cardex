# Cardex

A light, fast Pokémon card dex for the phone. Browse every set or every Pokémon, filter by rarity, sort by price, search every card, and open any card for a big picture, photos, its last sales on TCGplayer and eBay, the sales its market price comes from, what sellers are asking, its prices by condition and a graph of its price since 2024. Sets, your collection and its portfolios have a graph of their value too. Any list can be sorted by the biggest gainers and fallers, and watchlists keep an eye on cards you don't own. A copy can be a graded slab, valued at what those sell for. That and eBay's sales come from [PokeInvest](https://www.pokeinvest.io), asked for by the phone with your own free key.

Add it to your home screen (Share → Add to Home Screen on iPhone, or Install app on Android) and it opens full screen like an app.

- `index.html`: the page and its styles
- `app.js`: everything it does
- `search.js`: finds cards from what you'd call them ("grovyle leaf", "art by arita", "pikachu cameo"). `LEXICON` in it has everything it understands, `GROUPS` the ones listed on the Search page
- `holo.js`: a card full screen that leans as the phone's tilted or it's dragged, with its foil drawn over the picture. `foilOf` picks which foil and where, `LOOKS` has how each one looks
- `scan.js`: recognizes a card in a camera picture
- `finish.bin`: what `scan.js` learned from photos: finding a card despite foil and glare, and three small neural networks for reverse holos, ball patterns and 1st Editions (`finish_train.py` and `look_train.py` in PokeSniper make it)
- `more.bin`: more to know some cards by than their picture: BREAK and LEGEND cards, which are sideways, and pale foil cards, by what they look like in photos, and the backs, which aren't any card (`look_train.py` in PokeSniper makes it)
- `labels.bin`: three more, that read a graded card's label: whose it is, the grade and the cert number (`slabs/` in PokeSniper makes it)
- `twins.bin`: the number, set symbol and background of old cards that share a picture, to tell them apart (`twins_index.py` in PokeSniper makes it)
- `words.bin`: two more, that tell a Japanese card from an English one and read the number along the bottom (`words_train.py` in PokeSniper makes it)
- `stamped/un-*.webp` and `stamped/unstamped.json`: patches that take the 1st Edition stamp off TCGplayer's pictures (`unstamp.py` in PokeSniper makes them)
- `signed.bin`: the players' signatures on World Championships cards, and where they are on each (`signatures/` in PokeSniper makes it)
- `changelog.json`: Cardex's version history, newest first, shown on its Changelog page. Add an entry at the top for every change
- `sw.js`: keeps the app on the phone so it opens instantly and offline, and shows the saved card pictures
- `pics.js`: the pictures saved on the phone (cards, set logos, Pokémon, sellers' photos of sold cards), for `app.js` and `sw.js`. The Settings page downloads them, and all the card data, for offline

The card data isn't in this branch. It's on the `data` branch (`dex.json` with every card, `cond/<set>.json` with sales and prices by condition, `hist/<set>.json` with past prices, `moves.json` with what every card was worth a week to a few years ago, `ebay/<set>.json` with what's for sale on eBay of the stamped reverse holos, and sellers' photos of them, and `scan2.bin` with what every card looks like, for the camera, and `stamps/` with the spots that tell a stamped card from the plain one), rebuilt by `build_dex.py` in PokeSniper and replaced as a single commit each time, so daily prices never grow the repo. Card pictures are TCGplayer's, or Scrydex's or TCGdex's for the few it has none of (with the set's logo from `stamped/` drawn onto EX-era reverse holos) and Pokémon sprites are PokeAPI's.

To try it on a PC: run `python build_dex.py` in PokeSniper (it writes `data/` here), then serve this folder, for example `python -m http.server 8791`, and open http://localhost:8791.

Who drew each card and its attacks come from [pokemon-tcg-data](https://github.com/PokemonTCG/pokemon-tcg-data) and [TCGdex](https://tcgdex.dev). Which Pokémon have cameos on which cards comes from [RotomAmiti's Cameo Pokémon Card Database](https://docs.google.com/spreadsheets/d/18nIkOgqQrHZTz0TrH_gL1e1nL1RcHiCmPF5finAjToY), and which cards never came out in English from [Bulbapedia](https://bulbapedia.bulbagarden.net/).

# Serveur de jeu pour agents

Fait tourner le vrai jeu dans un navigateur sans écran et l'expose via une API HTTP locale,
pour que des agents (ou des scripts) puissent jouer, tester et chercher des bugs.

```bash
npm run build && npx vite preview --port 4173 --strictPort &
node tools/agent/server.cjs --port 5101 --seed 11 --main job --job lumberjack --class warrior
```

Le temps est arrêté : `POST /advance {"hours": 6}` le fait avancer. Routes : `GET /state`, `GET /look?x&y&r`,
`GET /sites?type=hut[&x=&y=]`, `GET /help`, `POST /cmd {action,...}`. Les erreurs JavaScript sont renvoyées dans `JS_ERRORS`.

`/look?z=1` montre le sous-sol. `/state` liste aussi les bêtes (`beasts`), les tanières (`dens`) et la mémoire des factions.
Les messages du jeu ne sont livrés qu'une fois (dans `/advance` ou le `/state` suivant). Arrêt : `pkill -f -- "--port 5101"`.

# Serveur de jeu pour agents

Fait tourner le vrai jeu dans un navigateur sans écran et l'expose via une API HTTP locale,
pour que des agents (ou des scripts) puissent jouer, tester et chercher des bugs.

```bash
npm run build && npx vite preview --port 4173 --strictPort &
node tools/agent/server.cjs --port 5101 --seed 11 --main job --job lumberjack --class warrior
```

Le temps est arrêté : `POST /advance {"hours": 6}` le fait avancer. Routes : `GET /state`, `GET /look?x&y&r`,
`GET /sites?type=hut`, `GET /help`, `POST /cmd {action,...}`. Les erreurs JavaScript sont renvoyées dans `JS_ERRORS`.

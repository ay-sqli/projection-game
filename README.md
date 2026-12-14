# Projection

Projection mapping dans une pièce avec un mini-projecteur. Les repères sont posés à la main depuis un téléphone, directement sur le mur, puis l'app s'en sert pour deux choses :

- **Jeu** : un jeu de plateforme 2D dont le terrain est fait des formes posées sur le mur. On joue avec une page « manette » sur le téléphone, une manette PS4 ou le clavier.
- **Vue 3D immersive** : des scènes en anamorphose sur un coin de pièce, calculées pour la place du spectateur. Par exemple un cube qui flotte devant le coin, ou le coin qui s'ouvre sur une salle derrière le mur.

## Utiliser l'app

### Sans PC : le lien GitHub Pages

1. Ouvre **https://ay-sqli.github.io/projection-game/** dans le navigateur du projecteur, et passe en plein écran (touche F ou un clic).
2. Scanne le QR code affiché avec le téléphone. La télécommande s'ouvre dans son navigateur, sans rien installer.

Le téléphone et le projecteur doivent avoir accès à internet. La page du projecteur fait elle-même tourner le serveur de l'app, et les profils de calage sont gardés dans son navigateur. Le téléphone s'y relie en WebRTC grâce au service public de [PeerJS](https://peerjs.com), qui sert seulement à la mise en relation. Deux profils d'exemple (« Essai coin », « Essai jeu ») permettent d'essayer sans rien calibrer.

### Avec le PC, sur le Wi-Fi

```
npm install
npm start
```

Ouvre l'adresse affichée sur l'écran du projecteur (câble HDMI ou navigateur du projecteur), puis scanne le QR code avec le téléphone, qui doit être sur le même Wi-Fi. Dans ce mode, les profils sont enregistrés dans le dossier `profiles/`.

Pour essayer la version sans PC en local, comme sur GitHub Pages : `npm run pages`, puis http://localhost:8080/.

## Caler la projection

1. Sur la télécommande, choisis « Jeu » ou « Vue 3D immersive ».
2. En mode **Calage**, touche « ▢ + Cadre » et glisse ses 4 coins sur un pan de mur. Pour un coin de pièce, pose un cadre sur chaque mur.
3. Pour le jeu, ajoute les formes du terrain avec « + Forme », puis choisis leur matière en mode Jeu.
4. Pour la vue 3D, choisis une scène et touche « Régler mon point de vue » : déplace ton œil sur le plan vu de dessus jusqu'à ce que l'illusion soit juste depuis ta place.

## Organisation du code

- `public/` : le site, publié tel quel sur GitHub Pages.
  - `index.html`, `projector.js` : l'écran du projecteur.
  - `remote.html`, `remote.js` : la télécommande. `manette.html`, `manette.js` : la manette du jeu.
  - `net.js` : la connexion entre les pages (WebSocket avec le PC, WebRTC sans PC).
  - `host/core.js` : la logique du serveur, partagée par le PC et la page du projecteur. `host/solver.js` : le calcul 3D du projecteur.
  - `game/` : le jeu de plateforme. `view/` : la vue 3D immersive.
- `server.js` : le serveur du PC.
- `projector-app/` : l'app Android du projecteur (React Native), qui affiche la page en plein écran.
- `test/` : les tests, à lancer avec `npm test`.

## Crédits

- Sons : Pixabay, voir [public/game/sounds/CREDITS.md](public/game/sounds/CREDITS.md).
- Bibliothèques incluses : voir [public/vendor/LICENSES.md](public/vendor/LICENSES.md).

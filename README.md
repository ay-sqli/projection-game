# Projection

Projection mapping dans une pièce avec un mini-projecteur. Les repères sont posés à la main depuis un téléphone, directement sur le mur, puis l'app s'en sert pour quatre choses :

- **Jeu** : un jeu de plateforme 2D dont le terrain est fait des formes posées sur le mur. On y joue de 1 à 4 joueurs, chacun avec son téléphone (page « manette »), une manette branchée ou le clavier. Le jeu passe par le jour, l'après-midi, la fin de journée et la nuit, chacun avec son ciel, ses couleurs et ses sons.
- **Petits jeux** (23) : lampe torche, tir aux cibles, bille à guider, défense de base, casse-briques, serpent de lumière, quiz des meubles, mémoire lumineuse, guerre des couleurs, tour en équilibre, réaction en chaîne, course autour des meubles, pêche au mur, énigme de la pièce, fenêtre magique, le piégeur (un joueur pose les pièges au viseur, les autres courent) et le combat (contre l'ordinateur ou contre un joueur 2, 30 combattants au choix, les meubles servent d'arène, deux manches pour gagner), et trois autres jeux de combat avec les mêmes personnages : roi de la colline, survie contre des vagues d'ennemis, tournoi jusqu'au champion, éjection (on gagne en sortant l'autre du mur). Deux jeux de table, affichés à plat sur tout l'écran sans suivre les repères : « Dernière carte » (jeu de cartes de couleurs, chacun voit sa main sur son téléphone) et les petits chevaux (plateau en croix, dé lancé depuis le téléphone). Seul, on y joue contre des robots. Joués sur les mêmes formes. À la fin de chaque partie, une fête annonce le gagnant (confettis, feux d'artifice, classement), et son téléphone vibre.
- **Vue 3D immersive** : des scènes en anamorphose sur un coin de pièce, calculées pour la place du spectateur : un cube qui flotte devant le coin, le coin qui s'ouvre sur une salle, un aquarium, une fenêtre sur l'espace, un mur qui tombe brique par brique, la pièce qui se remplit d'eau.
- **Ambiance** : des animations qui suivent les contours des meubles (néon, construction, feu de cheminée, aurore boréale, musique).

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

1. Sur la télécommande, choisis « Jeu », « Petits jeux », « Vue 3D immersive » ou « Ambiance ».
2. En mode **Calage**, touche « ▢ + Cadre » et glisse ses 4 coins sur un pan de mur. Pour un coin de pièce, pose un cadre sur chaque mur.
3. Pour le jeu, ajoute les formes du terrain avec « + Forme », puis choisis leur matière en mode Jeu.
4. Pour la vue 3D, choisis une scène et touche « Régler mon point de vue » : déplace ton œil sur le plan vu de dessus jusqu'à ce que l'illusion soit juste depuis ta place.

**Juste un mur blanc, sans meuble ?** Touche « ▦ Plans » : 40 terrains tout prêts, rangés par thème (nature, glace et feu, constructions, fantaisie, défis, à plusieurs), avec un aperçu de chacun. Le plan choisi projette ses formes telles quelles sur le mur, avec sa matière, son décor, son moment de la journée et sa météo ; il sert au jeu, aux petits jeux et aux ambiances. Chaque plan se joue de bout en bout dans les deux sens, quelle que soit la taille du héros. Un calage fait à la main n'est jamais écrasé : le plan s'ouvre alors dans le profil « Mur blanc ».

## Jouer à plusieurs

- Chaque téléphone qui ouvre la manette, chaque manette branchée au projecteur et le clavier sont des manettes à part.
- Chaque téléphone manette branché devient tout seul un joueur, dans l'ordre d'arrivée (Joueur 1 à 4) : le nombre de joueurs de la partie suit les manettes connectées. La manette affiche son numéro et une bande de sa couleur. Une manette branchée au projecteur rejoint en appuyant sur un bouton. Chaque joueur a sa couleur et son repère (J1 à J4) au-dessus de la tête, et ses propres cœurs ; le score est commun.
- Avant chaque jeu (petits jeux et jeu de plateformes), une explication montre la règle, les boutons et la carte de chaque joueur ; pendant ce temps, chaque manette clignote de la couleur de son joueur avec « Joueur N » en grand. Elle passe seule après quelques secondes, ou tout de suite avec Tir. On ne la revoit pas quand on rejoue au même jeu.
- À l'accueil, la manette choisit le jeu (◀ ▶ puis Tir). En partie, « ☰ Menu » (deux appuis) quitte la partie et revient à l'accueil.
- Un joueur sans cœur est KO jusqu'au niveau suivant. La partie s'arrête quand tous les joueurs sont KO.
- Pour inviter un ami, touche « + Joueur » sur la manette : il scanne le QR code affiché sur ton téléphone.

## Le terrain du jeu

- **Matières** (mode Jeu, touche une forme sur la mini-vue) : herbe, terre, pierre, bois, nuage, eau, et aussi glace (on glisse), trampoline (on rebondit), tapis roulant vers la droite ou la gauche, forme fragile (elle s'effondre peu après qu'on a marché dessus, puis revient) et lave (elle brûle).
- **Passage secret** : « Passage vers… » relie la forme choisie à une autre par une porte magique. La mini-vue montre les passages en pointillés violets.
- Chaque niveau a des **drapeaux de reprise**, et à partir du niveau 2 une **clé** qui ouvre un **coffre**. À partir du niveau 3, un passage secret caché raccourcit parfois le chemin.
- **Boss** : tous les 4 niveaux, en Aventure, un golem garde le coin et frappe les deux murs. On l'abîme en sautant sur ses mains posées, ou en tirant dans son œil.
- **Passage 3D** (activé par défaut) : à la fin d'un niveau, le coin s'ouvre comme dans la vue 3D et les héros sautent dans la salle.

## Règles et météo

- **Règles de la partie** : Aventure (ensemble jusqu'au drapeau), Course au drapeau, Loup touche-touche, Le sol est de la lave, Roi de l'étagère. Dans les modes contre les amis, on ne perd pas de vie : on est assommé quelques instants.
- **Météo** : pluie qui coule le long des formes, neige qui s'entasse sur le dessus des meubles, vent qui pousse les joueurs, ou Auto (une météo par niveau).
- **Maître du jeu** : sur la manette, « 🎭 Maître » fait d'un téléphone le maître du jeu. Il ne joue pas : il voit la carte du niveau et y pose des loups, des aigles, des pics ou des rochers, avec une énergie qui se recharge. Un seul maître du jeu à la fois.

## Petits jeux et ambiances

- Les **petits jeux** se jouent avec la manette. Pour viser (lampe, cibles, défense, casse-briques), on glisse le doigt sur la zone de visée, ou on tourne le téléphone avec « Gyro » (il faut une page en https, donc la version GitHub Pages). La bille se joue avec ◀ ▶ et Saut.
- Les **ambiances** se choisissent dans la télécommande, avec leurs couleurs. Pour le feu de cheminée, touche la forme où il doit brûler. Pour « Musique », « 🎤 Écouter la musique » utilise le micro du téléphone (page en https). Sur l'ordinateur du projecteur, la touche M utilise son micro. Sans micro, un rythme de démonstration fait bouger les contours.

## Réglages

- **⚙ sur la télécommande** (les mêmes pour tous les profils) : un volume par piste (général, musique, bruitages, voix, ambiance) et la musique de fond ; sous-titres de la voix, réduire les flashs, tremblements, temps pour réagir (plus long ou doublé), taille du texte, couleurs pour daltoniens (avec un symbole ● ▲ ■ ◆ par joueur) ; qualité graphique (Auto la baisse si l'image saccade), luminosité, niveau du noir, couleur du mur, marge au bord ; veille des ambiances, temps de jeu par jour, mode nuit. « Rétablir par défaut » ne touche ni aux règles des jeux, ni aux favoris, ni aux records.
- **⚙ sur la manette** (propres à chaque téléphone) : pseudo et couleur, vibration, Tir et Saut inversés, stick à droite, sensibilité du viseur, zone morte du stick.
- **Petits jeux** : « ⚖️ Règles » change les règles du jeu choisi (manches, chrono, vies, robots et leur niveau, deux contre deux, règles maison des cartes, barrages des petits chevaux, thème et nombre de questions du quiz, « Mes questions », durée Courte / Normale / Longue…). Par défaut, chaque jeu garde ses règles d'origine. « 👥 Qui joue ? » change l'ordre des joueurs, retire une manette, bloque les nouvelles arrivées et donne de l'aide à un joueur (plus de vies, de points de vie, une visée plus large). « 🎉 Soirée » enchaîne plusieurs jeux avec un classement qui s'additionne. « ✎ Trier les jeux » met des favoris en tête et masque des jeux. Chaque jeu garde son record et son nombre de parties.
- **Jeu de plateforme**, onglet Partie : difficulté, vies au départ, fin après N niveaux, boss, visée automatique, reprendre au dernier niveau.

## Moments de la journée

Dans la télécommande, en mode Jeu, « Moment de la journée » choisit l'ambiance : Jour, Après-midi, Fin de journée ou Nuit. Avec « Auto », chaque niveau passe au moment suivant. Chaque moment a son ciel (soleil, coucher de soleil ou lune et étoiles), la couleur du terrain et de l'eau, ses lucioles le soir, sa musique et son ambiance sonore (oiseaux, cigales, grillons, hibou).

## Organisation du code

- `public/` : le site, publié tel quel sur GitHub Pages.
  - `theme.css` : la charte graphique « arcade moderne » (couleurs, polices, composants), partagée par toutes les pages. `charte.html` : l'audit UX/UI et la charte, avec ses composants en vrai (https://ay-sqli.github.io/projection-game/charte.html).
  - `index.html`, `projector.js` : l'écran du projecteur.
  - `remote.html`, `remote.js` : la télécommande. `manette.html`, `manette.js` : la manette du jeu.
  - `net.js` : la connexion entre les pages (WebSocket avec le PC, WebRTC sans PC).
  - `host/core.js` : la logique du serveur, partagée par le PC et la page du projecteur. `host/solver.js` : le calcul 3D du projecteur.
  - `game/` : le jeu de plateforme (`weather.js` la météo, `boss.js` le boss, `versus.js` les modes contre les amis, `gm.js` le maître du jeu, `travel.js` le passage vers la salle 3D).
  - `arcade/` : les petits jeux (`arcade/combat/` : les bandes de poses des combattants, découpées par `scripts/decoupe-combattants.py`). `ambiance/` : les ambiances. `view/` : la vue 3D immersive (`scenes.js` : aquarium, espace, mur, inondation).
  - `modes.js` : la liste des petits jeux et des ambiances. `micro.js` : l'écoute du micro. `plans.js` : les plans tout prêts pour un mur blanc.
- `server.js` : le serveur du PC.
- `projector-app/` : l'app Android du projecteur (React Native), qui affiche la page en plein écran.
- `test/` : les tests, à lancer avec `npm test`.

## Crédits

- Sons : Pixabay, voir [public/game/sounds/CREDITS.md](public/game/sounds/CREDITS.md).
- Bibliothèques et polices incluses : voir [public/vendor/LICENSES.md](public/vendor/LICENSES.md).

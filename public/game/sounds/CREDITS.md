# Sons du jeu

Tous les fichiers viennent de Pixabay, sous la licence de contenu Pixabay
(https://pixabay.com/service/license-summary/) : utilisation gratuite, attribution non obligatoire.
Téléchargés le 13 décembre 2026.

| Fichier | Titre sur Pixabay | Auteur |
|---|---|---|
| jump.mp3 | Cartoon jump | freesound_community |
| coin.mp3 | Retro Pickup or Coin Sound 01 | 53439420 |
| stomp.mp3 | Punch 05 | Universfield |
| hurt.mp3 | Retro hurt 2 | Driken5482 |
| shoot.mp3 | Arcade Shot | Universfield |
| splash.mp3 | Water Splash | Universfield |
| oneup.mp3 | Level Up 05 | Universfield |
| win.mp3 | Victory Fanfare | Universfield |
| lose.mp3 | Game Over Arcade | freesound_community |
| music.mp3 | Happy Funny Adventure (Happy Place) | BombinSound |

`sounds.json` associe chaque événement du jeu à son fichier, avec son volume (`vol`),
le début et la fin du passage joué en secondes (`start`, `end`), et pour la musique la fin
de la boucle (`loopEnd`). Pour changer un son, remplace le fichier ou modifie cette liste.
Un événement absent de la liste retombe sur le son synthétisé du jeu.

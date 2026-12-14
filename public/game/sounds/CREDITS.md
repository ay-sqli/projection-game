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
| music_night.mp3 | Stories by the Campfire | DTChords |
| amb_day.mp3 | Morning Birdsong | Creative_Spark |
| amb_afternoon.mp3 | cicadas | freesound_community |
| amb_sunset.mp3 | blackbird-evening | freesound_community |
| amb_night.mp3 | Night cricket ambience | freesound_community |
| owl.mp3 | owl hooting | LazyChillZone |

Les six derniers fichiers ont été téléchargés le 14 décembre 2026. Les ambiances (`amb_*`) ont été
raccourcies, mises au même volume et converties en mono, avec un court fondu au début et à la fin
pour boucler sans clic. La musique du soir sert pour la fin de journée et la nuit.

`sounds.json` associe chaque événement du jeu à son fichier, avec son volume (`vol`),
le début et la fin du passage joué en secondes (`start`, `end`), et pour la musique la fin
de la boucle (`loopEnd`). `lazy` : le fichier n'est chargé que quand le jeu en a besoin
(par exemple l'ambiance de la nuit, seulement quand la nuit arrive). Pour changer un son, remplace le fichier ou modifie cette liste.
Un événement absent de la liste retombe sur le son synthétisé du jeu.

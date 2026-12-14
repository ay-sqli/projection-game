// Mode de connexion des pages. Ce fichier est celui de GitHub Pages (sans PC) : la page du projecteur
// fait tourner le serveur elle-même et les téléphones s'y relient en WebRTC. Avec le PC (npm start),
// le serveur répond à sa place avec { mode: 'server' }.
window.APP_CONFIG = { mode: 'p2p' };

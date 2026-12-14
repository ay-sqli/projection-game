# Projection : app Android du projecteur

Une app React Native (Expo) qui affiche l'écran de projection en plein écran, sans barre
d'onglets ni barre système. Elle cherche toute seule le PC qui fait tourner le serveur
(`npm start` dans le dossier parent) sur le même Wi-Fi, puis charge sa page.

Android 7.0 minimum : c'est le plancher de la version actuelle de React Native.

## Compiler l'APK

```powershell
npm run build:apk
```

L'APK arrive dans `dist\Projection.apk`. Le script compile une copie du projet dans
`%USERPROFILE%\pgb`, parce que les chemins de ce dossier sont trop longs pour l'outil de
compilation C++ du SDK Android sous Windows.

## L'installer sur le projecteur

Deux façons :

- **Clé USB** : copie `Projection.apk` sur une clé, branche-la sur le projecteur, ouvre le
  fichier depuis son gestionnaire de fichiers et autorise l'installation d'applications de
  sources inconnues si Android le demande.
- **Câble ou réseau avec adb** : active le débogage USB dans les options pour les développeurs
  du projecteur, accepte l'autorisation qui s'affiche, puis :

  ```powershell
  adb install -r dist\Projection.apk
  ```

## Utilisation

1. Sur le PC : `npm start` dans le dossier `projection-game`.
2. Sur le projecteur : lance l'app « Projection ». Elle retrouve le PC en quelques secondes
   et retient son adresse pour les fois suivantes.
3. Sur le téléphone : scanne le QR code projeté pour ouvrir la télécommande.

À la télécommande du projecteur :

- **Retour** ouvre un menu : reprendre, recharger, chercher le PC à nouveau, entrer son
  adresse à la main, quitter.
- **Flèches** déplacent le point sélectionné, comme au clavier.

Si le PC n'est pas trouvé automatiquement (réseau différent, pare-feu), entre son adresse à
la main : elle s'affiche dans le terminal du PC au lancement de `npm start`.

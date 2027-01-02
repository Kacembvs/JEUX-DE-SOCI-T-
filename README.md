# Kolonn

Jeu de cartes en ligne de 2 à 15 joueurs, pour Android et iPhone.

- `web/` : le jeu, commun aux deux téléphones (règles, salon en ligne, affichage)
- `android/` et `ios/` : les deux applications qui l'embarquent
- `test/` : essais des règles, du jeu à plusieurs et des relais Internet

Chaque envoi sur `main` construit `Kolonn.apk` et `Kolonn.ipa`, à prendre dans **Releases**.

## Le jeu en ligne

Le téléphone qui crée la partie la fait tourner. Les messages passent par trois relais MQTT publics et gratuits.
Ils voient les prénoms et les cartes visibles. Le chat, les messages privés et les messages vocaux sont chiffrés (ECDH P-256 puis AES-GCM) :
l'hôte donne la clé de la partie à chaque joueur, et les relais ne transportent que du texte illisible.
L'appel audio passe directement d'un téléphone à l'autre (WebRTC), sans relais : certains réseaux mobiles l'empêchent.

Les joueurs récents sont gardés sur chaque téléphone, sans serveur : un message individuel attend chez l'expéditeur
jusqu'à ce que les deux personnes aient le jeu ouvert. Aucune notification n'arrive quand le jeu est fermé.

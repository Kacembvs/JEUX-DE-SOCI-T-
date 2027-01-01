# Kolonn

Jeu de cartes en ligne de 2 à 6 joueurs, pour Android et iPhone.

- `web/` : le jeu, commun aux deux téléphones (règles, salon en ligne, affichage)
- `android/` et `ios/` : les deux applications qui l'embarquent
- `test/` : essais des règles, du jeu à plusieurs et des relais Internet

Chaque envoi sur `main` construit `Kolonn.apk` et `Kolonn.ipa`, à prendre dans **Releases**.

## Le jeu en ligne

Le téléphone qui crée la partie la fait tourner. Les messages passent par trois relais MQTT publics et gratuits.
Ils transportent les prénoms et les cartes visibles, sans chiffrement de bout en bout : n'y mettez rien de privé.

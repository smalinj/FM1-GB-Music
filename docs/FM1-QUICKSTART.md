# FM-1 : enregistrer une boucle et l’exporter

Objectif : **SAVE sur le FM-1 → brancher en USB → cliquer Export**.

Ce guide utilise **GB-1 0.4**, le package de la PR #2. La version 0.4 est construite et testée sur ordinateur, mais **son installation et le dump de pattern doivent encore être validés sur ton FM-1**.

## 1. Installer GB-1 0.4

Sauvegarde d’abord les données de ton FM-1. L’installateur web ne peut pas lire toute la flash ; les patchs et projets du firmware actuel peuvent être perdus.

1. Ferme les autres onglets et logiciels qui utilisent le FM-1 en MIDI.
2. Branche le FM-1 avec un câble USB **data** et allume-le.
3. Ouvre **[l’installateur GB-1](https://smalinj.github.io/FM1-GB-Music/install.html)** dans Chrome.
4. Dans **FIRMWARE → Version**, choisis **0.4**.
5. Clique **Connect** et autorise l’accès MIDI si Chrome le demande.
6. Vérifie l’identité affichée, coche les confirmations de sauvegarde, puis clique **INSTALL GB-1** ou **UPDATE / REINSTALL GB-1**.
7. Garde le FM-1 allumé et branché jusqu’au redémarrage vérifié. Il doit ensuite afficher la version **0.4**.

Si l’installation est interrompue, ne l’éteins pas : rebranche l’USB, clique **Connect**, puis **RETRY / RESUME**. Si le FM-1 ne démarre plus, maintiens **OCT-** pendant la mise sous tension pour ouvrir le secours USB, puis réinstalle.

## 2. Créer et sauvegarder la boucle sur le FM-1

1. Appuie sur **SEQ** jusqu’à ce que l’écran affiche **STEP**.
2. Appuie sur **REC** pour activer **ENTRY**.
3. Choisis le canal avec **SEL** : Pulse 1, Pulse 2, Wave ou Noise.
4. Tourne **ALGORITHM** pour choisir le pas, puis joue une note sur les touches. La note est écrite et le curseur avance.
5. Pour modifier le pas courant :
   - **K1** : note ; tourne au minimum pour obtenir **REST** ;
   - **K2** : vélocité ;
   - **K3** : accent ;
   - **K4** : tie/liaison.
6. Appuie sur **PLAY** pour écouter, puis sur **PLAY** encore pour arrêter.
7. Appuie sur **REC** pour quitter **ENTRY**. C’est important : pendant l’entrée, **SAVE** ajoute un tie au lieu de sauvegarder.
8. Appuie sur **SEQ** pour afficher **PATTERN** :
   - **K1** : tempo ;
   - **K2** : swing ;
   - **K3** : nombre de pas ;
   - **K4** : slot de sauvegarde **1 à 8**.
9. Retiens le numéro du slot, puis appuie sur **SAVE**. Si l’écran demande **SAVE AGAIN**, appuie une deuxième fois dans les 3 secondes.

Le message **PATTERN n SAVED** confirme que la boucle est dans la flash du FM-1.

## 3. Exporter la sauvegarde avec le site

1. Garde le FM-1 branché en USB, mais ferme **l’onglet de l’installateur** pour libérer le port MIDI.
2. Ouvre **[l’application GB-1](https://smalinj.github.io/FM1-GB-Music/)** dans Chrome et autorise l’accès MIDI.
3. Dans **MIDI IN**, sélectionne le port dont le nom contient **FM-1** ou **GB-1**. Attends **FM-1 connected**.
4. Dans **SEQUENCER**, clique **STEP**.
5. Dans **PATTERN SLOT**, choisis le **même slot numérique 1 à 8** que sur le FM-1, pas un slot `D` de démo.
6. Clique :
   - **GB STUDIO UGE** pour GB Studio ;
   - **GBDK C** pour un projet GBDK ;
   - **RGBDS ASM** pour un projet RGBDS.
7. Attends les messages de lecture du pattern et des patchs, puis la confirmation d’export. Le fichier arrive dans **Fichiers → Téléchargements** sur ChromeOS.

En cas d’erreur, vérifie que le FM-1 utilise bien **0.4**, que le pattern a été sauvegardé dans le slot choisi et qu’aucun autre onglet n’utilise le port MIDI.

## 4. Utiliser le fichier

- **GB Studio 4.3.3** : place le `.uge` dans `assets/music` et ajoute-le comme asset musical.
- **GBDK / RGBDS** : ajoute le source et hUGEDriver 6.1.3, appelle `hUGE_init` au démarrage puis `hUGE_dosound()` à chaque VBlank.

Le BPM affiché après export peut être légèrement quantifié par le VBlank. Les éventuels avertissements de conversion apparaissent dans le message **FM-1** de l’application. Voir **[le guide hUGE complet](HUGE.md)** pour les limites.

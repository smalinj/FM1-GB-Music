# FM1-GB-Music

Firmware M-VAVE FM-1 inspiré de la Game Boy, avec création de boucles quatre canaux et export direct vers GBDK, RGBDS et GB Studio.

## Origine

- Projet amont : [DjRaptorG/gb-1](https://github.com/DjRaptorG/gb-1).
- Version importée : [GB-1 v0.3.1](https://github.com/DjRaptorG/gb-1/tree/45b1a483426174839d159bca7a78bc54b08f89bb), commit `45b1a483426174839d159bca7a78bc54b08f89bb`.
- Contenu importé : firmware C, application web, séquenceur, gestion MIDI, tests, installateurs et packages.
- La documentation amont est conservée dans [UPSTREAM.md](UPSTREAM.md).
- Seuls les fichiers ont été importés : l’historique Git amont n’est pas conservé et aucun remote `upstream` n’est configuré.

GB-1 fournit l’émulation de la puce sonore DMG, un séquenceur quatre canaux, des patterns et chains, ainsi que des entrées/sorties MIDI USB. Le mode STEP exporte maintenant un pattern sauvegardé sur le FM-1 vers hUGE : source C pour GBDK, source ASM pour RGBDS et `.uge` v6 pour GB Studio, sans ressaisie dans hUGETracker ni fichier MIDI intermédiaire. Voir [docs/HUGE.md](docs/HUGE.md) pour le workflow, les versions cibles, l’intégration et les limites de conversion.

## Installer et exporter sur FM-1

Le package **GB-1 0.4** est fourni dans `firmware/releases/gb1-0.4.fwsc` et proposé par [l’installateur web](install.html). Le tutoriel **[SAVE → USB → Export](docs/FM1-QUICKSTART.md)** explique l’installation, la sauvegarde d’une boucle avec les boutons du FM-1 et sa récupération dans Chrome. La version 0.4 est vérifiée sur ordinateur ; son installation et le dump de pattern restent à valider sur le matériel.

## Tests et compilation CI

Le workflow **Firmware CI** exécute les tests et compile le firmware sur GitHub Actions. Le `.fwsc`, les binaires, les logs et leurs empreintes SHA-256 sont téléchargeables dans les artefacts du run. Voir **[récupérer un build CI](docs/CI.md)**.

## Compatibilité des puces flash

Les puces flash usine Puya P25Q80 (`0x856014`) et UC25HQ80 (`0xB36014`), toutes deux de 1 MiB, sont prises en charge comme dans Felucca. Une puce inconnue force le fonctionnement en RAM et le refus des accès persistants. Voir [docs/FLASH.md](docs/FLASH.md) pour la politique exacte et ses limites.

## Licence

Le projet est dérivé de GB-1 et distribué sous **GPL-3.0-only**. Voir [LICENSE](LICENSE) et [LICENSING.md](LICENSING.md). Les composants tiers conservent leurs licences respectives.

## Avertissement matériel

L’installation d’un firmware personnalisé sur un FM-1 comporte des risques. Sauvegarder les données de l’appareil, vérifier la compatibilité de sa révision matérielle et prévoir une méthode de restauration avant tout flashage.

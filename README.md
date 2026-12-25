# FM1-GB-Music

Base de travail pour un firmware M-VAVE FM-1 inspiré de la Game Boy, avec à terme l’export MIDI.

## Origine

- Projet amont : [DjRaptorG/gb-1](https://github.com/DjRaptorG/gb-1).
- Version importée : [GB-1 v0.3.1](https://github.com/DjRaptorG/gb-1/tree/45b1a483426174839d159bca7a78bc54b08f89bb), commit `45b1a483426174839d159bca7a78bc54b08f89bb`.
- Contenu importé : firmware C, application web, séquenceur, gestion MIDI, tests, installateurs et packages.
- La documentation amont est conservée dans [UPSTREAM.md](UPSTREAM.md).
- Seuls les fichiers ont été importés : l’historique Git amont n’est pas conservé et aucun remote `upstream` n’est configuré.

GB-1 fournit déjà l’émulation de la puce sonore DMG, un séquenceur quatre canaux, des patterns et chains, ainsi que des entrées/sorties MIDI USB. L’export de fichiers Standard MIDI File (`.mid`) reste à implémenter.

## Compatibilité des puces flash

Les puces flash usine Puya P25Q80 (`0x856014`) et UC25HQ80 (`0xB36014`), toutes deux de 1 MiB, sont prises en charge comme dans Felucca. Une puce inconnue force le fonctionnement en RAM et le refus des accès persistants. Voir [docs/FLASH.md](docs/FLASH.md) pour la politique exacte et ses limites.

## Licence

Le projet est dérivé de GB-1 et distribué sous **GPL-3.0-only**. Voir [LICENSE](LICENSE) et [LICENSING.md](LICENSING.md). Les composants tiers conservent leurs licences respectives.

## Avertissement matériel

L’installation d’un firmware personnalisé sur un FM-1 comporte des risques. Sauvegarder les données de l’appareil, vérifier la compatibilité de sa révision matérielle et prévoir une méthode de restauration avant tout flashage.

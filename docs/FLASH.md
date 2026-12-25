# Compatibilité des puces flash FM-1

GB-1 utilise la même liste de puces flash usine que Felucca. La détection JEDEC est partagée par l’application, le mode de récupération USB et le chargeur de mise à jour.

| Identifiant JEDEC | Puce | Capacité | Comportement |
| --- | --- | --- | --- |
| `0x856014` | Puya P25Q80 | 1 MiB | Lecture, sauvegarde persistante et mise à jour autorisées |
| `0xB36014` | UC25HQ80 | 1 MiB | Lecture, sauvegarde persistante et mise à jour autorisées |

Toute autre valeur est rejetée par sécurité. Dans ce cas, GB-1 continue de fonctionner en RAM, mais les lectures et écritures de la bibliothèque, des takes, des patterns, des chains et des réglages persistants sont refusées. Le mode de récupération affiche `UNKNOWN FLASH` et refuse la mise à jour.

Cette prise en charge concerne les deux puces flash usine de 1 MiB. Elle ne qualifie pas les puces de remplacement ou de capacité supérieure : ces dernières demandent une validation matérielle et une politique de zones mémoire spécifique.

## Vérification

```sh
cc -O2 -Wall -Werror -o build/host/flash_compat_test tests/fw/flash_compat_test.c
build/host/flash_compat_test
python3 tests/fw/flash_compat_test.py
```

Le test Python compile le firmware en mode host et vérifie la sauvegarde avec les deux identifiants pris en charge, puis le refus avec des identifiants inconnus. Ces tests ne remplacent pas un essai d’écriture, de redémarrage et de mise à jour sur chaque révision matérielle.

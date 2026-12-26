# Export STEP vers hUGE / Game Boy

Le séquenceur STEP du FM-1 est exporté comme **données de tracker**, pas comme audio et pas comme fichier MIDI. Le même pattern est converti en :

- **GBDK** : source `.c` pour hUGEDriver ;
- **RGBDS** : source `.asm` pour hUGEDriver ;
- **GB Studio** : fichier `.uge` v6 pour le Music Editor.

## Versions cibles

| Outil | Version de référence | Format |
| --- | --- | --- |
| hUGETracker | 1.0.11, tag `v1.0.11` | UGE v6 |
| hUGEDriver | 6.1.3, tag `v6.1.3` | descripteurs C et RGBDS |
| GB Studio | 4.3.3, tag `v4.3.3` | lecture et compilation UGE v6 |

Les anciens fichiers UGE v0 à v5 ne sont pas produits. Il faut utiliser une version qui accepte UGE v6.

Pour installer le firmware 0.4 et suivre la procédure bouton par bouton, voir **[FM-1 : enregistrer une boucle et l’exporter](FM1-QUICKSTART.md)**.

## Depuis le FM-1

1. Sur le FM-1, ouvrir **STEP**, créer la boucle sur les quatre lanes, puis **PATTERN** et **SAVE** dans un slot 1 à 8.
2. Connecter le FM-1 en USB et sélectionner son entrée MIDI dans l'application web.
3. Dans **STEP**, sélectionner le même slot 1 à 8.
4. Cliquer **GBDK C**, **RGBDS ASM** ou **GB STUDIO UGE**.

L'application lit les 528 octets du pattern dans la flash du FM-1, puis le patch courant et chaque patch de lane référencé par le pattern. Elle ne substitue pas les patchs du navigateur : une trame absente ou endommagée interrompt l'export. Les quatre patchs de batterie sont les patchs usine KICK, SNARE, NOISE HAT et TOM, sélectionnés par le nom de note comme sur le FM-1.

Sans FM-1 connecté, les mêmes boutons exportent le pattern courant du navigateur et ses patchs locaux. Le message de confirmation indique **FM-1** ou **Browser**.

### Protocole canal 16

| CC | Sens | Rôle |
| --- | --- | --- |
| `5F` | web -> FM-1 | demander le pattern du slot `v = 0..7` |
| `60` | FM-1 -> web | début du pattern, `v = slot` |
| `62`, `63` | FM-1 -> web | octet, bits 0..6 puis bit 7 |
| `64`, `65` | FM-1 -> web | somme des octets modulo `2^14`, low puis high |
| `61` | FM-1 -> web | slot vide, endommagé ou indisponible |

Les patchs utilisent le protocole existant `5C`/`5D`, `30`/`37`, `32`..`35`. Le pattern conserve son CRC GB-1 et le transfert ajoute sa propre somme de contrôle. La lecture ne charge pas le slot dans le séquenceur et n'interrompt pas sa lecture.

## Intégration GBDK

Ajouter le fichier `fm1-pattern-N.c` exporté et hUGEDriver 6.1.3 au projet. Le nom du descripteur remplace les tirets par des underscores ; par exemple `fm1-pattern-1.c` exporte `fm1_pattern_1`.

```c
#include "hUGEDriver.h"

extern const hUGESong_t fm1_pattern_1;

void music_start(void) {
    hUGE_init(&fm1_pattern_1);
}

void vblank_isr(void) {
    hUGE_dosound();
}
```

Appeler `hUGE_dosound()` à chaque VBlank, à environ 59,7275 Hz. Un appel depuis une boucle principale à fréquence variable change le tempo, car les durées de lignes sont exprimées en ticks VBlank.

## Intégration RGBDS

Ajouter le `.asm` exporté et `hUGE.inc` de hUGEDriver 6.1.3 au projet.

```asm
include "hUGE.inc"

music_start:
    ld hl, fm1_pattern_1
    call hUGE_init
    ret

vblank_isr:
    call hUGE_dosound
    ret
```

La même règle de cadencage VBlank s'applique.

## Intégration GB Studio

Dans GB Studio 4.3.3, copier le `.uge` dans `assets/music` et l'ajouter comme asset musical, ou l'ouvrir dans le Music Editor. Sélectionner ensuite cette musique dans les événements du projet. Il n'est pas nécessaire de ressaisir les notes dans hUGETracker.

## Ce qui est converti

- Les quatre lanes deviennent Pulse 1, Pulse 2, Wave et Noise.
- Les notes, vélocités, accents, silences et liaisons sont convertis. Une liaison sur le premier pas utilise un order d'introduction, puis un second order en boucle pour préserver le comportement au démarrage et pendant les passes suivantes.
- Le canal Wave reçoit la transposition interne nécessaire pour que hUGEDriver produise la même hauteur que le FM-1.
- Les réglages de base des instruments sont convertis : duty, enveloppe, sweep Pulse 1, longueur, waveform et niveau Wave, largeur et enveloppe Noise.
- Le tempo et le swing sont échantillonnés sur la grille du FM-1 puis convertis en durées entières de ticks VBlank avec les effets `Fxx`. Le BPM réel après quantification est affiché dans la confirmation.
- Un effet `B02` termine chaque order et assure la transition introduction -> boucle -> boucle.

La conversion est une réduction à quatre canaux semblable au mode AUTHENTIC : la lane N utilise les réglages du canal N du patch. Les empilements POLY qui font sonner plusieurs canaux par voice ne sont pas dupliqués sur d'autres lanes.

## Limites et avertissements

- hUGE limite chaque famille à 15 instruments et la chanson à 16 waveforms. L'export refuse les patterns qui demanderaient davantage de variantes de vélocité ou de batteries au lieu de tronquer les instruments.
- Les notes hors de la plage hUGE C-3..B-8 sont limitées à cette plage et signalent un avertissement.
- Le fine tuning est arrondi au demi-ton le plus proche. Les horloges Noise sans équivalent sont approchées par la note Noise la plus proche.
- Le portamento des liaisons est approximé. Le portamento entre deux attaques séparées, le vibrato, les arpèges, le release, le delay et le panoramique ne sont pas exportés ; leur présence est signalée.
- Un silence ou une liaison qui partage une ligne avec un effet global peut utiliser un instrument silencieux ou une nouvelle attaque. Ces cas sont signalés.
- Le tempo est quantifié par le tick VBlank. Pour les boucles très courtes, l'écart peut être plus audible ; le BPM réel est toujours indiqué.

## Vérification et état matériel

Les tests Node vérifient les notes, vélocités, silences, liaisons, tempo, swing, orders, instruments, la relecture binaire UGE v6 et les sources C/ASM. Quarante patterns aléatoires déterministes sont aussi convertis à chaque exécution. Les tests host du firmware comparent les 528 octets transférés au pattern enregistré et refusent les slots vides ou corrompus.

Le C généré passe une vérification syntaxique avec le header hUGEDriver 6.1.3. Surtout, le vrai `loadUGESong` puis `saveUGESong` de GB Studio 4.3.3 ont été exécutés sur un export : le round-trip est **identique octet par octet**. L'ouverture dans l'application GB Studio et l'écoute restent à valider. L'assemblage RGBDS n'a pas été exécuté : le téléchargement du binaire a été refusé par GitHub avec `release not found`.

La base GB-1 a été signalée fonctionnelle sur un FM-1. Le package **GB-1 0.4** a été construit dans `firmware/releases/gb1-0.4.fwsc` : 610 139 octets, SHA-256 `c5d904c1fe0a750583f1a3729e6441e032ed840bac5d5cb9a9828a92f9e66729`. Deux builds successifs produisent le même hash, et le package contient bien le nouvel executable et le loader. Son installation, le nouveau protocole de dump et les exports hUGE doivent encore être validés sur le matériel, ainsi que la lecture dans hUGETracker.

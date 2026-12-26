# Tests et compilation GitHub Actions

Le workflow **[Firmware CI](../.github/workflows/firmware.yml)** s’exécute sur les pull requests, sur `main` et manuellement avec **Run workflow**. Il enchaîne :

1. `tests/fw/run_tests.sh` ;
2. l’installation du toolchain JieLi `20260730.1`, épinglé par URL et SHA-256 ;
3. la récupération temporaire des trois fichiers AC79 SDK depuis `firmware/releases/gb1-0.3.1.fwsc`, avec vérification de leurs hashes ;
4. le build de la version indiquée par `PACKAGES.gb1.version` dans `js/gb1install.js` ;
5. le dépôt d’un artefact ZIP contenant le `.fwsc`, `gb1.bin`, `loader/ota.bin`, les logs et `SHA256SUMS`.

## Récupérer le firmware

1. Ouvre les **Checks** de la [PR #2](https://github.com/smalinj/FM1-GB-Music/pull/2), ou l’onglet **[Actions](https://github.com/smalinj/FM1-GB-Music/actions)** après fusion.
2. Clique le run **Firmware CI** correspondant au commit voulu.
3. Dans **Summary → Artifacts**, télécharge l’artefact nommé `gb1-X.Y-<commit>`.
4. Décompresse le ZIP et vérifie les fichiers avec `sha256sum -c SHA256SUMS`.

Les artefacts sont conservés 30 jours. Ils représentent chaque commit : ils ne remplacent pas automatiquement le package épinglé dans l’installateur web et ne créent aucune GitHub Release. Pour installer un artefact de développement, utilise `tools/fm1_install.py` ou mets volontairement à jour le package et son hash dans l’installateur.

## Reproduire le build local

Le script suivant reconstruit l’arborescence `AC79_SDK` attendue sans réseau :

```sh
python3 tools/extract_sdk.py firmware/releases/gb1-0.3.1.fwsc build/ci-sdk
```

Il faut ensuite fournir `JIELI_TOOLCHAIN`, `AC79_SDK=build/ci-sdk` et Pillow à `./build.sh`, comme dans le workflow. Les fichiers SDK extraits restent dans `build/`, ignoré par Git ; aucun fichier SDK supplémentaire n’est versionné.

Le build et les tests sur ordinateur ne remplacent pas une validation sur FM-1. Sauvegarde l’appareil avant d’installer un firmware personnalisé.

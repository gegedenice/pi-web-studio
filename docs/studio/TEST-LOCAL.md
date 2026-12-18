# Tester PI Studio en local (Windows et Docker Desktop)

Cette procédure installe le Studio sur votre ordinateur, dans un conteneur Docker, puis vérifie le lot 1 point par point. Aucune connaissance en développement n'est nécessaire : il suffit de copier les commandes dans PowerShell.

Le Studio est publié uniquement sur votre ordinateur, à l'adresse <http://localhost:30141>. Personne d'autre sur le réseau ne peut y accéder.

---

## 1. Ce qu'il faut avant de commencer

- **Docker Desktop**, démarré : la baleine doit être visible dans la barre des tâches.
- **Git pour Windows**. À défaut, téléchargez l'archive ZIP de la branche `studio` depuis GitHub et décompressez-la.
- **llama.cpp**, lancé sur Windows avec le modèle Qwen3-VL-8B. Deux points comptent :
  - le serveur doit écouter sur toutes les interfaces, sinon le conteneur ne peut pas le joindre : ajoutez `--host 0.0.0.0` à la commande `llama-server` ;
  - si le pare-feu Windows pose la question, autorisez l'accès sur les **réseaux privés**.

Notez le **port** de llama.cpp (souvent `8080`) et le **nom exact du modèle**. Pour l'obtenir, ouvrez PowerShell et tapez :

```powershell
curl.exe http://localhost:8080/v1/models
```

Le nom du modèle est la valeur de `"id"` dans la réponse.

## 2. Récupérer la branche

Dans PowerShell, placez-vous dans le dossier de votre choix, puis :

```powershell
git clone -b studio https://github.com/gegedenice/pi-web-studio.git
cd pi-web-studio
```

Toutes les commandes qui suivent se tapent **dans ce dossier `pi-web-studio`**.

## 3. Préparer le fichier `.env`

```powershell
Copy-Item .env.example .env
notepad .env
```

- `PI_WEB_PASSWORD` : laissez vide pour commencer. Un mot de passe sera ajouté pour la vérification V9.
- `STUDIO_DEFAULT_USER=geraldine` : le nom enregistré comme autrice des versions. Les noms complets associés sont dans `docker/studio-users.dev.json`.

Le fichier `.env` reste sur votre machine : il n'est jamais envoyé sur GitHub ni copié dans l'image.

## 4. Démarrer le Studio

```powershell
docker compose -f compose.dev.yml up --build
```

Le premier démarrage prend de 5 à 15 minutes, le temps de construire l'image ; les suivants ne prennent que quelques secondes. Le Studio est prêt quand le journal affiche à la fois :

```
[entrypoint] starting PI Studio on 0.0.0.0:30141
… Ready …
```

Ouvrez alors <http://localhost:30141> dans votre navigateur.

Gardez cette fenêtre PowerShell ouverte : elle affiche le journal du Studio. Ouvrez une **deuxième fenêtre PowerShell** dans le même dossier pour les commandes de vérification, et commencez-y par définir ce raccourci :

```powershell
function studio { docker compose -f compose.dev.yml exec pi-studio @args }
```

À partir de là, `studio <commande>` exécute `<commande>` dans le conteneur. Le raccourci est à redéfinir à chaque nouvelle fenêtre PowerShell.

**Arrêter le Studio** : `Ctrl+C` dans la première fenêtre, ou `docker compose -f compose.dev.yml down`.
Les packs et les réglages de Pi sont conservés sur votre disque, dans `dev\workspace` et `dev\pi-agent`.
**Repartir de zéro** : arrêtez le Studio, puis supprimez le dossier `dev`.

## 5. Configurer le provider llama.cpp

1. Copiez l'exemple fourni dans le dossier de Pi :

   ```powershell
   Copy-Item docker\models.example.json dev\pi-agent\models.json
   notepad dev\pi-agent\models.json
   ```

2. Dans ce fichier, adaptez le **port** de `baseUrl` et l'**id** du modèle, avec les valeurs relevées à l'étape 1 :

   ```json
   {
     "providers": {
       "llamacpp-hote": {
         "baseUrl": "http://host.docker.internal:8080/v1",
         "api": "openai-completions",
         "apiKey": "local",
         "models": [
           { "id": "Qwen3-VL-8B-Instruct", "name": "Qwen3-VL-8B (llama.cpp sur l'hôte)", "input": ["text", "image"] }
         ]
       }
     }
   }
   ```

   `host.docker.internal` désigne votre ordinateur vu depuis le conteneur. `apiKey` est obligatoire pour Pi, même si llama.cpp ne demande pas de clé : toute valeur convient. Si llama.cpp est lancé avec `--api-key`, mettez la clé dans `.env` (`LLAMA_API_KEY=…`) et écrivez `"apiKey": "$LLAMA_API_KEY"`.

   Un llama.cpp distant convient aussi : mettez son adresse dans `baseUrl` (par exemple `https://vlm.example.fr/v1`), sans rien changer d'autre. La suite de la procédure reste valable ; remplacez seulement `llamacpp-hote` par le nom de provider que vous avez choisi.

3. Vérifiez que le conteneur joint bien llama.cpp :

   ```powershell
   studio curl -s http://host.docker.internal:8080/v1/models
   ```

   **Attendu** : la liste des modèles, la même qu'à l'étape 1.

4. Vérifiez que Pi voit le modèle :

   ```powershell
   studio pi --list-models llamacpp
   ```

   **Attendu** : une ligne `llamacpp-hote` avec votre modèle.

5. Redémarrez le Studio, pour que Pi Web relise ce fichier créé à la main (le CLI `pi` le voit tout de suite, Pi Web non) :

   ```powershell
   docker compose -f compose.dev.yml restart
   ```

   Patientez jusqu'à ce que le journal affiche à nouveau `Ready`.

Dans Pi Web, la rubrique Réglages › Models affiche ensuite ce provider. Elle permet aussi de modifier `models.json` sans passer par le Bloc-notes ; les modifications faites par cette rubrique sont prises en compte sans redémarrage.

---

## 6. Vérifications

Faites-les dans cet ordre. Chacune indique l'**action**, le **résultat attendu** et la **commande** qui permet de le constater. Notez au fur et à mesure ce qui ne correspond pas.

### V2 — Le dossier des packs est approuvé pour Pi

- **Action** : aucune ; le démarrage du conteneur s'en charge.
- **Attendu** : le fichier de confiance de Pi contient `"/workspace/packs": true`. Dans le Studio, une fois un pack ouvert, le bandeau orange « Pi ne chargera pas les consignes système ni les skills de ce pack… » **n'apparaît pas**.
- **Commande** :

  ```powershell
  studio cat /root/.pi/agent/trust.json
  ```

### V5 — Les versions s'enregistrent sur le volume Windows

- **Action** : dans le Studio, cliquez sur « Nouveau pack », titre « Essai », identifiant `essai`, puis « Créer le pack ». Créez ensuite une skill `recherche-openalex` avec une description, et enregistrez-la.
- **Attendu** :
  - le dossier `dev\workspace\packs\essai` apparaît dans l'Explorateur Windows ;
  - l'historique montre trois versions, sans erreur `dubious ownership` ;
  - `safe.directory` vaut `/workspace/packs`.
- **Commandes** :

  ```powershell
  studio git -C /workspace/packs log --format="%an <%ae> | %s"
  studio git config --global --get-all safe.directory
  ```

  La première commande doit afficher « Initialise le dépôt des packs », « Crée le pack » et « Crée skill … », avec votre nom pour les deux dernières.

### V1 — Pi en ligne de commande charge la skill du pack

**À savoir avant de commencer.** Ne demandez pas au modèle « quelles skills as-tu ? », que ce soit en ligne de commande ou dans une session Pi Web. Le modèle répond toujours par une liste, souvent inventée à partir du contexte du pack (« Literature Review », « Citation Management »…), même quand le pack n'a aucune skill. Ce n'est un défaut ni du Studio ni de Pi : avec zéro skill, Pi n'envoie au modèle aucune liste de skills. Le constat se fait donc **sans le modèle**, par les points 1, 2 et 4 ; le point 3 n'est qu'un complément.

- **Action** :
  1. Dans le Studio, ajoutez au pack au moins une skill, par exemple `recherche-openalex` (V5), et enregistrez-la.
  2. Dans Configuration, choisissez le modèle `Qwen3-VL-8B…` comme modèle par défaut, puis enregistrez.
- **Attendu** :
  - `pi --version` affiche `1.2.0` ;
  - commande 1 : « Confiance : oui », puis **exactement** les skills créées dans le Studio, ni plus ni moins ;
  - commande 2 : en tapant `/skill:` dans Pi, la liste proposée contient ces mêmes skills ;
  - commande 3 : la réponse suit les instructions de la skill nommée ;
  - point 4 : le prompt système contient un bloc `<available_skills>` qui liste exactement ces skills. Pour un pack sans skill, ce bloc est **absent**.
- **Commandes** (remplacez `essai` par l'identifiant de votre pack) :

  ```powershell
  studio pi --version
  ```

  1. La liste des skills que Pi charge dans le pack, calculée par le chargeur de Pi lui-même :

     ```powershell
     studio node /opt/pi-studio/lib/studio/list-skills.mjs /workspace/packs/essai
     ```

     Pour un pack sans skill, la commande affiche « Skills chargées par Pi : 0 (aucune) ».

  2. Le même constat dans l'interface de Pi en ligne de commande :

     ```powershell
     docker compose -f compose.dev.yml exec -w /workspace/packs/essai pi-studio pi
     ```

     Tapez `/skill:` sans valider : Pi propose les skills du pack. Quittez avec `Ctrl+C` deux fois.

  3. En complément, avec le modèle : la commande `/skill:<nom>` fait lire la skill au modèle avant la question.

     ```powershell
     docker compose -f compose.dev.yml exec -w /workspace/packs/essai pi-studio pi -p "/skill:recherche-openalex Résume en une phrase ce que cette skill te demande de faire."
     ```

  4. Ce que Pi envoie réellement au modèle, dans Pi Web :
     1. Ouvrez « Retour à Pi Web », puis « Open another project… », et choisissez `/workspace/packs/essai`.
     2. Démarrez une session et envoyez un premier message, par exemple « Bonjour ».
     3. Cliquez sur **System prompt** dans la barre du haut.
     4. Cherchez (`Ctrl+F`) `available_skills` : chaque skill du pack y figure avec son nom (`<name>…</name>`) et sa description.

### V8 — Le modèle par défaut du pack est bien utilisé

- **Action** : le modèle a été choisi en V1. Dans Pi Web (« Retour à Pi Web »), cliquez sur « Open another project… », choisissez `/workspace/packs/essai`, puis démarrez une nouvelle session.
- **Attendu** : le modèle présélectionné est celui du pack (`Qwen3-VL-8B…`), et non le modèle par défaut global.
- **Commande** :

  ```powershell
  studio curl -s http://localhost:30141/api/studio/packs/essai/models
  ```

  La réponse doit contenir `"defaultModel":{"provider":"llamacpp-hote","modelId":"…"}`, avec votre nom de provider s'il est différent.
  Une fois le mot de passe ajouté (V9), écrivez `curl -s -u pi:VOTRE_MOT_DE_PASSE …`.

### V9 — Le Studio comme page d'accueil, et le mot de passe

<http://localhost:30141> ouvre **le dernier endroit utilisé** : le Studio par défaut. Après « Retour à Pi Web », c'est Pi Web, jusqu'à ce que vous rouvriez le Studio.

- **Action** :
  1. Ouvrez <http://localhost:30141>.
  2. Dans le Studio, cliquez sur « Retour à Pi Web ». Utilisez Pi Web normalement : ouvrez un projet, démarrez une session, rechargez la page (`F5`), puis tapez à nouveau <http://localhost:30141>.
  3. Revenez au Studio par le bouton « π Studio » de la barre latérale, puis tapez à nouveau <http://localhost:30141>.
  4. Mettez un mot de passe dans `.env` (`PI_WEB_PASSWORD=…`), redémarrez avec `docker compose -f compose.dev.yml up -d`, puis rouvrez <http://localhost:30141>.
- **Attendu** :
  - étape 1 : l'adresse devient `/studio` ;
  - étape 2 : vous restez dans Pi Web à chaque action, y compris après `F5` et en retapant l'adresse ;
  - étape 3 : le Studio s'ouvre, puis l'adresse mène de nouveau au Studio ;
  - étape 4 : la page de connexion s'affiche d'abord, puis le dernier endroit utilisé.
- **Commande** (sans mot de passe) :

  ```powershell
  curl.exe -s -o NUL -w "%{http_code} %{redirect_url}" http://localhost:30141/
  ```

  **Attendu** : `307 http://localhost:30141/studio`. Cette commande n'a pas l'historique du navigateur : elle répond toujours Studio.

### V10 — Le parcours complet

- **Action** :
  1. Créez un pack et une skill, puis enregistrez.
  2. Cliquez sur « Valider ».
  3. Ouvrez `dev\workspace\packs\essai\AGENTS.md` dans le Bloc-notes, ajoutez une ligne et enregistrez. Revenez au Studio et cliquez dans la page.
  4. Cliquez sur « Conserver ».
  5. Refaites une modification dans le Bloc-notes, puis cliquez sur « Annuler » et confirmez.
  6. Ouvrez la même skill dans deux onglets. Modifiez et enregistrez dans le premier, puis modifiez et enregistrez dans le second.
  7. Dans Pi Web, ouvrez une session sur `/workspace/packs/essai` et demandez au modèle : « Ajoute une ligne "Test" à la fin de AGENTS.md ».
- **Attendu** :
  - étape 2 : « Ce que Pi charge » liste la skill ;
  - étape 3 : le bandeau « Modifié en dehors du Studio » apparaît et nomme « Contexte du pack (AGENTS.md) » ;
  - étape 4 : une nouvelle version apparaît dans l'Historique ;
  - étape 5 : le fichier revient à sa dernière version, et l'Historique montre « Annule les modifications faites hors Studio » ;
  - étape 6 : le second onglet affiche « Ce fichier a été modifié ailleurs… » avec un bouton « Recharger », et rien n'est perdu dans le premier ;
  - étape 7 : de retour dans le Studio, le même bandeau apparaît.
- **Commande** :

  ```powershell
  studio git -C /workspace/packs log --format="%an | %s" -5
  ```

  (La partie « deux comptes en même temps » demande le proxy d'authentification : elle relève de V3, au déploiement.)

### V11 — Le lien vers les providers

- **Action** : dans un pack, rubrique Providers, cliquez sur « Ouvrir les réglages des modèles ». Dans Pi Web, cliquez ensuite sur Réglages (en bas de la barre latérale).
- **Attendu** : les Réglages s'ouvrent directement sur la rubrique des modèles, où `llamacpp-hote` est listé.

### V12 — L'affichage sur tablette

- **Action** : dans le navigateur, appuyez sur `F12`, puis `Ctrl+Shift+M` (affichage appareil), et choisissez une largeur de 820 px. Refaites rapidement V10 (pack, skill, enregistrement).
- **Attendu** :
  - la navigation passe en ligne au-dessus du contenu, et la liste des skills au-dessus de l'éditeur ;
  - la barre « Enregistrer » reste visible en bas ;
  - rien ne déborde horizontalement.

### Lot 2 — Tests et campagnes

Ces vérifications demandent le pack `essai` de V1, avec sa skill, et le provider `llamacpp-hote` de l'étape 5. Pour V14, un second modèle est utile : un autre fichier GGUF servi par llama.cpp, ou le même modèle déclaré deux fois dans `models.json` sous deux noms.

### V13 — Une suite de tests

- **Action** :
  1. Dans le pack `essai`, ouvrez la rubrique **Tests**, puis cliquez sur « Créer une première suite ». Titre : « Recherche documentaire ».
  2. Remplissez quatre cas (« Ajouter un cas ») avec une requête et un attendu chacun, puis `Ctrl+S`.
  3. Donnez au deuxième cas l'identifiant du premier, puis enregistrez.
  4. Rétablissez l'identifiant. Cochez « Mode avancé », passez en « Texte brut », regardez le fichier, puis revenez au tableau.
- **Attendu** :
  - étape 2 : « Tout est enregistré » et « Aucun problème détecté. » ;
  - étape 3 : l'enregistrement est refusé avec « L'identifiant … est déjà utilisé ligne … » ;
  - étape 4 : le texte brut montre l'en-tête `titre:` puis un tableau `| id | requête | attendu | sources attendues |`.
- **Commande** :

  ```powershell
  studio cat /workspace/packs/essai/tests/recherche-documentaire.md
  ```

### V14 — Deux campagnes, la revue et la comparaison

- **Action** :
  1. Onglet **Campagnes**, « Lancer une campagne » : gardez la suite cochée, choisissez le premier modèle et lancez.
  2. Suivez l'avancement sans recharger la page.
  3. Ouvrez chaque cas, lisez la réponse, donnez un verdict (OK, Partiel ou KO) et un commentaire à l'un d'eux, puis « Enregistrer les verdicts ».
  4. Sur un cas, cliquez sur « Ouvrir la session ».
  5. Lancez une seconde campagne avec le second modèle, puis ouvrez l'onglet **Comparaison**.
- **Attendu** :
  - étape 2 : les cas passent de « En attente » à « En cours » puis « Terminé », et le compteur avance toutes les 2 secondes environ ;
  - étape 3 : « Verdicts enregistrés. », et la liste affiche « 4 / 4 jugés » ;
  - étape 4 : Pi Web s'ouvre dans un nouvel onglet, sur une session nommée `[test] essai · RD-01 · <modèle>` ;
  - étape 5 : une colonne par campagne ; les verdicts de la première, et « À juger » pour la seconde ;
  - dans le Parcours, « Évaluer » passe à « Prêt » quand une campagne est entièrement jugée.
- **Commande** :

  ```powershell
  studio git -C /workspace/packs log --format="%an | %s" -6
  ```

  On attend une version par enregistrement de la suite, une par campagne terminée (« Campagne … : 4 cas, 4 terminés ») et une par « Enregistrer les verdicts ». Aucune version n'est créée pendant l'exécution.

### V15 — Les verdicts survivent à un redémarrage, et une campagne interrompue

- **Action** :
  1. Après V14, lancez `docker compose -f compose.dev.yml restart`, puis rouvrez la campagne jugée.
  2. Lancez une nouvelle campagne, et redémarrez le conteneur pendant qu'elle tourne. Rouvrez-la.
  3. Cliquez sur « Relancer les … cas non terminés ».
- **Attendu** :
  - étape 1 : les verdicts et commentaires sont toujours là ;
  - étape 2 : la campagne est « Interrompue » ; les cas non terminés sont en « Erreur » avec « Le serveur s'est arrêté pendant la campagne. » ;
  - étape 3 : une nouvelle campagne démarre avec ces seuls cas.

### V16 — Le délai par cas, les outils, et le bouton Arrêter

- **Action** :
  1. Lancez une campagne avec un délai de **1 minute**, sur une question longue (par exemple « Rédige une synthèse de 3000 mots sur… »).
  2. Lancez une campagne de quatre cas et cliquez sur « Arrêter » pendant le premier cas.
  3. En mode avancé, rubrique Configuration, cochez `bash` dans « Outils des sessions de test ».
- **Attendu** :
  - étape 1 : le cas passe « Hors délai » après une minute environ, et les cas suivants s'exécutent ;
  - étape 2 : la campagne est « Arrêtée », les cas restants sont en « Erreur » avec « Campagne arrêtée avant ce cas. » ;
  - étape 3 : un avertissement explique que `bash` permet d'agir hors du dossier du pack. Décochez-le et enregistrez.
- **Remarque** : avec l'outil `read` seul (le défaut), un outil MCP que son serveur ne déclare pas « lecture seule » est refusé ; la revue l'indique « bloqué ». Cela concerne le lot 3.

### Lot 3 — Serveurs MCP

Il faut l'adresse Streamable HTTP d'un serveur MCP réel (par exemple celui de l'établissement) et, s'il en demande un, son jeton. Ajoutez le jeton au fichier `.env`, sous un nom de votre choix, puis redémarrez :

```
OPENALEX_TOKEN=la-valeur-du-jeton
```

Vérifiez que la variable passe bien au conteneur (`compose.dev.yml` doit charger `.env`) : `studio printenv OPENALEX_TOKEN`.

### V17 — Ajouter et inspecter un serveur

- **Action** :
  1. Dans le pack `essai`, rubrique **MCP**, « Nouveau serveur ». Identifiant `openalex`, l'adresse du serveur, une description, « Jeton Bearer via variable d'environnement » et `OPENALEX_TOKEN` (ou « Aucune »). Enregistrez.
  2. Cliquez sur « Inspecter tools/list », puis dépliez un outil.
  3. Rubrique **Configuration** : choisissez un modèle par défaut si ce n'est pas fait.
- **Attendu** :
  - étape 1 : « La variable est définie dans le conteneur. » et l'état « À inspecter » ;
  - étape 2 : « Connexion réussie : n outil(s). », le nom et la version du serveur, la description et les paramètres de chaque outil ; l'état devient « Inspecté » ;
  - étape 3 : dans le Parcours, « Connecter » passe à « Prêt ».
- **Commande** :

  ```powershell
  studio cat /workspace/packs/essai/.pi/mcp.json
  ```

  On attend l'entrée avec `"exposure": "direct"` et `"Authorization": "Bearer ${OPENALEX_TOKEN}"`, **jamais** la valeur du jeton.

### V17 bis — Un serveur qui demande une connexion par compte (OAuth)

Le Studio ne fait pas la connexion OAuth lui-même : il utilise celle de Pi Web.

- **Action** :
  1. Ajoutez le MCP d'OpenAlex avec l'authentification « Aucune », puis « Inspecter tools/list ».
  2. Cliquez sur « Ouvrir ce pack dans Pi Web », puis sur Réglages (en bas de la barre latérale) : la rubrique MCP s'ouvre. Sur la ligne du serveur (partie projet), cliquez sur « Sign in », gardez cette page ouverte, et connectez-vous sur openalex.org.
  3. Le navigateur arrive sur `http://127.0.0.1:…/callback?code=…` et affiche « 127.0.0.1 n'autorise pas la connexion » : c'est normal en conteneur (le serveur de retour de Pi écoute dans le conteneur, pas sur Windows). Copiez **l'adresse complète** depuis la barre d'adresse, collez-la dans le champ « Address the browser landed on » de Pi Web, puis cliquez sur « Continue », sans attendre (le code ne vaut que pour cette connexion).
  4. Revenez au Studio, rechargez la page, puis inspectez de nouveau. Lancez enfin une campagne d'un cas qui utilise un outil d'OpenAlex.
- **Attendu** :
  - étape 1 : la marche à suivre et le bouton « Ouvrir ce pack dans Pi Web » ; l'état « Connexion par compte » ;
  - étape 3 : Pi Web affiche « Signed in. » sur la ligne du serveur ;
  - étape 4 : l'état « Compte connecté » puis « Inspecté », la liste des outils, et l'appel `mcp__openalex__…` dans la revue du cas.
- **Remarque** : chaque appel passe par la clé d'API OpenAlex du compte connecté, et son budget.

### V18 — Une campagne qui appelle un outil du serveur

- **Action** : créez une suite d'un cas dont la requête demande explicitement d'utiliser l'outil (par exemple « Utilise l'outil de recherche pour trouver trois articles récents sur … »), puis lancez une campagne avec Qwen3-VL-8B.
- **Attendu** : dans la revue du cas, « Outils utilisés » montre `mcp__openalex__…` sans la mention « bloqué », et la réponse reprend ce que l'outil a renvoyé. « Ouvrir la session » montre le même appel dans Pi Web.
- **Variante** : en mode avancé, rubrique Configuration, choisissez « Seulement ceux déclarés en lecture seule » et relancez. Un outil que le serveur ne déclare pas en lecture seule apparaît alors « bloqué ».
- **Remarque** : un petit modèle n'appelle pas toujours l'outil. Si la réponse n'en utilise aucun, reformulez la requête avant de conclure.

### V19 — Les refus et les erreurs

- **Action** :
  1. « Nouveau serveur » : collez `npx -y @modelcontextprotocol/server-filesystem .` dans l'adresse.
  2. En mode avancé, dans « Fichier des serveurs », ajoutez une entrée `"fs": { "command": "npx", "args": ["srv"] }` et enregistrez.
  3. Ajoutez un serveur avec une adresse injoignable (`https://exemple.invalid/mcp`), puis inspectez-le.
  4. Ajoutez un serveur qui lit une variable absente du `.env`, puis inspectez-le.
- **Attendu** :
  - étape 1 : « Ceci ressemble à une commande, pas à une adresse… » ; rien n'est enregistré ;
  - étape 2 : « Le serveur « fs » n'est pas un serveur Streamable HTTP : le Studio ne l'enregistre pas. » ;
  - étape 3 : « La connexion a échoué. » en moins de 20 secondes, avec le message du serveur replié ;
  - étape 4 : « Jeton absent », et l'inspection répond sans contacter le serveur.

### V20 — Pi Web voit les mêmes serveurs

- **Action** : dans Pi Web, ouvrez une session sur `/workspace/packs/essai`, puis les Réglages › MCP.
- **Attendu** : le serveur `openalex` du pack est listé dans la partie projet, avec le même état. Les serveurs globaux désactivés dans le pack depuis le Studio y apparaissent désactivés pour ce projet.

### Lot 4 — Valider, publier, exporter

### V25 — Importer un dossier de skill complet

À faire avant V21 si le pack n'a pas encore de skill.

- **Action** : rubrique **Skills**, « Importer », mode « Un dossier de skill complet ». Choisissez le dossier d'une skill (celui qui contient `SKILL.md`), ou déposez-le dans le cadre. Importez, puis ouvrez la skill.
- **Attendu** :
  - avant l'import : le nombre de fichiers et leur taille, la liste des fichiers, et un avertissement si le dossier contient des scripts ;
  - après : « La skill « … » est importée (n fichier(s)). », puis la skill s'ouvre sans erreur, ses liens vers `references/…` compris ;
  - un dossier sans `SKILL.md` à sa racine est refusé avec un message clair.
- **Commande** :

  ```powershell
  studio find /workspace/packs/essai/.pi/skills -type f
  studio git -C /workspace/packs log --format="%an | %s" -1
  ```

  On attend tous les fichiers du dossier (sans `.DS_Store` ni `__pycache__`) et un seul enregistrement « Importe skill … ».

### V21 — Valider le pack

- **Action** : dans le pack `essai`, cliquez sur « Valider » dans l'en-tête. Puis désactivez la variable du jeton d'un serveur (retirez-la du `.env`, redémarrez) et validez de nouveau.
- **Attendu** :
  - une ligne par contrôle, « OK », « À vérifier » ou « Bloquant » ; la ligne des serveurs MCP nomme chaque serveur actif et son nombre d'outils ;
  - un lien vers la rubrique concernée sur chaque ligne qui n'est pas « OK » ;
  - après la variable retirée : « … : la variable du jeton n'est pas définie dans le conteneur » en « À vérifier ».

### V22 — Publier une version

- **Action** : « Valider », puis « Publier une version… ». Écrivez une note, cochez « Publier malgré les points à vérifier » s'il le faut, puis publiez. Recommencez ensuite avec « Version majeure ».
- **Attendu** :
  - « Version 0.x publiée. », le numéro de l'en-tête mis à jour ;
  - le statut passe à « Validé » seulement si toutes les lignes étaient « OK » ;
  - dans l'Historique, « Versions publiées » montre les versions avec leur note.
- **Commande** :

  ```powershell
  studio git -C /workspace/packs tag -n9 --list "essai/v*"
  studio git -C /workspace/packs log --format="%an | %s" -3
  ```

### V23 — Exporter

- **Action** : « Exporter », choisissez une version, téléchargez. Recommencez en cochant « Inclure les résultats des campagnes de tests ». Ouvrez les deux archives dans l'Explorateur Windows.
- **Attendu** :
  - un dossier `essai-v0.x` avec `AGENTS.md`, `.pi/` (consignes, skills, `mcp.json`), `tests/` et `.studio/pack.json` ;
  - `.studio/runs/` seulement dans la seconde archive ;
  - une modification enregistrée **après** la publication n'apparaît pas dans l'archive de cette version ;
  - aucune valeur de jeton dans `.pi/mcp.json` (seulement `${NOM_DE_LA_VARIABLE}`).

### V24 — Le pack exporté fonctionne sans le Studio

- **Action** : copiez l'archive dans le conteneur, décompressez-la (l'image n'a pas `unzip`, Python s'en charge), puis lancez Pi en ligne de commande dedans (`-it` pour pouvoir lui écrire) :

  ```powershell
  docker compose -f compose.dev.yml cp .\essai-v0.1.zip pi-studio:/tmp/
  docker compose -f compose.dev.yml exec -it pi-studio sh -c "cd /tmp && python3 -m zipfile -e essai-v0.1.zip . && cd essai-v0.1 && pi"
  ```

  Pi demande d'approuver le dossier : acceptez. Puis demandez « Quelles skills et quels outils MCP as-tu ? ».
- **Attendu** : Pi cite les skills du pack et les outils `mcp__…` de ses serveurs (le jeton est lu dans la variable d'environnement du conteneur).

### V26 — Supprimer une campagne

- **Action** : Tests › Campagnes, ouvrez une campagne terminée, cliquez sur « Supprimer ». Cochez « Supprimer aussi ses … session(s) de test dans Pi Web », confirmez. Essayez aussi « Supprimer » pendant qu'une campagne tourne.
- **Attendu** :
  - la campagne disparaît de la liste et de la Comparaison ; dans Pi Web, ses sessions `[test] …` ont disparu de la barre latérale ;
  - pendant qu'une campagne tourne, « Supprimer » est grisé ;
  - l'Historique du pack montre « Supprime la campagne … ».

### V27 — Modifier le nom, l'identifiant et la description d'un pack

- **Action** : dans l'en-tête de l'atelier, cliquez sur « Modifier » à côté du nom du pack (ou Configuration › Identifiant › « Modifier »). Changez le titre, la description et l'identifiant, puis enregistrez. Ouvrez ensuite l'ancienne adresse `/studio/<ancien-identifiant>`.
- **Attendu** :
  - l'atelier s'ouvre à la nouvelle adresse, dans la même rubrique, avec le nouveau titre ;
  - l'ancienne adresse mène au pack renommé ;
  - Historique : « Renomme le pack … en … » en tête, et toutes les versions d'avant (jusqu'à « Crée le pack ») ; les versions publiées avant le renommage sont toujours listées et s'exportent ; l'historique d'une skill remonte avant le renommage ;
  - le renommage est refusé, avec un message clair, pendant une campagne, quand des fichiers ont été modifiés hors du Studio, ou vers l'identifiant d'un autre pack ;
  - un identifiant qui a déjà servi à un pack publié puis renommé ou supprimé est refusé (ses versions publiées portent ce nom).

### V28 — Supprimer un pack

- **Action** : Configuration › « Supprimer le pack ». Essayez d'abord sur un pack au statut « Validé » ou avec une version publiée, puis sur un pack d'essai : saisissez son identifiant et confirmez.
- **Attendu** :
  - pour un pack validé ou publié, un avertissement rouge « Attention : ce pack est peut-être utilisé » ;
  - le bouton reste grisé tant que l'identifiant saisi n'est pas exact ;
  - après suppression : retour à la liste des packs avec « Le pack … a été supprimé », le pack n'y est plus ;
  - pendant une campagne, la suppression est refusée ;
  - côté dépôt (`studio git -C /workspace/packs log --oneline -3`) : « [<pack>] Supprime le pack » ; `git tag` montre toujours les versions publiées.

### V29 — Discuter avec l'agent du pack

- **Action** : dans un pack dont le modèle par défaut est llama.cpp, ouvrez « Discuter », cliquez sur « Nouvelle conversation » et posez deux questions à la suite. Rechargez la page. Cliquez sur « Ouvrir dans Pi Web ». Revenez au Studio et supprimez la conversation (×).
- **Attendu** :
  - l'agent répond au fil de l'eau, avec les cartes d'outils comme dans Pi Web ; la deuxième réponse tient compte de la première ;
  - le modèle affiché sous la zone de saisie est celui du pack ; on peut le changer pour la conversation ;
  - après rechargement, la conversation est dans la liste (titrée par la première question) et rouverte ;
  - dans Pi Web, la même conversation, nommée « [chat] <pack> · <vous> · <date> », dans le dossier du pack ;
  - les sessions de test « [test] … » n'apparaissent pas dans la liste « Discuter » ;
  - après suppression, elle disparaît du Studio et de Pi Web.

### V30 — La grille d'évaluation sous les yeux

- **Action** : Tests › Suites, dépliez « Grille d'évaluation des réponses ». Passez à l'onglet Campagnes, ouvrez un cas d'une campagne terminée.
- **Attendu** :
  - la grille est dépliée dans les deux onglets (elle garde l'état choisi, même après rechargement) ;
  - chaque critère dit où vérifier ; « Outils utilisés » du cas montre bien les résultats des outils à comparer avec la réponse ;
  - elle n'apparaît pas dans l'onglet Comparaison.

### V31 — Relancer des cas sans refaire la campagne

- **Action** : lancez une campagne avec Albert API sur une suite assez longue pour déclencher des erreurs 429. Une fois terminée, cliquez sur « Relancer » sur la ligne d'un cas en erreur ; puis sur « Relancer les N cas en échec ». Ouvrez un cas déjà jugé et cliquez sur « Relancer ».
- **Attendu** :
  - aucune nouvelle campagne dans la liste : les cas relancés repassent « En attente » puis « En cours » dans la même campagne, qu'on peut arrêter ;
  - un cas relancé affiche « 2 essais » et « Essai n° 2, relancé le … par … » ;
  - relancer un cas jugé demande confirmation, puis efface son verdict ;
  - si le pack a été modifié depuis la campagne, un avertissement le dit, et le cas indique la version sur laquelle il a été rejoué ;
  - Comparaison : la campagne n'a qu'une colonne, avec les nouveaux résultats ;
  - Historique : « Campagne …, relance : N cas, … ».

### V32 — L'avis du juge IA

- **Prérequis** : `openai/gpt-oss-120b` est un modèle du provider « Albert API » dans Pi Web (Providers).
- **Action** : ouvrez une campagne terminée, ouvrez un cas dont la réponse est fausse, cliquez sur « Demander l'avis de l'IA ». Puis « Reprendre cet avis ». Enfin, dans l'en-tête, « Faire évaluer par l'IA (N cas) ».
- **Attendu** :
  - après 10 à 60 s, un verdict proposé, un résumé, « D'où vient le problème » et ce qui manque ou est faux par rapport à l'attendu ; les critères de la grille se déplient ;
  - « Reprendre cet avis » coche le verdict et ajoute « Avis IA : … » au commentaire ; rien n'est enregistré avant « Enregistrer les verdicts » ;
  - un badge pointillé « IA : … » sur la ligne de chaque cas évalué ;
  - l'évaluation de la campagne avance (« Avis de l'IA : 2 / 5 ») et ne reprend pas les cas qui ont déjà un avis ;
  - sans le modèle configuré, un message clair, et rien ne démarre ;
  - Historique : « Avis du juge IA (Albert API/openai/gpt-oss-120b) sur N cas… ».

### V33 — Attendu modifié depuis un run

- **Action** : sur une campagne terminée et jugée, modifiez l'attendu d'un cas dans sa suite (Tests › Suites), enregistrez, puis rouvrez la campagne et le cas. Essayez les filtres. Ouvrez Comparaison. Enfin, « Relancer » ce cas.
- **Attendu** :
  - badge orange « Attendu modifié depuis ce run » sur la ligne, et en tête « 1 cas a un attendu modifié depuis ce run » ;
  - dans le cas : « Attendu (run) » (référence du verdict) puis « Attendu actuel » avec les ajouts soulignés et les retraits barrés ; le verdict et l'avis IA sont inchangés ;
  - le filtre « Attendu modifié » ne montre que ce cas ; « Désaccord IA / humain » montre les cas où votre verdict diffère de celui de l'IA ;
  - Comparaison : « ≠ » dans la cellule de cette campagne ;
  - après relance : le cas prend l'attendu actuel, le badge disparaît, « Attendu mis à jour à la relance du … » ;
  - boutons : ↻ ambre pour rejouer, ✦ violet pour l'IA, rouge pour supprimer ; légende sous la grille d'évaluation.

### V34 — Campagnes regroupées et jugement à vue

- **Action** : ouvrez Tests › Campagnes d'un pack qui a plusieurs campagnes, chacune lancée sur plusieurs modèles.
- **Attendu** :
  - un titre par campagne (mêmes suites), repliable, la plus récente en tête et dépliée ; sous chaque titre, une ligne par modèle ;
  - jauge colorée par lancement : vert ✓ tout jugé, orange en partie, rouge rien ; « ↻ N » pour les cas en échec ; le titre montre « ● N » lancements à juger.

### V35 — Comparaison par campagne et synthèse IA

- **Action** : Comparaison, choisissez une campagne. Passez de « Synthèse » à « Par cas », cochez « Compléter avec l'avis IA » puis « Seulement les cas où les modèles divergent ». Cliquez sur « ✦ Synthèse IA ».
- **Attendu** :
  - « Synthèse » : une ligne par modèle (son dernier lancement), barre empilée, OK, jugés, durée ; tri par colonne ;
  - « Par cas » : une grille compacte de carrés colorés, l'avis IA en pointillé, les cas qui départagent seulement si demandé ;
  - la synthèse arrive en une à deux minutes, en six sections ; elle est gardée, et marquée « Dépassée » après un nouveau verdict ;
  - Historique : « Synthèse IA de la campagne … ».

### V36 — Tests en plusieurs tours et contexte (S2)

- **Action** : dans une suite, renseignez pour CADRAGE-10 la requête « revue sur l'IA dans les bibliothèques » et la relance « 1c, 2a, 3 a+d+e, 4 OK » ; pour un autre cas, un contexte `niveau: doctorant; finalité: thèse`. Lancez une campagne.
- **Attendu** :
  - le fichier de la suite a deux colonnes de plus, et seulement si un cas les utilise ;
  - CADRAGE-10 se joue en deux tours dans la même session ; le cas montre « 2 tour(s) sur 2 menés à terme » et l'échange tour par tour ; le fichier de cas montre les deux tours ;
  - le cas avec contexte montre « contexte joint » sur le premier message, et l'agent ne redemande pas le niveau ;
  - si un tour échoue avant la dernière relance (429), le cas est « Incomplet » et « Relancer les cas en échec » le reprend.

### V37 — Attendu modifié : onglets et test supprimé (S4)

- **Action** : dans `literature-review-banc-essai`, ouvrez SOCLE-05 dans les runs du 06/11 et du 15/11, puis SOCLE-02. Supprimez un cas d'une suite et rouvrez une campagne qui l'a joué.
- **Attendu** : SOCLE-05 porte le badge, avec les onglets « Attendu (run) » (ouvert) et « Attendu actuel » ; SOCLE-02 ne le porte pas ; le cas supprimé porte « Test supprimé ou renommé depuis ce run ». Aucun fichier de `.studio/runs` ne change.

### V38 — Mermaid dans le chat et les cas (S3)

- **Action** : dans « Chatbot », demandez à l'agent une carte mentale du protocole (`mindmap`) ; puis un bloc volontairement invalide. Jouez un cas de test qui produit une carte.
- **Attendu** : la carte s'affiche, avec « Copier le code » et « SVG » ; le bloc invalide montre « Diagramme Mermaid invalide », le message d'erreur et le code ; le fichier du cas contient « ## Diagrammes Mermaid » avec `mermaid : rendu` ou `mermaid : erreur (…)` ; la vue du cas résume les diagrammes.

### V39 — « Mon contexte » dans le chat (S1)

- **Action** : dans « Chatbot », ouvrez « Mon contexte », choisissez un niveau et une finalité, enregistrez. Nouvelle conversation, posez une question de cadrage (comme CADRAGE-03), puis un deuxième message. Modifiez le contexte, envoyez un troisième message. Rechargez la page, puis ouvrez la conversation dans Pi Web.
- **Attendu** :
  - le premier et le troisième messages portent la pastille « contexte joint » (le contexte au survol), pas le deuxième ;
  - l'agent ne demande plus le niveau ;
  - le contexte est retrouvé après rechargement et dans une autre session ;
  - Pi Web montre aussi la pastille, pas le bloc brut.

### V40 — Les extensions du pack

- **Action** : ouvrez la rubrique « Extensions » du pack de revue de littérature, puis lancez un cas de test qui utilise l'outil de l'extension.
- **Attendu** : l'extension est « Chargée », son point d'entrée et ses fichiers s'affichent, ses outils et commandes sont listés ; une remarque apparaît si elle pose des questions à l'utilisateur ou a des dépendances npm ; le cas de test appelle bien son outil (« Outils utilisés »).

### V41 — Tests d'usage

- **Action** : dans « Chatbot », menez une conversation de bout en bout, cliquez sur « Évaluer cette conversation », cochez une anomalie critique, notez quelques critères, remplissez un champ libre, enregistrez. Faites évaluer la même conversation par un collègue. Ouvrez Tests › « Tests d'usage », puis « Modifier la grille ».
- **Attendu** :
  - la conversation porte « Bloquant » dans la liste ; sans anomalie, « Évaluée (N) » ;
  - « Mon évaluation » rouvre la vôtre, préremplie ; votre collègue a la sienne ;
  - le rapport montre l'anomalie en tête, la répartition par critère, les commentaires regroupés, et l'échange copié dans chaque évaluation ;
  - une grille modifiée s'applique aux nouvelles évaluations ; les anciennes gardent leurs libellés ;
  - Historique : « Évaluation d'usage de « … » (bloquante) ».

### V3 et V4 — Au déploiement

Ces deux vérifications demandent le proxy d'authentification (Traefik avec forward-auth). Elles se font donc **au déploiement**, pas en local :

- **V3** : un compte par personne, chaque version enregistrée sous le bon nom ;
- **V4** : sans le proxy de confiance, un en-tête d'identité ajouté à la main est ignoré.

La procédure de déploiement et ces deux vérifications sont dans [DEPLOY-VPS.md](DEPLOY-VPS.md) (Traefik avec authentification basique, sans forward-auth).

---

## 7. En cas de problème

| Symptôme | Que faire |
|---|---|
| `port is already allocated` au démarrage | Un autre programme utilise le port 30141. Fermez-le, ou remplacez `127.0.0.1:30141:30141` par `127.0.0.1:30142:30141` dans `compose.dev.yml` et ouvrez <http://localhost:30142>. |
| Le build échoue sur `npm ci` ou `fonts.googleapis.com` | La machine n'atteint pas Internet, ou un proxy d'établissement filtre. Réessayez depuis un autre réseau, ou demandez les réglages du proxy. |
| `studio curl … /v1/models` ne répond pas | llama.cpp n'écoute que sur `127.0.0.1` : relancez-le avec `--host 0.0.0.0`, et autorisez-le dans le pare-feu Windows (réseaux privés). |
| `bad interpreter` ou `\r` dans le journal | Le script a reçu des fins de ligne Windows. Normalement l'image les corrige d'elle-même ; sinon, relancez avec `docker compose -f compose.dev.yml build --no-cache`. |
| Le bandeau « Pi ne chargera pas… » s'affiche | Lancez `studio cat /root/.pi/agent/trust.json`. Si `/workspace/packs` n'y figure pas, redémarrez le conteneur et lisez les lignes `[trust]` du journal. |
| Tout semble incohérent | Arrêtez, supprimez le dossier `dev`, puis relancez `docker compose -f compose.dev.yml up --build`. |

Pour rapporter un problème, joignez le journal du conteneur :

```powershell
docker compose -f compose.dev.yml logs --tail 200 > journal.txt
```

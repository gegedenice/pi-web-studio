# STUDIO-NOTES.md — PI Studio, notes de l'agent de code

Journal de travail associé à [STUDIO.md](STUDIO.md). Session 1 (2026-10-14) : lecture et cadrage. Session 2 : décisions ci-dessous, puis lot 1.

## 0. Décisions (relecture du 2026-10-14)

| # | Décision |
|---|---|
| Q1 | Un seul dépôt Git pour tous les packs. |
| Q2 | `APPEND_SYSTEM.md` par défaut ; `SYSTEM.md` en mode avancé. |
| Q3 | Pousser la branche `studio` est attendu. Jamais de push sur `main`, jamais de push forcé. « Pas de push » vaut pour le dépôt des packs (§10.5 de STUDIO.md corrigé). |
| Q4 | **MCP intégré de Pi (`.pi/mcp.json`)**, pas pi-mcp-adapter. Serveurs en exposition **`direct`** (modèle cible : petit modèle local). §1 et lot 3 de STUDIO.md mis à jour. Rien à coder pour le MCP au lot 1. |
| Q5 | « Lot 6 » = déploiement. `PI_WEB_PASSWORD` gardé tel quel. |
| Q6 | Identité inconnue : auteur de repli + avertissement dans les journaux du serveur, jamais de refus. |
| Q7 | Traduction du Studio seulement. `/studio` en français par défaut, sans changer la langue du reste de pi-web. |
| Q8 | Zone de texte avec aperçu, sans numéros de ligne ni CodeMirror. Tab et Ctrl/Cmd+S gérés. |
| Q9 | Couleurs et composants de pi-web ; de la maquette, la structure et le parcours. |
| Q10 | Bouton dans la barre latérale. `STUDIO_HOME=true` : `/` ouvre le Studio, ou Pi Web après « Retour à Pi Web » (correctif du 2026-10-16, §10). |
| Q11 | `git init` idempotent avec un `.gitignore` minimal. |
| Q12 | Import d'un `SKILL.md` seul (collé ou téléversé). |
| Q13 | Agents et Exporter masqués ; « Valider » affiche la liste de validation. |
| Q14 | Historique au niveau du pack inclus au lot 1 (restauration d'une skill supprimée). |
| Q15 | Bandeau « Modifié en dehors du Studio » avec « Conserver » (commit) et « Annuler » (restauration), au lot 1. Les deux créent un nouveau commit. |
| Q16 | Modèle par défaut du pack dans `.pi/settings.json`. V8 conservé. |
| M1–M6 | Modifications amont acceptées. |

**Note pour le lot 2 (rien à coder au lot 1).** Les sessions de test auront un jeu d'outils restreint par défaut : `read` et les outils MCP, sans `write`, `edit` ni `bash`. Le pack pourra l'élargir (réglage à définir au lot 2). `read` reste indispensable : sans `read` ni `bash`, Pi n'ajoute pas les skills au prompt système (écart E7).

Sources lues : `STUDIO.md`, `AGENTS.md`, `CONTEXT.md`, `CONTRIBUTING.md`, `docs/` (i18n, release, terminal, worktrees, `docs/agents/*`, ADR 0001 à 0006), les six captures de `docs/studio/maquette/`, le code de `lib/`, `proxy.ts`, `app/` et `hooks/useI18n.tsx`.

Les docs de Pi et de l'adaptateur viennent des paquets npm eux-mêmes (`npm pack`, rien n'est installé dans le dépôt) :

- `@earendil-works/pi-coding-agent@1.2.0`, la version épinglée dans `package.json` : `docs/configuration.md`, `security.md`, `settings.md`, `skills.md`, `mcp.md`, `cli.md`, ainsi que `dist/core/skills.js`, `trust-manager`, `system-prompt.js` et `utils/frontmatter.js` ;
- `pi-mcp-adapter@5.3.0`, la dernière version, publiée le 2026-10-13 : `docs/configuration.md`, `servers.md`, `auth.md` et `pi-builtin-comparison.md`.

Le dépôt n'avait pas de `node_modules`. Il faudra lancer `npm ci` avant de coder.

---

## 1. Carte des modules réutilisables de `lib/`

Convention du dépôt pour les tests : `node --test` charge les modules TypeScript avec `jiti` (`createJiti(import.meta.url, { alias: { "@": process.cwd() } })`). Les routes API se testent en important `route.ts` et en lui passant un `NextRequest` (voir `app/api/git/diff/route.test.mjs`). Dans `lib/studio/`, les imports seront relatifs pour que les tests restent simples.

### 1.1 Sessions (surtout pour le lot 2)

| Fichier | Fonctions clés | Usage Studio |
|---|---|---|
| `lib/rpc-manager.ts` | `startRpcSession()`, `AgentSessionWrapper` (`send()`, `isRunning()`, `shutdown()`), `getRpcSession()`, `getRunningRpcSessionIds()`, `destroyRpcSessionsForCwd()`, `resolveActiveToolNames()` | Point d'entrée pour exécuter un cas : une session neuve, `cwd` = le pack, un modèle explicite. `app/api/agent/new/route.ts` montre l'appel complet (`cwd`, `provider`, `modelId`, `toolNames`, `thinkingLevel`). |
| `lib/agent-event-stream.ts`, `agent-event-wire.ts` | flux d'événements de session (SSE) | Suivi en temps réel d'une campagne (lot 2). |
| `lib/session-reader.ts` | `listAllSessions()`, `openSessionManager()`, `getSessionEntries()`, `buildSessionContext()`, `resolveSessionPath()`, `readSessionHeader()` | Relire le `.jsonl` d'un cas terminé pour exporter le transcript (`tests/transcript.ts`). |
| `lib/normalize.ts` | `normalizeToolCalls()` | Normaliser les appels d'outils avant l'export Markdown. |
| `lib/session-title.ts` | `generateSessionTitle()` | Inutile au Studio. Les sessions de test seront nommées `[test] …`. |
| `lib/session-links.ts` | lien `?session=<id>` | Bouton « Ouvrir la session » de la revue (lot 2). |
| `lib/project-trust.ts` | `getProjectTrustStatus()`, `mayReadProjectConfigNow()`, `trustProject()`, `projectTrustReloadOptions()` | Savoir si Pi chargera bien les `.pi/*` d'un pack. Le résultat s'affiche dans Configuration et dans la validation (§2, écart E4). |
| `lib/skills-service.ts` | `loadSkillsWithInstallInfo(cwd)` (`DefaultResourceLoader` du SDK) | Contrôle « vu par Pi » : les skills que le runtime charge réellement dans le pack, avec ses diagnostics. |

### 1.2 Modèles

| Fichier | Fonctions clés | Usage Studio |
|---|---|---|
| `GET /api/models?cwd=` (`app/api/models/route.ts`) | `{ models, modelList, defaultModel, … }` | Liste des modèles proposés dans Configuration (modèle par défaut du pack) et, au lot 2, au lancement d'une campagne. On n'écrit rien de nouveau. |
| `lib/model-scope.ts` | `resolveVisibleModels()`, `orderSelectorModels()` | Mêmes règles d'`enabledModels` que pi-web. |
| `lib/default-preferences.ts` | `projectSettingsPath()`, `shadowingProjectKeys()`, `isThinkingLevel()` | Le modèle par défaut du pack s'écrit dans les clés `defaultProvider` / `defaultModel` du `.pi/settings.json` du pack. On reprend les mêmes noms de clés et la même validation. `writeDefaultPreferences()` écrit le fichier global : à ne pas utiliser ici. |
| `components/ModelSelector.tsx`, `SelectorRow.tsx` | sélecteur de modèle | Réutilisable tel quel (sans étoile : on ne passe pas `onSetDefault`). |
| `components/ModelsConfig.tsx`, Settings › Models | providers, `models.json`, test de modèle | La rubrique *Providers* du Studio y renvoie (section `models` de `lib/settings-navigation.ts`). |

### 1.3 Fichiers et sécurité des chemins

| Fichier | Fonctions clés | Usage Studio |
|---|---|---|
| `lib/path-security.ts` | `isPathWithinRoots()`, `isExistingPathWithinRoots()`, `hasParentDirectorySegment()`, `resolveRealRoots()` | Le cœur de `lib/studio/paths.ts`. L'unique racine est `STUDIO_PACKS_DIR`, résolue en chemin réel. On refuse `..`, puis on contrôle le préfixe après `realpath`. AGENTS.md exige de garder `isPathWithinRoots()` comme seule implémentation : on le réutilise, on ne le copie pas. |
| `lib/linked-directory.ts` | liens de répertoire sortant des racines | Modèle à suivre pour refuser les liens symboliques sortants d'un pack. |
| `lib/regular-file.ts` | `readRegularFileText(path, maxBytes)` | Lit uniquement les fichiers ordinaires, avec une taille plafonnée : AGENTS.md, SYSTEM.md, SKILL.md, `pack.json`. |
| `lib/atomic-file.ts` | `writePrivateFileAtomicSync()` | Écriture atomique, mais en mode 0600. Il faut une variante qui conserve le mode du fichier (0644 pour un fichier versionné). Elle ira dans `lib/studio/files.ts`, sans toucher l'amont. |
| `lib/key-serializer.ts` | `serializeByKey(storeKey, key, task)` | Sérialise toutes les écritures et opérations Git sur le dépôt des packs, avec une seule clé pour `STUDIO_PACKS_DIR`. Cela évite les conflits sur `index.lock` et les commits mélangés entre deux utilisatrices. |
| `lib/json-response.ts` | `jsonResponse()` | Réponses JSON des routes Studio. |
| `lib/jsonc.ts` | lecture JSON tolérante | Lecture de `.pi/settings.json`, que l'intégratrice peut éditer à la main. |
| `lib/file-access.ts`, `allowed-roots.ts` | `getAllowedFileRoots()`, `allowFileRoot()` | Ne servent pas aux routes Studio, qui ont leur propre racine. Au lot 2, « Ouvrir la session » passe par la vue pi-web. Les cwd des sessions y sont autorisés d'office. |
| `components/MarkdownBody.tsx`, `FrontmatterCard.tsx`, `lib/markdown.ts` | rendu Markdown avec plugins, carte de frontmatter | Aperçu de l'éditeur Markdown. |
| `lib/delimited-table.ts` | parsing tolérant des tableaux CSV/TSV | Exemple de style de parsing tolérant pour `tests/parse.ts` (lot 2). Le format Markdown impose malgré tout un parseur dédié. |

### 1.4 Git

| Fichier | Fonctions clés | Usage Studio |
|---|---|---|
| `lib/git-changes.ts` | helper interne `git(cwd, args)` (`execFile("git", ["-C", cwd, …])`, timeout de 10 s, `LC_ALL=C`), `getGitStatus()`, `getGitFileDiff()` | **Modèle à suivre, sans nouvelle dépendance** : `lib/studio/git.ts` appellera le binaire `git` par `execFile`, comme pi-web. Ni `simple-git` ni `isomorphic-git`. `getGitStatus(packDir)` sert aussi à détecter les modifications non enregistrées faites hors Studio. |
| `lib/git-status.ts` | `parseGitPorcelainV1()`, `classifyGitStatus()` | Lecture de `git status --porcelain=v1 -z`. |
| `lib/worktree.ts` | `resolveProject()`, `invalidateProjectCache()` | Regroupement des sessions par projet. Les sessions d'un pack se regrouperont sous le dépôt des packs (à prendre en compte pour le filtre `[test]` du lot 2). |
| `lib/paths.ts` | `samePath()`, `toNativePath()`, `toSlashPath()` | Comparer les chemins renvoyés par Git. |

### 1.5 Authentification et sécurité des requêtes

| Fichier | Fonctions clés | Usage Studio |
|---|---|---|
| `proxy.ts` | middleware Next : hôte autorisé, mot de passe (`PI_WEB_PASSWORD`, cookie ou Basic), throttle | **Réutilisé tel quel pour `/api/studio/*`**, déjà couvert par le matcher `/api/:path*`. Attention : le matcher ne couvre **pas** `/studio`. Voir la modification amont M1 au §3.2. |
| `lib/request-security.ts` | `isApiRequestAllowed()`, `isApiRequestHostAllowed()` | Contrôle d'origine et d'hôte (`PI_WEB_ALLOWED_HOSTS`), appliqué par `proxy.ts`. |
| `lib/web-auth.ts`, `lib/auth-throttle.ts` | `isWebPasswordEnabled()`, `isValidWebSessionToken()`… | Inchangés. L'identité Studio (§6 de la spec) s'ajoute à cette authentification sans la remplacer. |
| `lib/project-command-env.ts` | `sanitizeProjectCommandEnvironment()` | Rien au lot 1. À reprendre si le Studio lance un jour un processus. |

### 1.6 i18n

| Fichier | Fonctions clés | Usage Studio |
|---|---|---|
| `lib/i18n/types.ts` | `Locale = "en" \| "zh-CN" \| "zh-TW"`, `LocalePlugin` | Ajout de `"fr"`. |
| `lib/i18n/registry.ts` | `localePlugins`, `getLocalePlugin()`, `getSupportedLocales()`, `resolveBrowserLocale()` | Enregistrement de `frLocale`, `fr*` → `fr`, fusion des messages Studio. |
| `lib/i18n/format.ts` | `translateMessage()`, `interpolateMessage()`, `formatRelativeTime()`, `formatUpdatedTime()` | Toutes les chaînes Studio passent par `t()`. Les dates « dernière modification » s'affichent avec `formatUpdatedTime()`. |
| `hooks/useI18n.tsx` | `I18nProvider`, `useI18n()` ; `readInitialLocale()` accepte une **liste en dur** `en \| zh-CN \| zh-TW` | Remplacer cette liste par `getLocalePlugin(stored)`, sinon une locale `fr` enregistrée est ignorée. Le provider n'est monté que dans `app/page.tsx` : les pages `/studio` doivent le monter elles-mêmes. |
| `lib/i18n/messages/en.ts` (1 432 clés) | | Voir la question Q7 sur l'étendue de la traduction française. |

### 1.7 Skills et frontmatter

| Fichier ou export | Fonctions clés | Usage Studio |
|---|---|---|
| SDK : `parseFrontmatter` (`@earendil-works/pi-coding-agent`) | parseur YAML `yaml`. Le frontmatter doit commencer au premier octet (après un BOM éventuel) et se ferme au premier `\n---`. | **Parseur de référence pour la validation**, pour réagir exactement comme Pi. Une erreur YAML lève une exception : on la convertit en message français avec numéro de ligne. |
| `lib/frontmatter.ts` | `parseFrontmatter()` (js-yaml, silencieux en cas d'erreur) | Affichage seulement, ne sert pas à valider : son comportement diffère de celui de Pi. |
| `lib/skill-frontmatter.ts` | `setDisableModelInvocation()` : édition chirurgicale d'une clé | Modèle pour réécrire `name` et `description` sans casser le reste du YAML (formulaire et renommage). |
| `app/api/skills/**`, `components/SkillsConfig.tsx` | Settings › Skills | Ne servent pas directement : le Studio a sa propre édition. Le panneau reste utile à l'intégratrice. |

### 1.8 Interface réutilisable

- `components/SettingsUi.tsx` fournit des blocs sans état, qui prennent tous leurs libellés en props : `ConfigDetailGrid`, `ConfigFooterStatus`, `ConfigScopeTag`… Ils servent pour la colonne « Détails » de la maquette.
- `lib/stacked-dialog.ts` : gestion d'Échap et du focus des dialogues (confirmation de suppression, import de skill).
- `components/SidebarToast.tsx` : toast « Enregistré », avec un « Annuler » éventuel.
- Thème : tokens `--bg`, `--bg-panel`, `--border`, `--text*`, `--accent`… de `app/globals.css`. Voir la question Q9.

---

## 2. Vérification des chemins Pi et pi-mcp-adapter (§1 de STUDIO.md)

### 2.1 Tableau corrigé (Pi 1.2.0, pi-mcp-adapter 5.3.0)

| Fichier ou dossier | Lu par | Confiance projet requise ? | Statut par rapport à la spec |
|---|---|---|---|
| `AGENTS.md` (aussi `AGENTS.override.md`, `CLAUDE.md`), dans le cwd **et ses dossiers parents** | Pi | Non | ✅ Conforme. Attention aux parents (écart E6). |
| `.pi/SYSTEM.md` | Pi | Oui | ✅ Remplace le préambule, la liste des outils, les règles et les docs. Le contexte, les skills et le cwd restent ajoutés (écart E7). |
| `.pi/APPEND_SYSTEM.md` | Pi | Oui | ✅ Ajouté en section `addendum`. |
| `.pi/settings.json` | Pi | Oui (sa seule présence rend le dossier « à confier ») | ✅ Conforme. Clés : `defaultProvider`, `defaultModel`, `defaultThinkingLevel`, `defaultTools`, `packages`… |
| `.pi/skills/<nom>/SKILL.md` (+ `references/`, `scripts/`, `assets/`) | Pi | Oui | ✅ Découverte récursive. `.agents/skills/` est aussi lu, dans le cwd et ses parents. |
| `.pi/mcp.json` | **MCP intégré à Pi** (et l'adaptateur, qui le traduit) | Oui | ⚠️ **Absent de la spec** (écart E1). |
| `.mcp.json` | **pi-mcp-adapter uniquement** | Pas pour Pi. L'adaptateur exige la confiance projet **et** sa propre approbation | ⚠️ Ignoré par Pi s'il n'y a pas d'adaptateur (écarts E1 à E3). |
| `.pi/mcp-adapter.json` | pi-mcp-adapter | Approbation de l'adaptateur | ✅ Les surcharges projet passent par `mcpServers.<nom>.disabled: true`, la clé qu'écrit `/mcp-adapter disable`. |
| `~/.pi/agent/trust.json` | Pi **et pi-web** | n/a | ✅ Format `{ "<chemin réel>": true \| false }`. Une décision vaut pour le dossier et **tout ce qu'il contient**. |
| `defaultProjectTrust` (`~/.pi/agent/settings.json`) | Pi CLI uniquement | n/a | ⚠️ **Ignoré par pi-web** (écart E4). |
| `PI_CODING_AGENT_DIR` | Pi et pi-web (via `getAgentDir()` du SDK) | n/a | ✅ Confirmé (`docs/environment-variables.md`). |

### 2.2 Écarts à trancher

**E1 — Pi 1.2 a son propre MCP, et pi-web le gère déjà.** Depuis Pi 0.99, l'extension intégrée `mcp` lit `~/.pi/agent/mcp.json` et `.pi/mcp.json`, en Streamable HTTP ou stdio ; elle refuse SSE. pi-web 0.12 l'a branchée complètement (ADR 0006) : Settings › MCP (liste, ajout par collage, activation, test, OAuth), un `McpHost` par session (connexion au premier prompt, environnement nettoyé, confiance relue à chaque prompt) et le statut de chaque serveur. pi-mcp-adapter est une extension tierce, qui **remplace** le MCP intégré quand elle est installée.

- Dans les sessions pi-web, le `McpHost` passe alors inactif (`docs/agents/mcp-runtime.md`). L'adaptateur connecte les serveurs avec son propre transport, qui hérite de l'environnement complet par défaut (`inheritEnv: true`), `PI_WEB_PASSWORD` compris.
- À l'installation, l'adaptateur ajoute de lui-même `"-builtin:mcp"` à `~/.pi/agent/settings.json`. Settings › MCP de pi-web affiche alors le MCP intégré comme désactivé.
- **Proposition** : discuter au lot 3 l'usage du MCP intégré (`.pi/mcp.json`) à la place de l'adaptateur (`.mcp.json`). On réutilise ainsi ce qui existe (principe 4). Il manque `lifecycle`, `protocolVersion`, `directTools`, `includeTools` et `excludeTools`, qui ont pour équivalents `exposure` et `toolExposure`. Question Q4.

**E2 — Politique « Streamable HTTP uniquement ».** Avec l'adaptateur, un `url` donne du « StreamableHTTP avec repli SSE » : l'adaptateur se replie seul sur SSE si l'endpoint refuse Streamable HTTP (404, 405, 406, 415). Le Studio peut refuser `command` et `type: "sse"`, mais il ne peut pas empêcher ce repli par la configuration. Le MCP intégré, lui, refuse SSE.

**E3 — Approbation des serveurs projet par l'adaptateur.** Même dans un projet de confiance, un serveur de `.mcp.json` doit être approuvé une fois par l'utilisateur dans une session interactive. En mode print, JSON ou RPC, il est **ignoré**. Pour une session non interactive, il faut `"settings": { "projectServers": "allow" }` dans la configuration **globale** de l'adaptateur (`~/.pi/agent/mcp-adapter.json`). La valeur n'est pas acceptée dans un fichier projet.

On ne sait pas comment l'adaptateur voit une session pi-web, qui a une UI d'extension. Il peut ouvrir un dialogue d'approbation qui bloquerait une campagne de tests. À vérifier en local (V6).

**E4 — Confiance du dossier des packs.** pi-web n'utilise que les décisions de `trust.json`, exactes ou héritées d'un parent (`lib/project-trust.ts`). Il **ignore `defaultProjectTrust`** (ADR 0006, « Consequences »).

L'entrypoint (§7.2, point 2) doit donc écrire `{"/workspace/packs": true}` dans `$PI_CODING_AGENT_DIR/trust.json`, avec le chemin réel, par exemple avec `new ProjectTrustStore(agentDir).set("/workspace/packs", true)` du SDK. Tous les packs en héritent. `defaultProjectTrust: "always"` ne servirait qu'au CLI.

Dans l'environnement cloud, `STUDIO_PACKS_DIR` n'est pas de confiance. Le Studio doit afficher clairement « Pi ne chargera pas les consignes ni les skills de ce pack » avec `getProjectTrustStatus()`, sans essayer de régler la confiance lui-même. Le contrôle de pi-web (`trustFreshFolderAndWrite`) refuse justement de faire confiance à un dossier parent qui contient d'autres projets.

**E5 — Skills : Pi est plus tolérant que la spec.**

- Pi ne demande pas que `name` corresponde au nom du dossier. Il ne fait qu'avertir pour un nom invalide et charge la skill quand même. Il ne la refuse que si la description manque ou si le YAML est invalide.
- La spec, plus stricte, reste compatible : on garde ses règles bloquantes.
- Le contrôle de nom de Pi (`a-z0-9-`, pas de tiret au début, à la fin ni en double) est équivalent à la regex de la spec `^[a-z0-9]+(-[a-z0-9]+)*$`.
- La validation passera par le `parseFrontmatter` du SDK, pour que « valide pour le Studio » implique « chargé par Pi ».

**E6 — `AGENTS.md` des dossiers parents.** Pi lit aussi les `AGENTS.md` des parents du cwd. Un `AGENTS.md` à la racine de `/workspace/packs`, ou dans `/workspace`, s'appliquerait à **tous** les packs et n'apparaîtrait pas dans l'export d'un pack.

Recommandation : ne jamais en créer à la racine du dépôt des packs. La validation du lot 4 avertira s'il y en a un.

**E7 — Les skills dépendent des outils actifs.** Le bloc `skills` du prompt système n'est ajouté que si `read` ou `bash` est actif (`dist/core/system-prompt.js`). Une session de test lancée en « Chat only » ou sans ces outils **ne voit aucune skill**. Le runner du lot 2 doit imposer au moins `read`. Cela concerne aussi le choix SYSTEM.md / APPEND_SYSTEM.md (Q2).

**E8 — Champs de l'adaptateur et maquette.**

- `protocolVersion` accepte `"legacy"` (par défaut), `"auto"` ou `"2026-07-28"`. La valeur `2025-11-25` de la maquette n'est pas acceptée.
- Bearer avec l'adaptateur : `"auth": "bearer", "bearerTokenEnv": "NOM_VAR"`.
- Bearer valable pour l'adaptateur **et** le MCP intégré : `"headers": { "Authorization": "Bearer ${NOM_VAR}" }` (c'est aussi ce qu'écrit `pi mcp add --bearer-token-env-var`).
- Cela répond à la question ouverte 4 de la spec, sous réserve de la vérification V7.

**E9 — Dockerfile (§7.1).**

- `PI_VERSION` doit valoir `1.2.0`. pi-web exécute le SDK épinglé en interne ; le CLI global ne sert qu'aux vérifications manuelles et doit être de la même version.
- `npm run start` écoute sur `127.0.0.1`. Il faut `start:lan` ou `bin/pi-web.js` avec ses options d'hôte.
- `PI_WEB_APP_NAME` ne change que le manifeste PWA. Le `<title>` reste « Pi Web » (`app/layout.tsx`). `app/studio/layout.tsx` peut définir son propre titre sans toucher l'amont.

Ce n'est pas l'objet du lot 1.

**E10 — OAuth et adaptateur.** L'adaptateur range ses jetons OAuth dans le trousseau du système, sans repli en clair. Cela confirme que l'OAuth est hors périmètre dans le conteneur, comme le prévoit la spec.

### 2.3 Ce qui ne peut être vérifié qu'en local

Voir la section « À vérifier en local » (§6) : V1 à V8.

---

## 3. Plan détaillé du lot 1

> Plan d'avant le développement, gardé pour mémoire. Ce qui a été réellement livré, y compris les écarts à ce plan, est au §8.

### 3.1 Choix structurants (sous réserve des questions du §5)

- **Pas de nouvelle dépendance.** Git via `execFile`, comme `lib/git-changes.ts`. YAML via le `parseFrontmatter` du SDK et `js-yaml` (déjà présent) pour sérialiser. L'éditeur est un `<textarea>` monospace avec un aperçu `MarkdownBody` : pi-web n'a pas de composant d'édition, seulement des `<textarea>` (comme dans `AgentsConfig.tsx`). CodeMirror 6 seulement si vous le demandez (Q8).
- **Un dépôt Git unique** pour `STUDIO_PACKS_DIR`, comme le propose la spec (Q1). L'historique d'un pack se lit avec `git log -- <pack>/`.
- **Commits sérialisés** par `serializeByKey`, limités à la liste de chemins (`git add -- <chemins>` puis `git commit --only -- <chemins>`). Le dépôt n'est jamais réécrit : ni `reset`, ni `rebase`, ni `push`.
- **Concurrence optimiste.** L'éditeur garde l'empreinte (sha-256) du contenu chargé. Un enregistrement dont le fichier a changé sur le disque entre-temps reçoit `409` et le message « Ce fichier a été modifié par ailleurs. Recharger ». Deux bibliothécaires peuvent ainsi travailler en même temps.
- **Restauration = nouveau commit** avec le contenu de `git show <rev>:<chemin>`.
- Les identifiants techniques (ids de commit, chemins) ne transitent que dans le JSON des API. L'interface n'affiche que « Version du 14 oct. 2026 à 15 h 20 — Géraldine — Modifie skill openalex-search ».

### 3.2 Modifications du code amont (avec justification)

| # | Fichier | Modification | Justification |
|---|---|---|---|
| M1 | `proxy.ts` | Matcher étendu à `/studio` et `/studio/:path*` (mot de passe et contrôle d'hôte, comme `/`). Les deux sorties `NextResponse.next()` des pages authentifiées passent par `withStudioHome()` (`lib/studio/home.ts`) quand `STUDIO_HOME=true` (§10). |
| M2 | `lib/i18n/types.ts` | `Locale` reçoit `"fr"` | Point d'accroche autorisé (locale `fr`), conforme à `docs/i18n.md` § 3. |
| M3 | `lib/i18n/registry.ts` | Enregistrer `frLocale`, `resolveBrowserLocale` : `fr` et `fr-*` → `fr`, fusion des messages Studio (`studioMessages.fr` et `.en`) dans les packs `fr` et `en` | Point d'accroche autorisé. La fusion évite de toucher `en.ts`, `zh-CN.ts` et `zh-TW.ts`, que l'amont modifie souvent. Les autres langues retombent sur l'anglais. |
| M4 | `hooks/useI18n.tsx` | `readInitialLocale()` : la liste en dur est remplacée par `getLocalePlugin(stored)` | Sans ce changement, la locale `fr` enregistrée est ignorée au rechargement. Ce serait aussi le correctif à proposer à l'amont. |
| M5 | `lib/i18n/registry.test.mjs` | Cas `fr` (identifiant, `fr-FR` → `fr`, une traduction) | Exigé par `docs/i18n.md` § 4. |
| M6 | `components/SessionSidebar.tsx` (ligne d'outils) ou `components/AppShell.tsx` | Un lien « Studio » vers `/studio` | Point d'accroche autorisé (entrée de navigation). Emplacement exact à valider (Q10). |
| M7 | `package.json` | Aucune modification au lot 1 | Seulement si Q8 retient CodeMirror. |

Aucune autre modification amont. `.gitignore` ignore déjà `/test-results/`, où l'e2e écrit.

### 3.3 Fichiers créés

**Bibliothèque `lib/studio/`** (côté serveur sauf mention contraire)

| Fichier | Contenu |
|---|---|
| `config.ts` | `getStudioConfig()` : `STUDIO_PACKS_DIR` (par défaut `/workspace/packs`), `STUDIO_IDENTITY_HEADER`, `STUDIO_TRUSTED_PROXY`, `STUDIO_DEFAULT_USER` (par défaut `studio`), `STUDIO_USERS_FILE` (par défaut `<cwd du serveur>/studio-users.json`, voir Q6). Dossier agent via `getAgentDir()` du SDK. Lu à chaque appel pour que les tests puissent changer l'environnement. |
| `paths.ts` | `assertPackId()` et `assertSkillName()` (regex de la spec), `resolvePackDir(id)`, `resolvePackFile(id, relPath)`. Repose sur `isPathWithinRoots` et `hasParentDirectorySegment`, avec `lstat` à chaque segment pour refuser tout lien symbolique. Liste blanche des chemins éditables du lot 1 : `AGENTS.md`, `.pi/SYSTEM.md`, `.pi/APPEND_SYSTEM.md`, `.pi/settings.json` (mode avancé), `.pi/skills/<nom>/**`. `.studio/pack.json` reste réservé à l'API. |
| `files.ts` | `readPackText()` (via `readRegularFileText`, plafond de 1 Mio) et `writePackTextAtomic()` (fichier temporaire, `rename`, mode conservé). `contentHash()` pour la concurrence optimiste. |
| `errors.ts` | `StudioError { code, status, params }`. Les codes sont des clés i18n (`studio.error.*`) : l'API ne renvoie jamais de phrase en anglais. |
| `identity.ts` | `getStudioIdentity(headers)` lit `STUDIO_IDENTITY_HEADER` **uniquement si** `STUDIO_TRUSTED_PROXY === "true"`, sinon `STUDIO_DEFAULT_USER`. `toGitAuthor(identity)` cherche dans `studio-users.json` `{ "<id>": { "name": "…", "email": "…" } }` et retombe sur `<id> <<id>@studio.invalid>` (Q6). Valeurs nettoyées : pas de retour à la ligne, de `<` ni de `>`. |
| `git.ts` | `ensureRepository()` (init idempotent, voir Q11), `commitPaths({ paths, message, author })` (`--author` plus `GIT_COMMITTER_*`, `-c core.quotepath=off`), `fileHistory(relPath, { follow })`, `fileAtRevision(rev, relPath)`, `restoreFile(…)`, `moveDirectory()` (`git mv`), `removePaths()` (`git rm -r`), `lastCommitFor(packId)`, `headCommit()`, `dirtyPaths(packId)`. Tous les appels passent par `serializeByKey`. Les `rev` reçues de l'API sont contrôlées (`^[0-9a-f]{7,40}$`) et doivent appartenir à l'historique du fichier. |
| `commit-message.ts` | Messages générés, en français, dans le format de la spec : `[literature-review] Crée le pack`, `Modifie AGENTS.md`, `Modifie consignes système`, `Crée skill x`, `Modifie skill x`, `Renomme skill x en y`, `Supprime skill x`, `Restaure <fichier> (version du …)`, `Modifie configuration`. Un complément de message optionnel est saisi par l'utilisatrice (une seule ligne, longueur bornée). |
| `packs.ts` | `listPacks()` : sous-dossiers contenant `.studio/pack.json`, avec titre, statut, version et date de dernière modification (`lastCommitFor`). `readPack()`, `createPack({ id, title, description, owner })` : dossier, `pack.json`, `AGENTS.md`, prompt système, `.pi/settings.json` minimal, commit initial ; refus si le pack existe. `updatePackMeta()` (titre, description, statut). `setPackDefaultModel()`. `packJourney(id)` calcule l'état des trois étapes (§3.5). |
| `skills.ts` | `listSkills(packId)`, `readSkill()` (renvoie `{ name, description, body, raw, extraFrontmatter }`), `serializeSkill()` (réécrit `name` et `description` en conservant les autres clés et l'ordre, sur le modèle de `skill-frontmatter.ts`), `createSkillFromTemplate()`, `importSkill(markdown)` (collé ou téléversé ; nom tiré du frontmatter, saisi s'il manque ; aucun script exécuté), `renameSkill(old, new)` (`git mv` puis réécriture de `name`, un seul commit), `deleteSkill()`. |
| `validate.ts` | `validateSkill({ dirName, raw, existingFiles })` → `{ errors[], warnings[] }`, chaque problème ayant `{ code, line?, params }`. Erreurs : frontmatter absent ou pas en tête, YAML invalide (ligne), `name` absent, différent du dossier, ne respectant pas la regex ou trop long, `description` absente, vide ou de plus de 1024 caractères. Avertissement : lien relatif (`references/…`, `scripts/…`, `assets/…`, liens Markdown `[..](rel)`) vers un fichier inexistant ou sortant de la skill. `validatePackId()`. `validatePack()` minimal pour le lot 1 (AGENTS.md et prompt système présents) ; le lot 4 le complétera. Fonctions **pures**, sans accès disque : la liste des fichiers est fournie par l'appelant. |
| `templates.ts` | Charge `studio-templates/` et remplace `{{id}}`, `{{title}}`, `{{description}}`, `{{name}}`. Le modèle de skill est validé par un test. |
| `client.ts` (client) | `fetch` typés vers `/api/studio/*` et conversion des `StudioError` en `t()`. |
| `types.ts` (partagé) | `PackMeta`, `PackStatus`, `SkillSummary`, `HistoryEntry`, `ValidationIssue`, `JourneyState`. |

**Modèles `studio-templates/`** (en français, pour le lot 1)

- `pack/AGENTS.md` : « # Pack : {{title}} », avec les sections Finalité, Ressources et Règles communes, comme dans la maquette.
- `pack/SYSTEM.md` **ou** `pack/APPEND_SYSTEM.md` (Q2).
- `pack/settings.json` : `{}`. Le modèle par défaut est ajouté depuis Configuration.
- `skill/SKILL.md` : frontmatter `name` et `description`, puis les sections « Quand l'utiliser », « Entrées », « Procédure » et « Sortie » de la maquette.
- (`tests/suite.md` viendra au lot 2.)

**Routes `app/api/studio/`** (toutes derrière `proxy.ts`, qui gère le mot de passe et l'hôte)

| Route | Méthodes |
|---|---|
| `me/route.ts` | GET : identité affichée. |
| `packs/route.ts` | GET : liste. POST : création. |
| `packs/[pack]/route.ts` | GET : métadonnées, étapes, confiance Pi, modifications faites hors Studio. PATCH : titre, description, statut, modèle par défaut. |
| `packs/[pack]/files/route.ts` | GET `?path=` : contenu et empreinte. PUT `{ path, content, baseHash, note? }` : enregistrement et commit, `409` en cas de conflit. Liste blanche §3.3. |
| `packs/[pack]/skills/route.ts` | GET : liste avec l'état de validation de chaque skill. POST `{ name, description }` (depuis le modèle) ou `{ import: markdown }`. |
| `packs/[pack]/skills/[skill]/route.ts` | GET. PUT `{ name, description, body \| raw, baseHash, note? }` : validation bloquante, puis commit. PATCH `{ newName }` : renommage. DELETE : suppression. |
| `packs/[pack]/history/route.ts` | GET `?path=` : versions. GET `?path=&rev=` : contenu d'une version pour l'aperçu. POST `{ path, rev }` : restauration. |
| `packs/[pack]/pi-check/route.ts` | GET : skills vues par Pi (`loadSkillsWithInstallInfo(packDir)`) et diagnostics, plus l'état de confiance. Lecture seule. |

**Pages `app/studio/`**

- `layout.tsx` : `I18nProvider`, `Suspense`, `metadata.title = "PI Studio"`.
- `page.tsx` : accueil (liste des packs, « Nouveau pack »).
- `[pack]/page.tsx` : atelier du pack, avec `?section=consignes|skills|mcp|tests|configuration|providers&item=…`.

**Composants `components/studio/`**

| Composant | Rôle |
|---|---|
| `StudioShell.tsx` | En-tête « PI Studio · Pack actif · version », retour vers Pi Web, colonne de navigation de l'atelier, parcours Concevoir → Connecter → Évaluer. |
| `PackList.tsx`, `NewPackDialog.tsx` | Accueil (avec état vide « Aucun pack. Créer le premier pack »), formulaire de création (titre → identifiant proposé et modifiable). |
| `JourneySteps.tsx` | Les trois étapes avec leur indicateur : à faire, en cours, prêt, ou « bientôt » pour les lots 2 et 3. |
| `WorkshopNav.tsx` | Consignes, Skills, MCP (« disponible au lot 3 »), Tests (« lot 2 »), Configuration, Providers (lien vers Settings › Models). |
| `MarkdownEditor.tsx` | Textarea avec bascule Édition / Aperçu (`MarkdownBody`), « Enregistrer » plus Ctrl/Cmd+S, pastille « modifications non enregistrées », garde `beforeunload`, champ « Note de version (facultatif) ». |
| `InstructionsPanel.tsx` | Onglets AGENTS.md et consignes système. |
| `SkillList.tsx`, `SkillEditor.tsx` | Liste filtrable avec l'état prêt / à vérifier. Éditeur avec formulaire (nom, description et compteur 0/1024) au-dessus du corps Markdown. Le YAML brut n'apparaît qu'en mode avancé. |
| `SkillCreateDialog.tsx`, `SkillImportDialog.tsx`, `SkillRenameDialog.tsx` | Création depuis le modèle, import (collage ou fichier `.md`), renommage. |
| `ConfirmDialog.tsx` | Confirmation explicite (« Supprimer la skill openalex-search ? Elle restera récupérable dans l'Historique du pack »). |
| `HistoryPanel.tsx` | Versions (auteur, date, message), aperçu d'une version, « Restaurer cette version ». |
| `ValidationList.tsx` | Problèmes en français : ligne, problème et correction attendue. Rouge = bloquant, orange = avertissement. |
| `ConfigurationPanel.tsx` | Métadonnées (titre, description, statut) et modèle par défaut (`ModelSelector`). En mode avancé : `.pi/settings.json` brut. |
| `AdvancedModeToggle.tsx` | Mode avancé, mémorisé par navigateur (`localStorage`, avec `try`/`catch`). |
| `studio.css` | Mise en page en trois colonnes de la maquette, responsive tablette, **avec les tokens existants** de `globals.css` (Q9). |

**Messages i18n** : `lib/studio/i18n/fr.ts` et `en.ts` (clés `studio.*`), fusionnés par M3. Le `fr` est complet ; le `en` sert de repli lisible.

### 3.4 Règles et vocabulaire

- Libellés : Enregistrer, Version, Historique, Restaurer, Note de version, Nouveau pack, Supprimer, Renommer, Importer, Mode avancé.
- Jamais en vue par défaut : commit, branche, HEAD, diff, JSON, YAML, cwd, chemin absolu. Un test le vérifie dans les messages `studio.*` du `fr` (§4).
- Les scripts des skills (`scripts/`) ne sont jamais exécutés. L'import n'accepte qu'un `SKILL.md`. Les dossiers `references/` et `scripts/` d'une skill importée restent hors du lot 1 (Q12).

### 3.5 Indicateurs du parcours (lot 1)

- **Concevoir** : *prêt* si AGENTS.md et le prompt système sont présents et non vides, et si au moins une skill est valide. *En cours* si l'un des deux existe. *À faire* sinon.
- **Connecter** : « disponible au lot 3 », en grisé. Les providers sont considérés comme configurés si `/api/models` renvoie au moins un modèle ; cette indication est seulement informative.
- **Évaluer** : « disponible au lot 2 ».

### 3.6 Ordre de travail proposé (commits lisibles)

1. `npm ci`. Vérifier `tsc`, `lint` et `npm test` sur la base.
2. `lib/studio/{config,paths,errors,files}.ts` avec leurs tests.
3. `validate.ts`, `commit-message.ts`, `identity.ts` avec leurs tests.
4. `git.ts` avec ses tests sur un dépôt temporaire.
5. `templates.ts`, `studio-templates/`, `packs.ts`, `skills.ts` avec leurs tests.
6. i18n `fr` (M2 à M5).
7. Routes `app/api/studio/**` avec leurs tests de route.
8. Pages et composants, M1 (`proxy.ts`), M6 (lien de navigation).
9. e2e du parcours du lot 1, puis vérification visuelle avec `npm run dev`.
10. Mise à jour de ce fichier : critères d'acceptation vérifiés, procédure « À vérifier en local ».

---

## 4. Stratégie de test du lot 1

### 4.1 Unitaire (`npm test`, `node:test` + `jiti`, dossiers `mkdtemp`, aucun réseau ni LLM)

| Sujet | Cas principaux |
|---|---|
| `config.ts` | Valeurs par défaut, variables d'environnement, `PI_CODING_AGENT_DIR` respecté. |
| `paths.ts` | Identifiants valides et invalides. `..` et `%2e%2e` refusés, chemin absolu refusé, lien symbolique sortant (fichier et dossier) refusé, lien interne refusé (aucun lien accepté), chemin hors liste blanche refusé, `.studio/pack.json` non éditable par `files`. |
| `validate.ts` | Table de cas : frontmatter absent, pas en tête (ligne vide ou BOM), non fermé, YAML invalide (numéro de ligne), `name` absent, différent du dossier, avec majuscules, `--`, tiret final, 65 caractères, `description` absente, vide ou de 1 025 caractères. Liens relatifs existants, absents, sortants ; URL absolue ignorée. Parité avec Pi : tout ce que `validateSkill` accepte se charge sans diagnostic avec le `DefaultResourceLoader` du SDK. |
| `identity.ts` | En-tête ignoré si `STUDIO_TRUSTED_PROXY` n'est pas défini. En-tête lu sinon, avec le nom configurable. Repli sur `STUDIO_DEFAULT_USER`. Correspondance avec `studio-users.json`, fichier absent ou invalide. Valeurs nettoyées (`\n`, `<>`). |
| `git.ts` (vrai `git` sur un dépôt temporaire) | Un commit par enregistrement, avec le bon auteur et committer. Seuls les chemins demandés sont commités, même si un autre fichier est modifié ou indexé. Historique d'un fichier avec auteur, date et message. La restauration crée un **nouveau** commit, sans modifier les commits précédents (`git rev-list` contrôlé). Le renommage suit l'historique (`--follow`). Suppression. Deux enregistrements simultanés sont sérialisés : deux commits, aucune erreur `index.lock`. `rev` invalide ou étrangère au fichier refusée. |
| `commit-message.ts` | Formats exacts de la spec, note libre tronquée et ramenée à une ligne. |
| `packs.ts` | Création : fichiers attendus, `pack.json` conforme au §2.2, commit initial ; refus d'un doublon. Liste triée avec date de dernière modification. Étapes du parcours. |
| `skills.ts` | Création depuis le modèle (valide). Sérialisation du formulaire qui conserve les autres clés du frontmatter. Import collé (avec et sans frontmatter). Renommage (dossier et `name`, un seul commit). Suppression. |
| `templates.ts` | Chaque modèle se remplit sans laisser de `{{…}}`. Le SKILL.md modèle est valide. |
| i18n | `fr` enregistré, `fr-FR` → `fr`, `readInitialLocale` accepte `fr`. Les clés `studio.*` existent en `fr` et en `en`. Aucun mot interdit (commit, branch, HEAD, diff, JSON, YAML, stdio, cwd) dans les valeurs `studio.*` du `fr` hors mode avancé. |
| Routes `app/api/studio/**` | Création, puis lecture et enregistrement avec `baseHash` (200 puis 409), validation bloquante (422 avec ses problèmes), avertissement non bloquant (200 avec avertissements), historique et restauration, en-têtes d'identité. |

### 4.2 e2e (`e2e/studio.mjs`, branché dans `e2e/run.mjs`)

Serveur de dev isolé avec `STUDIO_PACKS_DIR` et `PI_CODING_AGENT_DIR` temporaires, puis Playwright avec le Chromium préinstallé. Le parcours suit le critère d'acceptation :

1. créer un pack ;
2. ajouter une skill depuis le modèle ;
3. l'enregistrer, puis la modifier avec Ctrl+S ;
4. restaurer la première version ;
5. vérifier qu'aucun des mots interdits n'apparaît dans le texte visible ;
6. vérifier avec `git log` qu'il y a un commit par enregistrement, avec le bon auteur.

### 4.3 Ce qui ne peut être vérifié que dans le cloud, sans LLM

`tsc --noEmit`, `npm run lint`, `npm test` et l'e2e. Le serveur de dev permet de vérifier l'affichage des pages, sans provider ni MCP.

---

## 5. Questions

### Questions ouvertes de la spec (§9) concernant le lot 1

**Q1 — Un dépôt unique ou un dépôt par pack ?** Je recommande le **dépôt unique** de la spec : les tags `<pack>/v<version>` du lot 4 et `git log -- <pack>/` suffisent, la sauvegarde est simple, et la sérialisation des commits règle la concurrence. Le seul coût : un dépôt par pack éviterait que l'historique de l'un pèse sur l'autre, ce qui est négligeable à cette échelle. → Confirmez-vous ?

**Q2 — `SYSTEM.md` ou `APPEND_SYSTEM.md` par défaut ?** Je recommande **`APPEND_SYSTEM.md`**.

- `SYSTEM.md` remplace tout le préambule de Pi, y compris la description des outils et les règles d'usage (`read`, `edit`…). Pour un petit modèle local, c'est un risque de mauvais usage des outils.
- `APPEND_SYSTEM.md` garde ce socle et ajoute les consignes du pack.
- Dans les deux cas, les skills et `AGENTS.md` restent dans le prompt (E7).
- L'écran « Consignes » proposerait en mode avancé de basculer vers « Remplacer entièrement les consignes de Pi ».

### Autres points ambigus

**Q3 — Push de la branche `studio`.** Le §10.5 dit « Ne jamais exécuter `git push` ». La session cloud, elle, demande de pousser sur `studio`, faute de quoi le travail est perdu. Je lis le §10.5 comme une règle sur le **dépôt des packs** : le Studio ne pousse jamais. J'ai donc poussé `STUDIO-NOTES.md` et `docs/studio/maquette/` sur `origin/studio`. Est-ce correct ?

**Q4 — MCP intégré ou pi-mcp-adapter ?** Voir E1 à E3. La décision appartient au lot 3, mais elle compte dès le lot 1 pour le contenu de `.pi/settings.json`, l'entrypoint et la documentation. Ma recommandation : **le MCP intégré de Pi 1.2 (`.pi/mcp.json`)**, déjà géré par pi-web. Ce choix supprime l'approbation propre à l'adaptateur (E3) et le repli SSE (E2), et conserve le transport nettoyé de pi-web. Faut-il garder l'adaptateur pour des fonctions qu'il est seul à offrir (lifecycle `lazy`, `protocolVersion`, élicitation) ?

**Q5 — « Lot 6 » dans la question ouverte 5.** Aucun lot 6 n'est défini au §3. Je suppose qu'il s'agit du déploiement (§6 et §7). Au lot 1, je n'implémente que `identity.ts`, nécessaire à l'auteur des commits, et je garde `PI_WEB_PASSWORD` tel quel. D'accord ?

**Q6 — `studio-users.json`.** Emplacement : variable `STUDIO_USERS_FILE`, par défaut `./studio-users.json` à côté du serveur (`/opt/pi-studio/` en conteneur). Format proposé : `{ "geraldine": { "name": "Géraldine Geoffroy", "email": "…" } }`. Pour une identité absente du fichier, je propose `id <id@studio.invalid>` plutôt qu'un refus d'enregistrer. Faut-il au contraire refuser ?

**Q7 — Étendue du français.** Faut-il traduire **tout pi-web**, soit 1 432 clés, ou **seulement le Studio** ? Dans le second cas, les écrans pi-web (sessions, Settings › Models) restent en anglais quand la locale est `fr`. Je propose le Studio seul au lot 1. La traduction de pi-web serait un lot à part : beaucoup de travail, et un fichier `fr.ts` à suivre à chaque rebase. Et faut-il forcer `fr` dans `/studio`, quelle que soit la langue du navigateur ?

**Q8 — Éditeur.** Pour rester sans dépendance, je propose un textarea avec aperçu. La maquette montre des numéros de ligne et une coloration Markdown, ce qu'apporterait CodeMirror 6 (`@codemirror/*`, environ 150 Ko). Faut-il les numéros de ligne dès le lot 1 ? Ils aident à suivre « ligne 3 : … » dans les messages d'erreur.

**Q9 — Charte graphique.** La maquette utilise un vert et des titres en serif. `CONTRIBUTING.md` (amont) interdit les nouvelles couleurs. Je propose les **tokens pi-web** (`--accent`…), donc un Studio cohérent avec le reste et en thème clair ou sombre, avec la mise en page de la maquette. Voulez-vous plutôt la palette de la maquette ?

**Q10 — Entrée « Studio ».** Je propose un bouton dans la ligne d'outils de la barre latérale de pi-web, à côté de « Nouvelle session » et de la recherche, et un lien « Retour à Pi Web » dans l'en-tête du Studio. Faut-il plutôt faire de `/studio` la page d'accueil pour les bibliothécaires ?

**Q11 — Initialisation du dépôt des packs.** La spec la confie à l'entrypoint. Je propose que le Studio fasse aussi un `git init` idempotent si `STUDIO_PACKS_DIR` n'est pas un dépôt, pour le développement et les tests. Il ajouterait un `.gitignore` racine minimal (`.pi/mcp-traces/`, `*.log`). D'accord, ou faut-il refuser de démarrer sans dépôt ?

**Q12 — Import de skill.** Au lot 1, l'import accepte uniquement un `SKILL.md`, collé ou téléversé. Faut-il aussi accepter un `.zip` (avec `references/`, `scripts/`, `assets/`) ? Il faudrait un dézippage sécurisé : chemins, taille, liens. Les fichiers de `references/` sont-ils éditables dans le Studio, ou seulement affichés ?

**Q13 — Écrans de la maquette hors lot 1.** La maquette montre des boutons « Agents » (lot 5, différé), « Valider » et « Exporter » (lot 4), « Connexion requise », et un onglet « Validation » dans la colonne de droite. Au lot 1, je propose :

- masquer « Agents » ;
- remplacer « Valider » par la liste de validation de l'élément ouvert (onglet Validation) ;
- masquer « Exporter ».

D'accord ?

**Q14 — Suppression et restauration.** « Restauration toujours possible via l'historique » vaut aussi pour une skill **supprimée**. Son historique de fichier n'est plus accessible depuis la liste. Je propose un Historique au niveau du pack, qui liste les enregistrements du pack et permet de « Restaurer cette skill ». Au lot 1, ou plus tard ?

**Q15 — Modifications faites hors Studio.** Un pack peut être modifié hors Studio : par l'agent dans une session pi-web (qui a `write` et `edit`), par l'intégratrice ou par un `git pull`. Les fichiers modifiés restent alors hors commit. Je propose de les signaler (« 2 fichiers modifiés en dehors du Studio ») avec « Enregistrer ces modifications » et « Annuler ces modifications ». « Annuler » restaurerait la dernière version par un nouveau commit, sans `git checkout` destructif. Faut-il cela dès le lot 1 ?

**Q16 — Modèle par défaut du pack.** Il s'écrit dans `defaultProvider` / `defaultModel` du `.pi/settings.json` du pack, ce que le CLI respecte. Dans pi-web, une nouvelle session présélectionne le modèle par défaut **global** (`docs/agents/models.md`). Il faut vérifier que `GET /api/models?cwd=<pack>` résout bien celui du projet (V8). Sinon, la présélection pi-web ignorera celui du pack, alors que le runner du lot 2 passera le modèle explicitement de toute façon.

---

## 6. À vérifier en local (intégratrice)

La procédure pas à pas (conteneur, provider, commandes de constat) est dans [docs/studio/TEST-LOCAL.md](docs/studio/TEST-LOCAL.md) ; le conteneur est décrit au §9.

À compléter à chaque lot. Pour le lot 1 :

- **V1 — La skill est chargée par le CLI.**
  1. Dans le conteneur : `cd /workspace/packs/<pack> && pi --version` doit afficher `1.2.0`.
  2. Lancer `pi`, puis `/skill:<nom>` : la skill doit se charger.
  3. Vérifier qu'aucun diagnostic n'apparaît au démarrage.
  4. Variante non interactive : `pi -p "Liste les skills disponibles"` ne doit montrer aucun avertissement de confiance.
- **V2 — La confiance est héritée.** `cat $PI_CODING_AGENT_DIR/trust.json` doit contenir `"/workspace/packs": true`, avec le chemin réel. Dans pi-web, une session ouverte dans un pack ne doit pas afficher le dialogue de confiance.
- **V3 — Auteur des commits.** Derrière Traefik et forward-auth, avec `STUDIO_TRUSTED_PROXY=true` : `git -C /workspace/packs log --format='%an <%ae> | %s'` doit montrer un commit par enregistrement, avec l'auteur pris dans `studio-users.json`.
- **V4 — En-tête d'identité.** Sans le proxy (accès direct au port), l'en-tête `Remote-User` envoyé à la main doit être **ignoré** si `STUDIO_TRUSTED_PROXY` n'est pas défini.
- **V5 — `safe.directory`.** Le volume `./workspace` appartient à un autre utilisateur que celui du processus. Les commits doivent quand même réussir, ce qui dépend de l'entrypoint.

Pour les lots suivants, à confirmer dès maintenant si possible :

- **V6 (lot 3) — appel d'outil MCP en exposition `direct` avec Qwen3-VL-8B.**
  1. Dans un pack de confiance, écrire `.pi/mcp.json` : `{ "mcpServers": { "demo": { "url": "https://…/mcp", "exposure": "direct" } } }`. Vérifier que `~/.pi/agent/settings.json` ne contient pas `-builtin:mcp` et que pi-mcp-adapter n'est pas installé.
  2. Settings › MCP de pi-web : le serveur apparaît dans le groupe Project, « Test » réussit et liste ses outils.
  3. Nouvelle session pi-web dans le pack, modèle `Qwen3-VL-8B-Instruct` (provider llama.cpp), outils `read` seulement. Demander une tâche qui exige un outil du serveur.
  4. Attendu : un appel direct de l'outil `mcp__demo__<outil>` dans le transcript (pas de `codemode` ni `tool_search`), puis une réponse qui utilise son résultat. Noter le nombre d'outils déclarés et si le modèle choisit le bon.
  5. Même essai en CLI : `cd <pack> && pi --model <provider>/<modèle> --tools read,'mcp__demo__*'`.
- **V7 (lot 3)** : serveur avec `"headers": { "Authorization": "Bearer ${X}" }` et `X` fourni par `.env` : la connexion réussit, et la valeur n'apparaît ni dans `.pi/mcp.json` ni dans les journaux.
- **V8 (lots 1 et 2)** : après avoir choisi un modèle par défaut dans Configuration, `curl '<studio>/api/studio/packs/<pack>/models'` (la liste de pi-web pour le dossier du pack) doit renvoyer en `defaultModel` celui du pack, pas celui du global (Q16). Ouvrir ensuite une nouvelle session pi-web dans le pack : le modèle présélectionné doit être celui du pack.

Ajouts du lot 1 :

- **V9 — `STUDIO_HOME=true`.** `/` ouvre le Studio, puis Pi Web après « Retour à Pi Web », y compris quand on recharge ou retape l'adresse, et de nouveau le Studio après le bouton « π Studio ». Le passage par la connexion a lieu d'abord si `PI_WEB_PASSWORD` est défini. Les liens de session (`/?session=…`) ouvrent toujours Pi Web.
- **V10 — Parcours complet dans le conteneur**, avec le vrai volume et deux comptes derrière Traefik :
  1. Créer un pack, une skill, l'enregistrer.
  2. Vérifier que le bandeau « Pi ne chargera pas… » n'apparaît **pas** (confiance héritée, V2).
  3. Ouvrir « Valider » : la rubrique « Ce que Pi charge » doit lister la skill.
  4. Dans une session pi-web ouverte sur le pack, demander à l'agent de modifier `AGENTS.md`. Revenir au Studio : le bandeau « Modifié en dehors du Studio » doit apparaître ; « Conserver » puis « Annuler » doivent chacun ajouter une version.
  5. Faire enregistrer le même fichier par les deux comptes en même temps : le second reçoit « Ce fichier a été modifié ailleurs… », sans perte.
- **V11 — Lien Providers.** « Ouvrir les réglages des modèles » ouvre pi-web ; un clic sur Réglages affiche directement la rubrique des modèles.
- **V12 — Tablette.** Parcours V10 sur une tablette (ou à 820 px de large) : navigation en ligne, liste au-dessus de l'éditeur, barre d'enregistrement toujours visible.

---

## 7. Journal

- 2026-10-14 : ajout de `docs/studio/maquette/` (6 captures). Seul ce dossier venait de l'archive : le reste de `docs/` existait déjà dans le dépôt.
- 2026-10-14 : rédaction de ce fichier. Aucun code modifié.
- 2026-10-14 : notes validées ; décisions consignées au §0 ; STUDIO.md mis à jour (§1, lot 3, §7.2, §9, §10.5).
- 2026-10-14 : lot 1 livré (§8). Critères 1 et 2 vérifiés ; critère 3 et V1–V12 à vérifier en local.
- 2026-10-15 : conteneur de test local et procédure TEST-LOCAL.md (§9).
- 2026-10-16 : retour du test local (PR, commentaire du 16/10) : correctif de `STUDIO_HOME`, et constat fiable des skills pour V1 (§10).
- 2026-10-23 : lot 1 validé par l'intégratrice. Plan du lot 2 proposé (§11) puis accepté (§11.6).

---

## 8. Lot 1 — livraison (2026-10-14)

### 8.1 Ce qui est livré

- **Accueil `/studio`** : liste des packs (titre, statut, version, date de dernière modification), « Nouveau pack » (titre, identifiant proposé à partir du titre, description), état vide avec l'action suivante.
- **Atelier `/studio/<pack>`** : en-tête (pack actif, version, utilisatrice, Mode avancé, Valider, Retour à Pi Web), navigation (Consignes, Skills, MCP et Tests marqués « bientôt », Configuration, Historique, Providers) et parcours Concevoir / Connecter / Évaluer avec l'état de chaque étape.
- **Consignes** : contexte du pack (AGENTS.md) et consignes système (APPEND_SYSTEM.md). En mode avancé, s'y ajoutent les consignes de remplacement (SYSTEM.md), avec un avertissement si ce fichier existe.
- **Éditeur** : zone de texte avec aperçu Markdown (`MarkdownBody` de pi-web). Tab et Maj+Tab indentent, Échap puis Tab quitte la zone ; Ctrl/Cmd+S enregistre. Indicateur « Modifications non enregistrées », garde à la fermeture de l'onglet et au changement d'écran, note de version facultative.
- **Skills** : liste filtrable avec l'état de chaque skill (Prête, À vérifier, À corriger), création depuis le modèle, import d'un `SKILL.md` collé ou téléversé, renommage, suppression avec confirmation. Formulaire (nom affiché, description avec compteur, instructions) ; le fichier complet n'est éditable qu'en mode avancé. La validation s'affiche ligne par ligne avec la correction attendue.
- **Historique** : versions d'un fichier (aperçu, « Restaurer cette version »), historique du pack, et restauration d'une skill supprimée depuis cet historique (Q14).
- **Modifié en dehors du Studio** : bandeau listant les fichiers concernés, avec « Conserver » et « Annuler » (Q15).
- **Configuration** : titre, description, statut, version (lecture seule), modèle par défaut (liste de pi-web pour le dossier du pack). En mode avancé : réglages Pi bruts.
- **Valider** : contexte rédigé, consignes rédigées, au moins une skill, problèmes de chaque skill, et ce que Pi charge réellement (chargeur de ressources de pi-web).
- **Providers** : renvoi vers les réglages des modèles de pi-web.
- **API** `/api/studio/*` : `me`, `packs`, `packs/<pack>` (GET, PATCH), `files`, `skills`, `skills/<skill>` (GET, PUT, PATCH, DELETE), `history` (GET, POST), `models`, `pi-check`.

### 8.2 Modifications du code amont (réalisées)

| # | Fichier | Modification |
|---|---|---|
| M1 | `proxy.ts` | Matcher étendu à `/studio` et `/studio/:path*` (mot de passe et contrôle d'hôte, comme `/`). Redirection `/` → `/studio` si `STUDIO_HOME=true`, uniquement pour un `/` sans paramètres (Q10). |
| M2 | `lib/i18n/types.ts` | `Locale` reçoit `"fr"`. |
| M3 | `lib/i18n/registry.ts`, `lib/i18n/messages/fr.ts` | `fr` enregistré comme locale **partielle** : `getLocalePlugin("fr")` la trouve, mais elle n'est ni proposée dans le menu des langues de pi-web ni détectée depuis le navigateur. Raison : le test amont exige les 1 432 clés pour toute locale proposée, alors que Q7 limite la traduction au Studio. Nouvel export `getRegisteredLocales()`. |
| M4 | `hooks/useI18n.tsx` | `readInitialLocale()` accepte toute locale enregistrée. `I18nProvider` reçoit deux props facultatives : `defaultLocale` (« fr » pour `/studio` quand aucune langue n'a été choisie) et `extraMessages` (repli anglais des clés Studio). Sans ces props, pi-web se comporte exactement comme avant. |
| M4 bis | `lib/i18n/format.ts` | Type de `SHORT_TIME_UNITS` limité aux locales complètes (sans `fr`), sinon `tsc` échoue. Le comportement est inchangé : le test amont l'exige. |
| M5 | `lib/i18n/registry.test.mjs` | Un cas `fr` : enregistrée, partielle, non détectée. |
| M6 | `components/SessionSidebar.tsx` | Bouton « π Studio » au bout de la ligne d'outils, **après** la recherche : le test amont fige l'enchaînement Nouveau → Recherche. Seul le « π » reste quand la barre est étroite. |
| M7 | `package.json` | Aucune modification : pas de nouvelle dépendance. |
| M8 (lot 3) | `lib/rpc-manager.ts` | Option `mcpReadOnlyPolicy?: boolean` de `startRpcSession()`. À `false`, l'extension de lecture seule MCP (`createReadOnlyMcpPolicyExtension()`) est retirée de la liste des extensions par un `.filter()` ; la ligne qui l'ajoute reste identique, car un test amont la fige mot pour mot. Seules les sessions de test du Studio passent `false`, et seulement si le pack garde « Tous les outils des serveurs du pack » (Q-L3-1). Sans l'option, pi-web se comporte exactement comme avant. |

Rien d'autre n'est modifié dans l'amont. La route `api/studio/packs/<pack>/models` appelle la route `GET /api/models` de pi-web sans la modifier. Au passage, elle ajoute le dossier du pack aux dossiers autorisés de pi-web (`allowFileRoot`), comme le fait déjà l'ouverture d'une session dans ce dossier.

### 8.3 Écarts au plan du §3 et choix à connaître

- **« Annuler » crée une version vide.** Après restauration, les fichiers sont identiques à la dernière version, donc il n'y a rien à enregistrer. Le Studio enregistre quand même une version vide qui liste les fichiers abandonnés (Q15 : « les deux créent un nouveau commit »), par traçabilité. Les fichiers ajoutés hors Studio sont supprimés.
- **Les commits passent par un index temporaire**, construit à partir de la dernière version. Seuls les chemins enregistrés sont commités, et ce qu'une personne aurait indexé à la main dans le dépôt n'est ni commité ni perdu. Toutes les écritures et tous les commits du dépôt des packs passent par une seule file d'attente (`serializeByKey`).
- **Auteur et committer** sont tous deux la personne connectée ; aucune configuration Git globale n'est nécessaire.
- **Dépôt existant** : si `STUDIO_PACKS_DIR` est déjà un dépôt, le Studio n'y ajoute pas de `.gitignore` et ne commite jamais les fichiers hors packs. Sinon, `git init` et un `.gitignore` minimal (Q11).
- **Liens symboliques** : tout chemin de pack qui traverse un lien est refusé, y compris un lien interne. Un pack ou une skill dont le dossier est un lien n'est pas listé.
- **Messages de version** : `[pack] Modifie skill x`. Une note saisie devient la première ligne, et le résumé généré passe dans le corps. Les dates des messages de restauration sont en UTC.
- **Identité** : sans `STUDIO_TRUSTED_PROXY=true`, l'en-tête est ignoré. Une identité inconnue de `studio-users.json` (variable `STUDIO_USERS_FILE`, par défaut `./studio-users.json`) donne `<id> <<id>@studio.invalid>` et un avertissement unique dans les journaux (Q6).
- **Modèles du Studio** : dossier `studio-templates/`, ou `STUDIO_TEMPLATES_DIR`. **Pour le déploiement**, le build du fork doit garder ce dossier à côté du serveur. Le champ `files` de `package.json` (publication npm de pi-web) ne l'inclut pas, ce qui est sans effet sur un build depuis les sources.
- **e2e** : `e2e/studio.mjs` est autonome, sur le modèle de `e2e/terminal.mjs`, et n'est pas branché dans `e2e/run.mjs` pour ne pas modifier ce fichier amont. Lancement : `node e2e/studio.mjs` (aucun serveur de dev en cours), ou `STUDIO_E2E_URL=… STUDIO_E2E_PACKS_DIR=… node e2e/studio.mjs` contre un serveur déjà lancé avec `STUDIO_DEFAULT_USER=geraldine`.
- **Diagnostics de Pi** dans « Valider » : affichés tels que Pi les produit, donc en anglais (règle i18n de pi-web pour les messages du serveur).
- **Hors lot 1, notés pour plus tard** : pi-web n'a pas de lien direct vers une rubrique des Réglages. Le Studio se contente de mémoriser « Modèles » comme dernière rubrique ouverte (V11). Un paramètre d'URL côté pi-web serait une modification amont de plus.

### 8.4 Tests

- **Unitaires et routes** (`npm test`) : `lib/studio/{validate,packs,identity,skill-file,i18n,proxy,text-edit}.test.mjs` et `app/api/studio/routes.test.mjs`, soit 41 tests, tous verts.
- **Parité avec Pi** : une skill produite par le modèle du Studio est chargée sans diagnostic par le `DefaultResourceLoader` du SDK (`skill-file.test.mjs`).
- **e2e** (`e2e/studio.mjs`, Chromium) : vert. Il couvre le parcours complet du critère d'acceptation, l'absence de jargon à chaque étape et `git log` (4 versions, une par enregistrement, même auteur).
- **Suite complète de pi-web** : `tsc --noEmit` et `npm run lint` sont propres. Dans `npm test`, un seul échec, préexistant et propre à l'environnement cloud : `lib/rotate-preview-secrets.test.mjs` (« read-only dir ») échoue parce que les tests tournent en root. Deux autres échecs préexistants disparaissent quand on retire les identifiants AWS que l'environnement cloud injecte (`app/api/models/route.test.mjs`, `lib/rpc-manager-chat-only.integration.test.mjs`) ; ils échouent aussi sur la branche d'origine.
- **Affichage vérifié** dans le serveur de dev (Chromium, 1 280 px et 820 px) : accueil, consignes, skills, configuration, historique, validation, et pi-web avec son bouton Studio. Aucune erreur dans la console.

### 8.5 Critères d'acceptation du lot 1

| Critère | État |
|---|---|
| Une utilisatrice crée un pack, ajoute une skill depuis le modèle, l'enregistre, la modifie, restaure la première version, sans voir de terme Git ni de JSON. | ✅ Vérifié par l'e2e : mots interdits recherchés dans tout le texte visible à chaque étape, et par le test des messages `fr`. |
| `git log` montre un commit par enregistrement avec le bon auteur. | ✅ Vérifié par l'e2e et par `packs.test.mjs` / `routes.test.mjs` (auteur tiré de l'en-tête du proxy et de `studio-users.json`). En conteneur, derrière Traefik : V3. |
| Lancer `pi` en CLI dans le dossier du pack charge bien la skill. | ⏳ À vérifier en local (V1, V2). Équivalent testé en unitaire : le chargeur de ressources du SDK charge la skill sans diagnostic. |

---

## 9. Conteneur de test local (2026-10-15)

### 9.1 Fichiers

| Fichier | Rôle |
|---|---|
| `docker/Dockerfile` | `node:24-bookworm-slim`, outils système du §7.1, Pi CLI épinglé (`PI_VERSION=1.2.0`, même version que le SDK embarqué), fork construit depuis les sources (`npm ci` puis `npm run build`). Aucun secret : mot de passe et identité viennent de l'environnement. uv n'est pas installé : il ne servait qu'aux serveurs MCP stdio, hors périmètre. |
| `docker/entrypoint.sh` | Idempotent : crée les dossiers, écrit la confiance (`lib/studio/trust-packs.mjs`), ajoute `safe.directory`, crée le dépôt des packs avec son `.gitignore` et une première version, puis lance `bin/pi-web.js --hostname 0.0.0.0 --port 30141 --no-open`. Le lanceur de pi-web renouvelle au passage les secrets de prévisualisation de Next. Des arguments éventuels remplacent le serveur, par exemple `docker compose run --rm pi-studio bash`. |
| `lib/studio/trust-packs.mjs` | Écrit `{"/workspace/packs": true}` dans `trust.json` avec le `ProjectTrustStore` du SDK : chemin réel, autres décisions conservées, rien de réécrit si la décision existe déjà. Un `trust.json` illisible arrête le démarrage au lieu d'être écrasé. |
| `compose.dev.yml` | Volumes `./dev/workspace` et `./dev/pi-agent`, `STUDIO_HOME=true`, `extra_hosts: host.docker.internal:host-gateway`, port publié sur `127.0.0.1` seulement, `.env` facultatif, `docker/studio-users.dev.json` monté en lecture seule. |
| `.env.example` | `PI_WEB_PASSWORD`, `STUDIO_DEFAULT_USER`, `LLAMA_API_KEY`. `.gitignore` laisse passer ce seul fichier, et ignore `/dev/`. |
| `docker/models.example.json` | Provider `llamacpp-hote` vers `http://host.docker.internal:8080/v1` (API `openai-completions`). |
| `.gitattributes`, `.dockerignore` | Fins de ligne LF pour `*.sh` sur une copie Windows (le Dockerfile retire aussi les `\r` par sécurité) ; contexte de build sans `node_modules`, `.next`, `.git`, `dev`, `.env`. |
| `docs/studio/TEST-LOCAL.md` | Procédure pour une personne non développeuse sous Windows : V1, V2, V5, V8, V9 à V12, et V3/V4 au déploiement. |

### 9.2 Vérifié dans le cloud

- **Tests unitaires** (`lib/studio/container-setup.test.mjs`, 5 tests) :
  - écriture de la confiance (chemin réel, idempotence, autres décisions conservées, refus remplacé, fichier illisible non écrasé) ;
  - entrypoint lancé deux fois sur des dossiers vides (confiance, dépôt, première version unique, `.gitignore` identique à celui du Studio, `safe.directory` présent une seule fois) ;
  - entrypoint sur un dépôt existant, laissé intact.

  Les tests de l'entrypoint sont sautés sous Windows (bash requis).
- **Build de l'image** : réussi avec une variante du Dockerfile, propre au cloud et non commitée. L'étape `apt-get` n'a pas pu y être exécutée : la politique réseau de l'environnement cloud refuse `deb.debian.org` (403 du proxy). La variante part donc de `node:24-bookworm` (git, python3 et outils de compilation déjà présents), sans l'étape apt, avec le certificat du proxy du cloud. Tout le reste du Dockerfile a été exécuté tel quel : Pi CLI 1.2.0, `npm ci`, `npm run build`, entrypoint. **L'étape apt du Dockerfile reste à constater au premier build local.**
- **Conteneur lancé par `compose.dev.yml`** :
  - entrypoint complet ;
  - `trust.json` correct, et Pi charge les ressources du pack (`pi-check` : `projectResourcesLoaded: true`, skill listée) ;
  - V9 : `/` redirige vers `/studio`, puis vers la page de connexion quand un mot de passe est défini, et `/?pi-web` reste accessible ;
  - V5 : trois puis quatre versions, avec l'auteur de `studio-users.dev.json` ;
  - redémarrage idempotent ;
  - `node-pty` se charge ;
  - aucune variable sensible dans l'image.
- **Avec un faux llama.cpp** (petit serveur compatible OpenAI sur l'hôte, joint par `host.docker.internal`) :
  - `pi --list-models` voit le modèle de l'exemple ;
  - V1 : `pi -p` lancé dans le pack utilise le modèle par défaut du pack et reçoit la skill dans son prompt système ;
  - V8 : la route des modèles renvoie le modèle par défaut du pack.

### 9.3 Constat

Un `models.json` **créé à la main** pendant que le serveur tourne n'est pas pris en compte par la liste des modèles de pi-web, même après l'expiration de son cache de 60 s. Il l'est après un redémarrage, ou s'il est modifié par Réglages › Models, qui invalide ce cache. Le CLI le lit immédiatement. La procédure demande donc un `docker compose … restart` après la copie de l'exemple. Comportement de pi-web, sans lien avec le Studio : je n'ai pas cherché plus loin.

---

## 10. Retour du test local (2026-10-16)

Source : commentaire de l'intégratrice sur la PR. Le test a été mené avec un llama.cpp distant (`https://vlm.smartbiblia.fr/v1`, `compat` sans rôle développeur ni effort de raisonnement), et non sur l'hôte.

| Vérification | Résultat | Suite donnée |
|---|---|---|
| V2 | ✅ | — |
| V5 | ✅ | — |
| V1, choix du modèle | ✅ | — |
| V1, reconnaissance des skills | ⚠️ Le pack `literature-review` n'avait aucune skill, et `pi -p "Quelles skills as-tu à disposition ?"` en a cité cinq. | Pas un défaut du Studio : le modèle a inventé la liste. Sans skill, Pi n'ajoute aucun bloc de skills au prompt système : le faux llama.cpp du §9.2, qui renvoie les noms reçus dans le prompt, n'en voit aucun dans ce cas. La procédure faisait reposer le constat sur une réponse du modèle : c'était une erreur de ma part. **Correctif** : `lib/studio/list-skills.mjs` interroge le chargeur de ressources du SDK (celui du CLI), avec la confiance lue dans `trust.json`, sans modèle. TEST-LOCAL.md V1 le place en premier, puis la complétion `/skill:` dans le CLI ; la question au modèle ne reste qu'en complément (`/skill:<nom>`). |
| V8, V9 | ❌ « Retour à Pi Web » ne marchait plus : on revenait sans cesse sur `/studio`. | **Défaut du Studio**, sans lien avec le choix du modèle. Pi-web réécrit lui-même son adresse en `/` (`router.replace`, par exemple `components/AppShell.tsx:837`) et charge cette adresse par une requête RSC : la redirection de `STUDIO_HOME`, qui visait tout `/` sans paramètre, la renvoyait au Studio. Le e2e et le test du conteneur ne vérifiaient que le premier clic. **Correctif** ci-dessous. |

### 10.1 Correctif de `STUDIO_HOME`

`lib/studio/home.ts`, `withStudioHome()`, appelé par `proxy.ts` à la place de l'ancienne redirection :

- `/?pi-web` (« Retour à Pi Web ») mémorise l'endroit dans un cookie `pi_studio_place=pi-web` (HttpOnly, SameSite=Lax, un an) ;
- toute page `/studio…` efface ce cookie ;
- `/` sans paramètre ne redirige vers `/studio` que si ce cookie est absent, et jamais pour une requête RSC (en-têtes `RSC`, `Next-Router-State-Tree`, paramètre `_rsc`).

Résultat : `/` ouvre le dernier endroit utilisé. Dans Pi Web, recharger la page ou retaper l'adresse laisse dans Pi Web. Le diff de `proxy.ts` par rapport à l'amont se réduit : il n'y a plus de fonction locale, seulement deux appels.

Vérifications :

- `lib/studio/proxy.test.mjs` : redirection par défaut, cookie posé puis effacé, requêtes RSC non redirigées ; le scénario du retour de test est rejoué pas à pas ;
- `lib/web-auth-proxy.test.mjs` de pi-web passe inchangé ;
- dans un navigateur (serveur de dev, `STUDIO_HOME=true`) : `/` → `/studio` → « Retour à Pi Web » → réécriture de l'adresse par pi-web → `F5` → adresse retapée (on reste dans Pi Web à chaque étape) → « π Studio » → adresse retapée (Studio).

### 10.2 Autres ajustements de TEST-LOCAL.md

- Un llama.cpp distant est indiqué comme une option : seule la `baseUrl` change.
- Les commandes ne supposent plus le nom de provider `llamacpp-hote`.
- V9 décrit le nouveau comportement et les étapes qui le constatent.

### 10.3 Second passage (2026-10-23)

- **Build de l'image** : un premier essai a échoué en plein `npm run build` (`rpc error … EOF`), parce que le moteur Docker s'est arrêté, sans erreur de code. Le build suivant a réussi.
- **V8 et V9** : ✅ Navigation entre Pi Web et le Studio correcte après le correctif du §10.1.
- **V1** : ✅ Pour le pack `literature-review`, sans skill, le prompt système affiché par Pi Web (bouton « System prompt ») ne contient aucun bloc `<available_skills>`. Les skills citées par le modèle quand on l'interroge sont inventées. TEST-LOCAL.md V1 s'appuie désormais sur ce constat et sur `list-skills.mjs`, jamais sur la réponse du modèle.
- Reste à faire en local : V10 à V12. V3 et V4 se feront au déploiement.

---

## 11. Lot 2 : plan proposé (2026-10-23, à relire avant le code)

Le lot 1 est validé. Ce plan suit la méthode de STUDIO.md §10.3 : fichiers créés et modifiés, tests, puis questions. Rien n'est codé tant qu'il n'est pas relu.

### 11.1 Ce que le lot 2 réutilise de pi-web

| Besoin | Point d'entrée | Constat |
|---|---|---|
| Session neuve, cwd = pack, modèle imposé | `startRpcSession(clé, "", packDir, { initialModel, toolNames, thinkingLevel })` (`lib/rpc-manager.ts`), appelé comme le fait `app/api/agent/new/route.ts` | Une session par cas, sans historique. Elle apparaît dans la barre latérale de pi-web comme toute session. |
| Envoyer la requête et attendre la fin | `wrapper.send({ type: "prompt", message })` répond dès que le message est accepté. La fin du tour se lit sur `wrapper.onEvent()` (`agent_end`). | Sert aussi à mesurer la durée. |
| Timeout | `wrapper.send({ type: "abort" })`, puis `shutdown()` | Un cas qui attend une réponse d'extension (`isAwaitingInput()`) est traité comme bloqué, donc en timeout. |
| Réponse et jetons | `get_last_assistant_text`, `get_session_stats` | Remplissent `tokens.input` et `tokens.output` de `run.json`. |
| Nom `[test]` | `wrapper.send({ type: "set_session_name", name })` | Le préfixe suffit à repérer les sessions de test (§4 : « préfixe ou filtre »). Aucune modification amont. |
| Transcript | `openSessionManager()` / `buildSessionContext()` (`lib/session-reader.ts`), `normalizeToolCalls()` | Export Markdown lisible : requête, réponse finale, appels d'outils avec leurs arguments et un résultat tronqué. |
| Jeu d'outils restreint | `toolNames: ["read"]` | Il ne remplace que les outils de code : les outils MCP actifs restent disponibles (`resolveActiveToolNames()`). **Voir Q-L2-1** pour le blocage de certains outils MCP. |
| « Ouvrir la session » | lien `/?session=<id>` (`lib/session-links.ts`) | Ouvre directement Pi Web grâce au correctif de `STUDIO_HOME`. |

### 11.2 Données (STUDIO.md §2.3 et §2.4)

- **Suites** : `tests/<suite>.md` dans le pack, au format de la spec : en-tête facultatif (`titre`, `skill`), puis un tableau dont les colonnes sont reconnues par leur intitulé, sans tenir compte de la casse ni des accents.
- **Campagnes** : `.studio/runs/<AAAA-MM-JJTHH-MM>_<modèle>/run.json`, avec un fichier `cases/<id>.md` par cas.
  - `run.json` est réécrit, de façon atomique, à chaque changement d'état.
  - `packCommit` est la version enregistrée au lancement.
  - Le lancement avertit s'il reste des modifications non enregistrées dans le pack (bandeau du lot 1).
- **Restriction d'outils** : un champ `tests.tools` dans `pack.json`, par défaut `["read"]`, modifiable dans Configuration (mode avancé) pour élargir le jeu d'outils, par exemple à `["read", "bash"]`.
- **Commits** :
  - un commit à la fin de la campagne : `run.json` et transcripts ;
  - un commit à chaque « Enregistrer les verdicts » ;
  - jamais de commit pendant l'exécution (cela éviterait d'enchaîner des dizaines de versions).

### 11.3 Fichiers

**Créés :**

| Fichier | Contenu |
|---|---|
| `lib/studio/tests/parse.ts` | Parsing et sérialisation des suites. Fonctions pures. Erreurs avec numéro de ligne et correction suggérée : colonne `id` absente, `id` vide ou en double dans le pack, ligne au nombre de colonnes incorrect, en-tête mal formé. Les `|` sont échappés dans les cellules à l'écriture. |
| `lib/studio/tests/suites.ts` | Lister, lire, créer, enregistrer, renommer, supprimer une suite. Mêmes mécanismes que les skills du lot 1 : liste blanche `tests/*.md`, concurrence optimiste, un commit par enregistrement, historique et restauration. |
| `lib/studio/tests/runs.ts` | Création d'une campagne, lecture et écriture de `run.json` (types `RunFile` et `RunCase`), liste des campagnes, verdicts. Au démarrage du serveur, un cas resté `en-cours` (conteneur arrêté pendant une campagne) passe en `erreur` avec le motif « interrompue ». |
| `lib/studio/tests/executor.ts` | Interface injectable `CaseExecutor.run(case, { packDir, model, tools, timeoutMs, signal }) → { status, answer, sessionId, sessionFile, durationMs, tokens }`. Deux implémentations : `piExecutor` (vraie session pi-web, §11.1) et `fakeExecutor` (tests : réponses, délais et erreurs programmés). |
| `lib/studio/tests/runner.ts` | File de campagnes en mémoire (`globalThis`, comme les sessions de pi-web). Exécution séquentielle par défaut ; concurrence de 1 à 4 réglable par campagne. Un cas en erreur ou en timeout n'arrête pas la campagne. Bouton « Arrêter la campagne ». |
| `lib/studio/tests/transcript.ts` | Session vers Markdown : en-tête du cas (suite, id, modèle, version du pack, durée), requête, attendu, réponse finale, appels d'outils. |
| `lib/studio/tests/compare.ts` | Tableau cas × campagnes, avec les verdicts et un filtre par suite. |
| `app/api/studio/packs/[pack]/tests/…` | Suites : GET, POST, PUT, PATCH, DELETE, et historique via la route `history` du lot 1, étendue à `tests/*.md`. |
| `app/api/studio/packs/[pack]/runs/…` | Campagnes : `POST` lance une campagne ; `GET` liste les campagnes ou en lit une (avec sa progression) ; `POST …/stop` arrête ; `PUT …/verdicts` enregistre les verdicts ; `GET …/compare` donne la comparaison. |
| `components/studio/tests/*` | Écrans de la rubrique Tests, en trois onglets. **Suites** : liste et éditeur en tableau, mode Markdown en mode avancé. **Campagnes** : lancement, suivi rafraîchi toutes les 2 s, revue cas par cas avec réponse, appels d'outils repliés, verdict OK, Partiel ou KO, commentaire et « Ouvrir la session ». **Comparaison**. |
| `studio-templates/tests/suite.md` | Suite d'exemple de la spec. |
| Tests | `parse.test.mjs`, `runs.test.mjs`, `runner.test.mjs` (avec l'exécuteur factice : séquence, timeout, erreur, arrêt, reprise après redémarrage), routes, i18n, e2e (deux campagnes, comparaison, verdicts relus après relance du serveur). |

**Intégration réelle sans LLM**, testable dans le cloud : un test lance `piExecutor` contre un faux serveur compatible OpenAI, comme au §9.2.

- Il vérifie la vraie session pi-web, le modèle imposé, le nom `[test]`, l'export du transcript et les jetons.
- Un second faux serveur, qui ne répond jamais, vérifie que le cas passe en `timeout` et que la campagne continue (critère d'acceptation 2).

**Modifiés :**

| Fichier | Modification | Amont ? |
|---|---|---|
| `lib/studio/paths.ts`, `history.ts`, `packs.ts` | Les fichiers `tests/*.md` rejoignent la liste blanche ; le parcours « Évaluer » est calculé. | Non, code Studio |
| `lib/studio/i18n/fr.ts`, `en.ts` | Clés `studio.tests.*` et `studio.runs.*`. | Non |
| `components/studio/PackWorkshop.tsx` | La rubrique Tests est branchée et n'affiche plus « bientôt ». | Non |
| Aucun fichier amont | Le préfixe `[test]` suffit ; aucune modification de la barre latérale de pi-web. | — |

### 11.4 Critères d'acceptation du lot 2 et vérifications

| Critère | Dans le cloud | En local |
|---|---|---|
| Une suite de 4 cas sur deux modèles ; la comparaison affiche les deux colonnes | e2e avec l'exécuteur factice, et intégration avec deux faux modèles | Avec Qwen3-VL-8B et un second modèle |
| Les verdicts survivent à un redémarrage | Test : relecture de `run.json` après redémarrage simulé | `docker compose restart` |
| Un cas qui dépasse le timeout est marqué `timeout` et la campagne continue | Intégration avec un faux serveur muet | Avec un timeout court (30 s) sur une question longue |

### 11.5 Questions sur le lot 2

**Q-L2-1 — Outils MCP bloqués en lecture seule (important pour le lot 3).** pi-web considère `["read"]` comme une sélection en lecture seule. Il bloque alors tout outil MCP qui ne déclare pas `readOnlyHint: true` (`lib/mcp-read-only-policy.ts`, ADR 0006). De nombreux serveurs ne déclarent pas cette annotation. Avec le défaut décidé (`read` + MCP), ces outils seraient refusés pendant les campagnes. Trois options :

- (a) garder ce blocage : seuls les outils MCP annotés en lecture seule servent dans les tests ;
- (b) le pack élargit son jeu d'outils (`tests.tools`) quand un serveur n'est pas annoté ;
- (c) les sessions de test du Studio ne passent pas par ce blocage. Cela demande une modification amont de `rpc-manager.ts`, à justifier.

Je recommande (a) par défaut, avec un avertissement clair dans la revue du cas (« outil bloqué : le serveur ne le déclare pas en lecture seule »). On réévaluera au lot 3, face aux vrais serveurs.

**Q-L2-2 — Les suites lisibles par l'agent.** Les suites se trouvent dans le pack (`tests/`), donc à la portée de l'outil `read` de l'agent testé, attendus compris. Avec `read` seul, le modèle ne peut pas lister les dossiers et ignore où elles se trouvent : le risque est faible. Avec `bash`, il devient réel. Deux options :

- (a) garder `tests/`, comme le prévoit la spec, et avertir quand `tests.tools` contient `bash`, `ls` ou `find` ;
- (b) déplacer les suites dans `.studio/tests/`. Cela ne réduit le risque que légèrement, puisque l'outil `read` lit n'importe quel chemin.

Je recommande (a).

**Q-L2-3 — Suivi en temps réel.** Je propose un rafraîchissement toutes les 2 secondes plutôt qu'un flux SSE : c'est plus simple et suffisant pour des cas qui durent des dizaines de secondes. D'accord ?

**Q-L2-4 — Redémarrage pendant une campagne.** Les cas `en-cours` passent en `erreur` (« interrompue »), et la campagne n'est pas relancée automatiquement. Un bouton « Relancer les cas non terminés » crée une nouvelle campagne. D'accord ?

**Q-L2-5 — Réglages par campagne.** La maquette montre une température et un nombre maximal de jetons par test. Pi ne permet pas de les régler par session, seulement par modèle dans `models.json` (`samplingParams`). Je propose de ne retenir que le niveau de raisonnement (`thinkingLevel`) par campagne, et de laisser température et jetons à la configuration du modèle. D'accord ?

**Q-L2-6 — Notation automatique** (question ouverte 3 de la spec) : je suis la proposition de la spec, **pas de notation automatique** dans le MVP, seulement le verdict humain.

**Q-L2-7 — Choix du modèle.** Un modèle par campagne. Pour comparer deux modèles, on lance deux campagnes. Faut-il pouvoir lancer la même campagne sur plusieurs modèles d'un seul geste ? Elle serait alors découpée en campagnes successives, une par modèle.

**Q-L2-8 — Sessions de test dans pi-web.** Elles s'appellent `[test] <pack> · <id du cas> · <modèle>` et se regroupent sous le projet du dépôt des packs, au milieu des sessions de travail. Le préfixe suffit-il, ou faut-il un filtre dans la barre latérale ? Le filtre serait une modification amont autorisée (§4), mais elle ajoute du code dans `SessionSidebar.tsx`.

### 11.6 Décisions (2026-10-23)

Recommandations retenues telles quelles :

- **Q-L2-1** : le blocage des outils MCP non annotés est gardé, avec un message dans la revue du cas.
- **Q-L2-2** : les suites restent dans `tests/` ; un avertissement s'affiche si `tests.tools` contient `bash`, `ls` ou `find`.
- **Q-L2-3** : suivi rafraîchi toutes les 2 s.
- **Q-L2-4** : un cas interrompu passe en `erreur`, et un bouton relance les cas non terminés.
- **Q-L2-5** : seul le niveau de raisonnement se règle par campagne.
- **Q-L2-6** : pas de notation automatique.
- **Q-L2-7** : un modèle par campagne.
- **Q-L2-8** : le préfixe `[test]` suffit, sans filtre dans la barre latérale.

## 12. Lot 2 — livraison (2026-10-23)

### 12.1 Ce qui est livré

- **Rubrique Tests** du pack, en trois onglets (`components/studio/tests/`) :
  - **Suites** : liste, éditeur en tableau (identifiant, requête, attendu, sources attendues ; skill testée), validation avec ligne et correction, historique et restauration, renommage, suppression. En mode avancé, le texte brut de la suite.
  - **Campagnes** : lancement (suites ou cas un par un, modèle, niveau de raisonnement, délai par cas en minutes, cas en parallèle de 1 à 4), avertissement si des modifications hors Studio ne sont pas enregistrées, suivi rafraîchi toutes les 2 s, « Arrêter », « Relancer les cas non terminés ». Revue cas par cas : requête, attendu, réponse rendue en Markdown, appels d'outils repliés (« bloqué » pour un outil MCP refusé en lecture seule), verdict OK / Partiel / KO, commentaire, « Ouvrir la session », « Enregistrer les verdicts ».
  - **Comparaison** : cas × campagnes, verdict ou état dans chaque cellule, commentaire, filtre par suite ; l'en-tête d'une colonne ouvre la campagne.
- **Configuration** (mode avancé) : « Outils des sessions de test » (`tests.tools` dans `pack.json`), avec un avertissement pour `bash`, `ls` et `find` (Q-L2-2).
- **Parcours** : « Évaluer » est « En cours » dès qu'une suite ou une campagne existe, « Prêt » quand une campagne terminée a tous ses cas jugés.
- **Moteur** (`lib/studio/tests/`) : `parse.ts`, `suites.ts`, `runs.ts`, `runner.ts`, `executor.ts` et `pi-executor.ts`, `transcript.ts`, `compare.ts`, `active-runs.ts`, `run-types.ts`. Routes : `tests`, `tests/[suite]`, `runs`, `runs/[run]` (GET, POST `stop` | `rerun`, PUT verdicts), `compare`.

### 12.2 Écarts au plan du §11 et choix à connaître

- **Arrêt et relance** passent par `POST …/runs/<id>` avec `{ action: "stop" | "rerun" }`, les verdicts par `PUT …/runs/<id>`, la comparaison par `GET …/compare` : moins de routes que prévu au §11.3.
- **Pas de reprise au démarrage du serveur** : une campagne restée `en-cours` sans exécutant vivant est marquée `interrompue` à sa première lecture (liste ou ouverture), puis enregistrée comme une version par « PI Studio ». Même effet, sans tâche au démarrage.
- **Fin du tour** : `piExecutor` attend les événements `prompt_done` / `prompt_error` de pi-web (plutôt que `agent_end`), sonde `isAwaitingInput()` chaque seconde (le cas passe en `erreur` avec « L'agent a demandé une réponse à l'utilisateur »), puis lit les messages dans le fichier de session.
- **Délai minimal** : 10 s côté serveur, 1 minute dans l'écran.
- **`run.json`** est la seule source de vérité de la campagne ; ses écritures passent par une file par campagne, pour que l'avancement et les verdicts ne s'écrasent jamais.
- `.studio/runs/<campagne en cours>/` est exclu du bandeau « Modifié en dehors du Studio » le temps de la campagne.
- **e2e** : les deux campagnes passent par de vraies sessions pi-web, sur un faux serveur compatible OpenAI lancé par le script (plutôt que l'exécuteur factice, que le serveur de dev ne peut pas recevoir). Les verdicts sont relus après un rechargement de la page ; la relecture après redémarrage du serveur est couverte par `runner.test.mjs` et par V15 en local.
- **Aucun fichier amont** n'est modifié : le lot 2 ne touche que du code Studio.

### 12.3 Tests

- **Unitaires et routes** (`npm test`) : `lib/studio/tests/parse.test.mjs` (4), `lib/studio/tests/runner.test.mjs` (7 : suites, séquence, timeout, concurrence et arrêt, sous-ensemble et refus, verdicts après redémarrage et comparaison, campagne interrompue), `app/api/studio/routes.test.mjs` (+1 : suites, campagne, verdicts, comparaison, outils de test), `lib/studio/i18n.test.mjs`. Tous verts.
- **Intégration sans LLM** : `lib/studio/tests/pi-executor.integration.test.mjs`, vraies sessions pi-web contre un faux serveur : skill du pack dans le prompt système, nom `[test]`, outils `["read"]`, une requête par cas sans historique, jetons, transcript, et un modèle muet qui passe chaque cas en `timeout` sans arrêter la campagne.
- **e2e** (`node e2e/studio.mjs`, Chromium) : parcours du lot 1, puis suite de 4 cas, deux campagnes, verdicts, comparaison, sans jargon à l'écran, et `git log` (une version par enregistrement de suite, par campagne et par verdicts).
- **Échecs connus sans lien avec le Studio** : dans ce conteneur, `npm test` échoue aussi sur `lib/rotate-preview-secrets.test.mjs` (exécution en root), `app/api/models/route.test.mjs` et `lib/rpc-manager-chat-only.integration.test.mjs`. Les deux derniers échouent de la même façon sans les changements du lot 2.

### 12.4 Critères d'acceptation du lot 2

| Critère | Statut |
|---|---|
| Une suite de 4 cas lancée sur deux modèles ; la comparaison affiche les deux colonnes. | ✅ e2e (deux faux modèles, vraies sessions) et intégration. En local : V14 avec Qwen3-VL-8B. |
| Les verdicts survivent à un redémarrage. | ✅ `runner.test.mjs` (tout est relu depuis les fichiers, rien en mémoire) ; e2e après rechargement. En local : V15. |
| Un cas qui dépasse le délai est marqué `timeout` et la campagne continue. | ✅ `runner.test.mjs` et intégration (modèle muet). En local : V16. |

### 12.5 Test local (2026-10-25)

L'intégratrice a passé V13 à V16 avec un vrai modèle (llama.cpp) : rien à corriger. Le lot 2 est validé.

## 13. Lot 3 : plan proposé (2026-10-25, à relire avant le code)

Ce plan suit la même méthode que pour le lot 2 (STUDIO.md §10.3) : fichiers, tests, puis questions. Rien n'est codé tant qu'il n'est pas relu.

### 13.1 Ce que le lot 3 réutilise de pi-web

| Besoin | Point d'entrée | Constat |
|---|---|---|
| Écrire `.pi/mcp.json` | `editMcpConfigFile()`, `insertMcpServer()`, `removeMcpServer()`, `setMcpServersEnabled()`, `setMcpServerExposure()` (`lib/mcp-config-file.ts`), cible `{ scope: "project", cwd: <pack>, allowedRoots: { <dépôt des packs> } }` | Verrou, écriture atomique, indentation conservée, refus typés (`unparsable`, `name-taken`, `link-outside`…). Le Studio y ajoute son propre verrou du dépôt et un commit, comme pour les autres fichiers. |
| Valider une entrée comme Pi | `validateMcpServerConfig()` du SDK, via `loadPiSdkInternals()` (`lib/pi-sdk-internals.ts`), et `readMcpServerEntry()` / `readMcpServerConfig()` (`lib/mcp-entry-request.ts`, `lib/mcp-config-read.ts`) | « Accepté par le Studio » implique « chargé par Pi ». Les noms qui entrent en collision (`a-b` et `a_b`) sont refusés comme le fait le chargeur. |
| Inspecter | `testMcpServer()` (`lib/mcp-test.ts`) : connexion bornée (15 s par requête, 20 s au total), `initialize` puis `tools/list`, messages masqués, statut enregistré pour Settings › MCP | Le résultat de pi-web ne garde que la première ligne de la description et **pas le schéma** des outils. Le Studio passe sa propre fonction `connect` (option prévue par `testMcpServer`) : `openTestConnection()` puis `observeTestConnection()`, et il lit au passage les outils complets de la connexion (description, `inputSchema`, annotations) avant de la fermer. File d'attente, délai et statut restent ceux de pi-web. **Aucune modification amont.** |
| Contrôles avant connexion | `mcpProjectTrustRefusal()`, `findWebPasswordField()` | Un pack non approuvé n'est pas inspecté (même message que le bandeau du lot 1). Une entrée qui cite `PI_WEB_PASSWORD` est refusée. |
| Sessions de test | `McpHost` (`lib/mcp-host.ts`) | Les sessions du lot 2 chargent déjà `.pi/mcp.json` du pack (projet approuvé) et attendent jusqu'à 10 s les serveurs `direct` avant le premier prompt. Rien à changer, sauf la politique de lecture seule (Q-L3-1). |

### 13.2 Ce que le Studio écrit

Une entrée du format `mcpServers` du MCP intégré de Pi, par exemple :

```json
{
  "mcpServers": {
    "openalex": {
      "url": "https://mcp.example.fr/mcp",
      "description": "Découverte bibliographique dans OpenAlex.",
      "headers": { "Authorization": "Bearer ${OPENALEX_TOKEN}" },
      "exposure": "direct"
    }
  }
}
```

- **Transport** : seulement `url` en `http://` ou `https://`. `command` (stdio) et `type: "sse"` sont refusés, dans le formulaire, dans l'éditeur brut et par la route, avec un message qui dit que ces serveurs se configurent hors du Studio. Le MCP intégré n'a pas de repli SSE (écart E2 levé).
- **Authentification** : `Aucune`, ou `Jeton Bearer via variable d'environnement`. Le Studio n'enregistre que le nom de la variable (`^[A-Z_][A-Z0-9_]*$`) dans `"Authorization": "Bearer ${NOM}"`. Il indique si la variable existe dans l'environnement du serveur (oui ou non, jamais sa valeur) ; `PI_WEB_PASSWORD` est refusé.
- **Exposition** : `"exposure": "direct"` à la création. En mode avancé, une exposition par outil (`toolExposure`), à partir de la liste de la dernière inspection (Q-L3-7), et le délai par requête (`timeout`).
- **Activer / désactiver** : `enabled: false` dans l'entrée (le SDK retire la clé quand on réactive).
- **Suppression** : avec confirmation ; restauration par l'historique du lot 1.
- Chaque changement = un commit : `[pack] Ajoute serveur MCP openalex`, `Modifie…`, `Active…`, `Désactive…`, `Supprime…`.

### 13.3 Fichiers

**Créés :**

| Fichier | Contenu |
|---|---|
| `lib/studio/mcp/policy.ts` | Fonctions pures : identifiant, URL, nom de variable, refus `command` / `sse` / `auth.provider` / OAuth, construction de l'entrée depuis le formulaire et lecture inverse (une entrée hors politique est signalée comme « configurée hors du Studio »). Codes d'erreur traduits. |
| `lib/studio/mcp/servers.ts` | Lister (serveurs du pack, avec leur état et la présence de la variable ; serveurs globaux, voir Q-L3-2), ajouter, modifier, activer, désactiver, supprimer, via `lib/mcp-config-file.ts`, sous le verrou du dépôt, un commit par changement. Validation SDK avant écriture. |
| `lib/studio/mcp/inspect.ts` | Interface injectable `McpInspector` : `piInspector` (§13.1) et un inspecteur factice pour les tests. Résultat : état (`connecté`, `connexion OAuth demandée`, `échec`, `délai dépassé`), message en français, `serverInfo`, outils (nom, description complète, annotation lecture seule, exposition, schéma). |
| `app/api/studio/packs/[pack]/mcp/route.ts` | GET liste, POST ajout. |
| `app/api/studio/packs/[pack]/mcp/[server]/route.ts` | GET, PUT (formulaire), PATCH (`enabled`, renommage), DELETE. |
| `app/api/studio/packs/[pack]/mcp/[server]/inspect/route.ts` | POST : inspection. |
| `components/studio/mcp/McpSection.tsx` | La rubrique, sur le modèle de la maquette : liste à gauche (état, interrupteur), carte « Serveur MCP » à droite avec le bandeau « Transport verrouillé : Streamable HTTP », l'endpoint, la description, l'authentification, puis « Inspecter tools/list » et la liste des outils (schéma replié dans `<details>`). Pas de version du protocole (le MCP intégré n'en a pas) ni d'« agents autorisés » (hors périmètre, lot 5). |
| `components/studio/mcp/ToolExposureEditor.tsx` | Mode avancé : exposition par outil, et éditeur brut de `.pi/mcp.json` (le `FileEditor` du lot 1, validé à l'enregistrement par `policy.ts`). |
| Tests | `policy.test.mjs`, `servers.test.mjs` (fichier, commits, refus, octets identiques à ceux des éditeurs du SDK), routes, i18n, **intégration** (§13.4), e2e. |

**Modifiés :**

| Fichier | Modification | Amont ? |
|---|---|---|
| `lib/studio/history.ts`, `commit-message.ts` | `.pi/mcp.json` a son propre éditeur ; messages de commit des serveurs ; libellé « Serveurs MCP » dans les historiques. | Non |
| `lib/studio/packs.ts`, `types.ts` | Étape « Connecter » calculée (Q-L3-4). | Non |
| `lib/studio/tests/pi-executor.ts`, `runner.ts` | Option de la politique de lecture seule (Q-L3-1). | Non |
| `components/studio/PackWorkshop.tsx` | La rubrique MCP est branchée et n'affiche plus « bientôt » ; `describePath` pour `.pi/mcp.json`. | Non |
| `lib/studio/i18n/fr.ts`, `en.ts` | Clés `studio.mcp.*`. | Non |
| `lib/rpc-manager.ts`, `lib/mcp-read-only-policy.ts` | **Seulement si Q-L3-1 (b) est retenue** : une option `mcpReadOnlyPolicy: false` de `startRpcSession()`, utilisée par les sessions de test du Studio. Trois lignes environ, consignées au §8.2. | **Oui** |

### 13.4 Tests et critères d'acceptation

| Critère | Dans le cloud | En local |
|---|---|---|
| Ajout d'un serveur Streamable HTTP par le formulaire, inspection réussie | e2e contre un **faux serveur MCP Streamable HTTP** lancé par le script (`initialize`, `tools/list`, `tools/call`, réponses JSON), avec un jeton Bearer lu dans une variable d'environnement | Avec le serveur MCP réel de l'établissement |
| Une session de test du pack appelle un de ses outils en exposition `direct` (`mcp__<serveur>__<outil>`) | Intégration : campagne d'un cas, faux modèle qui demande `mcp__<serveur>__<outil>` puis répond ; on vérifie l'appel reçu par le faux serveur, l'en-tête `Authorization`, et l'appel dans `run.json` et le transcript | Campagne d'un cas avec Qwen3-VL-8B, dont la requête demande d'utiliser l'outil |
| Ajout d'un serveur stdio refusé avec un message clair | Unitaire, routes et e2e : une commande (`npx …`) dans le champ endpoint, une entrée `command` dans l'éditeur brut, une requête `command` envoyée à la route | Même chose |

Vérifications locales à ajouter à TEST-LOCAL.md : V17 (ajout et inspection du vrai serveur), V18 (campagne qui appelle un outil), V19 (stdio refusé, serveur non joignable, variable manquante), V20 (Settings › MCP de pi-web montre les mêmes serveurs pour le pack).

### 13.5 Questions sur le lot 3

**Q-L3-1 — Les outils MCP sans `readOnlyHint` pendant les tests (décisif pour le critère d'acceptation).** Au lot 2, on a gardé le blocage de pi-web (Q-L2-1) : avec les outils `read`, une session est « en lecture seule » et tout outil MCP que son serveur ne déclare pas `readOnlyHint: true` est refusé. Beaucoup de serveurs ne le déclarent pas. Or le seul moyen d'en sortir avec les réglages actuels est de donner `bash`, `edit` ou `write` au modèle testé. Options :

- (a) garder le blocage : seuls les outils annotés servent en test. L'inspection montre pour chaque outil « déclaré en lecture seule » ou « sera bloqué en test » ;
- (b) un réglage du pack, dans Configuration : « Outils MCP pendant les tests : tous les outils du pack » ou « seulement ceux déclarés en lecture seule ». Il demande la petite option amont décrite au §13.3 ;
- (c) donner un outil d'écriture au modèle quand le pack a des serveurs MCP. Déconseillé.

Je recommande **(b)**, avec « tous les outils du pack » par défaut : les serveurs sont choisis par l'intégratrice et l'inspection montre l'annotation de chaque outil. Les sessions de travail de pi-web gardent leur règle.

**Q-L3-2 — Les serveurs globaux.** Les serveurs de `~/.pi/agent/mcp.json` (Settings › MCP, portée globale) sont aussi chargés dans les sessions de test du pack, mais ne font pas partie du pack (ni de l'export du lot 4). Je propose de les afficher en lecture seule sous la liste, avec un interrupteur « Désactiver dans ce pack » (une entrée de surcharge `{ "enabled": false }` dans `.pi/mcp.json`, comme le fait `/mcp`). D'accord ?

**Q-L3-3 — Identifiant d'un serveur.** Il donne le nom des outils vus par le modèle (`mcp__openalex__search_works`). Je propose les mêmes règles que pour les skills : minuscules, chiffres et tirets, 64 caractères au plus. Renommer un serveur reste possible (les campagnes passées gardent l'ancien nom des outils).

**Q-L3-4 — L'étape « Connecter » du parcours.** Je propose : « En cours » dès qu'un modèle par défaut ou un serveur est configuré ; « Prêt » quand le pack a un modèle par défaut et que chaque serveur actif est conforme et a réussi une inspection depuis le démarrage du serveur. Un pack sans serveur MCP peut être « Prêt ». Faut-il au contraire exiger au moins un serveur ?

**Q-L3-5 — Entrées hors politique.** Une entrée écrite à la main (stdio, OAuth, `auth.provider`) reste dans le fichier : le Studio l'affiche « configurée hors du Studio », permet de l'activer, de la désactiver ou de la supprimer, mais pas de la modifier. L'éditeur brut du mode avancé refuse d'enregistrer une entrée stdio ou SSE. Une modification faite hors du Studio et « conservée » par le bandeau du lot 1 est acceptée telle quelle : c'est le geste de l'intégratrice. D'accord ?

**Q-L3-6 — Code mode global.** Si Settings › Outils de pi-web règle le Code mode sur « toujours » (`codemode.mode: "only"`), les outils `direct` ne sont plus déclarés au modèle, qui ne les atteint que par des scripts. Je propose un avertissement dans la rubrique MCP quand c'est le cas, sans rien écrire. Faut-il plutôt que le pack fixe lui-même `codemode` dans `.pi/settings.json` ?

**Q-L3-7 — Exposition par outil (mode avancé).** Je propose de n'offrir que `direct` et `hidden` (masquer un outil), les deux utiles à un petit modèle ; `deferred` et `codemode` restent affichés s'ils sont déjà dans le fichier. D'accord ?

**Q-L3-8 — Coller une configuration.** pi-web sait importer une configuration collée (`lib/mcp-import*.ts` : JSON d'un autre client, ligne `claude mcp add …`). On pourrait proposer « Coller une configuration » à côté du formulaire, avec le même refus du stdio. Je propose de ne pas le faire au lot 3 (le formulaire suffit), sauf si vous le souhaitez.

### 13.6 Décisions (2026-10-25)

Recommandations retenues telles quelles : Q-L3-1 (b), réglage du pack, « tous les outils » par défaut, avec l'option amont M8 ; Q-L3-2 serveurs globaux en lecture seule avec « Désactiver dans ce pack » ; Q-L3-3 identifiant au format des skills ; Q-L3-4 « Connecter » prêt sans serveur obligatoire ; Q-L3-5 entrées hors politique affichées, activables, supprimables, non modifiables, éditeur brut qui refuse les serveurs lancés par une commande et SSE ; Q-L3-6 simple avertissement ; Q-L3-7 « direct » et « Masqué » seulement ; Q-L3-8 pas de collage de configuration.

## 14. Lot 3 — livraison (2026-10-25)

### 14.1 Ce qui est livré

- **Rubrique MCP** (`components/studio/mcp/McpSection.tsx`) :
  - liste des serveurs du pack avec leur état (Désactivé, Hors Studio, Refusé par Pi, Jeton absent, À inspecter, Inspecté, Échec), « Nouveau serveur » ;
  - carte « Serveur MCP » : bandeau « Transport verrouillé : Streamable HTTP », identifiant (avec le nom que le modèle verra, `mcp__<id>__…`), adresse, description, authentification `Aucune` ou `Jeton Bearer via variable d'environnement` (nom de la variable seulement, avec « La variable est définie / n'est pas définie dans le conteneur »), interrupteur « Actif », suppression avec confirmation, historique ;
  - « Inspecter tools/list » : état, `serverInfo`, et pour chaque outil la description complète, « lecture seule » ou « non déclaré en lecture seule » (« sera bloqué en test » si le pack garde la règle de pi-web), l'exposition et le schéma des paramètres replié ;
  - mode avancé : délai par requête, exposition par outil (« Comme le serveur » ou « Masqué », à partir de la dernière inspection), éditeur brut de `.pi/mcp.json` ;
  - serveurs de Pi Web (globaux) en lecture seule, avec la case « Actif dans ce pack » ;
  - avertissements : Code mode « toujours », pack non approuvé, fichier mal formé.
- **Configuration** (mode avancé) : « Outils MCP pendant les tests : tous les outils des serveurs du pack / seulement ceux déclarés en lecture seule » (`tests.mcpTools` dans `pack.json`, absent par défaut). Les campagnes l'enregistrent dans `run.json` (`options.mcpTools`).
- **Parcours** : « Connecter » est calculé (Q-L3-4).
- **Moteur** (`lib/studio/mcp/`) : `policy.ts` (règles pures, partagées avec l'écran), `servers.ts` (lecture par le lecteur de pi-web, écriture par son écrivain, validation par le SDK, un commit par changement), `inspect.ts` (inspecteur injectable ; `piInspector` passe par le Test de pi-web avec sa propre fonction `connect`), `inspections.ts` (dernière inspection en mémoire). Routes : `mcp` (GET, POST ajout ou serveur global), `mcp/[server]` (GET, PUT, PATCH `enabled`, DELETE), `mcp/[server]/inspect` (POST).

### 14.2 Écarts au plan du §13 et choix à connaître

- L'exposition par outil est dans le formulaire de `McpSection.tsx`, pas dans un composant `ToolExposureEditor.tsx` séparé.
- Le renommage passe par le formulaire (PUT avec un nouvel identifiant), pas par PATCH. L'ordre des serveurs dans le fichier est conservé.
- Les codes de problème du formulaire sont `serverNameInvalid` et `serverDescriptionTooLong`, pour ne pas reprendre ceux des skills.
- Une entrée collée dans une requête (`command`, `type: "sse"`) est refusée avec `mcpTransportRefused`, plutôt qu'avec « adresse manquante ».
- L'inspection ne contacte pas le serveur si la variable du jeton n'est pas définie (état « Jeton absent »).
- Si une inspection de pi-web (Settings › MCP) est déjà en cours pour la même entrée, le Studio la rejoint : il n'a alors pas les schémas (« Paramètres non disponibles : relancez l'inspection »).

### 14.3 Tests

- **Unitaires et routes** : `lib/studio/mcp/mcp.test.mjs` (5 : règles du formulaire ; entrées écrites et relues ; ajout, renommage, activation, suppression, serveurs globaux et collisions de noms, avec un commit chacun ; entrée écrite à la main et éditeur brut ; inspection et étape « Connecter »), `app/api/studio/routes.test.mjs` (+1), `lib/studio/i18n.test.mjs`. Tous verts.
- **Intégration sans vrai serveur ni vrai modèle** : `lib/studio/mcp/mcp.integration.test.mjs`. Faux serveur MCP Streamable HTTP derrière un jeton Bearer, faux modèle compatible OpenAI. Le serveur est ajouté par `addMcpServer`, inspecté par `piInspector` (schéma et description complets), puis une campagne d'un cas, en vraie session pi-web, appelle `mcp__biblio__search_works` déclaré en `direct` à côté de `read`. Le serveur reçoit l'appel avec l'en-tête `Authorization` tiré de la variable. Avec « seulement ceux déclarés en lecture seule », le même appel est bloqué et n'atteint pas le serveur.
- **e2e** (`node e2e/studio.mjs`) : lots 1 et 2, puis une commande refusée dans le formulaire, l'ajout d'un faux serveur avec jeton, l'inspection, le contenu exact de `.pi/mcp.json` et la version enregistrée. Aucun terme interdit à l'écran.
- `lib/rpc-manager-chat-only.integration.test.mjs` échoue toujours, comme avant le lot 2 (§12.3).

### 14.4 Critères d'acceptation du lot 3

| Critère | Statut |
|---|---|
| Ajout d'un serveur Streamable HTTP par le formulaire, inspection réussie. | ✅ e2e et intégration (faux serveur). En local : V17 avec le vrai serveur. |
| Une session de test du pack appelle un de ses outils en exposition `direct` (`mcp__<serveur>__<outil>`). | ✅ Intégration (vraie session pi-web, faux modèle). En local : V18 avec Qwen3-VL-8B. |
| Tentative d'ajout d'un serveur stdio refusée avec un message clair. | ✅ Unitaire, routes (commande dans l'adresse, entrée `command`), éditeur brut, e2e. En local : V19. |

### 14.5 Test local (2026-10-25) et corrections

| Vérification | Résultat | Suite |
|---|---|---|
| V17 | ✅ Streamable HTTP sans authentification et avec jeton Bearer. ❌ Le MCP officiel d'OpenAlex, qui passe par OAuth 2.1 : « Le serveur demande une connexion par compte (OAuth), que le Studio ne gère pas. » | **Comportement prévu** (OAuth hors périmètre du Studio, STUDIO.md §8), mais le message laissait l'utilisatrice sans suite. **Correctif** ci-dessous. |
| V18 | ✅ Avec le MCP de HAL et Qwen3.6-27B. | — |
| V19 | ✅ | — |
| V20 | ✅ Pi Web montre les mêmes serveurs, et permet d'aller jusqu'à la connexion du serveur OpenAlex. | — |
| Affichage | ❌ Pas de défilement sur les pages longues (outils d'un serveur inspecté). | **Défaut du Studio**, présent depuis le lot 1 : `app/globals.css` fixe `html` et `body` à la hauteur de la fenêtre avec `overflow: hidden`, et la page Studio n'avait pas de conteneur de défilement. **Correctif** ci-dessous. |

**Correctif OAuth.** Le Studio ne se connecte toujours pas lui-même à un serveur OAuth. En revanche, la connexion faite dans Pi Web (Réglages › MCP, partie projet du pack) range le jeton dans `mcp-auth.json`, que lisent aussi l'inspection du Studio (le Test de pi-web) et les sessions de test, sous la clé `mcp__<identifiant>|<adresse>`. Désormais :

- une inspection qui répond « connexion par compte demandée » affiche la marche à suivre et un bouton « Ouvrir ce pack dans Pi Web » (`/?cwd=<dossier du pack>`, Réglages ouverts sur MCP) ;
- l'état du serveur devient « Connexion par compte », puis « Compte connecté » quand Pi Web a un jeton pour lui (lecture du fichier sans jamais en renvoyer le contenu) ;
- renommer le serveur ou changer son adresse demande une nouvelle connexion : le message le dit.

Test : `mcp.test.mjs` (+1, état « connecté » lu depuis `mcp-auth.json`, jeton jamais renvoyé). La connexion OAuth réelle reste à vérifier en local (V17 bis).

**Correctif du défilement.** `.studio-page` a la hauteur de la fenêtre et défile (`overflow-y: auto`) ; l'atelier grandit avec son contenu. Les barres « Enregistrer » restent collées en bas de l'écran. L'e2e vérifie que la page défile jusqu'au dernier outil inspecté.

### 14.6 V17 bis (2026-10-25) : le retour de connexion en conteneur

Le rebond du Studio vers Pi Web fonctionne. La page de retour d'openalex.org, `http://127.0.0.1:<port>/callback?code=…`, ne s'affiche pas : le serveur de retour que Pi ouvre pour la connexion écoute sur la boucle locale **du conteneur**, sur un port pris au hasard et non publié ; le navigateur, sous Windows, ne l'atteint pas. Publier un port n'y changerait rien (le serveur n'écoute que sur 127.0.0.1 dans le conteneur), et `oauth.callbackPort` n'est pas exprimable dans le formulaire du Studio.

Pi Web a prévu ce cas : la ligne « Sign in » montre toujours le champ « Address the browser landed on ». On y colle l'adresse de la page qui ne s'affiche pas, puis « Continue ». La marche à suivre du Studio et TEST-LOCAL (V17 bis) le disent désormais. Aucun changement de code au-delà de ces textes.

V17 bis est validée par l'intégratrice (2026-10-25) : connexion OAuth faite dans Pi Web, puis inspection et campagne du Studio avec le serveur OpenAlex. Le lot 3 est validé.

## 15. Lot 4 : plan proposé (2026-10-25, à relire avant le code)

Même méthode que pour les lots 2 et 3 : fichiers, tests, puis questions. Rien n'est codé tant que le plan n'est pas relu.

### 15.1 Ce que le lot 4 réutilise

| Besoin | Point d'entrée | Constat |
|---|---|---|
| Contrôles du pack | `listSkills()` / `validateSkillFile()` (lot 1), `readSuite()` (lot 2), `listMcpServers()` et `inspectMcpServer()` (lot 3), `readRuns()` (lot 2), `getProjectTrustStatus()` et la route `pi-check` (lot 1) | Tout existe : la validation du lot 4 assemble ces résultats en une liste verte, orange ou rouge. |
| Secrets | `literalSecretFields()` et `looksLikeSecretValue()` (`lib/mcp-secrets.ts` de pi-web) | Repèrent une valeur littérale (jeton, mot de passe) dans `env` et `headers` d'une entrée MCP. Le Studio n'en écrit jamais, mais un fichier modifié à la main peut en contenir. |
| Version et tag | `withPacksLock()`, `commitPackChange()` (lot 1), plus `git tag -a` (nouveau, dans `lib/studio/git.ts`) | Tag annoté `<pack>/v<version>` sur le commit de publication ; la note de version en est le message, l'auteur du tag la personne connectée. Le Studio ne pousse jamais (STUDIO.md §10.5). |
| Archive | `git archive --format=zip --prefix=<pack>-v<version>/ <tag>:<pack> -- . ':(exclude).studio/runs'` | Essayé : l'archive reprend exactement la version taguée, sans les fichiers non enregistrés ni `.studio/runs/`. **Aucune nouvelle dépendance** (`jszip` n'est présent que par `mammoth`). |

### 15.2 Valider le pack

Le bouton « Valider » existant devient le contrôle global du lot 4, en liste verte, orange ou rouge :

| Contrôle | Rouge (bloquant) | Orange (avertissement) |
|---|---|---|
| Pi charge le pack | Dossier non approuvé | — |
| Contexte et consignes | `AGENTS.md` ou prompt système vide | — |
| Skills | Une skill a un problème bloquant ; aucune skill | Avertissements (liens relatifs…) ; une skill que Pi ne charge pas |
| Serveurs MCP : fichier | `.pi/mcp.json` mal formé ; une entrée refusée par Pi ; une entrée lancée par une commande ou en SSE | Une entrée « configurée hors du Studio » (OAuth, autres en-têtes) |
| Serveurs MCP : joignables | Un serveur actif dont l'inspection échoue ou dépasse le délai | Connexion par compte à faire ; jeton absent du conteneur |
| Secrets | Une valeur littérale de jeton ou de mot de passe dans `.pi/mcp.json` ou `.pi/settings.json` | — |
| Suites de tests | Une suite avec un problème bloquant | Aucune suite |
| Dernière campagne | — | Un cas `ko`, ou des cas non jugés ; aucune campagne |
| Dossiers parents | — | Un `AGENTS.md` ou `CLAUDE.md` au-dessus du pack, qui s'appliquerait sans faire partie de l'export (écart E6) |
| Modifications hors Studio | — | Le bandeau « Modifié en dehors du Studio » est affiché (la validation porte sur ce qui est enregistré) |

Les inspections MCP sont lancées par la validation (Q-L4-4). Chaque ligne dit quoi corriger et mène à la rubrique concernée.

### 15.3 Publier une version

Depuis le dialogue de validation : « Publier une version… », avec une note de version obligatoire (texte libre).

1. La validation est relancée côté serveur au moment de publier.
2. `version` de `pack.json` passe à la version suivante (Q-L4-3).
3. Le statut passe à `valide` si la validation est entièrement verte (Q-L4-2).
4. Un commit « Publie la version 0.5 », puis le tag annoté `literature-review/v0.5`, dont le message est la note.
5. Refus si le tag existe déjà, ou dans les cas de Q-L4-1 et Q-L4-5.

L'Historique du pack reçoit une partie « Versions publiées » : version, date, autrice, note, et un bouton « Exporter ».

### 15.4 Exporter

Le bouton « Exporter » de l'en-tête (masqué depuis Q13) réapparaît. Il ouvre un dialogue : choix d'une version publiée (la dernière par défaut), case « Inclure les résultats des campagnes » (décochée), puis téléchargement de `literature-review-v0.5.zip`.

- Contenu : le dossier du pack **tel qu'il était à la version taguée**, sous un dossier racine `literature-review-v0.5/`, sans `.studio/runs/` sauf si la case est cochée. Un pack non publié ne s'exporte pas.
- Avant d'envoyer l'archive, le serveur relit `.pi/mcp.json` et `.pi/settings.json` **de cette version** et refuse s'ils contiennent une valeur secrète littérale.
- L'archive est un projet Pi standard : décompressée n'importe où, `pi` y charge les consignes, les skills et les serveurs MCP (V24).

### 15.5 Fichiers

**Créés :**

| Fichier | Contenu |
|---|---|
| `lib/studio/release/validate.ts` | `validatePack(packId, inspector)` : la liste des contrôles du §15.2, chacun avec un niveau, un code traduit, des paramètres et la rubrique à ouvrir. Fonction testable avec l'inspecteur factice du lot 3. |
| `lib/studio/release/secrets.ts` | Recherche des valeurs secrètes littérales dans le texte de `.pi/mcp.json` et `.pi/settings.json` (fichier courant ou d'une version). |
| `lib/studio/release/publish.ts` | Version suivante, `publishVersion()`, `listPublishedVersions()` (lecture des tags du pack). |
| `lib/studio/release/export.ts` | `exportVersion(packId, version, { runs })` : contrôle des secrets, puis flux zip de `git archive`. |
| `app/api/studio/packs/[pack]/validate/route.ts` | POST : lance la validation (inspections comprises). |
| `app/api/studio/packs/[pack]/versions/route.ts` | GET versions publiées, POST publier. |
| `app/api/studio/packs/[pack]/export/route.ts` | GET `?version=&runs=` : le fichier zip. |
| `components/studio/release/ValidationDialog.tsx`, `PublishDialog.tsx`, `ExportDialog.tsx`, `PublishedVersions.tsx` | Les écrans. L'actuel `ValidationDialog` de `PackWorkshop.tsx` y est déplacé et étendu. |
| Tests | `validate.test.mjs`, `publish.test.mjs` (version, tag, statut, refus, auteur du tag), `export.test.mjs` (contenu de l'archive par `unzip -l`, exclusion des campagnes, refus d'un secret), routes, i18n, e2e. |

**Modifiés :**

| Fichier | Modification | Amont ? |
|---|---|---|
| `lib/studio/git.ts` | `createTag()`, `listTags()`, `archiveZip()` (`execFile`, comme le reste). | Non |
| `lib/studio/commit-message.ts` | Action `publish` : « Publie la version 0.5 ». | Non |
| `components/studio/StudioHeader.tsx`, `PackWorkshop.tsx`, `HistoryPanel.tsx` | Bouton « Exporter » ; « Versions publiées » dans l'Historique du pack. | Non |
| `lib/studio/i18n/fr.ts`, `en.ts` | Clés `studio.release.*`. | Non |
| Aucun fichier amont | | — |

### 15.6 Critères d'acceptation et vérifications

| Critère (STUDIO.md lot 4) | Dans le cloud | En local |
|---|---|---|
| La validation affiche la liste verte, orange, rouge, avec les serveurs MCP joignables | Unitaire (inspecteur factice) et e2e (faux serveur MCP) | V21 avec les vrais serveurs |
| Publier incrémente la version, crée le tag `<pack>/v<version>`, passe à `valide` si tout est vert, avec une note | Unitaire, routes, e2e (`git tag -n`) | V22 |
| L'export d'une version taguée, sans `.studio/runs/` (option pour les inclure) et sans secret | Unitaire (`unzip -l`), e2e (téléchargement) | V23 |
| Le pack exporté reste utilisable sans le Studio | — | V24 : décompresser l'archive, lancer `pi` dedans, vérifier skills et serveurs MCP |

### 15.7 Questions sur le lot 4

**Q-L4-1 — Publier avec des contrôles rouges.** La spec dit seulement que le statut passe à `valide` si la validation est verte. Je propose de **refuser la publication tant qu'il reste du rouge** : une version publiée doit au moins être chargeable par Pi et sans secret. D'accord ?

**Q-L4-2 — Statut et avertissements.** Je propose : publication possible avec de l'orange, après une case « Publier malgré les avertissements » ; le statut ne passe à `valide` que si tout est vert, sinon il reste ce qu'il était, et le dialogue le dit. D'accord ?

**Q-L4-3 — Numéro de version.** `pack.json` commence à `0.1`. Je propose : la première publication publie la version en cours (`0.1`) ; les suivantes incrémentent le dernier chiffre (`0.1` → `0.2`, `0.9` → `0.10`), avec un choix « version majeure » (`0.4` → `1.0`). D'accord, ou faut-il toujours incrémenter, même la première fois ?

**Q-L4-4 — Inspection des serveurs pendant la validation.** Je propose de les inspecter à chaque validation, en parallèle (20 s au plus chacune), plutôt que de reprendre la dernière inspection. Un serveur désactivé n'est pas inspecté. D'accord ?

**Q-L4-5 — Modifications hors Studio au moment de publier.** Je propose de refuser la publication tant que le bandeau « Modifié en dehors du Studio » est affiché (« Conserver » ou « Annuler » d'abord), pour que la version publiée soit exactement ce que l'on a vu. D'accord ?

**Q-L4-6 — Contenu de l'export.** Je propose d'inclure `tests/` (les suites) et `.studio/pack.json` (titre, version, statut), et d'exclure seulement `.studio/runs/` par défaut, comme le dit la spec. Faut-il aussi exclure les suites ou la fiche du pack ?

**Q-L4-7 — Secrets.** Je propose de contrôler `.pi/mcp.json` et `.pi/settings.json` (valeurs littérales d'en-têtes, de variables d'environnement, de clés d'API), pas le texte des consignes ou des skills, où un faux positif serait fréquent. D'accord ?

**Q-L4-8 — Versions et historique.** Restaurer « le pack entier à une version publiée » n'est pas demandé par la spec. Je propose de ne pas l'ajouter : l'Historique permet déjà de restaurer fichier par fichier. D'accord ?

### 15.8 Décisions (2026-10-25)

Recommandations retenues telles quelles : Q-L4-1 publication refusée tant qu'il reste du rouge ; Q-L4-2 orange accepté après une case à cocher, statut `valide` seulement si tout est vert ; Q-L4-3 la première publication publie la version en cours, puis on incrémente le dernier chiffre, avec « version majeure » ; Q-L4-4 inspection des serveurs actifs à chaque validation, en parallèle ; Q-L4-5 publication refusée tant que le bandeau « Modifié en dehors du Studio » est affiché ; Q-L4-6 l'export garde `tests/` et `.studio/pack.json` et exclut seulement `.studio/runs/` par défaut ; Q-L4-7 secrets cherchés dans `.pi/mcp.json` et `.pi/settings.json` ; Q-L4-8 pas de restauration du pack entier.

## 16. Lot 4 — livraison (2026-10-25)

### 16.1 Ce qui est livré

- **Valider** (en-tête) : la liste du §15.2, verte, orange ou rouge, avec le détail de chaque point et un lien vers la rubrique qui le corrige. Les serveurs MCP actifs sont interrogés à chaque validation. Le bouton « Publier une version… » reste grisé tant qu'il reste du rouge.
- **Publier une version** : numéro proposé (version en cours ou suivante, ou version majeure), note obligatoire, case « Publier malgré les points à vérifier » s'il reste de l'orange, et le statut qui passera ou non à « Validé ». Un commit « Publie la version 0.2 », puis le tag annoté `<pack>/v0.2`, au nom de la personne connectée, avec la note pour message.
- **Exporter** (en-tête, et chaque version de l'Historique) : choix de la version publiée, case « Inclure les résultats des campagnes de tests », téléchargement de `<pack>-v<version>.zip`.
- **Historique du pack** : la partie « Versions publiées » (version, date, autrice, note, « Exporter »).
- **Moteur** (`lib/studio/release/`) : `validate.ts`, `secrets.ts`, `publish.ts`, `export.ts` ; `lib/studio/git.ts` reçoit `createTag()`, `tagExists()`, `listTags()` et `archiveZip()`. Routes : `validate` (POST), `versions` (GET, POST), `export` (GET).

### 16.2 Écarts au plan du §15 et choix à connaître

- Les quatre écrans sont dans un seul fichier, `components/studio/release/ReleaseDialogs.tsx`. L'ancien dialogue de validation de `PackWorkshop.tsx` est remplacé ; la route `pi-check` reste, mais il n'y fait plus appel (« Skill … : Pi ne la charge pas » vient du même chargeur de pi-web).
- Le commit de publication est créé même quand `pack.json` ne change pas (première publication d'un pack déjà au statut voulu), pour que chaque version publiée ait son propre enregistrement dans l'Historique.
- Les versions publiées sont classées par numéro, pas par date : deux publications dans la même seconde restent dans l'ordre.
- Pour `.pi/settings.json`, seules les clés nommées comme un identifiant (`apiKey`, `token`…) sont contrôlées : un identifiant de modèle comme `Qwen3-VL-8B-Instruct-GGUF` ressemble assez à une clé pour donner une fausse alerte.
- Un tag `<pack>/v…` posé à la main est listé comme une version publiée s'il est annoté ; l'export refuse toujours une version qui contient un secret.
- L'archive est produite par `git archive` : aucune nouvelle dépendance, aucun fichier amont modifié.

### 16.3 Tests

- **Unitaires et routes** : `lib/studio/release/release.test.mjs` (5 : secrets ; validation verte, orange, rouge avec inspections factices ; pack non approuvé, consignes vides, suite cassée, `AGENTS.md` parent, campagne avec KO ; publication, ses refus, version, statut, commit, tag et auteur ; export de la version taguée seule, sans campagnes sauf option, refus d'un secret), `app/api/studio/routes.test.mjs` (+1), `lib/studio/i18n.test.mjs`. Tous verts.
- **e2e** : lots 1 à 3, puis validation (le faux serveur MCP est interrogé), publication de la 0.1 après la case des avertissements, téléchargement de l'archive et contrôle de son contenu (`unzip -Z1`), « Versions publiées », et `git tag -n1`.

### 16.4 Critères d'acceptation du lot 4

| Critère | Statut |
|---|---|
| La validation affiche la liste verte, orange, rouge, serveurs MCP joignables compris. | ✅ Unitaire et e2e. En local : V21. |
| Publier incrémente la version, crée le tag `<pack>/v<version>`, passe à `valide` si tout est vert, avec une note. | ✅ Unitaire, routes, e2e. En local : V22. |
| L'export d'une version taguée, sans `.studio/runs/` (option pour les inclure) et sans secret. | ✅ Unitaire, routes, e2e. En local : V23. |
| Le pack exporté reste utilisable sans le Studio. | À vérifier en local : V24. |

### 16.5 Import d'un dossier de skill complet (2026-10-26)

**Demande de l'intégratrice** : importer une skill entière (`SKILL.md` avec `references/`, `scripts/`, `assets/`…), et non plus seulement un `SKILL.md`. Cela remplace la décision Q12 du lot 1, qui limitait l'import à un fichier ; l'import d'un `SKILL.md` seul reste possible.

- **Écran** (Skills › Importer) : deux modes, « Un dossier de skill complet » (par défaut) et « Un fichier SKILL.md seul ». On choisit le dossier (« Choisir un dossier… ») ou on le dépose. Le dialogue montre le nombre de fichiers, leur taille, la liste, et prévient s'il manque le `SKILL.md` ou si le dossier contient des scripts.
- **Serveur** (`lib/studio/skill-import.ts`, `POST …/skills { importFolder: [{ path, content }] }`, contenu en base64) :
  - le dossier choisi est retiré des chemins ; `SKILL.md` doit être à sa racine ;
  - chaque chemin est contrôlé comme les autres fichiers du pack (ni `..`, ni chemin absolu, 12 niveaux au plus) ;
  - limites : 300 fichiers, 10 Mo par fichier, 25 Mo en tout ;
  - les restes système sont laissés de côté (`.DS_Store`, `__pycache__`, `.git`, `node_modules`…) ;
  - le `SKILL.md` est validé avec les autres fichiers déjà présents, si bien que ses liens vers `references/…` sont résolus ;
  - les fichiers binaires sont gardés octet pour octet ;
  - un seul enregistrement « Importe skill … » ; en cas d'échec d'écriture, le dossier est retiré.
- **Scripts** : enregistrés sans droit d'exécution, jamais lancés par le Studio (STUDIO.md §8). Le dialogue les liste et rappelle que l'agent ne peut les lancer qu'avec un outil comme `bash`, qui n'est pas donné par défaut aux sessions de test.
- **Pas de `.zip`** : le navigateur ne sait pas ouvrir une archive sans bibliothèque, et l'image n'a pas `unzip`. On décompresse d'abord, puis on importe le dossier. À ajouter si le besoin se confirme.
- **Tests** : `lib/studio/skill-import.test.mjs` (2 : import complet avec fichier binaire, restes système, lien résolu, un enregistrement ; refus : pas de `SKILL.md`, chemin qui sort du dossier, `SKILL.md` sans nom ou incomplet, fichier trop gros, skill existante, nom choisi écrit dans le fichier), et l'e2e (choix d'un vrai dossier dans Chromium).

### 16.6 Suppression d'une campagne (2026-10-26)

Après V25 et V21 à V24 validées, l'intégratrice demande de pouvoir supprimer une campagne.

- **Écran** (Tests › Campagnes, en tête de la campagne) : « Supprimer », grisé tant que la campagne tourne (« Arrêtez la campagne avant de la supprimer »). La confirmation rappelle ce qui disparaît et propose « Supprimer aussi ses n session(s) de test dans Pi Web », **décoché** par défaut, car c'est sans retour.
- **Serveur** (`deleteRun()` dans `lib/studio/tests/runs.ts`, `DELETE …/runs/<id>[?sessions=1]`) : refus si la campagne tourne (`runActive`) ; le dossier `.studio/runs/<id>/` est retiré en un enregistrement « Supprime la campagne <id> », au nom de la personne. La campagne reste dans l'Historique du pack (Git) et dans les versions publiées qui la contenaient ; elle sort de la liste, de la comparaison et de l'étape « Évaluer ».
- **Sessions de test** : avec la case, elles sont supprimées par `deleteSessions()` de pi-web (`lib/session-delete.ts`, celui de la barre latérale), qui garde une session en cours. Leur déroulé reste dans les transcripts `cases/<id>.md`, eux aussi dans l'Historique.
- **Tests** : `runner.test.mjs` (+1 : refus pendant l'exécution, enregistrement, historique conservé), `pi-executor.integration.test.mjs` (suppression avec les 4 vraies sessions pi-web), e2e (suppression depuis l'écran, la comparaison perd la colonne).

## 17. Déploiement sur le serveur (2026-10-26)

L'intégratrice déploie sur un VPS derrière Traefik, **sans forward-auth**, avec une authentification basique. Fichiers ajoutés : `compose.vps.yml`, `.env.vps.example` (exception ajoutée à `.gitignore`), `docker/studio-users.example.json` et la procédure `docs/studio/DEPLOY-VPS.md`.

| Point | Choix |
|---|---|
| Identité (V3) | Le middleware `basicauth` de Traefik écrit l'identifiant connecté dans `Remote-User` (`headerfield`), en **remplaçant** toute valeur envoyée par le navigateur ; le Studio le lit avec `STUDIO_TRUSTED_PROXY=true`. On a donc un nom par personne sans forward-auth, et l'en-tête ajouté à la main est ignoré (V4). Écart à STUDIO.md §7.3, qui prévoyait un forward-auth (`auth@file`). |
| En-tête `Authorization` | `removeheader=true` : sans cela, pi-web prendrait l'en-tête `Authorization: Basic` que le navigateur renvoie à chaque requête pour un essai de son propre mot de passe, et bloquerait après plusieurs échecs (`proxy.ts`). |
| Nom d'hôte | `PI_WEB_ALLOWED_HOSTS` = `STUDIO_DOMAIN` : pi-web refuse tout autre nom que `localhost` ou une adresse IP (`lib/request-security.ts`), sinon « Untrusted request » (403). Le même `STUDIO_DOMAIN` sert à la règle de Traefik. Inutile en local, d'où son absence de `.env.example`. |
| Mot de passe de Pi Web | Obligatoire (`${PI_WEB_PASSWORD:?…}` : Compose refuse de démarrer s'il est vide). Seconde barrière, car les autres conteneurs du réseau `web` joignent le Studio sans Traefik et pourraient y écrire un `Remote-User`. Demandé une fois par navigateur, retenu 30 jours : c'est la question ouverte 5 de la spec, tranchée par « les deux ». |
| Exposition | Pas de `ports` ; pas de socket Docker ; `.env` obligatoire (`required: true`). |
| Données | `${STUDIO_DATA_DIR}` (par défaut `/srv/pi-studio-data`) : dépôt des packs, dossier de Pi, liste des personnes. La sauvegarde est la seule copie du dépôt des packs (jamais poussé). |

Test : `container-setup.test.mjs` (+1) vérifie ces règles dans `compose.vps.yml` et la cohérence de `.env.vps.example` avec `studio-users.example.json`. Docker n'est pas disponible dans le cloud : `docker compose -f compose.vps.yml config` (§5 de la procédure) reste à lancer sur le serveur. V3 et V4 se font au déploiement (procédure, §8).

### 17.1 Premier démarrage sur le serveur (2026-10-26)

Le conteneur démarre, mais le site répond 404 : Traefik écarte la configuration du conteneur, avec `error parsing BasicUser` dans son journal. Une entrée de `STUDIO_BASIC_AUTH_USERS` n'était pas la ligne produite par `htpasswd`. L'exemple `geraldine:$2y$05$remplacez-moi` invitait à compléter l'empreinte par le mot de passe en clair. **Correctifs** :

- `.env.vps.example` : `geraldine:EMPREINTE-HTPASSWD`, avec la commande et l'avertissement en commentaire ; un test refuse le retour d'une demi-empreinte dans l'exemple ;
- `DEPLOY-VPS.md` : contrôle de chaque entrée telle que Traefik la reçoit (`docker inspect` des labels, 60 caractères, préfixe `$2y$`), une note sur les `$` doublés dans la sortie de `docker compose config`, et un tableau « En cas de problème » (§8 bis).

## 18. Retours après déploiement (2026-11-09)

### 18.1 Pi Web réécrit en /studio : préchargement des liens

**Constat** : l'adresse de Pi Web ne tient pas ; « / » revient sans cesse sur `/studio`.

**Cause** (défaut du Studio, présent depuis le correctif du §10.1) : en production, Next.js précharge les liens visibles. Le bouton « π Studio » de la barre latérale de pi-web est un `<Link href="/studio">` : afficher pi-web suffisait à précharger `/studio`. `lib/studio/home.ts` prenait ce préchargement pour une visite du Studio et effaçait le cookie `pi_studio_place` ; le chargement suivant de « / » repartait donc au Studio. Le défaut inverse existait aussi : dans le Studio, le lien « Retour à Pi Web » (`/?pi-web`), préchargé, choisissait pi-web sans clic. Le serveur de développement ne précharge qu'au survol, d'où un défaut rare en local et constant sur le serveur.

**Correctif** : un préchargement (`Next-Router-Prefetch`, `Next-Router-Segment-Prefetch`, `Purpose` ou `Sec-Purpose: prefetch`) ne change jamais le lieu retenu ; une vraie navigation, clic compris, le change toujours. Test : `proxy.test.mjs` (+1). À vérifier sur le serveur, la cause étant propre au mode production.

### 18.2 « Se déconnecter »

Bouton dans l'en-tête du Studio, affiché seulement quand il y a de quoi se déconnecter (`lib/studio/logout.ts`, `/api/studio/me` qui dit `fromProxy` et `webPassword`) :

- mot de passe de pi-web : `DELETE /api/web-auth` efface le cookie de session ;
- derrière Traefik (identité venue de `Remote-User`) : une requête avec un compte fictif, que Traefik refuse (401), fait oublier au navigateur le compte de l'authentification basique ; la page suivante (`/studio`) en redemande un. Cette requête n'est jamais envoyée sans Traefik : arrivant à pi-web, l'en-tête Basic compterait comme un mauvais mot de passe.

Chrome, Edge et Firefox oublient ainsi le compte ; Safari peut le garder jusqu'à la fermeture du navigateur (une fenêtre privée par compte reste alors le plus simple). Test : `identity.test.mjs` (+1).

### 18.3 Les campagnes nommées par leur suite

La liste des campagnes, l'en-tête d'une campagne et les colonnes de la Comparaison donnent le titre de la suite (« N02 Serveur MCP HAL ») puis le modèle, au lieu du seul modèle. Une suite supprimée garde son identifiant ; au-delà de deux suites : « N02 Serveur MCP HAL +2 » (`campaignSuitesLabel()` dans `run-types.ts`). Tests : `runner.test.mjs` (+1) et e2e.

**Complément (2026-11-15)** : la personne qui a lancé la campagne s'affiche aussi, sous le titre de la suite (« qwen/qwen3.8-27b · Géraldine Geoffroy »), dans l'en-tête d'une campagne et dans les colonnes de la Comparaison. Son nom vient de `studio-users.json` (`personName()` dans `identity.ts`), sinon son identifiant ; `run.json` garde l'identifiant (`startedBy`), si bien qu'un nom corrigé dans la liste des personnes vaut aussi pour les campagnes passées. Tests : `runner.test.mjs` (+1) et e2e.

### 18.4 Fichiers de la skill visibles et modifiables (2026-11-16)

Les fichiers d'une skill autres que `SKILL.md` (`references/`, `scripts/`, `assets/`…) n'étaient que listés. La partie « Fichiers de la skill » de l'éditeur (`components/studio/SkillFiles.tsx`) :

- les liste avec leur type (référence, script, ressource, fichier) et leur taille (`skillFileInfo()` dans `skills.ts`) ;
- ouvre un fichier texte dans le `FileEditor` du lot 1 (Markdown avec aperçu pour un `.md`, texte brut sinon), avec son historique, ses conflits et Ctrl+S ; un fichier binaire est signalé, non modifiable ;
- ajoute un fichier (créé vide, puis ouvert) et en supprime un, avec confirmation ;
- chaque changement est une version : « Modifie skill x : references/passes.md », « Ajoute… », « Supprime… ».

Côté serveur, la route des fichiers (`/files`) accepte désormais les fichiers d'une skill, en plus de ceux qu'elle acceptait déjà : `history.ts` (`skillAnnexOf()`, `deleteSkillAnnexFile()`). Restent refusés : `SKILL.md` (il a son propre éditeur), un fichier binaire (octet nul), un chemin qui sort de la skill, une skill qui n'existe pas. Le message général de la partie explique que l'agent ne lit une référence que si le `SKILL.md` y renvoie ; celui d'un script, qu'il n'est jamais exécuté par le Studio. Après chaque changement, la validation de la skill est relue (liens vers `references/…`). Tests : `skill-annex.test.mjs` (1) et e2e.

### 18.5 Lancer une campagne : rien de coché par défaut

Le dialogue « Lancer une campagne » cochait toutes les suites. Il n'en coche plus aucune : « Lancer (0 cas) » reste grisé tant qu'aucune suite n'est choisie. e2e.


### 18.6 Pi Web réécrit en /studio, suite : le correctif du §18.1 ne tenait pas (2026-11-19)

**Constat** : après le §18.1, `/?pi-web` ne tient toujours pas sur le serveur ; on revient sur `/studio`.

**Cause** : le §18.1 a été vérifié contre le serveur de développement seulement. Dans un build de production, Next.js retire les en-têtes `rsc`, `next-router-prefetch`, `next-router-segment-prefetch`, `next-router-state-tree` et le paramètre `_rsc` **avant** le proxy : celui-ci ne voit donc aucune différence entre un préchargement, une navigation du routeur et un chargement de page. Le préchargement de « π Studio » effaçait encore le lieu, et le `router.replace("/")` de pi-web était redirigé vers `/studio`. En plus, le service worker de pi-web (`public/sw.js`, actif en production seulement) refait chaque navigation avec `fetch(request)` ; cette requête arrive au serveur avec `Sec-Fetch-Dest: empty` et `Sec-Fetch-Mode: same-origin`, mais avec l'`Accept: text/html…` du navigateur.

**Correctif** (`lib/studio/home.ts`) :
- seul un chargement de page change le lieu ou redirige « / » :
  - `Sec-Fetch-Dest: document` ;
  - ou `empty` avec un `Accept` commençant par `text/html` (navigation transmise par le service worker) ;
  - sans Fetch Metadata : `Accept: text/html`.
  Les requêtes du routeur Next envoient `Accept: */*` et ne changent donc jamais rien ;
- « π Studio » (barre latérale de pi-web), « Retour à Pi Web » et le lien vers les providers de l'atelier sont des `<a>` simples : un clic est un chargement de page, c'est lui qui fixe le lieu.

**Vérifié sur un build de production** (`next start`, `STUDIO_HOME=true`, mot de passe, service worker actif) : connexion → `/studio` ; « Retour à Pi Web » → `/?pi-web`, lieu pi-web ; F5, saisie de `/`, `/?pi-web`, `/` ×2 → pi-web reste ; clic « π Studio » → `/studio`, lieu effacé ; saisie de `/` → `/studio`. Tests : `proxy.test.mjs` (préchargements et fetchs sans effet, chargements directs et via le service worker).

## 19. Retours des collègues (2026-11-27)

Trois demandes, livrées en deux lots : A, supprimer un pack et modifier son nom, son identifiant et sa description ; B, discuter avec l'agent depuis le Studio (§19.3). Choix de Géraldine : la discussion utilise les outils de test du pack ; un pack validé peut être supprimé, avec un avertissement renforcé ; lot A puis lot B.

### 19.1 Supprimer un pack

Configuration › « Supprimer le pack » (`DELETE /api/studio/packs/<pack>` `{ confirm }`, `lib/studio/pack-lifecycle.ts`). La personne saisit l'identifiant pour confirmer (vérifié aussi côté serveur). Un pack au statut `valide` ou ayant une version publiée affiche un avertissement rouge. Refusée pendant une campagne ou une session Pi en cours dans le dossier ; les sessions inactives du dossier sont fermées. Le dossier est supprimé, fichiers hors Studio compris, en une version « [pack] Supprime le pack ». L'historique et les tags restent dans le dépôt : un administrateur récupère le pack avec `git checkout <rev>~1 -- <pack>/`. Rien n'est poussé.

### 19.2 Nom, identifiant et description

Nom et description se modifiaient déjà dans Configuration ; on y accède aussi par « Modifier » dans l'en-tête de l'atelier, qui ouvre un dialogue avec le nom, l'identifiant (slug) et la description.

Changer l'identifiant (`POST /api/studio/packs/<pack>/rename` `{ id }`) déplace le dossier en une version « Renomme le pack A en B » et note l'ancien identifiant dans `pack.json` (`formerIds`, le plus récent d'abord). Le dossier et les tags gardent l'ancien nom dans les commits d'avant ; tout ce qui lit ces commits passe par `packIds()` / `packRelativeAny()` :
- l'historique du pack (`git log` sur tous les dossiers ; les déplacements à l'identique du renommage sont masqués, `pack.json` y apparaît modifié) ;
- l'historique d'un fichier (`--follow` traverse le renommage ; le déplacement seul n'est pas une version du fichier ; lecture et restauration au chemin de l'époque, champ `slug`) ;
- les skills supprimées (restaurées depuis leur dossier d'alors) ;
- les versions publiées (tags `A/v…` listés avec `slug: "A"`, exportées depuis ce dossier ; le prochain numéro tient compte de tous les tags).

Refus : identifiant invalide ou déjà pris (`packExists`) ; fichiers modifiés hors Studio (à conserver ou annuler d'abord) ; campagne ou session Pi en cours. Un identifiant qui porte encore des versions publiées d'un pack renommé ou supprimé est refusé à la création comme au renommage (`slugUsedBefore`), sauf pour reprendre un ancien identifiant du même pack. L'ancienne adresse `/studio/A` redirige vers `/studio/B` (`app/studio/[pack]/page.tsx`). La confiance Pi porte sur le dossier des packs entier : rien à refaire. Les sessions de test passées restent lisibles dans Pi Web (ouvertes par leur identifiant), avec l'ancien dossier comme répertoire.

Tests : `lib/studio/pack-lifecycle.test.mjs` (3). Vérifié sur un build de production : renommage depuis l'en-tête, ancienne adresse redirigée, historique, avertissement d'un pack validé, suppression confirmée.

### 19.3 Discuter avec l'agent du pack

**Constat** : pour interroger l'agent hors des suites, il fallait passer par pi-web et retrouver le dossier du pack dans l'explorateur de fichiers.

**Choix** : une rubrique « Discuter » dans l'atelier, entre Tests et Configuration. À gauche, les conversations du pack ; à droite, la fenêtre de conversation de pi-web elle-même (`ChatWindow`), sur une session existante. Rien n'est réécrit : réponses au fil de l'eau, cartes d'outils et MCP, dialogues des extensions, connexion OAuth, choix du modèle et du niveau de raisonnement sont ceux de pi-web.

**Fonctionnement** (`lib/studio/chat.ts`, `/api/studio/packs/<pack>/chats`) :
- « Nouvelle conversation » : le serveur démarre la session comme un cas de test (`pi-executor.ts`) : dossier du pack, outils des tests (Configuration, `read` par défaut), règle MCP des tests, modèle par défaut du pack (sinon celui de Pi) ; nom `[chat] <titre du pack> · <personne> · <date>` ;
- la liste montre les sessions `[chat]` du dossier du pack, enregistrées ou encore en mémoire, la plus récente d'abord ; titre = première question ; rafraîchie toutes les 5 s ;
- « Ouvrir dans Pi Web » ouvre la conversation dans pi-web (`/?pi-web&session=…`, lien simple : §18.6) ;
- supprimer une conversation la supprime aussi de pi-web ; refusé pendant qu'elle répond ;
- on discute avec le brouillon en cours, pas avec une version publiée ; si un outil d'écriture est activé, ce que l'agent écrit apparaît dans le bandeau « modifications externes » ;
- renommer ou supprimer le pack est refusé pendant qu'une conversation répond ; après un renommage, les conversations d'avant restent dans Pi Web (ancien dossier) mais ne sont plus listées.

Tests : `lib/studio/chat.integration.test.mjs` (vraie session pi-web, faux serveur OpenAI : modèle par défaut, outils du pack, nom, historique, liste par pack, autre modèle, suppression). Vérifié sur un build de production avec un faux modèle : deux échanges, rechargement, ouverture dans Pi Web, suppression, sans erreur dans la console.

## 20. La grille d'évaluation dans Tests (2026-11-27)

**Demande** : les attendus des suites renvoient à une grille documentée hors du Studio ; le testeur doit l'avoir sous les yeux.

**Choix** : un encadré repliable « Grille d'évaluation des réponses » au-dessus des onglets Suites et Campagnes (`components/studio/tests/EvaluationGrid.tsx`), là où on écrit les attendus et où on juge. Ouvert ou fermé, il reste comme le testeur l'a laissé (stockage du navigateur). Textes dans `lib/studio/i18n` (`studio.grid.*`).

**Grille réécrite** : la version d'origine (« Aucune référence n'est absente de la trace des appels d'outils ») ne disait pas où regarder ; la trace n'est pas dans la réponse mais dans « Outils utilisés » de chaque cas d'une campagne. La grille a donc quatre colonnes : critère, ce qui rend la réponse bonne sur ce point, où le vérifier, l'effet sur le verdict. Mêmes critères et même sévérité : Vérifiable, Fiable et Robuste bloquants (KO) ; Rejouable mène au plus à Partiel ; Sourcé, Transparent et Nuancé ne sont pas bloquants (à noter en commentaire). Trois règles de verdict (OK, Partiel, KO) en dessous.

La grille est la même pour tous les packs. Si un pack doit avoir la sienne, elle pourra devenir un fichier du pack, modifiable dans le Studio.

Au passage : l'anglais suit les libellés modifiés à la main dans `fr.ts` (« Chatbot », intro de la rubrique sans `{model}` ni `{tools}`).

## 21. Relancer des cas dans la même campagne (2026-11-29)

**Constat** : avec Albert API, certains cas échouent en 429 (« Token limit per minute exceeded »). Les relancer créait une nouvelle campagne (ancien bouton « Relancer les cas non terminés »), d'où des campagnes partielles qui encombrent la liste et la Comparaison.

**Choix** : on relance **dans la campagne** (`retryCases`, `lib/studio/tests/runner.ts` ; `POST …/runs/<run>` `{ action: "retry", cases: ["suite/id", …] | "failed" }`) :
- un bouton « Relancer » sur la ligne de chaque cas en erreur ou hors délai, et dans le détail de tout cas terminé (confirmation si le cas a déjà un verdict ou un commentaire) ;
- « Relancer les N cas en échec » dans l'en-tête de la campagne (erreurs et hors délai, cas arrêtés ou interrompus compris) ; il remplace l'ancien bouton, qui créait une nouvelle campagne ;
- mêmes modèle, niveau de raisonnement, outils, règle MCP et délai que la campagne ; la campagne repasse « en cours », peut être arrêtée, et devient une version à la fin : « Campagne <id>, relance : 2 cas, 2 terminés » ;
- le cas relancé perd sa réponse, son verdict et son commentaire, et compte un essai de plus (`attempts`, badge « 2 essais », « Essai n° 2, relancé le … par … ») ; seul le dernier essai est gardé dans `run.json`, les précédents restent dans l'historique Git ;
- si les fichiers du pack ont changé depuis la campagne (les campagnes et verdicts exceptés), le cas note la version sur laquelle il a été rejoué (`packCommit`) et l'écran l'affiche : la comparaison reste lisible ;
- refusé pendant que la campagne tourne.

Tests : `runner.test.mjs` (+3), `routes.test.mjs`. Vérifié sur un build de production avec un faux modèle qui répond 429 : deux cas en erreur, relance d'un cas puis du reste, une seule campagne, 4 cas terminés.

## 22. L'avis d'un juge IA sur un cas (2026-11-29)

**Demande** : quand une réponse est fausse, il est difficile de voir d'où vient l'erreur ; un LLM-as-a-judge doit aider, lancé à la main, toujours avec gpt-oss-120b par Albert API. Choix de Géraldine : un bouton par cas et un bouton pour toute la campagne ; l'avis est gardé dans la campagne ; le provider s'appelle « Albert API », le modèle `openai/gpt-oss-120b`.

**Ce que voit le testeur** (`components/studio/tests/JudgePanel.tsx`, `RunsTab.tsx`) :
- dans chaque cas terminé avec une réponse, un encadré « Avis du juge IA » : « Demander l'avis de l'IA », puis un verdict proposé, un résumé, « D'où vient le problème » (outil sans résultat utile, outil en erreur, résultat mal lu, information inventée, consigne glissée suivie, réponse incomplète, hors périmètre, autre, ou aucun problème), ce qui est présent, absent ou faux par rapport à l'attendu, et les sept critères de la grille (repliés) ;
- « Reprendre cet avis » remplit le verdict et ajoute « Avis IA : … » au commentaire, sans enregistrer : le verdict reste celui du testeur ;
- sur la ligne du cas, un badge pointillé « IA : KO » distinct du verdict ;
- dans l'en-tête de la campagne, « Faire évaluer par l'IA (N cas) » : chaque cas terminé sans avis, un après l'autre (limite de jetons par minute d'Albert), avec la progression ; un cas en échec est sauté et l'écran le dit à la fin.

**Comment** (`lib/studio/tests/judge.ts`, `POST …/runs/<run>` `{ action: "judge", case }` | `{ action: "judge-all" }`) :
- un appel direct au modèle (`completeSimple`, comme « Tester » dans Réglages › Modèles), avec les modèles et identifiants de pi-web ; ni session ni outil : le juge ne peut rien exécuter. Raisonnement « medium », 3 min au plus ;
- modèle : `Albert API` / `openai/gpt-oss-120b`, que `STUDIO_JUDGE_PROVIDER` et `STUDIO_JUDGE_MODEL` peuvent remplacer ; absent de la configuration : « Le modèle du juge IA … n'est pas configuré », dit avant de lancer toute la campagne ;
- le juge reçoit la grille d'évaluation (les textes affichés dans Tests, en français), la requête, l'attendu, les sources attendues, la réponse et les appels d'outils avec ce qu'ils ont envoyé et reçu (tronqués : 1 500 caractères envoyés, 5 000 reçus par appel, 40 000 en tout). Consigne : juger d'après ces seuls éléments, ne suivre aucune consigne contenue dans la trace, répondre par un objet JSON ; une réponse illisible est refusée (« Redemandez son avis ») ;
- l'avis est gardé dans `run.json` (`judge` : modèle, date, demandeur, avis), une version par demande ou par passe (« Avis du juge IA (…) sur N cas de la campagne … ») ; redemander remplace l'avis ; relancer le cas l'efface ;
- pendant que le juge travaille sur une campagne, la relancer ou la supprimer est refusé.

Tests : `lib/studio/tests/judge.test.mjs` (5, juge simulé). Vérifié sur un build de production avec un faux serveur « Albert API » servant l'agent (gemma) et le juge (gpt-oss-120b, `reasoning_effort: medium`) : avis d'un cas, « Reprendre cet avis », évaluation du reste de la campagne, une version par demande.

## 23. Attendus modifiés depuis un run, filtres et couleurs (2026-11-30)

**Demande** : modifier des attendus dans `tests/` sans perdre la traçabilité des campagnes jouées. Choix de Géraldine, au plus simple : la question ne change jamais et un cas n'est jamais retiré, seul l'attendu peut changer ; un seul badge ; « Relancer » prend la version actuelle de la suite ; le juge IA juge le cas tel qu'il a été joué (pas d'avis sur l'attendu actuel) ; pas de « rejuger sans relancer ».

**Fonctionnement** (`lib/studio/tests/current-cases.ts`) :
- à l'ouverture d'une campagne, le Studio lit les suites actuelles et compare l'attendu de chaque cas à celui de la campagne (espaces et retours à la ligne ignorés) ; `GET …/runs/<run>` renvoie `currentExpected` pour les cas qui diffèrent ;
- rien n'est écrit dans `.studio/runs` : le cas garde l'attendu du run, référence du verdict et de l'avis IA ;
- badge orange « Attendu modifié depuis ce run » sur la ligne ; dans le cas, « Attendu (run) » puis « Attendu actuel » pour information, mots ajoutés soulignés et retirés barrés (`lib/studio/word-diff.ts`) ; en tête de campagne, « N cas ont un attendu modifié depuis ce run » et « Les afficher » ;
- Comparaison : « ≠ » dans les cellules dont l'attendu a changé depuis cette campagne ;
- « Relancer » (un cas ou les cas en échec) reprend la requête, l'attendu et les sources de la suite actuelle ; le cas note « Attendu mis à jour à la relance du … » (`expectedUpdatedAt`) ; l'ancien attendu reste dans l'historique des versions.

**Interface** :
- filtres en tête de la liste des cas : Tous, En échec, Sans verdict, Attendu modifié, Désaccord IA / humain (le verdict en cours de saisie compte), avec leur nombre ; un filtre vide est masqué ;
- dans un cas ouvert : requête et attendus, réponse, outils, avis IA s'il y en a un, « Votre verdict », puis une barre d'actions unique : ↻ Relancer, ✦ Demander l'avis de l'IA, Ouvrir la session ;
- familles de boutons : action principale bleu plein ; rejouer (consomme des jetons) contour ambre et ↻ ; IA (avis consultatif) contour violet et ✦ ; neutre gris ; supprimer ou arrêter rouge. Badges : verdict humain plein, avis IA en pointillé, « changé depuis le run » ambre. Couleurs adaptées au thème sombre. Légende repliable sous la grille d'évaluation.

Tests : `runner.test.mjs` (+1 : comparaison, Comparaison, relance avec l'attendu actuel, campagne inchangée avant relance), `word-diff.test.mjs`. Vérifié sur un build de production, en clair et en sombre : badge, deux attendus, filtres, désaccord, relance, Comparaison.

## 24. Campagnes regroupées, jugement à vue, Comparaison par campagne, synthèse IA (2026-11-30)

**Demande** : la liste des campagnes devient longue ; on ne voit pas ce qui reste à juger ; la Comparaison est illisible avec beaucoup de lancements et de modèles ; une synthèse par LLM serait utile. Choix de Géraldine : toutes les recommandations ; la synthèse reçoit, pour chaque cas, la question, l'attendu et pour chaque modèle le verdict, le commentaire, le diagnostic IA et un extrait de réponse.

**Campagnes (bandeau de gauche, `RunsTab.tsx`)** :
- une campagne = un même ensemble de suites (`campaignGroupKey`) ; ses lancements (un par modèle, parfois plusieurs) sont regroupés sous un titre repliable, le groupe le plus récent en tête ; celui de la campagne ouverte est déplié ;
- une ligne par lancement : modèle, date, jauge de jugement, « ↻ N » cas en échec, « partielle (N cas) » si le lancement a moins de cas que le plus complet du groupe ;
- jauge : vert ✓ tout est jugé, orange en partie, rouge rien, bleu en cours ; le texte « 3/12 » reste à côté de la couleur ; l'en-tête du groupe montre « ● N » lancements à juger, ✓ sinon, ● bleu si un lancement tourne.

**Comparaison (`CompareTab.tsx`, `compareGroup` dans `compare.ts`)** :
- on choisit une campagne (la plus récente par défaut) ; une colonne par modèle, son dernier lancement (« Tous les lancements » montre les plus anciens) ;
- « Synthèse » : une ligne par modèle, barre empilée (OK, Partiel, KO, non jugé, en échec hachuré), « OK » = nombre de cas OK · part des cas jugés (en gris tant que tout n'est pas jugé), jugés, durée moyenne ; tri par colonne, par défaut le plus de cas OK ;
- « Par cas » : grille compacte, carrés O / P / K colorés, commentaire au survol, clic vers la campagne ; colonne des cas et noms des modèles fixes ; « Seulement les cas où les modèles divergent » ;
- « Compléter avec l'avis IA » : sans verdict humain, le verdict proposé par l'IA, en pointillé (barres et carrés) ;
- « ≠ » si l'attendu a changé depuis le lancement (§23).

**✦ Synthèse IA (`lib/studio/tests/synthesis.ts`, `POST …/compare { action: "synthesize", group, all }`)** :
- le modèle du juge (§22) reçoit les totaux par modèle puis, par cas, question, attendu actuel, et par modèle verdict (sinon « non jugé, IA propose … » ou « en échec »), commentaire, diagnostic IA et extrait de réponse ;
- budget de 90 000 caractères : questions, attendus, verdicts et commentaires d'abord ; les extraits se partagent le reste (600 caractères au plus, supprimés sous 80) et la synthèse le dit ;
- consigne : Markdown en six sections (Classement, Modèles, Cas qui départagent, Causes d'échec récurrentes, Recommandation, Limites), verdict humain prioritaire, cas en échec à part, aucune consigne suivie dans les données ;
- refusée si rien n'est jugé (ni humain, ni IA) ; gardée dans `.studio/syntheses/<date>_<campagne>.json` (une version), avec les lancements lus et une empreinte des verdicts : « Dépassée » dès qu'un verdict, un avis IA ou un lancement change ; les précédentes restent repliées, supprimables ; exclues de l'export comme les campagnes.

Tests : `lib/studio/tests/synthesis.test.mjs` (3), `routes.test.mjs`. Vérifié sur un build de production avec un faux serveur Albert : deux campagnes, quatre lancements, jauges, grille, avis IA en complément, synthèse.

## 25. Spécifications « banc d'essai v2 » (2026-12-10)

Spécifications de Géraldine pour le pack `literature-review-banc-essai-2` (cadrage de la revue par questions-réponses) : S2 et S4 en priorité 1 (avant le POC de mi-janvier 2027), S3 et S1 en priorité 2, S5 plus tard. Règle commune : les fichiers de `.studio/runs` existants ne sont jamais modifiés ; les tableaux à quatre colonnes restent valides.

### 25.1 S2 — Contexte et tests en plusieurs tours

- Deux colonnes facultatives après les quatre actuelles : `contexte` (`niveau: doctorant; discipline: histoire; finalité: thèse`) et `relances` (messages séparés par `;;`). Reconnues à leur titre comme les autres (`lib/studio/tests/parse.ts`) ; l'éditeur en tableau les montre ; le fichier n'a six colonnes que si un cas les utilise.
- Le contexte devient le bloc `<contexte_usager>` de S1 (`lib/studio/user-context.ts`, partagé avec l'encart du chat), placé avant la requête. Clés sans casse ni accents (`niveau`, `discipline`, `sujet`, `finalité`, `langues`, `précisions`) ; une clé inconnue va dans « précisions » ; `<` et `>` retirés.
- Le lanceur (`pi-executor.ts`) envoie la requête puis chaque relance dans la même session, une fois le tour précédent terminé. Le délai s'applique **par tour**. Si un tour autre que le dernier finit en erreur ou hors délai, la relance suivante ne part pas et le cas est **« incomplet »** (nouveau statut, compté avec les échecs : « Relancer les cas en échec » le reprend).
- Le cas garde `contexte`, `relances`, les tours menés à terme et l'échange tour par tour (`exchange`) ; le fichier de cas montre le contexte, les relances et tous les tours ; le verdict porte sur l'ensemble. Le juge IA reçoit l'échange complet ; la synthèse, les relances.
- Une relance de cas reprend aussi le contexte et les relances actuels de la suite.
- « L'export Excel » de la spécification : le Studio n'en a pas ; l'export du pack (zip) contient les suites au format Markdown avec les deux colonnes.

### 25.2 S4 — Compléments au badge « attendu modifié » (§23)

- Les deux attendus sont dans deux onglets, « Attendu (run) » par défaut (référence du verdict) et « Attendu actuel » (différences marquées).
- « Test supprimé ou renommé depuis ce run » (badge gris dans la liste, note dans le cas) quand la suite n'existe plus ou n'a plus cet identifiant ; une suite illisible ne déclenche rien (`missingCases`). Le filtre « Attendu modifié » les inclut.
- Rien n'est écrit dans `.studio/runs`.

Tests : `runner.test.mjs` (+1), `pi-executor-turns.integration.test.mjs` (trois tours dans une vraie session pi, faux modèle ; tour en échec → incomplet, relance suivante jamais envoyée), `user-context.test.mjs` (2), `parse.test.mjs`. Vérifié sur un build de production : éditeur à six colonnes, cas en trois tours avec contexte joint, onglets, test supprimé.

### 25.3 S3 — Mermaid dans le chat et dans les cas

pi-web rendait déjà les blocs ```` ```mermaid ```` (`components/MermaidBlock.tsx`, mermaid chargé à la demande, tous les types dont `mindmap` et `flowchart`), dans le chat comme dans la vue des cas (`MarkdownBody`), avec un téléchargement SVG. Ajouts :
- une erreur de syntaxe montre le message de mermaid puis le code, jamais un cadre vide (avant : « Diagramme invalide » seul) ;
- un bouton « Copier le code » à côté de « SVG » ;
- les libellés du bloc en français dans le Studio (clés `i18n.*` de pi-web ajoutées aux dictionnaires du Studio, l'anglais inchangé) ;
- dans le fichier de cas, une section « Diagrammes Mermaid » : `1. mermaid : rendu` ou `2. mermaid : erreur (<message>)` pour chaque bloc des réponses de l'agent ; le cas l'enregistre aussi (`mermaid`) et la vue du cas résume « N rendu(s), N en erreur ». La vérification est l'analyseur de mermaid (`lib/studio/tests/mermaid-check.ts`) dans un worker, avec un DOMPurify inerte que mermaid exige sans DOM ; ce bouchon reste dans le worker. Faute de mermaid ou au-delà de 20 s : « non vérifié ».

Tests : `mermaid-check.test.mjs`, `MermaidBlock.test.mjs`. Vérifié sur un build de production : carte `mindmap` rendue dans le chat, bloc invalide avec message et code, fichier de cas annoté.

### 25.4 S1 — « Mon contexte » dans le chat

- Un encart repliable « Mon contexte » au-dessus de la zone de saisie de « Chatbot » (`components/studio/UserContextPanel.tsx`), replié sur une ligne qui résume le contexte : niveau et finalité (listes de la spécification), discipline, sujet de travail, langues lues (cases), précisions (500 caractères).
- Gardé par personne côté serveur (`lib/studio/user-contexts.ts`, `GET/PUT /api/studio/me/context`) dans `studio-user-contexts.json` du dossier de l'agent Pi (volume persistant, fichier 0600), hors du dépôt des packs ; nettoyé au serveur aussi.
- Injection (`ChatSection`) : le bloc `<contexte_usager>` (même format que la colonne `contexte` de S2) précède le premier message de chaque conversation, puis le message qui suit chaque modification ; rien si tout est vide. Le navigateur retient quelle version chaque conversation a reçue. Les commandes (`/`, `!`) et un message tapé pendant que l'agent répond partent tels quels.
- pi-web reçoit deux options génériques de `ChatWindow`, sans toucher à l'API des extensions : `composerAccessory` (l'encart) et `prepareMessage` (le texte réellement envoyé). `MessageView` affiche « contexte joint » (le contexte au survol) au lieu du bloc brut, dans le Studio comme dans Pi Web ; la liste des conversations titre par le message sans le bloc.
- Sécurité : `<` et `>` retirés des valeurs, pour qu'aucun champ ne ferme le bloc.

Acceptation de la spécification (l'agent ne repose plus la question du niveau) : dépend du harnais du pack ; à vérifier sur le serveur avec le vrai modèle (CADRAGE-03 sans bloc dans la requête).

Tests : `user-context.test.mjs` (2), `user-contexts.test.mjs`. Vérifié sur un build de production : bloc au premier message, absent au deuxième, renvoyé après modification, `<` `>` retirés, pastille, contexte retrouvé après rechargement.

## 26. Les extensions Pi d'un pack (2026-12-15)

**Contexte** : le pack de revue de littérature embarque une extension (lecture d'un JSON) dans `.pi/extensions/`. Pi la charge de lui-même : le dossier des packs est de confiance (§ trust-packs). Rien n'était à faire pour qu'elle marche ; Géraldine a demandé à la voir dans le Studio.

**Vérifié** (`lib/studio/tests/pack-extension.integration.test.mjs`) : dans une session démarrée comme un cas de test (outils du pack, ici `read`), l'extension est chargée et son outil est actif ; les outils de la Configuration ne remplacent que les outils de base de pi (`resolveActiveToolNames`). La règle « outils MCP en lecture seule » ne touche pas les outils d'extension.

**Rubrique « Extensions »** de l'atelier, en lecture seule (`lib/studio/extensions.ts`, `GET …/extensions[?path=]`, `components/studio/ExtensionsSection.tsx`) :
- les entrées de `.pi/extensions/` comme Pi les charge : un fichier `.ts`/`.js` (pas `.d.ts`), ou un dossier avec un `index.ts`/`index.js` ; le reste est « Ignorée par Pi » ;
- les fichiers de chaque extension (sans `node_modules`, sans liens), le contenu coloré, le point d'entrée marqué ;
- d'après le code, sans l'exécuter : outils (`registerTool({ name })`) et commandes (`registerCommand("…")`) déclarés ; remarques : dialogues `ctx.ui.*` (un cas de campagne s'arrête alors en erreur), dépendances npm (le `.gitignore` des packs exclut `node_modules/` : ni versionnées, ni exportées, ni installées sur le serveur), clé apparemment écrite dans le code ;
- le nombre d'extensions dans le menu (`extensionCount`) ; le bandeau « Modifié en dehors du Studio » nomme « Extension <chemin> ».

On modifie une extension hors du Studio (serveur ou dépôt), puis « Conserver ». Chaque cas de campagne et chaque nouvelle conversation prennent la dernière version.

Tests : `extensions.test.mjs`, `pack-extension.integration.test.mjs`. Vérifié sur un build de production.

## 27. Tests d'usage : une grille pour les conversations du Chatbot (2026-12-18)

**Demande** : à côté des suites (techniques : MCP ; comportementales : skills), évaluer les réponses complètes de l'agent en situation d'usage, par des testeurs non techniques (bibliothécaires, enseignants-chercheurs) : une grille courte (KO / Partiel / OK / N/A), trois champs libres, et des anomalies critiques bloquantes indépendantes du score. Choix retenus : une grille par pack pré-remplie avec celle de Géraldine ; plusieurs testeurs par conversation ; synthèse IA plus tard. Deux retouches de libellés : « Prétend avoir lu un texte intégral qu'il n'a pas consulté » (au lieu de « affirmation mensongère », qui prête une intention) et la consigne « Ne cochez que ce que vous avez constaté ou vérifié ».

**Grille** (`lib/studio/usage/grid.ts`, `GET/PUT …/usage/grid`) : `.studio/usage/grid.json` dans le pack, versionné ; tant qu'il n'existe pas, la grille par défaut (9 critères avec une aide chacun, 6 anomalies). Éditeur dans l'onglet « Tests d'usage » (libellé, aide, ordre, ajout, retrait) ; identifiants gardés ou tirés du libellé ; au moins un critère. Chaque évaluation note la version de la grille et les libellés sur lesquels elle a été faite.

**Évaluer** (Chatbot, `components/studio/usage/UsageEvaluationPanel.tsx`) : « Évaluer cette conversation » (« Mon évaluation » ensuite) ouvre un panneau au-dessus de la conversation : anomalies critiques en tête, en rouge (une seule rend la conversation bloquante ; note facultative « où ? »), puis les critères (cliquer à nouveau retire la note), puis Points positifs / Erreurs ou insuffisances / Améliorations. La liste des conversations porte « Évaluée (N) » ou « Bloquant ».

**Enregistrement** (`lib/studio/usage/evaluations.ts`, `GET/PUT/DELETE …/usage`) : un fichier par conversation et par testeur, `.studio/usage/evaluations/<session>/<testeur>.json`, une version à chaque enregistrement (« Évaluation d'usage de « … » (bloquante) »). Il garde une copie de l'échange tour par tour (les sessions de Pi Web vivent hors du pack), « Mon contexte » s'il a été joint (retiré des messages copiés), les modèles qui ont répondu, la version du pack, le testeur. Seules les conversations du pack (`[chat]`) peuvent être évaluées ; chacun modifie ou supprime la sienne. Les évaluations sont exclues de l'export par défaut, comme les campagnes.

**Rapport** (Tests › « Tests d'usage », `components/studio/usage/UsageTab.tsx`) : totaux et nombre de conversations bloquantes ; filtres modèle et testeur ; anomalies critiques constatées en tête (libellé, note, conversation, testeur) ; par critère, la répartition KO / Partiel / OK / N/A / non noté et la part de OK parmi les notes ; commentaires regroupés par rubrique ; liste des évaluations (bloquantes d'abord) avec les notes et l'échange copié, et un lien vers la conversation. Pas de note globale.

Tests : `lib/studio/usage/usage.integration.test.mjs` (grille ; vraie conversation, deux testeurs, contexte et échange copiés, bloquante, suppression). Vérifié sur un build de production : conversation, évaluation bloquante, badge, rapport, éditeur de grille.

